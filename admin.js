/* ==========================================================================
   STUDIO (admin.html): the owner's side of the listening room.
   Log in → projects → create / edit (tracks, cover, access code, downloads)
   → Insights (plays, listeners, saves, downloads, comments, live activity).

   Routes (hash):  #            projects
                   #new         new project
                   #edit=<id>   edit project
                   #insights=<id>
   ========================================================================== */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const cfg = window.OCOMPOS_SUPABASE || {};
const app = document.getElementById('app');
const BUCKET = 'rooms';

if (!cfg.url || !cfg.anonKey) {
  app.innerHTML = '<h1>Studio</h1><p class="empty">Add your Supabase URL and anon key to <code>supabase-config.js</code> first (see <code>supabase/README.md</code>).</p>';
  throw new Error('supabase-config.js is empty');
}

const sb = createClient(cfg.url, cfg.anonKey);

// --------------------------------------------------------------------------
// Tiny DOM helpers (no innerHTML with data: names and comments are untrusted)
// --------------------------------------------------------------------------
function h(tag, props, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}
const mount = (...nodes) => app.replaceChildren(...nodes);

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function fail(err) {
  console.error(err);
  toast(err && err.message ? err.message : 'Something went wrong');
}

const fmtTime = (s) => (s == null || !isFinite(s) ? '' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'));
const fmtAgo = (iso) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 604800) return Math.floor(s / 86400) + ' d ago';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const listenUrl = (slug) => new URL('listen.html?p=' + encodeURIComponent(slug), location.href).href;
const ext = (name) => (name.match(/\.([a-z0-9]{1,5})$/i) || [, 'bin'])[1].toLowerCase();
const randomCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
// Bilingual, since artists may read either; ready to paste into WhatsApp/Instagram.
const inviteText = (title, link, code) =>
  `🎧 ${title}\nÉcoute privée / Private listen:\n${link}\nCode : ${code}`;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

async function signedUrl(path, ttl = 3600) {
  if (!path) return null;
  const { data } = await sb.storage.from(BUCKET).createSignedUrl(path, ttl);
  return data ? data.signedUrl : null;
}

function coverEl(url, cls = 'cover') {
  return url ? h('img', { class: cls, src: url, alt: '' }) : h('div', { class: cls, 'aria-hidden': 'true' });
}

function audioDuration(file) {
  return new Promise((resolve) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    const done = (v) => { URL.revokeObjectURL(url); resolve(v); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? Math.round(a.duration) : null);
    a.onerror = () => done(null);
    a.src = url;
  });
}

async function copy(text, label = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch (e) { prompt('Copy this:', text); }
}

// --------------------------------------------------------------------------
// Auth
// --------------------------------------------------------------------------
const signoutBtn = document.getElementById('signout');
signoutBtn.addEventListener('click', async () => { await sb.auth.signOut(); location.hash = ''; route(); });

function loginView(message) {
  signoutBtn.hidden = true;
  document.body.classList.add('is-login');
  const msg = h('p', { class: 'msg is-error', role: 'alert' }, message || '');
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'username', required: true });
  const pass = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn login-btn', type: 'submit' }, 'Log in');
  const form = h('form', {
    class: 'login-card',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      msg.textContent = '';
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      btn.disabled = false;
      if (error) { msg.textContent = error.message; return; }
      route();
    },
  },
    h('p', { class: 'kicker' }, 'Studio'),
    h('h1', null, 'Welcome back'),
    h('p', { class: 'login-lead' }, 'Your projects, listeners and plays.'),
    h('label', { class: 'field' }, h('span', null, 'Email'), email),
    h('label', { class: 'field' }, h('span', null, 'Password'), pass),
    msg,
    btn,
  );
  mount(h('section', { class: 'login' },
    h('div', { class: 'login-sky', 'aria-hidden': 'true' }, h('i', { class: 'login-mist' }), h('i', { class: 'login-flash' })),
    h('img', { class: 'login-logo', src: 'resource/logo-ocompos.webp', alt: 'Ocompos', width: 1100, height: 378 }),
    form));
  email.focus();
}

async function requireOwner() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { loginView(); return false; }
  const { data } = await sb.from('admins').select('user_id').eq('user_id', session.user.id).maybeSingle();
  if (!data) {
    signoutBtn.hidden = false;
    mount(h('h1', null, 'Not an owner'),
      h('p', { class: 'empty' }, `You're logged in as ${session.user.email}, but this account isn't in the admins table. Run the "make me the owner" SQL from supabase/README.md.`));
    return false;
  }
  signoutBtn.hidden = false;
  return true;
}

// --------------------------------------------------------------------------
// Router
// --------------------------------------------------------------------------
let live = null;  // realtime channel of the open Insights view

async function route() {
  if (live) { sb.removeChannel(live); live = null; }
  document.body.classList.remove('is-login');
  if (!(await requireOwner())) return;
  const hash = location.hash.slice(1);
  const [view, id] = hash.split('=');
  try {
    if (view === 'new') return newProjectView();
    if (view === 'edit' && id) return editView(id);
    if (view === 'insights' && id) return insightsView(id);
    if (view === 'site') return siteView();
    return listView();
  } catch (e) { fail(e); }
}
window.addEventListener('hashchange', route);
sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') loginView(); });

const nav = (hash) => { if (location.hash === '#' + hash) route(); else location.hash = hash; };

