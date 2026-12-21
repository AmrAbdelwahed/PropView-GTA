// A small, deterministic, unlit glTF neighborhood. No provider imagery or API calls.
import { Matrix4, Vector3, MathUtils } from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer/three';

export async function makeFixture(page, includeTwins = true, residentialOrigin) {
  const origin = residentialOrigin ?? [43.5944921,-79.6351685,107.12];
  const map = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#b7b9bb';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 16; j++) {
        const x = i * 32, y = j * 32;
        ctx.fillStyle = '#394655';
        ctx.fillRect(x + 1, y, 31, 28);
        ctx.fillStyle = ['#839cab', '#7293a8', '#a9b5bb', '#587487'][((i * j + i + j * 17) % 7) % 4];
        ctx.fillRect(x + 2, y + 2, 28, 23);
        ctx.fillStyle = '#475966';
        ctx.fillRect(x + 15, y + 1, 1, 24);
        ctx.fillRect(x, y + 28, 32, 1);
      }
    }
    return canvas.toDataURL();
  });
  const points = [], uv = [];
  let seed = 123;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function quad(a, b, c, d, u, v) {
    points.push(...a, ...b, ...c, ...c, ...d, ...a);
    uv.push(0,0, u,0, u,v, u,v, 0,v, 0,0);
  }
  // Slightly uneven triangulated facades expose face-dependent shader artifacts.
  function tower(x, z, h, w, angle) {
    const corner = (i, j) => new Vector3(i*w, 0, j*w)
      .applyAxisAngle(new Vector3(0, 1, 0), angle).add(new Vector3(x, 0, z));
    const corners = [corner(-1,-1), corner(1,-1), corner(1,1), corner(-1,1)];
    const n = Math.ceil(h / 24);
    for (let side = 0; side < 4; side++) {
      const row = j => [0, .5, 1].map(t => {
        const p = corners[side].clone().lerp(corners[(side+1)%4], t);
        if (t === .5) { p.x += 4 * random() - 2; p.z += 4 * random() - 2; }
        return [p.x, h*j/n, p.z];
      });
      let prev = row(0);
      for (let j = 1; j <= n; j++) {
        const next = row(j);
        for (let i=0; i<2; i++) quad(prev[i], prev[i+1], next[i+1], next[i], Math.round(w/3)/16, .4375);
        prev = next;
      }
    }
    quad(...corners.map(p => [p.x, h, p.z]), 0, 0);
  }
  // A residential block at the test address makes orbit and zoom observable.
  if (residentialOrigin) {
    for (let row=-3;row<=3;row++) for (let col=-5;col<=5;col++) {
      const x = col*21, z = row*36;
      tower(x,z,6 + random()*4,5.8,.15);
    }
  }
  for (let i=0; i<66; i++) tower(-550-random()*1700, random()*1550-775, 65+random()*200, 18+random()*20, random());
  tower(-315, -103, 219, 24, .4);
  tower(-405, 86, 194, 30, -.35);
  tower(-478, -14, 124, 25, .25);
  tower(-155,165,98,17,.2);
  if (includeTwins) {
    // Deliberately taller than the detailed models. Either rectangle
    // showing through the glass or above a crown indicates mask leakage.
    tower(0,0,185,16,0);
    tower(44.098,49.365,166,16,0);
  }
  quad([-4000,0,-3000],[-4000,0,3000],[1000,0,3000],[1000,0,-3000],0,0);
  const data = new Float32Array([...points, ...uv]);
  const gltf = {
    asset: {version:'2.0', copyright:'Local test scene'},
    extensionsUsed:['KHR_materials_unlit'],
    scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
    buffers:[{byteLength:data.byteLength,uri:'data:application/octet-stream;base64,'+Buffer.from(data.buffer).toString('base64')}],
    bufferViews:[{buffer:0, byteLength:points.length*4},{buffer:0, byteOffset:points.length*4, byteLength:uv.length*4}],
    accessors:[{bufferView:0, componentType:5126, count:points.length/3,type:'VEC3',min:[-4000,0,-3000],max:[1000,300,3000]},
      {bufferView:1,componentType:5126,count:uv.length/2,type:'VEC2'}],
    materials:[{doubleSided:true,extensions:{KHR_materials_unlit:{}},pbrMetallicRoughness:{baseColorTexture:{index:0}}}],
    textures:[{source:0}], images:[{uri:map}]
  };
  const transform = WGS84_ELLIPSOID.getObjectFrame(MathUtils.degToRad(origin[0]), MathUtils.degToRad(origin[1]), origin[2], 0, 0, 0, new Matrix4());
  const root = {asset:{version:'1.1',gltfUpAxis:'Z'}, geometricError:100,
    root:{transform:transform.toArray(),boundingVolume:{sphere:[0,0,0,6000]},geometricError:0,refine:'REPLACE',content:{uri:'fixture.gltf?session=local'}}};
  return {root,gltf};
}
