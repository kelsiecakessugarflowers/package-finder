const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '$' + Math.round(n).toLocaleString('en-US');
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// style: null = not chosen yet, '' = "Not sure yet"
const st = {role: '', eventType: '', date: '', size: '', style: null, budget: '', pkg: '', path: '', later: false};   // path: 'package' | 'build'
let dateTouched = false;   // true once they've picked a date (the field starts blank)
let D, T, direct = false, emailMode = false, anyway = false, tsToken = '', view = 'cake';
// Pages: 'cake' (questions + email, which unlocks the estimate) -> 'details' (estimate, what's included, rest of the inquiry)
let leadEmail = '', leadFirst = '', leadLast = '', leadToken = '', tsLeadToken = '';
const photos = [];
let resaleFile = null;   // {name, type, data}
const US_STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');   // {name, type, data (base64), url (preview)}
// Copy lives in data.json "copy"; {placeholders} are filled here
// Copy lives in copy.json (edit it right in GitHub); {placeholders} are filled here.
// {event} / {Event} follow the occasion they pick: "wedding", "birthday", "holiday party" (or "event" until they choose).
const occasion = () => ({'': 'event', Other: 'event'})[st.eventType] ?? st.eventType.toLowerCase();
const t = (k, vars = {}) => { const ev = occasion(), all = {event: ev, Event: ev.charAt(0).toUpperCase() + ev.slice(1), ...vars};
  return String(T[k] ?? '').replace(/\{(\w+)\}/g, (_, v) => all[v] ?? ''); };
const priceText = n => t('priceFormat', {price: money(n)}) || money(n);
// Tight spots (package rows, the bottom bar): a small "Starting at" label stacked over the price
const priceStack = n => `<span class="from">${esc(t('startingAt'))}</span>${esc(money(n))}`;
// "2-3" -> 2-3, "0-1" -> up to 1, "~15-20" -> about 15-20, "Dozens of..." -> dozens of, "4" -> 4; null when there's no number
function count(txt) {
  const x = String(txt || '');
  if (/dozens/i.test(x)) return {n: 'dozens of', s: 's'};
  const m = x.match(/(\d+)\s*[-–]\s*(\d+)/), one = x.match(/(\d+)/), about = x.trim().startsWith('~') ? 'about ' : '';
  if (m) return +m[1] === 0 ? {n: 'up to ' + m[2], s: +m[2] === 1 ? '' : 's'} : {n: about + m[1] + '-' + m[2], s: 's'};
  if (one) return {n: about + one[1], s: +one[1] === 1 ? '' : 's'};
  return null;
}
// "Premium sugar flower varieties such as ...": a few names, alternating Luxe and Premium, sizes/open-closed dropped.
// To hand-pick the names instead, list them in data.json "premiumExamples".
function premiumExamples(D, max = 6) {
  if (D.premiumExamples?.length) return D.premiumExamples.slice(0, max);
  const base = n => String(n).replace(/\s*\(.*\)\s*$/, ''), a = (D.flowerTiers?.Luxe || []).map(base), b = (D.flowerTiers?.Premium || []).map(base), out = [];
  for (let i = 0; out.length < max && i < Math.max(a.length, b.length); i++) [a[i], b[i]].forEach(n => { if (n && !out.includes(n) && out.length < max) out.push(n); });
  return out;
}
const countLine = (key, txt) => { const c = count(txt); return c ? t(key, c) : t(key + 'Text', {text: String(txt || '').trim()}); };

// ---- Analytics: anonymous events only (no names, emails or dates) ----
// Opened directly: pushed to this page's GTM. Inside a Showit iframe: posted to the parent page,
// where the quiz's gtm-iframe-bridge.js forwards them to the site's GTM.
const framed = window !== window.parent;
// Preview mode (?demo=start|cake|package|build|sent|inquire, used by preview.html): fills in sample answers so every
// step can be looked at without typing. Nothing is sent: saves are faked, and analytics and the spam check are off.
const DEMO = new URLSearchParams(location.search).get('demo') || '';
if (DEMO) { const realFetch = window.fetch.bind(window);
  window.fetch = (u, o) => /\/api\/(lead|inquiry|quiz-lead)/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ok: true, lead: ''}), {headers: {'Content-Type': 'application/json'}})) : realFetch(u, o); }
function track(event, data = {}) {
  if (DEMO) return;
  const payload = {event, tool: 'price_estimator', ...data};
  if (framed) { try { parent.postMessage({type: 'quiz_analytics', ...payload}, '*'); } catch (e) {} }
  else { (window.dataLayer = window.dataLayer || []).push(payload); }
}
function loadGtm(id) {
  if (framed || !id) return;
  window.dataLayer = window.dataLayer || []; window.dataLayer.push({'gtm.start': Date.now(), event: 'gtm.js'});
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtm.js?id=' + id; document.head.appendChild(s);
}

