# Feasibility Analysis & Implementation Plan: Photo-to-3D Interactive Website + AI Video Walkthrough

## Goal Description

Evaluate whether the end-to-end workflow demonstrated in the **Dubai From My Window** showcase (`dubai-from-my-window.badxstudio.chatgpt.site`) and **Higgsfield MCP** (`higgsfield.ai/mcp`) is achievable using **Gemini 4 Carbon** (here in Google Antigravity) versus **GPT-6.3 Astra** (in ChatGPT / Codex), determine whether **Higgsfield** can be replaced by **Wan 2.2**, and establish a ready-to-execute architectural plan to build this workflow.

> [!TIP]
> **Executive Verdict — Yes, 100% Achievable (With or Without Higgsfield):**
> 1. **Gemini 4 Carbon vs. GPT-6.3 Astra:** Both frontier models can execute the full 4-stage pipeline end-to-end (multimodal spatial estimation from photos/video, procedural Three.js/Blender 3D city synthesis with day/night shaders, API/MCP video tool orchestration, and responsive mouse/touch UI assembly).
> 2. **Higgsfield vs. Wan 2.2:** **You do not need Higgsfield** if you use **Wan 2.2**. In fact, **Wan 2.2 is not hosted on Higgsfield** (Higgsfield only hosts newer proprietary Wan models: `HappyWan`, `Wan 3.0`, `Wan 2.7`, and `Wan 2.6`). Using open-weights **Wan 2.2** (`Wan2.2-I2V-A14B` via serverless API or local ComfyUI GPU) eliminates Higgsfield subscriptions/credits, requiring only one architectural adaptation: replacing HappyWan's single-call multi-reference input with **Wan 2.2 First-Last-Frame (`FLF2V`) keyframe chaining + `ffmpeg` stitching**.

---

## 1. What the Showcase & Higgsfield MCP Actually Do Under the Hood

### A. `dubai-from-my-window.badxstudio.chatgpt.site`
Live DOM and media inspection revealed that the link itself is a lightweight **static editorial case study** (~10.8 KB vanilla HTML/CSS/JS, 0 `<canvas>` elements, pre-rendered `.mp4`/`.webp` media) titled *"Harnessing the Power of ChatGPT 6.3 Astra & Higgsfield Happy Wan"*. It documents how BadxStudio built an interactive 3D Downtown Dubai real-estate website in **4 steps**:

![Showcase Step 2 Prompt and Day/Night 3D Render](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/50fe3160-8e40-43e5-a3b6-adc2b5729a27/browser_evidence/75049390b7a8b396bbd81fdb9d4480d0/final_step_44.png)

1. **Step 1 — Capture Reference Media:** 42 overlapping smartphone photos + 1 slow video pan of Downtown Dubai (*Address Residences Dubai Opera* stepped towers, Sheikh Zayed Road lanes, palm crossing) + optional known scale measurement, placed in a local project folder.
2. **Step 2 — 3D Scene Reconstruction & WebGL App:**
   - *Verbatim Prompt:* `"Use my photos and videos to recreate this place in 3D. Aim for a photorealistic, one-to-one match. Keep the sizes, distances, materials and lighting as close to the real place as possible. Tell me where you had to estimate. Then build an interactive website where visitors can [describe what they can do and what they’ll see]."`
   - *How it actually renders "photorealistic" 3D:* As visible in the Day/Night split above, the coding agent does **not** run heavy photogrammetry inside model weights. Instead, it combines **parametric 3D architectural massing** (stepped tower extrusions, podiums, highway ramps, moving vehicle instances), **photo-projected facade/skybox horizon textures**, and **procedural PBR glass + night emissive window grid shaders** driven by a continuous time-of-day lighting slider. *(The author notes Blender was only used to replay the build and can be skipped in favor of direct WebGL/Three.js code.)*