// --------------------------------------------------------------------------
// Dashboard (home): site visitors at a glance, then the projects
// --------------------------------------------------------------------------
async function listView() {
  const { data: projects, error } = await sb.from('projects')
    .select('id, slug, title, artist, cover_path, is_active, created_at, tracks(count)')
    .order('created_at', { ascending: false });
  if (error) return fail(error);

  const since14 = new Date(Date.now() - 14 * 86400000).toISOString();
  const [{ data: plays }, { data: siteEv }, { data: siteVis }] = await Promise.all([
    sb.from('events').select('project_id, listener_id, created_at, listeners(is_owner)').eq('type', 'play'),
    sb.from('site_events').select('id, visitor_id, type, label, source, created_at').gte('created_at', since14)
      .order('created_at', { ascending: false }).limit(3000),
    sb.from('site_visitors').select('id, known_name, city, country, device').order('last_seen', { ascending: false }).limit(500),
  ]);
  const playCount = {};
  const roomPlays = (plays || []).filter((e) => !(e.listeners && e.listeners.is_owner));
  roomPlays.forEach((e) => { playCount[e.project_id] = (playCount[e.project_id] || 0) + 1; });

  const covers = await Promise.all(projects.map((p) => signedUrl(p.cover_path)));

  // --- Dashboard: the landing page and the rooms at a glance ---
  const ev = siteEv || [];
  const vById = new Map((siteVis || []).map((v) => [v.id, v]));
  const weekAgo = Date.now() - 7 * 86400000;
  const inWeek = (e) => new Date(e.created_at).getTime() >= weekAgo;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const perDay = Array(14).fill(0);
  ev.filter((e) => e.type === 'visit').forEach((e) => {
    const d = new Date(e.created_at); d.setHours(0, 0, 0, 0);
    const back = Math.round((today - d) / 86400000);
    if (back >= 0 && back < 14) perDay[13 - back]++;
  });
  const dayMax = Math.max(1, ...perDay);
  const n7 = (type) => ev.filter((e) => e.type === type && inWeek(e)).length;
  const who = (id) => {
    const v = vById.get(id);
    return (v && v.known_name) || 'A visitor' + (v && (v.city || v.country) ? ' from ' + (v.city || v.country) : '');
  };
  const verb = (e) => ({
    visit: e.source && e.source !== 'Direct' ? 'arrived from ' + e.source : 'came straight to the site',
    play: 'played ' + (e.label || 'a track'),
    book: 'tapped Book on WhatsApp',
    youtube: 'opened YouTube',
  }[e.type] || e.type);
  const icon = { visit: 'open', play: 'play', book: 'book', youtube: 'yt' };
  const feed = ev.slice(0, 8);

  const dashboard = h('section', { class: 'dash' },
    h('div', { class: 'stats' },
      h('button', { class: 'stat stat--hero stat--link', type: 'button', onclick: () => nav('site') },
        h('span', null, 'Site visits, 7 days'),
        h('strong', null, n7('visit')),
        h('em', null, perDay[13] + ' today · ' + new Set(ev.filter(inWeek).map((e) => e.visitor_id)).size + ' people this week'),
        h('div', { class: 'spark', role: 'img', 'aria-label': 'Site visits per day, last 14 days: ' + perDay.join(', ') },
          perDay.map((n) => h('i', { class: n ? 'on' : null, style: 'height:' + Math.max(8, Math.round((n / dayMax) * 100)) + '%' })))),
      [['Book taps, 7 days', n7('book')], ['Plays on the site, 7 days', n7('play')],
        ['Room plays, 7 days', roomPlays.filter(inWeek).length], ['Projects open', projects.filter((p) => p.is_active).length]]
        .map(([label, n]) => h('div', { class: 'stat' }, h('span', null, label), h('strong', null, n)))),
    h('div', { class: 'dash-feed' },
      h('div', { class: 'dash-feed-head' },
        h('h2', null, 'Right now on the site'),
        h('button', { class: 'link-btn', type: 'button', onclick: () => nav('site') }, 'All visitors →')),
      feed.length
        ? h('ul', { class: 'rows' }, feed.map((e) => h('li', { class: 'row-item' },
          h('span', { class: 'activity-icon is-' + (icon[e.type] || 'open'), 'aria-hidden': 'true' }),
          h('div', { class: 'title', style: 'min-width:0' }, h('strong', null, who(e.visitor_id)), ' ', verb(e)),
          h('span', { class: 'right' }, fmtAgo(e.created_at)))))
        : h('p', { class: 'empty' }, 'No visits yet. They show up here, live, as soon as someone opens the site.')));

  let pending;
  if (live) { sb.removeChannel(live); live = null; }
  live = sb.channel('dash').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'site_events' }, () => {
    clearTimeout(pending);
    pending = setTimeout(() => { if (!location.hash || location.hash === '#') listView(); }, 800);
  }).subscribe();

  mount(
    h('div', { class: 'admin-bar' },
      h('h1', null, 'Dashboard'),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => nav('site') }, 'Site visitors')),
    dashboard,
    h('div', { class: 'admin-bar admin-bar--sub' },
      h('h2', { class: 'section-h' }, 'Projects'),
      h('button', { class: 'btn', type: 'button', onclick: () => nav('new') }, 'New project')),
    projects.length
      ? h('div', { class: 'project-grid' }, projects.map((p, i) =>
        h('button', { class: 'project-card', type: 'button', onclick: () => nav('insights=' + p.id) },
          coverEl(covers[i]),
          h('div', null,
            h('strong', null, p.title),
            h('span', null, [
              (p.tracks && p.tracks[0] ? p.tracks[0].count : 0) + ' tracks',
              (playCount[p.id] || 0) + ' plays',
              p.is_active ? null : 'closed',
            ].filter(Boolean).join(' · '))))))
      : h('p', { class: 'empty' }, 'No projects yet. Create one, upload the tracks, then send the invite.'),
  );
}

