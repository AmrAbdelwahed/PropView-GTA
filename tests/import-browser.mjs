import assert from 'node:assert/strict';
import { zipSync } from 'fflate';

export async function checkImport({ p, go, shot, fresh }) {
  const sheet = await fresh();
  await sheet.setContent(
    '<p>MLS: W14234538</p><p>Address: 5112 Oscar Peterson Boulevard</p><p>List Price: $1,188,800</p><p>Bedrooms: 4 Bathrooms: 3</p><p>Property Type: Detached</p><p>Broker Remarks: SECRET</p>',
  );
  const pdf = await sheet.pdf();
  await sheet.close();
  const picker = p.locator('#import-drop input');
  const ref = p.locator('#import-ref');
  const form = p.locator('#listing-form');
  const input = (key) => form.locator('[name=' + key + ']');
  const prepare = async () => {
    await go('Prepare listing');
    await p.waitForSelector('#import-review:not([hidden]),#import-status:not(:empty):focus', {
      timeout: 20000,
    });
    assert.equal(await p.locator('#import-status').innerText(), '');
  };
  await p.setViewportSize({ width: 1280, height: 850 });
  await go('Import listing');
  await shot(p, 'import-start');
  await ref.fill('https://example.org/listing/5112-oscar-peterson-W14234538');
  await picker.setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer: pdf });
  await prepare();
  await go('Review listing');
  assert.equal(await input('title').inputValue(), '5112 Oscar Peterson Boulevard');
  assert.equal(await input('price').inputValue(), '$1,188,800');
  assert.equal(await input('description').inputValue(), '');
  await go('Close editor');
  await go('Import listing');
  await picker.setInputFiles({ name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('bad') });
  await go('Prepare listing');
  await p.getByText(/Check ZIP/).waitFor();
  await go('Remove bad.zip');
  await p.setViewportSize({ width: 375, height: 812 });
  await shot(p, 'import-mobile');
  await go('Try example');
  await ref.fill('W99999999');
  await go('Prepare listing');
  await p.getByText(/does not match this export/).waitFor();
  await ref.fill('W14234538');
  // Synthetic, labelled files for the 41-photo workflow. No listing imagery or remote calls.
  const images = await p.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    return Array.from({ length: 43 }, (_, i) => {
      ctx.fillStyle = 'hsl(' + (163 + i * 3) + ' 24% 28%)';
      ctx.fillRect(0, 0, 480, 300);
      ctx.fillStyle = 'white';
      ctx.font = '26px sans-serif';
      ctx.fillText('Local fixture ' + i, 40, 160);
      return canvas.toDataURL().split(',')[1];
    });
  });
  const files = {};
  images.forEach((image, i) => {
    const name = ['front', 'kitchen', 'floor-plan', 'upper-plan'][i] || 'image-' + i;
    files['Photos/' + name + '.png'] = Buffer.from(image, 'base64');
  });
  files['repeat.png'] = files['Photos/kitchen.png'];
  files['__MACOSX/hidden.png'] = new Uint8Array();
  const zip = zipSync(files);
  await p.locator('#import-drop').evaluate((drop, bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], 'photos.zip'));
    drop.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  }, Array.from(zip));
  await prepare();
  assert.match(await p.locator('#import-summary').innerText(), /4 bed · 3 bath/);
  const labels = p.locator('#photo-labels select');
  assert.equal(await labels.count(), 43);
  await p.getByText(/1 duplicate removed/).waitFor();
  for (const [width, height] of [
    [375, 812],
    [768, 900],
    [1280, 850],
  ]) {
    await p.setViewportSize({ width, height });
    await shot(p, 'label-' + width);
    assert.ok(
      await p.locator('#import-home .modal-inner').evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
  }
  const firstOther = p.locator('#photo-labels label').filter({ hasText: 'image-4.png' }).locator('select');
  await firstOther.selectOption('upper');
  await go('Review listing');
  await p.getByText(/one file per plan/).waitFor();
  await firstOther.selectOption('living');
  await go('Review listing');
  for (const [name, val] of Object.entries({
    title: '5112 Oscar Peterson Boulevard, Mississauga, ON',
    price: '$1,188,800',
    mls_number: 'W14234538',
    property_type: 'detached',
    bedrooms: '4',
    bathrooms: '3',
    agent_email: '',
    lat: '',
  }))
    assert.equal(await input(name).inputValue(), val);
  for (const key of ['photo', 'kitchen', 'living', 'upper', 'plan'])
    assert.equal(await input(key).evaluate((el) => el.files[0].type), 'image/webp');
  assert.equal(await input('other').evaluate((el) => el.files.length), 38);
  await go('Save draft');
  const draft = p.locator('a[href*="?draft="]');
  await draft.waitFor({ timeout: 40000 });
  assert.match(await p.locator('#listing-rows').innerText(), /43 files/);
  await go('Import listing');
  await go('Try example');
  await prepare();
  await go('Review listing');
  await go('Save draft');
  await p.getByText(/already in My listings/).waitFor();
  await go('Close editor');
  const workspace = p.url();
  await p.goto(await draft.getAttribute('href'));
  await p.waitForFunction(() => document.querySelector('#photography img')?.naturalWidth > 0);
  assert.match(await p.locator('#photography').innerText(), /1 \/ 41/);
  assert.match(await p.locator('#levels').innerText(), /1 \/ 2/);
  await go('Play reel');
  await p.locator('#photography .gallery-controls').getByText('2 / 41', { exact: true }).waitFor();
  await go('Pause reel');
  await go('Play reel');
  await p.locator('#photography [data-step="1"]').first().click();
  await p.getByText('Play reel').waitFor();
  await p.goto(workspace);
  await go('Archive');
  await go('Delete');
  await p.locator('#confirm-action').click();
  await p.waitForSelector('#empty-list');
  console.log('Oscar Peterson PDF/CSV, drag-drop ZIP, 41 photos, 2 plans, duplicates, draft and reel passed');
}