3. **Step 3 — AI Interior Video Walkthrough:**
   - *Verbatim Prompt:* `"Create a realistic walkthrough of this space using the references. Move slowly forward at eye level in one smooth shot. Keep the layout, furniture and lighting exactly as shown. Don’t add, remove or move anything."`
   - *How it worked:* Sent **3 Property Finder listing photos + 1 sample floor plan** simultaneously under `References` to **HappyWan on Higgsfield** to produce one **8-second 1080p clip** moving from the living room toward the windows (trimmed at the end to remove a hallucinated sliding door).
4. **Step 4 — Interactive Assembly & Device QA:**
   - *Verbatim Prompt:* `"Finish the website. Match each photo, plan and video to the right place in the scene. Let visitors explore with a mouse or a touchscreen, open the details and return to the 3D view. Test each interaction on a phone and a computer, then open the site for me to review."`

### B. `higgsfield.ai/mcp`
- **Hosted Endpoint:** `https://mcp.higgsfield.ai/mcp` (Streamable HTTP MCP server using browser OAuth) plus `@higgsfield/cli` (`npm i -g @higgsfield/cli`) and a separate pay-as-you-go REST API (`open.higgsfield.ai`).
- **5 Core MCP Tools:** `Generate image`, `Generate video`, `GPU` (cloud GPU instances for Blender/custom models), `Translate video`, and `Edit`.
- **Important Billing Catch:** Higgsfield's pricing terms explicitly state that *"Unlimited models and Free Generations on plans are accessible only via higgsfield.ai and are not accessible on MCP/CLI."* Every MCP/CLI call consumes paid credits (e.g., `10 credits / 5s` on HappyWan 720p; plans start at `$19/mo` annual for 270 credits), whereas Open Higgsfield REST API bills pay-as-you-go (`$0.05/s` for HappyWan, `$0.0375/s` for Wan 3.0).

---

## 2. Capability Matrix: Gemini 4 Carbon (Antigravity) vs. GPT-6.3 Astra (ChatGPT / Codex)

