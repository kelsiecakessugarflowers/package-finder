// My favorite season is the fall of the patriarchy.

// Per-stem prices and formula numbers are NOT in this public repo. They live in Cloudflare KV (SAVE_QUEUE namespace,
// key "private:flower-prices"), saved there by the "Sync packages from Airtable" action through /api/admin/prices.
import DATA from './data.json';
import WORDING from './package-wording.json';   // overwrites the description from airtable but i gotta update the airtable text so its all in the same place
// Price Estimator inquiry endpoint (Cloudflare Worker).
// Everything else is static files (index.html, data.json, photos...), served by Cloudflare.
//
// POST /api/lead
//   When someone types their email to see their estimate. First check Turnstile, then save (or update- one row per email)
//   a row in "Price Estimator Leads" table. Returns a signed token so the
//   full inquiry won't need a second spam check.
//
// POST /api/quiz-lead
//   The Sugar Flower Match quiz (quiz.kelsiecakes.com) results can be emailed. First check Turnstile and
//   save a row in "Quiz Leads". CORS-enabled for the quiz's origin only. data.json is also readable from the quiz,
//   so both tools use the same lead times, budgets and starting price, and everything is synced up all nice and lovely.
//
// POST /api/inquiry
//   1. Check the lead token from /api/lead (or a Cloudflare Turnstile token)
//   2. Create the lead's Google Drive folder (photos + an inquiry summary doc) through the Apps Script bridge
//   3. Create the Projects record in Airtable (using same fields as Fillout), and attach any inspo photos
// Airtable automations take it from there (link/create client, create quote, Quote Pending, etc etc).
//
// Secrets Shhhhhh (Cloudflare dashboard > Workers > package-finder > Settings > Variables and secrets):
//   AIRTABLE_TOKEN    personal access token with data.records:write on the Custom Orders base
//   TURNSTILE_SECRET  Turnstile widget secret key
//   DRIVE_SCRIPT_URL  Apps Script web app URL (scripts/google-drive-bridge.gs)
//   DRIVE_SCRIPT_KEY  the shared key you set in the Apps Script's Script Properties
//   PRICES_SYNC_KEY   a long random password; the same value is the GitHub Actions secret PRICES_SYNC_KEY (saves private prices)
// Plain settings (vars) are in wrangler.jsonc.

const F = {   // Airtable Projects field IDs
  first: 'fldJUGVYE11d1Irr0', last: 'fldgfIfQWQzBbfvzL', email: 'fldKejArh12CknFlw', phone: 'fldkRZ3rjJtXwYhGK',
  pronouns: 'fldso5jf6z2lTX04G', eventDate: 'fldhHljxpD1hVCO0z', referral: 'fldvZ0a44glT9T5Ci', budget: 'fld950WYgXjVahByp',
  notes: 'fldrKSCWH57vW68ZC', photos: 'fldYFZXTaK0kQuLtD', drive: 'fldzP5TqfsaZYQsMi', filesSent: 'fldFJvktoCnF6ji1C',
  origin: 'fldd25tQR8PnWLIHm', submissionId: 'fldb7sCElUmRoyIvw', title: 'fldTLaAloI3N2QOpy', cakeSize: 'fld9lBxcF1GfwMlrg',
  cakeStyle: 'fldKLT4HiURtXIf6y', eventType: 'fldCb5HirXCWc4cAC', bizLink: 'fld0qczDmIyoiqWvS', bizLocation: 'fldE4RodCh2aFeKIA', resale: 'fld4OANnR01g8YLJ7', pdfDocs: 'fldUgCOYZzzZ23eke', package: 'fld8g50wK9o6bp7Xd', palette: 'fldyyrCKobDGdk567', clientType: 'flduerhLqjxEad89Y',
};
const L = {   // Airtable "Price Estimator Leads" field IDs
  email: 'fldQrwunBwI1uJpZy', clientType: 'fld9e7kz45dgD63op', eventType: 'fldcXVVjMBwFYTAq7', eventDate: 'fldrwEPfJuO81VowU',
  size: 'fldIKhFHXsekDWqpk', style: 'fldyXSKAc0MKaSwEC', budget: 'fldpceXldthwtL05K', pkg: 'fldlfTGwa5ZjAmVy3', estimate: 'fldj34iPXEjPAVhu3',
  sent: 'flduV2t6Hze057aLS', project: 'fldfYBWj66RH9xbQ4', utm: 'fld6KDRIy0OIslpPf', submitted: 'fldZ59O4j8PtJZbim',
  first: 'fld607cZQPPW9tz8K', last: 'fld4yiumetModg7pP', path: 'fld7Fq3e23qi2KjbW', flowers: 'fldGQkvGpCZqca34e',
  phone: 'fldfXfdCBO1cj1p7Z', notes: 'fldMvhiKMBCwxQco1',
  activity: 'fldXYWOQGDybP5dFY', saved: 'fldNPTKKBRUDMy5nC', resume: 'fldPZyEjK5pCYdvK2',   // Last Activity, Saved Answers, Resume Link
};
const Q = {   // Airtable "Quiz Leads" field IDs
  email: 'fldaDSIaCWJlwngJ0', first: 'fld8qC5aGabP6kU89', result: 'fldYDwOJd4ZBVooxP', role: 'fldohQ9loStlmDzHQ', timeline: 'fldN3xaMB8mD86y7t',
  experience: 'fldiCElViwaQMihVR', vision: 'fldDJcKHVianzXM67', budget: 'fldA8alymBkaHcdXb', tags: 'fldBMgbzo9XgQRLlE', utm: 'fldyqwyh2ftHNwLhc', submitted: 'fldGuNQPM8wLPnZbE',
  occasion: 'fldFrMDGXL2L61v3i', eventDate: 'fldNcqIu8yXDTj6IN', size: 'flddFv9C1V9oRo0VB', style: 'fldsSsjXzYe6y6L7D', palette: 'fldoRcTNbRiKEwxEB', recommended: 'fldRfW4tG08ue5p9V',
};
const QUIZ_RESULTS = {readyToShip: 'Ready to Ship', madeToOrder: 'Made to Order', curated: 'Curated', fullyCustom: 'Fully Custom'};
const QUIZ_ORIGINS = ['https://quiz.kelsiecakes.com'];
const cors = request => { const o = request.headers.get('Origin') || '';
  return QUIZ_ORIGINS.includes(o) ? {'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin'} : {}; };
