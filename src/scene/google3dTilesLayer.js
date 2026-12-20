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

// 0.5.5's initial auth.fetch tries to traverse even a JSON error as a tileset.
// Its refresh path checks HTTP status before parsing and also obtains the session.
class CheckedRootAuth extends GoogleCloudAuthPlugin {
  fetchData(url, options) {
    if (url === this.auth.authURL && !this.auth.sessionToken) {
      return this.auth.refreshToken(options);
    }
    return super.fetchData(url, options);
  }
}

export class Google3DTilesLayer {
  constructor({
    apiKey,
    scene,
    camera,
    renderer,
    initialPose,
    onAttributionChange,
    onFallback,
    onStatus,
    invalidate,
  }) {
    this.apiKey = apiKey;
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.pose = initialPose;
    this.onAttributionChange = onAttributionChange;
    this.onFallback = onFallback;
    this.onStatus = onStatus;
    this.invalidate = invalidate ?? (() => {});
    this.moving = false;
    this.fading = false;

    this.disposed = false;
    this.hasLoadedAnyTile = false;
    this.tileFailureCount = 0;
    this.lastAttributionText = '';
    this.attributionsBuffer = [];
    this._resVec = new THREE.Vector2();
    this.materialColors = new Map();
    this.tint = new THREE.Color();

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');

    const latRad = (initialPose.lat ?? 43.5939) * DEG2RAD;
    const lonRad = (initialPose.lng ?? -79.6352) * DEG2RAD;
    const baseHeight = (initialPose.groundElevationM ?? 158) + (initialPose.geoidOffsetM ?? GTA_GEOID_OFFSET_M);

    this.tiles = new TilesRenderer();
    this.tiles.setCamera(this.camera);

    this.reorientationPlugin = new ReorientationPlugin({
      lat: latRad,
      lon: lonRad,
      height: baseHeight,
      recenter: true,
    });

    this.tiles.registerPlugin(
      new CheckedRootAuth({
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

    this.onResize();
    this.tiles.lruCache.minSize = 1200;
    this.tiles.lruCache.maxSize = 2000;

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

  _bindTileEvents() {
    // Retain the source texture and the renderer's fade shader. Photographic
    // surfaces already contain illumination, including shadows and highlights.
    this._onLoadModel = ({ scene }) => {
      if (this.disposed || !scene) return;
      scene.traverse(obj => {
        if (!obj.isMesh) return;
        for (const mat of [obj.material].flat()) {
          if (!mat?.color || this.materialColors.has(mat)) continue;
          const original = mat.color.clone();
          this.materialColors.set(mat, original);
          if (this.overlay) this.overlay.restore.set(mat, this.overlay.mask(mat));
          mat.color.multiply(this.tint);
          if (mat.isMeshBasicMaterial) mat.toneMapped = false;
          if (mat.map && !mat.map.isCompressedTexture) {
            mat.map.generateMipmaps = true;
            mat.map.minFilter = THREE.LinearMipmapLinearFilter;
            mat.map.anisotropy = this.maxAnisotropy;
            mat.map.needsUpdate = true;
          }
        }
      });
      this.invalidate();
    };
    this._onDisposeModel = ({ scene }) => {
      scene?.traverse(obj => {
        if (!obj.isMesh) return;
        for (const mat of [obj.material].flat()) {
          this.overlay?.restore.delete(mat);
          this.materialColors.delete(mat);
        }
      });
    };

    this._onUpdateAfter = () => {
      if (this.disposed) return;
      const visible = this.tiles.visibleTiles.size > 0;
      if (visible) this.hasLoadedAnyTile = true;
      const refining = this.tiles.isLoading || this.fading || this.moving;
      this.onStatus?.(!visible ? 'loading' : refining ? 'refining' : 'live');
      this.attributionsBuffer.length = 0;
      this.tiles.getAttributions(this.attributionsBuffer);
      const textParts = this.attributionsBuffer
        .filter((a) => a && a.type === 'string' && a.value)
        .map((a) => a.value);
      const joined = visible ? ['Google Maps', ...textParts].join(' · ') : '';
      if (joined !== this.lastAttributionText) {
        this.lastAttributionText = joined;
        this.onAttributionChange?.(joined);
      }
    };

    this._onLoadError = (event) => {
      if (this.disposed) return;
      const isRootError = event?.tile === null;
      this.tileFailureCount += 1;
      if (isRootError || (!this.hasLoadedAnyTile && this.tileFailureCount >= 4)) {
        this.onFallback?.('Tile service unavailable');
      } else {
        this.invalidate();
      }
    };
    this.events = {
      'load-model': this._onLoadModel,
      'dispose-model': this._onDisposeModel,
      'update-after': this._onUpdateAfter,
      'load-error': this._onLoadError,
      'needs-update': this.invalidate,
      'needs-render': this.invalidate,
      'fade-start': () => { this.fading = true; this.invalidate(); },
      'fade-end': () => { this.fading = false; this.invalidate(); },
    };
    for (const [type, listener] of Object.entries(this.events)) this.tiles.addEventListener(type, listener);
  }

  setLocationPose(pose) {
    if (!pose || this.disposed) return;
    this.pose = pose;

    const latRad = (pose.lat ?? 43.5939) * DEG2RAD;
    const lonRad = (pose.lng ?? -79.6352) * DEG2RAD;
    const baseHeight = (pose.groundElevationM ?? 158) + (pose.geoidOffsetM ?? GTA_GEOID_OFFSET_M);

    this.reorientationPlugin.lat = latRad;
    this.reorientationPlugin.lon = lonRad;
    this.reorientationPlugin.height = baseHeight;

    if (this.tiles.root) {
      this.reorientationPlugin.transformLatLonHeightToOrigin(latRad, lonRad, baseHeight);
    }

    const suiteY = pose.aboveGroundMeters ?? 116;
    if (this.markerGroup) {
      this.markerGroup.position.set(0, suiteY, 0);
    }
  }

  // Lend the live session and its tile cache to the detail viewer. Only
  // one camera participates in tile traversal and screen-error selection.
  attachOverlay({scene, camera, origin, mask}) {
    const {loadAncestors,loadSiblings} = this.tiles;
    this.overlay = {camera:this.camera, pose:this.pose, restore:new Map(), mask, loadAncestors, loadSiblings};
    // Queue visible leaves nearest the camera first. The default traversal
    // also fetches every ancestor and its siblings across the skyline.
    this.tiles.loadAncestors = this.tiles.loadSiblings = false;
    for (const mat of this.materialColors.keys()) this.overlay.restore.set(mat, mask(mat));
    this.switchCamera(camera);
    this.setLocationPose(origin);
    this.setSolarGrading(.92);
    scene.add(this.tiles.group);
  }

  switchCamera(camera) {
    this.tiles.deleteCamera(this.camera);
    this.camera = camera;
    this.tiles.setCamera(camera);
    this.onResize();
    this.setMoving(false);
  }

  releaseOverlay() {
    if (!this.overlay) return;
    const {camera, pose, restore, loadAncestors, loadSiblings} = this.overlay;
    this.overlay = null;
    this.tiles.loadAncestors = loadAncestors;
    this.tiles.loadSiblings = loadSiblings;
    for (const undo of restore.values()) undo();
    this.scene.add(this.tiles.group);
    this.switchCamera(camera);
    this.setLocationPose(pose);
  }

  setVantageMode(presetName = 'window') {
    if (this.markerGroup) {
      this.markerGroup.visible = presetName !== 'window';
    }
  }

  /**
   * Computes balcony, elevated, and aerial cameras in ReorientationPlugin's local ENU frame.
   * Frames the architectural horizon cleanly to highlight surrounding condo towers & skyline.
   */
  getCameraPresetsForPose(pose = this.pose) {
    const suiteY = pose?.aboveGroundMeters ?? 116;
    const { dx, dz } = compassHeadingToEnuVector(pose?.headingDeg ?? 90);
    const sideX = -dz;
    const sideZ = dx;

    // For centroid-only listings keep an estimated clearance from the facade.
    const offset = pose?.calibrated ? 0 : 24;
    const eye = new THREE.Vector3(dx * offset, suiteY, dz * offset);
    const pitch = (pose?.pitchDeg ?? -3) * DEG2RAD;
    return {
      window: {
        position: eye,
        target: eye.clone().addScaledVector(new THREE.Vector3(dx, Math.tan(pitch), dz), 100),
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
   * Updates the photographic tint and 3D sun-azimuth indicator
   * for the illustrative seasonal preview.
   */
  setSolarGrading(timeOfDay = 0.44, season = 'summer') {
    const t = THREE.MathUtils.clamp(timeOfDay, 0, 1);
    const sunVec = computeGtaSunVectorEnu(t, season);

    // Linear RGB multipliers. Daylight is neutral. Dusk and night are illustrative.
    const olderTint = this.tint.clone();
    this.tint.setRGB(0.075, 0.105, 0.18)
      .lerp(new THREE.Color(1.0, 0.81, 0.70), THREE.MathUtils.smoothstep(t, 0.06, 0.44))
      .lerp(new THREE.Color(1, 1, 1), THREE.MathUtils.smoothstep(t, 0.44, 0.85));
    if (!olderTint.equals(this.tint)) {
      for (const [material, base] of this.materialColors) material.color.copy(base).multiply(this.tint);
    }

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

  setMoving(moving) {
    this.moving = moving;
    if (this.overlay) {
      // Scale screen error with both axes. A height-only target can exhaust
      // the cache on wide views, leaving distant tiles missing. Keep it
      // stable during drags and independent of the custom tower geometry.
      const { x, y } = this._resVec;
      this.tiles.errorTarget = Math.max(8, Math.sqrt(x * y) / 70);
      return;
    }
    this.tiles.errorTarget = this.compact ? (moving ? 10 : 6) : (moving ? 6 : 2.5);
  }

  onResize() {
    if (this.disposed) return;
    this.compact = this.renderer.domElement.clientWidth < 768;
    this.tiles.downloadQueue.maxJobsPerOrigin = this.compact ? 6 : 12;
    this.tiles.parseQueue.maxJobs = this.compact ? 2 : 4;
    this.maxAnisotropy = Math.min(this.compact ? 4 : 8, this.renderer.capabilities.getMaxAnisotropy());
    this._syncTileResolution();
    this.setMoving(this.moving);
  }

  update() {
    if (this.disposed) return;
    this.camera.updateMatrixWorld();
    this.tiles.update();
  }

  dispose() {
    if (this.disposed) return;
    this.releaseOverlay();
    this.disposed = true;
    for (const [type, listener] of Object.entries(this.events)) this.tiles.removeEventListener(type, listener);
    this.materialColors.clear();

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
