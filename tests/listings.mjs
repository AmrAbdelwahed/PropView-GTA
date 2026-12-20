import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  connect,
  bucket,
  saveDraft,
  mine,
  readListing,
  deleteDraft,
  change,
  validateFiles,
} from '../src/listings/api.js';
import { local, account } from './localSupabase.mjs';

const guest = connect(local.url, local.key);
const a = await account(),
  b = await account();
const fields = { title: 'Test suite', price: '$650,000', floor: 38, exposure: 'SE', corridor: 'square-one' };
const image = new File([await readFile('public/media/photos/gta-sq1-entry.jpg')], 'image.jpg', {
  type: 'image/jpeg',
});
assert.throws(() => validateFiles({ video: [image] }));
assert.throws(() => validateFiles({ photo: Array(13).fill(image) }));
assert.ok((await a.from('listings').insert({ ...fields, owner_id: randomUUID() })).error);
assert.ok((await a.from('listings').insert({ ...fields, floor: 0 })).error);
let row = await saveDraft(a, null, fields, { photo: [image], plan: [image], balcony: [image] });
const path = row.id + '/' + row.media[0];
assert.equal((await mine(a)).length, 1);
assert.equal((await mine(b)).length, 0);
assert.equal(await readListing(guest, row.id), null);
assert.equal(await readListing(b, row.id, true), null);
assert.ok((await b.storage.from(bucket).createSignedUrl(path, 60)).error);
assert.ok((await b.storage.from(bucket).upload(row.id + '/photo-' + randomUUID() + '.jpg', image)).error);
await assert.rejects(change(b, row, { status: 'published' }));
await assert.rejects(change(a, row, { media: ['../bad.jpg'] }));
assert.equal((await readListing(a, row.id, true)).assets.length, 3);
console.log('Draft isolation, file permissions, validation and preview passed');
const stale = row;
row = await saveDraft(a, row, { ...fields, title: 'Updated' }, { photo: [image] });
assert.ok((await a.storage.from(bucket).createSignedUrl(path, 60)).error);
await assert.rejects(change(a, stale, { title: 'stale edit' }));
row = await change(a, row, { status: 'published' });
const tour = await readListing(guest, row.id);
assert.equal(tour.title, 'Updated');
assert.equal(tour.owner_id, undefined);
assert.equal(tour.assets.length, 3);
assert.equal((await fetch(tour.assets[0].url)).status, 200);
assert.deepEqual((await guest.storage.from(bucket).list(row.id)).data, []);
assert.deepEqual(await mine(b), []);
assert.ok((await guest.from('listings').select()).error);
assert.equal((await readListing(b, row.id)).title, 'Updated');
assert.equal((await b.from('listings').delete().eq('id', row.id).select()).data.length, 0);
console.log('Revision checks, published link and read-only media access passed');
row = await change(a, row, { status: 'archived' });
assert.equal(await readListing(guest, row.id), null);
assert.ok((await guest.storage.from(bucket).createSignedUrl(row.id + '/' + row.media[0], 60)).error);
row = await change(a, row, { status: 'draft' });
await assert.rejects(deleteDraft(a, row));
row = await change(a, row, { status: 'archived' });
await deleteDraft(a, row);
assert.equal((await mine(a)).length, 0);
console.log('Unpublishing, restore and archived listing deletion passed');
