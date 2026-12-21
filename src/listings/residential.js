import { types, rooms, plans } from './property.js';
import { sunStudy } from './sun.js';
import './residential.css';

function link(parent, label, href, primary = false) {
  const a = document.createElement('a');
  a.className = primary ? 'hud-btn hud-btn-gold' : 'hud-btn';
  a.textContent = label;
  a.href = href;
  parent.append(a);
  return a;
}

export function contact(parent, item) {
  if (!item.agent_name && !item.brokerage && !item.agent_email && !item.agent_phone) return;
  const section = document.createElement('section');
  section.id = 'showing';
  section.className = 'home-section';
  section.innerHTML = '<span class="eyebrow">Listed by</span><h2></h2><p></p><div class="row-actions"></div>';
  section.querySelector('h2').textContent = item.agent_name || item.brokerage || 'Listing agent';
  section.querySelector('p').textContent = (item.agent_name && item.brokerage) || '';
  const actions = section.querySelector('.row-actions');
  if (item.agent_email) {
    const subject = encodeURIComponent('Showing request for ' + item.title.replace(/[\r\n]/g, ' '));
    const email = 'mailto:' + encodeURIComponent(item.agent_email).replace('%40', '@');
    link(actions, 'Request a showing', email + '?subject=' + subject, true);
    link(actions, item.agent_email, email);
  }
  if (item.agent_phone)
    link(actions, 'Call ' + item.agent_phone, 'tel:' + item.agent_phone.replace(/[^+0-9]/g, ''));
  parent.append(section);
}

