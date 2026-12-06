/* reader.js — distraction-free continuous pdf.js viewer */
import { $, el, toast, busy, sheet, modal, saveBytes, kb, baseName, shareBlob } from './core.js';
import { icon } from './icons.js';
import { updateFile, delFile } from './db.js';
import { showView } from './app.js';

const V = {
  rec: null, doc: null, scale: 1, night: false,
  pages: [], io: null, renderGen: 0, current: 1, text: {},
};

export async function openReader(rec) {
  showView('reader');
  document.body.classList.remove('ui-hidden');
  $('#readerTitle').textContent = rec.name;
  $('#readerSub').textContent = 'Opening…';
  $('#pageWrap').innerHTML = '<div class="ph">Opening document…</div>';
  busy(true, 'Opening document…');
  try {
    V.doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(rec.bytes).slice(0) }).promise;
  } catch (e) {
    busy(false);
    const msg = e && e.name === 'PasswordException'
      ? 'This PDF is password protected. Use Tools → Unlock PDF.'
      : 'Cannot open: ' + e.message;
    $('#pageWrap').innerHTML = `<div class="ph" style="height:auto;padding:26px;text-align:center">${msg}</div>`;
    $('#readerSub').textContent = 'Error';
    return;
  }
  V.rec = rec;
  V.scale = Number(localStorage.getItem('zoom') || 1);
  V.night = localStorage.getItem('night') === '1';
  V.pages = new Array(V.doc.numPages).fill(null);
  V.text = {};
  buildShell();
  busy(false);
  $('#pageWrap').classList.toggle('night', V.night);
  paintNight();
  setCurrent(1);
  const start = Math.min(rec.page || 1, V.doc.numPages);
  setTimeout(() => jumpTo(start), 60);
  updateFile(rec.id, { openedAt: Date.now(), pages: V.doc.numPages }).catch(() => { });
}

function buildShell() {
  const wrap = $('#pageWrap');
  wrap.innerHTML = '';
  const gen = ++V.renderGen;
  for (let i = 1; i <= V.doc.numPages; i++) {
    const holder = el('div', 'pg-holder');
    holder.dataset.page = i;
    holder.innerHTML = `<div class="ph">Page ${i}</div>`;
    wrap.appendChild(holder);
  }
  V.io && V.io.disconnect();
  const visible = new Map();
  V.io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      const n = +e.target.dataset.page;
      if (!e.isIntersecting) { visible.delete(n); return; }
      visible.set(n, e.boundingClientRect.top);
      if (gen !== V.renderGen) return;
      renderPage(n, e.target, gen);
    });
    if (visible.size) {
      const best = [...visible.entries()].sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0];
      setCurrent(best[0]);
    }
  }, { rootMargin: '700px 0px', threshold: [0, 0.1, 0.5] });
  [...wrap.children].forEach(c => V.io.observe(c));
}

async function renderPage(n, holder, gen) {
  if (holder.dataset.done === '1' && holder.dataset.gen === String(gen)) return;
  try {
    const page = await V.doc.getPage(n);
    const baseW = page.getViewport({ scale: 1 }).width;
    const availW = ($('#pageWrap').clientWidth || window.innerWidth) - 20;
    const fit = Math.min(2.2, Math.max(0.25, availW / baseW));
    const vp = page.getViewport({ scale: V.scale * fit });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const c = document.createElement('canvas');
    c.className = 'pg';
    c.width = Math.ceil(vp.width * dpr);
    c.height = Math.ceil(vp.height * dpr);
    c.style.width = Math.ceil(vp.width) + 'px';
    c.style.height = Math.ceil(vp.height) + 'px';
    if (gen !== V.renderGen) return;
    holder.innerHTML = '';
    holder.appendChild(c);
    holder.dataset.done = '1';
    holder.dataset.gen = String(gen);
    await page.render({
      canvasContext: c.getContext('2d'),
      viewport: vp,
      ...(dpr !== 1 ? { transform: [dpr, 0, 0, dpr, 0, 0] } : {}),
    }).promise;
    if (V.pages[n - 1]) V.pages[n - 1].remove();
    V.pages[n - 1] = c;
  } catch (e) { console.warn('page render', n, e); }
}

function rerenderAll() {
  const wrap = $('#pageWrap');
  [...wrap.children].forEach(h => { h.dataset.done = '0'; h.innerHTML = `<div class="ph">Page ${h.dataset.page}</div>`; });
  buildShell();
}

