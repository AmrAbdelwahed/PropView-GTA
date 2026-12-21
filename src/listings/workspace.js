import template from './workspace.html?raw';
import googleButton from './google-signin.png';
import { mine, change, saveDraft, deleteDraft } from './api.js';

const el = (id) => document.getElementById(id);
const home = new URL(location.pathname, location.origin);
const workspace = home.href + '?workspace=1';
const fields = ['title', 'price', 'floor', 'corridor', 'exposure', 'description', 'lat', 'lng'];

function confirmAction(label, message) {
  const dialog = el('confirmation');
  el('confirm-title').textContent = label + '?';
  el('confirm-detail').textContent = message;
  el('confirm-action').textContent = label;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true }),
  );
}

function message(error) {
  return error.code === 'PGRST116'
    ? 'This listing changed. Reload and try again.'
    : error.message || 'Could not reach the listing service. Please retry.';
}

export async function openWorkspace(root, db) {
  root.innerHTML = template;
  const auth = el('auth-form'),
    form = el('listing-form'),
    editor = el('edit-listing');
  const status = el('desk-status'),
    note = el('auth-note'),
    logout = el('sign-out');
  const email = auth.elements.email,
    password = auth.elements.password;
  const submit = el('auth-submit');
  let user,
    mode,
    editing,
    revision = 0;
  const url = new URL(location.href);
  const googleEnabled = import.meta.env.VITE_GOOGLE_AUTH_ENABLED === 'true';
  const teamEmail = googleEnabled && import.meta.env.VITE_TEAM_EMAIL_ONLY === 'true';
  const labels = {
    google: 'Sign in or create an account',
    login: 'Sign in',
    signup: 'Create account',
    reset: 'Send reset link',
    recover: 'Set new password',
  };
  const fragment = new URLSearchParams(url.hash.slice(1));
  const redirectError = url.searchParams.get('error') || fragment.get('error');
  const badRedirect =
    redirectError || url.searchParams.has('error_description') || fragment.has('error_description');
  const google = el('google-login');
  if (googleEnabled) google.querySelector('img').src = googleButton;
  const team = el('team-login');
  const setBusy = (busy) => {
    for (const button of auth.querySelectorAll('button')) button.disabled = busy;
    auth.setAttribute('aria-busy', String(busy));
  };

  function showAuth(next, info = '') {
    mode = next;
    const googleOnly = next === 'google';
    el('auth').hidden = false;
    el('listings').hidden = logout.hidden = true;
    el('auth-title').textContent = submit.textContent = labels[next];
    note.textContent = info;
    password.value = '';
    password.disabled = password.parentElement.hidden = googleOnly || next === 'reset';
    password.autocomplete = next === 'login' ? 'current-password' : 'new-password';
    password.minLength = next === 'login' ? 1 : 10;
    password.placeholder = next === 'login' ? '' : 'At least 10 characters';
    email.disabled = email.parentElement.hidden = googleOnly || next === 'recover';
    submit.disabled = submit.hidden = googleOnly;
    el('reset').hidden = next !== 'login';
    el('switch-auth').hidden = googleOnly || next === 'recover';
    el('switch-auth').textContent = next === 'login' ? 'Create an account' : 'Back to sign in';
    google.hidden = teamEmail ? !googleOnly : !googleEnabled || !['login', 'signup'].includes(next);
    team.hidden = !teamEmail || next === 'recover';
    team.textContent = googleOnly ? 'Team email sign-in' : 'Back to Google sign-in';
    el('team-note').hidden = team.hidden || googleOnly;
  }
  team.onclick = () => {
    showAuth(mode === 'google' ? 'login' : 'google');
    (mode === 'google' ? google : email).focus();
  };
  el('switch-auth').onclick = () => showAuth(mode === 'login' ? 'signup' : 'login');
  el('reset').onclick = () => showAuth('reset');
  google.onclick = async () => {
    setBusy(true);
    note.textContent = 'Opening Google…';
    try {
      const { error } = await db.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: workspace },
      });
      if (error) throw error;
    } catch {
      note.textContent = 'Google sign-in could not start. Please try again.';
      setBusy(false);
    }
  };
  auth.onsubmit = async (event) => {
    event.preventDefault();
    if (mode === 'google') return;
    const credentials = { email: email.value.trim(), password: password.value };
    note.textContent = 'Please wait…';
    setBusy(true);
    try {
      const { data, error } = await (mode === 'signup'
        ? db.auth.signUp({ ...credentials, options: { emailRedirectTo: workspace } })
        : mode === 'reset'
          ? db.auth.resetPasswordForEmail(credentials.email, { redirectTo: home.href + '?workspace=recover' })
          : mode === 'recover'
            ? db.auth.updateUser({ password: credentials.password })
            : db.auth.signInWithPassword(credentials));
      if (error) throw error;
      password.value = '';
      if (mode === 'reset')
        showAuth('login', 'If this email is registered, check your inbox for a reset link.');
      else if (mode === 'signup' && !data.session)
        showAuth('login', 'Check your email and confirm your account in this browser.');
      else await dashboard(data.user);
    } catch (error) {
      note.textContent = message(error);
    } finally {
      setBusy(false);
    }
  };
  logout.onclick = async () => {
    const { error } = await db.auth.signOut({ scope: 'local' });
    if (error) status.textContent = message(error);
    else location.replace(workspace);
  };

  function syncLocation() {
    const absolute = form.elements.corridor.value === 'absolute-world';
    el('coordinates').hidden = absolute;
    form.elements.lat.disabled = form.elements.lng.disabled = absolute;
    form.elements.floor.max = absolute ? 56 : 100;
  }
  form.elements.corridor.onchange = syncLocation;
  function edit(row) {
    editing = row;
    form.reset();
    el('coordinates').open = row?.lat != null;
    el('editor-note').textContent = '';
    el('editor-title').textContent = row ? 'Edit draft' : 'New listing';
    el('retained').textContent = row?.media.length
      ? 'Saved files (' + row.media.length + '). New uploads replace only the selected categories.'
      : '';
    if (row) for (const key of fields) form.elements[key].value = row[key] ?? '';
    syncLocation();
    editor.showModal();
    editor.querySelector('.modal-inner').scrollTop = 0;
  }
  el('new-listing').onclick = () => edit(null);
  editor.querySelector('[data-close]').onclick = () => editor.close();
  editor.oncancel = (event) => {
    if (form.inert) event.preventDefault();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(fields.map((key) => [key, form.elements[key].value.trim()]));
    if (values.corridor === 'absolute-world') values.lat = values.lng = '';
    const files = Object.fromEntries(
      ['photo', 'balcony', 'plan', 'video'].map((k) => [k, Array.from(form.elements[k].files)]),
    );
    const info = el('editor-note');
    if (!values.title || !values.price) {
      info.textContent = 'Enter an address and price.';
      return;
    }
    if (Boolean(values.lat) !== Boolean(values.lng)) {
      info.textContent = 'Supply both coordinates or leave both blank.';
      return;
    }
    for (const key of ['lat', 'lng', 'floor']) values[key] = values[key] ? Number(values[key]) : null;
    form.inert = true;
    editor.querySelector('[data-close]').disabled = true;
    info.textContent = 'Saving your private draft…';
    try {
      await saveDraft(db, editing, values, files);
      editor.close();
      await dashboard(user, 'Private draft saved.');
    } catch (error) {
      info.textContent = message(error);
    } finally {
      form.inert = false;
      editor.querySelector('[data-close]').disabled = false;
    }
  };

  function listing(row) {
    const item = document.createElement('article');
    item.innerHTML =
      '<div><span class="eyebrow"></span><h2></h2><p></p></div><div class="row-actions"></div>';
    item.querySelector('.eyebrow').textContent = row.status;
    item.querySelector('h2').textContent = row.title;
    item.querySelector('p').textContent = [
      row.price,
      'Floor ' + row.floor,
      row.exposure,
      row.media.length + ' files',
    ].join(' · ');
    const actions = item.querySelector('.row-actions');
    const link = home.href + '?tour=' + row.id;
    function button(label, run, primary = false) {
      const btn = document.createElement('button');
      btn.className = 'hud-btn' + (primary ? ' hud-btn-gold' : '');
      btn.textContent = label;
      btn.onclick = async () => {
        actions.inert = true;
        try {
          await run();
        } catch (error) {
          status.textContent = message(error);
          status.focus();
        } finally {
          actions.inert = false;
        }
      };
      actions.append(btn);
    }
    function transition(label, target, warning) {
      button(
        label,
        async () => {
          if (warning && !(await confirmAction(label, warning))) return;
          await change(db, row, { status: target });
          await dashboard(
            user,
            {
              draft: 'Listing saved as a private draft.',
              published: 'Listing published.',
              archived: 'Listing archived.',
            }[target],
          );
        },
        target === 'published',
      );
    }
    const view = document.createElement('a');
    view.className = 'hud-btn';
    view.textContent = row.status === 'published' ? 'View tour' : 'Preview';
    view.href = row.status === 'published' ? link : home.href + '?draft=' + row.id;
    actions.append(view);
    if (row.status === 'published') {
      for (const unbranded of [false, true]) {
        button(
          unbranded ? 'Copy unbranded link' : 'Copy link',
          async () => {
            const address = link + (unbranded ? '&mls=unbranded' : '');
            try {
              await navigator.clipboard.writeText(address);
              status.textContent = 'Tour link copied.';
            } catch {
              window.prompt('Copy this tour link', address);
            }
          },
          !unbranded,
        );
      }
      transition(
        'Unpublish',
        'draft',
        'The public link will stop opening. Existing media links may remain available temporarily.',
      );
    } else if (row.status === 'draft') {
      button('Edit', () => edit(row));
      if (row.media.length)
        transition(
          'Publish',
          'published',
          'Anyone with this link can see the listing details and uploaded media. Confirm you have permission to share them.',
        );
      else item.querySelector('p').textContent += ' · Add media to publish';
    } else {
      transition('Restore', 'draft');
      button('Delete', async () => {
        if (
          !(await confirmAction(
            'Delete listing',
            'Permanently remove this listing and its media? This cannot be undone.',
          ))
        )
          return;
        await deleteDraft(db, row);
        await dashboard(user, 'Listing deleted.');
      });
    }
    if (row.status !== 'archived')
      transition('Archive', 'archived', row.status === 'published' && 'The public link will stop opening.');
    return item;
  }

  async function dashboard(current, info = '') {
    const request = ++revision;
    user = current;
    el('owner').textContent = current.email;
    el('auth').hidden = true;
    logout.hidden = el('listings').hidden = false;
    status.textContent = 'Loading listings…';
    el('empty-list').hidden = true;
    el('listing-rows').replaceChildren();
    try {
      const rows = await mine(db);
      if (request !== revision) return;
      el('listing-rows').replaceChildren(...rows.map(listing));
      el('empty-list').hidden = Boolean(rows.length);
      status.textContent = info;
    } catch (error) {
      status.textContent = message(error);
    }
  }
  let recovering = false;
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    if (user && (!session || session.user.id !== user.id)) location.replace(workspace);
  });
  const { data, error } = await db.auth.getSession();
  history.replaceState(null, '', workspace);
  status.textContent = '';
  if (data.session && !badRedirect) {
    if (recovering || (url.searchParams.has('code') && url.searchParams.get('workspace') === 'recover'))
      showAuth('recover');
    else await dashboard(data.session.user);
  } else
    showAuth(
      teamEmail ? 'google' : 'login',
      redirectError === 'access_denied'
        ? 'Sign-in was canceled. You can try again.'
        : error || badRedirect || url.searchParams.has('code')
          ? 'The sign-in link could not be used. Request a new link in this browser.'
          : '',
    );
}
