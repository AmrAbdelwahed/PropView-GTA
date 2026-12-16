# Productionalization & Mississauga / Toronto / GTA Go-To-Market Plan

## Goal Description

Transform our single-scene `window-to-3d-web` prototype into a **multi-tenant, production-ready 3D View-Corridor & AI Walkthrough SaaS Platform** built specifically for **Mississauga, Toronto, and the Greater Toronto Area (GTA)**—while turning the viral *"Listing → AI Agent → Walkthrough Video → Sell to Owner"* concept into a **legally compliant, ban-proof, high-margin B2B sales machine**.

---

## 1. Reality Check: The Viral "Airbnb AI Walkthrough" Video (What Fails vs. What Actually Sells in the GTA)

You mentioned the viral video where someone grabs an Airbnb listing, feeds it to an AI agent to generate a walkthrough video, and sells it back to the host. Real-world post-mortems from founders who tested that exact workflow in 2026 expose **four fatal traps** if copied blindly—and show **exact pivots** that make it work profitably in Ontario:

> [!CAUTION]
> **Why the Raw Instagram "Airbnb Cold-DM" Workflow Breaks:**
> 1. **Airbnb Still Does Not Allow Listing Videos:** Airbnb's home listing editor accepts still photos only—there is no `.mp4` upload field, no YouTube/Vimeo embed support, and Airbnb strips off-platform links from descriptions and pre-booking messages.
> 2. **Automated Airbnb Account Bans:** Messaging hosts through Airbnb's booking inbox to pitch commercial services triggers Airbnb's anti-solicitation ban within days.
> 3. **Toronto & Mississauga Municipal STR Caps:** Both **City of Toronto** (principal-residence requirement, 180-night entire-home cap, mandatory `STR-` registration) and **City of Mississauga** (Short-Term Accommodation By-law `0289-2020` mandatory licence & principal-residence rule) heavily restrict casual multi-unit Airbnb investors.
> 4. **Photo Copyright & Canadian Anti-Spam Law (CASL):** Scraping a photographer's copyrighted images without consent creates copyright exposure, and cold B2B outreach in Canada must comply with **CASL** (conspicuous business publication relevance, sender physical address, and 1-click unsubscribe).

### The Winning GTA Pivot: Same AI Engine, 3 Better Buyer Segments

| Target Segment (GTA & Ontario) | Why They Urgently Need It in Late 2026 | Where They Publish Your Output | Willingness to Pay |
| :--- | :--- | :--- | :--- |
| **1. GTA Condo Resale & Lease Realtors** *(Square One, Port Credit, CityPlace, King West, Humber Bay, VMC)* | **Buyer's market glut:** Square One Mississauga sits at **5.5–5.7 months of condo inventory** (~245 active Square One listings, median `$499.9K`, 60+ days on market) and Toronto sits at **5.0+ months**. Agents already paid `$250` for HDR photos + `$100` for floor plans, and refuse to spend another `$250–$450` sending a videographer/Matterport tech on-site—especially on `$2,500/mo` condo leases or 45+ DOM stale listings. | **TRREB / REALTOR.ca Virtual Tour field**, HouseSigma, Condo.ca, **Instagram Reels / TikTok (`9:16`)**, WhatsApp client broadcasts. | **`$79 – $129` / listing** or **`$199/mo`** unlimited agent plan |
| **2. GTA Real Estate Photography Studios** *(White-Label B2B2C Channel)* | 40+ local GTA media agencies already shoot 20–60 listings/week and deliver HDR photos + CubiCasa/iGUIDE floor plans. They want a zero-labor digital upsell with no extra time on-site. | Delivered inside the studio's existing client delivery portal as an *"AI Cinema Reel + 3D Sun-View Microsite"* add-on. | **`$19 – $29` wholesale / listing** (studio resells at `$99+`; zero CAC for you) |
| **3. Professional Ontario STR & Corporate Housing Managers** *(B2B Direct-Booking Portfolios)* | Multi-property managers (15–150 units: Toronto 28+ day executive suites, Port Credit waterfront, plus GTA-owned **Niagara-on-the-Lake, Blue Mountain & Muskoka** cottages) drive bookings via **Direct-Booking websites (Guesty / Hostaway)** and **Instagram Reels** to bypass Airbnb's 15% fee. | Direct-booking property pages, Instagram Reels / YouTube Shorts ads, Google Vacation Rentals. | **`$99 / unit`** or **`$299 – $599/mo`** portfolio retainer |

