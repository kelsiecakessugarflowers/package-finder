// Pulls the live packages (public fields only) from Airtable into data.json.
// Run from the "Sync packages from Airtable" button in the Actions tab.
// Needs repo secret AIRTABLE_TOKEN (data.records:read on the Custom Orders base).
// Only package names, prices, tiers, flower counts, guide lines (Best for, Vibe, Fits) and tags are written here. No costs or formulas.
import {readFile, writeFile, mkdir, readdir, unlink, access} from 'node:fs/promises';

const BASE = 'app93rZTtyXYVWYJr', PACKAGES = 'tblDlhafaXaGHWsmu';
const F = {live: 'fldDmax0tpPOgWcEb', name: 'fldfqTPF2rjvxyQfw', price: 'fldX8iYQU6OeZBohX', suitableFor: 'fldKW8qBqHmru1bzt',
  statement: 'fldTfHH1WsWRCIiIN', supporting: 'fldWYbNyoRVT0R0Vy', greenery: 'fldvFgKRSlRCPuSFX', tiers: 'fldIbdNHVSMBM6Mlk',
  guide: 'fldgq5IO10gegAWF7',   // packages guide text: "Best for: ..." and "Vibe: ..." lines are shown in the estimator
  tags: 'fld1KvvTsirU2mIRM'};   // Estimator Tags (Budget Friendly, Venue Preferred, ...)
const guideLine = (txt, label) => (String(txt || '').split('\n').find(l => l.toLowerCase().startsWith(label.toLowerCase() + ':')) || '').split(':').slice(1).join(':').trim();
// Trim stray spaces, line breaks and quote marks that sneak in when the secret is pasted
const token = String(process.env.AIRTABLE_TOKEN || '').trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '');
if (!token) { console.error('Set AIRTABLE_TOKEN'); process.exit(1); }

async function all(byId) {
  const out = []; let offset;
  do {
    const u = new URL(`https://api.airtable.com/v0/${BASE}/${PACKAGES}`);
    if (byId) u.searchParams.set('returnFieldsByFieldId', 'true');
    if (offset) u.searchParams.set('offset', offset);
    const r = await fetch(u, {headers: {Authorization: `Bearer ${token}`}});
    if (r.status === 401) throw new Error('Airtable did not accept AIRTABLE_TOKEN (401). Re-copy the whole token (it starts with "pat") into the repo secret.');
    if (r.status === 403 || r.status === 404) throw new Error(`Airtable said ${r.status}: the token needs the data.records:read scope and access to the Custom Orders base.`);
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    const j = await r.json(); out.push(...j.records); offset = j.offset;
  } while (offset);
  return out;
}

// Optional "Website Description" field, read by name (customer-facing blurb; falls back to Suitable For)
const desc = Object.fromEntries((await all(false)).map(r => [r.id, r.fields['Website Description'] || '']));
const packages = (await all(true)).filter(r => r.fields[F.live]).map(r => ({
  id: r.id,
  name: r.fields[F.name],   // numbers only: all the package wording lives in package-wording.json
  price: r.fields[F.price] || 0,
  tiers: (r.fields[F.tiers] || []).map(o => parseInt(String(o.name || o).match(/\d+/)?.[0])).filter(Boolean).sort((a, b) => a - b),
  statement: r.fields[F.statement] || '',
  supporting: r.fields[F.supporting] || '',
  greenery: r.fields[F.greenery] || '',
  tags: (r.fields[F.tags] || []).map(o => o.name || o),
})).filter(p => p.name).sort((a, b) => a.price - b.price);

// Premier / Luxe flower names (Product Pricing > "Premium Tier"), shown so visitors know what those add-ons mean.
// Names only: "Peony - large / closed" -> "peony (closed)", sizes dropped, duplicates merged.
const PRODUCTS = 'tblHUWmGBawkMuNwF';
async function productsByName() {
  const out = []; let offset;
  do {
    const u = new URL(`https://api.airtable.com/v0/${BASE}/${PRODUCTS}`);
    // name, Premium Tier, Package Role, labor time, material cost (those two only ever go to the private prices in Cloudflare), Active
    ['fldSPe33SoxtawPsm', 'fldDFjVlJw9WvdBMi', 'fldEVxWLuBrtjVBDj', 'fldranjCiPGH4Vz16', 'fldVJM3GSsouHKaWC', 'fldxM89g0pVHGp74e'].forEach(f => u.searchParams.append('fields[]', f));
    u.searchParams.set('returnFieldsByFieldId', 'true');
    if (offset) u.searchParams.set('offset', offset);
    const r = await fetch(u, {headers: {Authorization: `Bearer ${token}`}});
    if (!r.ok) { console.log('Flower tiers not synced:', r.status); return null; }
    const j = await r.json(); out.push(...j.records); offset = j.offset;
  } while (offset);
  return out;
}
const cleanFlower = n => { const [base, ...rest] = String(n).split(' - '); const q = rest.join(' ').split('/').map(x => x.trim().toLowerCase()).filter(x => x && !/^(x?small|medium|large|mini)$/.test(x));
  return base.trim().toLowerCase() + (q.length ? ` (${q.join(', ')})` : ''); };