const EVENT_TYPES = ['Wedding', 'Birthday', 'Holiday Party', 'Other'];
const s = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// ---- Private prices (Cloudflare KV, never served) ----
const PRICES_KEY = 'private:flower-prices';
let pricesCache = null, pricesAt = 0;
async function getPrices(env) {
  if (pricesCache && Date.now() - pricesAt < 60000) return pricesCache;
  const p = env.SAVE_QUEUE ? await env.SAVE_QUEUE.get(PRICES_KEY, {type: 'json', cacheTtl: 60}).catch(() => null) : null;
  if (p && p.config && p.prices) { pricesCache = p; pricesAt = Date.now(); }
  else console.error('PRIVATE PRICES MISSING: run "Sync packages from Airtable"');
  return pricesCache;
}
// Constant-time check of the sync password (Authorization: Bearer <PRICES_SYNC_KEY>)
async function syncKeyOk(request, env) {
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!env.PRICES_SYNC_KEY || env.PRICES_SYNC_KEY.length < 24 || !given) return false;
  const h = async v => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  return crypto.subtle.timingSafeEqual(await h(given), await h(env.PRICES_SYNC_KEY));
}
// GET: the sync reads the formula numbers. PUT: the sync saves updated prices.
async function adminPrices(request, env) {
  if (!(await syncKeyOk(request, env))) return json({ok: false, error: 'unauthorized'}, 401);
  if (request.method === 'GET') {
    const p = await env.SAVE_QUEUE.get(PRICES_KEY, 'json');
    return p ? json(p) : json({ok: false, error: 'not found'}, 404);
  }
  if (request.method !== 'PUT') return json({ok: false, error: 'GET or PUT only'}, 405);
  if (Number(request.headers.get('content-length') || 0) > 1024 * 1024) return json({ok: false, error: 'too large'}, 413);
  const p = await request.json().catch(() => null);
  const nums = o => o && typeof o === 'object' && !Array.isArray(o);
  if (!nums(p) || !nums(p.config) || !nums(p.prices) || !['laborRate', 'markup', 'customFee', 'roundTo'].every(k => Number.isFinite(p.config[k]))
    || !Object.values(p.prices).every(Number.isFinite)) return json({ok: false, error: 'bad prices file'}, 400);
  await env.SAVE_QUEUE.put(PRICES_KEY, JSON.stringify(p));
  pricesCache = p; pricesAt = Date.now();
  return json({ok: true, prices: Object.keys(p.prices).length});
}

