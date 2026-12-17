import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/core/plugins';
import {
  GLTFExtensionsPlugin,
  ReorientationPlugin,
  TilesFadePlugin,
} from '3d-tiles-renderer/three/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { compassHeadingToEnuVector, computeGtaSunVectorEnu } from './google3dTilesAdapter.js';

const DEG2RAD = Math.PI / 180;
// Approximate WGS84 geoid offset around Toronto / Mississauga (-32m) so ground sits cleanly near y = 0
const GTA_GEOID_OFFSET_M = -32;

const RELIGHT_GLSL_CHUNK = /* glsl */ `
  vec3 pvDx = dFdx(vPropViewWorldPos);
  vec3 pvDy = dFdy(vPropViewWorldPos);
  vec3 pvCross = cross(pvDx, pvDy);
  float pvCrossLen = length(pvCross);
  vec3 pvN = pvCrossLen > 1e-6 ? (pvCross / pvCrossLen) : vec3(0.0, 1.0, 0.0);
  vec3 pvToCam = cameraPosition - vPropViewWorldPos;
  float pvDist = length(pvToCam);
  vec3 pvV = pvDist > 1e-4 ? (pvToCam / pvDist) : vec3(0.0, 1.0, 0.0);
  if (dot(pvN, pvV) < 0.0) pvN = -pvN;

  // 1. Subtle filmic micro-contrast & +16% vibrance to cut flat aerial haze
  float pvLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  vec3 pvSat = mix(vec3(pvLum), outgoingLight, 1.16);
  outgoingLight = clamp((pvSat - 0.012) * 1.08 + 0.012, vec3(0.0), vec3(1.5));

  // 2. Normalized 43.6 N phase weights
  float pvNight = 1.0 - smoothstep(0.06, 0.56, uPvTimeOfDay);
  float pvDusk = smoothstep(0.12, 0.44, uPvTimeOfDay) * (1.0 - smoothstep(0.44, 0.88, uPvTimeOfDay));
  float pvDay = smoothstep(0.42, 1.0, uPvTimeOfDay);
  float pvTotal = max(0.001, pvNight + pvDusk + pvDay);
  pvNight /= pvTotal;
  pvDusk /= pvTotal;
  pvDay /= pvTotal;

  // 3. Directional solar relief (stronger on vertical walls, gentler on flat rooftops/ground)
  vec3 pvSunDir = normalize(uPvSunDir);
  float pvIsWall = 1.0 - smoothstep(0.38, 0.78, abs(pvN.y));
  float pvNdotL = clamp(dot(pvN, pvSunDir), 0.0, 1.0);
  float pvSunDiff = smoothstep(0.0, 0.85, pvNdotL);

  vec3 pvShadowTint = mix(vec3(0.56, 0.64, 0.78), vec3(0.20, 0.27, 0.44), pvNight);
  vec3 pvSunTint = mix(
    vec3(1.06, 1.02, 0.96),
    mix(vec3(1.32, 0.84, 0.52), vec3(1.24, 0.78, 0.48), uPvWinter),
    pvDusk
  );
  pvSunTint = mix(pvSunTint, vec3(0.32, 0.40, 0.60), pvNight);

  float pvReliefStrength = mix(0.24, 0.74, pvIsWall);
  vec3 pvLightMul = mix(vec3(1.0), mix(pvShadowTint, pvSunTint, pvSunDiff), pvReliefStrength);
  outgoingLight *= pvLightMul;

  // 4. Vertical facade specular glint & Fresnel sky rim
  vec3 pvH = normalize(pvSunDir + pvV);
  float pvSpec = pow(max(dot(pvN, pvH), 0.0), 28.0) * pvIsWall * (0.20 * pvDay + 0.36 * pvDusk);
  float pvFresnel = pow(1.0 - max(dot(pvN, pvV), 0.0), 3.2) * pvIsWall;
  vec3 pvSkyRimCol =
    mix(vec3(0.55, 0.75, 0.98), vec3(0.95, 0.64, 0.42), pvDusk) * (0.10 * pvDay + 0.14 * pvDusk);
  outgoingLight += pvSunTint * pvSpec + pvSkyRimCol * pvFresnel;

  // 5. Night cobalt transformation + subtle warm vertical window sheen
  float pvWindowBands = smoothstep(0.22, 0.68, fract(vPropViewWorldPos.y * 0.32));
  float pvFacadeWarm =
    pvIsWall * pvWindowBands * smoothstep(0.18, 0.62, pvLum) * (1.0 - smoothstep(0.85, 1.35, pvLum));
  outgoingLight = mix(
    outgoingLight,
    outgoingLight * vec3(0.22, 0.29, 0.46) + vec3(1.05, 0.68, 0.32) * (0.24 * pvFacadeWarm),
    pvNight
  );

  // 6. Height-aware distant aerial perspective toward the horizon
  float pvHeightFade = 1.0 - smoothstep(40.0, 260.0, max(0.0, vPropViewWorldPos.y));
  float pvHazeFactor = (1.0 - exp(-pvDist * 0.00018 * mix(0.55, 1.0, pvHeightFade))) * 0.62;
  vec3 pvHazeColor = mix(vec3(0.68, 0.78, 0.88), vec3(0.84, 0.56, 0.38), pvDusk);
  pvHazeColor = mix(pvHazeColor, vec3(0.07, 0.10, 0.18), pvNight);
  outgoingLight = mix(outgoingLight, pvHazeColor, clamp(pvHazeFactor, 0.0, 0.55));
`;