| Pipeline Stage | Gemini 4 Carbon (Google Antigravity) | GPT-6.3 Astra (OpenAI ChatGPT / Codex) | Feasibility Verdict |
| :--- | :--- | :--- | :--- |
| **1. Multimodal Spatial Ingestion** *(42 photos + slow video pan)* | Native image, video, audio, and PDF reading up to 100 MB per file; deep multi-step reasoning (#1 CursorBench 4.0); can shard large photo batches across `/swarm` or parallel subagents. | Native image, audio, and video token processing (released Dec 11, 2026); strong visual design and spatial estimation in Codex. | **Tie — 100% Capable** |
| **2. 3D City & Shader Code Generation** *(Three.js / Blender `bpy`)* | Generates parametric Three.js / WebGL scenes, custom GLSL day/night emissive shaders, and headless Blender Python (`bpy`) `.glb` pipelines directly in the workspace. | Generates equivalent procedural Three.js / WebGL scenes, shaders, and Blender `bpy` scripts in Codex. | **Tie — 100% Capable** |
| **3. Higgsfield MCP / API Integration** | **Local App/IDE/CLI:** Native Streamable HTTP MCP in `.agents/mcp_config.json` (`"url": "https://mcp.higgsfield.ai/mcp"`). **Remote Cloud VM:** Uses Open Higgsfield REST API or Wan 2.2 REST API via secure HTTP credential card (headless VM cannot run interactive browser OAuth). | **ChatGPT Work:** 1-click built-in `@Higgsfield` OAuth plugin. **Codex CLI:** Uses `@higgsfield/cli` (`higgsfield auth login` on local machine) or REST API keys. | **Full Parity** *(transport differs only in remote headless VMs vs. local desktop)* |
| **4. Wan 2.2 Integration** *(No Higgsfield)* | Calls Wan 2.2 `FLF2V` serverless REST APIs (fal.ai, DashScope, Replicate, SiliconFlow) or drives local ComfyUI API + runs `ffmpeg` stitching/upscaling autonomously. | Same REST API or local ComfyUI scripting workflow via Codex terminal. | **Tie — 100% Capable** |
| **5. Automated Visual & Mobile QA** | Built-in `browser` subagent opens the live Three.js app, tests raycasted tower hover/clicks, drags the day/night slider, and captures verified desktop + mobile screenshots. | Codex / ChatGPT Sites preview and browser testing. | **Tie — 100% Capable** |

---

## 3. Video Generation Deep Dive: Higgsfield (HappyWan) vs. Wan 2.2

```mermaid
flowchart LR
    subgraph Original["Showcase Pipeline (Higgsfield HappyWan)"]
        A1["3 Listing Photos + 1 Floor Plan"] --> B1["Higgsfield MCP / HappyWan"]
        B1 --> C1["Single 8s 1080p Walkthrough MP4"]
    end

    subgraph Wan22["Proposed Higgsfield-Free Pipeline (Wan 2.2 FLF2V)"]
        A2["3 Listing Photos + Floor Plan"] --> B2["Gemini 4 Carbon Spatial Ordering"]
        B2 --> C2["Keyframe Pair 1: Entry to Living"]
        B2 --> D2["Keyframe Pair 2: Living to Window"]
        C2 --> E2["Wan2.2-I2V-A14B (FLF2V 5s 720p)"]
        D2 --> F2["Wan2.2-I2V-A14B (FLF2V 5s 720p)"]
        E2 --> G2["FFmpeg Stitch + Trim + 1080p Upscale"]
        F2 --> G2
        G2 --> H2["Seamless 8-10s 1080p Walkthrough MP4"]
    end
```

### Key Technical Differences & Trade-offs

| Dimension | Option A: Wan 2.2 Serverless API *(Recommended without Higgsfield)* | Option B: Wan 2.2 Self-Hosted Local GPU | Option C: Higgsfield Open API (`HappyWan` / `Wan 3.0`) |
| :--- | :--- | :--- | :--- |
| **Model Variant** | `Wan2.2-I2V-A14B` (`FLF2V` First-Last-Frame) | `Wan2.2-I2V-A14B` (~80 GB VRAM) or `Wan2.2-TI2V-5B` (~24 GB VRAM) | `HappyWan` or `Wan 3.0` *(Wan 2.2 is not on Higgsfield)* |
| **Higgsfield Needed?** | **No** (fal.ai, Alibaba DashScope, SiliconFlow, Replicate) | **No** (Apache 2.0 open-weights via ComfyUI / Diffusers) | **Yes** (`open.higgsfield.ai` API key; no monthly plan needed) |
| **Reference Conditioning** | **1 Start Frame (`I2V`)** or **First + Last Frame (`FLF2V`)** per clip | **1 Start Frame** or **First + Last Frame (`FLF2V`)** (+ VACE / SVI 2.0 Pro extensions) | **Up to 70 reference images** (HappyWan) or **20 refs** (Wan 3.0) in one call |
| **Native Resolution & Length** | `1280x720` (720p), 81 frames @ 16 fps (~5s/segment), silent | `1280x720` (720p), ~5s/segment (or 15-20s+ with SVI 2.0 Pro), silent | Native `1920x1080` (1080p), 2-45s single shot, native audio |
| **Estimated Cost per 8-10s Tour** | `~$0.40 - $0.58` (2 x 5s clips @ `~$0.20-$0.29/clip`) | `$0.00` marginal API cost (requires external GPU host; remote VM has no GPU) | `~$0.30 - $0.40` (`8s` @ `$0.0375/s` Wan 3.0 or `$0.05/s` HappyWan) |
| **Architectural Consistency** | **Very High at anchors** (`FLF2V` locks exact start & end listing photos, reducing mid-room layout drift) | **Very High at anchors** (`FLF2V` + optional ControlNet depth/canny) | **High**, though unanchored end frames can hallucinate (e.g., showcase's phantom sliding door) |

> [!IMPORTANT]
> **Why Wan 2.2 `FLF2V` Actually Solves a Problem the Showcase Hit:**
> In Step 4 of the Dubai showcase, the author noted that HappyWan hallucinated a sliding door out of nowhere near the end of the 8-second clip because multi-reference conditioning does not hard-constrain the final camera frame. By using **Gemini 4 Carbon** to read the floor plan, sort your room photos along a forward walking path (`Photo 1 -> Photo 2 -> Photo 3`), and drive **`Wan2.2-I2V-A14B` First-Last-Frame (`FLF2V`)** between consecutive real photos, both the beginning and end of each 5-second segment are locked to real photography. *(If a unit only has 1 photo + floor plan, we can generate a layout-consistent target keyframe first or fall back to single-image `Wan2.2-I2V-A14B`.)*

---

## User Review Required

> [!WARNING]
> **Two Environmental & Architectural Realities to Confirm Before Execution:**
> 1. **Parametric + Photo-Projected 3D vs. Dense Photogrammetry:** Like the BadxStudio showcase, an LLM-generated 3D scene from ~40 window photos produces **accurate architectural massing, photo-projected textures/backdrops, realistic PBR glass/emissive lighting, and interactive building hitboxes**—not millimeter-dense LiDAR/photogrammetry meshes of every balcony chair. (If dense 3D Gaussian Splatting / COLMAP photogrammetry were ever desired, it would require an external CUDA GPU worker.)
> 2. **Remote Cloud VM Constraints:** This Antigravity remote VM has **no local CUDA GPU** and **no interactive browser takeover for OAuth**. Therefore, if we build and run the video generator inside this VM, we will connect via an **HTTP API key** (prompted securely via a credential card—never pasted in chat) to a **Wan 2.2 serverless provider** (e.g., fal.ai / DashScope / Replicate) or **Open Higgsfield API** (`open.higgsfield.ai`).

---

## Open Questions

> [!NOTE]
> Please let me know how you would like to proceed on these 4 points:
> 1. **Analysis Only vs. Full Prototype Build:** Did you only need this feasibility assessment right now, or should we proceed to build an interactive 3D real-estate/place website here in Antigravity?
> 2. **Source Photos & Location:** Will you upload your own window/location photos, floor plan, and room photos into the workspace, or would you like me to build a working demonstration scene first?
> 3. **Video Pipeline Choice:** If generating walkthrough videos, do you prefer **Option A (Wan 2.2 `FLF2V` via Serverless API — zero Higgsfield)**, **Option B (connecting to your own remote ComfyUI / GPU Wan 2.2 server)**, or **Option C (Open Higgsfield REST API using `HappyWan` / `Wan 3.0`)**?
> 4. **3D Asset Path:** Do you want **direct Three.js procedural geometry + custom GLSL day/night shaders** (lighter, faster iteration, matches the showcase's "skip Blender" path), or **headless Blender (`bpy`) `.glb` asset generation + Three.js viewer** (exportable `.blend`/`.glb` files you can edit later in Blender)?

---

## Proposed Changes (If Approved for Implementation)

If you approve building the project here with **Gemini 4 Carbon + Wan 2.2**, we will scaffold a clean, self-contained project under `/home/antigravity/window-to-3d-web` organized into four modular layers.

### 1. Multimodal Spatial Analyzer & Scene Manifest

Reads uploaded exterior reference photos/video and interior unit photos/floor plans, documents exact measurements vs. spatial estimates (matching Step 2's prompt requirement), and writes a structured JSON scene graph.

#### [NEW] `window-to-3d-web/public/data/scene_manifest.json`
- Stores camera FoV/elevation, building footprints, height/setback tiers, road splines, interactive unit metadata (building name, rent/price, floor plan path, photo gallery, walkthrough video path), and explicit estimation notes.

---

### 2. AI Walkthrough Video Pipeline (Wan 2.2 `FLF2V` + `ffmpeg`)

Automates interior walkthrough generation from ordered room photos without Higgsfield.

#### [NEW] `window-to-3d-web/scripts/generate_walkthrough_wan22.py`
- Accepts 2+ ordered room reference images (sorted by Gemini 4 Carbon using the unit's floor plan) + eye-level dolly prompt:
  `"Create a realistic walkthrough of this space. Move slowly forward at eye level in one smooth shot. Keep the layout, furniture and lighting exactly as shown."`
- Submits asynchronous `Wan2.2-I2V-A14B` First-Last-Frame (`FLF2V`) jobs (`1280x720`, 81 frames @ 16 fps) via configurable REST provider (`FAL_KEY` / `DASHSCOPE_API_KEY` / `REPLICATE_API_TOKEN` or custom ComfyUI URL).
- Runs `ffmpeg` (`sudo apt-get install -y ffmpeg`) to trim duplicate boundary frames, concatenate segments smoothly, encode web-optimized H.264/MP4 (`-movflags +faststart`), and upscale to `1920x1080` Lanczos (`public/media/walkthroughs/<unit_id>.mp4`).

---

### 3. 3D Scene Engine & Day/Night Shader System

Builds the interactive 3D world in Three.js (plus optional headless Blender `bpy` `.glb` exporter if requested).

#### [NEW] `window-to-3d-web/src/scene/cityScene.js`
- Initializes `THREE.WebGLRenderer` (ACES Filmic tone mapping, soft shadow map), `OrbitControls` constrained to natural window/street viewpoints, horizon backdrop projection, animated instanced vehicle traffic along road splines, and GPU raycasting for hover/tap detection on towers.

#### [NEW] `window-to-3d-web/src/scene/shaders/architecturalMaterial.js`
- Custom PBR/shader uniforms driven by a `uTimeOfDay` (`0.0` Night -> `0.5` Golden Hour -> `1.0` Daylight) value: interpolates sun azimuth/elevation, atmospheric sky/fog, facade reflections, interior randomized emissive window grids, and streetlamp ribbons.

#### [NEW] `window-to-3d-web/scripts/build_blender_assets.py` *(Optional if Blender `.glb` path is chosen)*
- Headless `blender -b -P` script generating exportable `.blend` and compressed `.glb` tower meshes for `GLTFLoader`.

---

### 4. Responsive Web Application & Listing Drawer UI

Built with semantic HTML5, Vanilla CSS custom properties (no Tailwind, adhering to premium editorial typography and responsive contrast), and modular ES modules.

#### [NEW] `window-to-3d-web/index.html`
- Full-bleed WebGL viewport, floating building hover badge, time-of-day scrubber (`Day` / `Golden Hour` / `Night` chips + continuous slider), estimation transparency popover, and accessible `<dialog>` / slide-over property detail drawer.

#### [NEW] `window-to-3d-web/src/style.css`
- Responsive fluid layout supporting desktop cursor hover + mobile touch targets, side-by-side comparison tabs inside each unit drawer (`Walkthrough Video`, `Listing Photos`, `Floor Plan`).

#### [NEW] `window-to-3d-web/src/main.js`
- Wires `scene_manifest.json` data into the 3D scene, camera smooth-fly transitions when focusing a tower, and lazy playback of the Wan 2.2 walkthrough `<video>`.

---

## Verification Plan

### Automated Tests
1. **Media & Asset Integrity:**
   ```bash
   ffprobe -v error -select_streams v:0 -show_entries stream=width,height,duration,codec_name public/media/walkthroughs/*.mp4
   npm run build
   ```
   Confirms valid H.264 `1920x1080` MP4 streams (~8-10s duration) and zero bundle/module errors.

### Browser & Responsive Visual Verification
1. Start the local dev server as a background daemon (`npm run dev -- --port 5173`).
2. Invoke Antigravity's `browser` subagent across **Desktop (`1440x900`)** and **Mobile (`390x844`)** viewports to verify:
   - Zero WebGL/console errors and smooth 3D canvas initialization.
   - Dragging the lighting slider updates `uTimeOfDay` across Day, Golden Hour, and Night states.
   - Hovering/tapping a building displays its name and rent summary; clicking opens the unit drawer with synced listing photos, floor plan, and playable walkthrough video, and returns cleanly to the 3D camera view.
