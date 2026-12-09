// ==========================================================================
// room: the only door listeners have into a private project.
//
// POST JSON { action, ... }
//   check    { slug, password }                      → { ok }
//   enter    { slug, password, name, device_id, owner_jwt? } → room payload
//   resume   { slug, token, owner_jwt? }             → room payload (fresh audio URLs)
//   event    { token, type: play|save|unsave|download, track_id } → { ok, url? }
//   comments { token }                               → { comments }
//   comment  { token, track_id, body, at_seconds? }  → { comment }
//   site     { visitor_id, type: visit|play|book|youtube, … } → { ok }  (landing page)
//
// Uses the service role, so every action checks the password or a session
// token itself. Deploy with verify_jwt = false (see supabase/config.toml):
// listeners have no Supabase login.
// ==========================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import { esc, sendTelegram } from '../_shared/telegram.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const BUCKET = 'rooms';
const AUDIO_URL_TTL = 60 * 60 * 6;      // 6 h; the page asks for fresh ones when they lapse
const DOWNLOAD_URL_TTL = 60 * 5;
const MAX_FAILS = 10;                    // wrong passwords per slug+IP …
const FAIL_WINDOW_MIN = 15;              // … in this many minutes
const MAX_FAILS_PROJECT_HOUR = 30;       // wrong codes per project per hour, all connections
const PLAY_DEDUPE_S = 60;                // same track twice within 60 s = one play
const PLAY_NOTIFY_GAP_MIN = 10;          // one "listened" ping per listener+track per 10 min
const REVISIT_GAP_MIN = 30;              // a returning visit counts as a new "open" after 30 min

const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

// Notifications must not slow the listener down.
const background = (p: Promise<unknown>) => {
  const safe = p.catch((e) => console.error(e));
  try { EdgeRuntime?.waitUntil(safe); } catch { /* local serve */ }
};

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const cleanName = (v: unknown) =>
  str(v, 80).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').slice(0, 40).trim();

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const clientIp = (req: Request) =>
  req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';

// --------------------------------------------------------------------------
// Password + owner checks
// --------------------------------------------------------------------------
async function verifyPassword(req: Request, slugIn: unknown, passwordIn: unknown): Promise<string> {
  const slug = str(slugIn, 60).toLowerCase();
  const password = typeof passwordIn === 'string' ? passwordIn.slice(0, 200) : '';
  if (!slug || !password) throw new HttpError(400, 'missing');

  const ip = clientIp(req);
  const [{ count: mine }, { count: all }] = await Promise.all([
    db.from('failed_attempts').select('id', { count: 'exact', head: true })
      .eq('slug', slug).eq('ip', ip).gte('created_at', ago(FAIL_WINDOW_MIN)),
    db.from('failed_attempts').select('id', { count: 'exact', head: true })
      .eq('slug', slug).gte('created_at', ago(60)),
  ]);
  // Per connection, and per project across all connections: a 4-digit code
  // must not be guessable by switching networks.
  if ((mine ?? 0) >= MAX_FAILS || (all ?? 0) >= MAX_FAILS_PROJECT_HOUR) throw new HttpError(429, 'too_many');

  const { data: projectId, error } = await db.rpc('check_project_password', { p_slug: slug, p_password: password });
  if (error) throw error;
  if (!projectId) {
    await db.from('failed_attempts').insert({ slug, ip });
    if ((all ?? 0) + 1 === MAX_FAILS_PROJECT_HOUR) {
      background(sendTelegram(`⚠️ ${MAX_FAILS_PROJECT_HOUR} wrong codes on <b>${esc(slug)}</b> in the last hour. Entry is locked for up to an hour. If it keeps happening, change the code.`));
    }
    throw new HttpError(401, 'wrong_password');
  }
  return projectId as string;
}

