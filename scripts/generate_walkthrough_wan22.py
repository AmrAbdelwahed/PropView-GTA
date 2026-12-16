#!/usr/bin/env python3
"""
Wan 2.2 First-Last-Frame (FLF2V) Interior Walkthrough Pipeline
==============================================================
Replaces Higgsfield HappyWan multi-reference video generation with an open-weights
Wan 2.2 (`Wan2.2-I2V-A14B` FLF2V) keyframe-chaining + FFmpeg stitching/upscaling workflow.

Supported Providers:
  1. `fal`         : fal.ai serverless Wan 2.2 FLF2V API (requires `FAL_KEY`)
  2. `dashscope`   : Alibaba Cloud Model Studio `wan2.2-kf2v-flash` (requires `DASHSCOPE_API_KEY`)
  3. `comfyui`     : Self-hosted / remote ComfyUI Wan 2.2 14B FLF2V endpoint (`COMFYUI_URL`)
  4. `local-dolly` : Zero-cost offline 2.5D perspective depth-dolly synthesizer (1920x1080 @ 30fps)

Usage Examples:
  # Live Wan 2.2 FLF2V via fal.ai (no Higgsfield needed):
  FAL_KEY=... python3 scripts/generate_walkthrough_wan22.py \
      --provider fal \
      --keyframes public/media/photos/t2-unit-entry.jpg public/media/photos/t2-unit-mid.jpg public/media/photos/t2-unit-window.jpg \
      --output public/media/walkthroughs/t2-walkthrough.mp4

  # Local offline 1080p perspective dolly walkthrough (no API key needed):
  python3 scripts/generate_walkthrough_wan22.py \
      --provider local-dolly \
      --keyframes public/media/photos/t2-unit-entry.jpg public/media/photos/t2-unit-mid.jpg public/media/photos/t2-unit-window.jpg \
      --output public/media/walkthroughs/t2-walkthrough.mp4
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import List

import numpy as np
import requests
from PIL import Image

DEFAULT_WALKTHROUGH_PROMPT = (
    "Create a realistic walkthrough of this space using the references. "
    "Move slowly forward at eye level in one smooth shot. "
    "Keep the layout, furniture and lighting exactly as shown. "
    "Don't add, remove or move anything."
)


def encode_image_data_uri(path: Path) -> str:
    mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    b64 = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def generate_segment_fal(first_img: Path, last_img: Path, prompt: str, out_mp4: Path) -> None:
    api_key = os.environ.get("FAL_KEY")
    if not api_key:
        raise RuntimeError("Missing FAL_KEY environment variable for --provider fal.")

    endpoint = os.environ.get("FAL_WAN22_ENDPOINT", "https://queue.fal.run/fal-ai/wan-flf2v")
    headers = {"Authorization": f"Key {api_key}", "Content-Type": "application/json"}
    payload = {
        "prompt": prompt,
        "start_image_url": encode_image_data_uri(first_img),
        "end_image_url": encode_image_data_uri(last_img),
        "resolution": "720p",
        "num_frames": 81,
        "frames_per_second": 16,
        "aspect_ratio": "16:9",
    }
    resp = requests.post(endpoint, headers=headers, json=payload, timeout=60)
    resp.raise_for_status()
    job = resp.json()
    status_url = job["status_url"]
    response_url = job["response_url"]

    while True:
        st = requests.get(status_url, headers=headers, timeout=30).json()
        if st.get("status") == "COMPLETED":
            break
        if st.get("status") in {"FAILED", "CANCELLED"}:
            raise RuntimeError(f"Wan 2.2 fal.ai job failed: {st}")
        time.sleep(4)

    result = requests.get(response_url, headers=headers, timeout=60).json()
    video_url = result["video"]["url"]
    video_bytes = requests.get(video_url, timeout=120).content
    out_mp4.write_bytes(video_bytes)


def generate_segment_dashscope(first_img: Path, last_img: Path, prompt: str, out_mp4: Path) -> None:
    api_key = os.environ.get("DASHSCOPE_API_KEY")
    if not api_key:
        raise RuntimeError("Missing DASHSCOPE_API_KEY environment variable for --provider dashscope.")

    base_url = os.environ.get(
        "DASHSCOPE_BASE_URL",
        "https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/image2video/video-synthesis",
    )
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "X-DashScope-Async": "enable",
    }
    payload = {
        "model": os.environ.get("DASHSCOPE_WAN_MODEL", "wan2.2-kf2v-flash"),
        "input": {
            "prompt": prompt,
            "first_frame_url": encode_image_data_uri(first_img),
            "last_frame_url": encode_image_data_uri(last_img),
        },
        "parameters": {"resolution": "720P", "prompt_extend": False},
    }
    resp = requests.post(base_url, headers=headers, json=payload, timeout=60)
    resp.raise_for_status()
    task_id = resp.json()["output"]["task_id"]
    poll_url = f"https://dashscope-intl.aliyuncs.com/api/v1/tasks/{task_id}"

    while True:
        status_resp = requests.get(poll_url, headers={"Authorization": f"Bearer {api_key}"}, timeout=30).json()
        task_status = status_resp["output"]["task_status"]
        if task_status == "SUCCEEDED":
            video_url = status_resp["output"]["video_url"]
            out_mp4.write_bytes(requests.get(video_url, timeout=120).content)
            return
        if task_status in {"FAILED", "CANCELED"}:
            raise RuntimeError(f"Wan 2.2 DashScope task failed: {status_resp}")
        time.sleep(5)


def generate_segment_comfyui(first_img: Path, last_img: Path, prompt: str, out_mp4: Path) -> None:
    comfy_url = os.environ.get("COMFYUI_URL")
    if not comfy_url:
        raise RuntimeError("Missing COMFYUI_URL environment variable for --provider comfyui.")

    workflow_template = os.environ.get("COMFYUI_WAN22_WORKFLOW_JSON")
    if not workflow_template or not Path(workflow_template).exists():
        raise RuntimeError(
            "Provide COMFYUI_WAN22_WORKFLOW_JSON pointing to your exported ComfyUI Wan 2.2 FLF2V API workflow JSON."
        )

    for img in (first_img, last_img):
        with img.open("rb") as fh:
            requests.post(f"{comfy_url.rstrip('/')}/upload/image", files={"image": fh}, timeout=60).raise_for_status()

    workflow = json.loads(Path(workflow_template).read_text())
    raw = json.dumps(workflow)
    raw = raw.replace("__FIRST_FRAME__", first_img.name).replace("__LAST_FRAME__", last_img.name)
    raw = raw.replace("__PROMPT__", prompt.replace('"', '\\"'))
    queued = requests.post(f"{comfy_url.rstrip('/')}/prompt", json={"prompt": json.loads(raw)}, timeout=30).json()
    prompt_id = queued["prompt_id"]

    while True:
        hist = requests.get(f"{comfy_url.rstrip('/')}/history/{prompt_id}", timeout=30).json()
        if prompt_id in hist:
            outputs = hist[prompt_id].get("outputs", {})
            for node_out in outputs.values():
                gifs = node_out.get("gifs") or node_out.get("videos") or []
                if gifs:
                    item = gifs[0]
                    params = {
                        "filename": item["filename"],
                        "subfolder": item.get("subfolder", ""),
                        "type": item.get("type", "output"),
                    }
                    vid = requests.get(f"{comfy_url.rstrip('/')}/view", params=params, timeout=120).content
                    out_mp4.write_bytes(vid)
                    return
            raise RuntimeError(f"ComfyUI job completed without video output: {outputs}")
        time.sleep(4)


def stitch_and_upscale_segments(segments: List[Path], output_path: Path) -> None:
    """
    Trims 1 boundary frame from non-final 5s Wan 2.2 FLF2V segments so consecutive
    keyframes do not stutter on duplicate anchor frames, then upscales 720p -> 1080p Lanczos.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        trimmed: List[Path] = []
        for idx, seg in enumerate(segments):
            if idx < len(segments) - 1:
                t_seg = tmp / f"trimmed_{idx:02d}.mp4"
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        str(seg),
                        "-vf",
                        "trim=start_frame=0:end_frame=80,setpts=PTS-STARTPTS",
                        "-an",
                        "-c:v",
                        "libx264",
                        "-crf",
                        "16",
                        str(t_seg),
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                trimmed.append(t_seg)
            else:
                trimmed.append(seg)

        concat_list = tmp / "concat.txt"
        concat_list.write_text("\n".join(f"file '{p}'" for p in trimmed))

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_list),
                "-vf",
                "fps=24,scale=1920:1080:flags=lanczos,unsharp=3:3:0.4:3:3:0.0",
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(output_path),
            ],
            check=True,
        )


