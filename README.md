# PropView GTA — Mississauga & Toronto 3D Sun-View & Wan 2.2 MLS Walkthrough Platform

An Ontario **PropTx MLS® Article 6** and **RECO (Oct 2026) AI-compliant** interactive 3D balcony sun-path explorer, photo-locked **Wan 2.2 First-Last-Frame (`FLF2V`)** `16:9` tour synthesizer, **`9:16` Vertical Realtor Reel exporter**, and **$79 CAD Watermarked Pay-to-Unlock Studio** built for **Mississauga (Square One / Port Credit)**, **Downtown Toronto**, and the GTA—with a switchable **Dubai Opera District** showcase included.

---

## 1. Run Locally on Your Machine

### Prerequisites
- **Node.js 20+** (or Node.js 22 LTS) and `npm`
- *(Optional, only if re-generating MP4 walkthroughs/Reels locally)* **Python 3.10+** (`pip install pillow numpy requests`) and **`ffmpeg`**

### Setup & Launch
```bash
git clone https://github.com/AmrAbdelwahed/PropView-GTA.git
cd PropView-GTA
npm install
npm run dev
```

Open your browser to any of the **4 built-in application modes**:
- **GTA Realtor Pitch & Showcase (Default):** `http://localhost:5173/` *(clean GTA skyline, 43.6° N sunlight bar, Tower Rail, Studio Preview, and PropTx Unbranded toggle)*
- **Direct Branded Buyer Tour:** `http://localhost:5173/?tour=sq1-3804` *(auto-opens Suite 3804 directly for buyers and hides pitch/admin buttons)*
- **PropTx MLS® Article 6 Unbranded Virtual Tour Mode:** `http://localhost:5173/?mls=unbranded&tour=sq1-3804` *(strictly strips 100% of agent, brokerage, vendor, and Reel branding)*
- **Founder / Partner Admin Mode:** `http://localhost:5173/?admin=1` *(unlocks Dubai reference showcase toggle, Window Photo & 3D Specs modal, and Wan 2.2 Pipeline CLI modal)*

### Saved listings and authentication

Open **My listings** or `?workspace=1` on a configured deployment. Sign up or sign in, create a private draft, upload media and preview before publishing. The branded URL is `?tour=<uuid>`. The unbranded version adds `&mls=unbranded`. Both are public to anyone with the link while published. The unbranded layout makes no claim of MLS approval. Review all media for permission and suitability before sharing.

Unpublish before editing. Republishing reuses the same URL. Archive to withdraw the tour, then restore to drafts or permanently delete the listing and its files. The app requests 15-minute media URLs. Previously issued links and downloaded copies can outlive unpublishing. Map estimates use the selected corridor or supplied coordinates. Only 60 Absolute Avenue offers the custom tower model. The photo-first tour and dashboard load without WebGL or map requests.

The local demo and the five built-in samples still use the original manifest. No payment or AI generation is required for saved listings. The `admin=1` demo controls do not grant database privileges.

### House tours

In **My listings**, choose **New listing** and select Detached, Semi-detached, Townhouse or Condo townhouse. Enter the address and price. Home specifications, backyard direction, map coordinates and agent contact fields are optional. To change between condo and house layouts on a saved draft, remove its existing media first.

