import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Google3DTilesLayer } from '../scene/google3dTilesLayer.js';

// The neighbourhood has its own on-demand camera. No suite coordinates,
// tower geometry or procedural city are used when the map is unavailable.
export function openAerial(root, item) {
  const dialog = document.createElement('dialog');
  dialog.className = 'media-focus aerial-view';
  dialog.setAttribute('aria-label', '3D neighbourhood');
  dialog.innerHTML = `
    <div class="row-actions">
      <button class="hud-btn" data-action="reset">Recenter</button>
      <button class="hud-btn" data-action="out" aria-label="Zoom out">−</button>
      <button class="hud-btn" data-action="in" aria-label="Zoom in">+</button>
      <button class="hud-btn" data-action="close" autofocus>Close</button>
    </div>
    <div class="aerial-stage">
      <canvas tabindex="0" aria-label="Drag or use arrow keys to orbit. Plus and minus zoom."></canvas>
      <span class="home-pin" hidden>Approximate location</span>
    </div>
    <div class="aerial-footer"><span role="status">Loading 3D map…</span><span class="credit"></span></div>`;
  root.append(dialog);
  dialog.showModal();
  const canvas = dialog.querySelector('canvas');
  const status = dialog.querySelector('[role=status]');
  const pin = dialog.querySelector('.home-pin');
  const credit = dialog.querySelector('.credit');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd3e2ed);
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 8500);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 900, 0), new THREE.Vector3(0, -1, 0));
  ray.firstHitOnly = true;
  let renderer, layer, controls, frame, timeout, settle, observer;
  let stopped = false,
    focused = false,
    align = true;
  function dispose() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    clearTimeout(settle);
    observer?.disconnect();
    document.removeEventListener('visibilitychange', invalidate);
    controls?.dispose();
    layer?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  function unavailable() {
    if (stopped) return;
    dispose();
    pin.hidden = canvas.hidden = true;
    credit.textContent = '';
    status.textContent = '3D unavailable. Close this view and choose Map for directions.';
    for (const b of dialog.querySelectorAll('button:not([data-action=close])')) b.disabled = true;
  }
  dialog.onclose = () => {
    dispose();
    dialog.remove();
  };
  dialog.querySelector('[data-action=close]').onclick = () => dialog.close();
  function invalidate() {
    if (!frame && !stopped && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function reset() {
    camera.position.set(0, controls.target.y + (focused ? 162 : 590), focused ? -112 : -12);
    controls.update();
    invalidate();
  }
  function draw() {
    frame = null;
    if (stopped || document.hidden) return;
    layer.update();
    if (stopped) return;
    // Centre the orbit on the current visible surface. This is ephemeral
    // camera collision handling, never a saved height or a parcel boundary.
    if (align && layer.hasLoadedAnyTile) {
      align = false;
      layer.tiles.group.updateMatrixWorld(true);
      const hit = ray.intersectObject(layer.tiles.group, true)[0];
      if (hit) {
        const delta = hit.point.y - controls.target.y;
        controls.target.y += delta;
        camera.position.y += delta;
        if (!focused) {
          focused = true;
          pin.hidden = false;
          clearTimeout(timeout);
          reset();
        } else if (Math.abs(delta) > 1) invalidate();
      }
    }
    renderer.render(scene, camera);
    if (layer.fading) invalidate();
  }
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.minDistance = 72;
    controls.maxDistance = 1250;
    controls.maxPolarAngle = 1.13;
    function resize() {
      const { clientWidth: w, clientHeight: h } = canvas.parentElement;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      layer?.onResize();
      invalidate();
    }
    resize();
    reset();
    layer = new Google3DTilesLayer({
      apiKey: import.meta.env.VITE_GOOGLE_MAPS_3D_TILES_KEY,
      scene,
      camera,
      renderer,
      initialPose: { lat: item.lat, lng: item.lng },
      invalidate,
      onFallback: unavailable,
      onAttributionChange: (text) => {
        credit.textContent = text;
      },
      onStatus: (state) => {
        const message =
          state === 'live'
            ? 'Drag or use arrow keys to orbit'
            : state === 'refining'
              ? 'Refining 3D map…'
              : 'Loading 3D map…';
        if (status.textContent !== message) status.textContent = message;
      },
    });
    layer.tiles.addEventListener('load-model', () => {
      align = true;
    });
    layer.tiles.addEventListener('tile-visibility-change', () => {
      align = true;
      invalidate();
    });
    observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement);
    timeout = setTimeout(unavailable, 30000);
    document.addEventListener('visibilitychange', invalidate);
    controls.addEventListener('change', () => {
      layer.setMoving(true);
      clearTimeout(settle);
      settle = setTimeout(() => {
        layer.setMoving(false);
        invalidate();
      }, 220);
      invalidate();
    });
    function move(action) {
      if (stopped) return;
      if (action === 'reset') return reset();
      const offset = camera.position.clone().sub(controls.target);
      const s = new THREE.Spherical().setFromVector3(offset);
      if (action === 'in' || action === 'out') s.radius *= action === 'in' ? 0.78 : 1 / 0.78;
      if (action === 'ArrowLeft' || action === 'ArrowRight') s.theta += action === 'ArrowLeft' ? 0.18 : -0.18;
      if (action === 'ArrowUp' || action === 'ArrowDown') s.phi += action === 'ArrowUp' ? -0.1 : 0.1;
      camera.position.setFromSpherical(s).add(controls.target);
      controls.update();
    }
    for (const b of dialog.querySelectorAll('button:not([data-action=close])'))
      b.onclick = () => move(b.dataset.action);
    dialog.onkeydown = (event) => {
      const key = event.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', '+', '=', '-', 'Home'].includes(key)) return;
      event.preventDefault();
      move({ '+': 'in', '=': 'in', '-': 'out', Home: 'reset' }[key] || key);
    };
  } catch {
    unavailable();
  }
}
