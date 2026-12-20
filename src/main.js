import { DubaiWindowScene } from './scene/dubaiScene.js';
import { computeGtaSeasonalSunModifiers, computeGtaSunVectorEnu } from './scene/google3dTilesAdapter.js';
import { createCaptureViewer } from './ui/captureViewer.js';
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

async function loadManifest(region) {
  const path = region === 'gta' ? '/data/gta_manifest.json' : '/data/scene_manifest.json';
  const response = await fetch(withBase(path));
  if (!response.ok) throw new Error('Unable to load the selected region');
  return { ...await response.json(), regionId: region };
}

export async function initApp(savedTour) {
  const urlParams = new URLSearchParams(window.location.search);
  const isStrictQueryUnbranded = urlParams.get('mls') === 'unbranded';
  const requestedTourId = urlParams.get('tour')?.trim() || '';
  const isClientTourMode = Boolean(requestedTourId) || urlParams.get('client') === '1';
  const isAdminMode = urlParams.get('admin') === '1' && !isStrictQueryUnbranded;
  const initialRegion =
    urlParams.get('region') === 'dubai' && !isStrictQueryUnbranded && !savedTour ? 'dubai' : 'gta';

  document.body.classList.toggle('is-client-tour', isClientTourMode);
  document.body.classList.toggle('is-admin-mode', isAdminMode);

  let activeRegion = initialRegion;
  const manifests = { [activeRegion]: await loadManifest(activeRegion) };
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

  const statusEl = document.getElementById('scene-status');
  const scene = new DubaiWindowScene({
    onSceneStatus(status, message) {
      statusEl.dataset.state = status;
      statusEl.textContent = message || {
        loading: 'Loading 3D map…',
        refining: 'Refining 3D map…',
        live: 'Live 3D map · Estimated view',
      }[status];
    },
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

  function openBuildingDrawer(building, preferredUnitIndex = 0, initialMode = null) {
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

    renderActiveUnit(building.units[preferredUnitIndex] || building.units[0], initialMode);
    drawer.classList.add('is-open');
    drawer.inert = false;
    drawer.setAttribute('aria-hidden', 'false');
    if (initialMode && activeRegion === 'gta') openBalcony(initialMode);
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

  function renderActiveUnit(unit, initialMode) {
    activeUnit = unit;
    balconyButton.hidden = activeRegion !== 'gta';
    towerButton.hidden = towerMode.hidden = !hasTower(activeBuilding);
    const capture = unit.balconyView;
    const label = capture?.sample ? 'Sample photo' : capture?.src ? 'Actual view' : 'No photo';
    document.getElementById('balcony-summary').textContent = label + ' · Explore 3D · Sun preview';
    if (scene.isLiveTilesActive) selectCameraButton(scene.activeCameraPreset);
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

    // 9:16 Vertical Social Reel
    const tabReel = document.getElementById('tab-reel');
    if (unit.reelVideo && !isUnbrandedMode) {
      tabReel.hidden = false;
      const resolvedReel = withBase(unit.reelVideo);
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
      const resolvedPhoto = withBase(photo.src);
      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'photo-thumb-btn';
      const thumbnail = document.createElement('img');
      thumbnail.loading = 'lazy';
      thumbnail.src = resolvedPhoto;
      thumbnail.alt = '';
      const caption = document.createElement('span');
      caption.textContent = photo.caption;
      thumbBtn.append(thumbnail, caption);
      thumbBtn.addEventListener('click', () => openLightbox(resolvedPhoto, photo.caption));
      photoGrid.appendChild(thumbBtn);
    });

    if (!initialMode || activeRegion !== 'gta') setMediaView(activeMediaView);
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

    if (!panelFloorplan.hidden) floorplanImg.src = withBase(activeUnit.floorPlan);
    for (const [video, panel, src] of [
      [walkthroughVideo, panelWalkthrough, activeUnit.walkthroughVideo],
      [reelVideo, panelReel, activeUnit.reelVideo],
    ]) {
      if (panel.hidden || !src) {
        video.pause();
        continue;
      }
      if (video.dataset.rawSrc !== src) {
        video.preload = 'metadata';
        video.dataset.rawSrc = src;
        video.src = withBase(src);
      }
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(() => {});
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
    drawer.inert = true;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    walkthroughVideo.pause();
    reelVideo.pause();
    syncRailSelection(null);
    scene.clearSelection({ resetCamera });
    if (resetCamera) selectCameraButton('window');
  }

  document.getElementById('btn-close-drawer').addEventListener('click', () => closeDrawer({ resetCamera: false }));
  document.getElementById('btn-return-3d').addEventListener('click', () => closeDrawer({ resetCamera: true }));

  // Region Switcher (GTA Mississauga/Toronto <-> Dubai Opera)
  const regionBtns = document.querySelectorAll('[data-region]');
  async function selectRegion(nextRegion) {
    if (nextRegion === activeRegion) return;
    for (const b of regionBtns) b.disabled = true;
    try {
      manifests[nextRegion] ??= await loadManifest(nextRegion);
    } catch {
      showToast('Could not load the region. Please try again.');
      return false;
    } finally {
      for (const b of regionBtns) b.disabled = false;
    }
    activeRegion = nextRegion;
    activeManifest = manifests[activeRegion];

    for (const b of regionBtns) b.classList.toggle('is-active', b.dataset.region === activeRegion);
    closeDrawer({ resetCamera: false });
    selectCameraButton('window');
    renderManifestHeaderAndModals();
    renderTowerRail();
    scene.setManifestAndRegion(activeManifest);
    applyLighting(parseInt(timeSlider.value, 10) / 100);
    return true;
  }

  for (const button of regionBtns) {
    button.addEventListener('click', () => selectRegion(button.dataset.region));
  }

  // Lighting Slider, Presets & GTA 43.6N Season Toggle
  const timeSlider = document.getElementById('time-slider');
  const solarClock = document.getElementById('solar-clock-readout');
  const lightingPresets = document.querySelectorAll('[data-time]');
  const seasonButtons = document.querySelectorAll('[data-season]');

  function applyLighting(normVal) {
    document.getElementById('solar-label').textContent =
      activeRegion === 'gta' ? 'Sun estimate' : 'Dubai lighting';
    scene.setTimeOfDay(normVal);
    timeSlider.value = String(Math.round(normVal * 100));
    solarClock.textContent = formatSolarTime(normVal, activeRegion, activeSeason);
    const sun = computeGtaSunVectorEnu(normVal, activeSeason);
    document.getElementById('sun-direction').textContent = sun.elevationDeg < 0
      ? 'Sun below horizon'
      : `Sun bearing ${sun.azimuthDeg}° · Elevation ${sun.elevationDeg}°`;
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
  function selectCameraButton(preset) {
    for (const button of camButtons) {
      const active = button.dataset.cam === preset;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  selectCameraButton('window');
  for (const btn of camButtons) {
    btn.addEventListener('click', () => {
      selectCameraButton(btn.dataset.cam);
      scene.flyToCameraPreset(btn.dataset.cam);
    });
  }

  const balconyButton = document.getElementById('open-balcony');
  const balconyViewer = document.getElementById('balcony-viewer');
  const captureViewer = createCaptureViewer(scene.renderer);
  const source = document.getElementById('balcony-source');
  const mapInfo = document.getElementById('map-info');
  const mapHome = mapInfo.parentElement;
  const modes = balconyViewer.querySelectorAll('[data-balcony-mode]');
  const actualButton = balconyViewer.querySelector('[data-balcony-mode="actual"]');
  const towerButton = document.getElementById('open-tower');
  const towerMode = balconyViewer.querySelector('[data-balcony-mode="building"]');
  const towerTools = document.getElementById('tower-tools');
  const towerMessage = document.getElementById('tower-message');
  const retryTower = document.getElementById('retry-tower');
  let tower, returnButton;
  function hasTower(building) {
    return activeRegion === 'gta' && building.id === 'absolute-world-south';
  }

  function closeTower() {
    tower?.abort();
    tower = null;
    delete balconyViewer.dataset.map;
    towerTools.hidden = towerMessage.hidden = true;
  }

  async function showTower() {
    closeTower();
    tower = new AbortController();
    const {signal} = tower;
    const message = towerMessage.querySelector('span');
    message.textContent = 'Loading Absolute World…';
    towerMessage.hidden = false;
    retryTower.hidden = true;
    towerMode.focus();
    try {
      const {openTower} = await import('./scene/absolute/viewer.js');
      if (signal.aborted) return;
      await openTower(scene, activeUnit.floor, signal, live => {
        balconyViewer.dataset.map = live ? 'tiles' : 'preview';
        source.textContent = live ? (isUnbrandedMode ? 'Illustrative tower models · Google basemap' : 'Illustrative towers by PropView') : 'Illustrative model · Setting estimated';
      });
      if (signal.aborted) return;
      towerMessage.hidden = true;
      towerTools.hidden = false;
    } catch {
      if (signal.aborted) return;
      tower.abort();
      message.textContent = 'Tower unavailable. Try again or choose another view.';
      retryTower.hidden = false;
    }
  }
  retryTower.addEventListener('click',showTower);
  let previousLight;
  let previousSeason;
  let sunTime;

  function setBalconyMode(mode) {
    const view = activeUnit.balconyView;
    if (mode === 'actual' && !view?.src) mode = 'explore';
    if (document.body.dataset.balcony === mode) return;
    if (document.body.dataset.balcony === 'sun') sunTime = scene.timeOfDay;
    document.body.dataset.balcony = mode;
    for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.balconyMode === mode));
    closeTower();
    scene.setPhotoActive(mode === 'actual' || mode === 'building');
    if (mode === 'building') {
      captureViewer.hide();
      source.textContent = 'Illustrative model · Setting estimated';
      showTower();
    } else if (mode === 'actual') {
      const kind = { sphere: '360° panorama', wide: 'Wide panorama', photo: 'Balcony photo' }[view.type];
      source.textContent = [
        view.sample ? 'Sample photo · Illustrative only' : kind || 'Balcony photo',
        view.capturedOn,
        Number.isFinite(view.bearingDeg) && `Center ${view.bearingDeg}°`,
        view.type !== 'sphere' && view.horizontalFov && `${view.horizontalFov}° wide`,
      ].filter(Boolean).join(' · ');
      captureViewer.show({ ...view, src: withBase(view.src), tilePath: withBase(view.tilePath) });
      document.getElementById('capture-stage').focus();
    } else {
      captureViewer.hide();
      source.textContent = mode === 'sun' ? 'Simulated light · Building obstructions excluded'
        : view?.src ? 'Daylight model' : 'Daylight model · No balcony photo supplied';
      if (mode === 'sun') {
        scene.focusBuilding(activeBuilding.id, activeUnit);
        selectCameraButton('window');
      }
      applyLighting(mode === 'sun' ? sunTime : 0.92);
      balconyViewer.querySelector('[aria-pressed="true"]').focus();
    }
  }

  function openBalcony(mode) {
    returnButton = mode === 'building' ? towerButton : balconyButton;
    previousLight = scene.timeOfDay;
    previousSeason = activeSeason;
    sunTime = previousLight;
    scene.balconyOpen = true;
    walkthroughVideo.pause();
    reelVideo.pause();
    drawer.inert = true;
    hoverCard.hidden = true;
    balconyViewer.hidden = false;
    document.getElementById('balcony-info').append(mapInfo);
    document.getElementById('balcony-building').textContent = activeBuilding.shortName;
    document.getElementById('balcony-suite').textContent = activeUnit.code;
    actualButton.disabled = !activeUnit.balconyView?.src;
    actualButton.textContent = activeUnit.balconyView?.sample ? 'Sample photo' : 'Actual view';
    setBalconyMode(mode);
  }

  function leaveBalcony() {
    if (savedTour) {
      const url = new URL(location.href);
      url.searchParams.delete('view');
      location.replace(url);
      return;
    }
    closeTower();
    captureViewer.hide();
    scene.setPhotoActive(false);
    scene.balconyOpen = false;
    delete document.body.dataset.balcony;
    mapHome.append(mapInfo);
    balconyViewer.hidden = true;
    drawer.inert = false;
    if (activeSeason !== previousSeason) document.querySelector('[data-season="' + previousSeason + '"]').click();
    applyLighting(previousLight);
    setMediaView(activeMediaView);
    returnButton.focus();
  }

  balconyButton.addEventListener('click', () => openBalcony('actual'));
  towerButton.addEventListener('click', () => openBalcony('building'));
  for (const button of modes) {
    button.addEventListener('click', () => setBalconyMode(button.dataset.balconyMode));
  }
  document.getElementById('back-to-listing').addEventListener('click', leaveBalcony);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !balconyViewer.hidden) leaveBalcony();
  });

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
    if (activeUnit?.id.startsWith('custom-')) {
      showToast('Local previews cannot be shared. Publish a saved listing to get a tour link.');
      return;
    }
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
      window.prompt('Copy this tour link', u.toString());
      return;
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

  const studioButton = document.getElementById('btn-open-studio');
  const connected = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (connected) {
    const dashboard = document.createElement('button');
    dashboard.type = 'button';
    dashboard.className = studioButton.className;
    dashboard.textContent = 'My listings';
    dashboard.onclick = () => location.assign('?workspace=1');
    studioButton.before(dashboard);
    studioButton.classList.remove('hud-btn-gold');
    studioButton.textContent = 'Try local demo';
    document.getElementById('studio-modal-title').textContent = 'Demo only · Unsaved preview with sample media';
  }
  studioButton.addEventListener('click', () => studioDialog.showModal());
  document.getElementById('btn-open-checkout')?.addEventListener('click', () => checkoutDialog.showModal());
  document.getElementById('btn-book-showing')?.addEventListener('click', () => bookingDialog.showModal());
  document.getElementById('btn-source-compare')?.addEventListener('click', () => {
    const source = activeManifest.project?.sourcePhoto;
    if (source) document.getElementById('source-window-img').src = withBase(source);
    estimatesDialog.showModal();
  });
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
        withBase(activeUnit.floorPlan),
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
      if (activeRegion !== 'gta' && !await selectRegion('gta')) return;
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
  if (savedTour) {
    const { tourContext } = await import('./listings/start.js');
    const { building, unit } = tourContext(savedTour, activeManifest.buildings);
    activeBuilding = building;
    activeUnit = unit;
    towerMode.hidden = !hasTower(activeBuilding);
    scene.focusBuilding(activeBuilding.id, activeUnit);
    openBalcony(urlParams.get('view'));
  } else if (requestedTourId) {
    for (const b of activeManifest.buildings || []) {
      const idx = (b.units || []).findIndex((u) => u.id === requestedTourId);
      if (idx !== -1) {
        scene.focusBuilding(b.id, b.units[idx]);
        const view = urlParams.get('view');
        const supported = ['actual', 'explore', 'sun'].includes(view) ||
          (view === 'building' && hasTower(b));
        openBuildingDrawer(b, idx, supported ? view : null);
        break;
      }
    }
  }
}