export class Google3DTilesLayer {
  constructor({
    apiKey,
    scene,
    camera,
    renderer,
    initialPose,
    onAttributionChange,
    onFallback,
  }) {
    this.apiKey = apiKey;
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.pose = initialPose;
    this.onAttributionChange = onAttributionChange;
    this.onFallback = onFallback;

    this.disposed = false;
    this.hasLoadedAnyTile = false;
    this.tileFailureCount = 0;
    this.lastAttributionText = '';
    this.attributionsBuffer = [];
    this._resVec = new THREE.Vector2();
    this.maxAnisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy?.() || 8);

    // Shared real-time shader uniforms controlling every streamed tile material simultaneously
    this.relightUniforms = {
      uPvSunDir: { value: new THREE.Vector3(-0.7, 0.35, -0.6).normalize() },
      uPvTimeOfDay: { value: 0.44 },
      uPvWinter: { value: 0.0 },
    };

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');

    const latRad = (initialPose.lat ?? 43.5939) * DEG2RAD;
    const lonRad = (initialPose.lng ?? -79.6352) * DEG2RAD;
    const baseHeight = Math.max(0, (initialPose.groundElevationM ?? 158) + GTA_GEOID_OFFSET_M);

    this.tiles = new TilesRenderer();
    this.tiles.setCamera(this.camera);
    this._syncTileResolution();

    this.reorientationPlugin = new ReorientationPlugin({
      lat: latRad,
      lon: lonRad,
      height: baseHeight,
      recenter: true,
    });

    this.tiles.registerPlugin(
      new GoogleCloudAuthPlugin({
        apiToken: this.apiKey,
        autoRefreshToken: true,
        // Keep manual high-detail errorTarget rather than Google's conservative default (20)
        useRecommendedSettings: false,
      })
    );
    this.tiles.registerPlugin(new TilesFadePlugin());
    this.tiles.registerPlugin(
      new GLTFExtensionsPlugin({
        dracoLoader: this.dracoLoader,
        // Disable autoDispose because upstream GLTFExtensionsPlugin calls ktxLoader.dispose() unconditionally
        autoDispose: false,
      })
    );
    this.tiles.registerPlugin(this.reorientationPlugin);

    // Maximum crispness HiDPI LOD + deep LRU cache and parallel queues
    const isCompact = (typeof window !== 'undefined' ? window.innerWidth : 1280) < 768;
    this.tiles.errorTarget = isCompact ? 6 : 2.5;
    this.tiles.lruCache.minSize = 1200;
    this.tiles.lruCache.maxSize = 2000;
    this.tiles.downloadQueue.maxJobs = 16;
    this.tiles.parseQueue.maxJobs = 8;

    // Refined suite marker (shown in Street/LRT and Aerial vantages; hidden during Suite View)
    this.markerGroup = this._buildSuiteMarkerGroup();
    this.markerGroup.visible = false;
    this.scene.add(this.markerGroup);
    this.scene.add(this.tiles.group);

