import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { maskTowers, rotation, slabY, south, towers, twin } from './site.js';
import { district, entrances } from './district.js';
import sky from './sky.glsl?raw';
import vertexShader from './architecture.vert?raw';
import surfaces from './architecture.frag?raw';

const sun = new THREE.Vector3(0.92, 0.81, 0.34).normalize();
function buildScene(scene, model, panorama, compact) {
  panorama.wrapS = THREE.RepeatWrapping;
  panorama.generateMipmaps = false;
  panorama.minFilter = THREE.LinearFilter;
  const uniforms = { panorama: { value: panorama }, sun: { value: sun } };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4400, 48, 24),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
      fragmentShader:
        sky +
        `varying vec3 ray;
      void main() { gl_FragColor = vec4(sky(normalize(ray)),1.); }`,
    }),
  );
  // Let the depth buffer reject sky pixels behind opaque buildings.
  dome.renderOrder = 1;
  scene.add(dome);
  const lamp = new THREE.DirectionalLight();
  lamp.castShadow = true;
  lamp.target.position.copy(twin).multiplyScalar(0.5).setY(76);
  lamp.position.copy(lamp.target.position).addScaledVector(sun, 315);
  Object.assign(lamp.shadow.camera, { left: -132, right: 132, top: 132, bottom: -132, near: 20, far: 570 });
  lamp.shadow.camera.updateProjectionMatrix();
  lamp.shadow.mapSize.setScalar(compact ? 1024 : 2048);
  Object.assign(lamp.shadow, {
    autoUpdate: false,
    needsUpdate: true,
    bias: -0.00013,
    normalBias: 0.045,
    radius: 1.25,
  });
  scene.add(lamp, lamp.target);
  scene.fog = new THREE.FogExp2(0xc1cfda, 0.00036);

  const material = (options) =>
    new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...uniforms },
      lights: true,
      vertexShader,
      fragmentShader: sky + surfaces,
      ...options,
    });
  const opaque = material({});
  const glass = material({ transparent: true, depthWrite: false });
  const geometry = (name) => model.getObjectByName(name).geometry;
  const patios = [];
  const tiers = [];
  for (const { center, floors, roof: roofY } of towers) {
    const { x, z } = center;
    const isSouth = center === towers[0].center;
    const matrix = new THREE.Matrix4();
    const tower = { x, z, bounds: [], parts: [], patioStart: patios.length };
    tiers.push(tower);
    for (const name of ['Distant', 'Guard', 'Roof']) {
      const roof = name === 'Roof';
      const mesh = new THREE.InstancedMesh(
        geometry(name),
        name === 'Guard' ? glass : opaque,
        roof ? 1 : floors - 1,
      );
      for (let i = 0; i < mesh.count; i++) {
        const level = roof ? floors + 1 : i + 2;
        const y = slabY(level, isSouth);
        const sy = roof ? (roofY - y) / 6.25 : (slabY(level + 1, isSouth) - y) / 3.06;
        matrix.makeRotationY(THREE.MathUtils.degToRad(rotation(level, isSouth)));
        matrix.scale(new THREE.Vector3(0.9, sy, 1.01));
        matrix.setPosition(x, y, z);
        mesh.setMatrixAt(i, matrix);
        if (name === 'Distant') {
          // Stagger small groups on occupied balconies, keeping clear of
          // the glass fins. Deterministic so every visit has the same view.
          for (const bay of [level * 7 % 10, (level * 3 + 5) % 10]) {
            const angle = (bay + .5 + .24 * Math.sin(level * 14 + bay)) * Math.PI / 5;
            const c = Math.cos(angle), s = -Math.sin(angle);
            const local = new THREE.Matrix4().makeRotationY(Math.atan2(c / 21.4, s / 13.5));
            local.setPosition(21.4*c,0,13.5*s);
            patios.push(local.premultiply(matrix));
          }
          const bounds = new THREE.Box3(
            new THREE.Vector3(-22.6, -0.31, -14.7),
            new THREE.Vector3(22.6, 2.76, 14.7),
          );
          tower.bounds.push(bounds.applyMatrix4(matrix));
        }
      }
      mesh.castShadow = name !== 'Guard';
      mesh.receiveShadow = true;
      scene.add(mesh);
      if (!roof) {
        mesh.frustumCulled = false;
        tower.parts.push({ mesh, matrices: mesh.instanceMatrix.array.slice() });
      }
    }
  }
  const terrace = new THREE.InstancedMesh(geometry('Terrace'), opaque, patios.length);
  patios.forEach((transform, i) => terrace.setMatrixAt(i, transform));
  terrace.frustumCulled = false;
  terrace.receiveShadow = terrace.castShadow = true;
  scene.add(terrace);
  const siteMaterial = material({ defines: { DISTRICT: 1 } });
  entrances(scene, siteMaterial);
  const addDistrict = (canopy) => {
    scene.fog.density = 0.00165;
    district(scene, siteMaterial, canopy);
    lamp.shadow.needsUpdate = true;
  };
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  let previousShadowPass = false;
  const updateDetail = (camera) => {
    dome.position.copy(camera.position);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    // Three r183 reuses a shadow caster’s instance buffer in the next
    // camera pass. Keep the same range on both the glass and the slab until
    // the renderer can upload new transforms for both together.
    const keepFullRange = lamp.shadow.needsUpdate || previousShadowPass;
    previousShadowPass = lamp.shadow.needsUpdate;
    const close = tiers.some(({x,z}) => Math.hypot(camera.position.x-x,camera.position.z-z) < 125);
    terrace.geometry = geometry(close ? 'Terrace' : 'TerraceDistant');
    let rangeChanged = false;
    for (const tower of tiers) {
      const { x, z, parts, bounds } = tower;
      const near = Math.hypot(camera.position.x - x, camera.position.z - z) < 78;
      parts[0].mesh.geometry = geometry(near ? 'Floor' : 'Distant');
      // Keep all casters for the single shadow pass. After that only submit
      // the contiguous range of levels intersecting the camera frustum.
      let first = 0,
        end = bounds.length;
      if (!keepFullRange) {
        while (first < end && !frustum.intersectsBox(bounds[first])) first++;
        while (end > first && !frustum.intersectsBox(bounds[end - 1])) end--;
      }
      if (first === tower.first && end === tower.end) continue;
      rangeChanged = true;
      tower.first = first;
      tower.end = end;
      for (const { mesh, matrices } of parts) {
        mesh.count = end - first;
        mesh.instanceMatrix.array.set(matrices.subarray(first * 16, end * 16));
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (rangeChanged) {
      terrace.count = 0;
      for (const { first, end, patioStart } of tiers) {
        for (let i = first * 2; i < end * 2; i++) terrace.setMatrixAt(terrace.count++, patios[patioStart+i]);
      }
      terrace.instanceMatrix.needsUpdate = true;
    }
  };
  return { updateDetail, addDistrict };
}

export async function openTower(host, floor, signal, onContext) {
  const { renderer } = host;
  const base = import.meta.env.BASE_URL + 'models/absolute-world/';
  const [model, panorama] = await Promise.all([
    new GLTFLoader().loadAsync(base + 'floor.glb').then((result) => result.scene),
    new THREE.TextureLoader().loadAsync(base + 'sky.webp'),
  ]);
  if (signal.aborted) return;

  const scene = new THREE.Scene();
  const canvas = renderer.domElement;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.85, 4800);
  const { updateDetail, addDistrict } = buildScene(scene, model, panorama, canvas.clientWidth < 768);
  let map, refineTimer, frame, preset, flight;
  let preparing = true;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  async function fallback() {
    map = null;
    onContext(false);
    const canopy = await new THREE.TextureLoader().loadAsync(base + 'canopy.webp').catch(() => null);
    if (signal.aborted) return;
    addDistrict(canopy);
    requestDraw();
  }
  function releaseScene() {
    const resources = new Set([panorama]);
    function collect(object) {
      if (object.isInstancedMesh) resources.add(object);
      if (object.isMesh) {
        resources.add(object.geometry);
        resources.add(object.material);
        if (object.material.map) resources.add(object.material.map);
      }
      if (object.shadow) resources.add(object.shadow);
    }
    scene.traverse(collect);
    model.traverse(collect);
    for (const resource of resources) resource.dispose();
  }
  // Warm only our own shaders, before the shared map joins the scene.
  // compileAsync captures the lighting state synchronously and then polls
  // the driver. Keep resources alive until that polling has finished.
  const live = host.isLiveTilesActive;
  if (!live) await fallback();
  if (signal.aborted) return releaseScene();
  function compileTower() {
    const shadows = renderer.shadowMap.enabled;
    try {
      renderer.shadowMap.enabled = true;
      return renderer.compileAsync(scene, camera);
    } finally {
      renderer.shadowMap.enabled = shadows;
    }
  }
  try {
    await compileTower();
  } catch (error) {
    releaseScene();
    throw error;
  }
  if (signal.aborted) return releaseScene();
  if (live) {
    map = host.useTowerMap({ scene, camera, origin: south, mask: maskTowers }, requestDraw, fallback, signal);
    if (map) onContext(true);
    else await fallback();
    if (signal.aborted) return releaseScene();
  }
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minPolarAngle = 1.02;
  controls.rotateSpeed = 0.55;
  function draw(now) {
    frame = undefined;
    if (flight) {
      const { start, from, to, focus, target, bearing, turn, radius, endRadius } = flight;
      const t = motion.matches ? THREE.MathUtils.smoothstep(now - start, 0, 720) : 1;
      controls.target.lerpVectors(focus, target, t);
      // Orbit around 60 Absolute instead of cutting through its floor plates.
      const angle = bearing + turn * t;
      const distance = THREE.MathUtils.lerp(radius, endRadius, t);
      camera.position.set(Math.sin(angle)*distance, THREE.MathUtils.lerp(from.y,to.y,t), Math.cos(angle)*distance);
      if (t < 1) requestDraw();
      else {
        camera.position.copy(to);
        flight = null;
      }
    }
    // Stay outside the neighbouring tower when orbiting the south façade.
    if (preset !== 'towers' && Math.hypot(camera.position.x - twin.x, camera.position.z - twin.z) < 24) {
      camera.position.sub(controls.target).setLength(45).add(controls.target);
    }
    // Keep street-level orbits above the shared podium except along the
    // open southern approach. The overview stays above nearby tree cover.
    const approach = Math.atan2(camera.position.x, -camera.position.z);
    const clearance = THREE.MathUtils.smoothstep(Math.abs(approach + .33), .23, .55);
    const minimum = preset === 'street' || flight ? 3.5 + 16*clearance : 23;
    camera.position.y = Math.max(camera.position.y, minimum);
    camera.lookAt(controls.target);
    // Do not queue a skyline's worth of transient viewpoints during a flight.
    if (!flight) map?.update();
    if (map?.fading) requestDraw();
    updateDetail(camera);
    // Share the map's context without changing its shadow or tone mapping policy.
    const shadows = renderer.shadowMap.enabled;
    try {
      renderer.shadowMap.enabled = true;
      renderer.render(scene, camera);
    } finally {
      renderer.shadowMap.enabled = shadows;
    }
  }
  function requestDraw() {
    if (!preparing && !frame && !signal.aborted && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function resize() {
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    requestDraw();
  }
  const buttons = document.querySelectorAll('[data-tower-view]');
  function select(name, animate = false) {
    const from = camera.position.clone();
    const focus = controls.target.clone();
    flight = null;
    preset = name;
    for (const button of buttons)
      button.setAttribute('aria-pressed', String(button.dataset.towerView === name));
    const wide = name === 'towers',
      street = name === 'street';
    const overviewHeight = canvas.clientWidth < 360 ? 120 : canvas.clientWidth < 540 ? 105 : 94;
    const height = wide ? overviewHeight : street ? 6.65 : slabY(floor) + 1.5;
    controls.target.set(wide ? twin.x / 2 : 0, height, wide ? twin.z / 2 : 0);
    controls.minDistance = wide ? 105 : street ? 33 : 29;
    controls.maxDistance = wide ? 425 : street ? 50 : 180;
    controls.maxPolarAngle = street ? 2.06 : wide ? 1.81 : 1.89;
    const overviewDistance = canvas.clientWidth < 360 ? 425 : canvas.clientWidth < 851 ? 399 : 333;
    const distance = wide ? overviewDistance : street ? 37.8 : 46;
    const direction = wide
      ? new THREE.Vector3(.85, .145, -.53)
      : street
        ? new THREE.Vector3(1, -.081, 0).applyAxisAngle(camera.up, THREE.MathUtils.degToRad(rotation(2, true)))
        : new THREE.Vector3(.71, .22, -.70);
    camera.position.copy(controls.target).add(direction.normalize().multiplyScalar(distance));
    controls.update();
    if (animate && motion.matches && from.distanceTo(camera.position) > .01) {
      const to = camera.position.clone();
      const bearing = Math.atan2(from.x, from.z);
      const delta = Math.atan2(to.x, to.z) - bearing;
      flight = {
        start: performance.now(), from, to, focus, target: controls.target.clone(),
        bearing, turn: Math.atan2(Math.sin(delta), Math.cos(delta)),
        radius: Math.hypot(from.x,from.z), endRadius: Math.hypot(to.x,to.z),
      };
      camera.position.copy(from);
      controls.target.copy(focus);
    }
    requestDraw();
  }
  function action(key) {
    flight = null;
    if (key === 'Home') return select(preset);
    const offset = camera.position.clone().sub(controls.target);
    if (key === '+' || key === '=' || key === '-') offset.multiplyScalar(key === '-' ? 1.15 : 1 / 1.15);
    else offset.applyAxisAngle(camera.up, key === 'ArrowLeft' ? -0.16 : 0.16);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }
  for (const button of buttons)
    button.addEventListener('click', () => select(button.dataset.towerView, true), { signal });
  for (const button of document.querySelectorAll('[data-tower-key]')) {
    button.addEventListener('click', () => action(button.dataset.towerKey), { signal });
  }
  window.addEventListener(
    'keydown',
    (event) => {
      if (
        ['ArrowLeft', 'ArrowRight', '+', '=', '-', 'Home'].includes(event.key) &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        event.preventDefault();
        action(event.key);
      }
    },
    { signal },
  );
  controls.addEventListener('start', () => { flight = null; });
  controls.addEventListener('change', () => {
    if (map && !map.disposed) {
      map.setMoving(true);
      clearTimeout(refineTimer);
      refineTimer = setTimeout(() => {
        map?.setMoving(false);
        requestDraw();
      }, 240);
    }
    requestDraw();
  });
  document.addEventListener('visibilitychange', requestDraw, { signal });
  window.addEventListener(
    'resize',
    () => {
      resize();
      if (preset === 'towers') select(preset);
    },
    { signal },
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      scene.traverse((object) => {
        if (object.shadow) object.shadow.needsUpdate = true;
      });
      requestDraw();
    },
    { signal },
  );
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(refineTimer);
      cancelAnimationFrame(frame);
      controls.dispose();
      canvas.style.touchAction = 'none';
      releaseScene();
    },
    { once: true },
  );
  resize();
  select('towers');
  preparing = false;
  draw();
}