// --------------------------------------------------------------------------
// New project
// --------------------------------------------------------------------------
function newProjectView() {
  const title = h('input', { class: 'input', required: true, maxLength: 120, placeholder: 'With Carty' });
  const artist = h('input', { class: 'input', maxLength: 120, placeholder: 'Carty' });
  const slug = h('input', { class: 'input', required: true, maxLength: 60, pattern: '[a-z0-9][a-z0-9-]{1,59}', placeholder: 'with-carty' });
  const pass = h('input', { class: 'input', required: true, inputMode: 'numeric', maxLength: 8, autocomplete: 'off', value: randomCode() });
  pass.addEventListener('input', () => { pass.value = pass.value.replace(/\D+/g, ''); });
  const msg = h('p', { class: 'msg is-error', role: 'alert' });
  let slugTouched = false;
  title.addEventListener('input', () => { if (!slugTouched) slug.value = slugify(title.value); });
  slug.addEventListener('input', () => { slugTouched = true; slug.value = slugify(slug.value); });

  const btn = h('button', { class: 'btn', type: 'submit' }, 'Create project');
  mount(
    h('button', { class: 'btn btn--ghost btn--small back', type: 'button', onclick: () => nav('') }, '← Projects'),
    h('form', {
      class: 'panel',
      onsubmit: async (e) => {
        e.preventDefault();
        msg.textContent = '';
        if (!title.value.trim() || !slug.value || !/^\d{4,8}$/.test(pass.value)) { msg.textContent = 'Title, link name and a 4-digit code are needed.'; return; }
        btn.disabled = true;
        const { data, error } = await sb.from('projects')
          .insert({ title: title.value.trim(), artist: artist.value.trim() || null, slug: slug.value })
          .select('id').single();
        if (error) {
          btn.disabled = false;
          msg.textContent = error.code === '23505' ? 'That link name is taken. Pick another.' : error.message;
          return;
        }
        const { error: pErr } = await sb.rpc('set_project_password', { p_project: data.id, p_password: pass.value });
        if (pErr) fail(pErr);
        nav('edit=' + data.id);
      },
    },
      h('h1', null, 'New project'),
      h('div', { class: 'form-grid' },
        h('label', { class: 'field' }, h('span', null, 'Title'), title),
        h('label', { class: 'field' }, h('span', null, 'Artist'), artist),
        h('label', { class: 'field' }, h('span', null, 'Link name (in the URL)'), slug),
        h('label', { class: 'field' }, h('span', null, 'Access code (4 digits)'), pass)),
      msg,
      h('div', null, btn)),
  );
  title.focus();
}

