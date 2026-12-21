import { test } from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import assert from 'node:assert/strict';
import { Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { computeSuiteViewPose, computeGtaSunVectorEnu } from '../src/scene/google3dTilesAdapter.js';
import { Google3DTilesLayer } from '../src/scene/google3dTilesLayer.js';
import { south, twin, slabY, rotation, maskTowers } from '../src/scene/absolute/site.js';
import { sunlight } from '../src/listings/sun.js';

test('Residential sun path follows Toronto daylight, orientation and season', () => {
  const home = { lat:43.5686877, lng:-79.7442055, exposure:'SW' };
  for (const winter of [false,true]) {
    const dawn = sunlight(home,winter,0), noon = sunlight(home,winter,.5), dusk = sunlight(home,winter,1);
    assert.ok(dawn.elevation < .001 && dusk.elevation < .001);
    assert.ok(dawn.azimuth < 180 && dusk.azimuth > 180);
    assert.equal(noon.bearing,'S');
    assert.ok(Math.abs(noon.elevation - (winter ? 23 : 70)) < .5);
    assert.equal(noon.rear,true);
    assert.equal(sunlight({...home,exposure:'N'},winter,.5).rear,false);
    assert.equal(sunlight({},winter,.5).rear,null);
    assert.equal(dawn.time.endsWith(winter ? 'am EST' : 'am EDT'),true);
    assert.equal(dusk.time.endsWith(winter ? 'pm EST' : 'pm EDT'),true);
  }
});

const presets = pose => Google3DTilesLayer.prototype.getCameraPresetsForPose(pose);

test('Absolute World uses the survey origin, geoid and west/up/north axes', async () => {
  const manifest = JSON.parse(await readFile('public/data/gta_manifest.json','utf8'));
  const listing = manifest.buildings.find(b=>b.id==='absolute-world-south');
  for (const key in south) assert.equal(listing[key],south[key]);
  assert.ok(twin.distanceTo(new Vector3(44.10,.87,49.36))<.01);
  const layer = Object.create(Google3DTilesLayer.prototype);
  layer.tiles = {};
  layer.reorientationPlugin = {};
  layer.setLocationPose(computeSuiteViewPose(listing));
  assert.ok(Math.abs(layer.reorientationPlugin.height - 107.12)<.01);
  assert.ok(Math.abs(slabY(57)+143.50-314.56)<.25);
  assert.ok(Math.abs(slabY(51,false)+143.50-297.04)<.25);
  for (const isSouth of [true,false]) {
    for (let n=2;n<=(isSouth?56:50);n++) {
      const rise = slabY(n+1,isSouth)-slabY(n,isSouth);
      assert.ok(rise>2.9 && rise<3.8);
      const turn = rotation(n+1,isSouth)-rotation(n,isSouth);
      assert.ok(isSouth ? turn<0 : turn===4);
    }
  }
});

test('tile clipping chains and restores the existing LOD fade shader', () => {
  const material = new MeshBasicMaterial();
  const previous = shader=>{shader.uniforms.fadeIn={value:.75};};
  material.onBeforeCompile = previous;
  const undo = maskTowers(material);
  const shader = {vertexShader:'#include <project_vertex>',fragmentShader:'#include <clipping_planes_fragment>',uniforms:{}};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.fadeIn.value,.75);
  assert.ok(shader.uniforms.twinOrigin.value.equals(twin));
  assert.match(shader.fragmentShader,/discard/);
  undo();
  assert.equal(material.onBeforeCompile,previous);
});

test('Absolute World floor modules match at both detail levels and fit the asset budget', async () => {
  const dir = new URL('../public/models/absolute-world/',import.meta.url);
  const assets = ['floor.glb','canopy.webp','sky.webp'];
  const files = await Promise.all(assets.map(name=>stat(new URL(name,dir))));
  assert.ok(files.reduce((sum,file)=>sum+file.size,0)<450000);
  const data = await readFile(new URL('floor.glb',dir));
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
  const mesh = name=>scene.getObjectByName(name).geometry;
  const floor = mesh('Floor'), distant = mesh('Distant');
  assert.ok(distant.index.count < floor.index.count/2);
  assert.ok(floor.boundingBox.equals(distant.boundingBox));
  assert.ok(mesh('Guard').boundingBox.max.y > 1);
  assert.ok(mesh('Roof').boundingBox.max.y > 6);
  const terrace = mesh('Terrace'), distantTerrace = mesh('TerraceDistant');
  assert.ok(distantTerrace.index.count <= terrace.index.count / 5);
  assert.ok(terrace.boundingBox.min.y >= 0 && terrace.boundingBox.max.y < 1.5);
  for (const part of [floor,distant,mesh('Guard'),mesh('Roof'),terrace,distantTerrace]) {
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

test('tower detail budgets the full viewport and stays stable during drags', () => {
  const layer = Object.create(Google3DTilesLayer.prototype);
  Object.assign(layer, { tiles: {}, overlay: {}, _resVec: { x: 1280, y: 800 } });
  layer.setMoving(true);
  const desktop = layer.tiles.errorTarget;
  assert.ok(desktop > 14 && desktop < 15);
  layer.setMoving(false);
  assert.equal(layer.tiles.errorTarget, desktop);
  layer._resVec = { x: 2560, y: 1600 };
  layer.setMoving(false);
  assert.equal(layer.tiles.errorTarget, 2 * desktop);
  layer._resVec = { x: 360, y: 800 };
  layer.setMoving(false);
  assert.equal(layer.tiles.errorTarget, 8);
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
