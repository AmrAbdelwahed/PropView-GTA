import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  computeGtaSeasonalSunModifiers,
  computeGtaSunVectorEnu,
  computeSuiteViewPose,
} from './google3dTilesAdapter.js';
import { Google3DTilesLayer } from './google3dTilesLayer.js';
import {
  createCurtainWallTextures,
  createRoadTexture,
  createSandstoneFacadeTextures,
  createSkyDomeMaterial,
  createSkyProbe,
} from './textures.js';

const REGION_CAMERA_PRESETS = {
  gta: {
    window: {
      position: new THREE.Vector3(-42, 74, 118),
      target: new THREE.Vector3(8, 26, -24),
    },
    boulevard: {
      position: new THREE.Vector3(16, 15, 76),
      target: new THREE.Vector3(-6, 36, -18),
    },
    aerial: {
      position: new THREE.Vector3(-84, 116, 98),
      target: new THREE.Vector3(18, 26, -34),
    },
  },
  dubai: {
    window: {
      position: new THREE.Vector3(16, 76, 118),
      target: new THREE.Vector3(6, 24, -18),
    },
    boulevard: {
      position: new THREE.Vector3(44, 16, 74),
      target: new THREE.Vector3(-12, 36, -16),
    },
    aerial: {
      position: new THREE.Vector3(-76, 112, 96),
      target: new THREE.Vector3(8, 28, -24),
    },
  },
};

export class DubaiWindowScene {
  constructor({ container, manifest, onHoverBuilding, onSelectBuilding, onTilesAttribution, onSceneStatus }) {
    this.container = container;
    this.manifest = manifest;
    this.regionId = manifest.regionId || 'dubai';
    this.season = 'summer';
    this.onHoverBuilding = onHoverBuilding;
    this.onSelectBuilding = onSelectBuilding;
    this.onTilesAttribution = onTilesAttribution;
    this.onSceneStatus = onSceneStatus;
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this._animate = this._animate.bind(this);
    this.invalidate = () => {
      if (this.towerDraw) return this.towerDraw();
      if (!this._raf && !document.hidden && !this.photoActive) this._raf = requestAnimationFrame(this._animate);
    };

    this.timeOfDay = 0.44;
    this.hoveredId = null;
    this.selectedId = null;
    this.interactiveMeshes = [];
    this.buildingGroups = new Map();
    this.emissiveMaterials = [];
    this.streetLightBulbs = [];
    this.vehicles = [];
    this.lrtTrains = [];
    this.cameraTween = null;
    this.worldGroup = null;

    this.googleTilesLayer = null;
    this.isLiveTilesActive = false;
    this.activeGeoPose = null;
    this.activeCameraPreset = 'window';

    this.pointer = new THREE.Vector2(-999, -999);
    this.pointerDownPos = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this._initRendererAndScene();
    this._initLighting();
    this._buildSkyDome();
    this._initGoogleTilesIfConfigured();
    this._bindEvents();
    this.setTimeOfDay(this.timeOfDay);
  }

