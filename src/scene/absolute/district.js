import * as THREE from 'three';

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
  const plant = [0.23, 0.34, 0.16];
  box(0, -1, 0, 5000, 1, 5000, [3, 0, 0]);

  // A glazed lobby, projecting canopy, columns and low planters at each entry.
  for (const [x, z] of [
    [0, 0],
    [-66, -26],
  ]) {
    box(x, 0, z, 31, 3.68, 20, windows);
    box(x, 0, z + 12, 10, 3.55, 4, windows);
    box(x, 3.54, z + 14, 15, 0.36, 10, stone);
    box(x, 3.87, z + 14, 15, 0.08, 10, trim);
    box(x, 3.61, z + 19, 15, 0.13, 0.04, trim);
    for (let i = -7; i <= 7; i++) {
      box(x + i, 3.51, z + 16, 0.95, 0.04, 5.9, [0.58, 0.39, 0.24]);
      box(x + i, 3.48, z + 18, 0.21, 0.03, 0.21, [1, 0.94, 0.72]);
    }
    for (const sign of [-1, 1]) {
      box(x + sign * 2, 0, z + 14.06, 0.12, 3.56, 0.13, trim);
      box(x + sign * 0.16, 0, z + 14.06, 0.08, 3.56, 0.13, trim);
      box(x + sign * 0.32, 0.8, z + 14.21, 0.05, 1.32, 0.05, stone);
      for (let j = 0; j < 4; j++) {
        box(x + sign * 4.7, 0, z + 15 + j * 1.22, 0.17, 0.73, 0.17, trim);
        box(x + sign * 4.7, 0.61, z + 15 + j * 1.22, 0.18, 0.064, 0.18, stone);
      }
      box(x + sign * 6.6, 0, z + 18, 0.36, 3.6, 0.36, trim);
      box(x + sign * 14, 0.0, z + 21, 13, 0.55, 4, stone);
      box(x + sign * 14, 0.55, z + 21, 12.7, 0.58, 3.7, plant);
      for (const i of [11, 17]) trees.push([x + sign * i, z + 21, 6 + random() * 4]);
      for (let i = 0; i < 5; i++) box(x + sign * (5 + i * 2.5), 0, z + 10, 0.28, 4, 0.34, stone);
    }
  }
  // Boulevards, crosswalks, light poles and parked cars.
  for (const z of [-49, 49]) {
    for (let x = -95; x < 38; x += 13) {
      if (x === -4 || x === -69) continue;
      const side = Math.sign(z);
      trees.push([x, z - side * 14, 6 + random() * 7]);
      box(x, 0, z - side * 11, 0.16, 7, 0.16, trim);
      box(x, 6.92, z - side * 10, 0.26, 0.14, 2.3, trim);
      if (random() > 0.62) continue;
      box(x, 0, z - side * 8, 4.6, 0.78, 1.91, random() > 0.6 ? stone : trim);
      box(x - 0.1, 0.78, z - side * 8, 2.85, 0.6, 1.79, [0.13, 0.18, 0.21]);
      box(x - 0.1, 1.38, z - side * 8, 2.86, 0.08, 1.8, stone);
    }
    for (const x of [-98, 26]) {
      for (let i = -9; i < 10; i++) box(x, 0.008, z + i, 3, 0.01, 0.44, stone);
    }
  }
  for (let i = 0; i < 2250; i++) {
    const x = random() * 900 - 450,
      z = random() * 900 - 450;
    if (Math.abs(x + 36) > 94 || Math.abs(z) > 66) trees.push([x, z, 5 + random() * 11]);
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
