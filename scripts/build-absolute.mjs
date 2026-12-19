// Generate once with Node. Dimensions in metres, Y up. Reuse the same floor
// at both towers instead of downloading over a hundred copies of its vertices.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';

const model = new THREE.Group();
const material = new THREE.MeshStandardMaterial();
function floor(name, segments, roof = false) {
  const pos = [],
    normal = [],
    uv = [],
    indices = [];
  // All profiles follow the same ellipse. UV.x runs around it, UV.y selects
  // the surface finish (0 slab, 1 glass wall, 2 metal, 3 guard, 4 louvres).
  function strip(kind, inset, y, endInset, endY) {
    const offset = pos.length / 3;
    for (let i = 0; i <= segments; i++) {
      const angle = (i * Math.PI * 2) / segments;
      const c = Math.cos(angle),
        s = -Math.sin(angle);
      const a = 22.6 - inset,
        b = 14.7 - inset;
      const n = new THREE.Vector3(c / a, 0, s / b).normalize();
      const rise = endY - y;
      n.multiplyScalar(rise);
      n.y = endInset - inset;
      n.normalize();
      pos.push(c * a, y, s * b, c * (22.6 - endInset), endY, s * (14.7 - endInset));
      normal.push(...n, ...n);
      uv.push(i / segments, kind, i / segments, kind);
      const j = offset + i * 2;
      if (i < segments) indices.push(j, j + 2, j + 3, j, j + 3, j + 1);
    }
  }
  const lip = segments > 100 ? 0.023 : 0;
  if (name === 'Guard') {
    strip(3, 0.125, 0.075, 0.125, 1.055);
  } else {
    strip(0, 4, -0.31, lip, -0.31);
    if (lip) strip(0, lip, -0.31, 0, -0.31 + lip);
    strip(0, 0, -0.31 + lip, 0, -lip);
    if (lip) strip(0, 0, -lip, lip, 0);
    strip(0, lip, 0, 4, 0);
  }
  if (roof) {
    strip(0, 4, 0, 8, 0);
    strip(4, 7, 0, 7, 5.9);
    strip(2, 6.85, 5.9, 6.85, 6.25);
    strip(0, 6.85, 6.25, 14, 6.25);
    // Cap the mechanical screen.
    const start = pos.length / 3;
    for (let i = 0; i <= segments; i++) {
      const a = (i * 2 * Math.PI) / segments;
      pos.push(8.6 * Math.cos(a), 6.25, -0.7 * Math.sin(a));
      normal.push(0, 1, 0);
      uv.push(i / segments, 0);
      if (i >= 2) indices.push(start, start + i - 1, start + i);
    }
  } else if (name !== 'Guard') {
    strip(1, 2.35, 0, 2.35, 2.76);
    strip(2, 0.085, 0, 0.085, 0.081);
    strip(2, 0.085, 1.047, 0.085, 1.107);
    if (lip) {
      strip(2, 0.085, 1.107, 0.165, 1.107);
      strip(2, 0.165, 1.107, 0.165, 1.047);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  model.add(mesh);
}
floor('Floor', 160);
floor('Distant', 80);
floor('Guard', 160);
floor('Roof', 96, true);

// Three's exporter uses the browser FileReader interface to pack GLB chunks.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const bytes = await new GLTFExporter().parseAsync(model, { binary: true });
await writeFile('public/models/absolute-world/floor.glb', new Uint8Array(bytes));
