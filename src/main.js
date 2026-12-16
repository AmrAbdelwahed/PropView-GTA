import { DubaiWindowScene } from './scene/dubaiScene.js';
import { computeGtaSeasonalSunModifiers } from './scene/google3dTilesAdapter.js';
import { initStudioAndCheckout } from './ui/studioBuilder.js';

function formatSolarTime(normValue, regionId, season) {
  if (regionId === 'gta') {
    const mod = computeGtaSeasonalSunModifiers(season);
    if (normValue < 0.22) return mod.nightLabel;
    if (normValue < 0.58) return mod.sunsetLabel;
    return mod.daylightLabel;
  }
  if (normValue < 0.22) return '21:45 GST · Night';
  if (normValue < 0.36) return '18:25 GST · Blue Hour';
  if (normValue < 0.58) return '17:40 GST · Golden Hour';
  if (normValue < 0.8) return '15:50 GST · Late Afternoon';
  return '13:15 GST · Daylight';
}

function withBase(rawUrl) {
  if (!rawUrl || rawUrl.startsWith('blob:') || rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    return rawUrl;
  }
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = rawUrl.startsWith('/') ? rawUrl.slice(1) : rawUrl;
  return `${normalizedBase}${cleanPath}`;
}

async function preloadManifestMedia(manifest, existingCache) {
  const urlSet = new Set();
  if (manifest.project?.sourcePhoto) urlSet.add(manifest.project.sourcePhoto);
  for (const b of manifest.buildings || []) {
    for (const u of b.units || []) {
      if (u.walkthroughVideo) urlSet.add(u.walkthroughVideo);
      if (u.reelVideo) urlSet.add(u.reelVideo);
      if (u.floorPlan) urlSet.add(u.floorPlan);
      for (const p of u.photos || []) {
        if (p.src && !p.src.startsWith('blob:')) urlSet.add(p.src);
      }
    }
  }

  await Promise.all(
    Array.from(urlSet).map(async (rawUrl) => {
      if (existingCache.has(rawUrl)) return;
      try {
        const res = await fetch(withBase(rawUrl));
        if (res.ok) {
          const blob = await res.blob();
          existingCache.set(rawUrl, URL.createObjectURL(blob));
        }
      } catch {
        // Fallback to withBase(rawUrl)
      }
    })
  );
}