---

## 2. What's Missing? Technical Gap Analysis (Prototype → Production SaaS)

Our current `window-to-3d-web` prototype proves the visual UX, custom shaders, and `Wan 2.2 FLF2V` keyframe pipeline, but it is single-tenant and hardcoded to one procedural skyline. Below is the complete production architecture required for any address in Mississauga, Toronto, or the GTA:

```mermaid
flowchart LR
    subgraph Ingest["1. Opt-In Ingestion & AI Storyboard"]
        A["Agent Uploads Photos + Floor Plan (or Authorized MLS/STR Feed)"] --> B["Gemini 4 Carbon Vision Classifier"]
        B --> C["Floor-Plan Topological Room Sorter + Cut Detector"]
    end

    subgraph Render["2. Serverless GPU & 3D Geo Engine"]
        C --> D["Serverless GPU Queue (Modal/RunPod): Wan 2.2 FLF2V"]
        D --> E["VLM Hallucination QC Gate + FFmpeg 16:9 & 9:16 Export"]
        A --> F["Address Geocoder + Floor Altitude + Google 3D Tiles / Toronto 3D Massing"]
    end

    subgraph Deliver["3. Ontario-Compliant Dual Delivery & Billing"]
        E --> G["Watermarked Preview Link + Stripe Pay-to-Unlock"]
        F --> G
        G --> H1["PropTx Article 6 Unbranded MLS Tour URL"]
        G --> H2["Branded Agent Lead Microsite + 9:16 IG/TikTok Reel"]
    end
```

### The 7 Missing Production Components

1. **Automated GTA 3D Skyline & Window-View Engine (Replacing Hardcoded `dubaiScene.js`):**
   - **Problem:** We cannot hand-model buildings for every condo at Hurontario & Burnhamthorpe (Absolute World / M City) or Front & Spadina.
   - **Solution:** Combine **Google Maps Platform Photorealistic 3D Tiles API** (via Three.js `3d-tiles-renderer` or CesiumJS—which already has full photogrammetric 3D coverage across Mississauga, Toronto, Vaughan, Markham, and Oakville) with **exact suite camera placement** (`latitude`, `longitude`, `ground_elevation + floor_number * 3.05m`, `balcony_compass_bearing`).
   - **GTA-Specific Value-Add:** True `43.6° N` seasonal solar ephemeris (letting buyers compare **December 4:40 PM sunset** vs. **June 9:00 PM golden hour** balcony light) plus 3D distance pins to **Hazel McCallion (Hurontario) LRT stops**, **Cooksville / Port Credit / Union GO Stations**, **Square One**, **Lake Ontario**, and highway ramps (`Hwy 403 / QEW / Gardiner`).

2. **AI Floor-Plan Storyboarder & Automated Hallucination QC:**
   - **Problem:** Listing folders have 20–40 unordered JPEGs. Feeding non-overlapping rooms (e.g., Bathroom → Kitchen) into `Wan 2.2 FLF2V` causes melted wall morphs.
   - **Solution:** Use **Gemini 4 Carbon / Flash** to read the 2D floor plan (standard on GTA listings via iGUIDE/CubiCasa) and group photos into **physically contiguous camera paths** (`Foyer → Kitchen → Living → Balcony`), inserting crisp editorial cuts between separate rooms (e.g., cutting cleanly into `Primary Suite → Ensuite`). After `Wan 2.2 FLF2V` generates each 5s segment, an automated Gemini video-token QC pass checks for structural hallucinations and re-seeds or trims before stitching.

