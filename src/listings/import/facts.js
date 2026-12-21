import Papa from 'papaparse';

const number = /^[A-Z]{0,4}\d{5,12}$/;
function mls(value) {
  const id = value
    .trim()
    .toUpperCase()
    .replace(/^MLS[®#:\s-]*/, '');
  if (!number.test(id)) throw Error('Check the MLS number. Use a number such as W14234538.');
  return id;
}

// A portal's numeric page ID is not an MLS number. Never fetch or persist a pasted URL.
export function reference(input) {
  const value = input.trim();
  if (!value) return {};
  if (!/^https?:\/\//i.test(value)) return { mls_number: mls(value) };
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error('Check the listing link.');
  }
  const query = url.searchParams;
  let slug;
  try {
    slug = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) || '');
  } catch {
    throw Error('Check the listing link.');
  }
  const text = query.get('q') || slug;
  const explicit = [...query].find(([key]) => /^(mls|mlsnumber|mlsno)$/i.test(key));
  const id = explicit
    ? mls(explicit[1])
    : (query.get('listingId') || query.get('listingKey') || query.get('q') || url.pathname)
        .match(/(?:^|[^a-z0-9])([A-Z]{1,4}\d{5,12})(?![a-z0-9])/i)?.[1]
        .toUpperCase();
  if (id) return { mls_number: id };
  const hint = text.replace(/[-_]+/g, ' ').trim();
  if (/^\d{1,6}\s+[a-z]/i.test(hint))
    return { title: hint.replace(/\b[a-z]/g, (c) => c.toUpperCase()).slice(0, 160) };
  throw Error('This link has no readable address or MLS number. Enter the MLS number or clear the link.');
}

const key = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const names = {
  mls_number: ['mls', 'mlsnumber', 'mlsno', 'listingid', 'mlsnum'],
  title: ['unparsedaddress', 'address', 'streetaddress', 'propertyaddress'],
  price: ['listprice', 'askingprice', 'price', 'lp', 'list'],
  property_type: ['propertysubtype', 'typeofhome', 'hometype', 'type', 'propertytype'],
  bedrooms: ['bedroomstotal', 'bedrooms', 'beds', 'br', 'bedroomsabovegrade'],
  bathrooms: ['bathroomstotalinteger', 'bathroomstotal', 'bathrooms', 'washrooms', 'baths', 'wr'],
  area_sqft: ['livingarea', 'areasqft', 'sqft', 'squarefeet', 'squarefootage'],
  lot: ['lotdimensions', 'lotsizedimensions', 'lot'],
  garage: ['garagetype', 'garage'],
  parking: ['parkingtotal', 'totalparking', 'parking'],
  basement: ['basement'],
  outdoor: ['outdoor', 'outdoorliving'],
  neighbourhood: ['neighbourhood', 'community', 'cityregion'],
  description: ['publicremarks', 'publicdescription', 'remarksforclients'],
};
function field(row, name) {
  return (names[name] || [name]).map((k) => row.get(k)).find(Boolean) || '';
}
function homeType(raw) {
  const type = key(raw);
  if (/^semi/.test(type)) return 'semi';
  if (/town|rowhouse/.test(type)) return /condo/.test(type) ? 'condo-townhouse' : 'townhouse';
  if (/condo|apartment/.test(type))
    throw Error('Use New listing for a condo apartment. Import supports houses and townhouses.');
  if (/^detached/.test(type)) return 'detached';
}
function facts(row, ref) {
  const get = (name) => field(row, name);
  const data = {};
  const id = get('mls_number');
  if (id) data.mls_number = mls(id);
  if (ref.mls_number && id && data.mls_number !== ref.mls_number)
    throw Error('The MLS number does not match this export.');
  let title = get('title');
  if (!title && get('streetnumber') && get('streetname'))
    title = ['streetnumber', 'streetname', 'streetsuffix', 'streetdirsuffix']
      .map(get)
      .filter(Boolean)
      .join(' ');
  if (title) {
    if (ref.title && title.match(/^\d+/)?.[0] && title.match(/^\d+/)[0] !== ref.title.match(/^\d+/)[0])
      throw Error('The street number does not match this link.');
    const city = get('city') || get('municipality');
    if (city && !title.toLowerCase().includes(city.toLowerCase())) title += ', ' + city;
    data.title = title;
  }
  const price = get('price')
    .replace(/^(CAD\s*)?\$\s*/i, '')
    .replace(/\s*CAD$/i, '');
  if (/^(?:\d{1,3}(?:,\d{3})+|\d{1,10})(?:\.\d{1,2})?$/.test(price))
    data.price = '$' + Number(price.replaceAll(',', '')).toLocaleString('en-CA');
  const type = homeType(get('property_type'));
  if (type) data.property_type = type;
  if (/^\d{1,2}(\s*\+\s*\d{1,2})?$/.test(get('bedrooms'))) data.bedrooms = get('bedrooms');
  if (/^\d{1,2}(\.[05])?$/.test(get('bathrooms')) && +get('bathrooms') <= 50)
    data.bathrooms = get('bathrooms');
  if (/^\d{1,2}$/.test(get('parking'))) data.parking = get('parking');
  const area = get('area_sqft')
    .replace(/\s*sq\.?\s*ft\.?$/i, '')
    .replace(/,(?=\d{3}$)/, '');
  if (/^[1-9]\d{0,5}$/.test(area) && (!get('livingareaunits') || /sq.*f/i.test(get('livingareaunits'))))
    data.area_sqft = area;
  for (const k of ['lot', 'garage', 'basement', 'outdoor', 'neighbourhood', 'description'])
    if (get(k)) data[k] = get(k);
  if (!Object.keys(data).length) throw Error('No listing fields found. Use a text PDF or the CSV template.');
  if (data.title?.length > 160) throw Error('Address is too long. Check the address column.');
  for (const [k, n] of Object.entries({
    lot: 64,
    garage: 64,
    basement: 80,
    outdoor: 600,
    neighbourhood: 600,
    description: 2000,
  }))
    if (data[k]?.length > n)
      throw Error('Shorten ' + k + ' to ' + n + ' characters or remove it from the export.');
  return { ...ref, ...data };
}

