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
  // Both sides of each frosted divider need to face the camera during an orbit.
  // Bake the privacy fins into the opaque floor so they share its draw call.
  function divider(bay) {
    const angle = (bay / 80) * Math.PI * 2;
    const c = Math.cos(angle), s = -Math.sin(angle);
    const j = pos.length / 3;
    for (const side of [1, -1]) {
      for (const depth of [0, 1]) {
        const inset = 0.18 + 2.26 * depth;
        for (const height of [0, 1]) {
          pos.push((22.6 - inset) * c, height * 1.89 + .045, (14.7 - inset) * s);
          normal.push(-s * side, 0, c * side);
          uv.push(depth, 5);
        }
      }
    }
    indices.push(j, j+1, j+2, j+2, j+1, j+3, j+4, j+6, j+5, j+6, j+7, j+5);
  }
  const lip = name === 'Floor' ? 0.034 : 0;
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
    for (let bay = 0; bay < 80; bay += 8) divider(bay);
    if (lip) {
      strip(2, 0.085, 1.107, 0.165, 1.107);
      strip(2, 0.165, 1.107, 0.165, 1.047);
      strip(2, 0.165, 1.047, 0.085, 1.047);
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
floor('Floor', 120);
floor('Distant', 64);
floor('Guard', 80);
floor('Roof', 96, true);

// One small terrace grouping, in metres. Local +Z faces the rail.
// Pack the finish into the existing UV stream, keeping a single material.
function terrace(distant) {
  const pos = [], normals = [], uv = [], indices = [];
  function add(part, finish, x, y, z, tilt = 0) {
    part.rotateX(tilt).translate(x, y, z);
    const offset = pos.length / 3;
    pos.push(...part.attributes.position.array);
    normals.push(...part.attributes.normal.array);
    for (let i = 0; i < part.attributes.position.count; i++) {
      uv.push(0, finish);
      if (!part.index) indices.push(offset + i);
    }
    if (part.index) for (const j of part.index.array) indices.push(offset + j);
  }
  if (distant) {
    add(new THREE.OctahedronGeometry(.42).scale(1,1.65,1), 7, -.7,.62,0);
    add(new THREE.BoxGeometry(.64,.54,.45), 8, .19,.53,0);
  } else {
    add(new THREE.CylinderGeometry(.27,.19,.48,8), 6, -.7,.24,0);
    for (const [x,y,z,scale] of [[-.7,.83,0,.34],[-.54,.66,.11,.23],[-.84,.68,-.09,.25]]) {
      add(new THREE.IcosahedronGeometry(scale).scale(1,1.35,1), 7, x,y,z);
    }
    add(new THREE.BoxGeometry(.64,.13,.58), 8, .19,.40,0);
    add(new THREE.BoxGeometry(.64,.54,.10), 8, .19,.66,-.29,-.19);
    for (const x of [-.08,.46]) {
      for (const z of [-.21,.21]) add(new THREE.BoxGeometry(.032,.35,.032), 6, x,.175,z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = distant ? 'TerraceDistant' : 'Terrace';
  model.add(mesh);
}
terrace(false);
terrace(true);
// Three's exporter uses the browser FileReader interface to pack GLB chunks.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const bytes = await new GLTFExporter().parseAsync(model, { binary: true });
await writeFile('public/models/absolute-world/floor.glb', new Uint8Array(bytes));