def _sample_perspective_dolly(
    img_arr: np.ndarray,
    zoom: float,
    dolly_strength: float,
    sway_x: float,
    sway_y: float,
    norm_x: np.ndarray,
    norm_y: np.ndarray,
    r2: np.ndarray,
) -> np.ndarray:
    """
    Applies a 2.5D forward eye-level rectilinear camera push:
    peripheral walls/floor/ceiling expand radially slightly faster than the central
    window vanishing point, mimicking forward physical translation through a room.
    """
    h, w, _ = img_arr.shape
    radial_factor = 1.0 + dolly_strength * r2
    eff_zoom = zoom * radial_factor

    src_nx = (norm_x / eff_zoom) + sway_x
    src_ny = (norm_y / eff_zoom) + sway_y

    px = np.clip((src_nx * 0.5 + 0.5) * (w - 1), 0.0, w - 1.001)
    py = np.clip((src_ny * 0.5 + 0.5) * (h - 1), 0.0, h - 1.001)

    x0 = px.astype(np.int32)
    y0 = py.astype(np.int32)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)

    wx = (px - x0)[..., None].astype(np.float32)
    wy = (py - y0)[..., None].astype(np.float32)

    Ia = img_arr[y0, x0]
    Ib = img_arr[y0, x1]
    Ic = img_arr[y1, x0]
    Id = img_arr[y1, x1]

    top = Ia * (1.0 - wx) + Ib * wx
    bot = Ic * (1.0 - wx) + Id * wx
    out = top * (1.0 - wy) + bot * wy
    return np.clip(out, 0, 255).astype(np.uint8)