// --------------------------------------------------------------------------
// Edit project
// --------------------------------------------------------------------------
async function editView(id) {
  const [{ data: p, error }, { data: tracks }, { data: code }] = await Promise.all([
    sb.from('projects').select('*').eq('id', id).single(),
    sb.from('tracks').select('*').eq('project_id', id).order('position').order('created_at'),
    sb.rpc('project_code', { p_project: id }),
  ]);
  if (error) return fail(error);
  const coverUrl = await signedUrl(p.cover_path);
  const link = listenUrl(p.slug);

  // --- details ---
  const title = h('input', { class: 'input', value: p.title, maxLength: 120 });
  const artist = h('input', { class: 'input', value: p.artist || '', maxLength: 120 });
  const slug = h('input', { class: 'input', value: p.slug, maxLength: 60 });
  slug.addEventListener('input', () => { slug.value = slugify(slug.value); });
  const downloads = h('input', { type: 'checkbox', checked: p.downloads_enabled });
  const active = h('input', { type: 'checkbox', checked: p.is_active });

  const details = h('form', {
    class: 'panel',
    onsubmit: async (e) => {
      e.preventDefault();
      const { error: err } = await sb.from('projects').update({
        title: title.value.trim() || p.title,
        artist: artist.value.trim() || null,
        slug: slug.value || p.slug,
        downloads_enabled: downloads.checked,
        is_active: active.checked,
      }).eq('id', id);
      if (err) return fail(err.code === '23505' ? new Error('That link name is taken') : err);
      toast('Saved');
      editView(id);
    },
  },
    h('h2', null, 'Details'),
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', null, 'Title'), title),
      h('label', { class: 'field' }, h('span', null, 'Artist'), artist),
      h('label', { class: 'field' }, h('span', null, 'Link name'), slug)),
    h('div', { class: 'share-row' },
      h('label', { class: 'switch' }, downloads, 'Allow downloads'),
      h('label', { class: 'switch' }, active, 'Open (uncheck to close the room)')),
    h('div', null, h('button', { class: 'btn btn--small', type: 'submit' }, 'Save details')),
  );

  // --- access code + share ---
  const invite = code ? inviteText(p.title, link, code) : null;
  const newCode = h('input', {
    class: 'input', type: 'text', inputMode: 'numeric', maxLength: 8, pattern: '[0-9]{4,8}',
    autocomplete: 'off', value: code ? '' : randomCode(), placeholder: '4 digits', 'aria-label': 'New code',
  });
  newCode.addEventListener('input', () => { newCode.value = newCode.value.replace(/\D+/g, ''); });
  const share = h('form', {
    class: 'panel',
    onsubmit: async (e) => {
      e.preventDefault();
      if (!/^\d{4,8}$/.test(newCode.value)) return toast('The code must be 4 to 8 digits');
      const { error: err } = await sb.rpc('set_project_password', { p_project: id, p_password: newCode.value });
      if (err) return fail(err);
      toast(code ? 'Code changed. People already inside stay in.' : 'Code set');
      editView(id);
    },
  },
    h('h2', null, 'Invite'),
    code
      ? h('p', { class: 'invite-code' }, h('span', null, 'Code'), h('strong', null, code))
      : h('p', { class: 'msg is-error' }, 'No code yet: nobody can enter. Set one below.'),
    h('div', { class: 'share-row' },
      h('code', null, link),
      invite ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => copy(invite, 'Invite copied') }, 'Copy invite') : null,
      invite ? h('a', { class: 'btn btn--ghost btn--small', href: 'https://wa.me/?text=' + encodeURIComponent(invite), target: '_blank', rel: 'noopener' }, 'WhatsApp') : null,
      h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => copy(link, 'Link copied') }, 'Link only'),
      h('a', { class: 'btn btn--ghost btn--small', href: link, target: '_blank', rel: 'noopener' }, 'Preview')),
    h('p', { class: 'msg' }, 'The invite holds the link and the code. Your own preview isn’t counted while you’re logged in here.'),
    h('div', { class: 'share-row' },
      newCode,
      h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => { newCode.value = randomCode(); } }, 'Random'),
      h('button', { class: 'btn btn--small', type: 'submit' }, code ? 'Change code' : 'Set code')),
  );

  // --- cover ---
  const coverInput = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: 'cover-file' });
  coverInput.addEventListener('change', async () => {
    const file = coverInput.files[0];
    if (!file) return;
    const path = `${id}/cover-${Date.now()}.${ext(file.name)}`;
    const { error: upErr } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) return fail(upErr);
    await sb.from('projects').update({ cover_path: path }).eq('id', id);
    if (p.cover_path) await sb.storage.from(BUCKET).remove([p.cover_path]);
    toast('Cover updated');
    editView(id);
  });
  const coverPanel = h('div', { class: 'panel' },
    h('h2', null, 'Cover'),
    h('div', { class: 'share-row' },
      coverEl(coverUrl),
      h('label', { class: 'btn btn--ghost btn--small', for: 'cover-file' }, coverUrl ? 'Replace cover' : 'Upload cover'),
      coverInput));

  // --- tracks ---
  const status = h('p', { class: 'upload-status', role: 'status' });
  const fileInput = h('input', { type: 'file', accept: 'audio/*', multiple: true, class: 'sr-only', id: 'track-files' });
  const drop = h('label', { class: 'dropzone', for: 'track-files' },
    h('strong', null, 'Add tracks'),
    h('span', null, 'Tap to choose, or drop MP3 / M4A / WAV files here'));

  async function upload(files) {
    const list = [...files].filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(f.name));
    if (!list.length) return;
    let pos = (tracks || []).reduce((m, x) => Math.max(m, x.position), -1);
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      status.textContent = `Uploading ${i + 1} of ${list.length}: ${f.name}…`;
      const path = `${id}/${uid()}.${ext(f.name)}`;
      const [dur, { error: upErr }] = await Promise.all([
        audioDuration(f),
        sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'audio/mpeg', upsert: false }),
      ]);
      if (upErr) { fail(upErr); continue; }
      const { error: insErr } = await sb.from('tracks').insert({
        project_id: id,
        position: ++pos,
        title: f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 200) || 'Untitled',
        audio_path: path,
        duration_s: dur,
      });
      if (insErr) fail(insErr);
    }
    status.textContent = '';
    toast('Tracks added');
    editView(id);
  }
  fileInput.addEventListener('change', () => upload(fileInput.files));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); upload(e.dataTransfer.files); });

  async function move(i, d) {
    const a = tracks[i], b = tracks[i + d];
    if (!a || !b) return;
    // Normalise positions to the current order, then swap.
    const order = tracks.map((x) => x.id);
    [order[i], order[i + d]] = [order[i + d], order[i]];
    await Promise.all(order.map((tid, idx) => sb.from('tracks').update({ position: idx }).eq('id', tid)));
    editView(id);
  }

  async function removeTrack(tr) {
    if (!confirm(`Delete "${tr.title}"? Its plays and comments go too.`)) return;
    const { error: err } = await sb.from('tracks').delete().eq('id', tr.id);
    if (err) return fail(err);
    await sb.storage.from(BUCKET).remove([tr.audio_path]);
    editView(id);
  }

  const trackList = h('ol', { class: 'edit-tracks' }, (tracks || []).map((tr, i) => {
    const input = h('input', { class: 'input', value: tr.title, maxLength: 200, 'aria-label': 'Track title' });
    input.addEventListener('change', async () => {
      const v = input.value.trim();
      if (!v) { input.value = tr.title; return; }
      const { error: err } = await sb.from('tracks').update({ title: v }).eq('id', tr.id);
      if (err) return fail(err);
      tr.title = v;
      toast('Title saved');
    });
    return h('li', { class: 'edit-track' },
      h('span', { class: 'num' }, i + 1),
      input,
      h('span', { class: 'tools' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Move down', disabled: i === tracks.length - 1, onclick: () => move(i, 1) }, '↓'),
        h('button', { class: 'icon-btn btn--danger', type: 'button', 'aria-label': 'Delete ' + tr.title, onclick: () => removeTrack(tr) }, '✕')));
  }));

  const tracksPanel = h('div', { class: 'panel' },
    h('h2', null, `Tracks (${(tracks || []).length})`),
    tracks && tracks.length ? trackList : h('p', { class: 'empty' }, 'No tracks yet.'),
    drop, fileInput, status);

  // --- danger ---
  const danger = h('div', { class: 'panel' },
    h('h2', null, 'Delete project'),
    h('p', { class: 'msg' }, 'Removes the tracks, cover, plays, listeners and comments. This can’t be undone.'),
    h('div', null, h('button', {
      class: 'btn btn--ghost btn--small btn--danger', type: 'button',
      onclick: async () => {
        if (prompt(`Type ${p.slug} to delete this project for good`) !== p.slug) return;
        const { data: files } = await sb.storage.from(BUCKET).list(id, { limit: 1000 });
        if (files && files.length) await sb.storage.from(BUCKET).remove(files.map((f) => `${id}/${f.name}`));
        const { error: err } = await sb.from('projects').delete().eq('id', id);
        if (err) return fail(err);
        toast('Project deleted');
        nav('');
      },
    }, 'Delete project')));

  mount(
    h('button', { class: 'btn btn--ghost btn--small back', type: 'button', onclick: () => nav('') }, '← Projects'),
    h('div', { class: 'admin-bar' },
      h('h1', null, p.title),
      h('div', { class: 'row' }, h('button', { class: 'btn btn--small', type: 'button', onclick: () => nav('insights=' + id) }, 'Insights'))),
    share, tracksPanel, details, coverPanel, danger,
  );
}