const role = () => D.roles.find(r => r.key === st.role);
// Role wording per occasion (copy.json role_<key>_<occasion>, then role_<key>, then data.json label); Client Type stays the same
const occSlug = () => String(st.eventType || '').toLowerCase().replace(/[^a-z]+/g, '');
const roleLabel = r => r ? (st.eventType && t('role_' + r.key + '_' + occSlug())) || t('role_' + r.key) || r.label : '';
function renderRoles() {
  $('#role').innerHTML = `<option value="">${esc(t('choose'))}</option>` + D.roles.map(r => `<option value="${esc(r.key)}">${esc(roleLabel(r))}</option>`).join('');
  $('#role').value = st.role;
}
const isPro = () => role()?.group === 'pro';
const tiersNum = () => st.size ? parseInt(st.size) : 0;   // "6+ tiers" -> 6
const priceFor = p => isPro() ? Math.round(p.price * (1 - D.proDiscount) / D.proRoundTo) * D.proRoundTo : p.price;
const fits = () => D.packages.filter(p => (p.tiers || []).includes(tiersNum())).sort((a, b) => a.price - b.price);
// Recommended package: the style picks where in the size's range to land; then the budget caps it
// (the biggest package that fits the size AND their budget; if none does, the smallest one for the size)
function suggested() {
  const f = fits(); if (!f.length) return null;
  const lean = st.style ? (D.styleLean[st.style] ?? 0.5) : 0;   // "Not sure yet" starts at the smallest fit
  let pick = f[Math.round(lean * (f.length - 1))];
  const cap = budgetMax();
  if (cap !== null && priceFor(pick) > cap) { const ok = f.filter(x => priceFor(x) <= cap); pick = ok.length ? ok[ok.length - 1] : f[0]; }
  return pick;
}
const overBudgetForSize = () => { const cap = budgetMax(), f = fits(); return cap !== null && f.length && priceFor(f[0]) > cap; };
function daysUntil() {
  if (!st.date) return null;
  const [y, m, d] = st.date.split('-').map(Number), today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - today) / 86400000);
}
// Why this visitor goes to the shop instead ('date' or 'budget'), or '' for a custom inquiry
// ---- Flower pickers ----
// "Select a package": choose exactly the package's statement / supporting / filler counts (Premium and Luxe
// flowers add config premiumUpgrades per stem, like the quote builder). "Build from scratch": any flowers, any
// quantities; the Worker works out the total (/api/build-estimate) so per-flower prices never reach the page.
const ROLES3 = ['statement', 'supporting', 'filler'];
const picks = {};          // flowerId -> quantity
let pathsOn = false, cakeDone = false, lastPkgName = '', buildTotalNow = 0, buildSeq = 0, buildTimer, FL = {}, dlgRole = '', dlgFilter = '';
// Package counts come from the Packages text ("6–8 supporting blooms" -> 8); data.json packageSlots can set exact numbers
function slotCount(txt) {
  const x = String(txt || '').toLowerCase();
  let m = x.match(/(\d+)\s*[-–]\s*(\d+)/); if (m) return +m[2];
  if (/dozens/.test(x)) return 24;
  if (/touch|a few/.test(x)) return 3;
  m = x.match(/(\d+)/); return m ? +m[1] : 0;
}
function slotsFor(p) {
  const o = (D.packageSlots || {})[p.name] || {};
  return {statement: o.statement ?? slotCount(p.statement), supporting: o.supporting ?? slotCount(p.supporting), filler: o.filler ?? slotCount(p.greenery)};
}
const chosen = r => Object.entries(picks).reduce((a, [id, n]) => a + (FL[id]?.role === r ? n : 0), 0);
const stems = () => Object.values(picks).reduce((a, n) => a + n, 0);
const upgradesTotal = () => Object.entries(livePicks()).reduce((a, [id, n]) => a + (FL[id]?.premium || 0) * n, 0);   // per-stem Premium upgrade
const pkgComplete = p => { const sl = slotsFor(p); return ROLES3.every(r => chosen(r) === sl[r]); };
function trimPicks(p) {   // a smaller package: drop the last-added extras
  const sl = slotsFor(p);
  for (const r of ROLES3) {
    let over = chosen(r) - sl[r];
    for (const id of Object.keys(picks).reverse()) { if (over <= 0) break; if (FL[id]?.role !== r) continue;
      const k = Math.min(over, picks[id]); picks[id] -= k; over -= k; if (!picks[id]) delete picks[id]; }
  }
}
// Premium and Luxe both show as "✨ Premium" to customers; the Luxe/Premium split stays internal (prices still differ)
// "Pairs Well With" (Customer-Facing Flowers): supporting/filler flowers paired with a chosen statement flower
const recommended = () => new Set(Object.keys(livePicks()).flatMap(id => FL[id]?.role === 'statement' ? FL[id].pairs || [] : []));
const thumb = f => f.photo ? `<img class="fthumb" src="${esc(f.photo)}" alt="" loading="lazy">` : '';
// Open-and-close sections in the package details; which ones are open is remembered as the page redraws
const accOpen = new Set();
const acc = (k, title) => `<details class="acc" data-acc="${k}"${accOpen.has(k) ? ' open' : ''}><summary>${esc(title)}</summary>`;
document.addEventListener('toggle', e => { const d = e.target; if (d.matches?.('details[data-acc]')) d.open ? accOpen.add(d.dataset.acc) : accOpen.delete(d.dataset.acc); }, true);
// Popular (ticked in Airtable) and Premium tags beside a flower's name
const tierTag = f => (f.popular ? ` <span class="tag pop">${esc(t('tagPopular'))}</span>` : '') + (f.premium ? ` <span class="tag tier">${esc(t('tierPremium'))}</span>` : '');
// Build from scratch: most stems we estimate online (bigger designs go to a package or a call)
const LIM = {perFlower: 10, total: 40};
const canAdd = id => st.path !== 'build' || ((picks[id] || 0) < LIM.perFlower && stems() < LIM.total);
function capPicks() {   // e.g. coming over from a big package: keep the first flowers, within the limits
  let left = LIM.total;
  for (const id of Object.keys(picks)) { const n = Math.min(picks[id], LIM.perFlower, left); if (n > 0) picks[id] = n; else delete picks[id]; left -= Math.max(n, 0); }
}
// "Choose flowers later" (package path): nothing is sent or charged for the flowers they had picked
const livePicks = () => st.later && st.path === 'package' ? {} : picks;
// Looks like the quote builder: a card per flower with a quantity, and "+ Add" opens a full list to pick from
function pickerBlock(r, need) {   // r = role, or '' for build from scratch (no limit)
  const have = r ? chosen(r) : stems(), full = r ? have >= need : have >= LIM.total;
  const rows = Object.entries(picks).filter(([id]) => !r || FL[id]?.role === r);
  return `<div class="picker">
    ${r ? `<div class="pickhead"><b>${esc(t('pickRole_' + r))}</b><span class="${have === need ? 'done' : ''}">${esc(t('pickCount', {n: have, need}))}</span></div>` : ''}
    ${rows.map(([id, n]) => `<div class="fline${FL[id].photo ? ' hasthumb' : ''}">${thumb(FL[id])}<div class="fname">${esc(FL[id].name)}${tierTag(FL[id])}${r ? '' : `<small>${esc(t('pickRole_' + FL[id].role))}</small>`}</div>
      <div class="qty"><button type="button" data-q="-1" data-id="${id}" aria-label="${esc(t('pickLess'))}">−</button><b>${n}</b><button type="button" data-q="1" data-id="${id}"${full || (!r && n >= LIM.perFlower) ? ' disabled' : ''} aria-label="${esc(t('pickMore'))}">+</button></div>
      <button type="button" class="linkbtn" data-unpick="${id}">${esc(t('pickRemove'))}</button></div>`).join('')}
    ${full ? '' : `<button type="button" class="addflower" data-addrole="${r}">${esc(t(r ? 'addFlowerRole_' + r : 'addFlower'))}</button>`}
    ${!r && (full || rows.some(([, n]) => n >= LIM.perFlower)) ? `<p class="note limitnote">${esc(t('buildLimitNote', LIM))} <a href="${esc(D.callUrl)}" target="_blank" rel="noopener" data-cta="build_limit_call">${esc(t('buildLimitCall'))}</a></p>` : ''}
  </div>`;
}
function openFlowerDlg(r) {
  dlgRole = r; dlgFilter = ''; $('#flowerSearch').value = ''; $('#flowerSearch').placeholder = t('pickSearch'); $('#flowerClose').setAttribute('aria-label', t('flowerClose')); $('#flowerDlgTitle').textContent = t('flowerDlgTitle');
  // Build from scratch can filter by type; a package's "+ Add" only lists that type
  $('#flowerSeg').hidden = !!r;
  $('#flowerSeg').innerHTML = ['', ...ROLES3].map(k => `<button type="button" data-fseg="${k}" class="${k === dlgFilter ? 'on' : ''}">${esc(k ? t('pickRole_' + k) : t('flowerAll'))}</button>`).join('');
  renderFlowerList(); $('#flowerDlg').showModal(); $('#flowerList').scrollTop = 0; $('#flowerSearch').blur();
}
function renderFlowerList() {
  const role = dlgRole || dlgFilter, words = $('#flowerSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
  const rec = recommended(), isRec = f => f.role !== 'statement' && rec.has(f.id);
  const list = (D.flowers || []).filter(f => (!role || f.role === role) && words.every(w => f.name.toLowerCase().includes(w)))
    .sort((a, b) => isRec(b) - isRec(a) || !!b.popular - !!a.popular);   // recommended pairings, then popular, otherwise the usual order
  document.querySelectorAll('#flowerSeg button').forEach(b => b.classList.toggle('on', b.dataset.fseg === dlgFilter));
  $('#flowerNote').textContent = (D.flowers || []).some(f => f.photo) ? t('flowerPhotoNote') : '';
  $('#flowerList').innerHTML = list.length ? list.map(f => `<button type="button" class="fi${f.photo ? ' hasthumb' : ''}" data-fid="${f.id}">${thumb(f)}<span>${esc(f.name)}${tierTag(f)}${isRec(f) ? ` <span class="tag rec">${esc(t('tagPairs'))}</span>` : ''}</span>${(() => { const bits = [role ? '' : t('pickRole_' + f.role), picks[f.id] ? t('pickInDesign', {n: picks[f.id]}) : ''].filter(Boolean); return bits.length ? `<small>${esc(bits.join(' · '))}</small>` : ''; })()}</button>`).join('')
    : `<p class="muted">${esc(t('pickNoResults'))}</p>`;
}
function renderPicker(p) {
  const card = $('#pickCard'), show = pathsOn && (st.path === 'build' || (st.path === 'package' && !!p));
  card.hidden = !show; if (!show) return;
  if (st.path === 'build') {
    $('#pickHeading').textContent = t('pickHeadingBuild'); $('#pickHint').textContent = t('pickHintBuild');
    $('#pickBody').innerHTML = pickerBlock('', 0);
  } else {
    const sl = slotsFor(p);
    $('#pickHeading').textContent = t('pickHeadingPackage'); $('#pickHint').textContent = t(st.later ? 'pickLaterNote' : 'pickHintPackage', {package: p.name});
    $('#pickBody').innerHTML = `<label class="check latercheck"><input type="checkbox" id="pickLater"${st.later ? ' checked' : ''}> ${esc(t('pickLater'))}</label>`
      + (st.later ? '' : ROLES3.filter(r => sl[r] > 0).map(r => pickerBlock(r, sl[r])).join(''));
  }
}
function picksChanged() {
  if (st.path === 'build') { capPicks(); scheduleBuild(); }
  render();
}
function scheduleBuild() {
  clearTimeout(buildTimer);
  buildTimer = setTimeout(async () => {
    const seq = ++buildSeq;
    if (!stems()) { buildTotalNow = 0; render(); return; }
    const r = await fetch('/api/build-estimate', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({picks, pro: isPro()})})
      .then(x => x.json()).catch(() => null);
    if (seq !== buildSeq) return;   // a newer change is on its way
    buildTotalNow = r && r.ok ? r.total : 0; render(); trackResult();
  }, 250);
}

function shopReason() {
  const n = daysUntil();
  if (n !== null && n >= 0 && n < D.leadTime.shopUnderDays) return 'date';
  if (st.path !== 'build' && st.budget === D.shopBudget) return 'budget';
  return '';
}

