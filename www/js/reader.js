/* reader.js — distraction-free continuous pdf.js viewer */
import { $, el, toast, busy, sheet, modal, saveBytes, kb, baseName, shareBlob, escapeHtml } from './core.js';
import { icon } from './icons.js';
import { updateFile, getFile } from './db.js';
import { showView } from './app.js';

const V = {
  rec: null, doc: null, scale: 1, night: false,
  holders: [], io: null, renderGen: 0, current: 1, text: {}, openToken: 0,
};
const MIN_ZOOM = 0.5, MAX_ZOOM = 4;

/* ---------- open ---------- */
function askPassword(wrong) {
  return new Promise(resolve => {
    let settled = false;
    const done = v => { if (!settled) { settled = true; resolve(v); } };
    const body = el('div', '', `
      <div class="field"><label>Password</label>
        <input id="rdPw" type="password" autocomplete="off" placeholder="Enter the PDF password"></div>
      <p class="note" style="color:var(--danger);min-height:18px">${wrong ? 'Wrong password — try again.' : ''}</p>`);
    const m = modal({
      title: 'Password required',
      body,
      onClose: () => done(null),
      actions: [
        { label: 'Cancel' },
        { label: 'Open', primary: true, onClick: b => { done($('#rdPw', b).value); } },
      ],
    });
    setTimeout(() => $('#rdPw', body)?.focus(), 150);
    body.querySelector('input').onkeydown = e => { if (e.key === 'Enter') { done(body.querySelector('input').value); m.close(); } };
  });
}

async function loadDocument(bytes) {
  let password;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await window.pdfjsLib.getDocument({ data: new Uint8Array(bytes).slice(0), password }).promise;
    } catch (e) {
      if (!e || e.name !== 'PasswordException') throw e;
      busy(false);
      password = await askPassword(attempt > 0);
      if (password == null) throw Object.assign(new Error('cancelled'), { name: 'Cancelled' });
      busy(true, 'Opening document…');
    }
  }
  throw new Error('Too many wrong passwords');
}

export async function openReader(rec) {
  const token = ++V.openToken;
  showView('reader');
  document.body.classList.remove('ui-hidden');
  $('#readerTitle').textContent = rec.name;
  $('#readerSub').textContent = 'Opening…';
  $('#pageWrap').innerHTML = '<div class="ph">Opening document…</div>';
  busy(true, 'Opening document…');
  try {
    if (!rec.bytes) rec = await getFile(rec.id);
    if (!rec || !rec.bytes) throw new Error('This file is missing from the library.');
    const doc = await loadDocument(rec.bytes);
    if (token !== V.openToken) return;
    V.doc && V.doc.destroy && V.doc.destroy().catch(() => { });
    V.doc = doc;
  } catch (e) {
    busy(false);
    if (token !== V.openToken) return;
    V.doc = null; V.rec = null;
    if (e && e.name === 'Cancelled') { history_back(); return; }
    const msg = e && e.name === 'InvalidPDFException' ? 'This file is not a valid PDF or is damaged.' : 'Cannot open: ' + (e && e.message);
    $('#pageWrap').innerHTML = `<div class="ph error">${escapeHtml(msg)}</div>`;
    $('#readerSub').textContent = 'Error';
    return;
  }
  V.rec = rec;
  const z = Number(localStorage.getItem('zoom'));
  V.scale = z >= MIN_ZOOM && z <= MAX_ZOOM ? z : 1;
  V.night = localStorage.getItem('night') === '1';
  V.text = {};
  V.lockCurrent = false;
  lastY = 0;
  $('#thumbGrid').dataset.doc = '';
  buildShell();
  busy(false);
  $('#pageWrap').classList.toggle('night', V.night);
  paintNight();
  const start = Math.min(rec.page || 1, V.doc.numPages);
  setCurrent(start);
  requestAnimationFrame(() => jumpTo(start, true));
  updateFile(rec.id, { openedAt: Date.now(), pages: V.doc.numPages }).catch(() => { });
}
function history_back() { document.querySelector('#view-reader [data-back]')?.click(); }

