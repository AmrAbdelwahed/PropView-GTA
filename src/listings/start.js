import './workspace.css';
import { connect, readListing } from './api.js';
import { GTA_NEIGHBOURHOOD_COORDS } from '../scene/google3dTilesAdapter.js';

function tour(root, item, preview, unbranded) {
  const address = new URL(location.href);
  address.searchParams.delete('view');
  const assets = item.assets || [];
  root.innerHTML = `
    <header class="desk-top">
      <span class="wordmark"></span>
      <a class="hud-btn" href="?workspace=1" hidden>← My listings</a>
    </header>
    <article class="tour-sheet">
      <span class="eyebrow"></span>
      <div class="desk-heading"><h1></h1><strong></strong></div>
      <p class="tour-description"></p>
      <div class="row-actions"></div>
      <p class="estimate">3D location, sightlines and sunlight are estimates.</p>
      <div class="tour-media"></div>
    </article>`;
  root.querySelector('.wordmark').textContent = preview
    ? 'Private preview'
    : unbranded
      ? 'Property tour'
      : 'PropView GTA';
  root.querySelector('.desk-top a').hidden = !preview;
  root.querySelector('h1').textContent = item.title;
  root.querySelector('strong').textContent = item.price;
  root.querySelector('.eyebrow').textContent = 'Floor ' + item.floor + ' · ' + item.exposure + ' exposure';
  root.querySelector('.tour-description').textContent = item.description;
  for (const [view, label] of [
    ['explore', 'Explore 3D'],
    ['sun', 'Sun preview'],
    ['building', 'View tower'],
  ]) {
    if (view === 'building' && item.corridor !== 'absolute-world') continue;
    const a = document.createElement('a');
    a.className = 'hud-btn' + (view === 'explore' ? ' hud-btn-gold' : '');
    a.textContent = label;
    a.href = address.href + '&view=' + view;
    root.querySelector('.row-actions').append(a);
  }
  const media = root.querySelector('.tour-media');
  for (const { type, url } of assets) {
    const figure = document.createElement('figure');
    const label = {
      plan: 'Floor plan',
      photo: 'Listing photo',
      balcony: 'Balcony view',
      video: 'Walkthrough',
    }[type];
    const node = document.createElement(type === 'video' ? 'video' : 'img');
    if (type === 'video') {
      node.controls = true;
      node.playsInline = true;
      node.preload = 'metadata';
    } else {
      node.alt = label;
      node.loading = 'lazy';
    }
    const caption = document.createElement('figcaption');
    caption.textContent = label;
    node.onerror = () => {
      caption.textContent = label + ' could not load. Refresh to try again.';
    };
    node.src = url;
    figure.append(node, caption);
    media.append(figure);
  }
  if (!assets.length) media.textContent = 'Edit this draft and add media before publishing.';
}

// Only a user-requested 3D mode enters the renderer. Landing on a shared
// link, signing in and managing listings require neither WebGL nor map tiles.
export async function start(params, initMap) {
  const owner = params.has('draft');
  const id = params.get('draft') || params.get('tour');
  const unbranded = params.get('mls') === 'unbranded';
  const shell = document.getElementById('app-shell');
  const root = document.createElement('main');
  // Returning from browser history must recheck sign-in and publication state.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
  root.id = 'workspace';
  document.body.append(root);
  document.querySelector('meta[name="description"]').content = 'Property details and listing media';
  document.title = id ? 'Property tour' : 'Listing studio · PropView GTA';
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex';
  document.head.append(robots);
  root.textContent = 'Loading…';
  try {
    const db = connect(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      owner || !id,
    );
    if (!id) {
      const { openWorkspace } = await import('./workspace.js');
      return await openWorkspace(root, db);
    }
    // Anonymous clients have no direct table privileges, even for a
    // missing row. Offer sign-in before issuing a private preview query.
    const signedOut = owner && !(await db.auth.getSession()).data.session;
    const item = signedOut ? null : await readListing(db, id, owner, !unbranded);
    if (!item) {
      root.textContent = owner
        ? 'Sign in with the listing owner’s account to preview this draft.'
        : 'This tour is unavailable. It may be private or no longer published.';
      if (owner) {
        const link = document.createElement('a');
        link.href = '?workspace=1';
        link.textContent = ' My listings';
        root.append(link);
      }
      return;
    }
    document.title = item.title + (unbranded ? '' : ' · PropView GTA');
    if (item.property_type && item.property_type !== 'condo') {
      const { homeTour } = await import('./residential.js');
      return homeTour(root, item, owner, unbranded);
    }
    tour(root, item, owner, unbranded);
    if (!unbranded && (item.agent_name || item.brokerage || item.agent_email || item.agent_phone)) {
      const { contact } = await import('./residential.js');
      contact(root.querySelector('.tour-sheet'), item);
    }
    const mode = params.get('view');
    if (['sun', 'explore'].includes(mode) || (mode === 'building' && item.corridor === 'absolute-world')) {
      try {
        shell.hidden = false;
        await initMap(item);
        root.remove();
      } catch {
        shell.hidden = true;
        root.querySelector('.estimate').textContent =
          '3D could not start on this device. The listing media is available below.';
      }
    }
  } catch {
    root.textContent = 'The listing service is unavailable. Please reload and try again.';
    const retry = document.createElement('button');
    retry.className = 'hud-btn';
    retry.textContent = 'Reload';
    retry.onclick = () => location.reload();
    root.append(retry);
  }
}

export function tourContext(item, buildings) {
  const absolute = item.corridor === 'absolute-world';
  const area = GTA_NEIGHBOURHOOD_COORDS[item.corridor];
  const id = absolute
    ? 'absolute-world-south'
    : item.corridor === 'port-credit'
      ? 'port-credit-waterfront'
      : item.corridor === 'square-one'
        ? 'm-city-hurontario'
        : 'toronto-harbour-plaza';
  const building = buildings.find((b) => b.id === id);
  const photo = item.assets?.find((asset) => asset.type === 'balcony');
  return {
    building: { ...building, shortName: item.title },
    unit: {
      floor: item.floor,
      code: 'Floor ' + item.floor,
      exposureCode: item.exposure,
      lat: absolute ? building.lat : (item.lat ?? area.lat),
      lng: absolute ? building.lng : (item.lng ?? area.lng),
      groundElevationM: absolute ? building.groundElevationM : area.groundElevationM,
      balconyView: photo ? { src: photo.url, type: 'photo' } : undefined,
    },
  };
}
