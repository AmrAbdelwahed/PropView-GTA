import html from './dialog.html?raw';
import './import.css';
import example from './listing-template.csv?raw';
import { types, rooms, plans } from '../property.js';
import { validateFiles } from '../api.js';
import { prepare } from './files.js';

export function openImport(root, finish) {
  if (root.querySelector('#import-home')) return;
  root.insertAdjacentHTML('beforeend', html);
  const dialog = root.querySelector('#import-home');
  const find = (s) => dialog.querySelector(s);
  const source = find('#import-source'),
    review = find('#import-review');
  const input = find('#import-ref'),
    drop = find('#import-drop'),
    picker = drop.querySelector('input');
  const status = find('#import-status'),
    list = find('#photo-labels'),
    type = find('#import-type');
  const controller = new AbortController();
  const files = [];
  const thumbs = [];
  let result;
  const clear = () => {
    result = null;
    list.replaceChildren();
    for (const url of thumbs.splice(0)) URL.revokeObjectURL(url);
  };
  dialog.onclose = () => {
    controller.abort();
    clear();
    dialog.remove();
  };
  find('.icon-close-btn').onclick = () => dialog.close();
  const template = find('#import-template');
  template.href = URL.createObjectURL(new Blob([example], { type: 'text/csv' }));
  template.download = 'listing-template.csv';
  dialog.addEventListener('close', () => URL.revokeObjectURL(template.href));
  for (const [key, label] of Object.entries(types)) if (key !== 'condo') type.add(new Option(label, key));

  function selection() {
    const selected = find('#selected-files');
    selected.replaceChildren();
    for (const [i, file] of files.entries()) {
      const row = document.createElement('div'),
        name = document.createElement('span'),
        button = document.createElement('button');
      name.textContent = file.name;
      button.type = 'button';
      button.className = 'text-action';
      button.textContent = 'Remove';
      button.setAttribute('aria-label', 'Remove ' + file.name);
      button.onclick = () => {
        files.splice(i, 1);
        selection();
        picker.focus();
      };
      row.append(name, button);
      selected.append(row);
    }
    status.textContent = '';
  }
  const add = (chosen) => {
    files.push(...chosen);
    picker.value = '';
    selection();
  };
  picker.onchange = () => add(picker.files);
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add('over');
  };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    if (!source.inert) add(e.dataTransfer.files);
  };
  find('#import-example').onclick = () => {
    if (files.some((f) => /\.(csv|pdf)$/i.test(f.name)) || input.value.trim()) {
      report('Remove the current sheet and clear the reference to try the example.');
      return;
    }
    input.value = 'W14234538';
    add([new File([example], '5112 Oscar Peterson · example.csv')]);
  };
  function report(message) {
    status.textContent = message;
    status.focus();
  }
  function showReview(on) {
    source.hidden = on;
    review.hidden = !on;
    find('#import-step').textContent = 'Residential · ' + (on ? '2' : '1') + ' of 3';
    find('#import-title').textContent = on ? 'Check your import' : 'Import a listing';
    status.textContent = '';
    (on ? type : input).focus({ preventScroll: true });
    find('.modal-inner').scrollTop = 0;
  }
  find('#import-back').onclick = () => {
    clear();
    showReview(false);
  };
  function display({ fields, items, duplicates, bytes, original }) {
    const summary = find('#import-summary');
    summary.querySelector('strong').textContent = fields.title || 'Add an address in the next step';
    summary.querySelector('p').textContent = [
      fields.mls_number,
      fields.price || 'Price missing',
      fields.bedrooms && fields.bedrooms + ' bed',
      fields.bathrooms && fields.bathrooms + ' bath',
    ]
      .filter(Boolean)
      .join(' · ');
    type.value = fields.property_type || '';
    find('#import-photos').hidden = !items.length;
    const size = (n) => (n < 1024 ** 2 ? Math.ceil(n / 1024) + ' KB' : (n / 1024 ** 2).toFixed(1) + ' MB');
    find('#import-photos .eyebrow').textContent =
      items.length +
      (items.length === 1 ? ' image' : ' images') +
      ' · ' +
      duplicates +
      (duplicates === 1 ? ' duplicate' : ' duplicates') +
      ' removed · ' +
      size(original) +
      ' to ' +
      size(bytes);
    for (const item of items) {
      const label = document.createElement('label');
      label.className = 'form-field';
      const img = new Image();
      img.loading = 'lazy';
      img.alt = '';
      img.src = URL.createObjectURL(item.thumb);
      thumbs.push(img.src);
      const name = document.createElement('span');
      name.textContent = item.name;
      const select = document.createElement('select');
      for (const [key, title] of Object.entries(rooms)) select.add(new Option(title, key));
      for (const [key, title] of Object.entries(plans)) select.add(new Option('Plan · ' + title, key));
      select.add(new Option('Skip image', ''));
      select.value = item.section;
      select.onchange = () => (item.section = select.value);
      label.append(img, name, select);
      list.append(label);
    }
    showReview(true);
  }
  source.onsubmit = async (event) => {
    event.preventDefault();
    source.inert = true;
    const progress = (msg) => (status.textContent = msg);
    progress('Reading your files…');
    status.scrollIntoView({ block: 'nearest' });
    try {
      result = await prepare(input.value, files, progress, controller.signal);
      if (dialog.open) display(result);
    } catch (error) {
      clear();
      if (dialog.open) report(error.message);
    } finally {
      source.inert = false;
    }
  };
  review.onsubmit = (event) => {
    event.preventDefault();
    const groups = {};
    for (const { section, file } of result.items) if (section) (groups[section] ??= []).push(file);
    try {
      validateFiles(groups, true);
      const fields = { ...result.fields, property_type: type.value };
      dialog.close();
      finish({ fields, groups });
    } catch (error) {
      report(error.message);
    }
  };
  dialog.showModal();
}
