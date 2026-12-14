// "Hold your date" page (book.html). Kept as its own file: the live site strips scripts written inside the page.
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
Promise.all(['data.json', 'copy.json'].map(f => fetch(f).then(r => r.json()))).then(([D, T]) => {
  const t = (k, v = {}) => String(T[k] ?? '').replace(/\{(\w+)\}/g, (m, x) => v[x] ?? m);
  const B = D.booking || {}, q = new URLSearchParams(location.search);
  const name = (q.get('name') || '').trim().slice(0, 40).replace(/[^\p{L}\p{M}'’ .-]/gu, ''), pkg = (q.get('pkg') || '').slice(0, 60);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : '';
  const days = date ? Math.round((new Date(date + 'T12:00:00') - new Date()) / 864e5) : null;
  const money = `$${B.retainer || 150}`, v = {name, retainer: money};
  // Too soon (under booking.minDays, 30 by default): a call first instead of paying
  const tooSoon = days !== null && days < (B.minDays || 30), canPay = !!B.url && !tooSoon;
  const dateLong = date ? new Date(date + 'T12:00:00').toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'}) : '';
  const terms = `<a href="${esc(D.legal.termsUrl)}" target="_blank" rel="noopener">${esc(t('bookTermsLink'))}</a>`;
  document.getElementById('main').innerHTML = `
    ${q.get('from') === 'inquiry' ? `<p class="thanks">${esc(t('bookThanks', v))}</p>` : ''}
    <section>
      <h1>${esc(t('bookHeading'))}</h1>
      ${name ? `<p class="hello">${esc(t('bookHello', v))}</p>` : ''}
      <p>${esc(t(tooSoon ? 'bookTooSoon' : 'bookText', v))}</p>
      ${date || pkg ? `<dl>${date ? `<dt>${esc(t('bookDateLabel'))}</dt><dd>${esc(dateLong)}</dd>` : ''}${pkg ? `<dt>${esc(t('bookPackageLabel'))}</dt><dd>${esc(pkg)}</dd>` : ''}${canPay ? `<dt>${esc(t('bookRetainerLabel'))}</dt><dd>${esc(money)}</dd>` : ''}</dl>` : ''}
      ${canPay ? `<a class="pay" href="${esc(B.url)}" target="_blank" rel="noopener" id="payBtn">${esc(t('bookButton', v))}</a>
        <p class="agree">${esc(t('bookAgree')).replace('{terms}', terms)}</p>
        <p class="small">${esc(t('bookNotYet'))}</p>`
      : `<a class="pay" href="${esc(D.callUrl)}" target="_blank" rel="noopener">${esc(t('bookCall'))}</a>`}
      <p class="sign">${esc(t('bookSignoff'))}</p>
    </section>
    <p class="again"><a href="./">${esc(t('bookStartOver'))}</a></p>`;   // back to a fresh estimate
  document.getElementById('footer').innerHTML = `<img src="logo-alt.svg" alt="Sugar Flowers by Kelsie Cakes">© ${new Date().getFullYear()} ${esc(D.legal.owner)} · <a href="${esc(D.legal.termsUrl)}">${esc(t('footerTerms'))}</a> · <a href="${esc(D.legal.privacyUrl)}">${esc(t('footerPrivacy'))}</a>`;
  if (D.gtmId) { window.dataLayer = window.dataLayer || []; dataLayer.push({event: 'booking_view', can_pay: canPay});
    document.getElementById('payBtn')?.addEventListener('click', () => dataLayer.push({event: 'booking_pay_click'})); }
});

// A little confetti in the brand colors when someone lands here right after sending their inquiry
// (skipped for people who ask their device for less motion)
(function confetti() {
  if (new URLSearchParams(location.search).get('from') !== 'inquiry' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'), x = c.getContext('2d'), dpr = devicePixelRatio || 1;
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50';
  document.body.appendChild(c);
  const W = c.width = innerWidth * dpr, H = c.height = innerHeight * dpr;
  const colors = ['#492C38', '#6B4A5E', '#9F748A', '#efe5ea', '#EFC866', '#819379', '#E8F0F1'];
  const bits = Array.from({length: 140}, () => ({
    x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 14 * dpr, vy: (-Math.random() * 13 - 4) * dpr,
    w: (5 + Math.random() * 6) * dpr, h: (8 + Math.random() * 8) * dpr, r: Math.random() * 6, vr: (Math.random() - .5) * .3,
    col: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < .3,
  }));
  const start = performance.now();
  (function frame(now) {
    const t = now - start; x.clearRect(0, 0, W, H); x.globalAlpha = Math.max(0, Math.min(1, (3200 - t) / 800));
    for (const b of bits) {
      b.vy += .32 * dpr; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.fillStyle = b.col;
      if (b.round) { x.beginPath(); x.arc(0, 0, b.w / 2, 0, 7); x.fill(); } else x.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2)) + 2);
      x.restore();
    }
    if (t < 3200) requestAnimationFrame(frame); else c.remove();
  })(start);
})();
