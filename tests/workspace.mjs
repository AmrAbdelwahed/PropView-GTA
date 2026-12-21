import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync } from 'node:fs';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { local, config as localConfig } from '../scripts/local-listings.mjs';
import { credentials, emailLink } from './localSupabase.mjs';
import { checkResidential } from './residential.mjs';
import { checkImport } from './import-browser.mjs';

const out = process.env.RENDER_OUTPUT;
if (out) mkdirSync(out, { recursive: true });
const config = {
  ...localConfig,
  define: {
    ...localConfig.define,
    'import.meta.env.VITE_GOOGLE_AUTH_ENABLED': '"true"',
    'import.meta.env.VITE_TEAM_EMAIL_ONLY': '"true"',
    'import.meta.env.VITE_GOOGLE_MAPS_3D_TILES_KEY': '"fixture"',
  },
  logLevel: 'error',
  build: { outDir: 'node_modules/.cache/propview/workspace', emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
};
await build(config);
const server = await preview(config);
const url = server.resolvedUrls.local[0];
let browser;
try {
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || (existsSync(chrome) ? chrome : undefined),
    args: ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  async function fresh() {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/*', (route) =>
      new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
    );
    page.setDefaultTimeout(10000);
    return page;
  }
  const p = await fresh();
  const go = (label) => p.getByRole('button', { name: label, exact: true }).click();
  const shot = async (page, label) => {
    if (out) await page.screenshot({ path: out + '/workspace-' + label + '.png' });
    assert.ok(await page.evaluate(() => document.querySelector('#workspace').scrollWidth <= innerWidth));
  };
  const account = credentials();
  const fillLogin = async () => {
    await p.fill('[name=email]', account.email);
    await p.fill('[name=password]', account.password);
  };
  await p.goto(url);
  await go('My listings');
  await p.waitForSelector('#google-login');
  for (const selector of ['#sign-out', '#auth-submit', '#switch-auth', '#reset', '[name=email]', '[name=password]'])
    assert.ok(!(await p.isVisible(selector)), selector);
  await shot(p, 'login');
  await p.setViewportSize({ width: 375, height: 812 });
  await shot(p, 'mobile-login');
  await go('Team email sign-in');
  assert.ok(await p.isVisible('#team-note'));
  assert.ok(await p.locator('[name=email]').evaluate((el) => el === document.activeElement));
  await shot(p, 'mobile-team');
  await go('Back to Google sign-in');
  assert.ok(await p.locator('#google-login').evaluate((el) => el === document.activeElement));
  await p.setViewportSize({ width: 1280, height: 800 });
  const authorize = local.url + '/auth/v1/authorize';
  let destination;
  await p.route(authorize + '**', async (route) => {
    destination = new URL(route.request().url());
    await route.fulfill({ status: 302, headers: { location: url + '?workspace=1#error=access_denied' } });
  });
  assert.ok(await p.locator('#google-login img').evaluate((img) => img.naturalWidth > 0));
  await go('Sign in with Google');
  await p.getByText(/Sign-in was canceled/).waitFor();
  assert.equal(destination.searchParams.get('provider'), 'google');
  assert.equal(destination.searchParams.get('redirect_to'), url + '?workspace=1');
  assert.ok(destination.searchParams.has('code_challenge'));
  assert.equal(p.url(), url + '?workspace=1');
  await p.unroute(authorize + '**');
  await go('Team email sign-in');
  await go('Create an account');
  assert.ok(!(await p.isVisible('#google-login')) && (await p.isVisible('#team-note')));
  await fillLogin();
  await go('Create account');
  await p.getByText(/Check your email and confirm/).waitFor();
  assert.ok(!(await p.isVisible('#listings')));
  await p.goto(await emailLink(account.email, 'signup'));
  await go('+ New listing');
  console.log('Google redirect and cancellation fixture, real local SMTP signup and confirmation passed');
  await p.fill('[name=title]', '60 Absolute Avenue, Suite 3804');
  await p.fill('[name=price]', '$629,900');
  await p.selectOption('[name=corridor]', 'absolute-world');
  await p.fill('[name=floor]', '38');
  await p.selectOption('[name=exposure]', 'SE');
  await p.fill('textarea[name=description]', 'Corner suite with wraparound balcony.');
  await p.setViewportSize({ width: 768, height: 960 });
  await shot(p, 'editor');
  await p.setInputFiles('[name=photo]', 'public/media/photos/gta-sq1-entry.jpg');
  await p.setInputFiles('[name=plan]', 'public/media/floorplans/gta-sq1-plan.jpg');
  await p.setInputFiles('[name=balcony]', 'public/media/photos/gta-sq1-window.jpg');
  await p.setInputFiles('[name=video]', 'public/media/walkthroughs/gta-sq1-walkthrough.mp4');
  await go('Save draft');
  await p.waitForSelector('a[href*="?draft="]');
  await p.reload();
  await p.waitForSelector('a[href*="?draft="]');
  await go('Edit');
  await p.fill('[name=price]', '$625,000');
  await go('Save draft');
  await p
    .getByText(/625,000/)
    .first()
    .waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await shot(p, 'draft');
  const other = await fresh();
  const draftLink = await p.locator('#listing-rows a').getAttribute('href');
  await other.goto(draftLink);
  await other.getByText(/Sign in with the listing owner/).waitFor();
  await other.close();
  await go('Publish');
  await p.locator('#confirm-action').click();
  await p.waitForSelector('a[href*="?tour="]');
  await shot(p, 'published');
  const link = await p.locator('#listing-rows a').getAttribute('href');
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await go('Copy unbranded link');
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), link + '&mls=unbranded');
  console.log('Registration, private draft, edit, media upload, reload, publish and clipboard passed');
  const guest = await fresh();
  await guest.goto(link + '&mls=unbranded');
  await guest.waitForSelector('.tour-media img');
  assert.equal(await guest.locator('.tour-media figure').count(), 4);
  assert.ok(!(await guest.locator('body').innerText()).includes('PropView'));
  assert.equal(await guest.locator('canvas').count(), 0);
  await guest.waitForFunction(() => document.querySelector('.tour-media img').naturalWidth > 0);
  await guest.setViewportSize({ width: 390, height: 844 });
  await shot(guest, 'buyer');
  await guest.getByText('View tower', { exact: true }).filter({ visible: true }).click();
  await guest.waitForSelector('#tower-tools:not([hidden])', { timeout: 20000 });
  await guest.click('#back-to-listing');
  await guest.waitForSelector('.tour-media img');
  await guest.goto(link);
  await guest.waitForSelector('.tour-sheet');
  assert.match(await guest.locator('body').innerText(), /PropView GTA/);
  const basic = await fresh();
  await basic.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.includes('webgl') ? null : get.call(this, kind, ...args);
    };
  });
  await basic.goto(link + '&view=explore');
  await basic.getByText(/3D could not start on this device/).waitFor();
  await basic.waitForSelector('.tour-media img');
  await basic.close();
  console.log('Anonymous branded and unbranded links, media and on-demand 3D passed');
  await go('Sign out');
  await go('Team email sign-in');
  await p.waitForSelector('#auth-submit');
  await fillLogin();
  await go('Sign in');
  await go('Unpublish');
  await p.locator('#confirm-action').click();
  await p.waitForSelector('a[href*="?draft="]');
  await guest.reload();
  await guest.getByText(/tour is unavailable/).waitFor();
  await go('Archive');
  await go('Restore');
  await go('Archive');
  await go('Delete');
  await p.locator('#confirm-action').click();
  await p.waitForSelector('#empty-list');
  await p.reload();
  await p.waitForSelector('#empty-list');
  await go('Sign out');
  await go('Team email sign-in');
  await go('Forgot password?');
  assert.ok(!(await p.isVisible('#google-login')));
  await p.fill('[name=email]', account.email);
  await go('Send reset link');
  await p.getByText(/check your inbox/).waitFor();
  await p.goto(await emailLink(account.email, 'recovery'));
  await p.getByRole('button', { name: 'Set new password' }).waitFor();
  account.password = credentials().password;
  await p.fill('[name=password]', account.password);
  await go('Set new password');
  await p.waitForSelector('#empty-list');
  await go('Sign out');
  await go('Team email sign-in');
  await p.waitForSelector('#auth-submit');
  await fillLogin();
  await go('Sign in');
  await p.waitForSelector('#empty-list');
  console.log('Local recovery email, password change and new login passed');
  await checkResidential({p,go,fresh,shot});
  await checkImport({p,go,fresh,shot});
  assert.deepEqual(errors, []);
  console.log('Sign-out, sign-in, revoked links, archive, restore and deletion passed');
} finally {
  await browser?.close();
  await server.close();
}
