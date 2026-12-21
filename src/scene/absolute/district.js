import * as THREE from 'three';
import { towers, rotation, slabY } from './site.js';

// A short plinth fills the area under each clipped tower and extends below
// grade to close the seam with sloping terrain. No site-wide replacement plane.
export function entrances(scene, material) {
  const blocks = [];
  const stone = [0.79, 0.77, 0.72],
    trim = [0.26, 0.28, 0.29],
    windows = [2.71, 0.72, 0.73];
  const piers = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 80), material, 4);
  const m = new THREE.Matrix4();
  for (const [i, { center }] of towers.entries()) {
    const yaw = THREE.MathUtils.degToRad(rotation(2, i === 0));
    const lobbyHeight = slabY(2, i === 0) - center.y;
    function pier(index, rx, rz, base, height, color) {
      m.makeRotationY(yaw).scale(new THREE.Vector3(rx, height, rz));
      m.setPosition(center.x, center.y + base + height / 2, center.z);
      piers.setMatrixAt(i * 2 + index, m);
      piers.setColorAt(i * 2 + index, new THREE.Color(...color));
    }
    pier(0, 24.2, 24.2, -4, 4.12, [4, 0, 0]);
    pier(1, 17.8, 12.7, 0, lobbyHeight, windows);
    const entryYaw = i === 0 ? yaw + Math.PI / 2 : yaw;
    function box(dx, y, dz, w, h, d, color) {
      const p = new THREE.Vector3(dx, y + h / 2, dz + (i===0 ? 4.65 : 0))
        .applyAxisAngle(THREE.Object3D.DEFAULT_UP, entryYaw)
        .add(center);
      blocks.push([
        m
          .makeRotationY(entryYaw)
          .scale(new THREE.Vector3(w, h, d))
          .setPosition(p)
          .clone(),
        color,
      ]);
    }
    box(0, 0, 12, 10, 3.55, 4, windows);
    box(0, 3.54, 14, 15, 0.36, 10, stone);
    box(0, 3.87, 14, 15, 0.08, 10, trim);
    box(0, 3.61, 19, 15, 0.13, 0.04, trim);
    for (let i = -7; i <= 7; i++) {
      box(i, 3.51, 16, 0.95, 0.04, 5.9, [0.58, 0.39, 0.24]);
      box(i, 3.48, 18, 0.21, 0.03, 0.21, [1, 0.94, 0.72]);
    }
    for (const sign of [-1, 1]) {
      box(sign * 2, 0, 14.06, 0.12, 3.56, 0.13, trim);
      box(sign * 0.16, 0, 14.06, 0.08, 3.56, 0.13, trim);
      box(sign * 0.32, 0.8, 14.21, 0.05, 1.32, 0.05, stone);
      for (let j = 0; j < 4; j++) {
        box(sign * 4.7, 0, 15 + j * 1.22, 0.17, 0.73, 0.17, trim);
        box(sign * 4.7, 0.61, 15 + j * 1.22, 0.18, 0.064, 0.18, stone);
      }
      box(sign * 6.6, 0, 18, 0.36, 3.6, 0.36, trim);
      // Low stone borders sit entirely inside the clipped footprint.
      for (let j = 0; j < 3; j++) {
        const x = sign * (7.7 + 2.18 * j);
        const z = 14.9 - .55 * j;
        box(x, .09, z, 2.18, .43, 1.58, stone);
        box(x, .51, z, 2.2, .06, 1.62, trim);
        for (let k = -2; k <= 2; k++) {
          box(x + k*.42, .57, z, .46, .43 + .095*Math.sin(j*13+k), 1.24, [5,0,0]);
        }
      }
      // Slender stone piers and paired pulls give the lobby doors depth.
      box(sign * 4.9, 0, 14.08, .25, 3.55, .27, stone);
      box(sign * 1.91, .14, 14.14, .07, 3.22, .08, stone);
      box(sign * .27, .83, 14.25, .052, 1.3, .08, [ .82,.67,.43 ]);
    }
    box(0, 3.08, 14.16, 4.15, .37, .32, trim);
    box(0, 3.05, 14.26, 4.1, .036, .09, [1,.85,.6]);
  }

  const entries = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, blocks.length);
  blocks.forEach(([matrix, color], i) => {
    entries.setMatrixAt(i, matrix);
    entries.setColorAt(i, new THREE.Color(...color));
  });
  for (const mesh of [piers, entries]) {
    mesh.receiveShadow = mesh.castShadow = true;
    scene.add(mesh);
  }
}