async function isOwner(jwt: unknown): Promise<boolean> {
  if (typeof jwt !== 'string' || jwt.length < 20) return false;
  const { data } = await db.auth.getUser(jwt);
  if (!data?.user) return false;
  const { data: row } = await db.from('admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
  return !!row;
}

// --------------------------------------------------------------------------
// Sessions
// --------------------------------------------------------------------------
type Listener = { id: string; name: string; is_owner: boolean; project_id: string };
type Project = { id: string; slug: string; title: string; artist: string | null; cover_path: string | null; downloads_enabled: boolean; is_active: boolean };

async function getSession(tokenIn: unknown): Promise<{ listener: Listener; project: Project }> {
  const token = str(tokenIn, 100);
  if (!token) throw new HttpError(401, 'session');
  const { data, error } = await db.from('sessions')
    .select('expires_at, listener:listeners(id, name, is_owner, project_id), project:projects(id, slug, title, artist, cover_path, downloads_enabled, is_active)')
    .eq('token', token)
    .maybeSingle();
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const row = data as any;
  if (!row || !row.listener || !row.project || !row.project.is_active || new Date(row.expires_at) < new Date()) {
    throw new HttpError(401, 'session');
  }
  return { listener: row.listener, project: row.project };
}

async function trackOf(project: Project, trackIdIn: unknown) {
  const trackId = str(trackIdIn, 60);
  if (!trackId) throw new HttpError(400, 'missing');
  const { data } = await db.from('tracks').select('id, title, audio_path').eq('id', trackId).eq('project_id', project.id).maybeSingle();
  if (!data) throw new HttpError(404, 'track');
  return data as { id: string; title: string; audio_path: string };
}

// --------------------------------------------------------------------------
// What the listener's page needs to draw the room
// --------------------------------------------------------------------------
async function roomPayload(project: Project, listener: Listener, token: string) {
  const [{ data: tracks }, { data: saves }, comments] = await Promise.all([
    db.from('tracks').select('id, title, duration_s, audio_path').eq('project_id', project.id).order('position').order('created_at'),
    db.from('saves').select('track_id').eq('listener_id', listener.id),
    listComments(project.id, listener.id),
  ]);

  const paths = (tracks ?? []).map((t) => t.audio_path);
  const signed = paths.length
    ? (await db.storage.from(BUCKET).createSignedUrls(paths, AUDIO_URL_TTL)).data ?? []
    : [];
  const urlByPath = new Map(signed.map((s) => [s.path, s.signedUrl]));

  let coverUrl: string | null = null;
  if (project.cover_path) {
    const { data } = await db.storage.from(BUCKET).createSignedUrl(project.cover_path, AUDIO_URL_TTL);
    coverUrl = data?.signedUrl ?? null;
  }

  const saved = new Set((saves ?? []).map((s) => s.track_id));
  return {
    token,
    expires_in: AUDIO_URL_TTL,
    listener: { name: listener.name, is_owner: listener.is_owner },
    project: {
      slug: project.slug,
      title: project.title,
      artist: project.artist,
      cover_url: coverUrl,
      downloads_enabled: project.downloads_enabled,
    },
    tracks: (tracks ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      duration_s: t.duration_s,
      url: urlByPath.get(t.audio_path) ?? null,
      saved: saved.has(t.id),
    })),
    comments,
  };
}

async function listComments(projectId: string, listenerId: string) {
  const { data } = await db.from('comments')
    .select('id, track_id, listener_id, author_name, is_admin, body, at_seconds, created_at')
    .eq('project_id', projectId)
    .order('created_at');
  return (data ?? []).map(({ listener_id, ...c }) => ({ ...c, mine: listener_id === listenerId }));
}

// --------------------------------------------------------------------------
// Actions
// --------------------------------------------------------------------------
async function check(req: Request, body: Record<string, unknown>) {
  await verifyPassword(req, body.slug, body.password);
  return { ok: true };
}

