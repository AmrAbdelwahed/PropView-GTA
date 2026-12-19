import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync } from 'node:fs';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { makeFixture } from './tiles.mjs';
import { checkBalcony } from './balcony.mjs';
import { checkTower } from './tower.mjs';

const out = process.env.RENDER_OUTPUT;
if (out) mkdirSync(out, { recursive:true });
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (existsSync(chrome) ? chrome : undefined),
  args: ['--enable-unsafe-swiftshader']
});
const errors = [];
try {
  for (const tiles of [true, false]) {
    const outDir = 'node_modules/.cache/propview/' + (tiles ? 'tiles' : 'preview');
    const config = {configFile:false, base:'/PropView-GTA/', envFile:false, logLevel:'error',
      define:{ 'import.meta.env.VITE_GOOGLE_MAPS_3D_TILES_KEY':JSON.stringify(tiles ? 'fixture' : '') },
      build:{outDir,emptyOutDir:true},preview:{host:'127.0.0.1',port:0}};
    await build(config);
    const server = await preview(config);
    const url = server.resolvedUrls.local[0];
    const page = await browser.newPage({viewport:{width:1200,height:750}});
    try {
      const fixture = await makeFixture(page);
      // Count frames at the WebGL boundary without exposing any app internals.
      await page.addInitScript(() => {
        const gl = WebGL2RenderingContext.prototype;
        const clear = gl.clear;
        window.draws = 0;
        gl.clear = function (...args) {
          window.draws++;
          return clear.apply(this, args);
        };
      });
      const media = [];
      let fail = false;
      let fixtureSession = false;
      page.on('pageerror', err => { errors.push(err.message); console.error(err.message); });
      page.on('console', msg => {
        if (msg.type()==='error' && !msg.text().includes('Failed to load resource')) {
          if (fail && /503/.test(msg.text())) return;
          errors.push(msg.text()); console.error(msg.text().slice(0,600));
        }
      });
      await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.hostname === 'tile.googleapis.com') {
          if (u.pathname.endsWith('fixture.gltf')) {
            fixtureSession = u.searchParams.get('key') === 'fixture' && u.searchParams.get('session') === 'local';
          }
          if (fail) return route.fulfill({status:503, json:{}});
          return route.fulfill({json:u.pathname.endsWith('root.json') ? fixture.root : fixture.gltf});
        }
        if (u.hostname !== '127.0.0.1') return route.abort();
        if (u.pathname.includes('/media/')) media.push(u.pathname);
        return route.continue();
      });
      const click = selector => page.locator(selector).click({timeout:10000});
      const status = state => page.waitForSelector('#scene-status[data-state="'+state+'"]', {timeout:15000});
      const draws = () => page.evaluate(() => window.draws);
      const snapshot = async name => {
        if (out) await page.screenshot({path:out+'/'+name+'.png'});
      };
      await page.goto(url+'?admin=1');
      await status(tiles ? 'live' : 'preview');
      await page.waitForFunction(() => window.draws > 0);
      await snapshot(tiles ? 'test-tiles' : 'test-preview');
      assert.deepEqual(media, [], 'No media before a listing is selected');
      assert.equal(await page.isVisible('#tiles-attribution'), tiles);
      console.log(tiles ? 'Tiles' : 'Generated preview', 'ready with zero upfront media requests');
      if (tiles) {
        assert.ok(fixtureSession, 'Child requests must use the test session');
        assert.match(await page.textContent('#tiles-attribution'), /Local test scene/);
        await page.waitForTimeout(500);
        const still = await draws();
        await page.waitForTimeout(650);
        assert.equal(await draws(), still, 'Static map must stop drawing');
        await click('#cam-aerial');
        await status('refining');
        await status('live');
        assert.ok(await draws() > still);
        await click('#cam-window');
        await status('refining');
        await status('live');
        await page.mouse.move(740,320);
        await page.mouse.down();
        await page.mouse.move(820,340,{steps:4});
        await page.mouse.up();
        await status('live');
        console.log('Idle, camera transitions and pointer navigation passed');
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      for (const mode of ['day','night','golden']) {
        const previous = await draws();
        await click('#preset-'+mode);
        await page.waitForFunction(n => window.draws > n, previous);
        assert.ok(await page.isVisible('#preset-'+mode+'.is-active'));
        if (tiles) await snapshot('lighting-'+mode);
      }
      await page.focus('#season-winter');
      await page.keyboard.press('Enter');
      assert.match(await page.textContent('#solar-clock-readout'),/Winter/);
      for (const width of [820,390]) {
        await page.setViewportSize({width,height:844});
        await page.waitForFunction(w => document.querySelector('canvas').clientWidth === w, width);
        await snapshot('screen-'+width+'-'+tiles);
        assert.ok(await page.evaluate(() =>
          [...document.querySelectorAll('.hud-bottombar button, #time-slider, #scene-status')].every(el => {
            const r = el.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
          })), 'Controls fit screen at '+width);
      }
      await page.setViewportSize({width:1200,height:800});
      await click('#rail-absolute-world-south');
      await page.waitForSelector('#unit-btn-sq1-2409');
      await page.waitForFunction(() => document.querySelector('#walkthrough-video').readyState >= 1);
      assert.ok(media.some(x=>x.endsWith('gta-sq1-walkthrough.mp4')));
      assert.ok(!media.some(x=>x.includes('reel')));
      await click('#unit-btn-sq1-2409');
      await click('#tab-reel');
      await page.waitForFunction(() => document.querySelector('#reel-video').readyState >= 1);
      assert.ok(media.some(x=>x.includes('reel')));
      await click('#tab-photos');
      assert.ok(await page.locator('.photo-thumb-btn').count() > 0);
      await click('#btn-close-drawer');
      await click('#region-dubai');
      await status('preview');
      await page.waitForFunction(() => document.querySelector('#project-title').textContent.includes('Dubai'));
      if (tiles) {
        await click('#region-gta');
      } else {
        await click('#btn-open-studio');
        await click('#btn-fill-sq1-sample');
        await page.fill('#studio-lat', '43.593912');
        assert.match(await page.textContent('#studio-3d-pose-readout'), /43\.593912/);
        await click('#btn-generate-preview');
        await page.waitForSelector('[id^=unit-btn-custom].is-active');
        await click('#btn-close-drawer');
      }
      await status(tiles ? 'live' : 'preview');
      await page.waitForSelector('#rail-absolute-world-south');
      console.log('Lighting, keyboard, responsive controls, media and region changes passed');
      await checkBalcony({ page, url, tiles, media, snapshot, click, draws });
      await checkTower({ page, url, tiles, snapshot, click, draws });
      if (tiles) {
        fail = true;
        await page.goto(url+'?tour=sq1-3804&view=building');
        await page.waitForSelector('#balcony-viewer[data-map=preview] #tower-tools:not([hidden])');
        assert.ok(!await page.isVisible('#tiles-attribution'));
        await click('[data-tower-view=street]');
        await page.keyboard.press('Escape');
        assert.ok(await page.isVisible('#open-tower'));
        await page.goto(url+'?admin=1');
        await status('preview');
        assert.match(await page.textContent('#scene-status'),/unavailable/);
        assert.match(await page.textContent('#studio-3d-pose-readout'),/Generated preview/);
        assert.ok(!await page.isVisible('#tiles-attribution'));
        await page.waitForFunction(() => window.draws > 0);
        console.log('HTTP 503 fallback and Studio status passed');
      } else {
        await page.goto(url+'?mls=unbranded&tour=tor-4602');
        await page.waitForSelector('#unit-btn-tor-4602.is-active');
        assert.ok(!await page.isVisible('#tab-reel'));
        assert.ok(!await page.isVisible('#btn-open-studio'));
        console.log('Unbranded deep link passed');
      }
    } finally {
      await page.close();
      await server.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(errors, []);