function setCurrent(n) {
  V.current = n;
  const total = V.doc ? V.doc.numPages : 1;
  $('#pageLabel').textContent = `${n} / ${total}`;
  $('#readerSub').textContent = `Page ${n} of ${total} · ${Math.round(V.scale * 100)}%`;
  document.querySelectorAll('#thumbGrid .cur').forEach(b => b.classList.remove('cur'));
  const cur = document.querySelector(`#thumbGrid button[data-p="${n}"]`);
  if (cur) cur.classList.add('cur');
  if (V.rec && V.rec.page !== n) {
    V.rec.page = n;
    clearTimeout(setCurrent._t);
    setCurrent._t = setTimeout(() => updateFile(V.rec.id, { page: n }).catch(() => { }), 700);
  }
}

export function jumpTo(n) {
  n = Math.max(1, Math.min(n, V.doc ? V.doc.numPages : 1));
  const h = document.querySelector(`.pg-holder[data-page="${n}"]`);
  if (h) {
    const y = h.getBoundingClientRect().top + window.scrollY - 84;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }
  setCurrent(n);
}

/* ---------- zoom / night ---------- */
function setZoom(z) {
  V.scale = Math.max(0.5, Math.min(4, Math.round(z * 10) / 10));
  localStorage.setItem('zoom', V.scale);
  const p = V.current;
  rerenderAll();
  setTimeout(() => jumpTo(p), 90);
  toast(Math.round(V.scale * 100) + '%', 900);
}
$('#btnZoomIn').onclick = () => setZoom(V.scale + 0.2);
$('#btnZoomOut').onclick = () => setZoom(V.scale - 0.2);

function paintNight() {
  const b = $('#btnNight');
  b.classList.toggle('on', V.night);
  b.innerHTML = icon(V.night ? 'sun' : 'moon', 19);
}
$('#btnNight').onclick = () => {
  V.night = !V.night;
  localStorage.setItem('night', V.night ? '1' : '0');
  $('#pageWrap').classList.toggle('night', V.night);
  paintNight();
  toast(V.night ? 'Night reading on' : 'Night reading off', 1200);
};

/* ---------- page stepper ---------- */
$('#btnPrevPage').onclick = () => jumpTo(Math.max(1, V.current - 1));
$('#btnNextPage').onclick = () => jumpTo(Math.min(V.doc ? V.doc.numPages : 1, V.current + 1));
$('#pageLabel').onclick = () => pageJumpModal();
window.addEventListener('resize', () => {
  if (!V.doc || !$('#view-reader').classList.contains('active')) return;
  clearTimeout(window.__rz);
  window.__rz = setTimeout(() => {
    const p = V.current;
    rerenderAll();
    setTimeout(() => jumpTo(p), 120);
  }, 300);
});

/* ---------- hide chrome while reading ---------- */
let lastY = 0;
window.addEventListener('scroll', () => {
  if (!$('#view-reader').classList.contains('active')) return;
  const y = window.scrollY;
  if (Math.abs(y - lastY) < 14) return;
  document.body.classList.toggle('ui-hidden', y > lastY && y > 160);
  lastY = y;
}, { passive: true });

/* ---------- page jump ---------- */
function pageJumpModal() {
  if (!V.doc) return;
  const body = el('div', '', `
    <div class="field"><label>Go to page</label>
      <input id="pageJump" type="number" min="1" max="${V.doc.numPages}" value="${V.current}" inputmode="numeric">
      <small>1 – ${V.doc.numPages}</small>
    </div>`);
  modal({
    title: 'Page navigation',
    body,
    actions: [
      { label: 'Cancel' },
      { label: 'Go', primary: true, onClick: () => { const n = +$('#pageJump', body).value; jumpTo(n); } },
    ],
  });
  setTimeout(() => $('#pageJump', body)?.select(), 150);
}

