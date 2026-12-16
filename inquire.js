// The inquiry form page (inquire.html, estimator.kelsiecakes.com/inquire). Kept as its own file: the live site strips
// scripts written inside a page.
// The estimator (app.js, goDetails) hands over everything it knows in this browser tab: sessionStorage "pfInquiry"
// (answers, flowers, estimate, name/email/phone/notes). Nothing is fetched from Airtable here. Opened without it,
// the page goes back to the estimator. ?demo=1 shows sample answers and sends nothing (used by preview.html).
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const money = n => '$' + Math.round(n).toLocaleString('en-US');
const val = id => ($('#' + id)?.value || '').trim();
const US_STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const DEMO = new URLSearchParams(location.search).has('demo');
let D, T, H, tsToken = '';
const photos = []; let resaleFile = null;

const occasion = () => ({'': 'event', Other: 'event'})[H.eventType || ''] ?? String(H.eventType).toLowerCase();
const t = (k, vars = {}) => { const ev = occasion(), all = {event: ev, Event: ev.charAt(0).toUpperCase() + ev.slice(1), ...vars};
  return String(T[k] ?? '').replace(/\{(\w+)\}/g, (_, v) => all[v] ?? ''); };
const track = (event, data = {}) => { if (!DEMO) (window.dataLayer = window.dataLayer || []).push({event, tool: 'price_estimator', ...data}); };

function sample() {   // preview mode
  const d = new Date(); d.setMonth(d.getMonth() + 6); d.setDate(d.getDate() + (6 - d.getDay()));
  const date = d.toISOString().slice(0, 10), long = d.toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
  return {eventType: 'Wedding', isPro: false,
    rows: [['sumRole', 'I’m getting married'], ['sumEvent', 'Wedding'], ['sumDate', long], ['sumSize', '3 tiers'], ['sumStyle', 'Cascading', 'photos/cascading.jpg'], ['sumBudget', '$1,000-$1,500'], ['sumPackage', 'The Florian']],
    quote: {name: 'The Florian', lines: ['3 Anemone', '3 Birds of Paradise', '6 Anthurium Lily', '6 Bromeliad', '7 Baby’s Breath', '7 Berry'], price: 1650},
    contact: {first: 'Jess', last: 'Rivera', email: 'jess@example.com', phone: '(813) 555-0100', vision: ''},
    payload: {role: 'couple', eventType: 'Wedding', size: '3 tiers', eventDate: date, style: 'Cascading', budget: '$1,000-$1,500', packageName: 'The Florian', estimate: 1650, path: 'package'},
    lead: ''};
}