async function enter(req: Request, body: Record<string, unknown>) {
  const projectId = await verifyPassword(req, body.slug, body.password);
  const name = cleanName(body.name);
  if (!name) throw new HttpError(400, 'name');
  const deviceId = str(body.device_id, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) throw new HttpError(400, 'device');
  const owner = await isOwner(body.owner_jwt);

  const { data: existing } = await db.from('listeners').select('id').eq('project_id', projectId).eq('device_id', deviceId).maybeSingle();

  const { data: listener, error } = await db.from('listeners')
    .upsert({
      project_id: projectId,
      device_id: deviceId,
      name,
      is_owner: owner,
      user_agent: str(req.headers.get('user-agent'), 300),
      last_seen: new Date().toISOString(),
    }, { onConflict: 'project_id,device_id' })
    .select('id, name, is_owner, project_id')
    .single();
  if (error) throw error;

  const { data: session, error: sErr } = await db.from('sessions')
    .insert({ listener_id: listener.id, project_id: projectId })
    .select('token')
    .single();
  if (sErr) throw sErr;

  const { data: project } = await db.from('projects')
    .select('id, slug, title, artist, cover_path, downloads_enabled, is_active')
    .eq('id', projectId).single();

  if (!owner) {
    await db.from('events').insert({ project_id: projectId, listener_id: listener.id, type: 'open' });
    background(sendTelegram(
      `🔓 <b>${esc(name)}</b> opened <i>${esc(project!.title)}</i>${existing ? '' : ' (first time)'}`,
      projectId,
    ));
  }

  return roomPayload(project as Project, listener as Listener, session.token);
}

async function resume(body: Record<string, unknown>) {
  const { listener, project } = await getSession(body.token);
  if (body.slug && str(body.slug, 60).toLowerCase() !== project.slug) throw new HttpError(401, 'session');

  // An owner preview flag can only be turned on, from a verified login.
  if (!listener.is_owner && await isOwner(body.owner_jwt)) {
    await db.from('listeners').update({ is_owner: true }).eq('id', listener.id);
    listener.is_owner = true;
  }
  await db.from('listeners').update({ last_seen: new Date().toISOString() }).eq('id', listener.id);

  if (!listener.is_owner) {
    const { count } = await db.from('events')
      .select('id', { count: 'exact', head: true })
      .eq('listener_id', listener.id).eq('type', 'open').gte('created_at', ago(REVISIT_GAP_MIN));
    if (!count) {
      await db.from('events').insert({ project_id: project.id, listener_id: listener.id, type: 'open' });
      background(sendTelegram(`↩️ <b>${esc(listener.name)}</b> came back to <i>${esc(project.title)}</i>`, project.id));
    }
  }

  return roomPayload(project, listener, str(body.token, 100));
}

async function event(body: Record<string, unknown>) {
  const { listener, project } = await getSession(body.token);
  const type = str(body.type, 20);
  if (!['play', 'save', 'unsave', 'download'].includes(type)) throw new HttpError(400, 'type');
  const track = await trackOf(project, body.track_id);
  const log = () => listener.is_owner
    ? Promise.resolve()
    : db.from('events').insert({ project_id: project.id, track_id: track.id, listener_id: listener.id, type }).then(({ error }) => { if (error) throw error; });
  const notify = (html: string) => { if (!listener.is_owner) background(sendTelegram(html, project.id)); };
  const where = `<i>${esc(project.title)}</i>`;

  if (type === 'play') {
    if (listener.is_owner) return { ok: true };
    const { data: recent } = await db.from('events')
      .select('created_at')
      .eq('listener_id', listener.id).eq('track_id', track.id).eq('type', 'play')
      .gte('created_at', ago(PLAY_NOTIFY_GAP_MIN))
      .order('created_at', { ascending: false })
      .limit(1);
    const last = recent?.[0] ? new Date(recent[0].created_at).getTime() : 0;
    if (last && Date.now() - last < PLAY_DEDUPE_S * 1000) return { ok: true, deduped: true };
    await log();
    if (!last) notify(`▶️ <b>${esc(listener.name)}</b> listened to <b>${esc(track.title)}</b>\n${where}`);
    return { ok: true };
  }

  if (type === 'save') {
    await db.from('saves').upsert({ listener_id: listener.id, track_id: track.id, project_id: project.id }, { onConflict: 'listener_id,track_id' });
    await log();
    notify(`♡ <b>${esc(listener.name)}</b> saved <b>${esc(track.title)}</b>\n${where}`);
    return { ok: true };
  }

  if (type === 'unsave') {
    await db.from('saves').delete().eq('listener_id', listener.id).eq('track_id', track.id);
    await log();
    return { ok: true };
  }

  // download
  if (!project.downloads_enabled) throw new HttpError(403, 'downloads_off');
  const ext = track.audio_path.split('.').pop() || 'mp3';
  const filename = `${track.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'track'}.${ext}`;
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(track.audio_path, DOWNLOAD_URL_TTL, { download: filename });
  if (error) throw error;
  await log();
  notify(`⬇️ <b>${esc(listener.name)}</b> downloaded <b>${esc(track.title)}</b>\n${where}`);
  return { ok: true, url: data.signedUrl };
}