/* ---------- thumbnails ---------- */
$('#btnThumbs').onclick = async () => {
  if (!V.doc) return;
  const drawer = $('#thumbDrawer');
  const grid = $('#thumbGrid');
  drawer.classList.add('open');
  if (grid.dataset.doc === V.rec.id) {
    document.querySelector(`#thumbGrid button[data-p="${V.current}"]`)?.scrollIntoView({ block: 'center' });
    return;
  }
  grid.dataset.doc = V.rec.id;
  grid.innerHTML = '';
  for (let i = 1; i <= V.doc.numPages; i++) {
    const b = el('button', '', `<small>${i}</small>`);
    b.dataset.p = i;
    if (i === V.current) b.classList.add('cur');
    b.onclick = () => { drawer.classList.remove('open'); jumpTo(i); };
    grid.appendChild(b);
    const page = await V.doc.getPage(i);
    const vp = page.getViewport({ scale: 0.35 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const img = document.createElement('img');
    img.src = c.toDataURL('image/jpeg', 0.6);
    img.alt = 'Page ' + i;
    b.prepend(img);
  }
};
$('#thumbClose').onclick = () => $('#thumbDrawer').classList.remove('open');

/* ---------- search ---------- */
$('#btnSearch').onclick = () => {
  const bar = $('#searchBar');
  bar.classList.toggle('hidden');
  if (!bar.classList.contains('hidden')) $('#searchInput').focus();
  else $('#searchInput').value = '';
};
$('#searchClose').onclick = () => { $('#searchBar').classList.add('hidden'); };
let searchHits = [], searchIdx = 0;

$('#searchInput').oninput = async e => {
  const q = e.target.value.trim().toLowerCase();
  searchHits = []; searchIdx = 0;
  if (q.length < 2 || !V.doc) { $('#searchCount').textContent = ''; return; }
  $('#searchCount').textContent = '…';
  for (let i = 1; i <= V.doc.numPages; i++) {
    if (!V.text[i]) {
      const tc = await V.doc.getPage(i).then(p => p.getTextContent());
      V.text[i] = tc.items.map(it => it.str).join(' ');
    }
    if (V.text[i].toLowerCase().includes(q)) searchHits.push(i);
  }
  $('#searchCount').textContent = searchHits.length ? `1/${searchHits.length}` : '0';
  if (searchHits.length) jumpTo(searchHits[0]);
};
function stepSearch(d) {
  if (!searchHits.length) return;
  searchIdx = (searchIdx + d + searchHits.length) % searchHits.length;
  $('#searchCount').textContent = `${searchIdx + 1}/${searchHits.length}`;
  jumpTo(searchHits[searchIdx]);
}
$('#searchNext').onclick = () => stepSearch(1);
$('#searchPrev').onclick = () => stepSearch(-1);

/* ---------- more menu ---------- */
$('#btnMore').onclick = () => {
  if (!V.doc) return;
  const body = el('div');
  const add = (icName, label, sub, fn) => {
    const b = el('button', 'file-row', `
      <span class="fr-thumb">${icon(icName, 19)}</span>
      <span class="fr-body"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>
      <span class="chev">${icon('chevron', 17)}</span>`);
    b.onclick = fn;
    body.appendChild(b);
  };

  add('share', 'Share document', 'System share sheet', async () => {
    const blob = new Blob([V.rec.bytes], { type: 'application/pdf' });
    const ok = await shareBlob(blob, V.rec.name);
    if (!ok) toast('Sharing not supported here — use Save a copy');
  });
  add('download', 'Save a copy', 'Documents/PDF Master', () => saveBytes(V.rec.bytes, baseName(V.rec.name) + '-copy.pdf'));
  add('print', 'Print', 'System print dialog', async () => {
    const host = window.PdfMasterHost;
    if (host && host.printPdf) {
      const b64 = await new Promise(res => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(',')[1]);
        fr.readAsDataURL(new Blob([V.rec.bytes], { type: 'application/pdf' }));
      });
      host.printPdf(b64, baseName(V.rec.name) + '.pdf');
      toast('Opening print dialog…');
      return;
    }
    const url = URL.createObjectURL(new Blob([V.rec.bytes], { type: 'application/pdf' }));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
    f.src = url;
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) { window.open(url); } };
    document.body.appendChild(f);
  });
  add('hash', 'Go to page', `${V.current} of ${V.doc.numPages}`, pageJumpModal);
  add('info', 'Document info', `${V.doc.numPages} pages · ${kb(V.rec.bytes.byteLength)}`, () => {
    const info = el('div', '', `
      <div class="field"><label>Name</label><div>${V.rec.name}</div></div>
      <div class="field"><label>Pages</label><div>${V.doc.numPages}</div></div>
      <div class="field"><label>Size</label><div>${kb(V.rec.bytes.byteLength)}</div></div>
      <div class="field"><label>Opened</label><div>${new Date(V.rec.openedAt).toLocaleString()}</div></div>`);
    sheet('Document info', info);
  });
  add('pen', 'Open in editor', 'Annotate, sign, add text', async () => {
    $('#readerSheet').classList.remove('open');
    const { runEditor } = await import('./tools.js');
    runEditor(V.rec);
  });
  const s = sheet('Document', body);
  s.body.style.padding = '0 16px 24px';
};

$('#sheetClose').onclick = () => $('#readerSheet').classList.remove('open');

/* expose for the editor round-trip */
window.__readerRec = () => V.rec;
