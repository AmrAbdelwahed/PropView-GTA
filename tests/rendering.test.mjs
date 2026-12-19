import { test } from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import assert from 'node:assert/strict';
import { Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { computeSuiteViewPose, computeGtaSunVectorEnu } from '../src/scene/google3dTilesAdapter.js';
import { Google3DTilesLayer } from '../src/scene/google3dTilesLayer.js';

const presets = pose => Google3DTilesLayer.prototype.getCameraPresetsForPose(pose);

test('Absolute World floor modules match at both detail levels and fit the asset budget', async () => {
  const dir = new URL('../public/models/absolute-world/',import.meta.url);
  const assets = ['floor.glb','canopy.webp','sky.webp'];
  const files = await Promise.all(assets.map(name=>stat(new URL(name,dir))));
  assert.ok(files.reduce((sum,file)=>sum+file.size,0)<500000);
  const data = await readFile(new URL('floor.glb',dir));
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
  const mesh = name=>scene.getObjectByName(name).geometry;
  const floor = mesh('Floor'), distant = mesh('Distant');
  assert.ok(distant.index.count < floor.index.count/2);
  assert.ok(floor.boundingBox.equals(distant.boundingBox));
  assert.ok(mesh('Guard').boundingBox.max.y > 1);
  assert.ok(mesh('Roof').boundingBox.max.y > 6);
  for (const part of [floor,distant,mesh('Guard'),mesh('Roof')]) {
    for (const attribute of Object.values(part.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite));
    }
  }
});

test('estimated suite keeps the floor elevation and looks along the exposure', () => {
  const pose = computeSuiteViewPose({ floor: 38, exposure: 'E' });
  const { position, target } = presets(pose).window;
  assert.equal(position.y, 115.9);
  assert.ok(target.x < position.x);
  assert.equal(pose.calibrated, false);
  assert.ok(Math.abs(position.z) < 1e-6);
});

test('measured balcony uses the actual eye point, heading, pitch and field of view', () => {
  const balcony = { lat: 43.601234, lng: -79.651234, eyeHeightAGL: 88.94, bearingDeg: 90, pitchDeg: 0, fov: 55 };
  const pose = computeSuiteViewPose({ balcony });
  const { position, target } = presets(pose).window;
  assert.equal(pose.lat, balcony.lat);
  assert.equal(pose.lng, balcony.lng);
  assert.equal(pose.fov, 55);
  assert.ok(position.distanceTo(new Vector3(0, 88.94, 0)) < 1e-6);
  assert.ok(target.distanceTo(new Vector3(-100, 88.94, 0)) < 1e-6);
});

test('partial camera measurements cannot override the building coordinates', () => {
  const pose = computeSuiteViewPose({ lat: 43.59, balcony: { lat: 41, lng: -76.2, eyeHeightAGL: 60 } });
  assert.equal(pose.lat, 43.59);
  assert.equal(pose.calibrated, false);
});

for (const season of ['summer', 'winter']) {
  test(season + ' sun reaches the horizon at the sunset preset', () => {
    const noon = computeGtaSunVectorEnu(.92, season);
    assert.equal(noon.azimuthDeg, 180);
    assert.equal(noon.elevationDeg, season === 'summer' ? 70 : 23);
    assert.ok(Math.abs(computeGtaSunVectorEnu(.44, season).y) < 1e-6);
    assert.ok(computeGtaSunVectorEnu(.06, season).y < 0);
    for (let i = 0; i <= 100; i++) {
      const {x,y,z} = computeGtaSunVectorEnu(i/100, season);
      assert.ok(Math.abs(Math.hypot(x,y,z) - 1) < 1e-6);
    }
  });
}

test('motion lowers request detail and rest restores each quality target', () => {
  const layer = Object.create(Google3DTilesLayer.prototype);
  layer.tiles = {};
  for (const [compact, moving, still] of [[true,10,6],[false,6,2.5]]) {
    layer.compact = compact;
    layer.setMoving(true);
    assert.equal(layer.tiles.errorTarget, moving);
    layer.setMoving(false);
    assert.equal(layer.tiles.errorTarget, still);
  }
});

test('tile tints are reversible, leave the original shader intact and release disposed materials', () => {
  const layer = Object.create(Google3DTilesLayer.prototype);
  const mat = new MeshBasicMaterial({ color: 0xabcdee });
  const original = mat.color.clone();
  const scene = new Mesh(undefined, mat);
  Object.assign(layer, {
    materialColors: new Map(), tint: original.clone().set(0xffffff),
    invalidate() {}, tiles: { addEventListener() {} },
  });
  const compile = mat.onBeforeCompile;
  layer._bindTileEvents();
  layer._onLoadModel({scene});
  layer.setSolarGrading(.06);
  assert.ok(mat.color.r < original.r);
  layer.setSolarGrading(.92);
  assert.ok(mat.color.equals(original));
  assert.equal(mat.onBeforeCompile, compile);
  layer._onDisposeModel({scene});
  assert.equal(layer.materialColors.size, 0);
});