// ---- Flower pickers ("Select a package" / "Build from scratch") ----
const FLOWER = Object.fromEntries((DATA.flowers || []).map(f => [f.id, f]));
function cleanPicks(p) {   // {flowerId: quantity} -> only known flowers, whole numbers 1-500
  const out = {}; if (!p || typeof p !== 'object') return out;
  for (const [id, q] of Object.entries(p).slice(0, 200)) { const n = Math.floor(Number(q)); if (FLOWER[id] && n > 0) out[id] = Math.min(n, 500); }
  return out;
}
// "Build from scratch" is capped (10 per flower, 40 total). bigger designs go to a package or a call. Same limits as the page (data.json buildLimits).
const LIM = {perFlower: 10, total: 40, ...(DATA.buildLimits || {})};
function capBuild(picks) {
  const out = {}; let left = LIM.total;
  for (const [id, q] of Object.entries(picks)) { const n = Math.min(q, LIM.perFlower, left); if (n > 0) { out[id] = n; left -= n; } }
  return out;
}
// rough pricing estimate includes stems x per-stem price, + insurance, rounded (roundTo), minimum order.
// Pro roles like bakers and venue owners get discount like package prices.
function buildTotal(picks, pro, PRICES) {
  if (!PRICES) return 0;   // private prices not saved yet
  picks = capBuild(picks);
  const C = PRICES.config; let sum = 0;
  for (const [id, n] of Object.entries(picks)) sum += (PRICES.prices[FLOWER[id].group || id] || 0) * n;   // customer-facing flower -> its price group
  if (!sum) return 0;
  const flowers = sum * (1 + C.insurance);
  // Design & delivery fee (proposal, packaging, insured shipping) calculated based on similar package's flower counts and price
  let t = Math.round((flowers * (1 + (C.designDeliveryPercent || 0)) + (C.designDeliveryFlat || 0)) / C.roundTo) * C.roundTo;
  if (pro) t = Math.round(t * (1 - DATA.proDiscount) / DATA.proRoundTo) * DATA.proRoundTo;
  return Math.max(DATA.buildMinimum || C.buildMinimum || C.minimumPrice, t);   // build-from-scratch minimum (data.json buildMinimum) applies to everyone
}
const picksText = picks => Object.entries(picks).map(([id, n]) => `${n} x ${FLOWER[id].name} (${FLOWER[id].role})`).join('\n');
const PATHS = {package: 'Select a package', build: 'Build from scratch'};
// Dont be sending crazy links or spam when you fill out this form
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}'’ .-]{0,39}$/u;
const okName = v => NAME_RE.test(v) && !/(https?|www\.|\.(com|net|org|co|io|ru|xyz))/i.test(v);
const MAX_PHOTOS = 5, MAX_PHOTO_BYTES = 5 * 1024 * 1024;   // Airtable's direct upload limit is 5 MB per file

