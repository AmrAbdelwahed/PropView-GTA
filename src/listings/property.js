export const homePhotoLimit = 60;
export const types = {
  condo: 'Condo / Apartment',
  detached: 'Detached',
  semi: 'Semi-detached',
  townhouse: 'Townhouse',
  'condo-townhouse': 'Condo townhouse',
};
export const rooms = {
  photo: 'Exterior',
  living: 'Living & dining',
  kitchen: 'Kitchen',
  sleep: 'Bedrooms',
  bath: 'Bathrooms',
  yard: 'Backyard',
  other: 'Other spaces',
};
export const plans = {
  plan: 'Main floor',
  upper: 'Second floor',
  third: 'Third floor',
  lower: 'Lower level',
};
export const homeFields = [
  'bedrooms',
  'bathrooms',
  'area_sqft',
  'lot',
  'parking',
  'garage',
  'basement',
  'outdoor',
  'neighbourhood',
];
export const contacts = ['agent_name', 'brokerage', 'agent_email', 'agent_phone'];

export function sectionAt(item, i) {
  return item.media_sections?.[i] || item.media[i].split('-')[0];
}

export function fileKind(section) {
  if (Object.hasOwn(rooms, section)) return 'photo';
  if (Object.hasOwn(plans, section)) return 'plan';
  if (section === 'video' || section === 'balcony') return section;
  throw Error('Unknown media section.');
}

export async function lookupAddress(address, signal) {
  const url = new URL('https://geolocator.api.geo.ca/');
  // Postal codes can return a district centroid. Ask only for street addresses.
  const q = address
    .replace(/\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b/gi, '')
    .replace(/\b([NSEW])(?=[A-Z][a-z])/g, '$1, ')
    .trim();
  url.search = new URLSearchParams({ q, lang: 'en', keys: 'locate' });
  const result = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!result.ok) throw Error('Location search unavailable.');
  const rows = await result.json();
  return rows
    .filter(
      (r) =>
        r.category === 'Street' &&
        r.name &&
        Number.isFinite(r.lat) &&
        Number.isFinite(r.lng) &&
        r.lat >= 42 &&
        r.lat <= 45 &&
        r.lng >= -81 &&
        r.lng <= -77,
    )
    .slice(0, 5);
}
