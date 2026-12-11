/* ==========================================================================
   LISTENING ROOM — listen.html?p=<project-slug>
   Name + 4-digit code → an editorial playlist page, capsule mini player,
   "now playing" sheet, track menu (save / comment / download), shuffle and
   per-track comments. Everything goes through the
   `room` Edge Function; audio comes from short-lived signed URLs.

   A play is reported once the listener has actually heard 30 s of a track
   (or half of it, if it is shorter than a minute). Seeking doesn't count.
   ========================================================================== */
(() => {
  'use strict';

  const cfg = window.OCOMPOS_SUPABASE || {};
  const ENDPOINT = cfg.url ? cfg.url.replace(/\/+$/, '') + '/functions/v1/room' : '';
  const slug = (new URLSearchParams(location.search).get('p') || '').trim().toLowerCase();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const t = (key) => (window.i18n ? window.i18n.t(key) : key);
  const fill = (key, vars) => t(key).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------------
  // Storage
  // ------------------------------------------------------------------------
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } },
  };
  const TOKEN_KEY = 'ocompos-room:' + slug;
  const NAME_KEY = 'ocompos-room-name';
  const DEVICE_KEY = 'ocompos-room-device';

  const deviceId = () => {
    let id = store.get(DEVICE_KEY);
    if (typeof id !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID && crypto.randomUUID()) ||
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      store.set(DEVICE_KEY, id);
    }
    return id;
  };

  // If the owner is logged into admin.html in this browser, send that login
  // along so their own plays aren't counted or notified.
  const ownerJwt = () => {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!/^sb-.+-auth-token$/.test(k)) continue;
        const s = JSON.parse(localStorage.getItem(k));
        if (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now())) return s.access_token;
      }
    } catch (e) { /* ignore */ }
    return undefined;
  };

  // ------------------------------------------------------------------------
  // API
  // ------------------------------------------------------------------------
  async function api(action, payload = {}) {
    const headers = { 'content-type': 'application/json', apikey: cfg.anonKey };
    // Legacy anon keys are JWTs and may also go in Authorization; sb_publishable_ keys must not.
    if (cfg.anonKey && !cfg.anonKey.startsWith('sb_')) headers.authorization = 'Bearer ' + cfg.anonKey;
    const res = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) {
      const err = new Error(data.error || 'server');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ------------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------------
  const fmtTime = (s) => {
    if (!isFinite(s) || s < 0) s = 0;
    return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  };
  const lang = () => (window.i18n && window.i18n.lang) || 'fr';
  const fmtAgo = (iso) => {
    const diff = (new Date(iso).getTime() - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
    const abs = Math.abs(diff);
    if (abs < 45) return rtf.format(0, 'second');
    for (const [limit, unit, div] of [[3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400]]) {
      if (abs < limit) return rtf.format(Math.round(diff / div), unit);
    }
    return new Intl.DateTimeFormat(lang(), { day: 'numeric', month: 'short' }).format(new Date(iso));
  };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const icon = (id, cls = 'icon') => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#' + id);
    s.appendChild(u);
    return s;
  };
  const hue = (name) => [...String(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const coverImg = (url) => {
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = url;
    return img;
  };
  // Smooth swap between views where the browser can.
  const transition = (fn) => {
    if (document.startViewTransition && !reduced.matches) document.startViewTransition(fn);
    else fn();
  };

  let toastTimer;
  function toast(msg) {
    const n = $('toast');
    n.textContent = msg;
    n.hidden = false;
    void n.offsetWidth;
    n.classList.add('is-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      n.classList.remove('is-in');
      setTimeout(() => { n.hidden = true; }, 500);
    }, 2200);
  }

  // ------------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------------
  let room = null;              // payload from enter/resume
  let token = null;
  let current = -1;             // index of the loaded track
  let commentsFor = null;       // track id shown in the comments section
  let heard = 0;                // seconds actually listened, this play-through
  let counted = false;          // play already reported for this play-through
  let lastTime = 0;
  let refreshing = null;
  let rows = [];                // <li> per track, for state updates without a rebuild
  let order = [];               // play order: 0..n-1, or shuffled
  let shuffled = false;
  let queue = [];               // track ids the listener lined up; kept on this device for next time
  const QUEUE_KEY = 'ocompos-room-queue:' + slug;

  const audio = new Audio();
  audio.preload = 'metadata';
  const playing = () => !audio.paused && current >= 0;

  // ------------------------------------------------------------------------
  // Views
  // ------------------------------------------------------------------------
  const show = (view) => {
    $('loading').hidden = view !== 'loading';
    $('gate').hidden = view !== 'gate';
    $('room').hidden = view !== 'room';
    if (view !== 'room') { $('dock').hidden = true; $('dock').classList.remove('is-in'); setSolid(false); }
  };

  // The top bar turns solid (and shows the title) once the room's title scrolls under it.
  const topbar = $('topbar');
  function setSolid(on) { topbar.classList.toggle('is-solid', on); }
  let solidQueued = false;
  window.addEventListener('scroll', () => {
    if (solidQueued) return;
    solidQueued = true;
    requestAnimationFrame(() => {
      solidQueued = false;
      if (!$('room').hidden) setSolid($('room-title').getBoundingClientRect().bottom < topbar.offsetHeight);
      // Smoke and light ease away over the first 420px of scroll
      if (!$('room').hidden) $('masthead').style.setProperty('--sp', Math.min(1, window.scrollY / 420).toFixed(3));
    });
  }, { passive: true });

  // ------------------------------------------------------------------------
  // Gate: name + 4-digit code
  // ------------------------------------------------------------------------
  const codeInput = $('pass-input');
  const cells = [...document.querySelectorAll('.code-cell')];

  function paintCode() {
    const v = codeInput.value;
    cells.forEach((c, i) => {
      const had = c.textContent;
      c.textContent = v[i] || '';
      c.classList.toggle('is-filled', !!v[i]);
      if (v[i] && had !== v[i]) { c.classList.remove('is-filled'); void c.offsetWidth; c.classList.add('is-filled'); }
      c.classList.toggle('is-active', i === Math.min(v.length, 3));
    });
  }

  function gateMessage(key) {
    const m = $('pass-msg');
    m.dataset.key = key || '';
    m.textContent = key ? t(key) : '';
    m.classList.toggle('is-error', !!key);
  }

  function codeError() {
    const code = $('code');
    code.classList.add('is-error');
    code.classList.remove('is-shake');
    void code.offsetWidth;
    code.classList.add('is-shake');
    if (navigator.vibrate) navigator.vibrate(30);
  }

  function showGate(messageKey) {
    show('gate');
    gateMessage(messageKey);
    if (!ENDPOINT || !slug) {
      $('name-input').disabled = true;
      codeInput.disabled = true;
      $('enter-btn').disabled = true;
      return;
    }
    const known = store.get(NAME_KEY);
    if (typeof known === 'string' && !$('name-input').value) $('name-input').value = known;
    paintCode();
    setTimeout(() => ($('name-input').value ? codeInput : $('name-input')).focus({ preventScroll: true }), 60);
  }

  const errorKey = (err) => {
    if (err.status === 401) return 'listen.gate.wrong';
    if (err.status === 429) return 'listen.gate.tooMany';
    return 'listen.gate.error';
  };

  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.replace(/\D+/g, '').slice(0, 4);
    $('code').classList.remove('is-error');
    if ($('pass-msg').dataset.key) gateMessage('');
    paintCode();
    // Four digits and a name: go, no extra tap.
    if (codeInput.value.length === 4 && $('name-input').value.trim()) $('pass-form').requestSubmit();
  });
  ['focus', 'blur', 'click', 'keyup'].forEach((e) => codeInput.addEventListener(e, paintCode));
  $('name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); codeInput.focus(); }
  });

  $('pass-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('name-input').value.replace(/\s+/g, ' ').trim();
    const code = codeInput.value;
    if (!name) { gateMessage('listen.gate.needName'); $('name-input').focus(); return; }
    if (code.length < 4) { gateMessage('listen.gate.needCode'); codeError(); codeInput.focus(); return; }
    const btn = $('enter-btn');
    if (btn.classList.contains('is-busy')) return;
    btn.classList.add('is-busy');
    btn.setAttribute('aria-label', t('listen.checking'));
    gateMessage('');
    try {
      const data = await api('enter', { slug, password: code, name, device_id: deviceId(), owner_jwt: ownerJwt() });
      store.set(NAME_KEY, data.listener.name);
      codeInput.value = '';
      paintCode();
      transition(() => openRoom(data, true));
      toast(fill('listen.toast.welcome', { name: data.listener.name }));
    } catch (err) {
      gateMessage(errorKey(err));
      codeError();
      codeInput.value = '';
      paintCode();
      codeInput.focus();
    } finally {
      btn.classList.remove('is-busy');
      btn.removeAttribute('aria-label');
    }
  });

  $('not-you').addEventListener('click', () => {
    audio.pause();
    closeComments();
    shuffled = false;
    order = [];
    closeSheet(true);
    store.del(TOKEN_KEY);
    store.del(NAME_KEY);
    room = null;
    token = null;
    current = -1;
    $('name-input').value = '';
    clearAmbient();
    transition(() => showGate());
  });

  // ------------------------------------------------------------------------
  // Room
  // ------------------------------------------------------------------------
  function openRoom(data, arriving) {
    token = data.token;
    store.set(TOKEN_KEY, token);
    room = data;
    if (commentsFor && !room.tracks.some((tr) => tr.id === commentsFor)) commentsFor = null;
    if (!commentsFor && room.tracks[0]) commentsFor = room.tracks[0].id;
    queue = (store.get(QUEUE_KEY) || []).filter((id) => room.tracks.some((tr) => tr.id === id));
    show('room');
    renderRoom();
    setAmbient(room.project.cover_url);
    if (arriving) {
      const r = $('room');
      r.classList.add('is-arriving');
      setTimeout(() => r.classList.remove('is-arriving'), 1400);
    }
    // comments are off: no polling
  }

  function totalMinutes() {
    const s = room.tracks.reduce((sum, tr) => sum + (Number(tr.duration_s) || 0), 0);
    return Math.round(s / 60);
  }

  function renderRoom() {
    if (!room) return;
    const p = room.project;
    document.title = p.title + ' · Ocompos';

    paintTitle(p.title);
    $('topbar-title').textContent = p.title;
    $('room-artist').textContent = t('player.by');   // "Mixed & mastered by Ocompos"
    [...document.querySelectorAll('.head > *')].forEach((n, i) => n.style.setProperty('--d', i));


    // Album details, the way a music app lists them: Inédit · 7 titres · 24 min
    const n = room.tracks.length;
    const mins = totalMinutes();
    $('room-meta').textContent = [
      t('listen.unreleased'),
      fill(n === 1 ? 'listen.tracks.one' : 'listen.tracks.many', { n }),
      mins ? fill('listen.minutes', { m: mins }) : '',
    ].filter(Boolean).join(' · ');


    $('owner-note').hidden = !room.listener.is_owner;
    $('not-you').textContent = fill('listen.notYou', { name: room.listener.name });
    $('contact-wa').href = 'https://wa.me/250791207108?text=' + encodeURIComponent(fill('listen.wa.msg', { project: p.title }));
    $('shuffle-btn').setAttribute('aria-pressed', String(shuffled));
    if (order.length !== n) order = room.tracks.map((_, i) => i);

    renderTracks();
    renderComments();
    renderPlayer();
  }

  function renderTracks() {
    const list = $('tracklist');
    list.replaceChildren();
    rows = room.tracks.map((tr, i) => {
      const li = el('li', 'track');
      li.style.setProperty('--i', i);

      const main = el('button', 'track-main');
      main.type = 'button';
      main.setAttribute('aria-label', fill('listen.playTrack', { title: tr.title }));
      const idx = el('span', 'track-idx');
      const eq = el('span', 'eq');
      eq.append(el('i'), el('i'), el('i'));
      idx.append(el('span', 'track-num', String(i + 1)), icon('i-play', 'icon track-hover'), eq);

      const text = el('span', 'track-text');
      text.append(el('span', 'track-title', tr.title), el('span', 'track-sub'));
      main.append(idx, text);
      // A tap plays the song and opens the player, so nobody has to hunt for it.
      main.addEventListener('click', () => {
        if (i !== current || audio.paused) play(i);
        openSheet();
      });

      const more = el('button', 'track-more');
      more.type = 'button';
      more.setAttribute('aria-label', fill('listen.options', { title: tr.title }));
      more.setAttribute('aria-haspopup', 'dialog');
      more.append(icon('i-more'));
      more.addEventListener('click', () => openMenu(i, more));

      li.append(main, more);
      list.append(li);
      paintSub(li, tr);
      return li;
    });
    paintTrackStates();
  }

  // Artist · duration · ♥ · comment count
  function paintSub(li, tr) {
    const sub = li.querySelector('.track-sub');
    sub.replaceChildren();
    const bits = [room.project.artist, tr.duration_s ? fmtTime(tr.duration_s) : ''].filter(Boolean);
    sub.append(el('span', null, bits.join(' · ')));
    if (tr.saved) {
      const h = icon('i-heart', 'icon saved');
      sub.append(h);
    }
    if (queue.includes(tr.id)) {
      const q = icon('i-queue', 'icon queued');
      q.setAttribute('aria-label', t('listen.queue.inQueue'));
      q.setAttribute('role', 'img');
      sub.append(q);
    }
    const cc = 0;   // comments are off
    if (cc) {
      const note = el('span', 'note');
      note.append(icon('i-comment'), String(cc));
      note.setAttribute('aria-label', fill('listen.commentCount', { n: cc }));
      sub.append(note);
    }
  }

  function paintHeart(btn, tr) {
    btn.setAttribute('aria-pressed', String(!!tr.saved));
    btn.setAttribute('aria-label', fill(tr.saved ? 'listen.unsave' : 'listen.save', { title: tr.title }));
  }

  // ------------------------------------------------------------------------
  // Track menu (•••)
  // ------------------------------------------------------------------------
  const menu = $('menu');
  let menuFor = -1;
  let menuReturn = null;

  function openMenu(i, from) {
    const tr = room && room.tracks[i];
    if (!tr) return;
    menuFor = i;
    menuReturn = from;
    $('menu-title').textContent = tr.title;
    $('menu-sub').textContent = [room.project.artist, room.project.title].filter(Boolean).join(' · ');
    const art = $('menu-art');
    art.replaceChildren();
    if (room.project.cover_url) art.append(coverImg(room.project.cover_url));
    paintMenuSave(tr);
    $('menu-queue-label').textContent = t(queue.includes(tr.id) ? 'listen.queue.remove' : 'listen.queue.add');
    $('menu-download').hidden = !room.project.downloads_enabled;
    if (menu.showModal) menu.showModal(); else menu.setAttribute('open', '');
  }
  function paintMenuSave(tr) {
    const b = $('menu-save');
    b.setAttribute('aria-pressed', String(!!tr.saved));
    $('menu-save-label').textContent = t(tr.saved ? 'listen.unsaveShort' : 'listen.saveShort');
  }
  function closeMenu() {
    if (menu.close) menu.close(); else menu.removeAttribute('open');
  }
  menu.addEventListener('close', () => { if (menuReturn) menuReturn.focus({ preventScroll: true }); menuReturn = null; });
  menu.addEventListener('click', (e) => { if (e.target === menu) closeMenu(); });   // tap outside
  $('menu-cancel').addEventListener('click', closeMenu);
  $('menu-save').addEventListener('click', () => {
    const tr = room.tracks[menuFor];
    if (!tr) return;
    toggleSave(tr, null);
    closeMenu();
  });
  $('menu-queue').addEventListener('click', () => {
    const tr = room.tracks[menuFor];
    closeMenu();
    if (tr) toggleQueue(tr);
  });
  $('menu-comment').addEventListener('click', () => {
    const tr = room.tracks[menuFor];
    menuReturn = null;
    closeMenu();
    if (tr) openComments(tr.id, menuFor === current);
  });
  $('menu-download').addEventListener('click', () => {
    const tr = room.tracks[menuFor];
    closeMenu();
    if (tr) download(tr, $('menu-download'));
  });


  // "With Carty": a short leading word in steel, the rest in white, same face.
  function paintTitle(title) {
    const h1 = $('room-title');
    h1.replaceChildren();
    const m = /^(\S{1,5})\s+(.+)$/.exec(title.trim());
    if (m) h1.append(el('span', 'mt-lead', m[1]), ' ', el('span', 'mt-main', m[2]));
    else h1.append(el('span', 'mt-main', title));
    h1.setAttribute('aria-label', title);
  }

  // Cheap per-state update: no rebuild, focus stays where it is.
  function paintTrackStates() {
    rows.forEach((li, i) => {
      const isCur = i === current;
      li.classList.toggle('is-current', isCur);
      li.classList.toggle('is-playing', isCur && playing());
      const main = li.querySelector('.track-main');
      if (isCur) main.setAttribute('aria-current', 'true'); else main.removeAttribute('aria-current');
      if (!isCur) li.style.removeProperty('--p');
    });
  }

  // ------------------------------------------------------------------------
  // Ambient colour from the cover
  // ------------------------------------------------------------------------
  function setAmbient(url) {
    if (!url) { clearAmbient(); return; }
    // The cover only lends its colour to the page; the image itself appears
    // only in the "now playing" sheet, where the track is shown.
    $('sheet-ambient').style.backgroundImage = `url("${url}")`;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 24;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 24, 24);
        const d = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
          const weight = 1 + (mx - mn) / 32;           // favour coloured pixels over grey
          r += d[i] * weight; g += d[i + 1] * weight; b += d[i + 2] * weight; w += weight;
        }
        document.documentElement.style.setProperty('--accent-rgb', readable(r / w, g / w, b / w).join(' '));
      } catch (e) { /* cross-origin image: keep steel */ }
    };
    img.src = url;
  }

  function clearAmbient() {
    document.documentElement.style.removeProperty('--accent-rgb');
  }

  // Keep the cover's hue, but light enough to read on the night ground.
  function readable(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (mx + mn) / 2;
    if (mx !== mn) {
      const dd = mx - mn;
      s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
      h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
      h /= 6;
    }
    s = Math.min(s, 0.6);
    const L = Math.min(Math.max(l, 0.66), 0.76);
    const q = L < 0.5 ? L * (1 + s) : L + s - L * s, pp = 2 * L - q;
    const f = (tt) => {
      if (tt < 0) tt += 1; if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return pp + (q - pp) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return pp + (q - pp) * (2 / 3 - tt) * 6;
      return pp;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
  }

  // ------------------------------------------------------------------------
  // Comments
  // ------------------------------------------------------------------------
  const drawer = $('comments');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  function openComments(trackId, pin) {
    if (!trackId) return;
    commentsFor = trackId;
    renderComments();
    $('pin-btn').setAttribute('aria-pressed', String(pin !== false));
    updatePin();
    if (!drawer.open) {
      if (drawer.showModal) drawer.showModal(); else drawer.setAttribute('open', '');
    }
    const body = $('comments-body');
    body.scrollTop = body.scrollHeight;
    // On a phone, don't throw the keyboard up before they've read the thread.
    if (finePointer.matches || pin) $('comment-input').focus({ preventScroll: true });
  }
  function closeComments() {
    if (drawer.close) drawer.close(); else drawer.removeAttribute('open');
  }
  $('comments-close').addEventListener('click', closeComments);
  drawer.addEventListener('click', (e) => { if (e.target === drawer) closeComments(); });   // tap outside
  let drawerY = null;
  drawer.addEventListener('touchstart', (e) => {
    drawerY = e.target.closest('.drawer-head') ? e.touches[0].clientY : null;
  }, { passive: true });
  drawer.addEventListener('touchend', (e) => {
    if (drawerY != null && e.changedTouches[0].clientY - drawerY > 70) closeComments();
    drawerY = null;
  });

  function renderComments(newId) {
    const tr = room.tracks.find((x) => x.id === commentsFor);
    $('comments-track').textContent = tr ? tr.title : '';
    $('comment-form').hidden = !tr;

    const list = $('comment-list');
    list.replaceChildren();
    const items = tr ? room.comments.filter((c) => c.track_id === tr.id) : [];
    $('comments-empty').hidden = !tr || items.length > 0;

    items.forEach((c) => {
      const li = el('li', 'comment' + (c.is_admin ? ' is-owner' : '') + (c.id === newId ? ' is-new' : ''));
      const who = c.is_admin ? t('listen.owner') : c.author_name;
      const av = el('span', 'avatar', (who[0] || '?').toUpperCase());
      av.setAttribute('aria-hidden', 'true');
      av.style.setProperty('--h', hue(who));

      const body = el('div');
      const head = el('div', 'comment-head');
      head.append(el('span', 'comment-author', c.mine && !c.is_admin ? `${who} (${t('listen.you')})` : who));
      if (c.at_seconds != null) {
        const jump = el('button', 'stamp');
        jump.type = 'button';
        jump.append(icon('i-play', 'icon'), fmtTime(c.at_seconds));
        jump.querySelector('.icon').style.cssText = 'width:12px;height:12px';
        jump.setAttribute('aria-label', fill('listen.comment.jump', { t: fmtTime(c.at_seconds) }));
        jump.addEventListener('click', () => play(room.tracks.findIndex((x) => x.id === c.track_id), c.at_seconds));
        head.append(jump);
      }
      head.append(el('span', 'comment-when', fmtAgo(c.created_at)));
      body.append(head, el('p', 'comment-body', c.body));
      li.append(av, body);
      list.append(li);
    });
    updatePin();
    paintMarks();

    const total = room.comments.length;
    const badge = $('comment-badge');
    badge.hidden = !total;
    badge.textContent = total > 99 ? '99+' : String(total);
    $('to-comments').setAttribute('aria-label', total ? t('listen.comments') + ' (' + total + ')' : t('listen.comments'));
    if (newId) { const b = $('comments-body'); b.scrollTop = b.scrollHeight; }
  }

  let pinShown = '';
  function updatePin() {
    const tr = room && room.tracks[current];
    const can = !!tr && tr.id === commentsFor && audio.currentTime > 0;
    const btn = $('pin-btn');
    btn.hidden = !can;
    if (!can) return;
    const label = fill('listen.comment.pin', { t: fmtTime(audio.currentTime) });
    if (label !== pinShown) { $('pin-label').textContent = label; pinShown = label; }
  }

  $('pin-btn').addEventListener('click', () => {
    const b = $('pin-btn');
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
  });

  const composer = $('comment-input');
  const autosize = () => {
    composer.style.height = 'auto';
    composer.style.height = Math.min(composer.scrollHeight, 180) + 'px';
    $('send-btn').disabled = !composer.value.trim();
  };
  composer.addEventListener('input', autosize);
  composer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('comment-form').requestSubmit();
  });

  $('comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = composer.value.trim();
    if (!body || !commentsFor) { composer.focus(); return; }
    const pinned = !$('pin-btn').hidden && $('pin-btn').getAttribute('aria-pressed') === 'true';
    const btn = $('send-btn');
    btn.disabled = true;
    $('comment-msg').textContent = '';
    try {
      const { comment } = await api('comment', {
        token, track_id: commentsFor, body, at_seconds: pinned ? audio.currentTime : undefined,
      });
      room.comments.push(comment);
      composer.value = '';
      autosize();
      renderComments(comment.id);
      renderTracks();
      toast(t('listen.toast.sent'));
    } catch (err) {
      if (err.status === 401) return sessionLost();
      $('comment-msg').textContent = t(err.status === 429 ? 'listen.comment.tooMany' : 'listen.gate.error');
      btn.disabled = false;
    }
  });

  // New comments from others (and from Ocompos) while the page is open.
  let pollTimer = null;
  function schedulePoll() {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(async () => {
      if (room && document.visibilityState === 'visible') {
        try {
          const { comments } = await api('comments', { token });
          const changed = comments.length !== room.comments.length;
          room.comments = comments;
          if (changed) { renderComments(); renderTracks(); }
        } catch (err) {
          if (err.status === 401) return sessionLost();
        }
      }
      schedulePoll();
    }, 45000);
  }

  // ------------------------------------------------------------------------
  // Save / download
  // ------------------------------------------------------------------------
  function pop(btn) {
    if (!btn) return;
    btn.classList.remove('is-pop');
    void btn.offsetWidth;
    btn.classList.add('is-pop');
    setTimeout(() => btn.classList.remove('is-pop'), 600);
  }

  async function toggleSave(tr, btn) {
    tr.saved = !tr.saved;
    syncHearts(tr);
    if (tr.saved) { pop(btn); toast(t('listen.toast.saved')); } else toast(t('listen.toast.unsaved'));
    try {
      await api('event', { token, type: tr.saved ? 'save' : 'unsave', track_id: tr.id });
    } catch (err) {
      tr.saved = !tr.saved;
      syncHearts(tr);
      if (err.status === 401) sessionLost();
    }
  }

  function syncHearts(tr) {
    const i = room.tracks.indexOf(tr);
    if (rows[i]) paintSub(rows[i], tr);
    if (i === current) paintHeart($('sheet-save'), tr);
  }

  $('sheet-save').addEventListener('click', () => {
    const tr = room && room.tracks[current];
    if (tr) toggleSave(tr, $('sheet-save'));
  });

  async function download(tr, btn) {
    btn.disabled = true;
    try {
      const { url } = await api('event', { token, type: 'download', track_id: tr.id });
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      document.body.append(a);
      a.click();
      a.remove();
    } catch (err) {
      if (err.status === 401) sessionLost();
    } finally {
      btn.disabled = false;
    }
  }

  // ------------------------------------------------------------------------
  // Player
  // ------------------------------------------------------------------------
  function resetCount() {
    heard = 0;
    counted = false;
    lastTime = audio.currentTime || 0;
  }

  function play(i, at) {
    const tr = room && room.tracks[i];
    if (!tr || !tr.url) return;
    if (queue.includes(tr.id)) { queue = queue.filter((id) => id !== tr.id); saveQueue(); }
    if (i !== current) {
      current = i;
      audio.src = tr.url;
      commentsFor = tr.id;
      resetCount();
      renderComments();
    } else if (audio.ended) {
      resetCount();
    }
    if (typeof at === 'number') {
      const seekTo = () => { audio.currentTime = at; lastTime = at; };
      if (audio.readyState >= 1) seekTo();
      else audio.addEventListener('loadedmetadata', seekTo, { once: true });
    }
    audio.play().catch(() => { /* blocked until a tap; the play buttons are there */ });
    renderPlayer();
    setMediaSession(tr);
  }

  function toggle() {
    if (current < 0) return play(queue.length ? indexOfId(queue[0]) : order[0] ?? 0);
    if (audio.paused) play(current); else audio.pause();
  }

  const indexOfId = (id) => room.tracks.findIndex((tr) => tr.id === id);
  const nextIndex = (d) => {
    if (d > 0 && queue.length) { const q = indexOfId(queue[0]); if (q >= 0) return q; }
    const pos = order.indexOf(current);
    const n = order[pos + d];
    return n === undefined ? -1 : n;
  };
  const step = (d) => {
    if (!room || !room.tracks.length) return;
    if (d < 0 && audio.currentTime > 3) { audio.currentTime = 0; lastTime = 0; return; }
    const next = nextIndex(d);
    if (next >= 0) play(next);
  };

  // Shuffle: the current track stays first, the rest in random order.
  function setShuffle(on) {
    shuffled = on;
    const rest = room.tracks.map((_, i) => i).filter((i) => i !== current);
    if (on) {
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      order = current >= 0 ? [current, ...rest] : rest;
    } else {
      order = room.tracks.map((_, i) => i);
    }
    $('shuffle-btn').setAttribute('aria-pressed', String(on));
    $('sheet-shuffle').setAttribute('aria-pressed', String(on));
    renderPlayer();
  }
  $('shuffle-btn').addEventListener('click', () => {
    if (!room) return;
    setShuffle(!shuffled);
    if (shuffled) {
      toast(t('listen.shuffle'));
      if (!playing()) play(order[0]);
    }
  });
  $('to-comments').addEventListener('click', () => {
    if (!room) return;
    openComments(commentsFor || (room.tracks[0] && room.tracks[0].id), current >= 0);
  });

  $('play-all').addEventListener('click', toggle);
  $('dock-play').addEventListener('click', toggle);
  $('dock-next').addEventListener('click', () => step(1));
  $('play-btn').addEventListener('click', toggle);
  $('prev-btn').addEventListener('click', () => step(-1));
  $('next-btn').addEventListener('click', () => step(1));

  const seek = $('seek');
  seek.addEventListener('input', () => {
    if (isFinite(audio.duration)) {
      audio.currentTime = (seek.value / 1000) * audio.duration;
      lastTime = audio.currentTime;
    }
    paintProgress();
  });

  function setPlayState(node, on, labelPlay = 'listen.play') {
    node.dataset.state = on ? 'playing' : 'paused';
    if (node.tagName === 'BUTTON') {
      const key = on ? 'listen.pause' : labelPlay;
      node.dataset.i18nAttr = 'aria-label:' + key;
      node.setAttribute('aria-label', t(key));
    }
  }

  function renderPlayer() {
    const tr = room && room.tracks[current];
    const on = playing();

    // Hero button
    const pa = $('play-all');
    pa.dataset.state = on ? 'playing' : 'paused';
    $('play-all-label').textContent = t(on ? 'listen.pause' : current >= 0 ? 'listen.resume' : 'listen.playAll');
    $('room').dataset.state = on ? 'playing' : 'paused';

    // Dock
    const dock = $('dock');
    if (tr && dock.hidden) {
      dock.hidden = false;
      void dock.offsetWidth;             // commit the start state, then slide in
      dock.classList.add('is-in');
    }
    if (tr) {
      $('dock-title').textContent = tr.title;
      $('dock-sub').textContent = room.project.artist || room.project.title;
      const art = $('dock-art');
      if (room.project.cover_url && !art.firstChild) art.append(coverImg(room.project.cover_url));
    }
    setPlayState($('dock-play'), on);
    $('dock').dataset.state = on ? 'playing' : 'paused';
    $('dock-next').disabled = !tr || nextIndex(1) < 0;

    // Sheet
    const sheet = $('sheet');
    sheet.dataset.state = on ? 'playing' : 'paused';
    setPlayState($('play-btn'), on);
    if (tr) {
      $('sheet-title').textContent = tr.title;
      $('sheet-artist').textContent = room.project.artist || 'Ocompos';
      const art = $('sheet-art');
      if (room.project.cover_url && !art.querySelector('img')) art.prepend(coverImg(room.project.cover_url));
      paintHeart($('sheet-save'), tr);
    }
    $('prev-btn').disabled = !tr;
    $('next-btn').disabled = !tr || nextIndex(1) < 0;

    paintTrackStates();
    paintProgress();
    paintMarks();
    if (sheet.classList.contains('is-list')) renderQueue();
    updateSheetComment();
  }

  function paintProgress() {
    const d = audio.duration;
    const p = isFinite(d) && d > 0 ? Math.min(audio.currentTime / d, 1) : 0;
    if (document.activeElement !== seek) seek.value = String(Math.round(p * 1000));
    seek.style.setProperty('--p', (p * 100).toFixed(2) + '%');
    seek.setAttribute('aria-valuetext', fmtTime(audio.currentTime) + ' / ' + fmtTime(d));
    $('time-cur').textContent = fmtTime(audio.currentTime);
    const fallback = room && room.tracks[current] && room.tracks[current].duration_s;
    $('time-dur').textContent = '-' + fmtTime((isFinite(d) ? d : fallback || 0) - audio.currentTime);
    $('dock-bar').style.setProperty('--p', p.toFixed(4));
    if (rows[current]) rows[current].style.setProperty('--p', p.toFixed(4));
  }

  // Comment markers on the scrubber of the "now playing" sheet.
  function paintMarks() {
    const box = $('scrub-marks');
    box.replaceChildren();
    const tr = room && room.tracks[current];
    const d = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : tr && tr.duration_s;
    if (!tr || !d || true) return;   // comments are off: no markers
    room.comments.filter((c) => c.track_id === tr.id && c.at_seconds != null && c.at_seconds <= d).forEach((c) => {
      const m = el('i');
      m.style.left = (c.at_seconds / d * 100).toFixed(2) + '%';
      box.append(m);
    });
  }

  let commentShown = '';
  function updateSheetComment() {
    const label = audio.currentTime > 0 ? fill('listen.commentHere', { t: fmtTime(audio.currentTime) }) : t('listen.commentTrack');
    if (label !== commentShown) { $('sheet-comment').setAttribute('aria-label', label); commentShown = label; }
  }

  // Smooth progress while playing; timeupdate alone only fires ~4×/s.
  let raf = 0;
  function loop() {
    paintProgress();
    raf = playing() ? requestAnimationFrame(loop) : 0;
  }

  audio.addEventListener('timeupdate', () => {
    const now = audio.currentTime;
    const delta = now - lastTime;
    lastTime = now;
    // Only time that actually played: small forward steps, not seeks.
    if (delta > 0 && delta < 2 && !audio.seeking) heard += delta;
    const d = isFinite(audio.duration) ? audio.duration : 60;
    if (!counted && heard >= Math.min(30, d * 0.5) && room && room.tracks[current]) {
      counted = true;
      api('event', { token, type: 'play', track_id: room.tracks[current].id }).catch((err) => {
        if (err.status === 401) sessionLost();
      });
    }
    if (!raf) paintProgress();
    updatePin();
    updateSheetComment();
  });
  audio.addEventListener('seeked', () => { lastTime = audio.currentTime; });
  audio.addEventListener('loadedmetadata', () => { paintProgress(); paintMarks(); });
  audio.addEventListener('play', () => { renderPlayer(); if (!raf) raf = requestAnimationFrame(loop); });
  audio.addEventListener('pause', renderPlayer);
  audio.addEventListener('ended', () => {
    resetCount();
    const nx = room ? nextIndex(1) : -1;
    if (nx >= 0) play(nx);
    else renderPlayer();
  });

  // Signed URLs expire after a few hours: fetch fresh ones and carry on.
  audio.addEventListener('error', () => {
    if (!room || !token || refreshing) return;
    const at = audio.currentTime;
    const id = room.tracks[current] && room.tracks[current].id;
    refreshing = api('resume', { slug, token, owner_jwt: ownerJwt() })
      .then((data) => {
        room = data;
        const idx = room.tracks.findIndex((x) => x.id === id);
        current = -1;
        renderRoom();
        if (idx >= 0) play(idx, at);
      })
      .catch((err) => { if (err.status === 401) sessionLost(); })
      .finally(() => { setTimeout(() => { refreshing = null; }, 30000); });
  });

  function setMediaSession(tr) {
    if (!('mediaSession' in navigator) || !tr) return;
    const art = room.project.cover_url ? [{ src: room.project.cover_url, sizes: '1200x1200' }] : [];
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: tr.title, artist: room.project.artist || 'Ocompos', album: room.project.title, artwork: art,
      });
    } catch (e) { /* lock-screen info is a nicety, never a blocker */ }
    const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch (e) { /* unsupported */ } };
    set('play', () => toggle());
    set('pause', () => audio.pause());
    set('previoustrack', () => step(-1));
    set('nexttrack', () => step(1));
    set('seekto', (e) => { if (isFinite(audio.duration)) { audio.currentTime = e.seekTime; lastTime = e.seekTime; } });
  }

  // ------------------------------------------------------------------------
  // Queue: the listener lines songs up; it plays them next and remembers them
  // on this device. Each add is reported, so Studio shows what people want.
  // ------------------------------------------------------------------------
  function saveQueue() {
    store.set(QUEUE_KEY, queue);
    if (room) { room.tracks.forEach((tr, i) => { if (rows[i]) paintSub(rows[i], tr); }); renderQueue(); renderPlayer(); }
  }
  function toggleQueue(tr) {
    const had = queue.includes(tr.id);
    queue = had ? queue.filter((id) => id !== tr.id) : [...queue, tr.id];
    saveQueue();
    toast(t(had ? 'listen.queue.removed' : 'listen.queue.added'));
    if (!had) api('event', { token, type: 'queue', track_id: tr.id }).catch((err) => { if (err.status === 401) sessionLost(); });
  }

  function queueRow(i, opts) {
    const tr = room.tracks[i];
    const li = el('li', 'q-item' + (i === current ? ' is-current' : ''));
    const main = el('button', 'q-main');
    main.type = 'button';
    main.setAttribute('aria-label', fill('listen.playTrack', { title: tr.title }));
    const art = el('span', 'q-art');
    if (room.project.cover_url) art.append(coverImg(room.project.cover_url));
    const txt = el('span', 'q-text');
    txt.append(el('span', 'q-title', tr.title), el('span', 'q-sub', tr.duration_s ? fmtTime(tr.duration_s) : ''));
    main.append(art, txt);
    main.addEventListener('click', () => play(i));
    li.append(main);
    if (opts.action) {
      const b = el('button', 'q-act');
      b.type = 'button';
      const inQ = queue.includes(tr.id);
      b.append(icon(opts.action === 'remove' ? 'i-close' : 'i-queue'));
      b.classList.toggle('is-on', opts.action === 'add' && inQ);
      b.setAttribute('aria-label', fill(opts.action === 'remove' || inQ ? 'listen.queue.removeT' : 'listen.queue.addT', { title: tr.title }));
      b.addEventListener('click', () => toggleQueue(tr));
      li.append(b);
    }
    return li;
  }

  function renderQueue() {
    if (!room) return;
    const mine = $('q-mine');
    mine.replaceChildren(...queue.map((id) => indexOfId(id)).filter((i) => i >= 0).map((i) => queueRow(i, { action: 'remove' })));
    $('q-empty').hidden = queue.length > 0;
    $('q-clear').hidden = queue.length === 0;
    $('q-next-title').textContent = fill('listen.queue.next', { project: room.project.title });
    // The whole project in play order, the current song marked: tap to play, + to line up
    $('q-next').replaceChildren(...order.map((i) => queueRow(i, { action: i === current ? null : 'add' })));
  }
  $('q-clear').addEventListener('click', () => { queue = []; saveQueue(); toast(t('listen.queue.cleared')); });

  function setListMode(on) {
    sheet.classList.toggle('is-list', on);
    $('sheet-queue').hidden = !on;
    $('sheet-list').setAttribute('aria-pressed', String(on));
    if (on) { renderQueue(); $('sheet-queue').scrollTop = 0; }
  }

  // ------------------------------------------------------------------------
  // Now playing sheet
  // ------------------------------------------------------------------------
  const sheet = $('sheet');
  let sheetTimer;

  // While the sheet is open, the page behind it is out of reach for Tab and screen readers.
  function setBackgroundInert(on) {
    [$('main'), $('dock'), document.querySelector('.topbar')].forEach((n) => { if (n) n.inert = on; });
  }

  let sheetHistory = false;     // our history entry is on top while the sheet is open
  function openSheet() {
    if (current < 0) return;
    if (!sheet.hidden && sheet.classList.contains('is-open')) return;
    if (!sheetHistory) { try { history.pushState({ sheet: 1 }, ''); sheetHistory = true; } catch (e) { /* ok */ } }
    clearTimeout(sheetTimer);
    sheet.hidden = false;
    document.body.classList.add('is-locked');
    setBackgroundInert(true);
    void sheet.offsetWidth;
    sheet.classList.add('is-open');
    renderPlayer();
    setTimeout(() => $('sheet-close').focus({ preventScroll: true }), 80);
  }

  function closeSheet(instant, fromHistory) {
    if (sheet.hidden) return;
    if (sheetHistory && !fromHistory) { sheetHistory = false; try { history.back(); } catch (e) { /* ok */ } }
    if (fromHistory) sheetHistory = false;
    sheet.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    setBackgroundInert(false);
    clearTimeout(sheetTimer);
    sheetTimer = setTimeout(() => { sheet.hidden = true; setListMode(false); }, instant || reduced.matches ? 0 : 560);
  }
  addEventListener('popstate', () => { if (sheetHistory) closeSheet(false, true); });

  $('dock-open').addEventListener('click', openSheet);
  $('sheet-close').addEventListener('click', () => { closeSheet(); $('dock-open').focus({ preventScroll: true }); });
  $('sheet-more').addEventListener('click', () => { if (current >= 0) openMenu(current, $('sheet-more')); });
  $('sheet-shuffle').addEventListener('click', () => { if (room) setShuffle(!shuffled); });
  $('sheet-list').addEventListener('click', () => setListMode(!sheet.classList.contains('is-list')));
  $('sheet-comment').addEventListener('click', () => {
    const tr = room && room.tracks[current];
    if (!tr) return;
    closeSheet();
    setTimeout(() => openComments(tr.id, true), reduced.matches ? 0 : 300);
  });

  // Swipe down on the sheet's artwork / header to close it.
  let touchY = null;
  sheet.addEventListener('touchstart', (e) => {
    if (e.target.closest('.seek, .sheet-tools, .transport, .sheet-queue')) return;
    touchY = e.touches[0].clientY;
  }, { passive: true });
  sheet.addEventListener('touchend', (e) => {
    if (touchY != null && e.changedTouches[0].clientY - touchY > 90) closeSheet();
    touchY = null;
  });

  // Keep Tab inside the open sheet.
  sheet.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...sheet.querySelectorAll('button:not([disabled]), input')].filter((n) => n.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // ------------------------------------------------------------------------
  // Keyboard: space plays, arrows seek, Escape closes the sheet
  // ------------------------------------------------------------------------
  document.addEventListener('keydown', (e) => {
    if (!room) return;
    if (e.key === 'Escape' && !sheet.hidden) { closeSheet(); $('dock-open').focus({ preventScroll: true }); return; }
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|BUTTON|SELECT|A)$/.test(tag)) return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && current >= 0 && isFinite(audio.duration)) {
      audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
      lastTime = audio.currentTime;
    }
  });

  function sessionLost() {
    audio.pause();
    closeComments();
    closeSheet(true);
    store.del(TOKEN_KEY);
    room = null;
    token = null;
    current = -1;
    clearAmbient();
    showGate('listen.gate.expired');
  }

  document.addEventListener('langchange', () => {
    if (room) renderRoom();
    const m = $('pass-msg');
    if (m.dataset.key) m.textContent = t(m.dataset.key);
    commentShown = '';
    pinShown = '';
    if (menu.open && room && room.tracks[menuFor]) paintMenuSave(room.tracks[menuFor]);
  });

  // ------------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------------
  (async function boot() {
    if (!ENDPOINT || !cfg.anonKey) return showGate('listen.gate.noConfig');
    if (!slug) return showGate('listen.gate.noProject');
    const saved = store.get(TOKEN_KEY);
    if (typeof saved === 'string' && saved) {
      show('loading');
      try {
        const data = await api('resume', { slug, token: saved, owner_jwt: ownerJwt() });
        transition(() => openRoom(data, true));
        return;
      } catch (err) {
        if (err.status === 401) store.del(TOKEN_KEY);
        return showGate(err.status === 401 ? null : 'listen.gate.error');
      }
    }
    showGate();
  })();
})();
