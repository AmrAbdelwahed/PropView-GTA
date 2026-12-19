/**
 * Google Maps Platform Photorealistic 3D Tiles Adapter for Any GTA Address
 * =========================================================================
 * Production geocoding + 3D Tiles camera placement hook for Mississauga,
 * Toronto, Vaughan, Markham, Oakville, and Ontario listings.
 *
 * When `VITE_GOOGLE_MAPS_3D_TILES_KEY` is configured in `.env`, PropView GTA
 * streams live OGC 3D Tiles (`https://tile.googleapis.com/v1/3dtiles/root.json`)
 * and positions the virtual balcony camera at an estimated condo suite elevation
 * (`groundElevationMeters + floorNumber * 3.05`) and balcony compass bearing.
 * When unset (zero-cost fallback), `DubaiWindowScene` renders the procedural
 * Mississauga/Toronto 3D corridor with zero API billing.
 */

export const GTA_NEIGHBOURHOOD_COORDS = {
  'square-one': {
    label: 'Square One / Hurontario Corridor, Mississauga',
    lat: 43.5939,
    lng: -79.6352,
    groundElevationM: 158,
  },
  'port-credit': {
    label: 'Port Credit Waterfront, Mississauga',
    lat: 43.5504,
    lng: -79.5861,
    groundElevationM: 78,
  },
  'toronto-harbourfront': {
    label: 'Harbourfront / Union Corridor, Downtown Toronto',
    lat: 43.6416,
    lng: -79.3797,
    groundElevationM: 77,
  },
  'king-west': {
    label: 'King West / CityPlace, Downtown Toronto',
    lat: 43.6438,
    lng: -79.3976,
    groundElevationM: 86,
  },
};

export const COMPASS_HEADINGS = {
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SW: 225,
  W: 270,
  NW: 315,
};

/**
 * Converts compass bearing (0° = N, 90° = E, 180° = S, 270° = W)
 * to Three.js world unit vector in `ReorientationPlugin`'s ENU frame
 * where +X = West (-East), +Y = Up, +Z = North.
 */
export function compassHeadingToEnuVector(headingDeg = 135) {
  const rad = (headingDeg * Math.PI) / 180;
  return {
    dx: -Math.sin(rad),
    dy: 0,
    dz: Math.cos(rad),
  };
}

