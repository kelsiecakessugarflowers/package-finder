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
  const fromInquiry = q.get('from') === 'inquiry';
  const photos = Array.isArray(T.bookPhotos) ? T.bookPhotos : [];
  // What happens next: steps 1 and 2 show as done only when they've just sent the inquiry; step 3 is always "you are here"
  const steps = (Array.isArray(T.bookSteps) ? T.bookSteps : []).map((st, i) => {
    const cls = i < 2 && fromInquiry ? 'done' : i === 2 ? 'here' : 'next';
    return `<li class="${cls}"><div class="rail"><span class="dot">${cls === 'done' ? '✓' : i + 1}</span><span class="line"></span></div>
      <div><b>${esc(st.title)}</b>${cls === 'here' ? `<span class="pill">${esc(t('bookYouAreHere'))}</span>` : ''}<p>${esc(st.text)}</p></div></li>`;
  }).join('');
  document.getElementById('main').innerHTML = `
    ${fromInquiry ? `<p class="thanks">✓ ${esc(t('bookThanks', v))}</p>` : ''}
    <section class="card">
      <div><h1>${esc(t('bookHeading'))}</h1>${name ? `<p class="hello">${esc(t('bookHello', v))}</p>` : ''}</div>
      <p>${esc(t(tooSoon ? 'bookTooSoon' : 'bookText', v))}</p>
      ${date || pkg || canPay ? `<dl>${date ? `<dt>${esc(t('bookDateLabel'))}</dt><dd>${esc(dateLong)}</dd>` : ''}${pkg ? `<dt>${esc(t('bookPackageLabel'))}</dt><dd>${esc(pkg)}</dd>` : ''}${canPay ? `<dt>${esc(t('bookRetainerLabel'))}</dt><dd>${esc(money)}</dd>` : ''}</dl>` : ''}
      ${canPay ? `<a class="pay" href="${esc(B.url)}" target="_blank" rel="noopener" id="payBtn">${esc(t('bookButton', v))}</a>
        <p class="agree">${esc(t('bookAgree')).replace('{terms}', terms)}</p>
        <p class="small">${esc(t('bookNotYet'))}</p>`
      : `<a class="pay" href="${esc(D.callUrl)}" target="_blank" rel="noopener">${esc(t('bookCall'))}</a>
        ${D.shopUrl && t('bookShopSoon') ? `<a class="pay alt" href="${esc(D.shopUrl)}" target="_blank" rel="noopener">${esc(t('bookShopSoon'))}</a>` : ''}`}
    </section>
    ${photos.length ? `<div class="showwrap"><div class="show">${photos.map((ph, i) => `<img src="${esc(ph.src)}" alt="${esc(ph.alt || '')}"${i ? ' loading="lazy"' : ''} class="${i ? '' : 'on'}">`).join('')}</div>
        ${photos.length > 1 ? `<div class="dots" aria-hidden="true">${photos.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>` : ''}</div>` : ''}
    ${steps ? `<section class="steps"><h2>${esc(t('bookStepsHeading'))}</h2><ol>${steps}</ol></section>` : ''}
    <section class="call">
      <div class="callrow"><img src="photos/book/kelsie-portrait.webp" alt="Kelsie" loading="lazy"><p>${esc(t('bookCallText'))}</p></div>
      ${canPay ? `<a class="pay alt" href="${esc(D.callUrl)}" target="_blank" rel="noopener">${esc(t('bookCall'))}</a>` : ''}
      <p class="sign">${esc(t('bookSignoff'))}</p>
    </section>
    <p class="again"><a href="./" onclick="try{sessionStorage.removeItem('pfState')}catch(e){}">${esc(t('bookStartOver'))}</a></p>`;
  // What happens next: each step fades in as it scrolls into view (not for people who ask for less motion)
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const lis = [...document.querySelectorAll('.steps li')];
    lis.forEach((li, i) => { li.classList.add('fade'); li.style.transitionDelay = (i % 2) * 80 + 'ms'; });
    const reveal = () => lis.forEach(li => { if (li.getBoundingClientRect().top < innerHeight * .9) li.classList.add('in'); });   // also catches steps scrolled past quickly
    addEventListener('scroll', reveal, {passive: true}); reveal();
  }
  // Slow crossfade through the photos (5 seconds each); stays on the first one for people who ask for less motion
  const imgs = [...document.querySelectorAll('.show img')], dots = [...document.querySelectorAll('.dots span')];
  if (imgs.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let n = 0;
    setInterval(() => { imgs[n].classList.remove('on'); dots[n]?.classList.remove('on'); n = (n + 1) % imgs.length; imgs[n].classList.add('on'); dots[n]?.classList.add('on'); }, 5000);
  }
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