  _initRendererAndScene() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xd9b391, 0.00135);

    const presets = REGION_CAMERA_PRESETS[this.regionId] || REGION_CAMERA_PRESETS.gta;
    this.camera = new THREE.PerspectiveCamera(43, width / height, 0.5, 1800);
    this.camera.position.copy(presets.window.position);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(presets.window.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 330;
    this.controls.update();
  }

  _initLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xdbeeff, 0x5c4d3c, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcf96, 2.6);
    this.sunLight.position.set(-140, 85, -90);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 520;
    const d = 185;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.cityGlowLight = new THREE.PointLight(0xffa958, 0.0, 280, 1.4);
    this.cityGlowLight.position.set(8, 22, 12);
    this.scene.add(this.cityGlowLight);
  }

  _buildSkyDome() {
    this.skyMat = createSkyDomeMaterial();
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(950, 40, 28), this.skyMat);
    this.scene.add(this.skyDome);
  }

  _getPoseForBuilding(building) {
    return computeSuiteViewPose({
      neighbourhoodKey: building?.neighbourhoodKey || 'square-one',
      lat: building?.lat,
      lng: building?.lng,
      groundElevationM: building?.groundElevationM,
      geoidOffsetM: building?.geoidOffsetM,
      label: building?.shortName || building?.name,
      floor: building?.defaultFloor ?? building?.units?.[0]?.floor ?? 38,
      exposure: building?.defaultExposure ?? 'SE',
    });
  }

  _initGoogleTilesIfConfigured() {
    const apiKey = import.meta.env?.VITE_GOOGLE_MAPS_3D_TILES_KEY;
    if (this.regionId !== 'gta' || !apiKey) {
      this._showPreview('Generated preview');
      return;
    }

    this._setStatus('loading');
    const initialBuilding = this.manifest?.buildings?.[0] || null;
    const initialPose = this._getPoseForBuilding(initialBuilding);
    this.activeGeoPose = initialPose;

    try {
      this.googleTilesLayer = new Google3DTilesLayer({
        apiKey,
        scene: this.scene,
        camera: this.camera,
        renderer: this.renderer,
        initialPose,
        onAttributionChange: (text) => this.onTilesAttribution?.(text),
        onStatus: status => this._setStatus(status),
        invalidate: this.invalidate,
        onFallback: reason => this._showPreview('Generated preview · ' + reason),
      });
      this.isLiveTilesActive = true;
      this.renderer.shadowMap.enabled = false;
      this.camera.fov = initialPose.fov;
      this.camera.near = 1.0;
      this.camera.far = 25000;
      this.camera.updateProjectionMatrix();
      this.controls.minDistance = 12;
      this.controls.maxDistance = 2400;
      this.controls.maxPolarAngle = Math.PI * 0.97;
      this.scene.fog.density = 0.000125;
      if (this.renderer) this.renderer.toneMappingExposure = 1.02;
      if (this.skyDome) this.skyDome.scale.setScalar(20);

      const presets = this.googleTilesLayer.getCameraPresetsForPose(initialPose);
      this._configureView(presets.window);
      this.camera.position.copy(presets.window.position);
      this.controls.target.copy(presets.window.target);
      this.controls.update();
    } catch (err) {
      console.warn('Unable to initialize 3D tiles', err.name);
      this._showPreview('Generated preview · Map unavailable');
    }
  }

  _setStatus(status, message) {
    if (status === this.status && message === this.statusMessage) return;
    this.status = status;
    this.statusMessage = message;
    this.onSceneStatus?.(status, message);
    this._syncLoadTimeout();
  }

  _syncLoadTimeout() {
    clearTimeout(this.loadTimeout);
    if (this.status === 'loading' && (!this.photoActive || this.towerDraw)) {
      this.loadTimeout = setTimeout(() => this._showPreview('Generated preview · Map timed out'), 30000);
    }
  }

  setPhotoActive(active) {
    if (this.photoActive === active) return;
    this.photoActive = active;
    this.controls.enabled = !active;
    this._syncLoadTimeout();
    if (active) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    } else {
      this.invalidate();
    }
  }

  useTowerMap(options, draw, fallback, signal) {
    const layer = this.googleTilesLayer;
    if (!layer) return;
    clearTimeout(this.refineTimer);
    this.towerDraw = draw;
    this.towerFallback = fallback;
    this._syncLoadTimeout();
    signal.addEventListener('abort', () => {
      this.towerDraw = this.towerFallback = null;
      layer.releaseOverlay();
      this._syncLoadTimeout();
    }, {once:true});
    layer.attachOverlay(options);
    return layer;
  }

  _showPreview(message) {
    this._disposeGoogleTiles();
    this.towerFallback?.();
    this._setStatus('preview', message);
    const preset = REGION_CAMERA_PRESETS[this.regionId][this.activeCameraPreset];
    this.cameraTween = null;
    this.camera.position.copy(preset.position);
    this.controls.target.copy(preset.target);
    this.controls.update();
    this.invalidate();
  }

  _configureView(preset) {
    const suite = this.activeCameraPreset === 'window';
    this.eye = suite ? preset.position : null;
    this.controls.enablePan = !suite;
    this.controls.enableZoom = !suite;
    this.controls.rotateSpeed = suite ? -0.45 : 1;
    this.camera.fov = suite ? this.activeGeoPose.fov : 35;
    this.camera.updateProjectionMatrix();
  }

  _disposeGoogleTiles() {
    if (this.googleTilesLayer) {
      this.googleTilesLayer.dispose();
      this.googleTilesLayer = null;
    }
    this.isLiveTilesActive = false;
    this.eye = null;
    this.controls.enablePan = this.controls.enableZoom = true;
    this.controls.rotateSpeed = 1;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.renderer.shadowMap.enabled = true;
    if (this.camera) {
      this.camera.fov = 43;
      this.camera.near = 0.5;
      this.camera.far = 1800;
      this.camera.updateProjectionMatrix();
    }
    if (this.controls) {
      this.controls.minDistance = 24;
      this.controls.maxDistance = 330;
    }
    if (this.renderer) this.renderer.toneMappingExposure = 1.08;
    if (this.skyDome) this.skyDome.scale.setScalar(1);
    if (this.scene?.fog) this.scene.fog.density = 0.00135;
    this.onTilesAttribution?.('');
  }

  focusSuitePose(pose) {
    if (!pose) return;
    this.activeGeoPose = pose;
    if (this.isLiveTilesActive && this.googleTilesLayer) {
      this.googleTilesLayer.setLocationPose(pose);
      this.googleTilesLayer.setSolarGrading(this.timeOfDay, this.season);
      this.activeCameraPreset = 'window';
      this.googleTilesLayer.setVantageMode('window');
      const presets = this.googleTilesLayer.getCameraPresetsForPose(pose);
      this._configureView(presets.window);
      this._startCameraTween(presets.window.position, presets.window.target);
    }
  }

  setManifestAndRegion(manifest) {
    this.manifest = manifest;
    this.regionId = manifest.regionId || 'dubai';
    this.hoveredId = null;
    this.selectedId = null;
    this._disposeGoogleTiles();
    this.activeCameraPreset = 'window';
    this.cameraTween = null;
    this._clearWorldGroup();
    this._initGoogleTilesIfConfigured();
    this.setTimeOfDay(this.timeOfDay);
  }

  setSeason(season) {
    this.season = season === 'winter' ? 'winter' : 'summer';
    this.setTimeOfDay(this.timeOfDay);
  }

  _clearWorldGroup() {
    if (this.worldGroup) {
      const resources = new Set();
      this.worldGroup.traverse(obj => {
        if (obj.isInstancedMesh) resources.add(obj);
        if (obj.geometry) resources.add(obj.geometry);
        for (const mat of [obj.material].flat()) {
          if (!mat) continue;
          resources.add(mat);
          for (const v of Object.values(mat)) if (v?.isTexture) resources.add(v);
        }
      });
      for (const resource of resources) resource.dispose();
      this.scene.remove(this.worldGroup);
      this.scene.environment?.dispose();
      this.scene.environment = null;
      this.gtaGroundMat = this.gulfWaterMat = null;
    }
    this.worldGroup = null;
    this.interactiveMeshes = [];
    this.buildingGroups.clear();
    this.emissiveMaterials = [];
    this.streetLightBulbs = [];
    this.vehicles = [];
    this.lrtTrains = [];
    this.carBodies = null;
    this.carHeadlights = null;
    this.carTaillights = null;
    this.viaductCurve = null;
  }

  _rebuildWorldForManifest(manifest) {
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    if ((manifest.regionId || 'dubai') === 'gta') {
      this._buildGtaMississaugaTorontoWorld();
    } else {
      this._buildDubaiOperaWorld();
    }
  }

  _registerEmissive(mat, baseIntensity = 1.0) {
    mat.userData.baseEmissiveIntensity = baseIntensity;
    this.emissiveMaterials.push(mat);
    return mat;
  }

  _tagInteractiveBuilding(group, buildingId, highlightMaterials) {
    const bData = this.manifest.buildings.find((b) => b.id === buildingId);
    group.userData = { buildingId, buildingData: bData, highlightMaterials };
    this.buildingGroups.set(buildingId, group);
    group.traverse((child) => {
      if (child.isMesh) {
        child.userData.buildingId = buildingId;
        this.interactiveMeshes.push(child);
      }
    });
  }

  /* ==========================================================================
   * REGION 1: GTA — MISSISSAUGA SQUARE ONE, PORT CREDIT & TORONTO WATERFRONT
   * ========================================================================== */
  _buildGtaMississaugaTorontoWorld() {
    // Lush Ontario green urban ground & parkland plane
    const groundMat = new THREE.MeshStandardMaterial({
      color: this.season === 'winter' ? 0x8d9398 : 0x5c7154,
      roughness: 0.93,
      metalness: 0.02,
    });
    this.gtaGroundMat = groundMat;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // Lake Ontario shimmering water expanse across the eastern & southern horizon
    this.gulfWaterMat = new THREE.MeshStandardMaterial({
      color: 0x265d7a,
      roughness: 0.2,
      metalness: 0.75,
    });
    const lakeOntario = new THREE.Mesh(new THREE.PlaneGeometry(1400, 900), this.gulfWaterMat);
    lakeOntario.rotation.x = -Math.PI / 2;
    lakeOntario.position.set(0, 0.04, -608);
    this.worldGroup.add(lakeOntario);

    // Waterfront shoreline boardwalk strip
    const shoreline = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 14),
      new THREE.MeshStandardMaterial({ color: 0xbdb7aa, roughness: 0.85 })
    );
    shoreline.rotation.x = -Math.PI / 2;
    shoreline.position.set(0, 0.08, -157);
    this.worldGroup.add(shoreline);

    // 1. Iconic Twisting "Absolute World" ('Marilyn Monroe') Twin Elliptical Towers (Square One!)
    this._createTwistingAbsoluteTower({
      buildingId: 'absolute-world-south',
      x: -14,
      z: -6,
      floors: 56,
      totalHeight: 88,
      radiusX: 10.2,
      radiusZ: 7.4,
      totalTwistDeg: 209,
      seed: 101,
      addBeacon: true,
    });

    // Companion North Absolute World Twisting Tower (50 floors, 200° twist)
    this._createTwistingAbsoluteTower({
      buildingId: 'absolute-world-south',
      x: 5,
      z: -15,
      floors: 50,
      totalHeight: 79,
      radiusX: 9.4,
      radiusZ: 7.0,
      totalTwistDeg: -198,
      seed: 145,
      addBeacon: false,
    });

    // Shared Square One Absolute Podium
    const podTex = createSandstoneFacadeTextures({ seed: 309, cols: 12, rows: 4 });
    const podMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: podTex.map,
        emissiveMap: podTex.emissiveMap,
        emissive: new THREE.Color(0xffc37b),
        roughness: 0.75,
      }),
      1.1
    );
    const sq1Pod = this._buildingBox(40, 7.5, 30, podMat);
    sq1Pod.position.set(-5, 3.75, -10);
    sq1Pod.castShadow = true;
    sq1Pod.receiveShadow = true;
    this.worldGroup.add(sq1Pod);

    // 2. M City Mississauga Flagship (60 floors, iconic undulating zigzag terrace balconies!)
    this._createZigzagMCityTower({
      buildingId: 'm-city-hurontario',
      x: -40,
      z: -8,
      floors: 60,
      totalHeight: 94,
      width: 16.5,
      depth: 15.5,
      seed: 233,
    });

    // 3. Port Credit Waterfront Suites overlooking Lake Ontario shoreline
    this._createSteppedOperaTower({
      buildingId: 'port-credit-waterfront',
      x: 68,
      z: -74,
      floors: 29,
      totalHeight: 54,
      width: 17,
      depth: 14,
      seed: 419,
    });

    // 4. Downtown Toronto Waterfront Cluster: Harbour Plaza + Iconic CN Tower + Rogers Centre Dome!
    this._createSteppedOperaTower({
      buildingId: 'toronto-harbour-plaza',
      x: 52,
      z: -102,
      floors: 66,
      totalHeight: 98,
      width: 16.5,
      depth: 15.5,
      seed: 512,
    });
    this._buildCnTowerAndTorontoCluster(78, -118);

    // 5. Hurontario Street + Hazel McCallion LRT Guideway + Glass Station + Hwy 403 Overpass
    this._buildHurontarioLrtAndHwy403();

    // 6. Surrounding Mississauga City Centre & Etobicoke Green Canopy + Mid-Rise Context
    this._buildGtaUrbanContext();

    // 7. Instanced GTA Highway & Hurontario Traffic + Animated Metrolinx LRT Light-Rail Trains
    this._buildGtaTrafficAndLrt();
  }

  _buildingBox(width, height, depth, facade) {
    // Merge adjacent face groups so a solid roof does not require six draw calls.
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.clearGroups();
    geometry.addGroup(0, 12, 0);
    geometry.addGroup(12, 12, 1);
    geometry.addGroup(24, 12, 0);
    const roof = new THREE.MeshStandardMaterial({ color: 0x879097, roughness: 0.9 });
    return new THREE.Mesh(geometry, [facade, roof]);
  }

  _createTwistingAbsoluteTower({
    buildingId,
    x,
    z,
    floors,
    totalHeight,
    radiusX,
    radiusZ,
    totalTwistDeg,
    seed,
    addBeacon,
  }) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const tex = createCurtainWallTextures({
      seed,
      cols: 36,
      rows: 2,
      glassTint: '#789bb0',
      glassDark: '#233846',
      slabColor: '#e5e3dc',
      occupancy: 0.58,
    });
    const glassMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: tex.map,
        roughnessMap: tex.roughnessMap,
        emissiveMap: tex.emissiveMap,
        emissive: new THREE.Color(0xffc982),
        metalness: 0.48,
        roughness: 0.22,
      }),
      1.5
    );
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xe6e3dc,
      roughness: 0.55,
      metalness: 0.15,
    });

    const podiumH = 7.5;
    const slices = Math.ceil(floors / 2);
    const sliceH = (totalHeight - podiumH) / slices;
    const cylGeo = new THREE.CylinderGeometry(1, 1, sliceH, 48, 1, true);
    const balconyGeo = new THREE.CylinderGeometry(1.10, 1.10, 0.20, 48);

    for (let s = 0; s < slices; s++) {
      const frac = s / (slices - 1);
      // Subtle hourglass waist pinch like the real Absolute World towers!
      const waist = 1.0 - 0.14 * Math.sin(frac * Math.PI);
      const rotRad = THREE.MathUtils.degToRad(totalTwistDeg * frac);
      const cy = podiumH + s * sliceH + sliceH / 2;

      const sliceMesh = new THREE.Mesh(cylGeo, glassMat);
      sliceMesh.position.y = cy;
      sliceMesh.scale.set(radiusX * waist, 1, radiusZ * waist);
      sliceMesh.rotation.y = rotRad;
      sliceMesh.castShadow = true;
      sliceMesh.receiveShadow = true;
      group.add(sliceMesh);

      const balcMesh = new THREE.Mesh(balconyGeo, slabMat);
      balcMesh.position.y = cy - sliceH * 0.45;
      balcMesh.scale.set(radiusX * waist, 1, radiusZ * waist);
      balcMesh.rotation.y = rotRad;
      group.add(balcMesh);
    }

    const roof = new THREE.Mesh(balconyGeo, slabMat);
    roof.position.y = totalHeight;
    roof.scale.copy(group.children.at(-1).scale);
    roof.rotation.y = THREE.MathUtils.degToRad(totalTwistDeg);
    group.add(roof);
    const highlightMats = [slabMat];
    if (addBeacon) {
      const pinMat = new THREE.MeshStandardMaterial({
        color: 0xe6b875,
        emissive: new THREE.Color(0xd99b43),
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.65,
      });
      const pin = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), pinMat);
      pin.position.set(0, totalHeight + 5.5, 0);
      pin.userData.isBeacon = true;
      group.add(pin);
      highlightMats.push(pinMat);
    }

    this.worldGroup.add(group);
    this._tagInteractiveBuilding(group, buildingId, highlightMats);
  }

  _createZigzagMCityTower({ buildingId, x, z, floors, totalHeight, width, depth, seed }) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const tex = createCurtainWallTextures({
      seed,
      cols: 14,
      rows: 48,
      glassTint: '#688a9e',
      glassDark: '#1d2d38',
      slabColor: '#eceae4',
      occupancy: 0.56,
    });
    const bodyMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: tex.map,
        roughnessMap: tex.roughnessMap,
        emissiveMap: tex.emissiveMap,
        emissive: new THREE.Color(0xffc67d),
        metalness: 0.5,
        roughness: 0.22,
      }),
      1.5
    );
    const slabMat = new THREE.MeshStandardMaterial({ color: 0xebe8e0, roughness: 0.5 });

    const core = this._buildingBox(width, totalHeight, depth, bodyMat);
    core.position.y = totalHeight / 2;
    core.castShadow = true;
    core.receiveShadow = true;
    group.add(core);

    // Signature M City alternating zigzag angular balcony plates
    const bands = 26;
    for (let i = 2; i < bands; i++) {
      const by = (i / bands) * totalHeight;
      const zigOffset = (i % 2 === 0 ? 1 : -1) * 0.85;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width + 1.6, 0.3, depth + 1.6), slabMat);
      slab.position.set(zigOffset, by, -zigOffset * 0.6);
      slab.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.045;
      group.add(slab);
    }

    const pinMat = new THREE.MeshStandardMaterial({
      color: 0xe6b875,
      emissive: new THREE.Color(0xd99b43),
      emissiveIntensity: 0.8,
      roughness: 0.25,
      metalness: 0.65,
    });
    const pin = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), pinMat);
    pin.position.set(0, totalHeight + 5.5, 0);
    pin.userData.isBeacon = true;
    group.add(pin);

    this.worldGroup.add(group);
    this._tagInteractiveBuilding(group, buildingId, [slabMat, pinMat]);
  }

  _buildCnTowerAndTorontoCluster(cx, cz) {
    const cnGroup = new THREE.Group();
    cnGroup.position.set(cx, 0, cz);

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc9c6be, roughness: 0.68 });
    const podGlowMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        color: 0xdce6f2,
        emissive: new THREE.Color(0x64b5f6),
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.5,
      }),
      1.9
    );

    // Tapered hexagonal CN Tower concrete shaft + 3 flared buttress fins
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 3.8, 122, 12), concreteMat);
    shaft.position.y = 61;
    shaft.castShadow = true;
    cnGroup.add(shaft);

    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 64, 5.2), concreteMat);
      const ang = (f / 3) * Math.PI * 2;
      fin.position.set(Math.cos(ang) * 2.2, 32, Math.sin(ang) * 2.2);
      fin.rotation.y = -ang;
      cnGroup.add(fin);
    }

    // Main Observation Pod (346 m level)
    const lowerDonut = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 4.4, 3.6, 24), podGlowMat);
    lowerDonut.position.y = 104;
    cnGroup.add(lowerDonut);

    const mainPod = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 4.2, 24), concreteMat);
    mainPod.position.y = 107.8;
    cnGroup.add(mainPod);

    // SkyPod & Steel Broadcast Antenna Spire (553 m pinnacle)
    const upperShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.25, 28, 10), concreteMat);
    upperShaft.position.y = 123;
    cnGroup.add(upperShaft);

    const skyPod = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.0, 2.4, 16), podGlowMat);
    skyPod.position.y = 131;
    cnGroup.add(skyPod);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.65, 26, 8), podGlowMat);
    antenna.position.y = 148;
    cnGroup.add(antenna);

    this.worldGroup.add(cnGroup);

    // Rogers Centre White Retractable Dome right next to CN Tower base
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.45 });
    const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(13, 13.5, 7, 28), concreteMat);
    domeBase.position.set(cx - 16, 3.5, cz + 6);
    this.worldGroup.add(domeBase);

    const domeCap = new THREE.Mesh(
      new THREE.SphereGeometry(12.8, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.42),
      domeMat
    );
    domeCap.position.set(cx - 16, 7.0, cz + 6);
    domeCap.scale.y = 0.55;
    this.worldGroup.add(domeCap);

    // Financial District & Waterfront Skyline Cluster around CN Tower & Harbour Plaza
    const finTex = createCurtainWallTextures({
      seed: 904,
      cols: 14,
      rows: 46,
      glassTint: '#5d839c',
      glassDark: '#1c2d3b',
      occupancy: 0.6,
    });
    const finMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: finTex.map,
        roughnessMap: finTex.roughnessMap,
        emissiveMap: finTex.emissiveMap,
        emissive: new THREE.Color(0xffcc84),
        metalness: 0.52,
        roughness: 0.2,
      }),
      1.45
    );

    const torontoTowers = [
      { x: cx + 18, z: cz - 6, w: 17, h: 108, d: 16 }, // First Canadian Place
      { x: cx + 34, z: cz + 4, w: 16, h: 94, d: 15 },  // Scotia Plaza
      { x: cx + 6, z: cz - 16, w: 15, h: 88, d: 15 },  // TD Tower
      { x: cx - 36, z: cz - 8, w: 15, h: 78, d: 14 },  // ICE Condos 1
      { x: cx - 22, z: cz - 14, w: 14, h: 72, d: 14 }, // ICE Condos 2
      { x: cx + 48, z: cz - 10, w: 16, h: 80, d: 15 }, // CIBC Square
    ];
    for (const tt of torontoTowers) {
      const m = this._buildingBox(tt.w, tt.h, tt.d, finMat);
      m.position.set(tt.x, tt.h / 2, tt.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.worldGroup.add(m);
    }
  }

  _buildHurontarioLrtAndHwy403() {
    // Hurontario Street 6-lane corridor + center-median Hazel McCallion LRT tracks
    const hurontarioTex = createRoadTexture({ lanes: 6, hasMedian: true });
    hurontarioTex.repeat.set(1, 22);
    const hurontario = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 340),
      new THREE.MeshStandardMaterial({ map: hurontarioTex, roughness: 0.82 })
    );
    hurontario.rotation.x = -Math.PI / 2;
    hurontario.position.set(18, 0.14, -18);
    hurontario.receiveShadow = true;
    this.worldGroup.add(hurontario);

    // Center-median LRT Concrete Guideway & Twin Steel Rails
    const guideway = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.25, 340),
      new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.85 })
    );
    guideway.position.set(18, 0.22, -18);
    this.worldGroup.add(guideway);

    // Glass-Canopy Burnhamthorpe / Square One LRT Station Platform
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x8ec5e8,
      transparent: true,
      opacity: 0.55,
      metalness: 0.6,
      roughness: 0.15,
    });
    const stationCanopy = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 22), canopyMat);
    stationCanopy.position.set(18, 3.6, 36);
    this.worldGroup.add(stationCanopy);

    // Burnhamthorpe Rd W cross-arterial & zebra crosswalks
    const burnhamthorpe = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 16),
      new THREE.MeshStandardMaterial({ color: 0x282b30, roughness: 0.84 })
    );
    burnhamthorpe.rotation.x = -Math.PI / 2;
    burnhamthorpe.position.set(0, 0.16, 18);
    this.worldGroup.add(burnhamthorpe);

    // Highway 403 / QEW East-West Elevated Corridor in mid-distance
    const hwyTex = createRoadTexture({ lanes: 6, hasMedian: true });
    hwyTex.repeat.set(1, 26);
    const hwy403 = new THREE.Mesh(
      new THREE.BoxGeometry(360, 1.2, 18),
      new THREE.MeshStandardMaterial({ map: hwyTex, roughness: 0.78 })
    );
    hwy403.position.set(20, 5.2, -52);
    hwy403.rotation.y = Math.PI / 2 + 0.06;
    // Wait: keep road texture aligned along traffic travel direction (X axis)
    const hwyDeck = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 360),
      new THREE.MeshStandardMaterial({ map: hwyTex, roughness: 0.78 })
    );
    hwyDeck.rotation.x = -Math.PI / 2;
    hwyDeck.rotation.z = Math.PI / 2;
    hwyDeck.position.set(20, 5.85, -52);
    this.worldGroup.add(hwyDeck);

    const hwyBeam = new THREE.Mesh(
      new THREE.BoxGeometry(360, 1.2, 18),
      new THREE.MeshStandardMaterial({ color: 0x9fa3a8, roughness: 0.85 })
    );
    hwyBeam.position.set(20, 5.2, -52);
    hwyBeam.castShadow = true;
    this.worldGroup.add(hwyBeam);

    // Streetlamps & Ontario Maple/Oak Deciduous Boulevard Trees
    for (let z = -95; z <= 85; z += 12) {
      this._addOntarioTree(4.5, 0, z);
      this._addOntarioTree(31.5, 0, z + 3);
      if (z % 24 === 0) this._addStreetLamp(18, 0.25, z);
    }
  }

  _addOntarioTree(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 2.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.9 })
    );
    trunk.position.y = 1.3;
    g.add(trunk);

    const canopyColor = this.season === 'winter' ? 0x6e786c : 0x3d6b3c;
    const crown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(2.05, 1),
      new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.82 })
    );
    crown.position.y = 3.6;
    crown.castShadow = true;
    g.add(crown);
    this.worldGroup.add(g);
  }

  _buildGtaUrbanContext() {
    // Mid-rise Mississauga Square One & Hurontario residential blocks
    const midTex = createCurtainWallTextures({
      seed: 774,
      cols: 12,
      rows: 22,
      glassTint: '#6c8799',
      glassDark: '#263540',
      slabColor: '#d4d0c8',
      occupancy: 0.52,
    });
    const midMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: midTex.map,
        roughnessMap: midTex.roughnessMap,
        emissiveMap: midTex.emissiveMap,
        emissive: new THREE.Color(0xffc37a),
        metalness: 0.4,
        roughness: 0.3,
      }),
      1.35
    );

    const blocks = [
      { x: 42, z: 34, w: 20, h: 34, d: 18 },
      { x: 44, z: 62, w: 22, h: 28, d: 20 },
      { x: -36, z: 42, w: 18, h: 48, d: 16 },
      { x: -64, z: 18, w: 19, h: 54, d: 17 },
      { x: -12, z: -36, w: 16, h: 46, d: 15 },
      { x: 38, z: -26, w: 18, h: 42, d: 16 },
    ];
    for (const b of blocks) {
      const mesh = this._buildingBox(b.w, b.h, b.d, midMat);
      mesh.position.set(b.x, b.h / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
    }

    // Green parkland tree clusters between Mississauga & Humber Bay
    for (let tx = -80; tx <= 110; tx += 17) {
      for (let tz = -92; tz <= -58; tz += 14) {
        if (Math.abs(tx - 18) < 15) continue;
        this._addOntarioTree(tx, 0, tz);
      }
    }
  }

  _buildGtaTrafficAndLrt() {
    // 1. Two Metrolinx Hazel McCallion Light-Rail Transit (LRT) Trains on Hurontario median
    const lrtMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        color: 0xeaf2f8,
        emissive: new THREE.Color(0x90caf9),
        emissiveIntensity: 0.5,
        metalness: 0.4,
        roughness: 0.25,
      }),
      1.1
    );
    for (let i = 0; i < 2; i++) {
      const train = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.45, 13.5), lrtMat);
      train.castShadow = true;
      this.worldGroup.add(train);
      this.lrtTrains.push({
        mesh: train,
        forward: i === 0,
        t: i * 0.45,
        laneX: i === 0 ? 16.9 : 19.1,
      });
    }

    // 2. Instanced Cars along Hurontario St (Z-axis) & Highway 403 (X-axis)
    const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xdad7cf, roughness: 0.35, metalness: 0.45 });
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff3b28 });

    const count = 84;
    const bodyGeo = new THREE.BoxGeometry(1.45, 0.65, 3.1);
    const lightGeo = new THREE.BoxGeometry(1.15, 0.24, 0.22);

    this.carBodies = new THREE.InstancedMesh(bodyGeo, carBodyMat, count);
    this.carHeadlights = new THREE.InstancedMesh(lightGeo, headLightMat, count);
    this.carTaillights = new THREE.InstancedMesh(lightGeo, tailLightMat, count);

    const palette = [0xe8e4dc, 0x28323c, 0x9aa3ad, 0x4b5d6b, 0xc9c2b4];
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      col.setHex(palette[i % palette.length]);
      this.carBodies.setColorAt(i, col);
      this.vehicles.push({
        isGtaHwy403: i < 44,
        forward: i % 2 === 0,
        laneIdx: i % 4 < 2 ? 0 : 1,
        t: (i * 0.6180339) % 1.0,
        speed: 0.042 * (0.82 + (i % 5) * 0.08),
      });
    }

    this.worldGroup.add(this.carBodies, this.carHeadlights, this.carTaillights);
  }

  /* ==========================================================================
   * REGION 2: DUBAI OPERA DISTRICT SHOWCASE
   * ========================================================================== */
  _buildDubaiOperaWorld() {
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xafa28e,
      roughness: 0.92,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    this.gulfWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2c6c86,
      roughness: 0.22,
      metalness: 0.72,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.gulfWaterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(-490, 0.25, -240);
    this.worldGroup.add(water);

    const beach = new THREE.Mesh(
      new THREE.PlaneGeometry(45, 900),
      new THREE.MeshStandardMaterial({ color: 0xd8c6a5, roughness: 0.9 })
    );
    beach.rotation.x = -Math.PI / 2;
    beach.rotation.z = 0.16;
    beach.position.set(-148, 0.28, -210);
    this.worldGroup.add(beach);

    this._buildOperaPodiumAndTwinTowers();
    this._buildElevatedViaductAndBoulevard();
    this._buildDowntownSkylineCluster();
    this._buildDubaiInstancedTraffic();
  }

  _createSteppedOperaTower({ buildingId, x, z, floors, totalHeight, width, depth, seed }) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const tex = createCurtainWallTextures({
      seed,
      cols: 14,
      rows: Math.min(floors, 52),
      glassTint: '#62879a',
      glassDark: '#213542',
      slabColor: '#d9d1c5',
      occupancy: 0.56,
    });
    const bodyMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: tex.map,
        roughnessMap: tex.roughnessMap,
        emissiveMap: tex.emissiveMap,
        emissive: new THREE.Color(0xffbe73),
        emissiveIntensity: 0.9,
        metalness: 0.42,
        roughness: 0.26,
      }),
      1.55
    );
    const balconySlabMat = new THREE.MeshStandardMaterial({
      color: 0xd8d2c7,
      roughness: 0.65,
      metalness: 0.1,
    });

    const podiumTop = 8.5;
    const shaftH = totalHeight - podiumTop;
    const tiers = [
      { hFrac: 0.64, wScale: 1.0, dScale: 1.0, offsetX: 0 },
      { hFrac: 0.22, wScale: 0.88, dScale: 0.9, offsetX: -width * 0.04 },
      { hFrac: 0.14, wScale: 0.74, dScale: 0.78, offsetX: -width * 0.08 },
    ];

    let curY = podiumTop;
    for (const tier of tiers) {
      const th = shaftH * tier.hFrac;
      const tw = width * tier.wScale;
      const td = depth * tier.dScale;

      const core = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), bodyMat);
      core.position.set(tier.offsetX, curY + th / 2, 0);
      core.castShadow = true;
      core.receiveShadow = true;
      group.add(core);

      const bandCount = Math.max(3, Math.floor((floors * tier.hFrac) / 2.5));
      const stepY = th / bandCount;
      for (let b = 0; b < bandCount; b++) {
        const by = curY + b * stepY + 0.5;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(tw + 1.35, 0.26, td + 1.35), balconySlabMat);
        slab.position.set(tier.offsetX, by, 0);
        group.add(slab);
      }
      curY += th;
    }

    const pinMat = new THREE.MeshStandardMaterial({
      color: 0xe6b875,
      emissive: new THREE.Color(0xd99b43),
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.65,
    });
    const pin = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), pinMat);
    pin.position.set(-width * 0.06, curY + 6.0, 0);
    pin.userData.isBeacon = true;
    group.add(pin);

    this.worldGroup.add(group);
    this._tagInteractiveBuilding(group, buildingId, [balconySlabMat, pinMat]);
  }

  _buildOperaPodiumAndTwinTowers() {
    const podiumGroup = new THREE.Group();
    const stoneTex = createSandstoneFacadeTextures({ seed: 412, cols: 14, rows: 4 });
    stoneTex.map.repeat.set(4, 1);
    stoneTex.emissiveMap.repeat.set(4, 1);

    const podiumMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: stoneTex.map,
        emissiveMap: stoneTex.emissiveMap,
        emissive: new THREE.Color(0xffba6b),
        roughness: 0.78,
      }),
      1.15
    );

    const baseA = new THREE.Mesh(new THREE.BoxGeometry(58, 10.5, 46), podiumMat);
    baseA.position.set(-24, 5.25, 4);
    baseA.castShadow = true;
    baseA.receiveShadow = true;
    podiumGroup.add(baseA);

    const nose = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 10.5, 28), podiumMat);
    nose.position.set(3, 5.25, -2);
    podiumGroup.add(nose);

    const poolMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        color: 0x35b5cc,
        emissive: new THREE.Color(0x24a5c2),
        emissiveIntensity: 0.4,
        roughness: 0.12,
        metalness: 0.35,
      }),
      1.15
    );
    const pool1 = new THREE.Mesh(new THREE.BoxGeometry(11, 0.35, 6.5), poolMat);
    pool1.position.set(3, 10.82, -1);
    podiumGroup.add(pool1);

    this.worldGroup.add(podiumGroup);

    this._createSteppedOperaTower({
      buildingId: 'opera-tower-1',
      x: -35,
      z: 2,
      floors: 64,
      totalHeight: 96,
      width: 17.5,
      depth: 16.5,
      seed: 109,
    });
    this._createSteppedOperaTower({
      buildingId: 'opera-tower-2',
      x: -10,
      z: -10,
      floors: 56,
      totalHeight: 84,
      width: 16.5,
      depth: 15.8,
      seed: 214,
    });
  }

  _buildElevatedViaductAndBoulevard() {
    this.viaductCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-28, 7.2, 92),
      new THREE.Vector3(-4, 7.8, 62),
      new THREE.Vector3(21, 8.6, 30),
      new THREE.Vector3(24, 9.2, 0),
      new THREE.Vector3(14, 9.5, -24),
      new THREE.Vector3(-6, 9.6, -46),
      new THREE.Vector3(-34, 9.6, -78),
    ]);

    const roadTex = createRoadTexture({ lanes: 4, hasMedian: true });
    roadTex.repeat.set(1, 26);

    const segments = 100;
    const roadWidth = 13.5;
    const deckThick = 1.35;
    const pts = this.viaductCurve.getPoints(segments);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const p = pts[i];
      const tangent = this.viaductCurve.getTangent(i / segments);
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

      const leftTop = p.clone().addScaledVector(side, -roadWidth / 2);
      const rightTop = p.clone().addScaledVector(side, roadWidth / 2);
      const leftBot = leftTop.clone().setY(p.y - deckThick);
      const rightBot = rightTop.clone().setY(p.y - deckThick);

      positions.push(
        leftTop.x, leftTop.y, leftTop.z,
        rightTop.x, rightTop.y, rightTop.z,
        leftBot.x, leftBot.y, leftBot.z,
        rightBot.x, rightBot.y, rightBot.z
      );
      normals.push(0, 1, 0, 0, 1, 0, -side.x, -0.3, -side.z, side.x, -0.3, side.z);
      const v = i / segments;
      uvs.push(0, v, 1, v, 0, v, 1, v);

      if (i < segments) {
        const base = i * 4;
        const next = (i + 1) * 4;
        indices.push(base, base + 1, next, base + 1, next + 1, next);
        indices.push(base + 2, base, next + 2, base, next, next + 2);
        indices.push(base + 1, base + 3, next + 1, base + 3, next + 3, next + 1);
      }

      if (i > 4 && i < segments - 4 && i % 10 === 0) {
        const pierH = p.y - deckThick;
        const pier = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 1.35, pierH, 10),
          new THREE.MeshStandardMaterial({ color: 0xbdb5a8, roughness: 0.82 })
        );
        pier.position.set(p.x, pierH / 2, p.z);
        this.worldGroup.add(pier);
      }
      if (i % 8 === 0) this._addStreetLamp(rightTop.x, rightTop.y, rightTop.z);
    }

    const viaductGeo = new THREE.BufferGeometry();
    viaductGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    viaductGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    viaductGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    viaductGeo.setIndex(indices);
    viaductGeo.computeVertexNormals();

    const viaductMesh = new THREE.Mesh(
      viaductGeo,
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.78 })
    );
    viaductMesh.castShadow = true;
    viaductMesh.receiveShadow = true;
    this.worldGroup.add(viaductMesh);

    const blvdTex = createRoadTexture({ lanes: 6, hasMedian: true });
    blvdTex.repeat.set(1, 22);
    const blvd = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 340),
      new THREE.MeshStandardMaterial({ map: blvdTex, roughness: 0.82 })
    );
    blvd.rotation.x = -Math.PI / 2;
    blvd.position.set(44, 0.14, -20);
    blvd.receiveShadow = true;
    this.worldGroup.add(blvd);
  }

  _addStreetLamp(x, y, z) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 4.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x555b62, metalness: 0.6, roughness: 0.4 })
    );
    pole.position.set(x, y + 2.3, z);
    this.worldGroup.add(pole);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffcf87 })
    );
    bulb.position.set(x, y + 4.65, z);
    this.worldGroup.add(bulb);
    this.streetLightBulbs.push(bulb);
  }

  _buildDowntownSkylineCluster() {
    this._createSteppedOperaTower({
      buildingId: 'boulevard-point',
      x: 24,
      z: -52,
      floors: 63,
      totalHeight: 92,
      width: 16,
      depth: 15,
      seed: 518,
    });
    this._createSteppedOperaTower({
      buildingId: 'financial-prism',
      x: 66,
      z: -40,
      floors: 48,
      totalHeight: 78,
      width: 18,
      depth: 16,
      seed: 622,
    });

    const bgTex = createCurtainWallTextures({
      seed: 888,
      cols: 12,
      rows: 44,
      glassTint: '#658094',
      glassDark: '#23323d',
      occupancy: 0.5,
    });
    const bgMat = this._registerEmissive(
      new THREE.MeshStandardMaterial({
        map: bgTex.map,
        roughnessMap: bgTex.roughnessMap,
        emissiveMap: bgTex.emissiveMap,
        emissive: new THREE.Color(0xffc278),
        metalness: 0.48,
        roughness: 0.24,
      }),
      1.35
    );

    const contextTowers = [
      { x: 6, z: -48, w: 13, h: 58, d: 13 },
      { x: 38, z: -64, w: 15, h: 78, d: 14 },
      { x: 18, z: -82, w: 16, h: 98, d: 15 },
      { x: 54, z: -86, w: 18, h: 72, d: 16 },
      { x: 88, z: -56, w: 17, h: 66, d: 16 },
    ];
    for (const ct of contextTowers) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(ct.w, ct.h, ct.d), bgMat);
      mesh.position.set(ct.x, ct.h / 2, ct.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
    }
  }

  _buildDubaiInstancedTraffic() {
    const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xdad7cf, roughness: 0.35, metalness: 0.45 });
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff3b28 });

    const count = 84;
    const bodyGeo = new THREE.BoxGeometry(1.45, 0.65, 3.1);
    const lightGeo = new THREE.BoxGeometry(1.15, 0.24, 0.22);

    this.carBodies = new THREE.InstancedMesh(bodyGeo, carBodyMat, count);
    this.carHeadlights = new THREE.InstancedMesh(lightGeo, headLightMat, count);
    this.carTaillights = new THREE.InstancedMesh(lightGeo, tailLightMat, count);

    const palette = [0xe8e4dc, 0x2a2f36, 0xc7a358, 0x9aa3ad, 0xd8cdb8];
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      col.setHex(palette[i % palette.length]);
      this.carBodies.setColorAt(i, col);
      this.vehicles.push({
        onViaduct: i < 42,
        forward: i % 2 === 0,
        laneIdx: i % 4 < 2 ? 0 : 1,
        t: (i * 0.6180339) % 1.0,
        speed: (i < 42 ? 0.036 : 0.045) * (0.82 + (i % 5) * 0.08),
      });
    }
    this.worldGroup.add(this.carBodies, this.carHeadlights, this.carTaillights);
  }

  setTimeOfDay(value) {
    this.timeOfDay = THREE.MathUtils.clamp(value, 0, 1);
    const t = this.timeOfDay;
    this.invalidate();

    let sunDir;
    if (this.isLiveTilesActive && this.regionId === 'gta') {
      const enuSun = computeGtaSunVectorEnu(t, this.season);
      sunDir = new THREE.Vector3(enuSun.x, enuSun.y, enuSun.z).normalize();
    } else {
      const mod =
        this.regionId === 'gta'
          ? computeGtaSeasonalSunModifiers(this.season)
          : { maxElevationScale: 1.0, azimuthSouthBias: 0.0 };

      const sunElev = THREE.MathUtils.lerp(-0.18, 1.08 * mod.maxElevationScale, t);
      const sunAzim = THREE.MathUtils.lerp(-2.55 + mod.azimuthSouthBias, -0.85 + mod.azimuthSouthBias, t);
      sunDir = new THREE.Vector3(
        Math.cos(sunElev) * Math.cos(sunAzim),
        Math.sin(sunElev),
        Math.cos(sunElev) * Math.sin(sunAzim)
      ).normalize();
    }

    this.skyMat.uniforms.uTimeOfDay.value = t;
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);
    this.sunLight.position.copy(sunDir).multiplyScalar(230);

    if (this.gtaGroundMat) {
      this.gtaGroundMat.color.setHex(this.season === 'winter' ? 0x959ca2 : 0x5c7154);
    }

    const nightFactor = 1.0 - THREE.MathUtils.smoothstep(t, 0.06, 0.56);
    const duskFactor =
      THREE.MathUtils.smoothstep(t, 0.12, 0.44) * (1.0 - THREE.MathUtils.smoothstep(t, 0.44, 0.88));
    const dayFactor = THREE.MathUtils.smoothstep(t, 0.42, 1.0);

    const sunColor = new THREE.Color(0x283c66)
      .multiplyScalar(nightFactor)
      .add(new THREE.Color(0xff9b52).multiplyScalar(duskFactor))
      .add(new THREE.Color(0xfff5e4).multiplyScalar(dayFactor));
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = THREE.MathUtils.lerp(0.28, 3.15, THREE.MathUtils.smoothstep(t, 0.14, 0.85));

    this.hemiLight.color.setHex(0x8bb8e8).lerp(new THREE.Color(0x223254), nightFactor);
    this.hemiLight.groundColor.setHex(0x7a6852).lerp(new THREE.Color(0x1b1714), nightFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.42, 1.15, t);

    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.12, 1.1, t);
    const horizon = this.scene.fog.color.setHex(0x1e2b46)
      .lerp(new THREE.Color(0xffc599), THREE.MathUtils.smoothstep(t, 0.06, 0.44))
      .lerp(new THREE.Color(0xc5ddee), THREE.MathUtils.smoothstep(t, 0.44, 0.92));
    this.skyMat.uniforms.uHorizon.value.copy(horizon);

    if (this.gulfWaterMat) {
      this.gulfWaterMat.color
        .setHex(0x102238)
        .multiplyScalar(nightFactor)
        .add(new THREE.Color(0x9c6750).multiplyScalar(duskFactor))
        .add(new THREE.Color(0x286a88).multiplyScalar(dayFactor));
    }

    const windowGlow = 0.006 + nightFactor * 0.52 + duskFactor * 0.095;
    for (const mat of this.emissiveMaterials) {
      mat.emissiveIntensity = (mat.userData.baseEmissiveIntensity || 1.0) * windowGlow;
    }

    this.cityGlowLight.intensity = nightFactor * 2.4 + duskFactor * 0.9;
    for (const bulb of this.streetLightBulbs) {
      bulb.visible = t < 0.62;
    }

    if (this.isLiveTilesActive && this.googleTilesLayer) {
      this.googleTilesLayer.setSolarGrading(t, this.season);
    }
  }

  flyToCameraPreset(presetName) {
    this.activeCameraPreset = presetName || 'window';
    if (this.isLiveTilesActive && this.googleTilesLayer) {
      this.googleTilesLayer.setVantageMode(this.activeCameraPreset);
      const presets = this.googleTilesLayer.getCameraPresetsForPose(this.activeGeoPose);
      const preset = presets[presetName] || presets.window;
      this._configureView(preset);
      this._startCameraTween(preset.position, preset.target);
      return;
    }
    const regionPresets = REGION_CAMERA_PRESETS[this.regionId] || REGION_CAMERA_PRESETS.gta;
    const preset = regionPresets[presetName] || regionPresets.window;
    this._startCameraTween(preset.position, preset.target);
  }

  focusBuilding(buildingId, unitOverride = null) {
    this.selectedId = buildingId;
    this._updateHighlightStates();
    const b = this.manifest.buildings.find((item) => item.id === buildingId);
    if (!b) return;

    if (this.isLiveTilesActive && this.googleTilesLayer) {
      const pose = computeSuiteViewPose({
        neighbourhoodKey: b.neighbourhoodKey || 'square-one',
        lat: unitOverride?.lat ?? b.lat,
        lng: unitOverride?.lng ?? b.lng,
        groundElevationM: unitOverride?.groundElevationM ?? b.groundElevationM,
        geoidOffsetM: b.geoidOffsetM,
        label: b.shortName || b.name,
        floor: unitOverride?.floor ?? b.defaultFloor ?? b.units?.[0]?.floor ?? 38,
        balcony: unitOverride?.balcony,
        exposure: unitOverride?.exposureCode ?? b.defaultExposure ?? 'SE',
      });
      this.focusSuitePose(pose);
      return;
    }

    if (!b.cameraFocus) return;
    this._startCameraTween(
      new THREE.Vector3(...b.cameraFocus.position),
      new THREE.Vector3(...b.cameraFocus.target)
    );
  }

  clearSelection({ resetCamera = false } = {}) {
    this.selectedId = null;
    this._updateHighlightStates();
    if (resetCamera) this.flyToCameraPreset('window');
  }

  _startCameraTween(targetPos, targetLookAt) {
    this.invalidate();
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: targetPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: targetLookAt.clone(),
      elapsed: 0,
      duration: this.motion.matches ? 0.001 : 0.92,
    };
  }

  _updateHighlightStates() {
    this.invalidate();
    for (const [id, group] of this.buildingGroups.entries()) {
      const isActive = id === this.hoveredId || id === this.selectedId;
      const mats = group.userData.highlightMaterials || [];
      for (const mat of mats) {
        if (mat.emissiveMap) continue;
        if (isActive) {
          mat.emissive = new THREE.Color(0xd99b43);
          mat.emissiveIntensity = id === this.selectedId ? 0.55 : 0.35;
        } else {
          mat.emissive = new THREE.Color(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    }
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this.motion.addEventListener('change', this.invalidate);
    document.addEventListener('visibilitychange', this.invalidate);
    dom.addEventListener('webglcontextrestored', this.invalidate);
    this.controls.addEventListener('change', () => {
      if (this.eye && !this.cameraTween) {
        // Convert orbit motion into a look-around at a fixed eye position.
        this.controls.target.sub(this.camera.position).add(this.eye);
        this.camera.position.copy(this.eye);
      }
      if (this.googleTilesLayer) {
        this.googleTilesLayer.setMoving(true);
        clearTimeout(this.refineTimer);
        this.refineTimer = setTimeout(() => {
          this.googleTilesLayer?.setMoving(false);
          this.invalidate();
        }, 250);
      }
      this.invalidate();
    });
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, w < 768 ? 1.5 : 2));
      this.renderer.setSize(w, h);
      this.invalidate();
      this.googleTilesLayer?.onResize();
    };
    window.addEventListener('resize', this._onResize);
    this._onResize();

    dom.addEventListener('pointermove', (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._pickBuilding(e.clientX, e.clientY, false);
    });

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 7) return;
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._pickBuilding(e.clientX, e.clientY, true);
    });
  }

  _pickBuilding(clientX, clientY, isClick) {
    if (this.isLiveTilesActive || this.balconyOpen) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
    const hitId = hits.length > 0 ? hits[0].object.userData.buildingId : null;

    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this._updateHighlightStates();
    }

    if (this.onHoverBuilding) {
      const bData = hitId ? this.manifest.buildings.find((b) => b.id === hitId) : null;
      this.onHoverBuilding(bData, clientX, clientY);
    }

    if (isClick && hitId) {
      this.focusBuilding(hitId);
      const bData = this.manifest.buildings.find((b) => b.id === hitId);
      if (bData && this.onSelectBuilding) {
        this.onSelectBuilding(bData);
      }
    }
  }

  _updateTraffic(dt) {
    if (!this.carBodies) return;
    const dummy = new THREE.Object3D();
    const headDummy = new THREE.Object3D();
    const tailDummy = new THREE.Object3D();

    // Update Hurontario Hazel McCallion LRT trains if present
    for (const tr of this.lrtTrains) {
      tr.t = (tr.t + dt * 0.032) % 1.0;
      const u = tr.forward ? tr.t : 1.0 - tr.t;
      const z = THREE.MathUtils.lerp(115, -145, u);
      tr.mesh.position.set(tr.laneX, 1.08, z);
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      v.t = (v.t + dt * v.speed) % 1.0;
      const u = v.forward ? v.t : 1.0 - v.t;

      let pos;
      let dir;
      if (this.regionId === 'gta') {
        if (v.isGtaHwy403) {
          const x = THREE.MathUtils.lerp(-140, 175, u);
          const laneZ = -52 + (v.forward ? 1 : -1) * (2.6 + v.laneIdx * 3.1);
          pos = new THREE.Vector3(x, 6.22, laneZ);
          dir = new THREE.Vector3(v.forward ? 1 : -1, 0, 0);
        } else {
          const z = THREE.MathUtils.lerp(120, -155, u);
          const laneX = 18 + (v.forward ? 1 : -1) * (4.8 + v.laneIdx * 3.2);
          pos = new THREE.Vector3(laneX, 0.48, z);
          dir = new THREE.Vector3(0, 0, v.forward ? -1 : 1);
        }
      } else if (v.onViaduct && this.viaductCurve) {
        pos = this.viaductCurve.getPointAt(u);
        const tan = this.viaductCurve.getTangentAt(u);
        const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
        const laneOffset = (v.forward ? 1 : -1) * (2.1 + v.laneIdx * 2.5);
        pos.addScaledVector(side, laneOffset);
        pos.y += 0.36;
        dir = v.forward ? tan : tan.clone().negate();
      } else {
        const z = THREE.MathUtils.lerp(115, -165, u);
        const laneOffset = (v.forward ? 1 : -1) * (3.4 + v.laneIdx * 3.4);
        pos = new THREE.Vector3(44 + laneOffset, 0.48, z);
        dir = new THREE.Vector3(0, 0, v.forward ? -1 : 1);
      }

      const yaw = Math.atan2(dir.x, dir.z);
      dummy.position.copy(pos);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      this.carBodies.setMatrixAt(i, dummy.matrix);

      headDummy.position.copy(pos).addScaledVector(dir, 1.56);
      headDummy.rotation.set(0, yaw, 0);
      headDummy.updateMatrix();
      this.carHeadlights.setMatrixAt(i, headDummy.matrix);

      tailDummy.position.copy(pos).addScaledVector(dir, -1.56);
      tailDummy.rotation.set(0, yaw, 0);
      tailDummy.updateMatrix();
      this.carTaillights.setMatrixAt(i, tailDummy.matrix);
    }

    this.carBodies.instanceMatrix.needsUpdate = true;
    this.carHeadlights.instanceMatrix.needsUpdate = true;
    this.carTaillights.instanceMatrix.needsUpdate = true;
  }

  _animate(now) {
    this._raf = null;
    if (document.hidden || this.photoActive) return;
    // Tower and photo deep links can skip the entire generated city until Explore opens.
    if (!this.isLiveTilesActive && !this.worldGroup) {
      this._rebuildWorldForManifest(this.manifest);
      this._updateTraffic(0);
      this.scene.environment = createSkyProbe();
      this.setTimeOfDay(this.timeOfDay);
      this._updateHighlightStates();
    }
    const dt = Math.min((now - (this.lastFrame ?? now - 16)) / 1000, 0.05);
    this.lastFrame = now;
    const animatePreview = !this.isLiveTilesActive && !this.motion.matches;
    if (animatePreview) {
      for (const group of this.buildingGroups.values()) {
        for (const child of group.children) {
          if (child.userData.isBeacon) child.rotation.y = now * 0.0009;
        }
      }
      this._updateTraffic(dt);
    }

    if (this.cameraTween) {
      this.cameraTween.elapsed += dt;
      const u = Math.min(1, this.cameraTween.elapsed / this.cameraTween.duration);
      const ease = 1 - Math.pow(1 - u, 3);
      this.camera.position.lerpVectors(this.cameraTween.startPos, this.cameraTween.endPos, ease);
      this.controls.target.lerpVectors(this.cameraTween.startTarget, this.cameraTween.endTarget, ease);
      if (u >= 1) this.cameraTween = null;
    }

    this.controls.update();
    this.googleTilesLayer?.update();
    this.skyDome.position.copy(this.camera.position);
    if (animatePreview || this.cameraTween || this.googleTilesLayer?.fading) this.invalidate();
    this.renderer.render(this.scene, this.camera);
  }
}
