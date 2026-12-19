import { computeSuiteViewPose, geocodeGtaAddress } from '../scene/google3dTilesAdapter.js';

/**
 * Self-Serve GTA Listing Tour Studio & Watermarked Pay-to-Unlock Controller
 * =========================================================================
 * Powers the compliant GTA outbound & concierge preview workflow:
 *   1. Realtor / Founder enters listing address, floor, exposure (or clicks 1-click Square One preset)
 *      and optionally overrides GPS coordinates or uploads room photos.
 *   2. Computes 3D suite elevation & RECO Oct 2026 compliance telemetry.
 *   3. Launches a Watermarked Preview Tour inside the 3D scene.
 *   4. Routes to `VITE_STRIPE_PAYMENT_LINK` / `VITE_STRIPE_PRO_LINK` (when set) or unlocks
 *      the preview cleanly for live demos.
 */
export function initStudioAndCheckout({
  onPublishPreviewListing,
  onUnlockActiveListing,
  onNotify,
}) {
  const studioDialog = document.getElementById('studio-dialog');
  const checkoutDialog = document.getElementById('checkout-dialog');

  const form = document.getElementById('studio-form');
  const mlsInput = document.getElementById('studio-mls');
  const titleInput = document.getElementById('studio-title');
  const corridorSelect = document.getElementById('studio-corridor');
  const floorInput = document.getElementById('studio-floor');
  const exposureSelect = document.getElementById('studio-exposure');
  const latInput = document.getElementById('studio-lat');
  const lngInput = document.getElementById('studio-lng');
  const geocodeBtn = document.getElementById('btn-geocode-address');
  const priceInput = document.getElementById('studio-price');
  const photosInput = document.getElementById('studio-photos-input');
  const balconyInput = document.getElementById('studio-balcony');
  const captureType = document.getElementById('studio-capture-type');
  const captureDate = document.getElementById('studio-capture-date');
  const bearing = document.getElementById('studio-bearing');
  const coverage = document.getElementById('studio-coverage');
  const error = document.getElementById('capture-validation');
  const submit = document.getElementById('btn-generate-preview');
  captureType.addEventListener('change', () => {
    coverage.disabled = captureType.value === 'sphere';
    coverage.value = coverage.disabled ? '360' : '';
    error.hidden = true;
  });
  balconyInput.addEventListener('change', () => { error.hidden = true; });
  const poseReadout = document.getElementById('studio-3d-pose-readout');

  function parseOptionalCoord(el) {
    const raw = el?.value?.trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function getCurrentPose() {
    return computeSuiteViewPose({
      neighbourhoodKey: corridorSelect.value,
      lat: parseOptionalCoord(latInput),
      lng: parseOptionalCoord(lngInput),
      floor: parseInt(floorInput.value || '32', 10),
      exposure: exposureSelect.value,
    });
  }

  function updatePoseTelemetry() {
    if (!poseReadout) return;
    const pose = getCurrentPose();
    const tilesBadge = document.getElementById('scene-status').textContent;
    poseReadout.textContent = `${pose.lat.toFixed(6)}° N, ${Math.abs(pose.lng).toFixed(6)}° W · Est. altitude ${pose.altitudeMetersMSL}m MSL (${pose.aboveGroundMeters}m AGL) · Bearing ${pose.headingDeg}° ${pose.exposure} · ${tilesBadge}`;
  }

  for (const el of [corridorSelect, floorInput, exposureSelect, latInput, lngInput]) {
    el?.addEventListener('change', updatePoseTelemetry);
    el?.addEventListener('input', updatePoseTelemetry);
  }
  updatePoseTelemetry();
  new MutationObserver(updatePoseTelemetry).observe(document.getElementById('scene-status'), {childList:true});

  // Optional Geocoding button for live Google 3D Tiles addresses
  geocodeBtn?.addEventListener('click', async () => {
    const apiKey = import.meta.env?.VITE_GOOGLE_MAPS_3D_TILES_KEY;
    if (!apiKey) {
      onNotify?.('Live Geocoding uses VITE_GOOGLE_MAPS_3D_TILES_KEY — or type Lat/Lng manually.');
      return;
    }
    const prevText = geocodeBtn.textContent;
    geocodeBtn.disabled = true;
    geocodeBtn.textContent = 'Looking up GTA GPS…';
    try {
      const geo = await geocodeGtaAddress(titleInput.value, apiKey);
      if (latInput) latInput.value = geo.lat.toFixed(6);
      if (lngInput) lngInput.value = geo.lng.toFixed(6);
      updatePoseTelemetry();
      onNotify?.(`Pinned GPS: ${geo.formattedAddress}`);
    } catch (err) {
      onNotify?.(`Address lookup skipped (${err.message}). Using selected GTA corridor.`);
    } finally {
      geocodeBtn.disabled = false;
      geocodeBtn.textContent = prevText;
    }
  });

  // 1-Click Sample Square One Condo Preset
  document.getElementById('btn-fill-sq1-sample')?.addEventListener('click', () => {
    mlsInput.value = 'Sample · 58 DOM Rescue';
    titleInput.value = '3880 Duke of York Blvd #3208 — 2BR + Den';
    corridorSelect.value = 'square-one';
    floorInput.value = '32';
    exposureSelect.value = 'SE';
    if (latInput) latInput.value = '43.5912';
    if (lngInput) lngInput.value = '-79.6438';
    priceInput.value = '$599,000 CAD (or $2,650/mo)';
    updatePoseTelemetry();
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const capture = balconyInput.files[0];
    let balconyView;
    if (capture) {
      const image = new Image();
      const src = URL.createObjectURL(capture);
      const type = captureType.value;
      submit.disabled = true;
      try {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(capture.type)) {
          throw new Error('Choose a JPEG, PNG or WebP image.');
        }
        image.src = src;
        await image.decode();
        if (type === 'sphere' && image.naturalWidth !== 2 * image.naturalHeight) {
          throw new Error('A full 360° panorama must be twice as wide as it is tall. Choose Wide panorama for a partial view.');
        }
        if (!studioDialog.open || capture !== balconyInput.files[0] || type !== captureType.value) {
          URL.revokeObjectURL(src);
          return;
        }
        balconyView = {
          src, type, capturedOn: captureDate.value,
          bearingDeg: parseOptionalCoord(bearing),
          horizontalFov: type === 'sphere' ? 360 : parseOptionalCoord(coverage),
        };
      } catch (err) {
        URL.revokeObjectURL(src);
        error.textContent = err instanceof DOMException ? 'This image could not be opened. Choose a different file.' : err.message;
        error.hidden = false;
        balconyInput.focus();
        return;
      } finally {
        submit.disabled = false;
      }
    }
    const pose = getCurrentPose();
    const uploadedFiles = Array.from(photosInput?.files || []);
    const customPhotos =
      uploadedFiles.length > 0
        ? uploadedFiles.map((file, idx) => ({
            src: URL.createObjectURL(file),
            caption: `Uploaded Keyframe ${idx + 1} — ${file.name}`,
          }))
        : [
            {
              src: '/media/photos/gta-sq1-entry.jpg',
              caption: 'Original Listing Photo 1 — Entry & Kitchen Island',
            },
            {
              src: '/media/photos/gta-sq1-mid.jpg',
              caption: 'Original Listing Photo 2 — Hardwood Living Salon',
            },
            {
              src: '/media/photos/gta-sq1-window.jpg',
              caption: 'Original Listing Photo 3 — Wrap Balcony Skyline View',
            },
          ];

    const corridorToBuildingId = {
      'square-one': 'absolute-world-south',
      'port-credit': 'port-credit-waterfront',
      'toronto-harbourfront': 'toronto-harbour-plaza',
      'king-west': 'toronto-harbour-plaza',
    };

    const targetBuildingId = corridorToBuildingId[corridorSelect.value] || 'absolute-world-south';
    const isToronto = corridorSelect.value.startsWith('toronto') || corridorSelect.value === 'king-west';

    const newUnit = {
      balconyView,
      id: `custom-${Date.now()}`,
      mlsNumber: mlsInput.value.trim() || 'Custom Listing Preview',
      code: `Floor ${pose.floor} Preview`,
      title: titleInput.value.trim() || '2-Bedroom GTA High-Rise Suite',
      beds: '2+Den',
      baths: 2,
      area: '960 sq ft + Balcony',
      floor: pose.floor,
      lat: pose.lat,
      lng: pose.lng,
      groundElevationM: pose.groundElevationM,
      rentAed: priceInput.value.trim() || '$599,000 CAD',
      rentUsd: 'Watermarked Preview · Unlock $79 CAD for MLS & 9:16 Reel',
      exposure: `${pose.exposure} Exposure · 43.6° N Sun-Path`,
      exposureCode: pose.exposure,
      walkthroughVideo: isToronto
        ? '/media/walkthroughs/gta-tor-walkthrough.mp4'
        : '/media/walkthroughs/gta-sq1-walkthrough.mp4',
      reelVideo: isToronto
        ? '/media/walkthroughs/gta-tor-reel-9x16.mp4'
        : '/media/walkthroughs/gta-sq1-reel-9x16.mp4',
      floorPlan: isToronto ? '/media/floorplans/gta-tor-plan.jpg' : '/media/floorplans/gta-sq1-plan.jpg',
      recoDisclosure:
        'AI-synthesized camera motion anchored strictly to actual listing photography. Zero structural alterations.',
      isWatermarkedPreview: true,
      walkthroughPath: [
        { label: 'KF 1 · Entry & Kitchen', time: 0.0, x: 52, y: 66 },
        { label: 'KF 2 · Living Salon', time: 4.0, x: 50, y: 43 },
        { label: 'KF 3 · Balcony View', time: 7.4, x: 50, y: 24 },
      ],
      photos: customPhotos,
    };

    studioDialog?.close();
    await onPublishPreviewListing(targetBuildingId, newUnit, pose);
    balconyInput.value = captureDate.value = bearing.value = coverage.value = '';
    coverage.disabled = false;
    captureType.value = 'photo';
    error.hidden = true;
  });

  function handleCheckout(plan) {
    const singleUrl = import.meta.env?.VITE_STRIPE_PAYMENT_LINK;
    const proUrl = import.meta.env?.VITE_STRIPE_PRO_LINK || singleUrl;
    const targetUrl = plan === 'pro' ? proUrl : singleUrl;

    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener');
    }
    checkoutDialog?.close();
    onUnlockActiveListing({ isLiveCheckout: Boolean(targetUrl), plan });
  }

  document.getElementById('btn-confirm-stripe-unlock')?.addEventListener('click', () => handleCheckout('single'));
  document.getElementById('btn-confirm-stripe-pro')?.addEventListener('click', () => handleCheckout('pro'));
}