const prods = await productsByName();
const flowerTiers = prods && {Premium: [], Luxe: []};
for (const r of prods || []) { const tier = r.fields.fldDFjVlJw9WvdBMi?.name || r.fields.fldDFjVlJw9WvdBMi, name = r.fields.fldSPe33SoxtawPsm; if (flowerTiers[tier] && name) { const n = cleanFlower(name); if (!flowerTiers[tier].includes(n)) flowerTiers[tier].push(n); } }

// Flowers for the estimator's pickers ("Select a package" / "Build from scratch").
// Public data.json gets names, roles and Premium/Luxe tiers only. Per-stem prices are worked out here with the
// quote builder's formula and saved in the Worker's private storage (Cloudflare KV), never in this public repo.
// The formula numbers (config) live there too: edit them in Cloudflare > Storage & Databases > KV >
// the SAVE_QUEUE namespace > key "private:flower-prices". This script reads them, updates the prices and saves it back.
const sel = v => (v && v.name) || v || '';
const SITE = process.env.SITE_URL || 'https://estimator.kelsiecakes.com', SYNC_KEY = process.env.PRICES_SYNC_KEY;
if (!SYNC_KEY) { console.error('Set PRICES_SYNC_KEY (GitHub > Settings > Secrets and variables > Actions)'); process.exit(1); }
// First run only: the prices were kept in this repo until Dec 2026. Start from that last copy (still in the public history).
const SEED_URL = 'https://raw.githubusercontent.com/kelsiecakessugarflowers/package-finder/1ecf98e7aa099f2a64b43d5a1e810a8a1891b703/private/flower-prices.json';
async function loadPrivate() {
  const r = await fetch(`${SITE}/api/admin/prices`, {headers: {Authorization: `Bearer ${SYNC_KEY}`}});
  if (r.ok) return r.json();
  if (r.status !== 404) throw new Error(`Private prices not read (${r.status}). Check PRICES_SYNC_KEY matches the Worker secret.`);
  console.log('No private prices saved yet: starting from the last copy that was in the repo');
  const seed = await fetch(SEED_URL); if (!seed.ok) throw new Error(`Seed copy not found (${seed.status})`);
  return seed.json();
}
async function savePrivate(priv) {
  const r = await fetch(`${SITE}/api/admin/prices`, {method: 'PUT', headers: {Authorization: `Bearer ${SYNC_KEY}`, 'Content-Type': 'application/json'}, body: JSON.stringify(priv)});
  if (!r.ok) throw new Error(`Private prices not saved (${r.status}): ${await r.text()}`);
}
const priv = await loadPrivate(), PC = priv.config;
const flowers = [], prices = {};
// Price groups (Product Pricing rows): role, Premium tier and the private per-stem price
const groups = {};
for (const r of prods || []) {
  const f = r.fields, role = String(sel(f.fldEVxWLuBrtjVBDj)).toLowerCase(), name = String(f.fldSPe33SoxtawPsm || '').trim(), tier = sel(f.fldDFjVlJw9WvdBMi);
  if (!name || !['statement', 'supporting', 'filler'].includes(role) || !f.fldxM89g0pVHGp74e) continue;   // unchecked Active = retired row
  groups[r.id] = {name, role, tier: ['Premium', 'Luxe'].includes(tier) ? tier : ''};
  prices[r.id] = Math.round((((f.fldranjCiPGH4Vz16 || 0) / 3600) * PC.laborRate + (f.fldVJM3GSsouHKaWC || 0)) * PC.markup * PC.customFee * 100) / 100;
}

// Customer-Facing Flowers: the names, example photos and "Pairs Well With" customers see.
// A flower shows when "Show in Estimator" is ticked and its Price Group is an Active pricing row.
// Photos are copied into photos/flowers/ (Airtable's own photo links expire after a few hours).
const CATALOG = 'tblnHukhHXUAQ2On5', C = {name: 'fldqJ4vEXRcTzrY1k', photos: 'fldVk2jhfL2ODZjLp', group: 'fldI4K3BKI4TbCdAJ',
  show: 'fld8qo9VR1jJw4JFx', sort: 'fldwvprKYHMEzUgqf', pairs: 'fldmEzUMiub6rFMOt', popular: 'fldqEnDEt0Sl73ZPe'};
