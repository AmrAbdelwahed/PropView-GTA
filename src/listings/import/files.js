import { csvFacts, pdfFacts, reference } from './facts.js';

const MB = 1024 ** 2;
const limit = 250 * MB;
const total = (files) => files.reduce((sum, file) => sum + file.size, 0);

export function classify(path) {
  const name = path
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  if (/\b(?:floor\s*plans?|plans?|layouts?)\b/.test(name)) {
    if (/\b(?:lower|basement|bsmt)\b/.test(name)) return 'lower';
    if (/\b(?:third|3rd|3)\b/.test(name)) return 'third';
    if (/\b(?:upper|second|2nd|2)\b/.test(name)) return 'upper';
    return 'plan';
  }
  for (const [room, pattern] of [
    ['yard', /\b(?:yard|backyard|garden|patio|deck|pool|rear)\b/],
    ['kitchen', /\b(?:kitchen|pantry|breakfast)\b/],
    ['bath', /\b(?:bath(?:room)?s?|washroom|ensuite|powder)\b/],
    ['sleep', /\b(?:bed(?:room)?s?|primary|nursery)\b/],
    ['living', /\b(?:living|family|dining|lounge|great room)\b/],
    ['photo', /\b(?:exterior|front|facade|driveway|porch|cover)\b/],
  ])
    if (pattern.test(name)) return room;
  return 'other';
}

async function pdfText(file) {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useWorkerFetch: false,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 12) throw Error('Use a listing sheet of up to 12 pages.');
    let text = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      for (const item of items) if (item.str) text += item.str + (item.hasEOL ? '\n' : ' ');
      text += '\n';
      page.cleanup();
    }
    if (!text.trim()) throw Error('Scanned PDF. Use a text PDF or CSV.');
    return text;
  } finally {
    await task.destroy();
  }
}

async function unpack(file, budget, signal) {
  const worker = new Worker(new URL('./zip.worker.js', import.meta.url), { type: 'module' });
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('ZIP took too long. Try fewer photos.')), 30000);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      worker.onerror = () => reject(Error('Could not open ZIP. Choose uncompressed photos.'));
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error('Check ZIP. ' + data.error)) : resolve(data.files);
      worker.postMessage({ file, budget });
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

async function imageFiles(file) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const section = classify(file.name);
    const scale = Math.min(
      1,
      (['plan', 'upper', 'third', 'lower'].includes(section) ? 3200 : 2048) /
        Math.max(image.width, image.height),
    );
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = () => new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.89));
    const blob = await encode();
    if (!blob || blob.size > 10 * MB) throw Error();
    const base = file.name
      .split('/')
      .at(-1)
      .replace(/\.[^.]*$/, '');
    const optimized = new File([blob], base + (blob.type === 'image/webp' ? '.webp' : '.png'), {
      type: blob.type,
    });
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())).join('.');
    const thumbScale = Math.min(scale, 320 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * thumbScale));
    canvas.height = Math.max(1, Math.round(image.height * thumbScale));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { hash, file: optimized, section, thumb: await encode(), name: file.name };
  } finally {
    image.close();
    canvas.width = 0;
  }
}

export async function prepare(input, files, progress, signal) {
  const ref = reference(input);
  if (files.length > 102 || total(files) > limit) throw Error('Choose up to 100 images and 250 MB in total.');
  const sheets = files.filter((f) => /\.(csv|pdf)$/i.test(f.name));
  const zips = files.filter((f) => /\.zip$/i.test(f.name));
  const images = files.filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name));
  if (sheets.length > 1 || zips.length > 1)
    throw Error('Choose one listing sheet and one photo ZIP at a time.');
  if (sheets.length + zips.length + images.length !== files.length)
    throw Error('Choose a CSV, PDF, ZIP or JPEG, PNG and WebP images.');
  if (!files.length && !input.trim()) throw Error('Enter a reference or add files to begin.');
  const sheet = sheets[0];
  let fields = ref;
  if (sheet) {
    if (sheet.size > 10 * MB) throw Error('Choose a listing sheet up to 10 MB.');
    if (/\.pdf$/i.test(sheet.name)) {
      const text = await pdfText(sheet);
      fields = pdfFacts(text, ref);
    } else fields = csvFacts(await sheet.text(), ref);
  }
  signal.throwIfAborted();
  if (zips.length) images.push(...(await unpack(zips[0], limit - total(images), signal)));
  if (images.length > 100 || total(images) > limit || images.some((f) => f.size > 25 * MB))
    throw Error('Use up to 100 images, 25 MB each and 250 MB total unpacked.');
  images.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const seen = new Set();
  const items = [];
  for (const [i, file] of images.entries()) {
    signal.throwIfAborted();
    progress('Preparing image ' + (i + 1) + ' of ' + images.length + '…');
    const item = await imageFiles(file).catch(() => {
      throw Error('Check or remove ' + file.name + '. Could not prepare this image.');
    });
    if (seen.has(item.hash)) continue;
    seen.add(item.hash);
    items.push(item);
  }
  return {
    fields,
    items,
    duplicates: images.length - items.length,
    bytes: total(items.map((i) => i.file)),
    original: total(images),
  };
}