    this._bindTileEvents();
    this.setLocationPose(initialPose);
  }

  _syncTileResolution() {
    this.renderer.getDrawingBufferSize(this._resVec);
    this.tiles.setResolution(this.camera, this._resVec.x, this._resVec.y);
  }

  _buildSuiteMarkerGroup() {
    const group = new THREE.Group();

    const pinGeo = new THREE.OctahedronGeometry(2.1, 0);
    const pinMat = new THREE.MeshBasicMaterial({
      color: 0xe3ad57,
      transparent: true,
      opacity: 0.9,
    });
    this.suiteBeacon = new THREE.Mesh(pinGeo, pinMat);
    group.add(this.suiteBeacon);

    const ringGeo = new THREE.RingGeometry(15, 16.4, 56);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe3ad57,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    this.compassRing = new THREE.Mesh(ringGeo, ringMat);
    group.add(this.compassRing);

    const rayGeo = new THREE.CylinderGeometry(0.28, 0.28, 30, 8);
    rayGeo.rotateX(Math.PI / 2);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
      transparent: true,
      opacity: 0.65,
    });
    this.sunRayBeam = new THREE.Mesh(rayGeo, rayMat);
    group.add(this.sunRayBeam);

    return group;
  }

  _patchTileMaterial(mat) {
    if (!mat || mat.userData.pvRelitPatched) return;
    mat.userData.pvRelitPatched = true;

    const prevCompile = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => `${prevKey ? prevKey.call(mat) : ''}-pv-relight-v1`;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(mat, shader, renderer);
      shader.uniforms.uPvSunDir = this.relightUniforms.uPvSunDir;
      shader.uniforms.uPvTimeOfDay = this.relightUniforms.uPvTimeOfDay;
      shader.uniforms.uPvWinter = this.relightUniforms.uPvWinter;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPropViewWorldPos;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvec4 pvWorldPos = modelMatrix * vec4( transformed, 1.0 );\nvPropViewWorldPos = pvWorldPos.xyz;'
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vPropViewWorldPos;\nuniform vec3 uPvSunDir;\nuniform float uPvTimeOfDay;\nuniform float uPvWinter;'
        )
        .replace('#include <opaque_fragment>', `${RELIGHT_GLSL_CHUNK}\n#include <opaque_fragment>`);
    };
    mat.needsUpdate = true;
  }

  _bindTileEvents() {
    this._onLoadModel = ({ scene: tileScene }) => {
      if (this.disposed || !tileScene) return;
      this.hasLoadedAnyTile = true;
      tileScene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          if (mat.map) {
            mat.map.generateMipmaps = true;
            mat.map.minFilter = THREE.LinearMipmapLinearFilter;
            mat.map.magFilter = THREE.LinearFilter;
            mat.map.anisotropy = this.maxAnisotropy;
            mat.map.needsUpdate = true;
          }
          this._patchTileMaterial(mat);
        }
      });
    };

    this._onUpdateAfter = () => {
      if (this.disposed || !this.onAttributionChange) return;
      this.attributionsBuffer.length = 0;
      this.tiles.getAttributions(this.attributionsBuffer);
      const textParts = this.attributionsBuffer
        .filter((a) => a && a.type === 'string' && a.value)
        .map((a) => a.value);
      const joined = textParts.join(' · ') || 'Google Photorealistic 3D Tiles';
      if (joined !== this.lastAttributionText) {
        this.lastAttributionText = joined;
        this.onAttributionChange(joined);
      }
    };

    this._onLoadError = (event) => {
      if (this.disposed) return;
      const isRootError = event?.tile === null;
      this.tileFailureCount += 1;
      if (isRootError || (!this.hasLoadedAnyTile && this.tileFailureCount >= 4)) {
        const msg = event?.error?.message || 'Google 3D Tiles root fetch failed';
        this.onFallback?.(msg);
      }
    };

    this.tiles.addEventListener('load-model', this._onLoadModel);
    this.tiles.addEventListener('update-after', this._onUpdateAfter);
    this.tiles.addEventListener('load-error', this._onLoadError);
  }

  setLocationPose(pose) {
    if (!pose || this.disposed) return;
    this.pose = pose;

    const latRad = (pose.lat ?? 43.5939) * DEG2RAD;
    const lonRad = (pose.lng ?? -79.6352) * DEG2RAD;
    const baseHeight = Math.max(0, (pose.groundElevationM ?? 158) + GTA_GEOID_OFFSET_M);

    this.reorientationPlugin.lat = latRad;
    this.reorientationPlugin.lon = lonRad;
    this.reorientationPlugin.height = baseHeight;

    if (this.tiles.root) {
      this.reorientationPlugin.transformLatLonHeightToOrigin(latRad, lonRad, baseHeight);
    }

    const suiteY = Math.max(8, pose.aboveGroundMeters ?? 116);
    if (this.markerGroup) {
      this.markerGroup.position.set(0, suiteY, 0);
    }
  }

  setVantageMode(presetName = 'window') {
    if (this.markerGroup) {
      this.markerGroup.visible = presetName !== 'window';
    }
  }

  /**
   * Computes non-clipping balcony, street, and aerial cameras in ReorientationPlugin's local ENU frame.
   * Frames the architectural horizon cleanly to highlight surrounding condo towers & skyline.
   */
  getCameraPresetsForPose(pose = this.pose) {
    const suiteY = Math.max(12, pose?.aboveGroundMeters ?? 116);
    const { dx, dz } = compassHeadingToEnuVector(pose?.headingDeg ?? 90);
    const sideX = -dz;
    const sideZ = dx;

    return {
      window: {
        position: new THREE.Vector3(dx * 42, suiteY + 18, dz * 42),
        target: new THREE.Vector3(dx * 420, suiteY + 4, dz * 420),
      },
      boulevard: {
        position: new THREE.Vector3(
          dx * 150 + sideX * 55,
          Math.max(38, suiteY * 0.42),
          dz * 150 + sideZ * 55
        ),
        target: new THREE.Vector3(0, Math.max(34, suiteY * 0.75), 0),
      },
      aerial: {
        position: new THREE.Vector3(
          -dx * 260 + sideX * 190,
          suiteY + 210,
          -dz * 260 + sideZ * 190
        ),
        target: new THREE.Vector3(0, Math.max(30, suiteY * 0.55), 0),
      },
    };
  }

  /**
   * Updates real-time architectural relighting shader uniforms and 3D sun-azimuth indicator
   * for true 43.6° N time-of-day & seasonal sunlight.
   */
  setSolarGrading(timeOfDay = 0.44, season = 'summer') {
    const t = THREE.MathUtils.clamp(timeOfDay, 0, 1);
    const sunVec = computeGtaSunVectorEnu(t, season);

    this.relightUniforms.uPvSunDir.value.set(sunVec.x, sunVec.y, sunVec.z).normalize();
    this.relightUniforms.uPvTimeOfDay.value = t;
    this.relightUniforms.uPvWinter.value = season === 'winter' ? 1.0 : 0.0;

    if (this.sunRayBeam) {
      const dir = new THREE.Vector3(sunVec.x, Math.max(0.05, sunVec.y), sunVec.z).normalize();
      this.sunRayBeam.position.copy(dir).multiplyScalar(22);
      this.sunRayBeam.lookAt(
        this.markerGroup.position.x + dir.x * 80,
        this.markerGroup.position.y + dir.y * 80,
        this.markerGroup.position.z + dir.z * 80
      );
      this.sunRayBeam.visible = t > 0.14;
    }
  }

  onResize() {
    if (this.disposed) return;
    if (typeof window !== 'undefined') {
      this.tiles.errorTarget = window.innerWidth < 768 ? 6 : 2.5;
    }
    this._syncTileResolution();
  }

  update() {
    if (this.disposed) return;
    this.camera.updateMatrixWorld();
    this.tiles.update();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.tiles.removeEventListener('load-model', this._onLoadModel);
    this.tiles.removeEventListener('update-after', this._onUpdateAfter);
    this.tiles.removeEventListener('load-error', this._onLoadError);

    this.scene.remove(this.tiles.group);
    if (this.markerGroup) {
      this.scene.remove(this.markerGroup);
      this.markerGroup.traverse((child) => {
        if (child.isMesh) {
          child.geometry?.dispose();
          child.material?.dispose();
        }
      });
    }

    try {
      this.tiles.dispose();
    } catch {
      // Ignore secondary cleanup errors
    }
    try {
      this.dracoLoader.dispose();
    } catch {
      // Ignore draco cleanup errors
    }
    this.onAttributionChange?.('');
  }
}