/* ---------- page shell + lazy rendering ---------- */
function buildShell(prevHeights) {
  const wrap = $('#pageWrap');
  wrap.innerHTML = '';
  const gen = ++V.renderGen;
  V.holders = [];
  for (let i = 1; i <= V.doc.numPages; i++) {
    const holder = el('div', 'pg-holder');
    holder.dataset.page = i;
    const h = prevHeights && prevHeights[i - 1];
    if (h) holder.style.minHeight = h + 'px';
    holder.innerHTML = `<div class="ph" style="${h ? `height:${h}px` : ''}">Page ${i}</div>`;
    wrap.appendChild(holder);
    V.holders.push(holder);
  }
  V.io && V.io.disconnect();
  V.io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (gen !== V.renderGen) return;
      const n = +e.target.dataset.page;
      if (e.isIntersecting) renderPage(n, e.target, gen);
      else releasePage(e.target);
    });
  }, { rootMargin: '900px 0px', threshold: 0 });
  V.holders.forEach(h => V.io.observe(h));
}

async function renderPage(n, holder, gen) {
  if (holder.dataset.done === '1' || holder.dataset.busy === '1') return;
  holder.dataset.busy = '1';
  try {
    const page = await V.doc.getPage(n);
    if (gen !== V.renderGen) return;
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
    holder.style.minHeight = c.style.height;
    await page.render({
      canvasContext: c.getContext('2d'),
      viewport: vp,
      background: '#fff',
      ...(dpr !== 1 ? { transform: [dpr, 0, 0, dpr, 0, 0] } : {}),
    }).promise;
    if (gen !== V.renderGen) return;
    holder.innerHTML = '';
    holder.appendChild(c);
    holder.dataset.done = '1';
  } catch (e) {
    if (e && e.name !== 'RenderingCancelledException') console.warn('page render', n, e);
  } finally {
    holder.dataset.busy = '0';
  }
}

/* Free the bitmap of pages that scrolled far away — keeps memory flat on big PDFs. */
function releasePage(holder) {
  if (holder.dataset.done !== '1') return;
  const c = holder.querySelector('canvas');
  if (c) {
    holder.style.minHeight = c.style.height;
    c.width = 0; c.height = 0;
  }
  holder.innerHTML = `<div class="ph" style="height:${parseInt(holder.style.minHeight) || 320}px">Page ${holder.dataset.page}</div>`;
  holder.dataset.done = '0';
}

function rerenderAll(keepPage) {
  const p = keepPage || V.current;
  // remember where in the current page the viewport top sits, so zoom feels anchored
  const holder = V.holders[p - 1];
  const prevH = holder ? holder.getBoundingClientRect().height : 0;
  const offset = holder ? (84 - holder.getBoundingClientRect().top) : 0; // px into the page (below sticky header)
  const ratio = prevH > 0 ? Math.max(0, Math.min(1, offset / prevH)) : 0;

  const prevHeights = V.holders.map(h => Math.round(h.getBoundingClientRect().height));
  V.lockCurrent = true;
  buildShell(prevHeights);
  requestAnimationFrame(() => {
    const h2 = V.holders[p - 1];
    if (h2) {
      // place viewport at the same relative point in the page
      const baseY = h2.getBoundingClientRect().top + window.scrollY - 84;
      const newH = parseInt(h2.style.minHeight) || h2.getBoundingClientRect().height || 0;
      window.scrollTo({ top: Math.max(0, baseY + ratio * newH), behavior: 'auto' });
    } else {
      jumpTo(p, true);
    }
    setCurrent(p);
    // unlock after the layout/scroll settles so the page tracker doesn't jump away
    setTimeout(() => { V.lockCurrent = false; updateCurrentFromScroll(); }, 160);
  });
}