// --------------------------------------------------------------------------
// Insights
// --------------------------------------------------------------------------
let insightsTab = 'tracks';

async function insightsView(id) {
  if (live) { sb.removeChannel(live); live = null; }
  const [
    { data: p, error },
    { data: tracks },
    { data: listeners },
    { data: events },
    { data: saves },
    { data: comments },
  ] = await Promise.all([
    sb.from('projects').select('*').eq('id', id).single(),
    sb.from('tracks').select('id, title, position, duration_s').eq('project_id', id).order('position').order('created_at'),
    sb.from('listeners').select('id, name, is_owner, user_agent, first_seen, last_seen').eq('project_id', id),
    sb.from('events').select('id, type, track_id, listener_id, created_at').eq('project_id', id).order('created_at', { ascending: false }).limit(5000),
    sb.from('saves').select('listener_id, track_id').eq('project_id', id),
    sb.from('comments').select('*').eq('project_id', id).order('created_at', { ascending: false }),
  ]);
  if (error) return fail(error);
  const coverUrl = await signedUrl(p.cover_path);

  const people = (listeners || []).filter((l) => !l.is_owner);
  const personById = new Map(people.map((l) => [l.id, l]));
  const trackById = new Map((tracks || []).map((t) => [t.id, t]));
  const ev = (events || []).filter((e) => personById.has(e.listener_id));
  const sv = (saves || []).filter((s) => personById.has(s.listener_id));
  const cm = comments || [];

  const count = (list, pred) => list.reduce((n, x) => n + (pred(x) ? 1 : 0), 0);
  const plays = ev.filter((e) => e.type === 'play');
  const downloads = ev.filter((e) => e.type === 'download');

  // Plays per day over the last two weeks, oldest first
  const DAYS = 14;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const perDay = Array(DAYS).fill(0);
  plays.forEach((e) => {
    const d = new Date(e.created_at); d.setHours(0, 0, 0, 0);
    const back = Math.round((today - d) / 86400000);
    if (back >= 0 && back < DAYS) perDay[DAYS - 1 - back]++;
  });
  const dayMax = Math.max(1, ...perDay);
  const week = perDay.slice(-7).reduce((a, b) => a + b, 0);
  const stats = h('div', { class: 'stats' },
    h('div', { class: 'stat stat--hero' },
      h('span', null, 'Plays'),
      h('strong', null, plays.length),
      h('em', null, week ? week + ' in the last 7 days' : 'None in the last 7 days'),
      h('div', { class: 'spark', role: 'img', 'aria-label': 'Plays per day, last 14 days: ' + perDay.join(', ') },
        perDay.map((n) => h('i', { class: n ? 'on' : null, style: 'height:' + Math.max(8, Math.round((n / dayMax) * 100)) + '%' })))),
    [['Listeners', people.length], ['Comments', count(cm, (c) => !c.is_admin)], ['Saves', sv.length], ['Downloads', downloads.length]]
      .map(([label, n]) => h('div', { class: 'stat' }, h('span', null, label), h('strong', null, n))));
  const meter = (n, max) => h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: 'width:' + (max ? Math.round((n / max) * 100) : 0) + '%' }));
  const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

  // --- tab: tracks ---
  const trackMax = Math.max(0, ...(tracks || []).map((t) => count(plays, (e) => e.track_id === t.id)));
  const tracksTab = () => h('ul', { class: 'rows' }, (tracks || []).map((t, i) => {
    const byWho = {};
    plays.filter((e) => e.track_id === t.id).forEach((e) => { byWho[e.listener_id] = (byWho[e.listener_id] || 0) + 1; });
    const who = Object.entries(byWho).sort((a, b) => b[1] - a[1]);
    return h('li', { class: 'row-item' },
      h('span', { class: 'lead-num' }, i + 1),
      h('div', { style: 'min-width:0' },
        h('div', { class: 'title' }, t.title),
        meter(count(plays, (e) => e.track_id === t.id), trackMax),
        h('div', { class: 'sub' },
          h('span', { class: 'sub-strong' }, plural(count(plays, (e) => e.track_id === t.id), 'play')),
          h('span', null, plural(count(sv, (s) => s.track_id === t.id), 'save')),
          h('span', null, plural(count(cm, (c) => c.track_id === t.id && !c.is_admin), 'comment')),
          p.downloads_enabled || downloads.length ? h('span', null, plural(count(downloads, (e) => e.track_id === t.id), 'download')) : null)),
      h('span', { class: 'right' }, fmtTime(t.duration_s)),
      who.length ? h('details', null, h('summary', null, 'Who played it'),
        h('ul', null, who.map(([lid, n]) => h('li', null, `${personById.get(lid).name}: ${n}`)))) : null);
  }));

  // --- tab: listeners ---
  const listenersTab = () => {
    const rows = people.map((l) => ({
      l,
      plays: count(plays, (e) => e.listener_id === l.id),
      opens: count(ev, (e) => e.listener_id === l.id && e.type === 'open'),
    })).sort((a, b) => b.plays - a.plays || new Date(b.l.last_seen) - new Date(a.l.last_seen));
    if (!rows.length) return h('p', { class: 'empty' }, 'Nobody has opened this project yet.');
    const listenerMax = Math.max(0, ...rows.map((r) => r.plays));
    return h('ul', { class: 'rows' }, rows.map(({ l, plays: n, opens }) => {
      const perTrack = {};
      plays.filter((e) => e.listener_id === l.id).forEach((e) => { perTrack[e.track_id] = (perTrack[e.track_id] || 0) + 1; });
      return h('li', { class: 'row-item' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, (l.name[0] || '?').toUpperCase()),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'title' }, l.name),
          meter(n, listenerMax),
          h('div', { class: 'sub' },
            h('span', { class: 'sub-strong' }, plural(n, 'play')),
            h('span', null, opens + (opens === 1 ? ' visit' : ' visits')),
            h('span', null, device(l.user_agent)))),
        h('span', { class: 'right' }, 'seen ' + fmtAgo(l.last_seen)),
        Object.keys(perTrack).length ? h('details', null, h('summary', null, 'What they played'),
          h('ul', null, Object.entries(perTrack).sort((a, b) => b[1] - a[1])
            .map(([tid, c]) => h('li', null, `${trackById.get(tid)?.title || 'Deleted track'}: ${c}`)))) : null);
    }));
  };

  // --- tab: activity ---
  const verbs = { open: ['open', 'opened the project'], play: ['play', 'listened to'], save: ['save', 'saved'], unsave: ['unsave', 'unsaved'], download: ['download', 'downloaded'] };
  const activityTab = () => {
    const items = ev.slice(0, 150);
    if (!items.length) return h('p', { class: 'empty' }, 'No activity yet.');
    return h('ul', { class: 'rows' }, items.map((e) => {
      const [icon, verb] = verbs[e.type] || ['•', e.type];
      const tr = e.track_id ? trackById.get(e.track_id) : null;
      return h('li', { class: 'row-item' },
        h('span', { class: 'activity-icon is-' + icon, 'aria-hidden': 'true' }),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'title' }, h('strong', null, personById.get(e.listener_id).name), ' ', verb, tr ? ' ' + tr.title : '')),
        h('span', { class: 'right' }, fmtAgo(e.created_at)));
    }));
  };

  // --- tab: comments ---
  const commentsTab = () => {
    if (!cm.length) return h('p', { class: 'empty' }, 'No comments yet.');
    return h('ul', { class: 'rows' }, cm.map((c) => {
      const tr = trackById.get(c.track_id);
      const reply = h('input', { class: 'input', placeholder: 'Reply as Ocompos', maxLength: 1000 });
      return h('li', { class: 'row-item' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, c.is_admin ? 'O' : (c.author_name[0] || '?').toUpperCase()),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'sub' },
            h('strong', { style: 'color:var(--text-primary)' }, c.is_admin ? 'You' : c.author_name),
            h('span', null, (tr ? tr.title : 'Deleted track') + (c.at_seconds != null ? ' @ ' + fmtTime(c.at_seconds) : ''))),
          h('p', { class: 'comment-body' }, c.body)),
        h('span', { class: 'right' }, fmtAgo(c.created_at), h('br'),
          h('button', {
            class: 'link-btn', type: 'button',
            onclick: async () => {
              if (!confirm('Delete this comment?')) return;
              const { error: err } = await sb.from('comments').delete().eq('id', c.id);
              if (err) return fail(err);
              insightsView(id);
            },
          }, 'delete')),
        c.is_admin ? null : h('form', {
          class: 'share-row', style: 'grid-column: 2 / -1',
          onsubmit: async (e) => {
            e.preventDefault();
            const body = reply.value.trim();
            if (!body) return;
            const { error: err } = await sb.from('comments').insert({
              project_id: id, track_id: c.track_id, author_name: 'Ocompos', is_admin: true,
              body: `@${c.author_name} ${body}`, at_seconds: c.at_seconds,
            });
            if (err) return fail(err);
            toast('Reply posted');
            insightsView(id);
          },
        }, reply, h('button', { class: 'btn btn--ghost btn--small', type: 'submit' }, 'Reply')));
    }));
  };

  const tabs = { tracks: ['Tracks', tracksTab], listeners: ['Listeners', listenersTab], activity: ['Activity', activityTab], comments: ['Comments', commentsTab] };
  const body = h('div', { role: 'tabpanel', id: 'insights-panel' });
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  const paint = () => {
    tabBar.replaceChildren(...Object.entries(tabs).map(([key, [label]]) =>
      h('button', {
        type: 'button', role: 'tab', 'aria-controls': 'insights-panel',
        'aria-selected': String(insightsTab === key),
        onclick: () => { insightsTab = key; paint(); },
      }, label)));
    body.replaceChildren(tabs[insightsTab][1]());
  };
  paint();

  mount(
    h('div', { class: 'admin-bar' },
      h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => nav('') }, '← Projects'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => copy(listenUrl(p.slug), 'Link copied') }, 'Copy link'),
        h('button', { class: 'btn btn--small', type: 'button', onclick: () => nav('edit=' + id) }, 'Edit'))),
    h('div', { class: 'insights-head' },
      coverEl(coverUrl),
      h('div', { class: 'insights-title' },
        h('p', { class: 'kicker' }, 'Insights', h('span', { class: 'live-dot' + (p.is_active ? '' : ' is-closed') }, p.is_active ? 'Open' : 'Closed')),
        h('h2', null, p.title),
        h('p', null, [p.artist, plural((tracks || []).length, 'track')].filter(Boolean).join(' · ')))),
    stats,
    tabBar,
    body,
  );

  // Live: refresh when someone plays, opens, saves or comments.
  let pending;
  const refresh = () => { clearTimeout(pending); pending = setTimeout(() => { if (location.hash === '#insights=' + id) insightsView(id); }, 800); };
  live = sb.channel('insights-' + id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: 'project_id=eq.' + id }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments', filter: 'project_id=eq.' + id }, refresh)
    .subscribe();
}

