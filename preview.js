// Preview board (preview.html). Kept as its own file: the live site strips scripts written inside a page.
const d = new Date(); d.setMonth(d.getMonth() + 6); d.setDate(d.getDate() + (6 - d.getDay()));
const later = d.toISOString().slice(0, 10);
const soon = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
const FRAMES = [
  ['Start', 'Nothing answered yet', './?demo=start'],
  ['Cake answered', 'How would you like to start?', './?demo=cake'],
  ['Select a package', 'Flowers filled in', './?demo=package'],
  ['Build from scratch', '3 flowers picked', './?demo=build'],
  ['Estimate sent', 'Ready to book pop-up', './?demo=sent'],
  ['Inquiry form', '/inquire (inquire.html)', 'inquire?demo=1'],
  ['Hold your date', 'Right after the inquiry', `book?name=Jess&date=${later}&pkg=The%20Florian&from=inquiry`],
  ['Hold your date', 'A link you send by hand', `book?name=Jess&date=${later}`],
  ['Hold your date', 'Date too soon to pay', `book?name=Jess&date=${soon}`],
  ['Packages', 'See all packages pop-up page', 'packages.html'],
];
let width = 390;
function draw() {
  const h = width === 390 ? 844 : width === 820 ? 1000 : 800;
  document.getElementById('grid').innerHTML = FRAMES.map(([title, note, src]) => `
    <figure><figcaption><span>${title} <small>${note}</small></span><a href="${src}" target="_blank" rel="noopener">Open ↗</a></figcaption>
    <iframe src="${src}" width="${width}" height="${h}" loading="lazy" title="${title}: ${note}"></iframe></figure>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-w]');
  if (b) { width = Number(b.dataset.w); document.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); draw(); }
  if (e.target.id === 'reload') draw();
});
draw();