/* ---------- current page from scroll position ---------- */
let rafScroll = 0;
function updateCurrentFromScroll() {
  rafScroll = 0;
  if (!V.doc || !V.holders.length || V.lockCurrent) return;
  const probe = window.innerHeight * 0.35;
  let best = V.current;
  for (const h of V.holders) {
    const r = h.getBoundingClientRect();
    if (r.bottom < -1200) continue;
    if (r.top > window.innerHeight + 1200) break;
    if (r.top <= probe && r.bottom > probe) { best = +h.dataset.page; break; }
    if (r.top > probe) break;
    best = +h.dataset.page;
  }
  if (best !== V.current) setCurrent(best);
}

function setCurrent(n) {
  V.current = n;
  const total = V.doc ? V.doc.numPages : 1;
  $('#pageLabel').textContent = `${n} / ${total}`;
  const pb = document.getElementById('readProgress');
  if (pb) pb.style.width = (total > 1 ? ((n - 1) / (total - 1)) * 100 : 100) + '%';
  $('#readerSub').textContent = `Page ${n} of ${total} · ${Math.round(V.scale * 100)}%`;
  document.querySelectorAll('#thumbGrid .cur').forEach(b => b.classList.remove('cur'));
  document.querySelector(`#thumbGrid button[data-p="${n}"]`)?.classList.add('cur');
  if (V.rec && V.rec.page !== n) {
    V.rec.page = n;
    clearTimeout(setCurrent._t);
    const id = V.rec.id;
    setCurrent._t = setTimeout(() => updateFile(id, { page: n }).catch(() => { }), 700);
  }
}

export function jumpTo(n, instant = false) {
  n = Math.max(1, Math.min(n, V.doc ? V.doc.numPages : 1));
  const h = V.holders[n - 1];
  if (h) {
    const y = h.getBoundingClientRect().top + window.scrollY - 84;
    window.scrollTo({ top: Math.max(0, y), behavior: instant ? 'auto' : 'smooth' });
  }
  setCurrent(n);
}

/* ---------- zoom / night ---------- */
function setZoom(z, label = true) {
  const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z * 100) / 100));
  if (next === V.scale) return;
  V.scale = next;
  localStorage.setItem('zoom', V.scale);
  rerenderAll();
  if (label) toast(Math.round(V.scale * 100) + '%', 900);
}
$('#btnZoomIn').onclick = () => setZoom(V.scale + 0.25);
$('#btnZoomOut').onclick = () => setZoom(V.scale - 0.25);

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
$('#btnPrevPage').onclick = () => jumpTo(V.current - 1);
$('#btnNextPage').onclick = () => jumpTo(V.current + 1);
$('#pageLabel').onclick = () => pageJumpModal();
window.addEventListener('resize', () => {
  if (!V.doc || !$('#view-reader').classList.contains('active')) return;
  clearTimeout(window.__rz);
  window.__rz = setTimeout(() => rerenderAll(), 300);
});

/* ---------- gestures: tap toggles toolbars, double-tap zooms, pinch zooms ---------- */
let lastY = 0;
window.addEventListener('scroll', () => {
  if (!$('#view-reader').classList.contains('active')) return;
  if (!rafScroll) rafScroll = requestAnimationFrame(updateCurrentFromScroll);
  const y = window.scrollY;
  if (Math.abs(y - lastY) < 14) return;
  document.body.classList.toggle('ui-hidden', y > lastY && y > 160);
  lastY = y;
}, { passive: true });