// --------------------------------------------------------------------------
// Site visitors: who came to the landing page, from where, what they did
// --------------------------------------------------------------------------
let siteTab = 'visitors';
const FLAG = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');

async function siteView() {
  if (live) { sb.removeChannel(live); live = null; }
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [{ data: visitors, error }, { data: events }] = await Promise.all([
    sb.from('site_visitors').select('*').order('last_seen', { ascending: false }).limit(500),
    sb.from('site_events').select('id, visitor_id, type, label, source, country, city, created_at')
      .gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
  ]);
  if (error) return fail(error);
  const ev = events || [];
  const vById = new Map((visitors || []).map((v) => [v.id, v]));
  const nameOf = (v) => (v && v.known_name) || 'Visitor' + (v && (v.city || v.country) ? ' from ' + (v.city || v.country) : '');
  const placeOf = (v) => [v.city, v.country].filter(Boolean).join(', ');
  const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
  const meter = (n, max) => h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: 'width:' + (max ? Math.round((n / max) * 100) : 0) + '%' }));

  const visits = ev.filter((e) => e.type === 'visit');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const DAYS = 14;
  const perDay = Array(DAYS).fill(0);
  visits.forEach((e) => {
    const d = new Date(e.created_at); d.setHours(0, 0, 0, 0);
    const back = Math.round((today - d) / 86400000);
    if (back >= 0 && back < DAYS) perDay[DAYS - 1 - back]++;
  });
  const dayMax = Math.max(1, ...perDay);
  const weekAgo = Date.now() - 7 * 86400000;
  const inWeek = (e) => new Date(e.created_at).getTime() >= weekAgo;
  const week = (type) => ev.filter((e) => e.type === type && inWeek(e)).length;
  const uniqueWeek = new Set(ev.filter(inWeek).map((e) => e.visitor_id)).size;

  const stats = h('div', { class: 'stats' },
    h('div', { class: 'stat stat--hero' },
      h('span', null, 'Visits, 7 days'),
      h('strong', null, week('visit')),
      h('em', null, perDay[DAYS - 1] + ' today · bars show the last 14 days'),
      h('div', { class: 'spark', role: 'img', 'aria-label': 'Visits per day, last 14 days: ' + perDay.join(', ') },
        perDay.map((n) => h('i', { class: n ? 'on' : null, style: 'height:' + Math.max(8, Math.round((n / dayMax) * 100)) + '%' })))),
    [['People, 7 days', uniqueWeek], ['Book taps, 7 days', week('book')], ['Plays, 7 days', week('play')], ['YouTube clicks, 7 days', week('youtube')]]
      .map(([label, n]) => h('div', { class: 'stat' }, h('span', null, label), h('strong', null, n))));

  const icon = { visit: 'open', play: 'play', book: 'book', youtube: 'yt' };
  const line = (e) => ({
    visit: e.source && e.source !== 'Direct' ? 'arrived from ' + e.source : 'came straight to the site',
    play: 'played ' + (e.label || 'a track'),
    book: 'tapped Book on WhatsApp' + (e.label ? ' (' + e.label + ')' : ''),
    youtube: 'opened YouTube',
  }[e.type] || e.type);

  const visitorsTab = () => {
    const list = visitors || [];
    if (!list.length) return h('p', { class: 'empty' }, 'No visitors yet. They appear here as soon as someone opens the site.');
    return h('ul', { class: 'rows' }, list.slice(0, 200).map((v) => {
      const mine = ev.filter((e) => e.visitor_id === v.id);
      const booked = mine.some((e) => e.type === 'book');
      return h('li', { class: 'row-item' },
        h('span', { class: 'avatar' + (v.known_name ? '' : ' is-anon'), 'aria-hidden': 'true' }, v.known_name ? v.known_name[0].toUpperCase() : (FLAG(v.country) || '?')),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'title' }, nameOf(v), booked ? h('span', { class: 'tag' }, 'Booked') : null),
          h('div', { class: 'sub' },
            h('span', { class: 'sub-strong' }, plural(v.visits, 'visit')),
            placeOf(v) ? h('span', null, FLAG(v.country) + ' ' + placeOf(v)) : null,
            h('span', null, [v.device, v.browser].filter(Boolean).join(' · ')),
            v.first_source ? h('span', null, 'first from ' + v.first_source) : null)),
        h('span', { class: 'right' }, fmtAgo(v.last_seen)),
        mine.length ? h('details', null, h('summary', null, 'What they did'),
          h('ul', null, mine.slice(0, 30).map((e) => h('li', null, line(e) + ' · ' + fmtAgo(e.created_at))))) : null);
    }));
  };

  const activityTab = () => {
    if (!ev.length) return h('p', { class: 'empty' }, 'No activity yet.');
    return h('ul', { class: 'rows' }, ev.slice(0, 200).map((e) => {
      const v = vById.get(e.visitor_id);
      return h('li', { class: 'row-item' },
        h('span', { class: 'activity-icon is-' + (icon[e.type] || 'open'), 'aria-hidden': 'true' }),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'title' }, h('strong', null, nameOf(v)), ' ', line(e)),
          v && placeOf(v) ? h('div', { class: 'sub' }, h('span', null, FLAG(v.country) + ' ' + placeOf(v)), v.device ? h('span', null, v.device) : null) : null),
        h('span', { class: 'right' }, fmtAgo(e.created_at)));
    }));
  };

  const tally = (list, key) => {
    const m = new Map();
    list.forEach((x) => { const k = key(x); if (k) m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const sourcesTab = () => {
    const blocks = [
      ['Where visits come from', tally(visits, (e) => e.source || 'Direct')],
      ['Where visitors are', tally(visitors || [], (v) => (v.country ? FLAG(v.country) + ' ' : '') + (placeOf(v) || 'Unknown'))],
      ['Devices', tally(visitors || [], (v) => v.device || 'Unknown')],
      ['Most played on the site', tally(ev.filter((e) => e.type === 'play'), (e) => e.label)],
    ];
    return h('div', { class: 'tallies' }, blocks.map(([title, rows]) => {
      const max = rows.length ? rows[0][1] : 0;
      return h('section', { class: 'tally' },
        h('h3', null, title),
        rows.length ? h('ul', { class: 'rows' }, rows.slice(0, 8).map(([k, n]) =>
          h('li', { class: 'row-item row-item--tally' },
            h('div', { style: 'min-width:0' }, h('div', { class: 'title' }, k), meter(n, max)),
            h('span', { class: 'right sub-strong' }, n))))
          : h('p', { class: 'empty' }, 'Nothing yet.'));
    }));
  };

  const tabs = { visitors: ['Visitors', visitorsTab], activity: ['Activity', activityTab], sources: ['Sources', sourcesTab] };
  const body = h('div', { role: 'tabpanel', id: 'site-panel' });
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  const paint = () => {
    tabBar.replaceChildren(...Object.entries(tabs).map(([key, [label]]) =>
      h('button', {
        type: 'button', role: 'tab', 'aria-controls': 'site-panel', 'aria-selected': String(siteTab === key),
        onclick: () => { siteTab = key; paint(); },
      }, label)));
    body.replaceChildren(tabs[siteTab][1]());
  };
  paint();

  mount(
    h('div', { class: 'admin-bar' },
      h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => nav('') }, '← Projects')),
    h('div', { class: 'insights-head insights-head--plain' },
      h('div', { class: 'insights-title' },
        h('p', { class: 'kicker' }, 'Landing page', h('span', { class: 'live-dot' }, 'Live')),
        h('h2', null, 'Site visitors'),
        h('p', null, 'Last 30 days. No IP addresses are kept; a name appears when that phone has used one of your listening rooms.'))),
    stats, tabBar, body,
  );

  let pending;
  const refresh = () => { clearTimeout(pending); pending = setTimeout(() => { if (location.hash === '#site') siteView(); }, 800); };
  live = sb.channel('site').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'site_events' }, refresh).subscribe();
}

function device(ua) {
  if (!ua) return '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac OS X/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Web';
}

route();
