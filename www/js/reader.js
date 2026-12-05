/* reader.js — continuous pdf.js viewer */
import { $, el, toast, busy, sheet, saveBytes, kb, baseName } from './core.js';
import { updateFile } from './db.js';
import { showView } from './app.js';

const V = {
  rec: null, doc: null, scale: 1, night: false,
  pages: [], io: null, renderGen: 0, current: 1, text: {},
};

export async function openReader(rec) {
  showView('reader');
  $('#readerTitle').textContent = rec.name;
  $('#pageWrap').innerHTML = '<div class="ph">Opening…</div>';
  busy(true, 'Opening document…');
  try {
    const task = window.pdfjsLib.getDocument({
      data: new Uint8Array(rec.bytes).slice(0),
    });
    V.doc = await task.promise;
  } catch (e) {
    busy(false);
    if (e && e.name === 'PasswordException') {
      $('#pageWrap').innerHTML = '<div class="ph">This PDF is password protected.<br>Use Tools → Unlock PDF.</div>';
      return;
    }
    $('#pageWrap').innerHTML = `<div class="ph">Cannot open: ${e.message}</div>`;
    return;
  }
  V.rec = rec;
  V.scale = Number(localStorage.getItem('zoom') || 1);
  V.pages = new Array(V.doc.numPages).fill(null);
  V.text = {};
  buildShell();
  busy(false);
  $('#pageWrap').classList.toggle('night', V.night);
  updateZoomLabel();
  const start = Math.min(rec.page || 1, V.doc.numPages);
  setTimeout(() => jumpTo(start), 60);
  updateFile(rec.id, { openedAt: Date.now(), pages: V.doc.numPages }).catch(() => {});
}

function buildShell() {
  const wrap = $('#pageWrap');
  wrap.innerHTML = '';
  const gen = ++V.renderGen;
  for (let i = 1; i <= V.doc.numPages; i++) {
    const holder = el('div', 'pg-holder');
    holder.dataset.page = i;
    holder.style.width = '100%';
    holder.style.display = 'flex';
    holder.style.justifyContent = 'center';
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
  }, { rootMargin: '600px 0px', threshold: [0, 0.1, 0.5] });
  [...wrap.children].forEach(c => V.io.observe(c));
}