async function catalogRecords() {
  const out = []; let offset;
  do {
    const u = new URL(`https://api.airtable.com/v0/${BASE}/${CATALOG}`);
    Object.values(C).forEach(f => u.searchParams.append('fields[]', f));
    u.searchParams.set('returnFieldsByFieldId', 'true');
    if (offset) u.searchParams.set('offset', offset);
    const r = await fetch(u, {headers: {Authorization: `Bearer ${token}`}});
    if (!r.ok) { console.log('Customer-Facing Flowers not read:', r.status); return null; }
    const j = await r.json(); out.push(...j.records); offset = j.offset;
  } while (offset);
  return out;
}
const PHOTO_DIR = 'photos/flowers';
await mkdir(PHOTO_DIR, {recursive: true});
const keepPhotos = new Set();
// Saved small (240px WebP, ~15 KB) so the flower list loads fast on phones. Needs sharp (the workflow installs it);
// without it the photo is saved as it comes from Airtable.
let sharp = null; try { sharp = (await import('sharp')).default; } catch (e) { console.log('sharp not installed: photos saved full size'); }
async function photoFor(att) {
  if (!att) return '';
  const ext = sharp ? 'webp' : /png/.test(att.type) ? 'png' : 'jpg', file = `${PHOTO_DIR}/${att.id}.${ext}`;
  keepPhotos.add(`${att.id}.${ext}`);
  try { await access(file); return file; } catch (e) {}
  const url = att.thumbnails?.large?.url || att.url;
  const r = await fetch(url); if (!r.ok) { console.log('Photo not copied:', att.filename, r.status); return ''; }
  const buf = Buffer.from(await r.arrayBuffer());
  await writeFile(file, sharp ? await sharp(buf).rotate().resize(240, 240, {fit: 'inside', withoutEnlargement: true}).webp({quality: 80}).toBuffer() : buf);
  return file;
}
// Public data.json only says how much a Premium flower adds; the Premium/Luxe names stay private
const UP = PC.premiumUpgrades || {Premium: 25, Luxe: 50};
const cat = await catalogRecords();
for (const r of cat || []) {
  const f = r.fields, g = (f[C.group] || [])[0], grp = groups[g], name = String(f[C.name] || '').trim();
  if (!f[C.show] || !grp || !name) continue;
  flowers.push({id: r.id, name, role: grp.role, group: g, ...(grp.tier ? {premium: UP[grp.tier] || 0} : {}),
    ...(Number.isFinite(f[C.sort]) ? {sort: f[C.sort]} : {}), ...(f[C.popular] ? {popular: true} : {}), photo: await photoFor((f[C.photos] || [])[0]), pairs: f[C.pairs] || []});
}
const shown = new Set(flowers.map(x => x.id));
for (const x of flowers) { x.pairs = x.pairs.filter(id => shown.has(id)); if (!x.pairs.length) delete x.pairs; if (!x.photo) delete x.photo; }
if (!flowers.length) {   // nothing ticked yet: keep using the pricing rows so the pickers aren't empty
  console.log('No Customer-Facing Flowers ticked "Show in Estimator" yet; using Product Pricing names');
  for (const [id, grp] of Object.entries(groups)) flowers.push({id, name: grp.name, role: grp.role, group: id, ...(grp.tier ? {premium: UP[grp.tier] || 0} : {})});
}
for (const file of await readdir(PHOTO_DIR)) if (!keepPhotos.has(file)) await unlink(`${PHOTO_DIR}/${file}`);   // photos no longer used
flowers.sort((a, b) => (a.sort ?? 1e9) - (b.sort ?? 1e9) || a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}));

const data = JSON.parse(await readFile('data.json', 'utf8'));   // keeps every other setting
data.packages = packages;
if (flowers.length) {
  data.flowers = flowers; priv.prices = prices;
}
await savePrivate(priv);   // saved even with no new prices, so the first run stores the starting copy
// Example names for the Premium description: one list (customers only ever see "Premium")
if (flowerTiers && (flowerTiers.Premium.length || flowerTiers.Luxe.length)) {
  const all = []; for (let i = 0; i < Math.max(flowerTiers.Premium.length, flowerTiers.Luxe.length); i++)
    for (const n of [flowerTiers.Luxe[i], flowerTiers.Premium[i]]) if (n && !all.includes(n)) all.push(n);
  data.flowerTiers = {Premium: all};
}
delete data.premiumUpgrades;
await writeFile('data.json', JSON.stringify(data, null, 1) + '\n');
console.log(`Synced ${packages.length} live packages, ${flowers.length} flowers`);