def render_local_perspective_dolly(
    keyframes: List[Path],
    output_path: Path,
    width: int = 1920,
    height: int = 1080,
    fps: int = 30,
    seconds_per_segment: float = 4.0,
) -> None:
    """
    Offline 1080p walkthrough synthesizer using reference-locked interior photographs.
    Matches forward scale & vanishing-point perspective across consecutive keyframes.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)
    loaded: List[np.ndarray] = []
    for kf in keyframes:
        im = Image.open(kf).convert("RGB").resize((width, height), Image.Resampling.LANCZOS)
        loaded.append(np.asarray(im, dtype=np.float32))

    num_segments = len(loaded) - 1
    total_frames = max(1, int(round(num_segments * seconds_per_segment * fps)))

    ys = np.linspace(-1.0, 1.0, height, dtype=np.float32)
    xs = np.linspace(-1.0, 1.0, width, dtype=np.float32)
    norm_x, norm_y = np.meshgrid(xs, ys)
    # Vanishing point slightly above vertical center (eye-level horizon toward window)
    r2 = (norm_x ** 2) * 0.65 + ((norm_y + 0.04) ** 2) * 0.85

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-vcodec",
        "rawvideo",
        "-s",
        f"{width}x{height}",
        "-pix_fmt",
        "rgb24",
        "-r",
        str(fps),
        "-i",
        "-",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(output_path),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    try:
        for frame_idx in range(total_frames):
            global_t = frame_idx / max(1, total_frames - 1)
            # Smooth ease-in-out velocity curve across the whole walkthrough
            eased_global = global_t * global_t * (3.0 - 2.0 * global_t)
            seg_pos = eased_global * num_segments
            seg_idx = min(int(seg_pos), num_segments - 1)
            local_t = seg_pos - seg_idx

            img_a = loaded[seg_idx]
            img_b = loaded[seg_idx + 1]

            # Subtle eye-level steadicam gait micro-motion
            phase = global_t * math.pi * 2.0 * (1.8 * num_segments)
            sway_x = math.sin(phase * 0.5) * 0.0032
            sway_y = math.cos(phase) * 0.0024

            # Image A pushes forward 1.00x -> 1.28x while Image B enters from 0.999 -> 1.14x
            # Wait: keeping zoom >= 1.0 avoids border clamping, so A goes 1.00 -> 1.28
            # and B goes 1.00 -> 1.10 during the overlap window, handing off smoothly!
            zoom_a = 1.0 + 0.28 * local_t
            dolly_a = 0.09 * local_t

            # Smooth cross-blend window across middle-to-late portion of segment
            blend_start, blend_end = 0.22, 0.88
            if local_t <= blend_start:
                frame = _sample_perspective_dolly(img_a, zoom_a, dolly_a, sway_x, sway_y, norm_x, norm_y, r2)
            elif local_t >= blend_end:
                post_t = (local_t - blend_start) / (1.0 - blend_start)
                zoom_b = 1.0 + 0.08 * post_t
                dolly_b = 0.025 * post_t
                frame = _sample_perspective_dolly(img_b, zoom_b, dolly_b, sway_x, sway_y, norm_x, norm_y, r2)
            else:
                u = (local_t - blend_start) / (blend_end - blend_start)
                alpha = u * u * (3.0 - 2.0 * u)
                post_t = (local_t - blend_start) / (1.0 - blend_start)
                zoom_b = 1.0 + 0.08 * post_t
                dolly_b = 0.025 * post_t

                fa = _sample_perspective_dolly(img_a, zoom_a, dolly_a, sway_x, sway_y, norm_x, norm_y, r2)
                fb = _sample_perspective_dolly(img_b, zoom_b, dolly_b, sway_x, sway_y, norm_x, norm_y, r2)
                frame = np.clip(fa.astype(np.float32) * (1.0 - alpha) + fb.astype(np.float32) * alpha, 0, 255).astype(
                    np.uint8
                )

            proc.stdin.write(frame.tobytes())

        proc.stdin.close()
        stderr_bytes = proc.stderr.read() if proc.stderr else b""
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"FFmpeg encoding failed ({ret}): {stderr_bytes.decode('utf-8', errors='replace')}")
    finally:
        if proc.stdin and not proc.stdin.closed:
            proc.stdin.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Wan 2.2 FLF2V Interior Walkthrough Generator")
    parser.add_argument(
        "--provider",
        choices=["fal", "dashscope", "comfyui", "local-dolly"],
        default="local-dolly",
        help="Wan 2.2 execution backend (`fal`, `dashscope`, `comfyui`, or offline `local-dolly`).",
    )
    parser.add_argument(
        "--keyframes",
        nargs="+",
        required=True,
        help="Ordered interior reference images along the forward walking path (at least 2).",
    )
    parser.add_argument("--output", required=True, help="Target 1080p MP4 file path.")
    parser.add_argument("--prompt", default=DEFAULT_WALKTHROUGH_PROMPT, help="Walkthrough motion prompt.")
    parser.add_argument("--seconds-per-segment", type=float, default=4.2, help="Duration per segment for local-dolly.")
    args = parser.parse_args()

    keyframes = [Path(p) for p in args.keyframes]
    if len(keyframes) < 2:
        raise ValueError("Provide at least 2 ordered keyframe images for First-Last-Frame walkthrough generation.")
    for kf in keyframes:
        if not kf.exists():
            raise FileNotFoundError(f"Keyframe image not found: {kf}")

    out_path = Path(args.output)
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("`ffmpeg` is required on PATH.")

    if args.provider == "local-dolly":
        print(f"[Wan2.2 Pipeline | local-dolly] Synthesizing 1920x1080 walkthrough from {len(keyframes)} keyframes...")
        render_local_perspective_dolly(
            keyframes=keyframes,
            output_path=out_path,
            seconds_per_segment=args.seconds_per_segment,
        )
        print(f"[Wan2.2 Pipeline] Saved ready-to-play 1080p walkthrough -> {out_path}")
        return 0

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        segments: List[Path] = []
        for idx in range(len(keyframes) - 1):
            first_kf, last_kf = keyframes[idx], keyframes[idx + 1]
            seg_out = tmp / f"wan22_seg_{idx:02d}.mp4"
            print(f"[Wan2.2 FLF2V | {args.provider}] Generating segment {idx + 1}/{len(keyframes) - 1}: "
                  f"{first_kf.name} -> {last_kf.name}")
            if args.provider == "fal":
                generate_segment_fal(first_kf, last_kf, args.prompt, seg_out)
            elif args.provider == "dashscope":
                generate_segment_dashscope(first_kf, last_kf, args.prompt, seg_out)
            elif args.provider == "comfyui":
                generate_segment_comfyui(first_kf, last_kf, args.prompt, seg_out)
            segments.append(seg_out)

        print(f"[Wan2.2 FLF2V] Stitching {len(segments)} segment(s) and upscaling to 1920x1080...")
        stitch_and_upscale_segments(segments, out_path)
        print(f"[Wan2.2 FLF2V] Saved 1080p walkthrough -> {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
