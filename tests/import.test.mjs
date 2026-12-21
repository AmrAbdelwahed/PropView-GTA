import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reference, csvFacts, pdfFacts } from '../src/listings/import/facts.js';
import { classify, prepare } from '../src/listings/import/files.js';
import { saveDraft } from '../src/listings/api.js';

const example = await readFile('src/listings/import/listing-template.csv', 'utf8');
const ref = { mls_number: 'W14234538' };
const fields = {
  ...ref,
  title: '5112 Oscar Peterson Boulevard, Mississauga, ON',
  price: '$1,188,800',
  property_type: 'detached',
  bedrooms: '4',
  bathrooms: '3',
};

test('local references distinguish MLS numbers from portal IDs', () => {
  for (const input of [
    'MLS® # w14234538',
    'https://example.org/5112-oscar-peterson-W14234538?token=unused',
    'https://example.org/?mls=W14234538',
  ])
    assert.deepEqual(reference(input), ref);
  assert.deepEqual(
    reference('https://www.realtor.ca/real-estate/30571241/5112-oscar-peterson-boulevard-mississauga'),
    { title: '5112 Oscar Peterson Boulevard Mississauga' },
  );
  assert.deepEqual(reference('https://www.google.com/search?q=5112+Oscar+Peterson+Boulevard'), {
    title: '5112 Oscar Peterson Boulevard',
  });
  for (const bad of ['file:///tmp/W14234538', 'https://example.org/30571241', 'oops'])
    assert.throws(() => reference(bad));
});

test('Oscar Peterson CSV and multi-row selection', () => {
  assert.deepEqual(csvFacts(example), fields);
  const multi = example.trim() + '\n' + example.trim().split('\n')[1].replace('W14234538', 'W11111111');
  assert.deepEqual(csvFacts(multi, ref), fields);
  assert.throws(() => csvFacts(multi));
  assert.throws(() => csvFacts(example, { mls_number: 'W11111111' }));
  assert.throws(() => csvFacts(multi.replace('W11111111', 'W14234538'), ref));
  assert.throws(() => csvFacts(example, { title: '100 Main Street' }));
});

test('only mapped public facts, preserve bedrooms and omit area ranges', () => {
  const data = csvFacts(
    'StreetNumber,StreetName,StreetSuffix,City,Type,List Price,Beds,Baths,LivingArea,PrivateRemarks,PublicRemarks,AgentEmail\n5,Test,St,Toronto,Semi-Detached,"$990,000",3 + 1,2.5,2000-2500,SECRET,"Nice,\nbright.",test@example.org',
  );
  assert.deepEqual(data, {
    title: '5 Test St, Toronto',
    property_type: 'semi',
    price: '$990,000',
    bedrooms: '3 + 1',
    bathrooms: '2.5',
    description: 'Nice,\nbright.',
  });
  assert.throws(() => csvFacts('MLS,Price\nW123456,1,000'));
  assert.throws(() => csvFacts('Address,Type\nTest,Condo Apartment'));
});

test('labelled PDF text and mismatches', () => {
  const pdf =
    'MLS® #: W14234538  List Price: $1,188,800\nProperty Address: ' +
    fields.title +
    '\nProperty Type: Detached\nBedrooms: 4   Bathrooms: 3\nBroker Remarks: SECRET';
  assert.deepEqual(pdfFacts(pdf, ref), fields);
  assert.throws(() => pdfFacts('', ref));
  assert.throws(() => pdfFacts(pdf + '\nMLS: W11111111', ref));
  assert.throws(() => pdfFacts(pdf, { mls_number: 'W11111111' }));
  assert.deepEqual(pdfFacts('Office address: Private\nList: $480,000\nAddress: 20 Test St Broker: Private'), {
    price: '$480,000',
    title: '20 Test St',
  });
});

test('a failed batch waits for slower uploads and cleans up every staged success', async () => {
  const photo = new File(['fixture'], 'image.jpg', { type: 'image/jpeg' });
  const stored = [];
  let calls = 0,
    removed;
  const storage = {
    async upload(path) {
      if (++calls === 2) return { error: Error('Upload failed') };
      await new Promise((resolve) => setTimeout(resolve, 10));
      stored.push(path);
      return { data: {} };
    },
    async remove(paths) {
      removed = paths;
    },
  };
  const db = { storage: { from: () => storage } };
  await assert.rejects(
    saveDraft(db, { id: 'local', status: 'draft', media: [] }, fields, { photo: Array(6).fill(photo) }),
    /Upload failed/,
  );
  assert.equal(calls, 3);
  assert.equal(stored.length, 2);
  assert.deepEqual(new Set(removed), new Set(stored));
});

test('conservative media mapping', () => {
  for (const [name, section] of Object.entries({
    '001.jpg': 'other',
    '02_Backyard.png': 'yard',
    'Floor Plans/Upper.jpg': 'upper',
    'basement-plan.webp': 'lower',
    'main_floor_plan.jpeg': 'plan',
    'FrontExterior.jpg': 'photo',
    'Photos/Kitchen/01.jpg': 'kitchen',
    'bedroom-2.jpg': 'sleep',
    'Dining Room.jpg': 'living',
    'powder.jpg': 'bath',
  }))
    assert.equal(classify(name), section);
});

test('local file and size guards', async () => {
  const run = (files) => prepare('', files, () => {}, new AbortController().signal);
  await assert.rejects(run([]));
  await assert.rejects(run([{ name: 'a.csv', size: 12 * 1024 ** 2 }]));
  await assert.rejects(run([{ name: 'a.svg', size: 10 }]));
  await assert.rejects(run([{ name: 'a.jpg', size: 26 * 1024 ** 2 }]));
  await assert.rejects(run(Array(2).fill({ name: 'a.zip', size: 10 })));
});
