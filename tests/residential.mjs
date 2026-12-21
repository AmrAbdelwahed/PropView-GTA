import assert from 'node:assert/strict';
import { makeFixture } from './tiles.mjs';

export async function checkResidential({ p, go, fresh, shot }) {
  const title = '3008 Britannia Rd W, Mississauga, ON L5M 6K2';
  const img = 'public/media/photos/gta-sq1-entry.jpg';
  const kitchen = 'public/media/photos/gta-sq1-mid.jpg';
  const plan = 'public/media/floorplans/gta-sq1-plan.jpg';
  const form = p.locator('#listing-form');
  const input = (key) => form.locator('[name=' + key + ']');
  await go('+ New listing');
  for (const type of ['semi', 'townhouse', 'condo-townhouse', 'condo', 'detached']) {
    await input('property_type').selectOption(type);
    assert.equal(await input('floor').isVisible(), type === 'condo');
    assert.equal(await input('corridor').isEnabled(), type === 'condo');
    assert.equal(await input('bedrooms').isVisible(), type !== 'condo');
  }
  await input('title').fill(title);
  await input('price').fill('Test listing');
  await p.route(
    'https://geolocator.api.geo.ca/**',
    (route) => route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' } }),
    { times: 1 },
  );
  await go('Find address');
  await p.getByText(/Search unavailable/).waitFor();
  await p.route('https://geolocator.api.geo.ca/**', (route) => {
    assert.equal(
      new URL(route.request().url()).searchParams.get('q'),
      '3008 Britannia Rd W, Mississauga, ON',
    );
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: [
        { name: 'Wrong intersection', category: 'Intersection', lat: 43.6, lng: -79.7 },
        {
          name: '3008 Britannia Road West, City Of Mississauga, Ontario',
          category: 'Street',
          lat: 43.5686877,
          lng: -79.7442055,
        },
      ],
    });
  });
  await go('Find address');
  await go('3008 Britannia Road West, City Of Mississauga, Ontario');
  assert.equal(await input('lat').inputValue(), '43.5686877');
  await input('title').fill(title + ' ');
  assert.equal(await input('lat').inputValue(), '');
  await go('Find address');
  await go('3008 Britannia Road West, City Of Mississauga, Ontario');
  await p.setViewportSize({ width: 375, height: 812 });
  await shot(p, 'home-form');
  await input('exposure').selectOption('SW');
  await p.locator('#contact-details summary').click();
  for (const [key, value] of Object.entries({
    bedrooms: '3 + 1',
    bathrooms: '2.5',
    parking: '0',
    area_sqft: '1800',
    lot: 'Test dimensions',
    garage: 'Attached',
    basement: 'Finished',
    description: 'Local test. Sample media only.',
    outdoor: 'Sample patio',
    neighbourhood: 'Local parks',
    agent_name: 'Demo Agent',
    brokerage: 'Demo Brokerage',
    agent_email: 'agent@example.org',
    agent_phone: '416-555-0100',
  }))
    await input(key).fill(value);
  for (const [key, file] of Object.entries({ photo: img, kitchen, plan, upper: plan, yard: img }))
    await input(key).setInputFiles(file);
  await go('Save draft');
  await p.waitForSelector('a[href*="?draft="]');
  await p.reload();
  await go('Edit');
  assert.equal(await input('parking').inputValue(), '0');
  assert.equal(await input('agent_name').inputValue(), 'Demo Agent');
  assert.equal(await input('lng').inputValue(), '-79.7442055');
  await go('Save draft');
  await go('Publish');
  await p.locator('#confirm-action').click();
  const link = await p.locator('#listing-rows a[href*="?tour="]').getAttribute('href');
  const page = await fresh();
  let roots = 0,
    fail = false;
  const fx = await makeFixture(page, false, [43.5686877, -79.7442055, 195]);
  await page.route('https://tile.googleapis.com/**', (route) => {
    const isRoot = route.request().url().includes('root.json');
    if (isRoot) roots++;
    return route.fulfill(fail ? { status: 503, json: {} } : { json: isRoot ? fx.root : fx.gltf });
  });
  await page.goto(link + '&mls=unbranded&view=building');
  await page.waitForSelector('.home-sheet');
  assert.doesNotMatch(
    await page.locator('body').innerText(),
    /PropView|Demo Agent|Demo Brokerage|View tower|Floor null/,
  );
  assert.equal(await page.locator('a[href^="mailto:"]').count(), 0);
  await page.goto(link);
  await page.waitForFunction(() => document.querySelector('#photography img')?.naturalWidth > 0);
  assert.match(await page.locator('#showing').innerText(), /Demo Agent/);
  assert.match(
    await page.getByText('Request a showing').getAttribute('href'),
    /^mailto:agent@example.org\?subject=/,
  );
  assert.equal(roots, 0);
  await shot(page, 'home-desktop');
  await page.locator('#photography select').selectOption('kitchen');
  await page.locator('#photography .gallery-image').click();
  await page.keyboard.press('ArrowRight');
  assert.match(await page.locator('dialog[open]').innerText(), /Backyard/);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'gallery-image');
  await page.getByRole('link', { name: 'Floor plans' }).click();
  await page.locator('#levels select').selectOption('upper');
  await page.locator('#levels .gallery-image').click();
  await page.getByRole('button', { name: 'Zoom', exact: true }).click();
  assert.ok(await page.isVisible('.zoomed'));
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 820, height: 1024 });
  await shot(page, 'home-tablet');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Backyard sun' }).click();
  await page.locator('#garden input').fill('50');
  assert.match(await page.locator('.sun-estimate').innerText(), /70°/);
  await page.getByText('Dec 21').click();
  assert.match(await page.locator('.sun-estimate').innerText(), /23°/);
  await shot(page, 'home-sun');
  await page.evaluate(() => document.querySelector('#workspace').scrollTo(0, 0));
  await shot(page, 'home-mobile');
  await page.setViewportSize({ width: 320, height: 680 });
  await shot(page, 'home-narrow');
  await page.getByRole('link', { name: 'Neighbourhood' }).click();
  await page.locator('#aerial').click();
  await page.waitForSelector('.home-pin:not([hidden])');
  await page.waitForSelector('.credit:not(:empty)');
  const frame = async () => {
    await page.getByText(/Drag or use arrow keys/).waitFor();
    return page.locator('.aerial-stage canvas').screenshot();
  };
  const initial = await frame();
  await page.keyboard.press('ArrowLeft');
  const rotated = await frame();
  assert.ok(!initial.equals(rotated), 'Keyboard orbit changes the neighbourhood');
  await page.keyboard.press('+');
  assert.ok(!rotated.equals(await frame()), 'Zoom changes the neighbourhood');
  await page.getByText('Recenter').click();
  assert.ok(initial.equals(await frame()), 'Recenter restores the opening view');
  await shot(page, 'home-aerial');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.aerial-view', { state: 'detached' });
  assert.equal(roots, 1);
  fail = true;
  await page.locator('#aerial').click();
  await page.getByText(/3D unavailable/).waitFor();
  await page.keyboard.press('Escape');
  await page.close();
  await go('Unpublish');
  await p.locator('#confirm-action').click();
  await go('Archive');
  await go('Delete');
  await p.locator('#confirm-action').click();
  await p.waitForSelector('#empty-list');
  console.log('Homes, geocoding, room gallery, plans, branding, sun, 3D fixture and fallback passed');
}