async function comments(body: Record<string, unknown>) {
  const { listener, project } = await getSession(body.token);
  return { comments: await listComments(project.id, listener.id) };
}

async function comment(body: Record<string, unknown>) {
  const { listener, project } = await getSession(body.token);
  const track = await trackOf(project, body.track_id);
  const text = str(body.body, 1000);
  if (!text) throw new HttpError(400, 'empty');
  const at = typeof body.at_seconds === 'number' && isFinite(body.at_seconds) && body.at_seconds >= 0
    ? Math.round(body.at_seconds * 10) / 10
    : null;

  const { count } = await db.from('comments')
    .select('id', { count: 'exact', head: true })
    .eq('listener_id', listener.id).gte('created_at', ago(1));
  if ((count ?? 0) >= 5) throw new HttpError(429, 'too_many');

  const { data, error } = await db.from('comments')
    .insert({
      project_id: project.id,
      track_id: track.id,
      listener_id: listener.id,
      author_name: listener.name,
      is_admin: listener.is_owner,
      body: text,
      at_seconds: at,
    })
    .select('id, track_id, author_name, is_admin, body, at_seconds, created_at')
    .single();
  if (error) throw error;

  if (!listener.is_owner) {
    background(sendTelegram(
      `💬 <b>${esc(listener.name)}</b> on <b>${esc(track.title)}</b>${at !== null ? ` at ${fmtTime(at)}` : ''}\n“${esc(text)}”\n<i>${esc(project.title)}</i>`,
      project.id,
    ));
  }
  return { comment: { ...data, mine: true } };
}

// --------------------------------------------------------------------------
// site: the public landing page reports a visit, a play, a Book tap or a
// YouTube click. No session, no password: anyone can call it, so input is
// trimmed hard, events are rate-limited per visitor, and nothing here can
// read data back. The owner's own visits (logged into Studio) are skipped.
// --------------------------------------------------------------------------
const SITE_REVISIT_MIN = 30;             // a new "visit" after 30 min away
const SITE_PLAY_NOTIFY_MIN = 30;         // one ping per visitor+track per 30 min
const SITE_MAX_EVENTS_HOUR = 60;

const SOURCES: [RegExp, string][] = [
  [/instagram/i, 'Instagram'], [/whatsapp|wa\.me/i, 'WhatsApp'], [/facebook|fb\.|messenger/i, 'Facebook'],
  [/tiktok/i, 'TikTok'], [/snapchat/i, 'Snapchat'], [/youtube|youtu\.be/i, 'YouTube'],
  [/t\.co$|twitter|x\.com/i, 'X'], [/google\./i, 'Google'], [/bing\.|duckduckgo|yahoo|ecosia/i, 'Search'],
  [/telegram|t\.me/i, 'Telegram'], [/linkedin/i, 'LinkedIn'],
];
const sourceOf = (host: string, utm: string) => {
  if (utm) return utm.slice(0, 40);
  if (!host) return 'Direct';
  for (const [re, name] of SOURCES) if (re.test(host)) return name;
  return host;
};

