#!/usr/bin/env python3
"""
GTA Realtor 9:16 Vertical Social Reel Exporter (Instagram Reels / TikTok / Shorts)
==================================================================================
Converts any 16:9 1080p Wan 2.2 FLF2V walkthrough MP4 into a 1080x1920 (9:16)
vertical social Reel with smooth horizontal camera drift, top/bottom editorial
overlays, CAD pricing/specs, and Ontario RECO (Oct 2026) AI motion disclosure.

Usage:
  python3 scripts/export_social_reel.py \
    --input public/media/walkthroughs/gta-sq1-walkthrough.mp4 \
    --output public/media/walkthroughs/gta-sq1-reel-9x16.mp4 \
    --badge "SQUARE ONE · MISSISSAUGA" \
    --headline "38th Floor · 2BR + Den Wrap Balcony" \
    --subline "$629,900 ($2,750/mo) · 945 + 185 Sq Ft · Hurontario LRT" \
    --agent "Maya Patel · Royal Heritage Realty, Brokerage"
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
        if bold
        else [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]
    )
    for fp in candidates:
        if Path(fp).exists():
            return ImageFont.truetype(fp, size=size)
    return ImageFont.load_default()


def build_overlay_png(
    out_png: Path,
    badge: str,
    headline: str,
    subline: str,
    agent: str,
    width: int = 1080,
    height: int = 1920,
) -> None:
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Top & bottom cinematic gradient scrims for crisp legibility
    for y in range(340):
        alpha = int(165 * (1.0 - y / 340.0) ** 1.6)
        draw.line([(0, y), (width, y)], fill=(12, 11, 10, alpha))

    for y in range(height - 470, height):
        prog = (y - (height - 470)) / 470.0
        alpha = int(218 * (prog ** 1.35))
        draw.line([(0, y), (width, y)], fill=(12, 11, 10, alpha))

    font_badge = _load_font(24, bold=True)
    font_head = _load_font(44, bold=True)
    font_sub = _load_font(28, bold=False)
    font_agent = _load_font(24, bold=True)
    font_reco = _load_font(20, bold=False)

    # Top neighbourhood badge pill
    pad_x, pad_y = 24, 12
    bbox = draw.textbbox((0, 0), badge, font=font_badge)
    bw = (bbox[2] - bbox[0]) + pad_x * 2
    bh = (bbox[3] - bbox[1]) + pad_y * 2
    bx, by = 64, 86
    draw.rounded_rectangle(
        [(bx, by), (bx + bw, by + bh)],
        radius=12,
        fill=(22, 20, 18, 210),
        outline=(216, 162, 88, 220),
        width=2,
    )
    draw.text((bx + pad_x, by + pad_y - 2), badge, font=font_badge, fill=(232, 182, 108, 255))

    # Bottom editorial caption card
    base_y = height - 340
    draw.text((64, base_y), headline, font=font_head, fill=(248, 244, 236, 255))
    draw.text((64, base_y + 62), subline, font=font_sub, fill=(218, 208, 192, 245))

    # Thin brass divider line
    draw.line([(64, base_y + 118), (width - 64, base_y + 118)], fill=(216, 162, 88, 140), width=2)

    if agent:
        draw.text((64, base_y + 138), agent, font=font_agent, fill=(232, 182, 108, 255))

    # Mandatory Ontario RECO (Oct 2026) AI Disclosure line
    reco_text = "RECO Disclosure: AI-synthesized motion from actual listing photos (no structural edits)."
    draw.text((64, base_y + 184), reco_text, font=font_reco, fill=(182, 174, 162, 230))

    overlay.save(out_png, "PNG")


def export_vertical_reel(
    input_mp4: Path,
    output_mp4: Path,
    badge: str,
    headline: str,
    subline: str,
    agent: str,
) -> None:
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpdir:
        overlay_png = Path(tmpdir) / "reel_overlay.png"
        build_overlay_png(overlay_png, badge=badge, headline=headline, subline=subline, agent=agent)

        # Scale 16:9 1080p up to height=1920 (width=3413), then apply gentle horizontal pan across center
        vf = (
            "[0:v]scale=-2:1920:flags=lanczos,"
            "crop=1080:1920:'(iw-1080)*0.5 + (iw-1080)*0.12*sin(t*0.55)':0[bg];"
            "[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]"
        )

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(input_mp4),
                "-i",
                str(overlay_png),
                "-filter_complex",
                vf,
                "-map",
                "[v]",
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "19",
                "-movflags",
                "+faststart",
                str(output_mp4),
            ],
            check=True,
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="Export 9:16 Vertical Realtor Reel from 16:9 Walkthrough MP4")
    parser.add_argument("--input", required=True, help="Source 16:9 MP4 walkthrough path.")
    parser.add_argument("--output", required=True, help="Output 9:16 (1080x1920) MP4 Reel path.")
    parser.add_argument("--badge", default="GTA · ONTARIO MLS TOUR")
    parser.add_argument("--headline", required=True)
    parser.add_argument("--subline", required=True)
    parser.add_argument("--agent", default="")
    args = parser.parse_args()

    src = Path(args.input)
    if not src.exists():
        raise FileNotFoundError(f"Input walkthrough video not found: {src}")

    dst = Path(args.output)
    print(f"[GTA 9:16 Reel Exporter] Rendering 1080x1920 vertical Reel -> {dst}")
    export_vertical_reel(
        input_mp4=src,
        output_mp4=dst,
        badge=args.badge,
        headline=args.headline,
        subline=args.subline,
        agent=args.agent,
    )
    print(f"[GTA 9:16 Reel Exporter] Done -> {dst}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
