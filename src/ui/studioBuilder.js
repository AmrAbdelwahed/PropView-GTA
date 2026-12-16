import { computeSuiteViewPose } from '../scene/google3dTilesAdapter.js';

/**
 * Self-Serve GTA Listing Tour Studio & Watermarked Pay-to-Unlock Controller
 * =========================================================================
 * Powers the compliant GTA outbound & self-serve sales workflow:
 *   1. Realtor / Photographer enters MLS# or address (or clicks 1-click Square One preset)
 *      and drops room photos + iGUIDE floor plan.
 *   2. Computes Google 3D Tiles suite elevation & RECO Oct 2026 compliance checks.
 *   3. Launches a Watermarked Preview Tour inside the 3D scene.
 *   4. Simulates (or routes to `VITE_STRIPE_PAYMENT_LINK`) the $79 CAD Stripe Pay-to-Unlock
 *      webhook, instantly removing the watermark and issuing PropTx Article 6 Unbranded
 *      MLS + Branded Social URLs + 9:16 Vertical Reel MP4 download.
 */
export function initStudioAndCheckout({ onPublishPreviewListing, onUnlockActiveListing }) {
  const studioDialog = document.getElementById('studio-dialog');
  const checkoutDialog = document.getElementById('checkout-dialog');

  const form = document.getElementById('studio-form');
  const mlsInput = document.getElementById('studio-mls');
  const titleInput = document.getElementById('studio-title');
  const corridorSelect = document.getElementById('studio-corridor');
  const floorInput = document.getElementById('studio-floor');
  const exposureSelect = document.getElementById('studio-exposure');
  const priceInput = document.getElementById('studio-price');
  const photosInput = document.getElementById('studio-photos-input');
  const poseReadout = document.getElementById('studio-3d-pose-readout');

  function updatePoseTelemetry() {
    if (!poseReadout) return;
    const pose = computeSuiteViewPose({
      neighbourhoodKey: corridorSelect.value,
      floor: parseInt(floorInput.value || '32', 10),
      exposure: exposureSelect.value,
    });
    const tilesBadge = pose.isLive3DTilesConfigured
      ? 'Google 3D Tiles API Key Active'
      : 'Procedural GTA 3D Corridor (Set VITE_GOOGLE_MAPS_3D_TILES_KEY for Live Tiles)';
    poseReadout.textContent = `${pose.lat.toFixed(4)}° N, ${Math.abs(pose.lng).toFixed(4)}° W · Suite Alt ${pose.altitudeMetersMSL}m MSL (${pose.aboveGroundMeters}m AGL) · Bearing ${pose.headingDeg}° ${pose.exposure} · ${tilesBadge}`;
  }

  for (const el of [corridorSelect, floorInput, exposureSelect]) {
    el?.addEventListener('change', updatePoseTelemetry);
    el?.addEventListener('input', updatePoseTelemetry);
  }
  updatePoseTelemetry();

  // 1-Click Stale Square One Condo Rescue Preset (for fast live sales calls)
  document.getElementById('btn-fill-sq1-sample')?.addEventListener('click', () => {
    mlsInput.value = 'MLS® W9488310 · 58 DOM Rescue';
    titleInput.value = '3880 Duke of York Blvd #3208 — 2BR + Den';
    corridorSelect.value = 'square-one';
    floorInput.value = '32';
    exposureSelect.value = 'SE';
    priceInput.value = '$599,000 CAD (or $2,650/mo)';
    updatePoseTelemetry();
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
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
      id: `custom-${Date.now()}`,
      mlsNumber: mlsInput.value.trim() || 'MLS® W9499102 · Agent Preview',
      code: `Floor ${floorInput.value || 32} Preview`,
      title: titleInput.value.trim() || '2-Bedroom GTA High-Rise Suite',
      beds: '2+Den',
      baths: 2,
      area: '960 sq ft + Balcony',
      floor: parseInt(floorInput.value || '32', 10),
      rentAed: priceInput.value.trim() || '$599,000 CAD',
      rentUsd: 'Watermarked Preview · Unlock $79 CAD for MLS & 9:16 Reel',
      exposure: `${exposureSelect.value} Exposure · 43.6° N Sun-Path`,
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
    onPublishPreviewListing(targetBuildingId, newUnit);
  });

  // Stripe Pay-to-Unlock Checkout Simulation (or Live Payment Link if env set)
  document.getElementById('btn-confirm-stripe-unlock')?.addEventListener('click', () => {
    const liveStripeUrl = import.meta.env?.VITE_STRIPE_PAYMENT_LINK;
    if (liveStripeUrl) {
      window.open(liveStripeUrl, '_blank', 'noopener');
    }
    checkoutDialog?.close();
    onUnlockActiveListing();
  });
}