3. **Ontario Regulatory Moat — PropTx Article 6 & RECO (Oct 2026) AI Compliance:**
   - **PropTx MLS® Article 6 (Dual Unbranded vs. Branded URLs):** TRREB/PropTx removes any MLS virtual tour placed in the *Unbranded* field if it contains an agent's name, brokerage logo, phone number, voiceover credit, branded URL slug, **or even the software vendor's own logo/name**. Production must auto-publish:
     - **Unbranded MLS URL (`viewtour.ca/u/<id>`):** Zero agent, brokerage, or vendor branding anywhere in the DOM, URL, or audio.
     - **Branded Marketing URL (`<agent>.viewtour.ca/<slug>`):** Full RECO-compliant brokerage name/designation, agent contact card, and **BrokerBay / Calendly "Book a Showing"** integration.
   - **PropTx Rule 5.01(a)/(d) & RECO October 2026 AI Guidance:** Prohibits AI edits that alter permanent property features (walls, windows, hydro poles, neighbouring towers) or include humans (`Rule 5.01(d)`), requires clear labeling of AI-generated/altered media, and requires DDF®/REALTOR.ca viewers to access the **original unaltered photos alongside any AI visual**. Our `Wan 2.2 FLF2V` photo-locked endpoints + `Compare All` photo/floor-plan drawer satisfy this natively when paired with an automated RECO disclosure badge.

4. **Dual `9:16` Vertical Social Reel + `16:9` MLS/Web Exporter:**
   - Realtors buy video primarily to win *new seller mandates* on Instagram Reels, TikTok, and YouTube Shorts. Production needs an automated `FFmpeg` `1080×1920` (`9:16`) smart-pan vertical export with kinetic typography (`"Square One · 38th Floor · Unobstructed Lake View · $2,650/mo"`), licensed music, and agent outro card.

5. **Async Serverless GPU Queue & CDN Video Streaming:**
   - Host Apache-2.0 `Wan2.2-I2V-A14B` (`FLF2V`) + `Real-ESRGAN` on **Modal.com** or **RunPod Serverless** (`A100-80GB` billed per-second: `~$0.15–$0.28` compute cost per full 25-second multi-room tour), queued via **BullMQ / Cloud Tasks**, delivering adaptive HLS video via **Cloudflare Stream / R2** so mobile buyers load instantly over 5G.

6. **Multi-Tenant Workspace, Watermarked Preview & Stripe Pay-to-Unlock:**
   - **Supabase / Neon Postgres + Clerk Auth + Stripe Checkout**: Enables both self-serve subscriptions and frictionless **"Watermarked Preview → 1-Click `$79` Unlock"** links where unwatermarked downloads and live MLS embed URLs activate automatically on `checkout.session.completed`.

7. **Buyer Engagement Telemetry & Lead Capture:**
   - Tracks unique visitors, average watch duration, which floor-plan pins buyers clicked most, and sends instant SMS/email seller-report summaries to the listing agent (*"Your 3D Sun-View & AI Walkthrough generated 142 views and 4 showing clicks this week"*—helping the agent justify price adjustments to their seller!).

---

## 3. Unit Economics, Pricing & GTA Sales Playbook

### Unit Economics (Per Property Listing)
- **Wan 2.2 `FLF2V` Serverless GPU (4–5 segments × 5s + 1080p upscale):** `~$0.22 – $0.35 CAD`
- **Gemini 4 Storyboard + Hallucination QC + TTS Voiceover (optional):** `~$0.04 – $0.08 CAD`
- **Cloudflare R2 / Stream + Google 3D Tiles Session Bandwidth:** `~$0.10 – $0.25 CAD`
- **Total COGS per Listing:** **`~$0.36 – $0.68 CAD`** → **`~95%+` Gross Margin** at a `$79 CAD` single-listing price!

### Recommended GTA Pricing Tiers (CAD)
1. **Single Listing Rescue (`$79 CAD` one-time):** 1080p `16:9` AI Walkthrough + `9:16` Vertical Instagram/TikTok Reel + PropTx Unbranded 3D Sun-View Tour URL + Branded Lead Page (hosted 6 months).
2. **GTA Top Producer (`$199 CAD / month`):** Up to 5 listings/month (`$39/listing` effective), custom brokerage branding preset, BrokerBay CTA button, seller analytics reports.
3. **Brokerage / GTA Photo Studio White-Label (`$499 CAD / month` + `$19/listing` over 20):** Custom domain (`tours.yourstudio.ca`), API/webhook ingestion, zero vendor branding anywhere.

