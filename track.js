// ============================================
// VISITS — tells the owner who is on the landing page.
// Sends one "visit" per browser per 30 minutes, plus a Book tap, a track
// played, or a YouTube click, to the `room` Edge Function, which stores it
// and pings Telegram. No cookies, no IP stored: a random id kept in this
// browser, the referring site, device type, language and the approximate
// city (from Vercel). Skipped for Do Not Track / Global Privacy Control,
// and for the owner while logged into Studio.
// ============================================
(() => {
  const cfg = window.OCOMPOS_SUPABASE || {};
  if (!cfg.url || !cfg.anonKey) return;
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl) return;
  const ENDPOINT = cfg.url.replace(/\/+$/, '') + '/functions/v1/room';

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  const newId = () => (crypto.randomUUID && crypto.randomUUID()) ||
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  let visitor = ls.get('ocompos-visitor');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(visitor || '')) { visitor = newId(); ls.set('ocompos-visitor', visitor); }

  // The listening room's device id (same browser), so the visit can carry a name
  let roomDevice;
  try { roomDevice = JSON.parse(ls.get('ocompos-room-device') || 'null') || undefined; } catch (e) { roomDevice = undefined; }

  // The owner, logged into Studio in this browser: send the login so it's skipped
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

  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : /Linux/.test(ua) ? 'Linux PC' : 'Other';
  const browser = /Instagram/.test(ua) ? 'Instagram app' : /FBAN|FBAV/.test(ua) ? 'Facebook app' : /Snapchat/.test(ua) ? 'Snapchat app'
    : /TikTok|musical_ly/.test(ua) ? 'TikTok app' : /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome'
    : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  const lang = () => (window.i18n && window.i18n.lang) || document.documentElement.lang || '';

  let geo = {};
  const send = (type, extra = {}) => {
    const headers = { 'content-type': 'application/json', apikey: cfg.anonKey };
    if (!cfg.anonKey.startsWith('sb_')) headers.authorization = 'Bearer ' + cfg.anonKey;
    const body = JSON.stringify({
      action: 'site', type, visitor_id: visitor, room_device: roomDevice, owner_jwt: ownerJwt(),
      device, browser, lang: lang(), country: geo.country, city: geo.city, ...extra,
    });
    fetch(ENDPOINT, { method: 'POST', headers, body, keepalive: true }).catch(() => {});
  };

  // --- The visit: once per browser per 30 minutes ---
  const last = +ls.get('ocompos-visit-at') || 0;
  const geoReady = fetch('/api/geo', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
    .then((g) => { geo = g || {}; });
  if (Date.now() - last > 30 * 60 * 1000) {
    ls.set('ocompos-visit-at', String(Date.now()));
    let host = '';
    try { host = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) { /* ignore */ }
    if (host === location.hostname) host = '';
    const utm = new URLSearchParams(location.search).get('utm_source') || '';
    Promise.race([geoReady, new Promise((r) => setTimeout(r, 1500))]).then(() => send('visit', { referrer: host, utm }));
  }

  // --- What they do ---
  const sectionOf = (el) => {
    const sec = el.closest('section[id], header, footer');
    if (!sec) return 'floating button';
    return sec.id === 'home' ? 'hero' : sec.id || sec.tagName.toLowerCase();
  };
  const played = new Set();
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-wa], a[href*="wa.me"]');
    if (a) return send('book', { label: sectionOf(a) });
    const yt = e.target.closest('a[href*="youtube.com"], a[href*="youtu.be"]');
    if (yt) return send('youtube', { label: sectionOf(yt) });
    // Plays: read the title once the player has switched to the tapped track
    const ab = e.target.closest('.ab-play');
    const pl = e.target.closest('[data-player] .player-toggle, [data-player] .track, [data-player] .player-skip');
    if (!ab && !pl) return;
    setTimeout(() => {
      const playing = ab ? document.querySelector('[data-ab].is-playing') : document.querySelector('[data-player].is-playing');
      if (!playing) return;
      const title = ab
        ? 'Before/After: ' + ((document.querySelector('.ab-caption-title') || {}).textContent || '').trim()
        : ((document.querySelector('[data-player] .now-title') || {}).textContent || '').trim();
      if (!title || played.has(title)) return;
      played.add(title);
      send('play', { label: title.slice(0, 120) });
    }, 700);
  }, true);
})();