// ---- Save to Airtable, with a retry queue ----
// Each save is tried 3 times. If Airtable is still down (or broke or busy or changed some field or token not that i would ever do that), 
// the submission is kept in Cloudflare storage (SAVE_QUEUE) and the timer in wrangler.jsonc retries every 10 minutes until the submission goes
// through, thereby not losing any leads due to amateur coding skillz. Airtable automation sends email to them when the record is finally created.
// Logs are saved in Cloudflare obvs (Cloudflare > package-finder > Logs): "SAVE QUEUED", "QUEUED SAVE WENT THROUGH", "QUEUED SAVE STILL FAILING".
async function airtableSave(env, path, method, body) {
  let status = 0, detail = '';
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, 400 * i));
    try {
      const r = await fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE}/${path}`, {
        method, headers: {Authorization: `Bearer ${env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      if (r.ok) return {ok: true, data: await r.json()};
      status = r.status; detail = await r.text();
    } catch (e) { status = 0; detail = String(e); }
    if (status && status < 500 && status !== 429) break;   // a real error (bad field, token): queue gonna wait it out and hopefully i didn't mess up too bad 
    // but then again could i ever mess up anything as badly as men have been messing up being in charge of the world like omg yall need to get it together
  }
  return {ok: false, status, detail: String(detail).slice(0, 500)};
}
async function saveOrQueue(env, kind, path, method, body, extra = {}) {
  const r = await airtableSave(env, path, method, body);
  if (r.ok) return r;
  r.key = `save:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`;
  r.job = {kind, path, method, body, ...extra, queuedAt: new Date().toISOString(), error: `${r.status} ${r.detail}`};
  try {
    await env.SAVE_QUEUE.put(r.key, JSON.stringify(r.job));
    console.error('SAVE QUEUED HOPE IT GOES THRU SOON', kind, r.status, r.detail); r.queued = true;
  } catch (e) { console.error('SAVE NOT QUEUED WTF IS GOING ON', kind, r.status, r.detail, String(e), JSON.stringify(body)); }
  return r;
}
async function retryQueued(env) {
  if (!env.SAVE_QUEUE) return;
  const {keys} = await env.SAVE_QUEUE.list({prefix: 'save:', limit: 50});   // oldest first
  for (const {name} of keys) {
    const job = await env.SAVE_QUEUE.get(name, 'json'); if (!job) continue;
    const r = await airtableSave(env, job.path, job.method, job.body);
    if (r.ok) {
      await env.SAVE_QUEUE.delete(name); console.log('QUEUED SAVE WENT THROUGH', job.kind, 'from', job.queuedAt);
      // An inquiry in the queue: next up is to link it to their estimate lead, just like a normal inquiry
      if (job.leadId && env.LEADS_TABLE) await airtableSave(env, `${env.LEADS_TABLE}/${job.leadId}`, 'PATCH', {fields: {[L.sent]: true, [L.project]: [r.data.records[0].id]}});
      if (job.cert) await uploadCert(env, r.data.records[0].id, job.cert);   // a queued inquiry's resale certificate
    }
    else console.error('BISCUITS THE QUEUED SAVE STILL FAILING', job.kind, 'from', job.queuedAt, r.status, r.detail);
  }
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(retryQueued(env)); },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/build-estimate') {   // running total only: the browser never gets per-flower prices
      if (request.method !== 'POST') return json({ok: false, error: 'POST only'}, 405);
      const b = await request.json().catch(() => null), P = await getPrices(env);
      if (!P) return json({ok: false, error: 'unavailable'}, 503);
      return json({ok: true, total: buildTotal(cleanPicks(b && b.picks), !!(b && b.pro), P)});
    }
    if (url.pathname === '/api/admin/prices') {
      try { return await adminPrices(request, env); }
      catch (e) { console.error('admin prices failed', e && e.stack || e); return json({ok: false, error: 'server'}, 500); }
    }
    if (url.pathname === '/api/lead') {
      if (request.method !== 'POST') return json({ok: false, error: 'POST only'}, 405);
      try { return await lead(request, env); }
      catch (e) { console.error('nooooooo- lead failed', e && e.stack || e); return json({ok: false, error: 'server'}, 500); }
    }
    if (url.pathname === '/api/progress') {
      if (request.method !== 'POST') return json({ok: false, error: 'POST only'}, 405);
      try { return await progress(request, env); }
      catch (e) { console.error('progress failed', e && e.stack || e); return json({ok: false, error: 'server'}, 500); }
    }
    if (url.pathname === '/api/resume') {
      try { return await resume(url, env); }
      catch (e) { console.error('resume failed', e && e.stack || e); return json({ok: false, error: 'server'}, 500); }
    }
    if (url.pathname === '/api/quiz-lead') {
      if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors(request)});
      if (request.method !== 'POST') return json({ok: false, error: 'POST only'}, 405);
      let res;
      try { res = await quizLead(request, env); }
      catch (e) { console.error('that aint good- quiz lead failed', e && e.stack || e); res = json({ok: false, error: 'server'}, 500); }
      for (const [k, v] of Object.entries(cors(request))) res.headers.set(k, v);
      return res;
    }
    if (url.pathname === '/data.json' || url.pathname === '/copy.json') {   // public settings, readable by the quiz
      const r = await env.ASSETS.fetch(request);
      let out;
      if (url.pathname === '/data.json' && r.ok) {   // package-wording.json overrides the synced package text
        const d = await r.json();
        d.packages = (d.packages || []).map(p => ({...p, ...(WORDING[p.name] || {})}));
        out = new Response(JSON.stringify(d), {headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache'}});
      } else out = new Response(r.body, r);
      out.headers.set('Access-Control-Allow-Origin', '*');
      return out;
    }
    if (url.pathname === '/api/inquiry') {
      if (request.method !== 'POST') return json({ok: false, error: 'POST only'}, 405);
      try { return await inquiry(request, env, ctx); }
      catch (e) { console.error('whatishappening - inquiry failed', e && e.stack || e); return json({ok: false, error: 'server'}, 500); }
    }
    return env.ASSETS.fetch(request);
  },
};

async function turnstileOk(token, request, env) {
  const ts = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({secret: env.TURNSTILE_SECRET || '', response: String(token || ''), remoteip: request.headers.get('CF-Connecting-IP') || ''}),
  }).then(r => r.json()).catch(() => ({success: false}));
  return ts.success === true;
}
// Lead token: "<record id>.<expires>.<signature>", signed with the Turnstile secret, good for 2 days
async function hmac(text, env) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('lead:' + (env.TURNSTILE_SECRET || '')), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function makeLeadToken(id, env) { const body = `${id}.${Date.now() + 2 * 86400000}`; return `${body}.${await hmac(body, env)}`; }
async function readLeadToken(tok, env) {
  const m = String(tok || '').match(/^(rec\w{14})\.(\d+)\.([0-9a-f]{64})$/);
  if (!m || +m[2] < Date.now() || !env.TURNSTILE_SECRET) return null;
  return (await hmac(`${m[1]}.${m[2]}`, env)) === m[3] ? m[1] : null;
}

