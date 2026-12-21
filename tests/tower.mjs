import assert from 'node:assert/strict';
import { makeFixture } from './tiles.mjs';

export async function checkTower({ page, url, tiles, snapshot, click, draws }) {
  const ready = () => page.waitForSelector('#tower-tools:not([hidden])', { timeout: 15000 });
  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  const modelFiles = () => requests.filter((path) => path.includes('/models/absolute-world/'));
  const view = (name) => click('[data-tower-view="' + name + '"]');
  const mode = (name) => click('[data-balcony-mode="' + name + '"]');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url + '?tour=tor-4602&view=building');
  await page.waitForSelector('#unit-btn-tor-4602');
  assert.equal(await page.isVisible('#open-tower'), false);
  assert.equal(await page.isVisible('#balcony-viewer'), false);
  assert.deepEqual(modelFiles(), []);
  requests.length = 0;
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    window.measure = { calls: 0, triangles: 0 };
    for (const name of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) {
      const original = gl[name];
      gl[name] = function (...args) {
        window.measure.calls++;
        const count = name.includes('Arrays') ? args[2] : args[1];
        window.measure.triangles += (count * (name.includes('Instanced') ? args.at(-1) : 1)) / 3;
        return original.apply(this, args);
      };
    }
  });
  const measure = async (key) => {
    const before = await draws();
    await page.evaluate(() => {
      window.measure = { calls: 0, triangles: 0 };
    });
    await page.keyboard.press(key);
    await page.waitForFunction((n) => window.draws > n, before);
    await page.waitForTimeout(150);
    const result = await page.evaluate(() => window.measure);
    assert.ok(result.calls > 0 && result.calls <= 12, JSON.stringify(result));
    assert.ok(result.triangles > 10000 && result.triangles < 145000, JSON.stringify(result));
    return result;
  };
  await page.goto(url + '?tour=sq1-3804&view=building');
  await ready();
  if (tiles) await page.waitForSelector('#scene-status[data-state=live]');
  assert.equal(modelFiles().length, tiles ? 2 : 3);
  assert.ok(!requests.some((path) => path.endsWith('.mp4')));
  assert.equal(requests.filter((path) => path.endsWith('root.json')).length, tiles ? 1 : 0);
  assert.equal(await page.isVisible('#map-info'), tiles);
  assert.match(await page.textContent('#balcony-source'), tiles ? /PropView/ : /Illustrative model/);
  if (tiles) assert.match(await page.innerText('#tiles-attribution'), /Google Maps · Local test scene/);
  await snapshot(tiles ? 'hybrid' : 'twins');
  const cropRoof = () => page.screenshot({ clip: { x: 430, y: 110, width: 570, height: 325 } });
  const masked = tiles && (await cropRoof());
  await page.waitForTimeout(400);
  const still = await draws();
  await page.waitForTimeout(450);
  assert.equal(await draws(), still, 'Tower must sleep while idle');
  const overview = await measure('ArrowRight');
  await view('facade');
  await page.waitForTimeout(250);
  await snapshot(tiles ? 'hybrid-facade' : 'facade');
  const near = await measure('+');
  assert.ok(near.triangles < overview.triangles, 'Close view should cull offscreen floors');
  assert.ok(near.triangles < 105000, 'Close view should stay within the façade budget');
  console.log('Tower draw calls and triangles per interaction', { overview, near });
  await view('street');
  await snapshot(tiles ? 'hybrid-street' : 'street');
  const prior = await draws();
  await page.mouse.move(620, 415);
  await page.mouse.down();
  await page.mouse.move(760, 440, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction((n) => window.draws > n, prior);
  await view('towers');
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  for (const [width, height] of [
    [820, 1024],
    [390, 844],
    [320, 640],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    const fits = await page.evaluate(() =>
      [...document.querySelectorAll('#balcony-viewer button')]
        .filter((b) => b.offsetWidth)
        .every((b) => {
          const bounds = b.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight;
        }),
    );
    assert.ok(fits, 'Controls must fit ' + width + 'x' + height);
    await snapshot((tiles ? 'hybrid-' : 'twins-') + width);
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.setViewportSize({width: 1280, height: 800});
  await page.waitForTimeout(450);
  const start = await draws();
  await view('facade');
  await page.waitForFunction(n => window.draws >= n + 2, start);
  await page.waitForTimeout(1100);
  const end = await draws();
  await page.waitForTimeout(400);
  assert.equal(await draws(), end, 'A camera flight must finish and return to idle');
  await view('street');
  await page.keyboard.press('Home');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mode('actual');
  await page.waitForSelector('#capture-tools');
  await mode('explore');
  if (tiles) await page.waitForSelector('#tiles-attribution:not([hidden])');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'open-tower');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('#unit-btn-sq1-2409');
  await click('#open-tower');
  await ready();
  // Input queues a WebGL draw. Wait for it and the following paint before
  // comparing pixels, including on software-rendered Chrome.
  const afterDraw = async before => {
    await page.waitForFunction((n) => window.draws > n, before);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const beforeFacade = await draws();
  await view('facade');
  await afterDraw(beforeFacade);
  // The first frame after a shadow pass must align the slabs and railings
  // exactly as they appear when returning to the same view after culling.
  const crop = () => page.screenshot({ clip: { x: 42, y: 190, width: 300, height: 500 } });
  await snapshot(tiles ? 'hybrid-2409' : 'suite-2409');
  const first = await crop();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x ? [{ x, y: 420 }] : [],
    });
  const beforeTouch = await draws();
  await touch('touchStart', 130);
  await touch('touchMove', 230);
  await touch('touchEnd');
  await afterDraw(beforeTouch);
  await cdp.detach();
  assert.ok(!first.equals(await crop()), 'Touch orbit should change the model view');
  const beforeReset = await draws();
  await page.keyboard.press('Home');
  await afterDraw(beforeReset);
  assert.ok(first.equals(await crop()), 'Reset should reproduce the first façade frame');
  assert.ok(await page.isDisabled('[data-balcony-mode="actual"]'));
  await click('#back-to-listing');
  if (tiles) {
    await page.route('**/floor.glb', (route) => route.fulfill({ status: 404, body: '' }), { times: 1 });
    await click('#open-tower');
    await page.waitForSelector('#retry-tower');
    await click('#retry-tower');
    await ready();
    await mode('sun');
    await page.waitForSelector('#time-slider');
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(
      '**/floor.glb',
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    const started = page.waitForRequest('**/floor.glb');
    await mode('building');
    await started;
    await mode('explore');
    release();
    await page.waitForTimeout(650);
    assert.equal(await page.isVisible('#tower-tools'), false);
    assert.ok(await page.isVisible('#cam-aerial'));
    assert.equal(
      requests.filter((path) => path.endsWith('root.json')).length,
      1,
      'Map session should be reused',
    );
    // Repeat against an independently rendered control, without either
    // placeholder. The roofs and neighbouring buildings should be identical.
    const control = await makeFixture(page, false);
    await page.route('**/fixture.gltf*', (route) => route.fulfill({ json: control.gltf }), { times: 1 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url + '?tour=sq1-3804&view=building');
    await ready();
    await page.waitForSelector('#scene-status[data-state=live]');
    assert.ok(masked.equals(await cropRoof()), 'Original tile geometry should not leak through the towers');
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('Tower routing, idle, zoom, orbit, layout, switching and cleanup passed');
}