Promise.all(['data.json', 'copy.json'].map(f => fetch(f).then(r => r.json()))).then(([d, copy]) => {
  D = d; T = copy;
  try { H = DEMO ? sample() : JSON.parse(sessionStorage.getItem('pfInquiry') || 'null'); } catch (e) {}
  if (!H) { location.replace('./?start=inquire'); return; }   // nothing handed over: start at the estimate
  if (DEMO) D.inquiry.turnstileSiteKey = '';
  else if (D.gtmId) { window.dataLayer = window.dataLayer || []; dataLayer.push({'gtm.start': Date.now(), event: 'gtm.js'});
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtm.js?id=' + D.gtmId; document.head.appendChild(s); }

  // Wording
  document.querySelectorAll('[id^="t-"]').forEach(el => { el.textContent = t(el.id.slice(2)); });
  $('#editAnswers').textContent = t('editAnswers');
  $('#retainerNote').textContent = t('noteRetainer'); $('#retainerNote').hidden = !t('noteRetainer');
  $('#photosHint').textContent = t('photosHint', {max: D.inquiry.maxPhotos});
  const opts = list => `<option value="">${esc(t('choose'))}</option>` + list.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  $('#referral').innerHTML = opts(D.inquiry.referralOptions);
  $('#bizState').innerHTML = opts([...US_STATES, t('outsideUS')]);
  $('#proFields').hidden = !H.isPro;
  $('#submitBtn').textContent = t('barSend');
  $('#footer').innerHTML = `<img src="logo-alt.svg" alt="Sugar Flowers by Kelsie Cakes">© ${new Date().getFullYear()} ${esc(D.legal.owner)} · <a href="${esc(D.legal.termsUrl)}">${esc(t('footerTerms'))}</a> · <a href="${esc(D.legal.privacyUrl)}">${esc(t('footerPrivacy'))}</a>`;

  // About your design: their answers, then the flowers and estimate
  // One list, no box inside the box: their answers, then the package, flowers, what's included and the estimate
  const q = H.quote || {}, extras = Array.isArray(T.estimateExtras) ? T.estimateExtras : [];
  const rows = (H.rows || []).filter(r => r[1] && !(r[0] === 'sumPackage'));
  // Selected Package: the name, then its flowers and what's included as a dash list
  const items = [...(q.lines || []), ...(q.name ? extras : [])].filter(Boolean);
  if (q.name) rows.push(['sumPackage', esc(q.name) + (items.length ? `<ul class="dash">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''), true]);
  if (q.price) rows.push(['sumEstimate', esc(money(q.price)), true, 'est']);
  $('#summary').innerHTML = rows.map(([k, v, html, cls]) => `<dt>${esc(t(k).replace(/:\s*$/, ''))}</dt><dd${cls ? ` class="${cls}"` : ''}>${html === true ? v : esc(v)}</dd>`).join('');
  $('#quoteSum').innerHTML = q.price && t('noteFinal') ? `<p class="qsfinal">${esc(t('noteFinal'))}</p>` : '';

  // What they already typed in the estimator
  const c = H.contact || {};
  [['first', c.first], ['last', c.last], ['email', c.email], ['phone', c.phone], ['vision', c.vision]].forEach(([id, v]) => { if (v && !val(id)) $('#' + id).value = v; });
  if (!H.lead) loadTurnstile('#tsInquiry', tok => { tsToken = tok; });
  progress(); track('estimator_details_view');
});

// Completion bar: this form's own required answers, then sending it
function progress() {
  const f = [val('first'), val('last'), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email')), val('phone'), val('referral'), $('#allergen').checked];
  const pct = Math.round(100 * f.filter(Boolean).length / (f.length + 1));
  $('#pfill').style.width = pct + '%'; $('#ptext').textContent = t('progressLabel', {n: pct}); $('#progress').setAttribute('aria-valuenow', pct);
}
['input', 'change'].forEach(ev => document.addEventListener(ev, e => {
  e.target.classList?.remove('bad'); if (e.target.id === 'allergen') $('[data-f=allergen]').classList.remove('bad');
  if (T) progress();
}));

// Business fields (bakers and vendors): Florida resale certificate
document.addEventListener('change', e => {
  if (e.target.id === 'bizState') $('#resaleBox').hidden = e.target.value !== 'FL';
  if (e.target.name === 'resale') { $('#resaleFileBox').hidden = e.target.value !== 'Yes'; $('.radios').classList.remove('bad'); }
  if (e.target.id === 'resaleFile' && e.target.files[0]) {
    const f = e.target.files[0];
    if (f.size > 5 * 1024 * 1024) { e.target.value = ''; resaleFile = null; return; }
    const r = new FileReader(); r.onload = () => { resaleFile = {name: f.name, type: f.type || 'application/pdf', data: String(r.result).split(',')[1]}; }; r.readAsDataURL(f);
  }
});

// Inspiration photos: shrunk in the browser (longest side 2000px, JPEG)
function readPhoto(file) {
  return new Promise(resolve => {
    const done = (blob, type, name) => { const r = new FileReader(); r.onload = () => resolve({name, type, data: String(r.result).split(',')[1], url: URL.createObjectURL(blob)}); r.readAsDataURL(blob); };
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob(b => done(b, 'image/jpeg', file.name.replace(/\.\w+$/, '') + '.jpg'), 'image/jpeg', 0.85);
    };
    img.onerror = () => done(file, file.type || 'image/jpeg', file.name);   // e.g. HEIC where the browser can't preview it: sent as is
    img.src = URL.createObjectURL(file);
  });
}
const renderThumbs = () => { $('#thumbs').innerHTML = photos.map((p, i) => `<span><img src="${p.url}" alt=""><button type="button" data-rm="${i}" aria-label="Remove photo">×</button></span>`).join(''); };
document.addEventListener('change', async e => {
  if (e.target.id !== 'photos') return;
  for (const f of [...e.target.files]) { if (photos.length >= D.inquiry.maxPhotos) break; const p = await readPhoto(f); if (p.data.length * 0.75 <= 5 * 1024 * 1024) photos.push(p); }
  e.target.value = ''; renderThumbs();
});
document.addEventListener('click', e => {
  const rm = e.target.closest('[data-rm]'); if (rm) { photos.splice(+rm.dataset.rm, 1); renderThumbs(); }
  if (e.target.closest('[data-cta=send]')) { e.preventDefault(); submit(); }
});

// Spam check, only when the estimate email wasn't sent first (that one already passed it)
const tsWidgets = {};
function loadTurnstile(sel, set) {
  if (!D.inquiry.turnstileSiteKey || tsWidgets[sel] !== undefined) return;
  tsWidgets[sel] = null;
  window.onTurnstileLoad = () => { tsWidgets[sel] = window.turnstile.render(sel, {sitekey: D.inquiry.turnstileSiteKey, callback: set, 'expired-callback': () => set('')}); };
  const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit'; sc.async = true; document.head.appendChild(sc);
}

async function submit() {
  const req = {first: val('first'), last: val('last'), email: val('email'), phone: val('phone'), referral: val('referral')};
  const bad = Object.keys(req).filter(k => !req[k]);
  if (req.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.email)) bad.push('email');
  document.querySelectorAll('.bad').forEach(x => x.classList.remove('bad'));
  bad.forEach(k => $('#' + k).classList.add('bad'));
  if (!$('#allergen').checked) { bad.push('allergen'); $('[data-f=allergen]').classList.add('bad'); }
  if (H.isPro) {
    ['bizCity', 'bizState'].forEach(k => { if (!val(k)) { bad.push(k); $('#' + k).classList.add('bad'); } });
    if (val('bizState') === 'FL' && !document.querySelector('[name=resale]:checked')) { bad.push('resale'); $('.radios').classList.add('bad'); }
  }
  const err = $('#formErr');
  if (bad.length) { err.textContent = t('missing'); err.hidden = false; (document.querySelector('.bad') || $('#details')).scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  if (D.inquiry.turnstileSiteKey && !H.lead && !tsToken) { err.textContent = t('verifyHuman') || t('missing'); err.hidden = false; $('#tsInquiry').scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  const btns = [$('#submitBtn')]; btns.forEach(b => { b.textContent = t('sending'); b.setAttribute('aria-disabled', 'true'); }); $('#submitBtn').disabled = true; err.hidden = true;
  try {
    const resale = document.querySelector('[name=resale]:checked')?.value || '';
    const body = {...(H.payload || {}), ...req, pronouns: val('pronouns'), palette: val('palette'), vision: val('vision'), allergen: true, lead: H.lead || '', turnstile: tsToken,
      ...(H.isPro ? {bizLink: val('bizLink'), bizCity: val('bizCity'), bizState: val('bizState'), resale: val('bizState') === 'FL' ? resale : '',
        resaleFile: val('bizState') === 'FL' && resale === 'Yes' ? resaleFile : null} : {}),
      photos: photos.map(({name, type, data}) => ({name, type, data}))};
    if (!DEMO) {
      const res = await fetch('/api/inquiry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const out = await res.json().catch(() => ({}));
      if (res.status === 403 && H.lead) {   // their estimate link was already used for an inquiry: ask for the spam check instead
        H.lead = ''; loadTurnstile('#tsInquiry', tok => { tsToken = tok; });
        err.textContent = t('verifyHuman') || t('missing'); err.hidden = false; btns.forEach(b => { b.textContent = t('barSend'); b.removeAttribute('aria-disabled'); }); $('#submitBtn').disabled = false;
        $('#tsInquiry').scrollIntoView({behavior: 'smooth', block: 'center'}); return;
      }
      if (!res.ok || !out.ok) throw new Error(out.error || res.status);
      try { sessionStorage.removeItem('pfState'); sessionStorage.removeItem('pfInquiry'); } catch (e) {}   // sent: a new estimate starts fresh
    }
    track('estimator_submit', {package: H.payload?.packageName || '', photos: photos.length});
    // Next: the "hold your date" page (data.json booking.url); without it, the thank-you page on kelsiecakes.com
    if (D.booking?.url) { location.href = `book?${new URLSearchParams({name: req.first, date: H.payload?.eventDate || '', pkg: H.payload?.packageName || '', from: 'inquiry'})}`; return; }
    if (D.thanksUrl) { location.href = D.thanksUrl; return; }
    $('main').innerHTML = `<section class="thanks"><h2>${esc(t('thanksHeading'))}</h2><p>${esc(t('thanksText'))}</p><p>${esc(t('thanksSignoff'))}</p></section>`;
    document.querySelector('.bar')?.remove();
  } catch (e2) {
    err.textContent = t('sendError'); err.hidden = false; btns.forEach(b => { b.textContent = t('barSend'); b.removeAttribute('aria-disabled'); }); $('#submitBtn').disabled = false;
    if (window.turnstile?.reset && tsWidgets['#tsInquiry']) window.turnstile.reset(tsWidgets['#tsInquiry']); tsToken = '';
  }
}