const applyCopy = () => document.querySelectorAll('[id^="t-"]').forEach(el => { el.textContent = t(el.id.slice(2)); });
function renderStatic() {
  applyCopy();
  document.title = `${t('title')} | ${t('brand')}`;
  const opts = (list, val = x => x, lbl = x => x) => `<option value="">${esc(t('choose'))}</option>` + list.map(x => `<option value="${esc(val(x))}">${esc(lbl(x))}</option>`).join('');
  renderRoles();
  $('#size').innerHTML = opts(D.tierOptions);
  $('#styleDlgTitle').textContent = t('labelStyle');
  $('#dateErr').textContent = t('confirmDate');
  $('#tiles').innerHTML = D.styles.map(x => `<button type="button" class="tile" data-style="${esc(x)}"><img src="photos/${slug(x)}.jpg" alt="" loading="lazy"><span>${esc(x)}</span></button>`).join('')
    + `<button type="button" class="tile" data-style=""><img src="photos/not-sure-yet.jpg" alt="" loading="lazy"><span>${esc(t('styleNotSure'))}</span></button>`;
  $('#budget').innerHTML = opts(D.budgets);
  $('#referral').innerHTML = opts(D.inquiry.referralOptions);
  $('#eventType').innerHTML = opts(D.eventTypes);
  $('#eventOther').placeholder = t('eventOtherPlaceholder');
  $('#leadNotes').placeholder = t('leadNotesPlaceholder');
  $('#bizState').innerHTML = opts([...US_STATES, t('outsideUS')]);
  $('#photosHint').textContent = t('photosHint', {max: D.inquiry.maxPhotos});
  // What's included: the proposal's photo cards (data.json "included")
  const inc = D.included || {}, altOf = u => decodeURIComponent(u.split('/').pop()).replace(/^[0-9a-f]{20,}_/, '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ');
  // One swipeable row of the proposal's photo cards (each has its caption on it); headings only if copy.json has them
  const fx = D.flowerExamples || {}, flowerPhotos = ['statement', 'supporting', 'filler'].map(k => fx[k]).filter(Boolean);
  const photos = [...flowerPhotos, ...(inc.expect || []), ...(inc.always || [])];   // flower types first
  $('#includedBody').innerHTML = photos.length ? `<div class="gallery">${photos.map(u => `<img src="${esc(u)}" alt="${esc(altOf(u))}" loading="lazy">`).join('')}</div>` : '';
  $('#included').hidden = !photos.length;
  $('#t-cardIncluded').hidden = !t('cardIncluded');
  // Footer: logo, copyright and legal links on the full page; none of it inside an embed (the header logo is enough there)
  if (!framed) $('#footer').innerHTML = `<img src="logo-alt.svg" alt="Sugar Flowers by Kelsie Cakes">© ${new Date().getFullYear()} ${esc(D.legal.owner)} · <a href="${esc(D.legal.termsUrl)}" target="_top">${esc(t('footerTerms'))}</a> · <a href="${esc(D.legal.privacyUrl)}" target="_top">${esc(t('footerPrivacy'))}</a>`;

}

function inquiryUrl(p) {
  const u = new URL(D.filloutUrl), here = new URLSearchParams(location.search);
  ['utm_source', 'ck_subscriber_id', 'first_name', 'last_name', 'email', 'phone'].forEach(k => { if (here.get(k)) u.searchParams.set(k, here.get(k)); });
  if (leadEmail) u.searchParams.set('email', leadEmail);
  if (leadFirst) u.searchParams.set('first_name', leadFirst);
  if (leadLast) u.searchParams.set('last_name', leadLast);
  const set = {client_type: role()?.clientType, event_date: dateTouched ? st.date : '', tiers: st.size, style: st.style,
    budget: st.budget, package: p?.name, estimate: p ? priceFor(p) : '', source: 'estimator'};
  for (const [k, v] of Object.entries(set)) if (v !== '' && v != null) u.searchParams.set(k, v);
  return u.toString();
}

// Bottom of the chosen budget range: "$1,500-$2,500" -> 1500, "$2,500+" -> 2500, "Under $350" / "Not sure yet" -> none
function budgetMin() {
  const m = String(st.budget || '').match(/^\$([\d,]+)/); return m ? +m[1].replace(/,/g, '') : null;
}
// Top of the chosen budget range: "Under $350" -> 350, "$500-$1,000" -> 1000, "$2,500+" -> none, "Not sure yet" -> none
function budgetMax() {
  const b = st.budget || '', n = x => +x.replace(/,/g, '');
  let m = b.match(/under \$([\d,]+)/i); if (m) return n(m[1]);
  m = b.match(/\$[\d,]+\s*-\s*\$([\d,]+)/); if (m) return n(m[1]);
  return null;
}

