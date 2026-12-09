// ============================================
// INVITED LISTENERS ON THE SITE — tells the owner when someone he invited to
// a listening room (same browser) opens the landing page, plays a track or
// taps Book. Everyone else: nothing is sent. No cookies, no location, no IP:
// only the listening room's device id already in this browser.
// Skipped for Do Not Track / Global Privacy Control, and for the owner while
// logged into Studio.
// ============================================
(() => {
  const cfg = window.OCOMPOS_SUPABASE || {};
  if (!cfg.url || !cfg.anonKey) return;
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl) return;

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  let roomDevice;
  try { roomDevice = JSON.parse(ls.get('ocompos-room-device') || 'null'); } catch (e) { roomDevice = null; }
  if (!/^[A-Za-z0-9-]{8,64}$/.test(roomDevice || '')) return; // never been in a listening room

  const ENDPOINT = cfg.url.replace(/\/+$/, '') + '/functions/v1/room';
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
  const send = (type, label) => {
    const headers = { 'content-type': 'application/json', apikey: cfg.anonKey };
    if (!cfg.anonKey.startsWith('sb_')) headers.authorization = 'Bearer ' + cfg.anonKey;
    const body = JSON.stringify({ action: 'site', type, room_device: roomDevice, owner_jwt: ownerJwt(), label });
    fetch(ENDPOINT, { method: 'POST', headers, body, keepalive: true }).catch(() => {});
  };

  // The visit: once per browser per 30 minutes
  const last = +ls.get('ocompos-visit-at') || 0;
  if (Date.now() - last > 30 * 60 * 1000) {
    ls.set('ocompos-visit-at', String(Date.now()));
    send('visit');
  }

  // Book taps and plays
  const played = new Set();
  document.addEventListener('click', (e) => {
    if (e.target.closest('a[data-wa], a[href*="wa.me"]')) return send('book');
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
      send('play', title.slice(0, 120));
    }, 700);
  }, true);
})();