async function site(body: Record<string, unknown>) {
  const vid = str(body.visitor_id, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(vid)) throw new HttpError(400, 'visitor');
  const type = str(body.type, 10);
  if (!['visit', 'play', 'book', 'youtube'].includes(type)) throw new HttpError(400, 'type');
  if (await isOwner(body.owner_jwt)) return { ok: true, skipped: 'owner' };

  const { count: recent } = await db.from('site_events').select('id', { count: 'exact', head: true })
    .eq('visitor_id', vid).gte('created_at', ago(60));
  if ((recent ?? 0) >= SITE_MAX_EVENTS_HOUR) return { ok: true, skipped: 'rate' };

  const label = str(body.label, 120) || null;
  const country = str(body.country, 2).toUpperCase() || null;
  const city = str(body.city, 60) || null;
  const host = str(body.referrer, 120).toLowerCase().replace(/^www\./, '');
  const source = type === 'visit' ? sourceOf(host, str(body.utm, 40)) : null;

  // A name, if this browser has entered a listening room
  let knownName: string | null = null;
  const roomDevice = str(body.room_device, 64);
  if (/^[A-Za-z0-9-]{8,64}$/.test(roomDevice)) {
    const { data } = await db.from('listeners').select('name, is_owner').eq('device_id', roomDevice)
      .order('last_seen', { ascending: false }).limit(1).maybeSingle();
    if (data?.is_owner) return { ok: true, skipped: 'owner' };
    knownName = data?.name ?? null;
  }

  const { data: prev } = await db.from('site_visitors').select('*').eq('id', vid).maybeSingle();
  const profile = {
    country: country ?? prev?.country ?? null,
    city: city ?? prev?.city ?? null,
    device: str(body.device, 30) || prev?.device || null,
    browser: str(body.browser, 30) || prev?.browser || null,
    lang: str(body.lang, 5) || prev?.lang || null,
    known_name: knownName ?? prev?.known_name ?? null,
  };

  let isNewVisit = type === 'visit';
  if (type === 'visit' && prev) {
    const { count } = await db.from('site_events').select('id', { count: 'exact', head: true })
      .eq('visitor_id', vid).eq('type', 'visit').gte('created_at', ago(SITE_REVISIT_MIN));
    isNewVisit = (count ?? 0) === 0;
  }
  if (type === 'visit' && !isNewVisit) {
    await db.from('site_visitors').update({ last_seen: new Date().toISOString(), ...profile }).eq('id', vid);
    return { ok: true };
  }

  const visits = (prev?.visits ?? 0) + (type === 'visit' ? 1 : 0);
  if (prev) {
    await db.from('site_visitors').update({ last_seen: new Date().toISOString(), visits: Math.max(visits, 1), ...profile }).eq('id', vid);
  } else {
    await db.from('site_visitors').insert({ id: vid, visits: Math.max(visits, 1), first_source: source, ...profile });
  }

  // Notify before logging the play, so the dedupe below doesn't see this one
  let pingPlay = false;
  if (type === 'play' && label) {
    const { count } = await db.from('site_events').select('id', { count: 'exact', head: true })
      .eq('visitor_id', vid).eq('type', 'play').eq('label', label).gte('created_at', ago(SITE_PLAY_NOTIFY_MIN));
    pingPlay = (count ?? 0) === 0;
  }

  await db.from('site_events').insert({ visitor_id: vid, type, label, source, referrer: host || null, country, city });

  const who = profile.known_name ? `<b>${esc(profile.known_name)}</b>` : '<b>A visitor</b>';
  const place = [profile.city, profile.country].filter(Boolean).join(', ');
  const bits = [place && `📍 ${esc(place)}`, profile.device && esc(profile.device)].filter(Boolean).join(' · ');
  const siteLink = Deno.env.get('ADMIN_URL') ? `\n<a href="${esc(Deno.env.get('ADMIN_URL')!)}#site">Open visitors</a>` : '';

  if (type === 'visit') {
    const nth = visits <= 1 ? 'first visit' : `visit #${visits}`;
    background(sendTelegram(`👀 ${who} is on the site (${nth})\n${bits}${source ? `\nfrom ${esc(source)}` : ''}${siteLink}`));
  } else if (type === 'book') {
    background(sendTelegram(`📲 ${who} tapped <b>Book on WhatsApp</b>${label ? ` (${esc(label)})` : ''}\n${bits}${siteLink}`));
  } else if (pingPlay) {
    background(sendTelegram(`🎧 ${who} played <b>${esc(label!)}</b> on the site\n${bits}`));
  }
  return { ok: true };
}

// --------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }

  try {
    switch (body.action) {
      case 'check': return json(await check(req, body));
      case 'enter': return json(await enter(req, body));
      case 'resume': return json(await resume(body));
      case 'event': return json(await event(body));
      case 'comments': return json(await comments(body));
      case 'comment': return json(await comment(body));
      case 'site': return json(await site(body));
      default: return json({ error: 'action' }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
