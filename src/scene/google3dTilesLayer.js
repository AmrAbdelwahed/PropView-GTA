import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/core/plugins';
import {
  GLTFExtensionsPlugin,
  ReorientationPlugin,
  TileCompressionPlugin,
  TilesFadePlugin,
} from '3d-tiles-renderer/three/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { compassHeadingToEnuVector, computeGtaSunVectorEnu } from './google3dTilesAdapter.js';

const DEG2RAD = Math.PI / 180;
// Approximate WGS84 geoid offset around Toronto / Mississauga (-32m) so ground sits cleanly near y = 0
const GTA_GEOID_OFFSET_M = -32;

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
    this.tileMaterials = new Set();
    this.currentGradingColor = new THREE.Color(0xffffff);
    this.attributionsBuffer = [];
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy?.() || 4);

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');

    const latRad = (initialPose.lat ?? 43.5939) * DEG2RAD;
    const lonRad = (initialPose.lng ?? -79.6352) * DEG2RAD;
    const baseHeight = Math.max(0, (initialPose.groundElevationM ?? 158) + GTA_GEOID_OFFSET_M);

    this.tiles = new TilesRenderer();
    this.tiles.setCamera(this.camera);
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);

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
    this.tiles.registerPlugin(new TileCompressionPlugin({ disableMipmaps: false }));
    this.tiles.registerPlugin(new TilesFadePlugin());
    this.tiles.registerPlugin(
      new GLTFExtensionsPlugin({
        dracoLoader: this.dracoLoader,
        // Disable autoDispose because upstream GLTFExtensionsPlugin calls ktxLoader.dispose() unconditionally
        autoDispose: false,
      })
    );
    this.tiles.registerPlugin(this.reorientationPlugin);

    // Higher-sharpness LOD + larger cache/queues for desktop & iPad demos
    const isCompact = (typeof window !== 'undefined' ? window.innerWidth : 1280) < 768;
    this.tiles.errorTarget = isCompact ? 10 : 6;
    this.tiles.lruCache.minSize = 900;
    this.tiles.lruCache.maxSize = 1500;
    this.tiles.downloadQueue.maxJobs = 12;
    this.tiles.parseQueue.maxJobs = 6;

    // Marker & 43.6° N Sun-Azimuth Compass Ring anchored at the target condo suite
    this.markerGroup = this._buildSuiteMarkerGroup();
    this.scene.add(this.markerGroup);
    this.scene.add(this.tiles.group);

    this._bindTileEvents();
    this.setLocationPose(initialPose);
  }

  _buildSuiteMarkerGroup() {
    const group = new THREE.Group();

    const beaconGeo = new THREE.SphereGeometry(2.4, 20, 16);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xe3ad57 });
    this.suiteBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    group.add(this.suiteBeacon);

    const ringGeo = new THREE.RingGeometry(18, 20.5, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe3ad57,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    this.compassRing = new THREE.Mesh(ringGeo, ringMat);
    group.add(this.compassRing);

    const rayGeo = new THREE.CylinderGeometry(0.45, 0.45, 36, 8);
    rayGeo.rotateX(Math.PI / 2);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
      transparent: true,
      opacity: 0.78,
    });
    this.sunRayBeam = new THREE.Mesh(rayGeo, rayMat);
    group.add(this.sunRayBeam);

    return group;
  }

  _bindTileEvents() {
    this._onLoadModel = ({ scene: tileScene }) => {
      if (this.disposed || !tileScene) return;
      this.hasLoadedAnyTile = true;
      tileScene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat || !mat.color) continue;
          if (!mat.userData.baseTileColor) {
            mat.userData.baseTileColor = mat.color.clone();
          }
          if (mat.map) {
            mat.map.generateMipmaps = true;
            mat.map.minFilter = THREE.LinearMipmapLinearFilter;
            mat.map.magFilter = THREE.LinearFilter;
            mat.map.anisotropy = this.maxAnisotropy;
            mat.map.needsUpdate = true;
          }
          mat.color.copy(mat.userData.baseTileColor).multiply(this.currentGradingColor);
          this.tileMaterials.add(mat);
        }
      });
    };

    this._onDisposeModel = ({ scene: tileScene }) => {
      if (!tileScene) return;
      tileScene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          this.tileMaterials.delete(mat);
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
    this.tiles.addEventListener('dispose-model', this._onDisposeModel);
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

  /**
   * Computes non-clipping balcony, street, and aerial cameras in ReorientationPlugin's local ENU frame.
   * Offsets the balcony camera 34m outward along the unit's compass exposure so photogrammetry meshes
   * of the condo building itself do not block or clip the suite window view.
   */
  getCameraPresetsForPose(pose = this.pose) {
    const suiteY = Math.max(12, pose?.aboveGroundMeters ?? 116);
    const { dx, dz } = compassHeadingToEnuVector(pose?.headingDeg ?? 135);
    const sideX = -dz;
    const sideZ = dx;

    return {
      window: {
        position: new THREE.Vector3(dx * 34, suiteY + 4, dz * 34),
        target: new THREE.Vector3(dx * 340, Math.max(12, suiteY - 14), dz * 340),
      },
      boulevard: {
        position: new THREE.Vector3(dx * 115 + sideX * 36, 26, dz * 115 + sideZ * 36),
        target: new THREE.Vector3(0, Math.max(24, suiteY * 0.62), 0),
      },
      aerial: {
        position: new THREE.Vector3(-dx * 210 + sideX * 150, suiteY + 230, -dz * 210 + sideZ * 150),
        target: new THREE.Vector3(0, Math.max(20, suiteY * 0.45), 0),
      },
    };
  }

  /**
   * Applies time-of-day & 43.6° N seasonal tinting onto unlit Google 3D Tiles photogrammetry
   * and orients the 3D sun-azimuth ray indicator at the suite marker.
   */
  setSolarGrading(timeOfDay = 0.44, season = 'summer') {
    const t = THREE.MathUtils.clamp(timeOfDay, 0, 1);
    const rawNight = 1.0 - THREE.MathUtils.smoothstep(t, 0.06, 0.56);
    const rawDusk =
      THREE.MathUtils.smoothstep(t, 0.12, 0.44) * (1.0 - THREE.MathUtils.smoothstep(t, 0.44, 0.88));
    const rawDay = THREE.MathUtils.smoothstep(t, 0.42, 1.0);
    const totalWeight = Math.max(0.001, rawNight + rawDusk + rawDay);
    const nightFactor = rawNight / totalWeight;
    const duskFactor = rawDusk / totalWeight;
    const dayFactor = rawDay / totalWeight;

    const goldenTint = season === 'winter' ? 0xf2c298 : 0xffd5a6;
    this.currentGradingColor
      .setHex(0x3e5276)
      .multiplyScalar(nightFactor)
      .add(new THREE.Color(goldenTint).multiplyScalar(duskFactor))
      .add(new THREE.Color(0xffffff).multiplyScalar(dayFactor));

    for (const mat of this.tileMaterials) {
      if (mat.userData.baseTileColor) {
        mat.color.copy(mat.userData.baseTileColor).multiply(this.currentGradingColor);
      }
    }

    if (this.sunRayBeam) {
      const sunVec = computeGtaSunVectorEnu(t, season);
      const dir = new THREE.Vector3(sunVec.x, Math.max(0.05, sunVec.y), sunVec.z).normalize();
      this.sunRayBeam.position.copy(dir).multiplyScalar(28);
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
      this.tiles.errorTarget = window.innerWidth < 768 ? 10 : 6;
    }
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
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
    this.tiles.removeEventListener('dispose-model', this._onDisposeModel);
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

    this.tileMaterials.clear();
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