// The estimate part of a Leads record (shared by /api/lead and /api/progress)
function estimateFields(b, PRICES) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate) ? b.eventDate : undefined;
  const path = PATHS[b.path] || '', picks = b.path === 'build' ? capBuild(cleanPicks(b.picks)) : cleanPicks(b.picks);
  if (b.path === 'build') { b.estimate = buildTotal(picks, !!b.pro, PRICES) || null; b.packageName = PATHS.build; }   // we dont trust nobody
  let saved = '';
  try { saved = b.saved && typeof b.saved === 'object' ? JSON.stringify(b.saved) : ''; } catch (e) {}
  return {
    [L.clientType]: s(b.clientType, 40), [L.eventType]: EVENT_TYPES.includes(b.eventType) ? (b.eventType === 'Other' && s(b.eventOther, 120) ? 'Other: ' + s(b.eventOther, 120) : b.eventType) : '',
    [L.eventDate]: date || null, [L.size]: s(b.size, 20), [L.style]: s(b.style, 40) || 'Not sure yet', [L.budget]: s(b.budget, 40),
    [L.pkg]: s(b.packageName, 60), [L.estimate]: Number(b.estimate) || null, [L.path]: path,
    [L.flowers]: path ? [b.later ? 'Choosing flowers later' : '', picksText(picks)].filter(Boolean).join('\n') : '',
    [L.activity]: new Date().toISOString(), ...(saved && saved.length <= 8000 ? {[L.saved]: saved} : {}),
  };
}

async function lead(request, env) {
  if (Number(request.headers.get('content-length') || 0) > 20 * 1024) return json({ok: false, error: 'too large'}, 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return json({ok: false, error: 'bad request'}, 400);
  if (!(await turnstileOk(b.turnstile, request, env))) return json({ok: false, error: 'spam check failed'}, 403);
  const email = s(b.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ok: false, error: 'missing', fields: ['email']}, 400);
  b.first = s(b.first, 40); b.last = s(b.last, 40);
  const badNames = [!okName(b.first) && 'first', !okName(b.last) && 'last'].filter(Boolean);
  if (badNames.length) return json({ok: false, error: 'name', fields: badNames}, 400);
  // Resume Link: a random key, so the link is in the record (and the estimate email) from the start
  const resumeKey = crypto.randomUUID();
  const fields = {
    [L.email]: email, [L.first]: s(b.first, 80), [L.last]: s(b.last, 80), [L.phone]: s(b.phone, 40) || undefined, [L.notes]: s(b.notes, 2000) || undefined,
    [L.utm]: s(b.utmSource, 80), [L.submitted]: new Date().toISOString(), [L.resume]: `${new URL(request.url).origin}/?resume=${resumeKey}`,
    ...estimateFields(b, await getPrices(env)),
  };
  for (const k of Object.keys(fields)) if (fields[k] === null || fields[k] === '') delete fields[k];
  // A new row for every visit (a second visit = a second row and a second email). Changes later in the visit update this row (/api/progress).
  // If Airtable is down, the save waits in the retry queue.
  const r = await saveOrQueue(env, 'estimate lead', env.LEADS_TABLE, 'POST', {records: [{fields}]});
  if (!r.ok) return json({ok: true, lead: ''});   // never eva eva block the visitor on our side that would be rude (they'll get the email eventually if the queue ever starts working and those saved leads do their thing in airtable)
  return json({ok: true, lead: await makeLeadToken(r.data.records[0].id, env)});
}