- **Find address** sends the street address to [Natural Resources Canada's Geolocator](https://github.com/Canadian-Geospatial-Platform/geoview-api-geolocator) only on request. Select a street match or enter a latitude and longitude in the supported region. Positions can be interpolated. Check the pin in Preview before publishing. Editing the house address clears old coordinates.
- Add up to 60 photos grouped by room, four level plans and one MP4. Uploading to an existing group replaces that group. The first exterior photo leads. Buyers can play a photo reel, expand images, use arrow keys to browse, and zoom plans.
- **Backyard sun** shows estimated solstice sun directions in Toronto time. Select the direction from the house toward the yard. Without a direction only the compass is shown. Without coordinates the diagram uses a representative GTA location. Local obstructions and actual hours of direct light are not calculated.
- **Explore in 3D** requires coordinates and a configured Google Tiles key. Only opening this viewer starts a map session. The centre marker is approximate. Drag or use arrow keys to orbit, +/− to zoom and Home to recenter. Nearby searches open Google Maps separately.
- A branded tour can include phone and email links. **Request a showing** opens the buyer's email app. It does not send or book automatically. Published contact information is public. Unbranded pages omit the contact fields, but the branded URL uses the same listing ID. Keep branding out of uploaded files and free text if sharing the unbranded link.

### Import a residential listing

1. In **My listings → Import listing**, choose **Try example** for a sample row for 5112 Oscar Peterson Boulevard, or **Download example CSV** for the editable [template](src/listings/import/listing-template.csv). Replace the example with your authorized data. The sample includes no photos or live price verification.
2. Optionally paste an MLS number or listing URL. PropView reads the reference locally. It can match a CSV row using an MLS number or suggest an address from a readable link. A portal's internal page ID is different from an MLS number. There is no live feed or website download.
3. Choose one CSV or searchable PDF up to 10 MB. For the most reliable results use the CSV template. For a PDF use a single property, up to 12 pages, with labelled lines such as `Address:`, `List Price:`, `Bedrooms:` and `Bathrooms:`. Scans require a text export. Check all fields, especially prices and bedroom counts. Exact interior area can be entered in square feet. Ranges stay blank.
4. Drop one ZIP or individual JPEG, PNG or WebP files. Use up to 100 source images, 25 MB each, 250 MB total. Name files or folders by room and level, for example `Front.jpg`, `Kitchen/01.jpg` or `Upper-floor-plan.png`. The browser resizes images, removes identical optimized copies and suggests labels. Check unknown images in Other spaces and skip unwanted files. The reel plays the saved gallery in order without encoding or uploading a video.
5. Review the home type, labels and facts. Add optional map coordinates, contact details or a walkthrough MP4 in the editor. **Save draft** uploads the chosen media and fields. Source sheets, archives and pasted URLs stay on the device. Verify **Preview** before publishing. Confirm you have rights to share every photo, plan and description.

See [Supabase setup and verification](supabase/README.md) for local testing and hosting instructions.

### Preview Production Build Locally
```bash
npm run build
npm run preview
```

---

### Absolute World tower viewer

Choose **View tower** on either Absolute World listing or open [suite 3804](https://propview-gta.vercel.app/?tour=sq1-3804&view=building) or [suite 2409](https://propview-gta.vercel.app/?tour=sq1-2409&view=building). **Twins** frames both buildings, **Façade** centers on the selected floor and **Street** frames the entrance. Drag or use the left and right arrows to orbit. Pinch, scroll or use + and − to zoom. Home resets the current camera. Escape returns to the listing.

The tower viewer borrows the existing Google Photorealistic 3D Tiles session when available. It shares one camera and depth buffer, masks two bounded volumes at draw time and restores the map materials on exit. The illustrated district and tree texture load only if the map is unavailable. **Explore 3D** and **Sun preview** retain the original map. Façades, entrances, paving, lighting and landscaping are illustrative. These views cannot establish the location, sightlines or sunlight of a particular suite.

The model uses independent measurements from the [City of Mississauga's 2025 LiDAR index](https://www.arcgis.com/home/item.html?id=20fbfc18f7244dc5bbff15f71b72ce08), tile `610_4827` ([terms](https://mississauga.ca/file/COM/CityOfMississaugaTermsOfUse.pdf)). A robust ellipse fit to successive balcony bands gives each tower's center, axes and direction of twist. Elevation peaks give the slab spacing. The centers were converted from NAD83 UTM 17N to geographic coordinates, with a local [HT2 2010](https://cdn.proj.org/ca_nrc_HT2_2010v70.tif) correction of −36.38 m for CGVD28 ground elevations. The tower camera uses a west/up/north frame at 60 Absolute Avenue. 50 Absolute Avenue is approximately 44.10 m west and 49.36 m north, with grade 0.87 m higher. These are approximate fits. Datum differences, Google mesh resolution and the shared podium can cause local seams. No Google content is used to derive the models.

The viewer instances the balcony furniture and planters in one batch across both towers. Distant views use simplified geometry. Window reflections, blinds and interiors are procedural approximations. Selecting a camera moves around the tower over 720 ms. Drag to interrupt or enable reduced motion for instant changes.

Three.js loads the GLB and sky on demand. Run `node scripts/build-absolute.mjs` to regenerate the reusable floor, guard, terrace and roof modules and `node scripts/build-canopy.mjs` to bake the procedural tree texture with Chrome. The sky is a 3072×1536 WebP of Poly Haven's [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), [CC0](https://polyhaven.com/license). No Google mesh or imagery is in the model.

### Balcony views

Select a GTA suite and open **Balcony view**. **Explore 3D** uses the daylight model. **Sun preview** shows an illustrative seasonal sun direction without accounting for building obstructions. A photo and its lighting stay unchanged when switching modes. Press Escape to return to the listing.

Open `?tour=sq1-3804&view=actual` or `?tour=tor-4602&view=actual` for labeled sample photos. Other mode values are `explore` and `sun`. Without a capture the viewer opens in 3D. Add `&mls=unbranded` for the buyer layout.

In **Preview Your Listing**, choose a dedicated balcony image, its projection, and any known capture details. Studio previews use local browser files and last until reload. A shared URL can display a capture only once that unit and image are in the published listing data.

For an authorized listing, add a `balconyView` object to the corresponding unit in `public/data/gta_manifest.json`. Use `type` values `photo` for a still, `wide` for a flat or partial panorama, and `sphere` for a complete 2:1 equirectangular panorama. Example metadata for a wide photo follows.

```json
{
  "balconyView": {
    "type": "wide",
    "src": "/media/photos/example.jpg",
    "alt": "View from the balcony toward the waterfront",
    "capturedOn": "2026-06-21",
    "bearingDeg": 135,
    "horizontalFov": 120
  }
}
```

Only `type` and `src` are required. The bearing describes the center of the image. Mark illustrative captures with `"sample": true`. The viewer supports drag, pinch, wheel, arrow keys, plus/minus and Home. Only a complete sphere wraps around.

For a large flat panorama, run `python scripts/prepare_balcony.py input.jpg public/media/panorama/example --url /media/panorama/example` with Pillow installed. Use the printed manifest fields to load an overview and visible detail sections on demand. The output directory must be new. Studio uploads and 360° captures use one source file.

### Rendering and verification

The scene header reports loading, refining, live map or generated preview. Studio follows that same status. A missing key or an unavailable map can produce a generated preview. The checked-in Pages workflow supplies only the base path. For a configured local run use the ignored `.env.local` file and a browser-restricted `VITE_GOOGLE_MAPS_3D_TILES_KEY`. Vite exposes browser keys in the bundle.

The live map preserves photographic lighting in Day. Golden and Night tint the imagery. Sun direction approximates representative GTA solstices and does not measure whether a neighboring tower blocks a window. The generated preview is illustrative.

- Suite View rotates around one eye point on the live map. With only a building center and floor number, the estimate assumes 3.05 m per floor and a 24 m horizontal clearance along the exposure. Elevated and Aerial retain orbit controls.
- To supply a measured position, set a unit's `balcony` object with numeric `lat`, `lng`, `eyeHeightAGL` (metres above local ground) and `bearingDeg` (clockwise from true north). Optional `pitchDeg` and vertical `fov` use degrees. Supply the local ground elevation in metres above mean sea level as `groundElevationM` on the unit or building. The regional geoid correction remains approximate.
- Tile detail is reduced during motion and restored after 250 ms of stillness. The live scene stops drawing when stable. Generated traffic remains animated unless reduced motion is enabled.
- Run `npm test` for camera, lighting, material and detail checks. Run `npm run test:browser` for the production build under the Pages subpath. It uses local synthetic glTF tiles, blocks external requests, and exercises the generated preview and HTTP failure path. It uses installed Chrome on Windows, `CHROME_PATH` if supplied, or a Playwright Chromium installation (`npx playwright install chromium`). Set `RENDER_OUTPUT` to a local directory to capture QA screenshots.

## 2. Deploy Privately on Vercel (Recommended)

Vercel is the **fastest and easiest way to deploy privately for free** because Vercel's Hobby tier lets you import a **private GitHub repository** and lock the deployed URL behind **Vercel Authentication (Deployment Protection)** so only you (or invited team members) can open it.

### Step-by-Step (Vercel Dashboard)
1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub.
2. Select your private **`AmrAbdelwahed/PropView-GTA`** repository and click **Import**.
3. Vercel automatically detects `vercel.json` and Vite:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. *(Optional)* Add environment variables from `.env.example` under **Environment Variables**:
   - `VITE_GOOGLE_MAPS_3D_TILES_KEY` *(enables live Google Maps Photorealistic 3D Tiles for any GTA address; falls back cleanly to the procedural GTA skyline when unset)*
   - `VITE_STRIPE_PAYMENT_LINK` *(CAD Stripe Payment Link for $79 single-listing unlocks)*
   - `VITE_STRIPE_PRO_LINK` *(CAD Stripe Payment Link for $199/mo Top Producer plan)*
   - `VITE_BOOKING_WEBHOOK_URL` *(Formspree / Web3Forms / Zapier endpoint for `Book Showing` buyer leads)*
5. Click **Deploy** (builds in ~20 seconds).

### Make Your Vercel URL Private (Deployment Protection)
1. In your Vercel project, go to **Settings → Deployment Protection**.
2. Enable **Vercel Authentication** on **All Deployments** (or Standard Protection for Preview + Production).
   - Now anyone visiting your `*.vercel.app` URL must sign in to an authorized Vercel account—or you can generate a temporary **Shareable Link** for a realtor/investor demo without making the site public.
   - *(On Vercel Pro, you can also enable simple **Password Protection**.)*

### Optional: Deploy via Vercel CLI
```bash
npm i -g vercel
vercel login
vercel --prod
```

---

## 3. Deploy on GitHub Pages

This repository includes a ready-to-use GitHub Actions workflow at `.github/workflows/deploy-pages.yml` that automatically sets `VITE_BASE_PATH=/PropView-GTA/` so all 3D assets, JSON manifests, floor plans, and MP4 walkthroughs resolve cleanly under the repository subpath.

### Step-by-Step
1. Push to `main` (already configured).
2. On GitHub, open **Settings → Pages** in `AmrAbdelwahed/PropView-GTA`.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Go to the **Actions** tab and run **Deploy PropView GTA to GitHub Pages** (or push any commit to `main`).
5. Your live URL will appear at:
   `https://amrabdelwahed.github.io/PropView-GTA/`

> **Important Note on GitHub Pages Privacy:**
> - **GitHub Free** only supports GitHub Pages on **public** repositories.
> - **GitHub Pro / Team** allows publishing GitHub Pages from a **private** repository, **however the published site URL is still publicly reachable** unless you are on **GitHub Enterprise Cloud** (which adds *Pages Access Control* for private sites).
> - If you want a **truly private URL without Enterprise**, use **Vercel + Deployment Protection** (Section 2 above).

---

## 4. Generating New `16:9` Tours & `9:16` Social Reels (`Wan 2.2 FLF2V`)

All demo videos are already pre-rendered in `public/media/walkthroughs/`. When you want to generate new tours from your own GTA listing photos:

### A. `16:9` Photo-Locked Walkthrough (`scripts/generate_walkthrough_wan22.py`)
```bash
# Offline zero-cost 1080p perspective dolly (no API key needed):
python3 scripts/generate_walkthrough_wan22.py \
  --provider local-dolly \
  --keyframes public/media/photos/gta-sq1-entry.jpg public/media/photos/gta-sq1-mid.jpg public/media/photos/gta-sq1-window.jpg \
  --output public/media/walkthroughs/gta-sq1-walkthrough.mp4

# Live Serverless Wan2.2-I2V-A14B (FLF2V) via fal.ai (or --provider dashscope / comfyui):
FAL_KEY="your_fal_key" python3 scripts/generate_walkthrough_wan22.py \
  --provider fal \
  --keyframes public/media/photos/gta-sq1-entry.jpg public/media/photos/gta-sq1-mid.jpg public/media/photos/gta-sq1-window.jpg \
  --output public/media/walkthroughs/gta-sq1-walkthrough.mp4
```

### B. `9:16` Vertical Instagram/TikTok Reel (`scripts/export_social_reel.py`)
```bash
python3 scripts/export_social_reel.py \
  --input public/media/walkthroughs/gta-sq1-walkthrough.mp4 \
  --output public/media/walkthroughs/gta-sq1-reel-9x16.mp4 \
  --badge 'SQUARE ONE · MISSISSAUGA (L5B)' \
  --headline 'Suite 3804 · 2BR + Den Wrap Balcony' \
  --subline '$629,900 ($2,750/mo) · 945+185 Sq Ft · Steps to Hurontario LRT' \
  --agent 'Your Name, Sales Rep · Your Brokerage'
```

---

## 5. Architecture & Go-To-Market Docs Included

- [`docs/SALES_AND_PITCH_PLAYBOOK.md`](./docs/SALES_AND_PITCH_PLAYBOOK.md) — Word-for-word GTA open-house pitch scripts, 2-minute customer walkthrough flow, CASL-compliant IG DM & cold email templates, top 8 realtor objection rebuttals, 20-minute concierge SOP, budget API key setup, and 30-day launch calendar.
- [`docs/GTA_PRODUCTION_AND_GTM_PLAN.md`](./docs/GTA_PRODUCTION_AND_GTM_PLAN.md) — Mississauga/Toronto condo market analysis, Ontario PropTx Article 6 & RECO Oct 2026 compliance blueprint, unit economics (~95% gross margin), pricing tiers, and outbound GTA realtor/photo-studio sales playbook.
- [`docs/FEASIBILITY_AND_ARCHITECTURE.md`](./docs/FEASIBILITY_AND_ARCHITECTURE.md) — Gemini 4 Carbon vs. GPT-6.3 Astra comparison and Higgsfield HappyWan vs. open-weights Wan 2.2 `FLF2V` technical deep dive.