export function computeSuiteViewPose({
  neighbourhoodKey = 'square-one',
  lat = null,
  lng = null,
  groundElevationM = null,
  geoidOffsetM,
  label = null,
  floor = 38,
  exposure = 'SE',
  slabHeightMeters = 3.05,
  balcony = null,
} = {}) {
  const base = GTA_NEIGHBOURHOOD_COORDS[neighbourhoodKey] || GTA_NEIGHBOURHOOD_COORDS['square-one'];
  const cleanExposure = String(exposure || 'SE')
    .trim()
    .toUpperCase()
    .split(/[\s(]/)[0];
  const headingDeg = COMPASS_HEADINGS[cleanExposure] ?? COMPASS_HEADINGS.SE;
  const resolvedLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : base.lat;
  const resolvedLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : base.lng;
  const resolvedGroundM =
    typeof groundElevationM === 'number' && Number.isFinite(groundElevationM)
      ? groundElevationM
      : base.groundElevationM;
  const safeFloor = Math.max(1, Math.min(95, Number(floor) || 38));

  // A surveyed anchor is all-or-nothing. Never mix a building centroid with a measured eye point.
  const calibrated = balcony && [balcony.lat, balcony.lng, balcony.eyeHeightAGL, balcony.bearingDeg].every(Number.isFinite)
    && Math.abs(balcony.lat) <= 90 && Math.abs(balcony.lng) <= 180 && balcony.eyeHeightAGL > 0;
  const eyeHeight = calibrated ? balcony.eyeHeightAGL : safeFloor * slabHeightMeters;
  return {
    label: label || base.label,
    lat: calibrated ? balcony.lat : resolvedLat,
    lng: calibrated ? balcony.lng : resolvedLng,
    groundElevationM: resolvedGroundM,
    geoidOffsetM,
    floor: safeFloor,
    exposure: COMPASS_HEADINGS[cleanExposure] !== undefined ? cleanExposure : 'SE',
    altitudeMetersMSL: +(resolvedGroundM + eyeHeight).toFixed(1),
    aboveGroundMeters: +eyeHeight.toFixed(2),
    headingDeg: calibrated ? balcony.bearingDeg : headingDeg,
    calibrated: Boolean(calibrated),
    pitchDeg: calibrated && Number.isFinite(balcony.pitchDeg) ? Math.max(-80, Math.min(80, balcony.pitchDeg)) : -3,
    fov: calibrated && Number.isFinite(balcony.fov) ? Math.max(25, Math.min(90, balcony.fov)) : 48,
    tilesRootEndpoint: 'https://tile.googleapis.com/v1/3dtiles/root.json',
  };
}

/**
 * Optional GTA Geocoding Helper via Google Maps Geocoding API.
 * Falls back cleanly if Geocoding API is not enabled on the key or address is not found.
 */
export async function geocodeGtaAddress(address, apiKey = import.meta.env?.VITE_GOOGLE_MAPS_3D_TILES_KEY) {
  if (!apiKey) {
    throw new Error('Google Maps API key not configured');
  }
  const cleanAddress = String(address || '').trim();
  if (!cleanAddress) {
    throw new Error('Please enter a GTA street address first');
  }
  const query = /mississauga|toronto|ontario|canada|vaughan|markham|oakville|brampton/i.test(cleanAddress)
    ? cleanAddress
    : `${cleanAddress}, GTA, Ontario, Canada`;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
    query
  )}&region=ca&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Geocoding HTTP ${res.status}`);
  }
  const data = await res.json();
  if (data.status !== 'OK' || !data.results?.length) {
    throw new Error(data.error_message || `Address lookup returned ${data.status}`);
  }
  const top = data.results[0];
  return {
    lat: Number(top.geometry.location.lat),
    lng: Number(top.geometry.location.lng),
    formattedAddress: top.formatted_address,
  };
}

/**
 * Computes true 43.6° N GTA solar elevation & azimuth factor for Summer (Jun 21) vs Winter (Dec 21).
 * In December in Toronto/Mississauga, midday sun sits 47° lower in the southern sky and sets ~16:43 EST.
 */
export function computeGtaSeasonalSunModifiers(season = 'summer') {
  if (season === 'winter') {
    return {
      season: 'winter',
      maxElevationScale: 0.56, // Low crisp winter sun angle at 43.6° N
      azimuthSouthBias: 0.42,
      sunsetAzimuthDeg: 238, // WSW winter sunset
      noonAzimuthDeg: 180,
      maxSolarElevDeg: 23,
      sunsetLabel: '16:43 EST · Dec Winter Sun',
      daylightLabel: '12:30 EST · Low Winter Sun (23°)',
      nightLabel: '18:15 EST · Winter Evening',
    };
  }
  return {
    season: 'summer',
    maxElevationScale: 1.0, // High 70° summer solstice sun at 43.6° N
    azimuthSouthBias: 0.0,
    sunsetAzimuthDeg: 299, // WNW summer sunset
    noonAzimuthDeg: 180,
    maxSolarElevDeg: 70,
    sunsetLabel: '20:52 EDT · Jun Summer Golden Hour',
    daylightLabel: '13:30 EDT · High Summer Sun (70°)',
    nightLabel: '22:15 EDT · Summer Night',
  };
}

/**
 * Computes normalized ENU sun direction vector for 43.6° N afternoon -> sunset -> night slider.
 */
export function computeGtaSunVectorEnu(normTime = 0.44, season = 'summer') {
  // Representative solstices at 43.6° N. Map the three UI stops to night,
  // sunset and solar noon. This models a direction, not building occlusion.
  const t = Math.max(0, Math.min(1, normTime));
  const lat = 43.6 * Math.PI / 180;
  const declination = (season === 'winter' ? -1 : 1) * 23.44 * Math.PI / 180;
  const sunset = Math.acos(-Math.tan(lat) * Math.tan(declination));
  const hourAngle = t < 0.44
    ? sunset + (0.44 - t) * 0.85
    : sunset * (0.92 - t) / 0.48;
  const sinElev = Math.sin(lat) * Math.sin(declination)
    + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const sunElevDeg = Math.asin(sinElev) * 180 / Math.PI;
  const azDeg = 180 + Math.atan2(Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat)) * 180 / Math.PI;

  const azRad = (azDeg * Math.PI) / 180;
  const elRad = (sunElevDeg * Math.PI) / 180;
  const cosEl = Math.cos(elRad);
  return {
    x: -Math.sin(azRad) * cosEl,
    y: Math.sin(elRad),
    z: Math.cos(azRad) * cosEl,
    azimuthDeg: Math.round(azDeg),
    elevationDeg: Math.round(sunElevDeg),
  };
}