async function renderPage(n, holder, gen) {
  if (holder.dataset.done === '1' && holder.dataset.gen === String(gen)) return;
  try {
    const page = await V.doc.getPage(n);
    const baseW = page.getViewport({ scale: 1 }).width;
    const availW = (document.getElementById('pageWrap').clientWidth || window.innerWidth) - 16;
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
  [...wrap.children].forEach(h => {
    h.dataset.done = '0';
    h.innerHTML = `<div class="ph">Page ${h.dataset.page}</div>`;
  });
  buildShell();
}

function setCurrent(n) {
  V.current = n;
  $('#pageLabel').textContent = `${n} / ${V.doc.numPages}`;
  $('#pageJump').value = n;
  if (V.rec && V.rec.page !== n) {
    V.rec.page = n;
    clearTimeout(setCurrent._t);
    setCurrent._t = setTimeout(() => updateFile(V.rec.id, { page: n }).catch(() => {}), 600);
  }
}

function updateZoomLabel() { $('#zoomLabel').textContent = Math.round(V.scale * 100) + '%'; }

let rzTimer;
window.addEventListener('resize', () => {
  if (!V.doc || !document.getElementById('view-reader').classList.contains('active')) return;
  clearTimeout(rzTimer);
  rzTimer = setTimeout(() => { const p = V.current; rerenderAll(); setTimeout(() => jumpTo(p), 120); }, 280);
});

export function jumpTo(n) {
  n = Math.max(1, Math.min(n, V.doc ? V.doc.numPages : 1));
  const h = document.querySelector(`.pg-holder[data-page="${n}"]`);
  if (h) {
    const y = h.getBoundingClientRect().top + window.scrollY - 118;
    window.scrollTo({ top: Math.max(0, y) });
  }
  setCurrent(n);
}

/* ---------- toolbar ---------- */
$('#btnZoomIn').onclick = () => { V.scale = Math.min(4, V.scale + 0.2); localStorage.setItem('zoom', V.scale); updateZoomLabel(); rerenderAll(); };
$('#btnZoomOut').onclick = () => { V.scale = Math.max(0.5, V.scale - 0.2); localStorage.setItem('zoom', V.scale); updateZoomLabel(); rerenderAll(); };
$('#btnNight').onclick = () => {
  V.night = !V.night;
  $('#pageWrap').classList.toggle('night', V.night);
  toast(V.night ? 'Night mode on' : 'Night mode off');
};
$('#btnJump').onclick = () => jumpTo(+$('#pageJump').value);
$('#pageJump').onkeydown = e => { if (e.key === 'Enter') jumpTo(+$('#pageJump').value); };

$('#btnThumbs').onclick = async () => {
  if (!V.doc) return;
  const drawer = $('#thumbDrawer');
  const grid = $('#thumbGrid');
  drawer.classList.add('open');
  if (grid.dataset.doc === V.rec.id) return;
  grid.dataset.doc = V.rec.id;
  grid.innerHTML = '';
  for (let i = 1; i <= V.doc.numPages; i++) {
    const b = el('button', '', `<small>${i}</small>`);
    b.onclick = () => { drawer.classList.remove('open'); jumpTo(i); };
    grid.appendChild(b);
    const page = await V.doc.getPage(i);
    const vp = page.getViewport({ scale: 0.35 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const img = document.createElement('img');
    img.src = c.toDataURL('image/jpeg', 0.6);
    b.prepend(img);
  }
};
$('#thumbClose').onclick = () => $('#thumbDrawer').classList.remove('open');

/* ---------- search ---------- */
$('#btnSearch').onclick = () => {
  const bar = $('#searchBar');
  bar.classList.toggle('hidden');
  if (!bar.classList.contains('hidden')) $('#searchInput').focus();
};
$('#searchClose').onclick = () => $('#searchBar').classList.add('hidden');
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
  const body = el('div', 'sheet-body');

  const add = (label, fn, sub) => {
    const b = el('button', 'recent-item', `<div style="flex:1"><b>${label}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div><span class="muted">›</span>`);
    b.onclick = fn;
    body.appendChild(b);
  };
  add('🔗 Share document', async () => {
    const blob = new Blob([V.rec.bytes], { type: 'application/pdf' });
    const file = new File([blob], V.rec.name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: V.rec.name }); } catch (_) {}
    } else if (navigator.share) {
      try { await navigator.share({ title: V.rec.name, text: V.rec.name }); } catch (_) {}
    } else toast('Sharing not supported here');
  }, 'Opens the system share sheet');

  add('🖨️ Print', () => {
    const url = URL.createObjectURL(new Blob([V.rec.bytes], { type: 'application/pdf' }));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
    f.src = url;
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) { window.open(url); } };
    document.body.appendChild(f);
  }, 'System print dialog / Save as PDF');

  add('⬇️ Save a copy', () => saveBytes(V.rec.bytes, baseName(V.rec.name) + '-copy.pdf'));
  add('📋 Document info', () => {
    const body2 = el('div', '', `
      <div class="field"><label>Name</label><div>${V.rec.name}</div></div>
      <div class="field"><label>Pages</label><div>${V.doc.numPages}</div></div>
      <div class="field"><label>Size</label><div>${kb(V.rec.bytes.byteLength)}</div></div>
      <div class="field"><label>Opened</label><div>${new Date(V.rec.openedAt).toLocaleString()}</div></div>`);
    sheet('Document info', body2);
  });
  add('🎨 Night reading', () => $('#btnNight').click(), 'Invert colours for dark rooms');
  add('✏️ Open in editor', async () => {
    const { runEditor } = await import('./tools.js');
    runEditor(V.rec);
  }, 'Annotate, sign, add text');
  const s = sheet('Document', body);
  s.body.style.padding = '0 16px 20px';
};