// Changes after the email was given: update that same Leads row (signed lead token, no spam check). Best effort, no queue.
async function progress(request, env) {
  if (Number(request.headers.get('content-length') || 0) > 20 * 1024) return json({ok: false, error: 'too large'}, 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return json({ok: false, error: 'bad request'}, 400);
  const id = await readLeadToken(b.lead, env);
  if (!id) return json({ok: false, error: 'expired'}, 403);
  const fields = estimateFields(b, await getPrices(env));
  const r = await airtableSave(env, `${env.LEADS_TABLE}/${id}`, 'PATCH', {fields});
  return r.ok ? json({ok: true}) : json({ok: false, error: 'save failed'}, 502);
}

// Resume Link (/?resume=<key>): the saved answers, plus a fresh lead token so changes keep updating the same row
async function resume(url, env) {
  const key = url.searchParams.get('k') || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key)) return json({ok: false, error: 'bad link'}, 400);
  const q = new URLSearchParams({filterByFormula: `FIND('?resume=${key}', {Resume Link})`, maxRecords: '1', returnFieldsByFieldId: 'true'});
  [L.saved, L.first, L.last, L.email, L.phone, L.notes].forEach(f => q.append('fields[]', f));
  const r = await fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE}/${env.LEADS_TABLE}?${q}`, {headers: {Authorization: `Bearer ${env.AIRTABLE_TOKEN}`}});
  if (!r.ok) { console.error('resume lookup', r.status, await r.text()); return json({ok: false, error: 'server'}, 502); }
  const rec = (await r.json()).records?.[0];
  if (!rec) return json({ok: false, error: 'not found'}, 404);
  let answers = null; try { answers = JSON.parse(rec.fields[L.saved] || 'null'); } catch (e) {}
  const f = rec.fields, contact = {leadFirst: f[L.first] || '', leadLast: f[L.last] || '', leadEmail: f[L.email] || '', leadPhone: f[L.phone] || '', leadNotes: f[L.notes] || ''};
  return json({ok: true, answers, contact, lead: await makeLeadToken(rec.id, env)});
}

async function quizLead(request, env) {
  if (Number(request.headers.get('content-length') || 0) > 20 * 1024) return json({ok: false, error: 'too large'}, 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return json({ok: false, error: 'your moms a bad request'}, 400);
  if (!(await turnstileOk(b.turnstile, request, env))) return json({ok: false, error: 'spam check failed'}, 403);
  const email = s(b.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ok: false, error: 'missing', fields: ['email']}, 400);
  if (!QUIZ_RESULTS[b.result]) return json({ok: false, error: 'bad result'}, 400);
  const fields = {
    [Q.email]: email, [Q.first]: s(b.name, 80), [Q.result]: QUIZ_RESULTS[b.result], [Q.role]: s(b.role, 40), [Q.timeline]: s(b.timeline, 40),
    [Q.experience]: s(b.experience, 40), [Q.vision]: s(b.customization, 40), [Q.budget]: s(b.budget, 40),
    [Q.tags]: (Array.isArray(b.tags) ? b.tags : []).map(x => s(x, 60)).slice(0, 25).join(', '), [Q.utm]: s(b.utmSource, 80), [Q.submitted]: new Date().toISOString(),
    [Q.occasion]: s(b.occasion, 40), [Q.eventDate]: /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate || '') ? b.eventDate : undefined, [Q.size]: s(b.size, 20),
    [Q.style]: s(b.style, 40), [Q.palette]: s(b.palette, 60), [Q.recommended]: s(b.recommended, 120),
  };
  // too much spam? spent all your tokens? guess we gonna retry. but using the power of the internet here (and in the retry queue), not in the browser
  const r = await saveOrQueue(env, 'quiz lead', env.QUIZ_TABLE, 'POST', {records: [{fields}], typecast: true});
  return r.ok || r.queued ? json({ok: true}) : json({ok: false, error: 'save failed'}, 502);
}

async function inquiry(request, env, ctx) {
  if (Number(request.headers.get('content-length') || 0) > 40 * 1024 * 1024) return json({ok: false, error: 'too large'}, 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return json({ok: false, error: 'bad request'}, 400);

  // 1. Spam check: the signed token from /api/lead (good for ONE inquiry), or a fresh Turnstile token.
  //    Once a lead has sent an inquiry, its token no longer skips the check, so one token can't create a pile of Projects.
  let leadId = await readLeadToken(b.lead, env);
  const usedKey = leadId && `used:${leadId}`;
  if (leadId && (!env.SAVE_QUEUE || await env.SAVE_QUEUE.get(usedKey))) leadId = null;
  if (!leadId && !(await turnstileOk(b.turnstile, request, env))) return json({ok: false, error: 'spam check failed'}, 403);
  if (leadId) await env.SAVE_QUEUE.put(usedKey, '1', {expirationTtl: 90 * 86400});   // marked before saving, so parallel copies are refused too

  // Flower pickers: the build total uses this code right here
  const path = PATHS[b.path] || '', picks = b.path === 'build' ? capBuild(cleanPicks(b.picks)) : cleanPicks(b.picks);
  if (b.path === 'build') { b.estimate = buildTotal(picks, !!b.pro, await getPrices(env)); b.packageName = PATHS.build; b.packageId = ''; }
  // Validate
  const d = {
    first: s(b.first, 80), last: s(b.last, 80), pronouns: s(b.pronouns, 40), email: s(b.email, 200), phone: s(b.phone, 40),
    referral: s(b.referral, 80), vision: s(b.vision, 5000), eventDate: s(b.eventDate, 10), size: s(b.size, 20), style: s(b.style, 40),
    budget: s(b.budget, 40), palette: s(b.palette, 60), clientType: s(b.clientType, 40), role: s(b.roleLabel, 80),
    packageId: s(b.packageId, 20), packageName: s(b.packageName, 60), estimate: Number(b.estimate) || 0, utm: s(b.utmSource, 80),
    eventType: EVENT_TYPES.includes(b.eventType) ? b.eventType : '', eventOther: s(b.eventOther, 120),
    bizLink: s(b.bizLink, 200), bizCity: s(b.bizCity, 80), bizState: s(b.bizState, 40), resale: ['Yes', 'No'].includes(b.resale) ? b.resale : '',
    allergen: b.allergen === true,
  };
  const missing = ['first', 'last', 'email', 'phone', 'referral', 'eventDate', 'size', 'clientType'].filter(k => !d[k]);
  if (!d.allergen) missing.push('allergen');
  if (!EMAIL_RE.test(d.email)) missing.push('email');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.eventDate)) missing.push('eventDate');
  if (missing.length) return json({ok: false, error: 'missing', fields: [...new Set(missing)]}, 400);
  const photos = (Array.isArray(b.photos) ? b.photos : []).slice(0, MAX_PHOTOS)
    .map(p => ({name: s(p.name, 120).replace(/[^\w.\- ]/g, '_') || 'photo.jpg', type: /^image\/[\w.+-]+$/.test(p.type) ? p.type : 'image/jpeg', data: String(p.data || '')}))
    .filter(p => p.data && p.data.length * 0.75 <= MAX_PHOTO_BYTES);

  // Florida resale certificate (PDF or image), professionals only
  const rf = b.resaleFile && typeof b.resaleFile === 'object' && String(b.resaleFile.data || '').length * 0.75 <= MAX_PHOTO_BYTES && /^(image\/[\w.+-]+|application\/pdf)$/.test(b.resaleFile.type)
    ? {name: 'Resale certificate - ' + (s(b.resaleFile.name, 100).replace(/[^\w.\- ]/g, '_') || 'certificate.pdf'), type: b.resaleFile.type, data: String(b.resaleFile.data)} : null;
  const bizLocation = [d.bizCity, d.bizState].filter(Boolean).join(', ');

  const submissionId = crypto.randomUUID();
  const dateLong = new Date(d.eventDate + 'T12:00:00Z').toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const title = [d.style, 'Sugar Flowers'].filter(Boolean).join(' ');
  const summary = [
    ['Name', `${d.first} ${d.last}`], ['Pronouns', d.pronouns], ['Email', d.email], ['Phone', d.phone], ['Event date', dateLong],
    ['I am', d.role], ['Event', d.eventType === 'Other' ? `Other: ${d.eventOther}` : d.eventType], ['Cake size', d.size], ['Cake style', d.style || 'Not sure yet'], ['Budget', d.budget], ['Color palette', d.palette],
    ['Package shown', d.packageName ? `${d.packageName} (starting at $${d.estimate.toLocaleString('en-US')})` : ''],
    ['Estimator path', path], ['Flowers chosen', b.later ? 'Choosing flowers later' : Object.keys(picks).length ? '\n' + picksText(picks) : ''],
    ['Business website / Instagram', d.bizLink], ['Business location', bizLocation], ['FL resale certificate', d.resale ? d.resale + (rf ? ' (uploaded to Airtable)' : '') : ''], ['Found me through', d.referral], ['Vision', d.vision], ['Allergen statement', 'I Understand.'], ['UTM source', d.utm],
    ['Submitted', new Date().toISOString()], ['Submission ID', submissionId],
  ].filter(([, v]) => v);

  // 2. Airtable Projects record (saved first, the Google Drive takes forever so we dont want that to make the experience slow for our amazing clients)
  const notes = [d.vision ? d.vision + '\n' : '', '— From the Price Estimator —', ...summary.filter(([k]) => !['Vision', 'Name', 'Email', 'Phone', 'Pronouns', 'Submission ID'].includes(k)).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('\n');
  const fields = {
    [F.first]: d.first, [F.last]: d.last, [F.email]: d.email, [F.phone]: d.phone, [F.pronouns]: d.pronouns || undefined,
    [F.eventDate]: d.eventDate, [F.referral]: d.referral, [F.budget]: d.budget || undefined, [F.notes]: notes,
    [F.cakeSize]: d.size, [F.cakeStyle]: d.style || undefined, [F.palette]: d.palette || undefined, [F.clientType]: d.clientType,
    [F.package]: /^rec\w{14}$/.test(d.packageId) ? [d.packageId] : undefined, [F.title]: title,
    [F.eventType]: d.eventType || undefined, [F.bizLink]: d.bizLink || undefined, [F.bizLocation]: bizLocation || undefined, [F.resale]: d.resale || undefined, [F.origin]: 'Price Estimator', [F.submissionId]: submissionId,
  };
  const base = env.AIRTABLE_BASE, table = env.PROJECTS_TABLE;
  // typecast adds new select options (e.g. "Price Estimator") if missing. If Airtable is down, record waits in
  // retry queue; Drive folder (with photos) is made now and its link is added to the waiting record.
  // The resale certificate (it has a tax ID) only goes to Airtable, never to the Drive folder, which is shared by link.
  const created = await saveOrQueue(env, 'inquiry', table, 'POST', {records: [{fields}], typecast: true}, {leadId: leadId || '', ...(rf ? {cert: rf} : {})});
  if (!created.ok && !created.queued) return json({ok: false, error: 'save failed'}, 502);
  if (!created.ok) {
    ctx.waitUntil((async () => {
      const drive = await driveFolder(env, d, dateLong, summary, photos);
      if (drive) { created.job.body.records[0].fields[F.drive] = drive.folderUrl; if (photos.length) created.job.body.records[0].fields[F.filesSent] = true;
        await env.SAVE_QUEUE.put(created.key, JSON.stringify(created.job)); }
    })().catch(e => console.error('background', e && e.stack || e)));
    return json({ok: true});
  }
  const recordId = created.data.records[0].id;

  // 3. after the visitor sees the thank-you page, then all the slow mo code cracking can happen:
  //    Drive folder (photos + summary doc) created, Drive link and photos added to Airtable record.
  ctx.waitUntil((async () => {
    const auth = {Authorization: `Bearer ${env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json'};
    // Mark their estimator as done and link to new project
    if (leadId && env.LEADS_TABLE) {
      const u = await fetch(`https://api.airtable.com/v0/${base}/${env.LEADS_TABLE}/${leadId}`, {
        method: 'PATCH', headers: auth, body: JSON.stringify({fields: {[L.sent]: true, [L.project]: [recordId]}}),
      });
      if (!u.ok) console.error('airtable lead link', u.status, await u.text());
    }
    // Google Drive folder (failures do not affect airtable record creation)
    const drive = await driveFolder(env, d, dateLong, summary, photos);

    if (drive) {
      const u = await fetch(`https://api.airtable.com/v0/${base}/${table}/${recordId}`, {
        method: 'PATCH', headers: auth, body: JSON.stringify({fields: {[F.drive]: drive.folderUrl, ...(photos.length ? {[F.filesSent]: true} : {})}}),
      });
      if (!u.ok) console.error('airtable drive link', u.status, await u.text());
    }
    // Add photos to airtable record (one call per photo)
    for (const p of photos) {
      const r = await fetch(`https://content.airtable.com/v0/${base}/${recordId}/${F.photos}/uploadAttachment`, {
        method: 'POST', headers: {Authorization: `Bearer ${env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({contentType: p.type, file: p.data, filename: p.name}),
      });
      if (!r.ok) console.error('airtable photo', r.status, await r.text());
    }
    if (rf) await uploadCert(env, recordId, rf);
  })().catch(e => console.error('background', e && e.stack || e)));
  return json({ok: true});
}

// Resale certificate -> Airtable PDF/Docs field (the only place it's stored)
async function uploadCert(env, recordId, rf) {
  const r = await fetch(`https://content.airtable.com/v0/${env.AIRTABLE_BASE}/${recordId}/${F.pdfDocs}/uploadAttachment`, {
    method: 'POST', headers: {Authorization: `Bearer ${env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({contentType: rf.type, file: rf.data, filename: rf.name}),
  });
  if (!r.ok) console.error('airtable certificate', r.status, await r.text());
  return r.ok;
}

// Google Drive folder with  photos and summary doc (via Apps Script bridge); null if it fails but its not gonna fail right right
async function driveFolder(env, d, dateLong, summary, files) {
  if (!env.DRIVE_SCRIPT_URL) return null;
  const drive = await fetch(env.DRIVE_SCRIPT_URL, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, redirect: 'follow',
    body: JSON.stringify({key: env.DRIVE_SCRIPT_KEY, parentId: env.LEADS_FOLDER_ID,
      folderName: `${d.first} ${d.last} | ${dateLong} | Sugar Flowers`,
      docTitle: `Inquiry - ${d.first} ${d.last} - ${dateLong}`, summary, photos: files}),
  }).then(r => r.json()).catch(e => ({ok: false, error: String(e)}));
  if (!drive.ok) { console.error('drive failed', drive.error); return null; }
  return drive;
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