### How to Sell It in Mississauga & Toronto (Step-by-Step Outbound Playbook)

1. **Channel 1 — The Compliant "45+ Days-on-Market Square One & Downtown Condo Rescue" (Immediate Cashflow):**
   - **Do NOT scrape & republish strangers' copyrighted photos unsolicited.**
   - Instead, build **3 jaw-dropping GTA flagship demos** using your own or licensed photos:
     1. *Square One / Absolute World & Hurontario Corridor High-Rise (Mississauga)*
     2. *Port Credit Waterfront Suite (Mississauga)*
     3. *King West / CityPlace CN Tower View Condo (Toronto)*
   - Identify active Mississauga (`L5B`, `L5G`, `L5M`) and Toronto (`M5V`, `M5J`, `M8V`) condo sales & leases sitting **45+ days on market without a virtual tour URL**.
   - Send a **CASL-compliant B2B email** + Instagram DM to the listing realtor's public business contact:
     > *"Saw your 2BR listing near Square One—tough condo inventory month with 5.6 months of supply. We built an Ontario PropTx-compliant tool that turns your existing HDR photos + floor plan into a 1080p Walkthrough Reel + interactive 3D Balcony Sun-View tour with zero site visit (here's a 15-second Mississauga Square One example: [link]). Reply with your MLS# if you want me to generate a free preview on one of your active listings today."*
   - The moment they reply *"Sure, try it on W1234567"*, you have **explicit written permission** from the listing agent! Feed the listing into your pipeline, send back the **watermarked preview link** in 10 minutes with a **`$79` Stripe Unlock** button, and upsell the `$199/mo` plan on checkout.

2. **Channel 2 — Mississauga / Oakville / Toronto Real Estate Photographer Partnerships (Scale Without Cold Outreach):**
   - Book 15-minute live demos with 20 local GTA real estate photography studios. Give them a free white-label partner portal: they pay `$0` upfront, tick *"Add AI Walkthrough Reel + 3D Sun-View Tour (+$99)"* on their order form, and keep `$75` profit per shoot while you net `$24` automatically.

3. **Channel 3 — Ontario Direct-Booking STR & Executive Rental Managers:**
   - Pitch GTA corporate housing operators (30+ day furnished suites for Pearson Airport / Meadowvale / Financial District executives) and Muskoka/Niagara STR property managers on Google Maps / LinkedIn who actively run Instagram ads and direct-booking sites.

---

## User Review Required

> [!IMPORTANT]
> **Choosing Our Phase 1 Engineering Scope Inside This Workspace:**
> Full production requires external cloud credentials (Google Maps 3D Tiles API key, Stripe key, and serverless GPU worker key). However, we can build the **core GTA Production MVP application right now** inside `/home/antigravity/window-to-3d-web` (or a new `/home/antigravity/gta-propview-pro` workspace) so you have a **live, pitch-ready Mississauga / Toronto product** you can show to GTA realtors and photography studios immediately.

---

## Open Questions

> [!NOTE]
> Before I write any new code, please confirm how you would like to scope Phase 1:
> 1. **GTA Showcase Localization:** Should we add a **Mississauga (Square One / Hurontario LRT & Lake Ontario horizon) + Downtown Toronto (CN Tower / Waterfront)** 3D scene & `43.6° N` seasonal winter/summer sun-path mode alongside (or replacing) the Dubai demo so you can pitch local GTA agents immediately?
> 2. **Ontario PropTx & Sales Features to Build Now:** Would you like Phase 1 to include:
>    - **PropTx Article 6 Dual Mode** (`?mode=unbranded` MLS-clean URL vs. Branded Agent Lead-Gen + *"Book Showing"* CTA + **RECO Oct 2026 AI Disclosure** toggle),
>    - **Self-Serve "Create Listing Tour" Studio Modal/Page** (drag-and-drop room photos + floor plan → auto-preview watermarked tour → simulated/Stripe Pay-to-Unlock gate), and
>    - **Automated `9:16` Vertical Instagram/TikTok Reel Exporter** (`scripts/export_gta_reel.py` via `ffmpeg`)?
> 3. **Google Maps Photorealistic 3D Tiles / Stripe Keys:** Do you want to connect live `GOOGLE_MAPS_API_KEY` / `STRIPE_SECRET_KEY` credentials now, or keep Phase 1 zero-cost & self-contained first with plug-and-play environment hooks?