export function csvFacts(text, ref = {}) {
  const { data, errors } = Papa.parse(text, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';'],
  });
  if (errors.length || data.length < 2) throw Error('Check the CSV header and rows. Use the example format.');
  const headers = data.shift().map(key);
  if (new Set(headers).size !== headers.length) throw Error('Use unique CSV column names.');
  const rows = data.map((values) => {
    if (values.length !== headers.length)
      throw Error('CSV column counts differ. Put quotes around addresses and prices containing commas.');
    return new Map(headers.map((k, i) => [k, values[i].trim()]));
  });
  const matches =
    rows.length === 1
      ? rows
      : rows.filter((row) => ref.mls_number && field(row, 'mls_number').toUpperCase() === ref.mls_number);
  if (matches.length !== 1)
    throw Error('Choose one matching row with its MLS number, or export a single listing.');
  return facts(matches[0], ref);
}

// Only labelled, single-line facts from a listing sheet. Never copy free-form PDF remarks.
export function pdfFacts(text, ref = {}) {
  const row = new Map();
  const labels =
    /\b(MLS(?:®)?(?:\s*(?:number|no\.?))?\s*#?|listing id|property address|address|list price|asking price|price|list|lp|property sub ?type|property type|type of home|bedrooms?|beds|bathrooms?|washrooms?|baths|parking total|sq\.?\s*ft\.?|city|municipality)(?:[ \t]*[:#][ \t]*|[ \t]+(?=[A-Z]?\d|\$))/gi;
  for (const line of text.split(/\r?\n/)) {
    const parts = line
      .split(/\b(?:private|broker|agent|office|remarks|contact|phone|email|showing|lockbox)\b/i, 1)[0]
      .split(labels);
    for (let i = 1; i < parts.length; i += 2) {
      const name = key(parts[i]).replace(/^(bedroom|bathroom|washroom)$/, '$1s');
      const value = parts[i + 1].trim();
      if (!value) continue;
      if (names.mls_number.includes(name)) {
        const id = mls(value.split(/\s/)[0]);
        if (row.has('mls') && row.get('mls') !== id) throw Error('Choose a PDF for one listing only.');
        row.set('mls', id);
      } else if (!row.has(name)) row.set(name, value);
    }
  }
  return facts(row, ref);
}
