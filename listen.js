/* ==========================================================================
   LISTENING ROOM — listen.html?p=<project-slug>
   Password → name → private tracklist with player, saves, downloads and
   per-track comments. Everything goes through the `room` Edge Function;
   audio comes from short-lived signed URLs.

   A play is reported once the listener has actually heard 30 s of a track
   (or half of it, if it is shorter than a minute). Seeking doesn't count.
   ========================================================================== */
(() => {
  'use strict';

  const cfg = window.OCOMPOS_SUPABASE || {};
  const ENDPOINT = cfg.url ? cfg.url.replace(/\/+$/, '') + '/functions/v1/room' : '';
  const slug = (new URLSearchParams(location.search).get('p') || '').trim().toLowerCase();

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
    // Legacy anon keys are JWTs and may also go in Authorization;
    // new sb_publishable_ keys must not.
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
  // Formatting
  // ------------------------------------------------------------------------
  const fmtTime = (s) => {
    if (!isFinite(s) || s < 0) s = 0;
    return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  };
  const lang = () => (window.i18n && window.i18n.lang) || 'en';
  const fmtAgo = (iso) => {
    const diff = (new Date(iso).getTime() - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
    const steps = [[60, 'second'], [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400]];
    const abs = Math.abs(diff);
    if (abs < 45) return rtf.format(0, 'second');
    for (const [limit, unit, div] of steps) {
      if (abs < limit) return rtf.format(Math.round(diff / (div || 1)), unit);
    }
    return new Intl.DateTimeFormat(lang(), { day: 'numeric', month: 'short' }).format(new Date(iso));
  };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const svgUse = (id) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'icon');
    s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#' + id);
    s.appendChild(u);
    return s;
  };

  // ------------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------------
  let room = null;              // payload from enter/resume
  let token = null;
  let current = -1;             // index of loaded track
  let commentsFor = null;       // track id shown in the comments section
  let password = '';            // kept in memory between the two gate steps only
  let heard = 0;                // seconds actually listened, this play-through
  let counted = false;          // play already reported for this play-through
  let lastTime = 0;
  let refreshing = null;

  const audio = new Audio();
  audio.preload = 'metadata';

  // ------------------------------------------------------------------------
  // Views
  // ------------------------------------------------------------------------
  const show = (view) => {
    $('loading').hidden = view !== 'loading';
    $('gate').hidden = view !== 'gate';
    $('room').hidden = view !== 'room';
    $('player').hidden = view !== 'room';
  };

  function gateMessage(key, form = 'pass') {
    const m = $(form + '-msg');
    m.dataset.key = key || '';
    m.textContent = key ? t(key) : '';
    m.classList.toggle('is-error', !!key);
  }

  function showGate(messageKey) {
    show('gate');
    $('pass-form').hidden = false;
    $('name-form').hidden = true;
    gateMessage(messageKey);
    if (!ENDPOINT || !slug) {
      $('pass-input').disabled = true;
      $('pass-form').querySelector('[type=submit]').disabled = true;
      return;
    }
    setTimeout(() => $('pass-input').focus(), 50);
  }

  const errorKey = (err) => {
    if (err.status === 401) return 'listen.gate.wrong';
    if (err.status === 429) return 'listen.gate.tooMany';
    return 'listen.gate.error';
  };

  // ------------------------------------------------------------------------
  // Gate
  // ------------------------------------------------------------------------
  $('pass-reveal').addEventListener('click', () => {
    const input = $('pass-input');
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    const btn = $('pass-reveal');
    btn.setAttribute('aria-pressed', String(reveal));
    btn.dataset.i18n = reveal ? 'listen.gate.hide' : 'listen.gate.show';
    btn.textContent = t(btn.dataset.i18n);
  });

  $('pass-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = $('pass-input').value;
    if (!value) { $('pass-input').focus(); return; }
    const btn = e.submitter || $('pass-form').querySelector('[type=submit]');
    btn.disabled = true;
    gateMessage('');
    try {
      await api('check', { slug, password: value });
      password = value;
      const known = store.get(NAME_KEY);
      if (typeof known === 'string' && known.trim()) {
        await enter(known);
      } else {
        $('pass-form').hidden = true;
        $('name-form').hidden = false;
        setTimeout(() => $('name-input').focus(), 50);
      }
    } catch (err) {
      gateMessage(errorKey(err));
      $('pass-input').select();
    } finally {
      btn.disabled = false;
    }
  });

  $('name-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('name-input').value.replace(/\s+/g, ' ').trim();
    if (!name) { $('name-input').focus(); return; }
    const btn = e.submitter || $('name-form').querySelector('[type=submit]');
    btn.disabled = true;
    gateMessage('', 'name');
    try {
      await enter(name);
    } catch (err) {
      if (err.status === 401) { showGate('listen.gate.expired'); return; }
      gateMessage(errorKey(err), 'name');
    } finally {
      btn.disabled = false;
    }
  });

  async function enter(name) {
    const data = await api('enter', { slug, password, name, device_id: deviceId(), owner_jwt: ownerJwt() });
    password = '';
    $('pass-input').value = '';
    store.set(NAME_KEY, data.listener.name);
    openRoom(data);
  }

  $('not-you').addEventListener('click', () => {
    audio.pause();
    store.del(TOKEN_KEY);
    store.del(NAME_KEY);
    room = null;
    token = null;
    $('name-input').value = '';
    showGate();
  });

  // ------------------------------------------------------------------------
  // Room
  // ------------------------------------------------------------------------
  function openRoom(data) {
    token = data.token;
    store.set(TOKEN_KEY, token);
    room = data;
    if (commentsFor && !room.tracks.some((tr) => tr.id === commentsFor)) commentsFor = null;
    if (!commentsFor && room.tracks[0]) commentsFor = room.tracks[0].id;
    show('room');
    renderRoom();
    schedulePoll();
  }

  function renderRoom() {
    if (!room) return;
    const p = room.project;
    document.title = p.title + ' · Ocompos';

    const cover = $('room-cover');
    cover.replaceChildren();
    if (p.cover_url) {
      const img = el('img', 'cover');
      img.src = p.cover_url;
      img.alt = '';
      img.decoding = 'async';
      cover.replaceWith(img);
      img.id = 'room-cover';
    }

    $('room-title').textContent = p.title;
    const n = room.tracks.length;
    $('room-meta').textContent = [p.artist, fill(n === 1 ? 'listen.tracks.one' : 'listen.tracks.many', { n })]
      .filter(Boolean).join(' · ');
    $('owner-note').hidden = !room.listener.is_owner;
    $('not-you').textContent = fill('listen.notYou', { name: room.listener.name });

    renderTracks();
    renderComments();
    renderPlayer();
  }

  function commentCount(trackId) {
    return room.comments.filter((c) => c.track_id === trackId).length;
  }

  function renderTracks() {
    const list = $('tracklist');
    list.replaceChildren();
    room.tracks.forEach((tr, i) => {
      const li = el('li', 'track');
      li.classList.toggle('is-current', i === current);
      li.classList.toggle('is-playing', i === current && !audio.paused);

      const main = el('button', 'track-main');
      main.type = 'button';
      main.setAttribute('aria-label', fill('listen.playTrack', { title: tr.title }));
      if (i === current) main.setAttribute('aria-current', 'true');
      const num = el('span', 'track-num');
      if (i === current) {
        const eq = el('span', 'eq');
        eq.setAttribute('aria-hidden', 'true');
        eq.append(el('i'), el('i'), el('i'));
        num.append(eq);
      } else {
        num.textContent = String(i + 1);
      }
      const text = el('span', 'track-text');
      text.append(el('span', 'track-title', tr.title));
      if (tr.duration_s) text.append(el('span', 'track-dur', fmtTime(tr.duration_s)));
      main.append(num, text);
      main.addEventListener('click', () => (i === current ? toggle() : play(i)));

      const actions = el('div', 'track-actions');

      const save = el('button', 'icon-btn');
      save.type = 'button';
      save.setAttribute('aria-pressed', String(!!tr.saved));
      save.setAttribute('aria-label', fill(tr.saved ? 'listen.unsave' : 'listen.save', { title: tr.title }));
      save.append(svgUse('i-heart'));
      save.addEventListener('click', () => toggleSave(tr));

      const talk = el('button', 'icon-btn');
      talk.type = 'button';
      talk.classList.toggle('is-active', commentsFor === tr.id);
      talk.setAttribute('aria-label', fill('listen.commentsOn', { title: tr.title }));
      talk.append(svgUse('i-comment'));
      const cc = commentCount(tr.id);
      if (cc) talk.append(el('span', null, String(cc)));
      talk.addEventListener('click', () => {
        commentsFor = tr.id;
        renderTracks();
        renderComments();
        $('comments-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
        $('comment-input').focus({ preventScroll: true });
      });

      actions.append(save, talk);

      if (room.project.downloads_enabled) {
        const dl = el('button', 'icon-btn');
        dl.type = 'button';
        dl.setAttribute('aria-label', fill('listen.download', { title: tr.title }));
        dl.append(svgUse('i-download'));
        dl.addEventListener('click', () => download(tr, dl));
        actions.append(dl);
      }

      li.append(main, actions);
      list.append(li);
    });
  }

  // ------------------------------------------------------------------------
  // Comments
  // ------------------------------------------------------------------------
  function renderComments() {
    const tr = room.tracks.find((x) => x.id === commentsFor);
    const title = $('comments-title');
    title.replaceChildren(el('span', null, t('listen.comments')));
    if (tr) title.append(el('small', null, tr.title));
    $('comment-form').hidden = !tr;

    const list = $('comment-list');
    list.replaceChildren();
    const items = tr ? room.comments.filter((c) => c.track_id === tr.id) : [];
    $('comments-empty').hidden = !tr || items.length > 0;

    items.forEach((c) => {
      const li = el('li', 'comment' + (c.is_admin ? ' is-owner' : ''));
      const head = el('div', 'comment-head');
      const who = c.is_admin ? t('listen.owner') : c.author_name;
      head.append(el('span', 'comment-author', c.mine && !c.is_admin ? `${who} (${t('listen.you')})` : who));
      if (c.at_seconds != null) {
        const jump = el('button', 'badge', fmtTime(c.at_seconds));
        jump.type = 'button';
        jump.setAttribute('aria-label', fill('listen.comment.jump', { t: fmtTime(c.at_seconds) }));
        jump.addEventListener('click', () => {
          const idx = room.tracks.findIndex((x) => x.id === c.track_id);
          play(idx, c.at_seconds);
        });
        head.append(jump);
      }
      head.append(el('span', 'comment-when', fmtAgo(c.created_at)));
      li.append(head, el('p', 'comment-body', c.body));
      list.append(li);
    });
    updatePin();
  }

  function updatePin() {
    const tr = room && room.tracks[current];
    const can = !!tr && tr.id === commentsFor && audio.currentTime > 0;
    $('pin-wrap').hidden = !can;
    if (can) $('pin-label').textContent = fill('listen.comment.pin', { t: fmtTime(audio.currentTime) });
  }

  $('comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = $('comment-input').value.trim();
    if (!body || !commentsFor) { $('comment-input').focus(); return; }
    const pinned = !$('pin-wrap').hidden && $('pin-input').checked;
    const btn = e.submitter || $('comment-form').querySelector('[type=submit]');
    btn.disabled = true;
    $('comment-msg').textContent = '';
    try {
      const { comment } = await api('comment', {
        token,
        track_id: commentsFor,
        body,
        at_seconds: pinned ? audio.currentTime : undefined,
      });
      room.comments.push(comment);
      $('comment-input').value = '';
      renderComments();
      renderTracks();
    } catch (err) {
      if (err.status === 401) return sessionLost();
      $('comment-msg').textContent = t(err.status === 429 ? 'listen.comment.tooMany' : 'listen.gate.error');
    } finally {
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
  async function toggleSave(tr) {
    tr.saved = !tr.saved;
    renderTracks();
    try {
      await api('event', { token, type: tr.saved ? 'save' : 'unsave', track_id: tr.id });
    } catch (err) {
      tr.saved = !tr.saved;
      renderTracks();
      if (err.status === 401) sessionLost();
    }
  }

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
    audio.play().catch(() => { /* blocked until a tap; the play button is there */ });
    renderTracks();
    renderPlayer();
    setMediaSession(tr);
  }

  function toggle() {
    if (current < 0) return play(0);
    if (audio.paused) play(current); else audio.pause();
  }

  const step = (d) => {
    if (!room || !room.tracks.length) return;
    if (d < 0 && audio.currentTime > 3) { audio.currentTime = 0; lastTime = 0; return; }
    const next = current + d;
    if (next >= 0 && next < room.tracks.length) play(next);
  };

  $('play-btn').addEventListener('click', toggle);
  $('prev-btn').addEventListener('click', () => step(-1));
  $('next-btn').addEventListener('click', () => step(1));

  const seek = $('seek');
  seek.addEventListener('input', () => {
    if (isFinite(audio.duration)) {
      audio.currentTime = (seek.value / 1000) * audio.duration;
      lastTime = audio.currentTime;
    }
    paintSeek();
  });

  function paintSeek() {
    const d = audio.duration;
    const p = isFinite(d) && d > 0 ? audio.currentTime / d : 0;
    if (document.activeElement !== seek) seek.value = String(Math.round(p * 1000));
    seek.style.setProperty('--p', (p * 100).toFixed(2) + '%');
    seek.setAttribute('aria-valuetext', fmtTime(audio.currentTime) + ' / ' + fmtTime(d));
    $('time-cur').textContent = fmtTime(audio.currentTime);
    $('time-dur').textContent = fmtTime(isFinite(d) ? d : (room && room.tracks[current] && room.tracks[current].duration_s) || 0);
  }

  function renderPlayer() {
    const tr = room && room.tracks[current];
    $('player-title').textContent = tr ? tr.title : t('listen.pickTrack');
    const playing = !audio.paused && !!tr;
    const btn = $('play-btn');
    btn.dataset.i18nAttr = 'aria-label:' + (playing ? 'listen.pause' : 'listen.play');
    btn.setAttribute('aria-label', t(playing ? 'listen.pause' : 'listen.play'));
    btn.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
    $('prev-btn').disabled = !tr;
    $('next-btn').disabled = !room || current >= room.tracks.length - 1;
    paintSeek();
  }

  audio.addEventListener('timeupdate', () => {
    const now = audio.currentTime;
    const delta = now - lastTime;
    lastTime = now;
    // Only time that actually played: small forward steps, not seeks.
    if (delta > 0 && delta < 2 && !audio.seeking) heard += delta;
    const d = isFinite(audio.duration) ? audio.duration : 60;
    const needed = Math.min(30, d * 0.5);
    if (!counted && heard >= needed && room && room.tracks[current]) {
      counted = true;
      api('event', { token, type: 'play', track_id: room.tracks[current].id }).catch((err) => {
        if (err.status === 401) sessionLost();
      });
    }
    paintSeek();
    if (!$('pin-wrap').hidden || (room && room.tracks[current] && room.tracks[current].id === commentsFor)) updatePin();
  });
  audio.addEventListener('seeked', () => { lastTime = audio.currentTime; });
  audio.addEventListener('loadedmetadata', paintSeek);
  audio.addEventListener('play', () => { renderTracks(); renderPlayer(); });
  audio.addEventListener('pause', () => { renderTracks(); renderPlayer(); });
  audio.addEventListener('ended', () => {
    resetCount();
    if (room && current < room.tracks.length - 1) play(current + 1);
    else renderPlayer();
  });

  // Signed URLs expire after a few hours: fetch fresh ones and carry on.
  audio.addEventListener('error', async () => {
    if (!room || !token || refreshing) return;
    const at = audio.currentTime;
    const id = room.tracks[current] && room.tracks[current].id;
    refreshing = api('resume', { slug, token, owner_jwt: ownerJwt() })
      .then((data) => {
        room = data;
        const idx = room.tracks.findIndex((x) => x.id === id);
        if (idx < 0) { current = -1; renderRoom(); return; }
        current = -1;
        renderRoom();
        play(idx, at);
      })
      .catch((err) => { if (err.status === 401) sessionLost(); })
      .finally(() => { setTimeout(() => { refreshing = null; }, 30000); });
  });

  function setMediaSession(tr) {
    if (!('mediaSession' in navigator) || !tr) return;
    const art = room.project.cover_url ? [{ src: room.project.cover_url, sizes: '512x512' }] : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: tr.title,
      artist: room.project.artist || 'Ocompos',
      album: room.project.title,
      artwork: art,
    });
    const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch (e) { /* unsupported */ } };
    set('play', () => toggle());
    set('pause', () => audio.pause());
    set('previoustrack', () => step(-1));
    set('nexttrack', () => step(1));
  }

  // Space toggles play when focus isn't on a control or field.
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || !room) return;
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|BUTTON|SELECT|A)$/.test(tag)) return;
    e.preventDefault();
    toggle();
  });

  function sessionLost() {
    audio.pause();
    store.del(TOKEN_KEY);
    room = null;
    token = null;
    showGate('listen.gate.expired');
  }

  document.addEventListener('langchange', () => {
    if (room) renderRoom();
    const m = $('pass-msg');
    if (m.dataset.key) m.textContent = t(m.dataset.key);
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
        openRoom(await api('resume', { slug, token: saved, owner_jwt: ownerJwt() }));
        return;
      } catch (err) {
        if (err.status === 401) store.del(TOKEN_KEY);
        return showGate(err.status === 401 ? null : 'listen.gate.error');
      }
    }
    showGate();
  })();
})();