// A small, deterministic setting for scale. No map imagery or tile geometry.
export function district(scene, material, map) {
  let seed = 3804;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blocks = [],
    trees = [];
  const box = (x, y, z, w, h, d, color) => blocks.push([x, y + h / 2, z, w, h, d, color]);
  const stone = [0.79, 0.77, 0.72],
    trim = [0.26, 0.28, 0.29],
    windows = [2.71, 0.72, 0.73];
  box(0, -1, 0, 5000, 1, 5000, [3, 0, 0]);

  // Boulevards, crosswalks, light poles and parked cars.
  for (const z of [-43, 93]) {
    for (let x = -40; x < 90; x += 13) {
      if (x === 38 || x === -1 || (z < 0 && x === -14)) continue;
      const side = Math.sign(z);
      trees.push([x, z - side * 14, 6 + random() * 7]);
      box(x, 0, z - side * 11, 0.16, 7, 0.16, trim);
      box(x, 6.92, z - side * 10, 0.26, 0.14, 2.3, trim);
      if (random() > 0.62) continue;
      box(x, 0, z - side * 8, 4.6, 0.78, 1.91, random() > 0.6 ? stone : trim);
      box(x - 0.1, 0.78, z - side * 8, 2.85, 0.6, 1.79, [0.13, 0.18, 0.21]);
      box(x - 0.1, 1.38, z - side * 8, 2.86, 0.08, 1.8, stone);
    }
    for (const x of [-40, 84]) {
      for (let i = -9; i < 10; i++) box(x, 0.008, z + i, 3, 0.01, 0.44, stone);
    }
  }
  // Frame the entry with planting on either side of the driveway.
  for (const x of [-31, 74]) {
    for (let z = -21; z < 78; z += 9) trees.push([x, z, 7 + random() * 6]);
  }
  for (let i = 0; i < 2250; i++) {
    const x = random() * 900 - 450,
      z = random() * 900 - 450;
    if (Math.abs(x - 22) > 94 || Math.abs(z - 25) > 85) trees.push([x, z, 5 + random() * 11]);
  }
  // Distant block silhouettes with setbacks, mechanical floors and window grids.
  for (let i = -16; i <= 16; i++) {
    for (let j = -16; j <= 16; j++) {
      const x = i * 74 + random() * 22,
        z = j * 74 + random() * 22;
      if (Math.hypot(x + 33, z) < 485 || random() < 0.41) continue;
      const w = 20 + random() * 33,
        d = 19 + random() * 24;
      const h = 9 + Math.pow(random(), 3) * Math.min(158, Math.hypot(x, z) * 0.24);
      const tone = 0.39 + random() * 0.47;
      const color = [2 + tone, tone * 0.97, tone * 0.91];
      box(x, 0, z, w, h, d, color);
      box(x, h, z, w * 0.63, 3.9, d * 0.56, trim);
      if (h > 38) box(x, 0, z, w + 8, 9.7, d + 9, windows);
    }
  }
  const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, blocks.length);
  const matrix = new THREE.Matrix4();
  blocks.forEach(([x, y, z, w, h, d, rgb], i) => {
    buildings.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
    buildings.setColorAt(i, new THREE.Color(...rgb));
  });
  buildings.castShadow = buildings.receiveShadow = true;
  scene.add(buildings);

  if (!map) return;
  map.colorSpace = THREE.SRGBColorSpace;
  const leaves = new THREE.MeshBasicMaterial({
    map,
    alphaTest: 0.47,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  // Keep the trunk upright while the crown turns towards the viewer.
  leaves.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec4 center = modelViewMatrix * instanceMatrix[3];
      if (length(center.xyz) < 14.) center.y -= 100.;
      vec4 mvPosition = center + vec4(position.x * instanceMatrix[0].x,0.,0.,0.)
        + modelViewMatrix[1] * position.y * instanceMatrix[1].y;
      gl_Position = projectionMatrix * mvPosition;
    `,
    );
  };
  const grove = new THREE.InstancedMesh(new THREE.PlaneGeometry(), leaves, trees.length);
  trees.forEach(([x, z, size], i) => {
    grove.setMatrixAt(i, matrix.makeScale(size, size, 1).setPosition(x, size * 0.5, z));
    grove.setColorAt(i, new THREE.Color().setScalar(0.44 + random() * 0.63));
  });
  grove.castShadow = true;
  scene.add(grove);
}