function render() {
  applyCopy(); $('#dateErr').textContent = t('confirmDate');
  ['Heading', 'Text', 'Button'].forEach(k => { $('#ready' + k + 'Pop').textContent = t('ready' + k); });   // the pop-up uses the same wording as the card   // wording follows the occasion as they pick it
  $('#styleBtn').innerHTML = st.style !== null ? `<img src="photos/${st.style ? slug(st.style) : 'not-sure-yet'}.jpg" alt=""><span>${esc(st.style || t('styleNotSure'))}</span><span class="chev">▾</span>`
    : `<span style="color:var(--muted)">${esc(t('choose'))}</span><span class="chev">▾</span>`;
  document.querySelectorAll('.tile').forEach(b => b.classList.toggle('on', st.style !== null && b.dataset.style === st.style));

  const el = $('#estimate'), cta = $('#barCta'), bar = $('#barPrice'), shop = shopReason(), n = daysUntil();
  // The estimate appears once size, style and budget are answered (the budget changes the recommendation)
  const build = st.path === 'build';
  document.querySelectorAll('.pathbtn').forEach(b => { b.classList.toggle('on', b.dataset.path === st.path); b.setAttribute('aria-pressed', b.dataset.path === st.path); });
  // "How would you like to start?" waits until the cake questions are answered, then stays (even if one is changed later)
  if (!cakeDone && st.eventType && st.role && st.date && st.size && st.style !== null && st.budget) cakeDone = true;
  $('#pathCard').hidden = !pathsOn || !cakeDone; $('#afterPath').hidden = !st.path || (pathsOn && !cakeDone); $('#budgetBox').hidden = build && cakeDone;
  const f = fits(), sug = !build && st.size && st.style !== null && st.budget ? suggested() : null;
  // "Select a package" (two ways in): every package is listed and any can be picked; otherwise only ones that fit the size
  const listMode = pathsOn && st.path === 'package';
  const p = listMode ? (D.packages.find(x => x.name === st.pkg) || sug) : sug && (f.find(x => x.name === st.pkg) || sug);
  if (pathsOn) {   // package: estimate, then flowers; build: flowers, then the total
    const ec = $('#estimateCard'), pc = $('#pickCard');
    if (build && pc.nextElementSibling !== ec) ec.before(pc); else if (!build && ec.nextElementSibling !== pc) ec.after(pc);
  }
  const pkgList = !listMode ? '' : (() => {
    const bmax = budgetMax(), bmin = budgetMin(), tg = q => (q.tags || []).map(x => `<span class="tag soft">${esc(x)}</span>`).join(' ');
    return `<div class="pkglist">` + [...D.packages].sort((a, b) => a.price - b.price).map(o => {
      const oi = (D.packageImages || {})[o.name], op = priceFor(o), fitsSize = !!st.size && (o.tiers || []).includes(tiersNum());
      const inBudget = !!st.budget && (bmax !== null ? op <= bmax : bmin !== null);   // "$2,500+": all; "Not sure yet": none
      const marks = [o === sug ? `<span class="tag star">${esc(t('tagRecommended'))}</span>` : '', fitsSize ? `<span class="tag fit">${esc(t('tagFitsSize'))}</span>` : '',
        inBudget ? `<span class="tag fit">${esc(t('tagInBudget'))}</span>` : ''].filter(Boolean).join(' ');   // the chosen package is shown by its border and fill, no tag
      return `<button type="button" class="pkg${o === p ? ' on' : ''}" data-pkg="${esc(o.name)}" aria-pressed="${o === p}">${oi ? `<img src="${esc(oi)}" alt="">` : ''}<span class="pkgtxt"><b>${esc(o.name)}</b>${marks ? `<span class="marks">${marks}</span>` : ''}${o.tags?.length ? ' ' + tg(o) : ''}${o.bestFor && o === p ? `<small>${esc(o.bestFor)}</small>` : ''}</span><span class="pkgprice">${priceStack(op)}</span></button>`;
    }).join('') + `</div>`;
  })();
  if (p && p.name !== lastPkgName) { trimPicks(p); lastPkgName = p.name; }
  renderPicker(p);
  const notes = [];
  if (shop) notes.push(`<p class="note shop">${esc(t(shop === 'date' ? 'shopDate' : 'shopBudget'))}<br><a target="_blank" rel="noopener" href="${esc(D.shopUrl)}" data-cta="shop">${esc(t('barShop'))}</a></p>`);
  else if (n !== null && n >= 0 && n < D.leadTime.minimumWeeks * 7) notes.push(`<p class="note">${esc(t('noteShort', {minWeeks: D.leadTime.minimumWeeks}))}</p>`);
  else if (n !== null && n >= 0 && n < D.leadTime.rushWeeks * 7) notes.push(`<p class="note">${esc(t('noteRush', {rushWeeks: D.leadTime.rushWeeks}))}</p>`);

  // Right under the date (phones would otherwise only see it after scrolling): a short version of the date note.
  // The full note stays at the bottom of the card and on the estimate.
  const shortWin = n !== null && n >= 0 && n < D.leadTime.minimumWeeks * 7, rushWin = n !== null && n >= 0 && n < D.leadTime.rushWeeks * 7;
  const dn = shop === 'date' && D.leadTime && n !== null && n < D.leadTime.shopUnderDays
    ? `<p class="note shop small">${esc(t('dateNoteShop'))} <a target="_blank" rel="noopener" href="${esc(D.shopUrl)}" data-cta="shop">${esc(t('barShop'))}</a></p>`
    : !shop && shortWin ? `<p class="note small">${esc(t('noteShort', {minWeeks: D.leadTime.minimumWeeks}))}</p>`
    : !shop && rushWin ? `<p class="note small">${esc(t('noteRush', {rushWeeks: D.leadTime.rushWeeks}))}</p>` : '';
  $('#dateNote').innerHTML = dn;
  // Bottom of the card: the full shop note (date or budget); short/rush notes already sit under the date
  $('#cakeNotes').innerHTML = shop ? notes.join('') : '';
  // Little notes under the questions; numbers come from the packages so they stay in step with Airtable
  const all = [...D.packages].sort((a, b) => a.price - b.price), cheapestFit = f[0];
  const fromPrice = all.length ? priceFor(all[0]) : 0, lowest = pathsOn && D.buildMinimum ? Math.min(fromPrice || D.buildMinimum, D.buildMinimum) : fromPrice;   // build from scratch can start lower than the smallest package
  const hv = {minPrice: lowest ? money(lowest) : '', sizeMinPrice: cheapestFit ? money(priceFor(cheapestFit)) : '',
    minWeeks: D.leadTime.minimumWeeks, rushWeeks: D.leadTime.rushWeeks};
  ['Role', 'EventType', 'Date', 'Size', 'Style', 'Budget'].forEach(k => { const h = $('#hint' + k); h.textContent = t('hint' + k, hv); h.hidden = !h.textContent; });   // an empty hint in copy.json hides its line
  $('#retainerNote').textContent = t('noteRetainer');
  // Email mode: the email box is the inquiry; "inquire anyway" (shop route) opens it too
  $('#emailMe').hidden = !((build ? buildTotalNow > 0 : p) && !shop) && !(emailMode && anyway);
  $('#sendCard').hidden = !pathsOn || $('#emailMe').hidden; if (!leadEmail && !$('#emailMeBtn').disabled) $('#emailMeBtn').textContent = t('emailMeButton');
  if (!$('#submitBtn').disabled) $('#submitBtn').textContent = t('barSend');   // a submit button at the end of the form too
  if (!$('#allPk1') && t('seeAllPackages')) $('#hintBudget').insertAdjacentHTML('afterend', `<a href="#" class="allpk" id="allPk1" data-act="packages"><svg class="allpkicon" viewBox="0 0 30 20" aria-hidden="true"><rect x="0" y="0" width="8" height="8"/><rect x="11" y="0" width="8" height="8"/><rect x="22" y="0" width="8" height="8"/><rect x="0" y="12" width="8" height="8"/><rect x="11" y="12" width="8" height="8"/><rect x="22" y="12" width="8" height="8"/></svg><span><b>${esc(t('seeAllPackages'))}</b>${t('seeAllPackagesSub') ? `<small>${esc(t('seeAllPackagesSub'))}</small>` : ''}</span><span class="allpkgo" aria-hidden="true">›</span></a>`);

  if (build) {
    const n = stems();
    el.innerHTML = buildTotalNow ? `<div class="est"><div>
      <p class="pkgname">${esc(t('buildName'))}</p>
      <p class="muted" style="margin:2px 0 0">${esc(t('buildCount', {n}))}</p>
      <p class="price">${esc(priceText(buildTotalNow))}</p>
      <p class="muted small" style="margin:2px 0 0">${esc(t('buildIncludes'))}</p></div></div>
      ${notes.join('')}
      <p class="note">${esc(t('noteRetainer'))}</p>
      <p class="muted">${esc(t('noteFinal'))}</p>` : `<p class="muted" style="margin:0">${esc(t('buildEmpty'))}</p>` + notes.join('');
    bar.innerHTML = buildTotalNow ? `${priceStack(buildTotalNow)}<small>${esc(t('buildName'))}</small>` : `<small style="white-space:normal">${esc(t('buildEmpty'))}</small>`;
  } else if (!p) {
    el.innerHTML = listMode ? pkgList + `<p class="muted">${esc(t('pickPackageFirst'))}</p>` + notes.join('')
      : `<p class="muted" style="margin:0">${esc(t('estimateEmpty'))}</p>` + notes.join('');
    bar.innerHTML = `<small style="white-space:normal">${esc(t('barEmpty'))}</small>`;
  } else {
    const size1 = st.size ? st.size.replace(/s$/, '').replace(/^(\d) /, '$1-') : '';   // "3 tiers" -> "3-tier", "6+ tiers" -> "6+ tier"
    const cake = `${size1} cake${st.style ? ' with a ' + ({Bundles: 'bundled'}[st.style] || st.style.toLowerCase()) + ' design' : ''}`;
    // If their budget is below this package, list the packages that fit the budget first and say so
    const others = listMode ? [] : f.filter(x => x !== p).sort((a, b) => a.price - b.price), othersKey = 'othersHeading';
    const budgetNote = !listMode && overBudgetForSize() && t('noteOverBudget') ? `<p class="note">${esc(t('noteOverBudget', {size: size1, price: money(priceFor(f[0]))}))}</p>` : '';
    const upg = pathsOn && st.path === 'package' ? upgradesTotal() : 0, img = (D.packageImages || {})[p.name], price = priceFor({price: p.price + upg});
    const tags = q => (q.tags || []).map(x => `<span class="tag soft">${esc(x)}</span>`).join(' ');
    // "Your design will include..." and add-ons: lines in data.json, some only for certain roles or prices
    const shows = x => (!x.onlyFor || x.onlyFor.includes(st.role)) && !(x.hideFor || []).includes(st.role) && !(x.over && price <= x.over);
    // Kelsie's flower lines (package-wording.json) word for word; otherwise written from the flower counts
    const line = x => ({includeStatement: () => p.statementText || countLine('includeStatement', p.statement), includeSupporting: () => p.supportingText || countLine('includeSupporting', p.supporting),
      includeFiller: () => p.fillerText || countLine('includeFiller', p.greenery)}[x.key] || (() => t(x.key)))();
    const incl = (D.includes || []).filter(shows).map(line).filter(Boolean), adds = (D.addons || []).filter(shows).map(line).filter(Boolean);
    const guide = [['guideBestFor', p.bestFor], ['guideVibe', p.vibe]].filter(g => g[1]);
    // Premier / Luxe flowers (Airtable "Premium Tier"), named so people know what they are
    const ex = premiumExamples(D), tierDetail = ex.length && t('premiumFlowers') ? [t('premiumFlowers', {flowers: ex.length > 1 ? ex.slice(0, -1).join(', ') + ' and ' + ex[ex.length - 1] : ex.join('')})] : [];
    // A simple style with budget to spare: suggest premier/luxe blooms
    const bmin = budgetMin(), premiumNote = (D.premiumStyles || []).includes(st.style) && bmin !== null && bmin > price && tierDetail.length
      ? `<div class="note premium"><p>${esc(t('notePremiumFlowers', {style: st.style.toLowerCase()}))}</p>${tierDetail.map(x => `<p class="tierline">${esc(x)}</p>`).join('')}</div>` : '';
    el.innerHTML = (listMode ? pkgList + `<p class="sub selhead">${esc(t('selectedHeading'))}</p>` : '') + `<div class="est">${img ? `<img class="pkgimg" src="${esc(img)}" alt="${esc(p.name)}">` : ''}<div>
      <span class="tag ${p === sug ? 'star' : 'sel'}">${esc(t(p === sug ? 'tagRecommended' : 'tagSelected'))}</span>${isPro() ? ` <span class="tag info">${esc(t('tagPro'))}</span>` : ''} ${tags(p)}
      <p class="pkgname">${esc(p.name)}</p>
      ${st.size ? `<p class="muted" style="margin:2px 0 0">${esc(t('forYour', {cake}))}</p>` : ''}
      <p class="price">${esc(priceText(price))}</p></div></div>
      ${budgetNote}
      ${upg && t('noteUpgrades') ? `<p class="note">${esc(t('noteUpgrades', {amount: money(upg)}))}</p>` : ''}
      ${guide.length ? `${acc('guide', t('guideHeading') || t('guideBestFor'))}<dl class="guide">${guide.map(([k, v]) => `<dt>${esc(t(k))}</dt><dd>${esc(v)}</dd>`).join('')}</dl></details>` : ''}
      ${incl.length ? `${acc('incl', t('includes'))}<ul class="inc">${incl.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
      ${adds.length ? `${acc('adds', t('addonsHeading'))}<ul class="inc addons">${(D.addons || []).filter(shows).map(x => `<li>${esc(line(x))}${x.key === 'addonPremium' && tierDetail.length ? tierDetail.map(d => `<small class="tierline">${esc(d)}</small>`).join('') : ''}</li>`).join('')}</ul></details>` : ''}
      ${others.length ? `<p class="sub">${esc(t(othersKey, {size: size1}))}</p>` + others.map(o => { const oi = (D.packageImages || {})[o.name];
        return `<button type="button" class="pkg" data-pkg="${esc(o.name)}">${oi ? `<img src="${esc(oi)}" alt="">` : ''}<span class="pkgtxt"><b>${esc(o.name)}</b>${o === sug ? ` <span class="tag star">${esc(t('tagRecommended'))}</span>` : ''}${o.tags?.length ? ' ' + tags(o) : ''}${o.bestFor ? `<small>${esc(o.bestFor)}</small>` : ''}</span><span class="pkgprice">${priceStack(priceFor(o))}</span></button>`; }).join('') : ''}
      ${!listMode && t('seeAllPackages') ? `<a href="#" class="allpk" data-act="packages"><svg class="allpkicon" viewBox="0 0 30 20" aria-hidden="true"><rect x="0" y="0" width="8" height="8"/><rect x="11" y="0" width="8" height="8"/><rect x="22" y="0" width="8" height="8"/><rect x="0" y="12" width="8" height="8"/><rect x="11" y="12" width="8" height="8"/><rect x="22" y="12" width="8" height="8"/></svg><span><b>${esc(t('seeAllPackages'))}</b>${t('seeAllPackagesSub') ? `<small>${esc(t('seeAllPackagesSub'))}</small>` : ''}</span><span class="allpkgo" aria-hidden="true">›</span></a>` : ''}
      ${notes.join('')}
      ${premiumNote}
      ${direct ? '' : `<p class="note">${esc(t('noteRetainer'))}</p>`}
      <p class="muted">${esc(t('noteFinal'))}</p>
      `;
    bar.innerHTML = `${priceStack(price)}<small>${esc(p.name)}</small>`;
  }
  // Shop route: a link to inquire anyway (it goes through the email page like everyone else)
  if (shop) $('#cakeNotes').insertAdjacentHTML('beforeend', `<p class="muted"><a href="#" data-cta="inquiry_anyway">${esc(t('inquiryAnyway'))}</a></p>`);
  cta.removeAttribute('aria-disabled'); cta.target = '_top'; cta.removeAttribute('rel');
  const notStarted = pathsOn && !st.path;   // no price or button until they pick how to start
  if (notStarted && view === 'cake') bar.innerHTML = `<small style="white-space:normal">${esc(t('barEmpty'))}</small>`;
  if (view === 'cake') {
    if (shop) bar.innerHTML = '';
    if (shop) { cta.textContent = t('barShop'); cta.href = D.shopUrl; cta.dataset.cta = 'shop'; cta.target = '_blank'; cta.rel = 'noopener'; }
    else if (notStarted || (build ? !buildTotalNow : !p)) { cta.textContent = t('barCta'); cta.setAttribute('aria-disabled', 'true'); cta.href = '#'; delete cta.dataset.cta; }
    else if (direct) { cta.textContent = t('barCta'); cta.href = '#'; cta.dataset.cta = 'next'; }   // to the inquiry page
    else if (emailMode) { cta.textContent = t('barCta'); cta.href = '#'; cta.dataset.cta = 'next'; }   // straight to the inquiry form (/inquire); the email box stays an optional extra
    else { cta.textContent = t('barCta'); cta.href = inquiryUrl(p); cta.dataset.cta = 'inquiry'; }  // Fillout
  } else if (!p) { cta.textContent = t('barCta'); cta.setAttribute('aria-disabled', 'true'); cta.href = '#'; delete cta.dataset.cta; }
  else if (direct || emailMode) { cta.textContent = t('barSend'); cta.href = '#'; cta.dataset.cta = 'send'; }
  else { cta.textContent = t('barCta'); cta.href = inquiryUrl(p); cta.dataset.cta = 'inquiry'; }
  $('#t-cardEstimate').textContent = t(build && t('cardEstimateBuild') ? 'cardEstimateBuild' : listMode && t('cardEstimatePackages') ? 'cardEstimatePackages' : 'cardEstimate');
  if (view === 'details') renderSummary();
  updateProgress(); setHdr();
}
// Completion bar under the header: each answer counts one step (cake questions, how to start, flowers, name and email, sending it)
// Header height for scroll stops (the logo header is sticky)
const setHdr = () => { const h = document.querySelector('header'); if (h) document.documentElement.style.setProperty('--hdr', h.offsetHeight + 'px'); };
addEventListener('resize', setHdr);
function updateProgress() {
  const box = $('#progress'); if (!box) return;
  box.hidden = !pathsOn;
  if (!pathsOn) return;
  if (view === 'details') {   // the inquiry form counts its own required answers
    const f = [val('first'), val('last'), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email')), val('phone'), val('referral'), $('#allergen').checked];
    const pct = Math.round(100 * f.filter(Boolean).length / (f.length + 1));   // the last step is sending it
    $('#pfill').style.width = pct + '%'; $('#ptext').textContent = t('progressLabel', {n: pct}); box.setAttribute('aria-valuenow', pct);
    return;
  }
  const build = st.path === 'build', p = st.path === 'package' && D.packages.find(x => x.name === lastPkgName);
  const steps = [st.eventType, st.role, st.date, st.size, st.style !== null, st.budget || build, st.path,
    build ? stems() > 0 : st.path === 'package' && (st.later || (p && pkgComplete(p))),
    val('leadFirst'), val('leadLast'), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('leadEmail')), !!leadEmail];   // last step: estimate sent
  const pct = leadEmail ? 100 : Math.round(100 * steps.filter(Boolean).length / steps.length);
  $('#pfill').style.width = pct + '%'; $('#ptext').textContent = t('progressLabel', {n: pct});
  box.setAttribute('aria-valuenow', pct);
}

let lastResult = '';
function trackResult() {
  const name = $('.pkgname')?.textContent || '', key = [name, shopReason(), isPro()].join('|');
  if (!name || key === lastResult) return; lastResult = key;
  const pkg = D.packages.find(x => x.name === name);
  track('estimator_result', {package: name, price: pkg ? priceFor(pkg) : '', route: shopReason() || 'inquiry', pricing: isPro() ? 'pro' : 'standard'});
}

document.addEventListener('change', e => {
  if (e.target.id === 'eventType') { $('#eventOther').hidden = e.target.value !== 'Other'; st.eventType = e.target.value; renderRoles(); }
  const id = e.target.id; if (!['role', 'eventType', 'date', 'size', 'budget'].includes(id)) return;
  st[id] = e.target.value;
  if (id === 'date') { dateTouched = !!st.date; $('#dateErr').hidden = true; }
  if (id === 'role' && st.path === 'build') scheduleBuild();   // bakers and vendors get pro pricing
  if (id === 'size' || id === 'style') st.pkg = '';
  if (id !== 'date') track('estimator_change', {field: id, value: st[id] || (id === 'style' && st.style === '' ? 'not sure' : '')});
  render(); trackResult();
});
document.addEventListener('click', e => {
  const tile = e.target.closest('.tile'), pkg = e.target.closest('.pkg'), link = e.target.closest('[data-cta]');
  const pathBtn = e.target.closest('[data-path]'), qb = e.target.closest('[data-q]'), fi = e.target.closest('[data-fid]'), addBtn = e.target.closest('[data-addrole]');
  if (pathBtn && pathBtn.dataset.path !== st.path) {
    st.path = pathBtn.dataset.path; lastPkgName = ''; track('estimator_change', {field: 'path', value: st.path});
    picksChanged(); (st.path === 'build' ? $('#pickCard') : $('#estimateCard')).scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  if (addBtn) openFlowerDlg(addBtn.dataset.addrole);
  if (e.target.closest('[data-fseg]')) { dlgFilter = e.target.closest('[data-fseg]').dataset.fseg; renderFlowerList(); }
  if (e.target.id === 'flowerClose' || e.target.id === 'flowerDlg') $('#flowerDlg').close();
  if (['readyClose', 'readyDlg', 't-readyLater'].includes(e.target.id) || e.target.id === 'readyButtonPop') $('#readyDlg').close();
  if (fi) {
    const id = fi.dataset.fid, fl = FL[id], p = st.path === 'package' && D.packages.find(x => x.name === lastPkgName);
    if (fl && canAdd(id) && !(p && chosen(fl.role) >= slotsFor(p)[fl.role])) { picks[id] = (picks[id] || 0) + 1; track('estimator_change', {field: 'flower', value: fl.name}); }
    $('#flowerDlg').close(); picksChanged();
  }
  if (e.target.closest('[data-unpick]')) { delete picks[e.target.closest('[data-unpick]').dataset.unpick]; picksChanged(); }
  if (qb) {
    const id = qb.dataset.id, n = (picks[id] || 0) + Number(qb.dataset.q);
    if (Number(qb.dataset.q) > 0 && !canAdd(id)) return;
    if (n > 0) picks[id] = n; else delete picks[id];
    picksChanged();
  }
  if (e.target.closest('#styleBtn')) $('#styleDlg').showModal();
  if (e.target.closest('[data-act=packages]')) {   // the packages embed, without its own buttons (they'd leave this page)
    e.preventDefault(); const f = $('#pkgFrame'), src = 'packages.html?in=estimator' + (isPro() ? '&for=pro' : '');
    if (f.getAttribute('src') !== src) f.src = src;
    $('#pkgDlgTitle').textContent = t('embedHeading'); $('#pkgDlg').showModal(); track('estimator_packages_view');
  }
  if (e.target.id === 'pkgClose' || e.target.id === 'pkgDlg') $('#pkgDlg').close();
  if (e.target.id === 'styleClose' || e.target.id === 'styleDlg') $('#styleDlg').close();   // close button or tap outside
  if (tile) { st.style = tile.dataset.style; st.pkg = ''; $('#styleDlg').close(); $('#styleBtn').classList.remove('bad');
    track('estimator_change', {field: 'style', value: st.style || 'not sure'}); render(); trackResult(); }
  if (pkg) { st.pkg = pkg.dataset.pkg; track('estimator_change', {field: 'package', value: st.pkg}); render(); trackResult(); }
  if (link) track('estimator_cta', {action: link.dataset.cta});
  const action = link && link.dataset.cta;   // read once: going to the details page changes the button
  if (emailMode && ['email', 'inquiry_anyway'].includes(action)) { e.preventDefault(); if (action === 'inquiry_anyway') { anyway = true; render(); openEmailBox(); } else guideToNext(); }
  else if (['next', 'inquiry_anyway'].includes(action)) { e.preventDefault(); goNext(); }
  else if (action === 'send') { e.preventDefault(); submitInquiry(); }
  if (e.target.id === 'editAnswers') go('cake');
  if (e.target.closest('[data-act=emailme]')) emailMe();
  const rm = e.target.closest('[data-rm]'); if (rm) { photos.splice(+rm.dataset.rm, 1); renderThumbs(); }
});

// Flower pickers: search as they type; results stay open until they click elsewhere
document.addEventListener('input', e => { if (e.target.id === 'flowerSearch') renderFlowerList(); if (/^(lead(First|Last|Email)|first|last|email|phone)$/.test(e.target.id)) updateProgress(); });
document.addEventListener('change', e => { if (['referral', 'allergen'].includes(e.target.id)) updateProgress(); });
document.addEventListener('change', e => { if (e.target.id === 'pickLater') { st.later = e.target.checked; track('estimator_change', {field: 'flowers_later', value: st.later ? 'yes' : 'no'}); render(); } });

// Clear a highlight as soon as the field is filled in
document.addEventListener('change', async e => {
  if (e.target.id === 'bizState') { $('#resaleBox').hidden = e.target.value !== 'FL'; }
  if (e.target.name === 'resale') { $('#resaleFileBox').hidden = e.target.value !== 'Yes'; document.querySelectorAll('[name=resale]').forEach(x => x.closest('.radios').classList.remove('bad')); }
  if (e.target.id === 'resaleFile' && e.target.files[0]) {
    const f = e.target.files[0];
    if (f.size > 5 * 1024 * 1024) { e.target.value = ''; resaleFile = null; return; }
    const r = new FileReader(); r.onload = () => { resaleFile = {name: f.name, type: f.type || 'application/pdf', data: String(r.result).split(',')[1]}; }; r.readAsDataURL(f);
  }
});
['input', 'change'].forEach(ev => document.addEventListener(ev, e => { e.target.classList?.remove('bad'); if (e.target.id === 'allergen') $('[data-f=allergen]').classList.remove('bad'); }));

// ---- Built-in inquiry form (inquiry.mode "direct", or ?direct=1 to preview) ----
const val = id => $('#' + id).value.trim();
function renderThumbs() {
  $('#thumbs').innerHTML = photos.map((p, i) => `<span><img src="${p.url}" alt=""><button type="button" data-rm="${i}" aria-label="Remove photo">×</button></span>`).join('');
}
// Shrink photos in the browser (longest side 2000px, JPEG) so uploads stay small and fast
function readPhoto(file) {
  return new Promise(resolve => {
    const done = (blob, type, name) => { const r = new FileReader(); r.onload = () => resolve({name, type, data: String(r.result).split(',')[1], url: URL.createObjectURL(blob)}); r.readAsDataURL(blob); };
    const img = new Image(), src = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => done(b, 'image/jpeg', file.name.replace(/\.\w+$/, '') + '.jpg'), 'image/jpeg', 0.85);
    };
    img.onerror = () => done(file, file.type || 'image/jpeg', file.name);   // e.g. HEIC on browsers that can't preview it: send as is
    img.src = src;
  });
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'photos') return;
  for (const f of [...e.target.files]) { if (photos.length >= D.inquiry.maxPhotos) break; const p = await readPhoto(f); if (p.data.length * 0.75 <= 5 * 1024 * 1024) photos.push(p); }
  e.target.value = ''; renderThumbs();
});
// Turnstile spam check: on the first page (for the email), and on the last page only if saving the email failed
const tsWidgets = {}, tsQueue = []; let tsScriptAdded = false;
function loadTurnstile(sel, set) {
  if (!D.inquiry.turnstileSiteKey || tsWidgets[sel] !== undefined) return;
  tsWidgets[sel] = null;
  const draw = () => { tsWidgets[sel] = window.turnstile.render(sel, {sitekey: D.inquiry.turnstileSiteKey, callback: set, 'expired-callback': () => set(''),
    ...(sel === '#tsLead' ? {appearance: 'interaction-only'} : {})}); };   // the optional email box: only shows if a click is needed
  // (check .render: an element with id="turnstile" would also show up as window.turnstile)
  if (window.turnstile?.render) return draw();
  tsQueue.push(draw);
  if (tsScriptAdded) return; tsScriptAdded = true;
  window.onTurnstileLoad = () => tsQueue.splice(0).forEach(f => f());
  const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit'; sc.async = true; document.head.appendChild(sc);
}
const resetTurnstile = sel => { if (window.turnstile?.reset && tsWidgets[sel]) window.turnstile.reset(tsWidgets[sel]); };
// ---- Pages ----
function showView(v) {
  view = v; $('#proFields').hidden = !isPro();
  $('#viewEstimate').hidden = v !== 'cake'; $('#viewDetails').hidden = v !== 'details';
  $('#details').hidden = !(direct || emailMode);   // Fillout mode: the bar button opens the Fillout form instead
  render(); window.scrollTo(0, 0);
}
// The inquiry form gets its own address (/inquire), so it reads as its own page and shows up on its own in analytics
function go(v) { history.pushState({view: v}, '', (v === 'details' ? 'inquire' : './') + location.search); showView(v); }
// Bottom bar on the first page: check the questions, then the inquiry page
function goNext() {
  document.querySelectorAll('.bad').forEach(x => x.classList.remove('bad'));
  const need = [['eventType', !st.eventType], ['role', !st.role], ['date', !dateTouched], ['size', !st.size], ['styleBtn', st.style === null]].filter(x => x[1]).map(x => x[0]);
  if (need.length) {
    need.forEach(k => $('#' + k).classList.add('bad'));
    $('#' + need[0]).scrollIntoView({behavior: 'smooth', block: 'center'});
    $('#dateErr').hidden = !need.includes('date');
    return;
  }
  goDetails();
}
// The bar button in email mode: take them to whatever is next (a missing cake answer, how to start, the flowers,
// then the name + email box), so a tap always does something
function guideToNext() {
  document.querySelectorAll('.bad').forEach(x => x.classList.remove('bad'));
  if (pathsOn && !cakeDone) {
    const need = [['eventType', !st.eventType], ['role', !st.role], ['date', !st.date], ['size', !st.size], ['styleBtn', st.style === null], ['budget', !st.budget]].filter(x => x[1]).map(x => x[0]);
    need.forEach(k => $('#' + k).classList.add('bad')); $('#dateErr').hidden = !need.includes('date');
    if (need.length) { $('#' + need[0]).scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  }
  if (pathsOn && !st.path) { $('#pathCard').scrollIntoView({behavior: 'smooth', block: 'start'}); return; }
  const pkgNow = pathsOn && st.path === 'package' && D.packages.find(x => x.name === $('.pkgname')?.textContent);
  if ((pathsOn && st.path === 'build' && !stems()) || (pkgNow && !st.later && !pkgComplete(pkgNow))) { $('#pickCard').scrollIntoView({behavior: 'smooth', block: 'start'}); return; }
  openEmailBox();
}
function openEmailBox() {
  const box = $('#emailMe'); if (box.hidden) return;
  box.scrollIntoView({behavior: 'smooth', block: 'center'});
  const first = ['#leadFirst', '#leadLast', '#leadEmail'].map(x => $(x)).find(x => !x.value.trim());
  if (first) setTimeout(() => first.focus({preventScroll: true}), 400);
}
// Optional "Email me this estimate": saves a Price Estimator Leads row (the Airtable automation emails the copy)
// Same rule as the Worker: names go into an email sent from Kelsie's Gmail, so no links or odd characters
const okName = v => /^[\p{L}\p{M}][\p{L}\p{M}'’ .-]{0,39}$/u.test(v) && !/(https?|www\.|\.(com|net|org|co|io|ru|xyz))/i.test(v);
function emailMe() {
  const email = $('#leadEmail').value.trim(), first = $('#leadFirst').value.trim(), last = $('#leadLast').value.trim(), err = $('#leadErr');
  err.hidden = true; $('#leadOk').hidden = true;
  ['#leadFirst', '#leadLast', '#leadEmail'].forEach(x => $(x).classList.remove('bad'));
  const bad = [!okName(first) && '#leadFirst', !okName(last) && '#leadLast', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && '#leadEmail'].filter(Boolean);
  if (bad.length) { bad.forEach(x => $(x).classList.add('bad')); err.textContent = bad.length === 1 && bad[0] === '#leadEmail' ? (t('emailInvalid') || t('missing')) : (first && last && bad.every(x => x !== '#leadEmail') ? t('nameInvalid') : t('missing')); err.hidden = false; return; }
  // The flowers: every slot of the package filled, or at least one flower when building from scratch
  const pkgNow = pathsOn && st.path === 'package' && D.packages.find(x => x.name === $('.pkgname')?.textContent);
  if ((st.path === 'build' && !stems()) || (pkgNow && !st.later && !pkgComplete(pkgNow))) {
    err.textContent = t(st.path === 'build' ? 'pickNeedFlowers' : 'pickIncomplete'); err.hidden = false;
    $('#pickCard').scrollIntoView({behavior: 'smooth', block: 'start'}); return;
  }
  // Email mode: this is their inquiry, so the event date is required
  if (emailMode && !dateTouched) { $('#date').classList.add('bad'); $('#dateErr').hidden = false; err.textContent = t('missing'); err.hidden = false;
    $('#date').scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  if (D.inquiry.turnstileSiteKey && !tsLeadToken) { err.textContent = t('verifyHuman') || t('missing'); err.hidden = false; return; }
  submitLead(email, first, last);
}
async function submitLead(email, first, last) {
  const err = $('#leadErr'), btn = $('#emailMeBtn');
  const name = $('.pkgname')?.textContent || '', pkg = D.packages.find(x => x.name === name);
  btn.disabled = true; btn.textContent = t('sending');
  try {
    const res = await fetch('/api/lead', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
      email, first, last, phone: val('leadPhone'), notes: val('leadNotes'), turnstile: tsLeadToken, clientType: role()?.clientType, eventType: st.eventType, eventOther: st.eventType === 'Other' ? val('eventOther') : '',
      eventDate: st.date, size: st.size, style: st.style || '', budget: st.path === 'build' ? '' : st.budget,
      packageName: st.path === 'build' ? '' : name, estimate: st.path === 'build' ? buildTotalNow : pkg ? priceFor({price: pkg.price + (pathsOn ? upgradesTotal() : 0)}) : 0,
      path: pathsOn ? st.path : '', picks: livePicks(), later: pathsOn && st.path === 'package' && st.later, pro: isPro(),
      utmSource: new URLSearchParams(location.search).get('utm_source') || ''})});
    const out = await res.json().catch(() => ({}));
    if (res.status === 403) throw new Error('spam');
    if (out.error === 'name') throw new Error('name');
    leadToken = out.lead || '';   // if saving failed on our side, they still see the estimate; the last page asks for the spam check instead
  } catch (e) {
    btn.disabled = false; btn.textContent = t('emailMeButton');
    if (String(e.message) === 'name') { err.textContent = t('nameInvalid'); err.hidden = false; return; }
    if (String(e.message) === 'spam') { err.textContent = t('sendError'); err.hidden = false; resetTurnstile('#tsLead'); tsLeadToken = ''; return; }
  }
  leadEmail = email; leadFirst = first; leadLast = last;
  if (!val('email') || val('email') === leadEmail) $('#email').value = email;
  if (!val('first')) $('#first').value = first;   // the inquiry form starts with what they typed here
  if (!val('last')) $('#last').value = last;
  if (!val('phone') && val('leadPhone')) $('#phone').value = val('leadPhone');
  btn.textContent = t('emailMeButton'); btn.disabled = true;   // one copy per visit
  $('#leadOk').textContent = t('emailMeDone'); $('#leadOk').hidden = false; btn.hidden = true; $('#t-emailNote').hidden = true; $('#t-leadConsent').hidden = true;
  if (emailMode) { $('#readyBook').hidden = false; $('#readyDlg').showModal(); track('estimator_ready_popup'); }   // step 2 (optional): the full inquiry form, as a pop-up and in the card
  track('estimator_lead');
  render();   // the Fillout link picks up their email
}
function goDetails() {
  go('details');
  if ((direct || emailMode) && !leadToken) loadTurnstile('#tsInquiry', tok => { tsToken = tok; });
  track('estimator_details_view');
}
// Opening or tapping the date field counts as confirming it, so a real date that matches the suggested Saturday still works
addEventListener('popstate', e => { showView(e.state?.view || 'cake'); });
function renderSummary() {
  const name = $('.pkgname')?.textContent || '', pkg = D.packages.find(x => x.name === name);
  const dateLong = new Date(st.date + 'T12:00:00').toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
  const rows = [
    ['sumRole', roleLabel(role())], ['sumEvent', st.eventType === 'Other' ? val('eventOther') || 'Other' : st.eventType], ['sumDate', dateLong], ['sumSize', st.size],
    ['sumStyle', `<img src="photos/${st.style ? slug(st.style) : 'not-sure-yet'}.jpg" alt="">${esc(st.style || t('styleNotSure'))}`, true],
    ['sumBudget', st.budget], ['sumPackage', pkg ? `${esc(pkg.name)} · ${esc(priceText(priceFor(pkg)))}${isPro() ? ' · ' + esc(t('tagPro')) : ''}` : '', true],
  ].filter(r => r[1]);
  $('#summary').innerHTML = rows.map(([k, v, html]) => `<dt>${esc(t(k))}</dt><dd>${html ? v : esc(v)}</dd>`).join('');
  $('#editAnswers').textContent = t('editAnswers');
}

async function submitInquiry() {
  const req = {first: val('first'), last: val('last'), email: val('email'), phone: val('phone'), referral: val('referral')};
  const bad = Object.keys(req).filter(k => !req[k]);
  if (req.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.email)) bad.push('email');
  document.querySelectorAll('.bad').forEach(x => x.classList.remove('bad'));
  bad.forEach(k => $('#' + k).classList.add('bad'));
  if (!$('#allergen').checked) { bad.push('allergen'); $('[data-f=allergen]').classList.add('bad'); }
  if (isPro()) {
    ['bizCity', 'bizState'].forEach(k => { if (!val(k)) { bad.push(k); $('#' + k).classList.add('bad'); } });
    if (val('bizState') === 'FL' && !document.querySelector('[name=resale]:checked')) { bad.push('resale'); $('.radios').classList.add('bad'); }
  }
  const err = $('#formErr');
  if (bad.length) { err.textContent = t('missing'); err.hidden = false; (document.querySelector('.bad') || $('#details')).scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  if (D.inquiry.turnstileSiteKey && !leadToken && !tsToken) { err.textContent = t('verifyHuman') || t('missing'); err.hidden = false; $('#tsInquiry').scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  const name = $('.pkgname')?.textContent || '', pkg = D.packages.find(x => x.name === name), r = role();
  const cta = $('#barCta'); cta.textContent = t('sending'); cta.setAttribute('aria-disabled', 'true'); err.hidden = true;
  const sb = $('#submitBtn'); sb.textContent = t('sending'); sb.disabled = true;
  try {
    const res = await fetch('/api/inquiry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
      ...req, role: st.role, eventType: st.eventType, eventOther: st.eventType === 'Other' ? val('eventOther') : '', size: st.size, eventDate: st.date, pronouns: val('pronouns'), vision: val('vision'), style: st.style || '', budget: st.budget, palette: val('palette'),
      clientType: r.clientType, roleLabel: roleLabel(r), packageId: st.path === 'build' ? '' : pkg?.id || '', packageName: st.path === 'build' ? '' : name,
      estimate: st.path === 'build' ? buildTotalNow : pkg ? priceFor({price: pkg.price + (pathsOn && st.path === 'package' ? upgradesTotal() : 0)}) : 0,
      path: pathsOn ? st.path : '', picks: livePicks(), later: pathsOn && st.path === 'package' && st.later, pro: isPro(),
      utmSource: new URLSearchParams(location.search).get('utm_source') || '', allergen: true, lead: leadToken,
      ...(isPro() ? {bizLink: val('bizLink'), bizCity: val('bizCity'), bizState: val('bizState'),
        resale: val('bizState') === 'FL' ? (document.querySelector('[name=resale]:checked')?.value || '') : '',
        resaleFile: val('bizState') === 'FL' && document.querySelector('[name=resale]:checked')?.value === 'Yes' ? resaleFile : null} : {}), turnstile: tsToken,
      photos: photos.map(({name, type, data}) => ({name, type, data}))})});
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || res.status);
    track('estimator_submit', {package: name, pricing: isPro() ? 'pro' : 'standard', photos: photos.length});
    // Next: the "hold your date" page with the retainer (data.json booking.url). Without it, your thank-you page on
    // kelsiecakes.com (data.json "thanksUrl"); the built-in message shows if neither can open
    const bookUrl = D.booking?.url ? `book.html?${new URLSearchParams({name: req.first, date: st.date, pkg: st.path === 'build' ? '' : name, from: 'inquiry'})}` : '';
    if (bookUrl) { location.href = bookUrl; return; }
    if (D.thanksUrl) { try { (framed ? window.top : window).location.href = D.thanksUrl; } catch (e2) { try { window.open(D.thanksUrl, '_top'); } catch (e3) {} } }
    $('main').innerHTML = `<section class="thanks"><h2>${esc(t('thanksHeading'))}</h2><p>${esc(t('thanksText'))}</p><p>${esc(t('thanksSignoff'))}</p></section>`;
    document.querySelector('.bar').remove(); document.body.style.paddingBottom = '0'; window.scrollTo(0, 0);
  } catch (e2) {
    err.textContent = t('sendError'); err.hidden = false; render(); sb.textContent = t('barSend'); sb.disabled = false;
    resetTurnstile('#tsInquiry'); tsToken = '';
  }
}

Promise.all(['data.json', 'copy.json'].map(f => fetch(f).then(r => r.json()))).then(([d, copy]) => {
  D = d; T = copy; if (DEMO) d.inquiry.turnstileSiteKey = ''; else loadGtm(d.gtmId); Object.assign(LIM, d.buildLimits || {});
  { const x = new Date(); $('#date').min = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
  FL = Object.fromEntries((d.flowers || []).map(x => [x.id, x]));
  direct = d.inquiry.mode === 'direct' || new URLSearchParams(location.search).has('direct');
  emailMode = !direct && d.inquiry.mode === 'email';   // no inquiry form: the name + email box is the inquiry
  renderStatic();

  // ?for=couple|family|baker|vendor preselects the role (links from emails, trade pages)
  const f = new URLSearchParams(location.search).get('for');
  if (D.roles.some(r => r.key === f)) { st.role = f; $('#role').value = f; }
  // The quiz (and any link) can also fill in the occasion and budget: ?occasion=Wedding&budget=$500-$1,000
  const q = new URLSearchParams(location.search), occ = q.get('occasion'), bud = q.get('budget');
  if (D.eventTypes.includes(occ)) { st.eventType = occ; $('#eventType').value = occ; renderRoles(); }
  if (D.budgets.includes(bud)) { st.budget = bud; $('#budget').value = bud; }
  // ...and the date, cake size and style (?date=2027-05-01&size=3 tiers&style=Cascading; style=notsure for "Not sure yet")
  const qd = q.get('date'), qs = q.get('size'), qy = q.get('style');
  if (/^\d{4}-\d{2}-\d{2}$/.test(qd || '')) { st.date = qd; $('#date').value = qd; dateTouched = true; }
  if (D.tierOptions.includes(qs)) { st.size = qs; $('#size').value = qs; }
  if (qy === 'notsure') st.style = ''; else if (D.styles.includes(qy)) st.style = qy;
  // ?path=package|build skips the first choice; links that already carry answers (the quiz) start on packages
  // The two ways in (data.json estimatorPaths, or ?paths=1 to preview); off = packages only, as before
  pathsOn = !!D.estimatorPaths || q.get('paths') === '1';
  if (pathsOn) $('#sendCard').append($('#emailMe'), $('#readyBook'));   // the name + email box comes after the flowers
  const qp = q.get('path'); st.path = !pathsOn ? 'package' : ['package', 'build'].includes(qp) ? qp : (occ || bud || qs || qy) ? 'package' : '';
  render();
  history.replaceState({view: 'cake'}, '', location.pathname.endsWith('/inquire') ? './' + location.search : location.href); showView('cake');   // a reloaded /inquire starts over (its answers aren't kept) track('estimator_view');
  loadTurnstile('#tsLead', tok => { tsLeadToken = tok; });
  if (DEMO) applyDemo(DEMO);
});
function applyDemo(k) {
  if (k === 'start') return;
  const set = (id, v) => { $('#' + id).value = v; };
  const d = new Date(); d.setMonth(d.getMonth() + 6); d.setDate(d.getDate() + (6 - d.getDay()));   // a Saturday about 6 months out
  st.eventType = 'Wedding'; set('eventType', 'Wedding'); renderRoles(); st.role = 'couple'; set('role', 'couple');
  st.date = d.toISOString().slice(0, 10); set('date', st.date); dateTouched = true;
  st.size = '3 tiers'; set('size', st.size); st.style = 'Cascading'; st.budget = '$1,000-$1,500'; set('budget', st.budget);
  const show = sel => setTimeout(() => $(sel)?.scrollIntoView({block: 'start'}), 400);   // open each preview at the part it's about
  if (k === 'cake') { render(); show('#pathCard'); return; }
  const byRole = r => (D.flowers || []).filter(f => f.role === r);
  if (k === 'build') {
    st.path = 'build'; [['statement', 2], ['supporting', 4], ['filler', 3]].forEach(([r, n]) => { const f = byRole(r)[0]; if (f) picks[f.id] = n; });
    render(); picksChanged(); show('#pickCard'); return;
  }
  st.path = 'package'; render();
  const p = D.packages.find(x => x.name === lastPkgName);
  if (p) { const sl = slotsFor(p); ROLES3.forEach(r => { const fs = byRole(r).slice(0, 2), n = sl[r] || 0; if (fs[0]) picks[fs[0].id] = Math.ceil(n / 2); if (fs[1] && n > 1) picks[fs[1].id] = Math.floor(n / 2); }); }
  render(); picksChanged();
  if (k === 'package') { show('#estimateCard'); return; }
  set('leadFirst', 'Jess'); set('leadLast', 'Rivera'); set('leadEmail', 'jess@example.com'); set('leadPhone', '(813) 555-0100');
  emailMe(); if (k === 'sent') show('#sendCard');
  if (k === 'inquire') setTimeout(() => { $('#readyDlg').close(); goDetails(); set('vision', 'Soft blush garden roses with a little gold'); }, 300);
}