(() => {
  const wrap = $('#pageWrap');
  let tapT = 0, tapX = 0, tapY = 0, moved = false, pinch = null, singleTimer = 0;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  wrap.addEventListener('touchstart', e => {
    if (e.touches.length === 2) { pinch = { d0: dist(e.touches), scale0: V.scale, factor: 1 }; clearTimeout(singleTimer); }
    moved = false;
  }, { passive: true });
  wrap.addEventListener('touchmove', e => {
    moved = true;
    if (pinch && e.touches.length === 2) {
      pinch.factor = dist(e.touches) / pinch.d0;
      // live feedback while the fingers are down: scale the visible pages
      wrap.style.transformOrigin = '50% 30%';
      wrap.style.transform = `scale(${Math.max(0.6, Math.min(2.2, pinch.factor))})`;
    }
  }, { passive: true });
  wrap.addEventListener('touchend', e => {
    if (pinch) {
      if (e.touches.length < 2) {
        const f = pinch.factor, s0 = pinch.scale0;
        pinch = null;
        wrap.style.transform = '';
        if (Math.abs(f - 1) > 0.06) setZoom(s0 * f);
      }
      return;
    }
    if (moved || !e.changedTouches[0]) return;
    const t = e.changedTouches[0], now = Date.now();
    const isDouble = now - tapT < 320 && Math.hypot(t.clientX - tapX, t.clientY - tapY) < 30;
    tapT = now; tapX = t.clientX; tapY = t.clientY;
    if (isDouble) {
      clearTimeout(singleTimer);
      tapT = 0;
      setZoom(V.scale >= 1.9 ? 1 : V.scale * 2, false);
      toast(Math.round(V.scale * 100) + '%', 700);
    } else {
      singleTimer = setTimeout(() => document.body.classList.toggle('ui-hidden'), 330);
    }
  }, { passive: true });
})();

/* ---------- page jump ---------- */
function pageJumpModal() {
  if (!V.doc) return;
  const body = el('div', '', `
    <div class="field"><label>Go to page</label>
      <input id="pageJump" type="number" min="1" max="${V.doc.numPages}" value="${V.current}" inputmode="numeric">
      <small>1 – ${V.doc.numPages}</small>
    </div>`);
  const go = () => jumpTo(+$('#pageJump', body).value || V.current);
  modal({
    title: 'Page navigation',
    body,
    actions: [
      { label: 'Cancel' },
      { label: 'Go', primary: true, onClick: go },
    ],
  });
  const inp = $('#pageJump', body);
  inp.onkeydown = e => { if (e.key === 'Enter') { go(); $('#modalClose').click(); } };
  setTimeout(() => inp?.select(), 150);
}

/* ---------- thumbnails (rendered lazily, cancelled when the document changes) ---------- */
$('#btnThumbs').onclick = async () => {
  if (!V.doc) return;
  const drawer = $('#thumbDrawer');
  const grid = $('#thumbGrid');
  drawer.classList.add('open');
  if (grid.dataset.doc === V.rec.id) {
    document.querySelector(`#thumbGrid button[data-p="${V.current}"]`)?.scrollIntoView({ block: 'center' });
    return;
  }
  const doc = V.doc;
  grid.dataset.doc = V.rec.id;
  grid.innerHTML = '';
  const buttons = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const b = el('button', i === V.current ? 'cur' : '', `<small>${i}</small>`);
    b.dataset.p = i;
    b.setAttribute('aria-label', 'Go to page ' + i);
    b.onclick = () => { drawer.classList.remove('open'); jumpTo(i); };
    grid.appendChild(b);
    buttons.push(b);
  }
  document.querySelector(`#thumbGrid button[data-p="${V.current}"]`)?.scrollIntoView({ block: 'center' });
  const io = new IntersectionObserver(async entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const b = e.target;
      io.unobserve(b);
      if (V.doc !== doc) return;
      try {
        const page = await doc.getPage(+b.dataset.p);
        const vp = page.getViewport({ scale: 0.35 });
        const c = document.createElement('canvas');
        c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#fff' }).promise;
        const img = document.createElement('img');
        img.src = c.toDataURL('image/jpeg', 0.6);
        img.alt = 'Page ' + b.dataset.p;
        b.prepend(img);
      } catch (_) { /* document closed */ }
    }
  }, { root: grid, rootMargin: '300px' });
  buttons.forEach(b => io.observe(b));
};
$('#thumbClose').onclick = () => $('#thumbDrawer').classList.remove('open');

