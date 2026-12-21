import {
  types,
  rooms,
  plans,
  contacts,
  homeFields,
  sectionAt,
  fileKind,
  lookupAddress,
  homePhotoLimit,
} from './property.js';

export function setupEditor(form) {
  const el = (id) => form.querySelector('#' + id);
  const f = form.elements;
  const isHome = () => f.property_type.value !== 'condo';
  for (const [key, label] of Object.entries(types)) f.property_type.add(new Option(label, key));
  let search, home, editing;
  const matches = el('matches');

  function cancelSearch() {
    search?.abort();
    matches.replaceChildren();
  }
  function clearLocation() {
    cancelSearch();
    f.lat.value = f.lng.value = '';
  }
  f.title.oninput = () => {
    if (isHome()) clearLocation();
  };
  el('find-pin').onclick = async () => {
    cancelSearch();
    const address = f.title.value.trim();
    if (!address) return f.title.focus();
    search = new AbortController();
    const { signal } = search;
    const timeout = setTimeout(() => search?.signal === signal && search.abort('timeout'), 12000);
    matches.textContent = 'Looking for a street address…';
    try {
      const results = await lookupAddress(address, signal);
      if (signal.aborted) return;
      matches.textContent = results.length
        ? 'Choose an estimated map position'
        : 'No matching address. Try the street number, street and city, or enter coordinates below.';
      for (const result of results) {
        const button = document.createElement('button');
        button.className = 'hud-btn';
        button.type = 'button';
        button.textContent = result.name;
        button.onclick = () => {
          f.lat.value = result.lat.toFixed(7);
          f.lng.value = result.lng.toFixed(7);
          matches.textContent = 'Estimated position selected. Check the coordinates below.';
          el('coordinates').open = true;
          f.lat.focus();
        };
        matches.append(button);
      }
    } catch {
      if (!signal.aborted || signal.reason === 'timeout')
        matches.textContent = 'Search unavailable. Enter coordinates below or save without a map.';
    } finally {
      clearTimeout(timeout);
    }
  };

  function uploads() {
    const list = el('uploads');
    list.replaceChildren();
    const labels = home
      ? { ...rooms, ...plans }
      : { photo: 'Listing photos', balcony: 'Balcony photo', plan: 'Floor plan' };
    labels.video = 'Walkthrough video';
    el('media-limit').textContent = home
      ? 'Up to ' +
        homePhotoLimit +
        ' photos across all rooms. The first exterior photo opens the tour. Add one plan per level.'
      : 'Up to 12 listing photos.';
    for (const [section, label] of Object.entries(labels)) {
      const count = editing?.media.filter((_, i) => sectionAt(editing, i) === section).length;
      const box = document.createElement('div');
      const field = document.createElement('label');
      field.className = 'form-field';
      const title = document.createElement('span');
      title.textContent = label;
      const input = document.createElement('input');
      input.name = section;
      input.type = 'file';
      input.accept = section === 'video' ? 'video/mp4' : 'image/png,image/jpeg,image/webp';
      input.multiple = fileKind(section) === 'photo';
      field.append(title, input);
      box.append(field);
      if (count) {
        const remove = document.createElement('label');
        remove.className = 'remove-media';
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.name = 'remove_' + section;
        check.onchange = () => {
          input.disabled = check.checked;
        };
        remove.append(check, 'Remove saved ' + label.toLowerCase() + ' (' + count + ')');
        box.append(remove);
      }
      list.append(box);
    }
  }

  function sync() {
    const absolute = !home && f.corridor.value === 'absolute-world';
    el('coordinates').hidden = absolute;
    f.lat.disabled = f.lng.disabled = absolute;
    f.floor.max = absolute ? 56 : 100;
    for (const input of [f.floor, f.corridor]) {
      input.disabled = input.closest('label').hidden = home;
    }
    f.exposure.required = !home;
    f.exposure.options[0].text = home ? 'Unknown' : 'Choose direction';
    el('orientation-label').textContent = home ? 'Backyard faces (optional)' : 'Exposure';
    el('address-label').textContent = home ? 'Street address and city' : 'Street address and suite';
    f.title.placeholder = home ? 'Street number, street, city, ON' : '60 Absolute Avenue, Suite 3804';
    for (const node of form.querySelectorAll('[data-house]')) node.hidden = !home;
    for (const node of form.querySelectorAll('[data-condo]')) node.hidden = home;
    for (const name of homeFields) f[name].disabled = !home;
  }
  f.corridor.onchange = sync;
  f.property_type.onchange = () => {
    if (home === isHome()) {
      previousType = f.property_type.value;
      return;
    }
    if (Array.from(form.querySelectorAll('input[type=file]')).some((input) => input.files.length)) {
      f.property_type.value = home ? previousType : 'condo';
      el('editor-note').textContent = 'Clear selected uploads before switching between a condo and a house.';
      return;
    }
    home = isHome();
    previousType = f.property_type.value;
    clearLocation();
    f.exposure.value = '';
    sync();
    uploads();
  };
  let previousType;
  const keys = [
    'title',
    'mls_number',
    'price',
    'floor',
    'corridor',
    'exposure',
    'description',
    'lat',
    'lng',
    'property_type',
    ...homeFields,
    ...contacts,
  ];
  return {
    reset(row, groups = {}) {
      editing = row;
      cancelSearch();
      if (row) for (const key of keys) f[key].value = row[key] ?? '';
      previousType = f.property_type.value;
      home = isHome();
      for (const option of f.property_type.options)
        option.disabled = Boolean(row?.media.length) && (option.value === 'condo') === home;
      el('contact-details').open = Boolean(row && contacts.some((k) => row[k]));
      sync();
      uploads();
      for (const [section, files] of Object.entries(groups)) {
        const transfer = new DataTransfer();
        for (const file of files) transfer.items.add(file);
        f[section].files = transfer.files;
      }
    },
    values() {
      const fields = {};
      for (const key of keys) fields[key] = f[key].disabled ? null : f[key].value.trim() || null;
      fields.description ||= '';
      if (fields.mls_number) fields.mls_number = fields.mls_number.toUpperCase();
      if (!fields.title || !fields.price) throw Error('Enter an address and price.');
      if (Boolean(fields.lat) !== Boolean(fields.lng)) {
        el('coordinates').open = true;
        throw Error('Supply both coordinates or leave both blank.');
      }
      for (const key of ['lat', 'lng', 'floor', 'parking', 'area_sqft', 'bathrooms'])
        if (fields[key] !== null) fields[key] = Number(fields[key]);
      const groups = {};
      for (const input of el('uploads').querySelectorAll('input[type=file]'))
        groups[input.name] = input.disabled ? null : Array.from(input.files);
      return { fields, groups };
    },
  };
}