async function initApp() {
  const [gtaResp, dubaiResp] = await Promise.all([
    fetch(withBase('/data/gta_manifest.json')),
    fetch(withBase('/data/scene_manifest.json')),
  ]);
  const manifests = {
    gta: await gtaResp.json(),
    dubai: { ...(await dubaiResp.json()), regionId: 'dubai' },
  };

  const blobCache = new Map();
  await preloadManifestMedia(manifests.gta, blobCache);
  // Preload Dubai in background without blocking GTA startup
  preloadManifestMedia(manifests.dubai, blobCache);
  const resolveMedia = (rawUrl) => blobCache.get(rawUrl) || withBase(rawUrl);

  const urlParams = new URLSearchParams(window.location.search);
  const isStrictQueryUnbranded = urlParams.get('mls') === 'unbranded';
  const requestedTourId = urlParams.get('tour')?.trim() || '';
  const isClientTourMode = Boolean(requestedTourId) || urlParams.get('client') === '1';
  const isAdminMode = urlParams.get('admin') === '1' && !isStrictQueryUnbranded;
  const initialRegion =
    urlParams.get('region') === 'dubai' && !isStrictQueryUnbranded ? 'dubai' : 'gta';

  document.body.classList.toggle('is-client-tour', isClientTourMode);
  document.body.classList.toggle('is-admin-mode', isAdminMode);

  let activeRegion = initialRegion;
  let activeManifest = manifests[activeRegion];
  let activeSeason = 'summer';
  let isUnbrandedMode = isStrictQueryUnbranded;
  let activeBuilding = null;
  let activeUnit = null;
  let activeMediaView = 'compare';

  const canvasContainer = document.getElementById('scene-canvas');
  const toastEl = document.getElementById('app-toast');
  const unbrandedBanner = document.getElementById('unbranded-preview-banner');
  const tilesAttributionEl = document.getElementById('tiles-attribution');

  const hoverCard = document.getElementById('building-hover-card');
  const hoverDistrict = document.getElementById('hover-district');
  const hoverTitle = document.getElementById('hover-title');
  const hoverFloors = document.getElementById('hover-floors');
  const hoverRent = document.getElementById('hover-rent');

  const projectCoords = document.getElementById('project-coords');
  const projectTitle = document.getElementById('project-title');
  const projectSubtitle = document.getElementById('project-subtitle');

  const towerRail = document.getElementById('tower-quick-nav');
  const drawer = document.getElementById('property-drawer');
  const drawerDistrict = document.getElementById('drawer-district');
  const drawerBuildingName = document.getElementById('drawer-building-name');
  const drawerBuildingMeta = document.getElementById('drawer-building-meta');
  const unitSwitcher = document.getElementById('unit-switcher');

  const watermarkBanner = document.getElementById('watermark-unlock-banner');
  const videoWatermark = document.getElementById('video-watermark-overlay');
  const reelWatermark = document.getElementById('reel-watermark-overlay');

  const unitCodeEl = document.getElementById('unit-code');
  const unitTitleEl = document.getElementById('unit-title');
  const unitSpecsEl = document.getElementById('unit-specs');
  const unitPriceAedEl = document.getElementById('unit-price-aed');
  const unitPriceUsdEl = document.getElementById('unit-price-usd');
  const recoDisclosureText = document.getElementById('reco-disclosure-text');

  const walkthroughVideo = document.getElementById('walkthrough-video');
  const reelVideo = document.getElementById('reel-video');
  const btnDownloadReel = document.getElementById('btn-download-reel');
  const keyframeBar = document.getElementById('keyframe-jump-bar');
  const floorplanImg = document.getElementById('floorplan-img');
  const floorplanPins = document.getElementById('floorplan-pins');
  const photoGrid = document.getElementById('unit-photo-grid');

  const panelWalkthrough = document.getElementById('panel-walkthrough');
  const panelReel = document.getElementById('panel-reel');
  const panelFloorplan = document.getElementById('panel-floorplan');
  const panelPhotos = document.getElementById('panel-photos');

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2800);
  }

  const scene = new DubaiWindowScene({
    container: canvasContainer,
    manifest: activeManifest,
    onHoverBuilding(building, clientX, clientY) {
      if (!building) {
        hoverCard.hidden = true;
        return;
      }
      hoverDistrict.textContent = building.district;
      hoverTitle.textContent = building.shortName;
      hoverFloors.textContent = `${building.floors} Floors`;
      hoverRent.textContent = building.startingRent;
      hoverCard.style.left = `${Math.min(clientX, window.innerWidth - 270)}px`;
      hoverCard.style.top = `${Math.max(70, Math.min(clientY, window.innerHeight - 90))}px`;
      hoverCard.hidden = false;
    },
    onSelectBuilding(building) {
      openBuildingDrawer(building);
    },
    onTilesAttribution(text) {
      if (!tilesAttributionEl) return;
      if (text) {
        tilesAttributionEl.textContent = text;
        tilesAttributionEl.hidden = false;
      } else {
        tilesAttributionEl.textContent = '';
        tilesAttributionEl.hidden = true;
      }
    },
  });

  function applyUnbrandedMode(enabled, { interactivePreview = false } = {}) {
    isUnbrandedMode = enabled;
    document.body.classList.toggle('is-unbranded-mls', enabled);
    // Strict ?mls=unbranded hides ALL vendor/preview banners per PropTx Article 6
    unbrandedBanner.hidden = !(enabled && interactivePreview && !isStrictQueryUnbranded);

    if (enabled) {
      projectTitle.textContent =
        activeRegion === 'gta'
          ? '3D Suite Sun-Path & Virtual Property Tour'
          : '3D Architectural Property Tour';
      projectSubtitle.textContent =
        'Explore balcony solar exposure, floor plans, unaltered listing photos & motion walkthrough';
      if (activeMediaView === 'reel') {
        setMediaView('compare');
      }
    } else {
      projectTitle.textContent = activeManifest.project.title;
      projectSubtitle.textContent = activeManifest.project.subtitle;
    }
  }

  function renderManifestHeaderAndModals() {
    projectCoords.textContent = activeManifest.project.coordinates;
    applyUnbrandedMode(isUnbrandedMode, { interactivePreview: !isStrictQueryUnbranded });

    const sourceWindowImg = document.getElementById('source-window-img');
    if (sourceWindowImg && activeManifest.project?.sourcePhoto) {
      sourceWindowImg.src = resolveMedia(activeManifest.project.sourcePhoto);
    }

    const seasonChips = document.getElementById('season-chips');
    if (seasonChips) {
      seasonChips.hidden = activeRegion !== 'gta';
    }

    const brokerage = activeManifest.project?.brokerage;
    const brokerCard = document.getElementById('agent-brokerage-card');
    if (brokerCard) {
      if (brokerage) {
        document.getElementById('agent-name-text').textContent = brokerage.agentName;
        document.getElementById('brokerage-name-text').textContent = brokerage.brokerageName;
        document.getElementById('brokerage-office-text').textContent = brokerage.office;
        brokerCard.hidden = false;
      } else {
        brokerCard.hidden = true;
      }
    }

    const estimatesList = document.getElementById('estimates-list');
    estimatesList.innerHTML = '';
    activeManifest.spatialEstimates.forEach((item) => {
      const div = document.createElement('div');
      div.className = 'estimate-item';
      div.innerHTML = `
        <strong>${item.feature}</strong>
        <span class="estimate-method">${item.method}</span>
        <p>${item.estimate}</p>
      `;
      estimatesList.appendChild(div);
    });

    const wanCliCode = document.getElementById('wan-cli-code');
    wanCliCode.textContent = `# Walkthrough Motion Prompt:\n"${activeManifest.wan22Pipeline.prompt}"\n\n# Production CLI Command:\n${activeManifest.wan22Pipeline.cliCommand}`;
  }

  function renderTowerRail() {
    towerRail.innerHTML = '';
    for (const b of activeManifest.buildings) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `rail-${b.id}`;
      btn.className = 'tower-pill';
      btn.dataset.buildingId = b.id;
      btn.innerHTML = `
        <span class="tower-pill-name">${b.shortName}</span>
        <span class="tower-pill-rent">${b.startingRent.split('·')[0].trim()}</span>
      `;
      btn.addEventListener('click', () => {
        const defaultUnit = b.units?.[0] || null;
        scene.focusBuilding(b.id, defaultUnit);
        openBuildingDrawer(b);
      });
      towerRail.appendChild(btn);
    }
  }

  function syncRailSelection(selectedId) {
    for (const pill of towerRail.querySelectorAll('.tower-pill')) {
      pill.classList.toggle('is-selected', pill.dataset.buildingId === selectedId);
    }
  }

  function openBuildingDrawer(building, preferredUnitIndex = 0) {
    activeBuilding = building;
    syncRailSelection(building.id);

    drawerDistrict.textContent = building.transitBadge
      ? `${building.district} · ${building.transitBadge}`
      : building.district;
    drawerBuildingName.textContent = building.name;
    drawerBuildingMeta.textContent = `${building.floors} Storeys · ${building.heightMeters} m · ${building.units.length} Active Suite(s)`;

    unitSwitcher.innerHTML = '';
    building.units.forEach((unit, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `unit-btn-${unit.id}`;
      btn.className = `unit-tab-btn${index === preferredUnitIndex ? ' is-active' : ''}`;
      btn.textContent = `${unit.code} · ${unit.beds}BR`;
      btn.addEventListener('click', () => {
        for (const el of unitSwitcher.querySelectorAll('.unit-tab-btn')) {
          el.classList.remove('is-active');
        }
        btn.classList.add('is-active');
        scene.focusBuilding(building.id, unit);
        renderActiveUnit(unit);
      });
      unitSwitcher.appendChild(btn);
    });

    renderActiveUnit(building.units[preferredUnitIndex] || building.units[0]);
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
  }

  function syncWatermarkState(unit) {
    const locked = Boolean(unit?.isWatermarkedPreview);
    watermarkBanner.hidden = !locked;
    videoWatermark.hidden = !locked;
    reelWatermark.hidden = !locked;
    if (btnDownloadReel) {
      btnDownloadReel.classList.toggle('is-locked', locked);
      btnDownloadReel.textContent = locked ? 'Unlock $79 to Download ↓' : 'Download 9:16 MP4 ↓';
    }
  }

  function renderActiveUnit(unit) {
    activeUnit = unit;
    const mlsPrefix = unit.mlsNumber ? `${unit.mlsNumber} · ` : '';
    unitCodeEl.textContent = `${mlsPrefix}${unit.code} (Floor ${unit.floor})`;
    unitTitleEl.textContent = unit.title;
    unitSpecsEl.textContent = `${unit.beds} Bed · ${unit.baths} Bath · ${unit.area} · ${unit.exposure}`;
    unitPriceAedEl.textContent = unit.rentAed;
    unitPriceUsdEl.textContent = unit.rentUsd;

    recoDisclosureText.textContent =
      unit.recoDisclosure ||
      'AI-synthesized camera motion anchored strictly to actual listing photography. Zero structural edits.';

    syncWatermarkState(unit);

    const resolvedVideoSrc = resolveMedia(unit.walkthroughVideo);
    if (walkthroughVideo.dataset.rawSrc !== unit.walkthroughVideo) {
      walkthroughVideo.dataset.rawSrc = unit.walkthroughVideo;
      walkthroughVideo.src = resolvedVideoSrc;
      walkthroughVideo.load();
    }
    walkthroughVideo.play().catch(() => {});

    // 9:16 Vertical Social Reel
    const tabReel = document.getElementById('tab-reel');
    if (unit.reelVideo && !isUnbrandedMode) {
      tabReel.hidden = false;
      const resolvedReel = resolveMedia(unit.reelVideo);
      if (reelVideo.dataset.rawSrc !== unit.reelVideo) {
        reelVideo.dataset.rawSrc = unit.reelVideo;
        reelVideo.src = resolvedReel;
        reelVideo.load();
      }
      if (btnDownloadReel) {
        btnDownloadReel.href = resolvedReel;
        btnDownloadReel.download = `${unit.id}-gta-reel-9x16.mp4`;
      }
    } else {
      tabReel.hidden = true;
      if (activeMediaView === 'reel') activeMediaView = 'compare';
    }

    // Keyframe jump chips
    keyframeBar.innerHTML = '';
    (unit.walkthroughPath || []).forEach((wp) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'kf-chip';
      chip.textContent = `${wp.label} (${wp.time.toFixed(1)}s)`;
      chip.addEventListener('click', () => {
        walkthroughVideo.pause();
        walkthroughVideo.currentTime = wp.time;
      });
      keyframeBar.appendChild(chip);
    });

    // Floor plan + interactive numbered dolly waypoints
    floorplanImg.src = resolveMedia(unit.floorPlan);
    floorplanImg.alt = `${unit.code} architectural floor plan`;
    floorplanPins.innerHTML = '';
    (unit.walkthroughPath || []).forEach((wp, idx) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'fp-pin';
      pin.style.left = `${wp.x}%`;
      pin.style.top = `${wp.y}%`;
      pin.title = `Jump walkthrough to ${wp.label}`;
      pin.textContent = String(idx + 1);
      pin.addEventListener('click', () => {
        setMediaView('compare');
        walkthroughVideo.pause();
        walkthroughVideo.currentTime = wp.time;
      });
      floorplanPins.appendChild(pin);
    });

    // Original Unaltered Listing Photos (DDF / RECO compliance)
    photoGrid.innerHTML = '';
    unit.photos.forEach((photo) => {
      const resolvedPhoto = resolveMedia(photo.src);
      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'photo-thumb-btn';
      thumbBtn.innerHTML = `
        <img src="${resolvedPhoto}" alt="${photo.caption}" />
        <span>${photo.caption}</span>
      `;
      thumbBtn.addEventListener('click', () => openLightbox(resolvedPhoto, photo.caption));
      photoGrid.appendChild(thumbBtn);
    });

    setMediaView(activeMediaView);
  }

  function setMediaView(view) {
    activeMediaView = view;
    for (const tab of document.querySelectorAll('.media-tab')) {
      tab.classList.toggle('is-active', tab.dataset.view === view);
    }
    panelWalkthrough.hidden = !(view === 'compare' || view === 'walkthrough');
    panelReel.hidden = view !== 'reel' || isUnbrandedMode || !activeUnit?.reelVideo;
    panelFloorplan.hidden = !(view === 'compare' || view === 'floorplan');
    panelPhotos.hidden = !(view === 'compare' || view === 'photos');

    if (view === 'reel') {
      walkthroughVideo.pause();
      reelVideo.play().catch(() => {});
    } else {
      reelVideo.pause();
    }
  }

  for (const tab of document.querySelectorAll('.media-tab')) {
    tab.addEventListener('click', () => setMediaView(tab.dataset.view));
  }

  // Intercept locked Reel download click to open $79 Checkout
  btnDownloadReel?.addEventListener('click', (e) => {
    if (activeUnit?.isWatermarkedPreview) {
      e.preventDefault();
      document.getElementById('checkout-dialog').showModal();
    }
  });

  function closeDrawer({ resetCamera = false } = {}) {
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    walkthroughVideo.pause();
    reelVideo.pause();
    syncRailSelection(null);
    scene.clearSelection({ resetCamera });
  }

  document.getElementById('btn-close-drawer').addEventListener('click', () => closeDrawer({ resetCamera: false }));
  document.getElementById('btn-return-3d').addEventListener('click', () => closeDrawer({ resetCamera: true }));

  // Region Switcher (GTA Mississauga/Toronto <-> Dubai Opera)
  const regionBtns = document.querySelectorAll('[data-region]');
  for (const rBtn of regionBtns) {
    rBtn.addEventListener('click', async () => {
      const nextRegion = rBtn.dataset.region;
      if (nextRegion === activeRegion) return;
      activeRegion = nextRegion;
      activeManifest = manifests[activeRegion];
      await preloadManifestMedia(activeManifest, blobCache);

      for (const b of regionBtns) b.classList.toggle('is-active', b.dataset.region === activeRegion);
      closeDrawer({ resetCamera: false });
      renderManifestHeaderAndModals();
      renderTowerRail();
      scene.setManifestAndRegion(activeManifest);
      applyLighting(parseInt(timeSlider.value, 10) / 100);
    });
  }

  // Lighting Slider, Presets & GTA 43.6N Season Toggle
  const timeSlider = document.getElementById('time-slider');
  const solarClock = document.getElementById('solar-clock-readout');
  const lightingPresets = document.querySelectorAll('[data-time]');
  const seasonButtons = document.querySelectorAll('[data-season]');

  function applyLighting(normVal) {
    scene.setTimeOfDay(normVal);
    timeSlider.value = String(Math.round(normVal * 100));
    solarClock.textContent = formatSolarTime(normVal, activeRegion, activeSeason);
    for (const chip of lightingPresets) {
      const target = parseFloat(chip.dataset.time);
      chip.classList.toggle('is-active', Math.abs(target - normVal) < 0.11);
    }
  }

  timeSlider.addEventListener('input', (e) => {
    applyLighting(parseInt(e.target.value, 10) / 100);
  });

  for (const chip of lightingPresets) {
    chip.addEventListener('click', () => applyLighting(parseFloat(chip.dataset.time)));
  }

  for (const sBtn of seasonButtons) {
    sBtn.addEventListener('click', () => {
      activeSeason = sBtn.dataset.season;
      for (const b of seasonButtons) b.classList.toggle('is-active', b.dataset.season === activeSeason);
      scene.setSeason(activeSeason);
      applyLighting(parseInt(timeSlider.value, 10) / 100);
    });
  }

  // Camera Vantage Presets
  const camButtons = document.querySelectorAll('[data-cam]');
  for (const btn of camButtons) {
    btn.addEventListener('click', () => {
      for (const b of camButtons) b.classList.remove('is-active');
      btn.classList.add('is-active');
      scene.flyToCameraPreset(btn.dataset.cam);
    });
  }

  // PropTx Article 6 Unbranded Mode Preview & Link Copy
  document.getElementById('btn-toggle-unbranded')?.addEventListener('click', () => {
    applyUnbrandedMode(true, { interactivePreview: true });
    showToast('Switched to PropTx Article 6 Unbranded MLS® View');
  });

  document.getElementById('btn-exit-unbranded')?.addEventListener('click', () => {
    applyUnbrandedMode(false);
    showToast('Restored Branded Realtor Marketing View');
  });

  async function copyPropTxUnbrandedUrl() {
    const u = new URL(window.location.origin + window.location.pathname);
    u.searchParams.set('mls', 'unbranded');
    if (activeUnit?.id) {
      u.searchParams.set('tour', activeUnit.id);
    }
    if (activeRegion !== 'gta') {
      u.searchParams.set('region', activeRegion);
    }
    try {
      await navigator.clipboard.writeText(u.toString());
    } catch {
      // Clipboard blocked in headless context
    }
    showToast(`Copied PropTx Unbranded MLS® Link: ${u.pathname}${u.search}`);
  }

  document.getElementById('btn-copy-unbranded-url')?.addEventListener('click', copyPropTxUnbrandedUrl);
  document.getElementById('btn-copy-mls-quick')?.addEventListener('click', copyPropTxUnbrandedUrl);

  // Modals: Studio, Checkout, Booking, Estimates, Pipeline, Lightbox
  const studioDialog = document.getElementById('studio-dialog');
  const checkoutDialog = document.getElementById('checkout-dialog');
  const bookingDialog = document.getElementById('booking-dialog');
  const estimatesDialog = document.getElementById('estimates-dialog');
  const pipelineDialog = document.getElementById('pipeline-dialog');
  const lightboxDialog = document.getElementById('lightbox-dialog');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');

  document.getElementById('btn-open-studio')?.addEventListener('click', () => studioDialog.showModal());
  document.getElementById('btn-open-checkout')?.addEventListener('click', () => checkoutDialog.showModal());
  document.getElementById('btn-book-showing')?.addEventListener('click', () => bookingDialog.showModal());
  document.getElementById('btn-source-compare')?.addEventListener('click', () => estimatesDialog.showModal());
  document.getElementById('btn-wan-pipeline')?.addEventListener('click', () => pipelineDialog.showModal());

  const bookingForm = document.getElementById('booking-form');
  const bookingConfirmMsg = document.getElementById('booking-confirm-msg');
  bookingForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const webhookUrl = import.meta.env?.VITE_BOOKING_WEBHOOK_URL;
    const submitBtn = bookingForm.querySelector('button[type="submit"]');
    const formData = new FormData(bookingForm);
    const payload = {
      buyer_name: formData.get('buyer_name'),
      contact: formData.get('contact'),
      preferred_time: formData.get('preferred_time'),
      representation: formData.get('representation'),
      building: activeBuilding?.name || 'GTA Condo Showcase',
      unit_code: activeUnit?.code || '',
      unit_title: activeUnit?.title || '',
      tour_url: window.location.href,
      submitted_at: new Date().toISOString(),
    };

    if (!webhookUrl) {
      bookingDialog.close();
      showToast('Demo showing request received — connect VITE_BOOKING_WEBHOOK_URL for live lead alerts.');
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
    }
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bookingForm.reset();
      bookingDialog.close();
      showToast('Showing request sent to listing agent ✓');
    } catch (err) {
      if (bookingConfirmMsg) {
        bookingConfirmMsg.textContent = `Could not reach booking webhook (${err.message}). Please try again.`;
      }
      showToast('Showing request delivery failed — check webhook URL.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Confirm Showing Request →';
      }
    }
  });

  document.getElementById('btn-copy-cli')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(activeManifest.wan22Pipeline.cliCommand);
      btn.textContent = 'Copied ✓';
      setTimeout(() => {
        btn.textContent = 'Copy CLI Command';
      }, 1800);
    } catch {
      btn.textContent = 'Select & Copy Below';
    }
  });

  function openLightbox(src, caption) {
    lightboxImg.src = src;
    lightboxImg.alt = caption;
    lightboxCaption.textContent = caption;
    lightboxDialog.showModal();
  }

  document.getElementById('btn-enlarge-plan')?.addEventListener('click', () => {
    if (activeUnit) {
      openLightbox(
        resolveMedia(activeUnit.floorPlan),
        `${activeUnit.code} — ${activeUnit.title} Floor Plan`
      );
    }
  });

  for (const closeBtn of document.querySelectorAll('[data-close-modal]')) {
    closeBtn.addEventListener('click', () => {
      const targetDialog = document.getElementById(closeBtn.dataset.closeModal);
      if (targetDialog) targetDialog.close();
    });
  }

  for (const dlg of [studioDialog, checkoutDialog, bookingDialog, estimatesDialog, pipelineDialog, lightboxDialog]) {
    dlg?.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }

  // Wire Self-Serve GTA Listing Tour Studio & Stripe Unlock
  initStudioAndCheckout({
    onNotify: showToast,
    async onPublishPreviewListing(targetBuildingId, newUnit, pose) {
      if (activeRegion !== 'gta') {
        document.getElementById('region-gta')?.click();
      }
      const targetBuilding =
        activeManifest.buildings.find((b) => b.id === targetBuildingId) || activeManifest.buildings[0];
      targetBuilding.units.unshift(newUnit);
      scene.focusBuilding(targetBuilding.id, newUnit);
      if (pose) {
        scene.focusSuitePose(pose);
      }
      openBuildingDrawer(targetBuilding, 0);
      showToast('Watermarked GTA Preview Tour Ready · Review or Unlock Below');
    },
    onUnlockActiveListing({ isLiveCheckout, plan } = {}) {
      if (activeUnit) {
        activeUnit.isWatermarkedPreview = false;
        activeUnit.rentUsd = 'Unlocked ✓ · PropTx Unbranded MLS® & 9:16 Reel Active';
        renderActiveUnit(activeUnit);
      }
      const planLabel = plan === 'pro' ? 'Pro Plan ($199/mo)' : '$79 CAD Single Unlock';
      showToast(
        isLiveCheckout
          ? `Stripe checkout opened (${planLabel}) · Preview unlocked locally ✓`
          : `Demo preview unlocked (${planLabel}) · Connect VITE_STRIPE_PAYMENT_LINK for live checkout ✓`
      );
    },
  });

  // Initial Render
  renderManifestHeaderAndModals();
  renderTowerRail();
  applyLighting(0.44);

  // Direct Listing Tour Deep-Link (?tour=<unitId> or ?mls=unbranded&tour=<unitId>)
  if (requestedTourId) {
    for (const b of activeManifest.buildings || []) {
      const idx = (b.units || []).findIndex((u) => u.id === requestedTourId);
      if (idx !== -1) {
        scene.focusBuilding(b.id, b.units[idx]);
        openBuildingDrawer(b, idx);
        break;
      }
    }
  }
}

await initApp();
