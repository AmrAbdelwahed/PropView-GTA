import { unzipSync } from 'fflate';

self.onmessage = async ({ data: { file, budget } }) => {
  try {
    let count = 0;
    const seen = new Set();
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter({ name, originalSize, size, compression }) {
        if (++count > 300) throw Error('Use a smaller ZIP with at most 300 entries.');
        if (/(^|\/)(?:\.|__MACOSX\/)/i.test(name) || !/\.(png|jpe?g|webp)$/i.test(name)) return false;
        if (!compression && size !== originalSize) throw Error('Invalid image size in ZIP.');
        if (seen.has(name)) throw Error('Duplicate file paths in ZIP.');
        seen.add(name);
        budget -= originalSize;
        if (
          !Number.isSafeInteger(originalSize) ||
          originalSize <= 0 ||
          originalSize > 25 * 1024 ** 2 ||
          budget < 0 ||
          size > 25 * 1024 ** 2 ||
          seen.size > 100
        )
          throw Error('Use up to 100 images, 25 MB each and 250 MB total unpacked.');
        return true;
      },
    });
    const files = Object.entries(entries).map(([name, bytes]) => new File([bytes], name));
    if (!files.length) throw Error('No JPEG, PNG or WebP images in this ZIP.');
    self.postMessage({ files });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