function gallery(section, assets, labels, isPlan = false) {
  const files = Object.keys(labels).flatMap((key) => assets.filter((a) => a.section === key));
  if (!files.length) return section.remove();
  section.innerHTML = `
    <div class="gallery-controls">
      <label><span class="eyebrow">${isPlan ? 'Floor plans' : 'Photography'}</span><select></select></label>
      <div class="row-actions">
        <button class="hud-btn" data-step="-1" aria-label="Previous image">←</button>
        <span role="status"></span>
        <button class="hud-btn" data-step="1" aria-label="Next image">→</button>
      </div>
    </div>
    <button class="gallery-image" aria-label="Expand image">
      <img alt=""><span class="image-note"></span>
    </button>
    <dialog class="media-focus" aria-label="Expanded view">
      <div class="row-actions">
        <button class="hud-btn" data-step="-1" aria-label="Previous image">←</button>
        <span role="status"></span>
        <button class="hud-btn" data-step="1" aria-label="Next image">→</button>
        <button class="hud-btn" data-close autofocus>Close</button>
      </div>
      <div class="image-scroll"><img alt=""></div>
    </dialog>`;
  const select = section.querySelector('select');
  select.setAttribute('aria-label', isPlan ? 'Choose floor' : 'Choose room');
  const main = section.querySelector('.gallery-image');
  const img = main.querySelector('img');
  const note = main.querySelector('.image-note');
  const dialog = section.querySelector('dialog');
  const expanded = dialog.querySelector('img');
  const scroll = dialog.querySelector('.image-scroll');
  img.loading = isPlan ? 'lazy' : 'eager';
  if (!isPlan) img.fetchPriority = 'high';
  for (const key of new Set(files.map((a) => a.section))) select.add(new Option(labels[key], key));
  let index = 0;
  // A buyer starts the reel. Wait for each image to load before timing its slide.
  let playing = false,
    timer;
  const reel = document.createElement('button');
  function pause() {
    playing = false;
    clearTimeout(timer);
    reel.textContent = 'Play reel';
  }
  function advance() {
    clearTimeout(timer);
    if (playing)
      timer = setTimeout(() => {
        if (document.hidden || !section.isConnected || index === files.length - 1) pause();
        else show(index + 1);
      }, 3500);
  }
  if (!isPlan && files.length > 1) {
    reel.className = 'hud-btn';
    pause();
    reel.onclick = () => {
      if (playing) return pause();
      playing = true;
      reel.textContent = 'Pause reel';
      if (index === files.length - 1) show(0);
      else if (img.complete) advance();
    };
    section.querySelector('.gallery-controls .row-actions').prepend(reel);
    section.addEventListener('focusin', (event) => {
      if (event.target !== reel) pause();
    });
  }
  function show(at) {
    index = (at + files.length) % files.length;
    const { section: key, url } = files[index];
    select.value = key;
    const count = index + 1 + ' / ' + files.length;
    const name = labels[key] + ' · ' + count;
    section.querySelector('.gallery-controls [role=status]').textContent = count;
    dialog.querySelector('[role=status]').textContent = name;
    main.setAttribute('aria-label', 'Expand ' + name);
    note.textContent = 'Loading…';
    img.alt = name;
    img.src = url;
    if (dialog.open) {
      expanded.alt = name;
      expanded.src = url;
      scroll.classList.remove('zoomed');
      scroll.scrollTo(0, 0);
    }
  }
  img.onload = () => {
    note.textContent = 'Expand';
    advance();
  };
  img.onerror = () => {
    pause();
    note.textContent = 'Image unavailable. Refresh to retry.';
  };
  const manual = (at) => {
    pause();
    show(at);
  };
  select.onchange = () => manual(files.findIndex((a) => a.section === select.value));
  for (const b of section.querySelectorAll('[data-step]')) {
    b.disabled = files.length === 1;
    b.onclick = () => manual(index + Number(b.dataset.step));
  }
  section.onkeydown = (event) => {
    if (event.target === select) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      manual(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  main.onclick = () => {
    pause();
    dialog.showModal();
    show(index);
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  if (isPlan) {
    const zoom = document.createElement('button');
    zoom.className = 'hud-btn';
    zoom.textContent = 'Zoom';
    zoom.onclick = () => scroll.classList.toggle('zoomed');
    dialog.querySelector('.row-actions').append(zoom);
  }
  show(0);
}

export function homeTour(root, item, preview, unbranded) {
  const files = item.assets || [];
  root.classList.add('residential');
  root.innerHTML = `
    <header class="desk-top"><span class="wordmark"></span><nav class="row-actions"></nav></header>
    <article class="home-sheet">
      <div class="home-heading">
        <div><span class="eyebrow"></span><h1></h1></div>
        <strong></strong>
      </div>
      <div class="home-facts"></div>
      <section id="photography" class="property-gallery"></section>
      <p class="tour-description"></p>
      <dl></dl>
      <section id="walkthrough" class="home-section"><h2>Walkthrough</h2></section>
      <section id="levels" class="home-section property-gallery"></section>
      <section id="garden" class="home-section"></section>
      <section id="area" class="home-section">
        <span class="eyebrow">Around the property</span>
        <h2>Neighbourhood</h2><p></p>
        <div class="row-actions"><button class="hud-btn hud-btn-gold" id="aerial" hidden>Explore in 3D</button></div>
        <p class="map-note" role="status"></p>
      </section>
    </article>`;
  const find = (s) => root.querySelector(s);
  const nav = find('nav');
  find('.wordmark').textContent = preview ? 'Private preview' : unbranded ? 'Property tour' : 'PropView GTA';
  if (preview) link(nav, 'My listings', '?workspace=1');
  find('.home-heading .eyebrow').textContent = types[item.property_type];
  find('h1').textContent = item.title;
  find('strong').textContent = item.price;
  find('.tour-description').textContent = item.description;
  for (const [value, label] of [
    [item.bedrooms, 'bed'],
    [item.bathrooms, 'bath'],
    [item.area_sqft, 'sq ft'],
    [item.parking, 'parking'],
  ]) {
    if (value == null) continue;
    const fact = document.createElement('span');
    fact.textContent = value.toLocaleString('en-CA') + ' ' + label;
    find('.home-facts').append(fact);
  }
  for (const [key, label] of [
    ['lot', 'Lot dimensions'],
    ['garage', 'Garage'],
    ['basement', 'Basement'],
  ]) {
    if (!item[key]) continue;
    const term = document.createElement('dt'),
      detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = item[key];
    find('dl').append(term, detail);
  }
  if (!files.length) find('.tour-description').textContent += '\nAdd media before publishing.';
  gallery(
    find('#photography'),
    files.filter((a) => a.type === 'photo'),
    rooms,
  );
  gallery(
    find('#levels'),
    files.filter((a) => a.type === 'plan'),
    plans,
    true,
  );
  const video = files.find((a) => a.type === 'video');
  if (video) {
    const player = document.createElement('video');
    player.src = video.url;
    player.controls = player.playsInline = true;
    player.preload = 'none';
    player.onerror = () => {
      player.replaceWith('Video unavailable. Refresh to retry.');
    };
    find('#walkthrough').append(player);
  } else find('#walkthrough').remove();
  if (find('#levels')) link(nav, 'Floor plans', '#levels');
  link(nav, 'Backyard sun', '#garden');
  link(nav, 'Neighbourhood', '#area');
  if (!unbranded) {
    contact(find('article'), item);
    if (find('#showing')) link(find('.desk-top'), 'Contact', '#showing', true);
  }
  sunStudy(find('#garden'), item);
  const area = find('#area');
  area.querySelector('p').textContent = item.neighbourhood;
  const address = encodeURIComponent(item.title);
  const maps = 'https://www.google.com/maps/search/?api=1&query=';
  for (const [label, prefix] of [
    ['Map', ''],
    ['Parks', 'parks near '],
    ['Transit', 'transit stops near '],
    ['Shops', 'shops near '],
  ]) {
    const a = link(area.querySelector('.row-actions'), label, maps + encodeURIComponent(prefix) + address);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', label + ' in Google Maps (new tab)');
  }
  const aerial = find('#aerial');
  const note = find('.map-note');
  note.textContent = 'Map and nearby searches open Google Maps in a new tab.';
  if (item.lat != null && item.lng != null && import.meta.env.VITE_GOOGLE_MAPS_3D_TILES_KEY) {
    aerial.hidden = false;
    aerial.onclick = async () => {
      aerial.disabled = true;
      try {
        const { openAerial } = await import('./aerial.js');
        openAerial(root, item);
      } catch {
        note.textContent = '3D unavailable. Choose Map to open the address in Google Maps.';
      } finally {
        aerial.disabled = false;
      }
    };
  }
}
