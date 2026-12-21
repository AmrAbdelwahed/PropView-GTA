import { sectionAt, fileKind, homePhotoLimit } from './property.js';
import { createClient } from '@supabase/supabase-js';

export function connect(url, key, owner = false) {
  if (!url || !key) throw Error('Listing services are not configured on this site.');
  return createClient(url, key, {
    auth: {
      flowType: 'pkce',
      persistSession: owner,
      autoRefreshToken: owner,
      detectSessionInUrl: owner,
    },
  });
}

export const bucket = 'listing-media';
const table = 'listings';
const formats = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4' };

function result({ data, error }) {
  if (error) throw error;
  return data;
}

export async function mine(db) {
  return result(await db.from(table).select('*').order('updated_at', { ascending: false }));
}

export async function readListing(db, id, preview = false, branded = false) {
  const item = result(
    preview
      ? await db.from(table).select('*').eq('id', id).maybeSingle()
      : await db.rpc(branded ? 'get_branded_listing' : 'get_published_listing', { listing_id: id }),
  );
  if (!item || !item.media.length) return item;
  const files = result(
    await db.storage.from(bucket).createSignedUrls(
      item.media.map((name) => id + '/' + name),
      900,
    ),
  );
  item.assets = item.media.map((name, i) => {
    const file = files.find((f) => f.path === id + '/' + name);
    if (!file?.signedUrl) throw Error('Media is unavailable. Reload to try again.');
    return { section: sectionAt(item, i), type: name.split('-')[0], url: file.signedUrl };
  });
  return item;
}

export async function change(db, row, patch) {
  return result(
    await db.from(table).update(patch).eq('id', row.id).eq('updated_at', row.updated_at).select().single(),
  );
}

export function validateFiles(groups, home = false) {
  const max = home ? homePhotoLimit : 12;
  let photos = 0;
  for (const [section, files] of Object.entries(groups)) {
    const kind = fileKind(section);
    if (!files) continue;
    if (kind === 'photo') photos += files.length;
    else if (files.length > 1) throw Error('Choose one file per plan, video or balcony.');
    if (photos > max) throw Error('Choose up to ' + max + ' listing photos.');
    for (const file of files) {
      if (!formats[file.type] || (kind === 'video') !== (file.type === 'video/mp4')) {
        throw Error('Choose JPEG, PNG or WebP images and MP4 video.');
      }
      if (!file.size || file.size > (kind === 'video' ? 50 : 10) * 1024 ** 2) {
        throw Error('Use nonempty images up to 10 MB each and video up to 50 MB.');
      }
    }
  }
}

// New files are staged under unique paths. A single revision-checked row
// update switches the listing to the new set only when every upload succeeds.
export async function saveDraft(db, previous, fields, groups, progress = () => {}) {
  const home = (fields.property_type ?? previous?.property_type ?? 'condo') !== 'condo';
  validateFiles(groups, home);
  const sections = [],
    kept = [],
    replaced = [];
  previous?.media.forEach((name, i) => {
    const section = sectionAt(previous, i);
    if (groups[section]?.length || groups[section] === null) replaced.push(name);
    else {
      kept.push(name);
      sections.push(section);
    }
  });
  const total =
    kept.filter((name) => name.startsWith('photo-')).length +
    Object.entries(groups).reduce(
      (n, [key, files]) => n + (fileKind(key) === 'photo' ? files?.length || 0 : 0),
      0,
    );
  if (total > (home ? homePhotoLimit : 12)) throw Error('Too many photos including previously saved rooms.');
  const row = previous || result(await db.from(table).insert(fields).select().single());
  if (row.status !== 'draft') throw Error('Move the listing back to drafts before editing.');
  const storage = db.storage.from(bucket);
  const uploaded = [];
  const queue = [];
  let saved;
  try {
    for (const [section, files] of Object.entries(groups)) {
      const kind = fileKind(section);
      for (const file of files || []) {
        sections.push(section);
        const name = kind + '-' + crypto.randomUUID() + '.' + formats[file.type];
        queue.push({ name, file });
      }
    }
    // Keep gallery order independent of network timing. Settle each batch before cleanup.
    for (let i = 0; i < queue.length; i += 3) {
      const batch = await Promise.allSettled(
        queue.slice(i, i + 3).map(async ({ name, file }) => {
          result(await storage.upload(row.id + '/' + name, file, { cacheControl: '60' }));
          return name;
        }),
      );
      for (const entry of batch) if (entry.status === 'fulfilled') uploaded.push(entry.value);
      const failure = batch.find((entry) => entry.status === 'rejected');
      if (failure) throw failure.reason;
      progress(uploaded.length, queue.length);
    }
    saved = await change(db, row, { ...fields, media: kept.concat(uploaded), media_sections: sections });
  } catch (error) {
    if (uploaded.length) await storage.remove(uploaded.map((name) => row.id + '/' + name));
    // Never delete a draft on an ambiguous network failure.
    if (!previous) throw Error('Check My listings for a new draft before retrying. ' + error.message);
    throw error;
  }
  if (replaced.length) await storage.remove(replaced.map((name) => row.id + '/' + name));
  return saved;
}

export async function deleteDraft(db, row) {
  if (row.status !== 'archived') throw Error('Archive this listing before deleting it.');
  const empty = await change(db, row, { media: [], media_sections: [] });
  const storage = db.storage.from(bucket);
  // Include any uploads left behind by a closed browser or interrupted save.
  const files = result(await storage.list(row.id, { limit: 1000 }));
  if (files.length) result(await storage.remove(files.map((file) => row.id + '/' + file.name)));
  result(
    await db.from(table).delete().eq('id', row.id).eq('updated_at', empty.updated_at).select('id').single(),
  );
}