/* ---------- search ---------- */
$('#btnSearch').onclick = () => {
  const bar = $('#searchBar');
  bar.classList.toggle('hidden');
  if (!bar.classList.contains('hidden')) $('#searchInput').focus();
  else { $('#searchInput').value = ''; $('#searchCount').textContent = ''; }
};
$('#searchClose').onclick = () => { $('#searchBar').classList.add('hidden'); };
let searchHits = [], searchIdx = 0, searchToken = 0;

$('#searchInput').oninput = async e => {
  const q = e.target.value.trim().toLowerCase();
  const token = ++searchToken;
  searchHits = []; searchIdx = 0;
  if (q.length < 2 || !V.doc) { $('#searchCount').textContent = ''; return; }
  $('#searchCount').textContent = '…';
  const doc = V.doc;
  for (let i = 1; i <= doc.numPages; i++) {
    if (token !== searchToken || doc !== V.doc) return;     // a newer query took over
    if (V.text[i] == null) {
      const tc = await doc.getPage(i).then(p => p.getTextContent());
      V.text[i] = tc.items.map(it => it.str).join(' ').toLowerCase();
    }
    if (V.text[i].includes(q)) {
      searchHits.push(i);
      if (searchHits.length === 1) { jumpTo(i); }
      $('#searchCount').textContent = `${searchIdx + 1}/${searchHits.length}…`;
    }
  }
  if (token !== searchToken) return;
  $('#searchCount').textContent = searchHits.length ? `${searchIdx + 1}/${searchHits.length}` : 'No match';
};
function stepSearch(d) {
  if (!searchHits.length) return;
  searchIdx = (searchIdx + d + searchHits.length) % searchHits.length;
  $('#searchCount').textContent = `${searchIdx + 1}/${searchHits.length}`;
  jumpTo(searchHits[searchIdx]);
}
$('#searchNext').onclick = () => stepSearch(1);
$('#searchPrev').onclick = () => stepSearch(-1);
$('#searchInput').onkeydown = e => { if (e.key === 'Enter') stepSearch(e.shiftKey ? -1 : 1); };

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
  add('download', 'Save a copy', 'Downloads / PDF Master', () => saveBytes(V.rec.bytes, baseName(V.rec.name) + '-copy.pdf'));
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
    f.onload = () => {
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) { window.open(url); }
      setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000);
    };
    document.body.appendChild(f);
  });
  add('hash', 'Go to page', `${V.current} of ${V.doc.numPages}`, () => { $('#readerSheet').classList.remove('open'); pageJumpModal(); });
  add('info', 'Document info', `${V.doc.numPages} pages · ${kb(V.rec.bytes.byteLength)}`, async () => {
    let title = '', author = '';
    try { const m = await V.doc.getMetadata(); title = m.info?.Title || ''; author = m.info?.Author || ''; } catch (_) { }
    const row = (l, v) => `<div class="field"><label>${l}</label><div>${escapeHtml(v)}</div></div>`;
    const info = el('div', '', [
      row('Name', V.rec.name),
      title ? row('Title', title) : '',
      author ? row('Author', author) : '',
      row('Pages', String(V.doc.numPages)),
      row('Size', kb(V.rec.bytes.byteLength)),
      row('Opened', new Date(V.rec.openedAt).toLocaleString()),
    ].join(''));
    info.style.padding = '0 4px';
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

/* expose for the editor round-trip and the hardware back button */
window.__readerRec = () => V.rec;
export function readerChromeOpen() {
  const t = $('#thumbDrawer'), s = $('#searchBar');
  if (t.classList.contains('open')) { t.classList.remove('open'); return true; }
  if (!s.classList.contains('hidden')) { s.classList.add('hidden'); return true; }
  return false;
}