---

## Proposed Changes (Phase 1 GTA Production MVP Blueprint)

Once approved, we will upgrade the application with four production-focused GTA modules (keeping the Dubai demo switchable or launching directly into the **GTA — Mississauga Square One & Toronto Waterfront** showcase):

### 1. Ontario PropTx Article 6 & RECO Compliance Layer

#### [MODIFY] [index.html](file:///home/antigravity/window-to-3d-web/index.html) & [main.js](file:///home/antigravity/window-to-3d-web/src/main.js)
- Support URL query & UI toggle between **`Branded Agent Mode`** (agent headshot/brokerage footer, *Book a Showing* BrokerBay/Calendly modal, WhatsApp/Reels share) and **`PropTx Unbranded MLS Mode`** (`?mls=unbranded`—strips all agent, brokerage, and vendor branding to comply strictly with PropTx Article 6).
- Add the **RECO Oct 2026 AI Disclosure pill & Original-vs-AI Split Toggle** so DDF®/MLS reviewers can compare unaltered listing stills directly beside the AI walkthrough.

---

### 2. GTA Region Switcher, `43.6° N` Seasonal Sun-Path & Transit Pins

#### [NEW] `window-to-3d-web/public/data/gta_manifest.json`
- Mississauga **Square One / Hurontario Corridor** & **Downtown Toronto Waterfront** condo showcase listings (CAD pricing, maintenance fees, property tax, MLS-style exposure specs, Hazel McCallion LRT / GO Transit proximity badges, winter Dec vs. summer Jun `43.6° N` solar angles).

#### [NEW] `window-to-3d-web/src/scene/google3dTilesAdapter.js`
- Plug-and-play adapter for **Google Maps Photorealistic 3D Tiles** (`GOOGLE_MAPS_3D_TILES_KEY`) that positions a virtual balcony camera at any GTA address + floor elevation, gracefully falling back to our procedural 3D skyline renderer when no API key is set.

---

### 3. Self-Serve Listing Ingestion & Watermarked Pay-to-Unlock Studio

#### [NEW] `window-to-3d-web/src/ui/studioBuilder.js`
- Interactive **"New GTA Listing Tour"** creator where you (or a realtor/photo studio) drop room photos + a floor plan, preview the **Watermarked Demo Link** (`PREVIEW — UNLOCK FOR MLS & REELS`), and test the **`$79 CAD` Unlock Flow** (ready for Stripe Payment Link / Checkout webhook integration).

---

### 4. Automated `9:16` Vertical Realtor Reel Exporter

#### [NEW] `window-to-3d-web/scripts/export_social_reel.py`
- Uses `ffmpeg` to convert any generated `16:9` `Wan 2.2 FLF2V` walkthrough into a **`1080×1920` (`9:16`) Instagram Reel / TikTok / YouTube Short** with smooth center/pan framing, property spec overlay bar, and RECO disclosure caption.

---

## Verification Plan

### Automated Tests
1. **Vertical `9:16` Reel & `16:9` Tour Validation:**
   ```bash
   python3 scripts/export_social_reel.py --input public/media/walkthroughs/t2-walkthrough.mp4 --output public/media/walkthroughs/gta-reel-9x16.mp4 --headline "Square One · 38th Floor · $2,650/mo"
   ffprobe -v error -select_streams v:0 -show_entries stream=width,height,duration,codec_name public/media/walkthroughs/gta-reel-9x16.mp4
   npm run build
   ```
   Verifies crisp `1080x1920` H.264 vertical Reel output and zero Vite production build errors.

### Browser & Compliance Verification
1. Verify **`?mls=unbranded` PropTx Article 6 Mode** in the `browser` subagent to confirm zero agent, brokerage, or vendor branding strings appear in the visible UI.
2. Verify **`Branded Agent Mode`**, **RECO Original-vs-AI Disclosure view**, **Watermarked Preview → Unlock flow**, and **GTA Square One / Toronto listing drawer** across Desktop (`1280×800`) and Mobile (`390×844`) viewports.
