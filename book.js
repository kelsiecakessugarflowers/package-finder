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
    </section>`;
  document.getElementById('footer').innerHTML = `<img src="logo-alt.svg" alt="Sugar Flowers by Kelsie Cakes">© ${new Date().getFullYear()} ${esc(D.legal.owner)} · <a href="${esc(D.legal.termsUrl)}">${esc(t('footerTerms'))}</a> · <a href="${esc(D.legal.privacyUrl)}">${esc(t('footerPrivacy'))}</a>`;
  if (D.gtmId) { window.dataLayer = window.dataLayer || []; dataLayer.push({event: 'booking_view', can_pay: canPay});
    document.getElementById('payBtn')?.addEventListener('click', () => dataLayer.push({event: 'booking_pay_click'})); }
});
