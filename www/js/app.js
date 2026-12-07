/* app.js — shell, navigation, library, home, tools catalogue */
import {
  $, $$, el, toast, busy, modal, sheet, pickFile, fileBytes, kb, escapeHtml, canBrowseDevice, b64ToBytes,
} from './core.js';
import { icon, toolIcon, hydrateIcons } from './icons.js';
import { allFiles, delFile, clearFiles, putFile, getFile, updateFile } from './db.js';
import { openReader, readerChromeOpen } from './reader.js';
import * as T from './tools.js';

const state = {
  view: 'home', back: [], q: '', libQ: '', libFilter: 'all', libSort: 'newest', files: [],
};
let vaultUnlocked = false;

/* ---------- catalogue ---------- */
const TOOLS = [
  { id: 'scan', name: 'Document Scan', group: 'Popular', run: T.scanTool },
  { id: 'idcard', name: 'Scan ID Card', group: 'Popular', run: T.idCardTool },
  { id: 'import', name: 'Import PDF', group: 'Popular', run: T.importTool },
  { id: 'print', name: 'Print PDF', group: 'Popular', run: T.printTool },
  { id: 'merge', name: 'Merge PDF', group: 'Edit', run: T.mergeTool },
  { id: 'edit', name: 'Edit PDF', group: 'Edit', run: T.editTool },
  { id: 'compress', name: 'Compress', group: 'Edit', run: T.compressTool },
  { id: 'doodle', name: 'Doodle', group: 'Edit', run: T.doodleTool },
  { id: 'addtext', name: 'Add Text', group: 'Edit', run: T.addTextTool },
  { id: 'sign', name: 'Signature', group: 'Edit', run: T.signTool },
  { id: 'lock', name: 'Lock PDF', group: 'Edit', run: T.lockTool },
  { id: 'unlock', name: 'Unlock PDF', group: 'Edit', run: T.unlockTool },
  { id: 'meta', name: 'Properties', group: 'Edit', run: T.metaTool },
  { id: 'img2pdf', name: 'Image to PDF', group: 'Convert', run: T.img2pdfTool },
  { id: 'docx2pdf', name: 'Docx to PDF', group: 'Convert', run: T.docx2pdfTool },
  { id: 'txt2pdf', name: 'Text to PDF', group: 'Convert', run: T.txt2pdfTool },
  { id: 'pdf2jpg', name: 'PDF to JPG', group: 'Convert', run: T.pdf2jpgTool },
  { id: 'pdf2word', name: 'PDF to Word', group: 'Convert', run: T.pdf2wordTool },
  { id: 'pdf2text', name: 'PDF to Text', group: 'Convert', run: T.pdf2textTool },
  { id: 'ppt2pdf', name: 'PPT to PDF', group: 'Convert', run: T.ppt2pdfTool },
  { id: 'pdf2ppt', name: 'PDF to PPT', group: 'Convert', run: T.pdf2pptTool },
  { id: 'split', name: 'Split PDF', group: 'Organize', run: T.splitTool },
  { id: 'rotate', name: 'Rotate', group: 'Organize', run: T.rotateTool },
  { id: 'delpages', name: 'Delete Pages', group: 'Organize', run: T.deletePagesTool },
  { id: 'reorder', name: 'Reorder', group: 'Organize', run: T.reorderTool },
  { id: 'pagenum', name: 'Page Numbers', group: 'Organize', run: T.pageNumTool },
  { id: 'watermark', name: 'Watermark', group: 'Organize', run: T.watermarkTool },
  { id: 'extract', name: 'Extract Pages', group: 'Organize', run: T.extractTool },
];
const TONES = { Popular: 'blue', Edit: 'violet', Convert: 'cyan', Organize: 'amber' };
const QUICK = ['scan', 'edit', 'merge', 'compress', 'sign', 'img2pdf', 'pdf2jpg', 'split'];

/* ---------- icons ---------- */
const ic = (name, size = 22) => icon(name, size);
function hydrateAll(root = document) { hydrateIcons(root); }

/* ---------- routing ---------- */
export function showView(id, push = true) {
  if (push && id !== state.view) {
    state.back.push(state.view);
    if (state.back.length > 30) state.back.shift();
  }
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + id));
  state.view = id;
  const noTab = id === 'reader' || id === 'tool';
  $('#tabbar').classList.toggle('hidden', noTab);
  document.body.classList.toggle('no-tab', noTab);
  document.body.classList.toggle('in-reader', id === 'reader');
  $$('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.go === id));
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  if (id === 'home') renderHome();
  if (id === 'files') renderFiles();
  if (id === 'tools') renderTools();
  if (id === 'about') renderAbout();
}
function goBack() {
  // Skip finished tool screens and the view we are already on.
  let prev;
  do { prev = state.back.pop(); } while (prev && (prev === state.view || prev === 'tool'));
  showView(prev || 'home', false);
}

/* ---------- home ---------- */
const userName = () => (localStorage.getItem('userName') || '').trim();
function applyName() {
  const n = userName();
  const t = $('#greetName');
  if (t) t.textContent = n || 'there';
  const av = $('#btnAbout');
  if (av) av.textContent = n ? n.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() : '☺';
  const inp = $('#nameInput');
  if (inp && document.activeElement !== inp) inp.value = n;
}
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Still awake?' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Good night';
}
function fmtSize(n) { return kb(n || 0); }
function shortDate(ts) {
  const d = new Date(ts || Date.now());
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  const y = new Date(today); y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
function thumbHtml(rec, cls) {
  return rec.thumb
    ? `<div class="${cls}"><img src="${rec.thumb}" alt="" loading="lazy"></div>`
    : `<div class="${cls}">${ic('doc', 20)}</div>`;
}

const progressBar = rec => (rec.pages > 1 && rec.page > 1)
  ? `<span class="fr-prog" title="Read ${Math.round((rec.page / rec.pages) * 100)}%"><i style="width:${Math.min(100, Math.round((rec.page / rec.pages) * 100))}%"></i></span>` : '';

/* Long-press (touch) / right-click (mouse) helper. The synthetic click that
   follows a long press is swallowed so the file doesn't open underneath. */
function longPress(node, handler, ms = 520) {
  let timer = 0, sx = 0, sy = 0, fired = false;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  node.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    sx = e.clientX; sy = e.clientY; fired = false;
    cancel();
    timer = setTimeout(() => {
      timer = 0; fired = true;
      try { navigator.vibrate?.(12); } catch (_) { }
      handler(e);
    }, ms);
  });
  node.addEventListener('pointermove', e => {
    if (timer && (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy) > 12)) cancel();
  });
  ['pointerup', 'pointercancel', 'pointerleave', 'dragstart'].forEach(ev => node.addEventListener(ev, cancel));
  node.addEventListener('contextmenu', e => { e.preventDefault(); cancel(); fired = false; handler(e); });
  node.addEventListener('click', e => {
    if (!fired) return;
    fired = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

function fileCard(rec) {
  const b = el('button', 'file-card', `
    ${thumbHtml(rec, 'fc-thumb')}
    ${rec.favorite ? `<span class="fav-badge">${ic('star', 13)}</span>` : ''}
    <b>${escapeHtml(rec.name)}</b>
    <small>${rec.pages || '–'} pages · ${fmtSize(rec.size)}</small>${progressBar(rec)}`);
  b.dataset.id = rec.id;
  b.onclick = () => openReader(rec);
  b.title = 'Long-press for rename, share, info…';
  longPress(b, () => fileActions(rec));
  return b;
}

function fileRow(rec, { star = true, open = true } = {}) {
  const row = el('div', 'file-row', `
    ${thumbHtml(rec, 'fr-thumb')}
    <div class="fr-body">
      <b>${escapeHtml(rec.name)}</b>
      <small>${rec.pages || '–'} pages · ${fmtSize(rec.size)} · ${shortDate(rec.openedAt)}</small>${progressBar(rec)}
    </div>
    <div class="row-actions">
      ${star ? `<button class="mini-btn ${rec.favorite ? 'on' : ''}" aria-label="Favourite" data-fav="${rec.id}">${ic('star', 18)}</button>` : ''}
      ${star ? `<button class="mini-btn" aria-label="More actions" data-more="${rec.id}">${ic('more', 18)}</button>` : `<span class="chev">${ic('chevron', 18)}</span>`}
    </div>`);
  row.querySelector('[data-more]')?.addEventListener('click', e => { e.stopPropagation(); fileActions(rec); });
  row.querySelector('[data-fav]')?.addEventListener('click', async e => {
    e.stopPropagation();
    await toggleFav(rec.id);
    renderHome(); if (state.view === 'files') renderFiles();
  });
  if (open) {
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.onclick = () => openReader(rec);
    row.onkeydown = e => { if (e.key === 'Enter') openReader(rec); };
    row.title = 'Long-press for rename, share, info…';
    longPress(row, () => fileActions(rec));
  }
  return row;
}

function fileActions(rec) {
  const body = el('div', 'action-list');
  const add = (name, label, hint, fn, danger) => {
    const b = el('button', 'file-row', `
      <span class="fr-thumb" ${danger ? 'style="color:var(--danger)"' : ''}>${ic(name, 19)}</span>
      <span class="fr-body">
        <b ${danger ? 'style="color:var(--danger)"' : ''}>${label}</b>
        ${hint ? `<small>${hint}</small>` : ''}
      </span>`);
    b.onclick = async () => { s.close(); try { await fn(); } catch (e) { toast(e.message || String(e)); } };
    body.appendChild(b);
  };
  add('doc', 'Open', 'Read or edit this PDF', () => openReader(rec));
  add('star', rec.favorite ? 'Remove from favourites' : 'Add to favourites', '', async () => { await toggleFav(rec.id); refreshLists(); });
  add('pen', 'Rename', 'Change the file name', () => renameFile(rec));
  add('share', 'Share', 'Send to WhatsApp, Drive, email…', async () => {
    const full = await getFile(rec.id);
    if (!full || !full.bytes) return toast('File not found');
    const { shareBlob } = await import('./core.js');
    const ok = await shareBlob(new Blob([full.bytes], { type: 'application/pdf' }), rec.name);
    if (!ok) toast('Sharing is not supported here');
  });
  add('download', 'Save a copy', 'Download the original PDF', async () => {
    const full = await getFile(rec.id);
    if (!full || !full.bytes) return toast('File not found');
    const { saveBytes } = await import('./core.js');
    saveBytes(full.bytes, rec.name);
    toast('Saving a copy…');
  });
  add('pages', 'Duplicate', 'Keep the original and make a copy', async () => {
    const full = await getFile(rec.id);
    if (!full || !full.bytes) return toast('File not found');
    const name = rec.name.replace(/\.pdf$/i, '') + ' copy.pdf';
    await saveToLibrary(name, full.bytes);
    toast('Duplicate created');
    refreshLists();
  });
  add('info', 'Properties', 'Size, pages and reading position', () => fileInfo(rec));
  add('trash', 'Delete from library', 'The PDF file itself is not touched', () => confirmDelete(rec), true);
  const s = sheet(rec.name, body);
  s.body.style.padding = '0 16px 24px';
}

function fileInfo(rec) {
  const row = (k, v) => `<div class="kv"><span>${k}</span><b>${escapeHtml(String(v))}</b></div>`;
  const body = el('div', 'info-list', [
    row('Name', rec.name),
    row('Pages', rec.pages || '–'),
    row('Size', fmtSize(rec.size)),
    row('Favourite', rec.favorite ? 'Yes' : 'No'),
    row('Reading position', rec.pages ? `Page ${rec.page || 1} of ${rec.pages}` : '–'),
    row('Last opened', rec.openedAt ? new Date(rec.openedAt).toLocaleString() : '–'),
  ].join(''));
  modal({ title: 'Properties', body, actions: [{ label: 'Close' }] });
}
function refreshLists() { renderHome(); if (state.view === 'files') renderFiles(); }
function renameFile(rec) {
  const body = el('div', '', `<div class="field"><label>File name</label>
    <input id="rnInput" type="text" value="${escapeHtml(rec.name.replace(/\.pdf$/i, ''))}" autocomplete="off"></div>`);
  modal({
    title: 'Rename', body,
    actions: [
      { label: 'Cancel' },
      {
        label: 'Save', primary: true, onClick: async b => {
          const v = $('#rnInput', b).value.trim().replace(/[\\/:*?"<>|]+/g, '-');
          if (!v) { toast('Enter a name'); return true; }
          await updateFile(rec.id, { name: v + '.pdf' });
          toast('Renamed');
          refreshLists();
        },
      },
    ],
  });
  setTimeout(() => $('#rnInput', body)?.select(), 150);
}
function confirmDelete(rec) {
  modal({
    title: 'Delete this file?',
    body: `<p class="note">“${escapeHtml(rec.name)}” will be removed from PDF Master. Copies you exported stay in your Downloads or Documents folder.</p>`,
    actions: [
      { label: 'Cancel' },
      { label: 'Delete', primary: true, onClick: async () => { await delFile(rec.id); toast('Deleted'); refreshLists(); } },
    ],
  });
}

async function toggleFav(id) {
  const rec = (state.files || []).find(r => r.id === id) || await getFile(id);
  if (!rec) return;
  await updateFile(id, { favorite: !rec.favorite });
  rec.favorite = !rec.favorite;
  toast(rec.favorite ? 'Added to favourites' : 'Removed from favourites');
}

export async function renderHome() {
  const line = $('#greetLine');
  if (line) line.textContent = greeting();
  applyName();
  let list = [];
  try { list = await allFiles(); } catch (_) { }
  state.files = list;

  // search mode
  const q = state.q.trim().toLowerCase();
  $('#homeBody').classList.toggle('hidden', !!q);
  $('#homeResults').classList.toggle('hidden', !q);
  if (q) {
    const hits = list.filter(r => r.name.toLowerCase().includes(q));
    $('#resultTitle').textContent = `${hits.length} result${hits.length === 1 ? '' : 's'}`;
    const rl = $('#resultList'); rl.innerHTML = '';
    hits.forEach(r => rl.appendChild(fileRow(r)));
    $('#resultEmpty').classList.toggle('hidden', hits.length > 0);
    return;
  }

  // recents
  const recent = $('#recentList'); recent.innerHTML = '';
  list.slice(0, 8).forEach(r => recent.appendChild(fileCard(r)));
  $('#recentEmpty').classList.toggle('hidden', list.length > 0);
  recent.classList.toggle('hidden', list.length === 0);

  // favourites
  const favs = list.filter(r => r.favorite);
  $('#favSection').classList.toggle('hidden', favs.length === 0);
  const fl = $('#favList'); if (fl) { fl.innerHTML = ''; favs.slice(0, 8).forEach(r => fl.appendChild(fileCard(r))); }

  // all files preview
  const hf = $('#homeFiles'); hf.innerHTML = '';
  list.slice(0, 6).forEach(r => hf.appendChild(fileRow(r)));
  if (!list.length) hf.innerHTML = `<div class="empty"><span>${ic('files', 24)}</span><b>Your library is empty</b>Open a PDF or scan a page to begin.</div>`;
  $('#fileCount').textContent = list.length ? `${list.length} file${list.length === 1 ? '' : 's'} · ${fmtSize(list.reduce((s, r) => s + (r.size || 0), 0))}` : '';

  // quick tools
  const qg = $('#quickGrid'); qg.innerHTML = '';
  QUICK.forEach(id => {
    const t = TOOLS.find(x => x.id === id);
    if (t) qg.appendChild(toolTile(t, TONES[t.group]));
  });
}

/* ---------- library ---------- */
function mimeFromName(n) {
  const e = String(n || '').split('.').pop().toLowerCase();
  if (e === 'png') return 'image/png';
  if (e === 'webp') return 'image/webp';
  if (e === 'gif') return 'image/gif';
  if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
  if (e === 'mp4') return 'video/mp4';
  if (e === 'mkv') return 'video/x-matroska';
  if (e === 'pdf') return 'application/pdf';
  return '*/*';
}

/* Phone files stay exactly where they are — the app only reads them. */
function renderPhoneFiles() {
  const host = window.PdfMasterHost;
  const box = $('#libList');
  const empty = $('#libEmpty');
  box.innerHTML = '';
  empty.classList.add('hidden');
  $('#libSort').textContent = 'Read-only';

  if (!host || !host.listPdfs) {
    $('#libCount').textContent = 'App only';
    empty.innerHTML = `<span>${ic('folder', 26)}</span><b>Phone files need the Android app</b>Open PDF Master on your phone to see the documents already on the device.`;
    empty.classList.remove('hidden');
    return;
  }
  if (!host.hasAllFiles || !host.hasAllFiles()) {
    $('#libCount').textContent = 'Permission needed';
    box.appendChild(el('p', 'note', 'Allow “All files” access to see the documents, photos and videos already on your phone. Nothing is moved, copied or uploaded.'));
    const b = el('button', 'btn primary', 'Allow file access');
    b.onclick = () => host.requestAllFiles();
    box.appendChild(b);
    return;
  }

  let pdfs = [], media = [];
  try { pdfs = JSON.parse(host.listPdfs() || '[]'); } catch (_) { }
  try { media = host.listMedia ? JSON.parse(host.listMedia() || '[]') : []; } catch (_) { }
  const q = state.libQ.trim().toLowerCase();
  if (q) {
    pdfs = pdfs.filter(x => String(x.n || '').toLowerCase().includes(q));
    media = media.filter(x => String(x.n || '').toLowerCase().includes(q));
  }
  const items = [
    ...pdfs.map(x => ({ ...x, k: 'pdf' })),
    ...media.map(x => ({ ...x, k: x.t === 'video' ? 'video' : 'image' })),
  ];
  $('#libCount').textContent = `${items.length} file${items.length === 1 ? '' : 's'} on phone`;
  box.appendChild(el('p', 'note', 'These files stay on your phone. Opening a PDF reads a copy inside the app — the original is untouched. Photos and videos open in your gallery app.'));

  items.slice(0, 300).forEach(it => {
    const kind = it.k === 'video' ? 'video' : it.k === 'image' ? 'image' : 'doc';
    const label = it.k === 'pdf' ? 'PDF' : it.k === 'video' ? 'Video' : 'Photo';
    const row = el('div', 'file-row', `
      <span class="fr-thumb">${ic(kind, 18)}</span>
      <div class="fr-body"><b>${escapeHtml(it.n || 'file')}</b><small>${fmtSize(it.s || 0)} · ${label} · on your phone</small></div>
      <span class="chev">${ic('chevron', 17)}</span>`);
    row.tabIndex = 0;
    row.onclick = async () => {
      if (it.k === 'pdf') {
        busy(true, 'Opening…');
        const data = it.p && host.readFile ? host.readFile(it.p) : (it.u && host.readUri ? host.readUri(it.u) : null);
        if (!data) { busy(false); return toast('Could not read that file'); }
        const rec = await saveToLibrary(it.n || 'document.pdf', b64ToBytes(data));
        busy(false);
        toast('Opened ' + rec.name);
        openReader(rec);
      } else {
        const ok = host.openUri ? host.openUri(it.u || it.p, mimeFromName(it.n)) : false;
        if (!ok) toast('No gallery app found to open this file');
      }
    };
    box.appendChild(row);
  });

  if (!items.length) {
    empty.innerHTML = `<span>${ic('folder', 26)}</span><b>No files found</b>Your phone storage has no documents, photos or videos yet.`;
    empty.classList.remove('hidden');
  }
}

function renderFiles() {
  if (state.libFilter === 'phone') { renderPhoneFiles(); return; }
  allFiles().then(list => {
    state.files = list;
    const q = state.libQ.trim().toLowerCase();
    let rows = list.filter(r => r.name.toLowerCase().includes(q));
    if (state.libFilter === 'fav') rows = rows.filter(r => r.favorite);
    else if (state.libFilter === 'recent') rows = rows.filter(r => Date.now() - (r.openedAt || 0) < 7 * 864e5);
    else if (state.libFilter === 'large') rows = rows.filter(r => (r.size || 0) > 5 * 1048576);

    const sorters = {
      newest: (a, b) => (b.openedAt || 0) - (a.openedAt || 0),
      oldest: (a, b) => (a.openedAt || 0) - (b.openedAt || 0),
      name: (a, b) => a.name.localeCompare(b.name),
      size: (a, b) => (b.size || 0) - (a.size || 0),
    };
    rows.sort(sorters[state.libSort] || sorters.newest);

    $('#libCount').textContent = `${rows.length} file${rows.length === 1 ? '' : 's'}`;
    $('#libSort').textContent = { newest: 'Newest', oldest: 'Oldest', name: 'Name', size: 'Largest' }[state.libSort];
    const box = $('#libList'); box.innerHTML = '';
    rows.forEach(r => box.appendChild(fileRow(r, { open: true })));
    $('#libEmpty').classList.toggle('hidden', rows.length > 0);
    const total = list.reduce((s, r) => s + (r.size || 0), 0);
    $('#aboutStorage') && ($('#aboutStorage').textContent =
      list.length ? `${list.length} document${list.length === 1 ? '' : 's'} · ${fmtSize(total)} on this device` : 'Empty');
  });
}

/* ---------- tools ---------- */
function toolTile(t, tone) {
  const b = el('button', 'tile', `
    <span class="ico">${ic(toolIcon(t.id), 21)}</span>
    <span>${t.name}</span>
    ${t.soon ? '<span class="soon">soon</span>' : ''}`);
  if (tone) b.dataset.tone = tone;
  b.onclick = () => openTool(t);
  return b;
}
function renderTools() {
  const root = $('#toolsRoot');
  root.innerHTML = '';
  const groups = ['Popular', 'Edit', 'Convert', 'Organize'];
  groups.forEach(g => {
    const items = TOOLS.filter(t => t.group === g);
    if (!items.length) return;
    root.appendChild(el('div', 'section-head', `<h2>${g}</h2><span class="tiny">${items.length} tools</span>`));
    const grid = el('div', 'grid wide');
    items.forEach(t => grid.appendChild(toolTile(t, TONES[g])));
    root.appendChild(grid);
  });
  root.appendChild(el('p', 'credit', 'All tools run on this device · <b>ASHOK BHATI</b>'));
}

async function openTool(tool) {
  showView('tool');
  $('#toolTitle').textContent = tool.name;
  const root = $('#toolRoot');
  root.innerHTML = '';
  if (!tool.run) {
    root.innerHTML = `<div class="empty" style="padding:34px 20px"><span>${ic(toolIcon(tool.id), 26)}</span>
      <b>${tool.name}</b>This tool is being packaged for the next release.</div>`;
    return;
  }
  try {
    await tool.run(root, {
      onDone: rec => { if (rec) openReader(rec); else showView('home'); },
      openFile: file => openToolFile(tool, file),
    });
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="empty" style="padding:30px 20px"><b>Something went wrong</b>${escapeHtml(e.message)}</div>`;
  }
}

export async function openToolFile(tool, file) {
  const bytes = await fileBytes(file);
  const rec = await saveToLibrary(file.name || tool.name + '.pdf', bytes);
  openReader(rec);
}

/* ---------- library storage ---------- */
export async function saveToLibrary(name, bytes, extra = {}) {
  const id = 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let pages = 0, thumb = '';
  try {
    const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    pages = doc.numPages;
    const pg = await doc.getPage(1);
    const vp = pg.getViewport({ scale: 0.25 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#fff' }).promise;
    thumb = c.toDataURL('image/jpeg', 0.6);
    c.width = 0;
  } catch (_) { /* encrypted or broken */ }
  const rec = {
    id, name: name || 'document.pdf', size: bytes.byteLength, pages, thumb,
    openedAt: Date.now(), page: 1, bytes, ...extra,
  };
  await putFile(rec);
  return rec;
}

async function openFromDevice() {
  const f = await pickFile('application/pdf', true);
  const files = Array.isArray(f) ? f : f ? [f] : [];
  if (!files.length) return;
  let last = null;
  for (const file of files) {
    const bytes = await fileBytes(file);
    last = await saveToLibrary(file.name || 'document.pdf', bytes);
  }
  toast(files.length === 1 ? 'Opened ' + last.name : `Added ${files.length} PDFs`);
  if (files.length === 1) openReader(last); else { renderHome(); showView('files'); }
}

/* ---------- phone storage browser (needs "All files" access) ---------- */
function folderOf(p) {
  const parts = String(p || '').replace(/^file:\/\//, '').split('/').filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : 'Phone storage';
}

function showDeviceFiles(host) {
  busy(true, 'Finding PDFs…');
  let items = [];
  try { items = JSON.parse(host.listPdfs() || '[]'); } catch (_) { }
  busy(false);
  const body = el('div');
  body.appendChild(el('p', 'note', items.length
    ? `${items.length} PDF${items.length === 1 ? '' : 's'} on this phone. Tap to open — the original stays where it is.`
    : 'No PDFs found. Use the system picker to open one from another app.'));
  const list = el('div', 'file-list');
  items.slice(0, 300).forEach(it => {
    const row = el('div', 'file-row', `
      <span class="fr-thumb">${ic('doc', 18)}</span>
      <div class="fr-body"><b>${escapeHtml(it.n)}</b><small>${fmtSize(it.s || 0)} · ${escapeHtml(folderOf(it.p))}</small></div>
      <span class="chev">${ic('chevron', 17)}</span>`);
    row.tabIndex = 0;
    row.onclick = async () => {
      busy(true, 'Opening…');
      const data = it.p ? host.readFile(it.p) : (it.u && host.readUri ? host.readUri(it.u) : null);
      if (!data) { busy(false); return toast('Could not read that file'); }
      const rec = await saveToLibrary(it.n || 'document.pdf', b64ToBytes(data));
      busy(false);
      s.close();
      toast('Opened ' + rec.name);
      openReader(rec);
    };
    list.appendChild(row);
  });
  body.appendChild(list);
  const s = sheet('Phone files', body);
  s.body.style.padding = '0 16px 22px';
  const alt = el('button', 'link', 'Use the system file picker instead');
  alt.style.cssText = 'display:block;margin:14px auto 0';
  alt.onclick = () => { s.close(); openFromDevice(); };
  body.appendChild(alt);
}

async function browseDeviceStorage() {
  const host = window.PdfMasterHost;
  if (!host || !host.listPdfs) return openFromDevice();
  if (!host.hasAllFiles || !host.hasAllFiles()) {
    modal({
      title: 'Allow file access',
      body: '<p class="note">PDF Master needs “All files” access to list the PDFs already on your phone — Downloads, Documents, WhatsApp folders and SD card. Nothing leaves your device.</p>',
      actions: [
        { label: 'Not now' },
        { label: 'Allow access', primary: true, onClick: () => { host.requestAllFiles(); return true; } },
      ],
    });
    return;
  }
  showDeviceFiles(host);
}

/* ---------- private space: PIN + fingerprint + AES-256 vault ---------- */
async function sha256hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function askPin(hasPin, legacy) {
  return new Promise(resolve => {
    let done = false;
    const finish = ok => { if (!done) { done = true; resolve(ok); } };
    const host = window.PdfMasterHost;
    let bio = false;
    try { bio = !!(hasPin && !legacy && host && host.canBiometric && host.canBiometric()); } catch (_) { bio = false; }
    const body = el('div', '', `
      <div class="field"><label>${hasPin ? 'Enter your PIN' : 'Create a PIN (4–6 digits)'}</label>
        <input id="vpin" type="password" inputmode="numeric" maxlength="6" placeholder="••••"
          autocomplete="off" style="letter-spacing:8px;font-size:20px"></div>
      ${hasPin ? '' : `<div class="field"><label>Confirm PIN</label>
        <input id="vpin2" type="password" inputmode="numeric" maxlength="6" placeholder="••••"
          autocomplete="off" style="letter-spacing:8px;font-size:20px"></div>`}
      <p class="note" id="vpinErr" style="min-height:18px"></p>
      ${hasPin ? '' : '<p class="note">Hidden files are encrypted with AES-256 using this PIN. If you forget the PIN the files cannot be recovered, so keep it somewhere safe.</p>'}`);
    const onBio = e => {
      if (!(e.detail && e.detail.ok)) return toast('Fingerprint cancelled');
      let ok = true;
      try { if (host && host.unlockVaultWithBiometric) ok = host.unlockVaultWithBiometric(); } catch (_) { ok = false; }
      if (ok) { finish(true); m.close(); }
      else toast('Fingerprint unlock failed — use your PIN');
    };
    if (bio) window.addEventListener('pdfmaster-biometric', onBio);
    const m = modal({
      title: hasPin ? 'Unlock private space' : 'Set a private PIN',
      body,
      onClose: () => { window.removeEventListener('pdfmaster-biometric', onBio); finish(false); },
      actions: [
        ...(bio ? [{ label: 'Fingerprint', onClick: () => { try { host.promptBiometric(); } catch (_) { } return true; } }] : []),
        { label: 'Cancel' },
        {
          label: hasPin ? 'Unlock' : 'Save PIN', primary: true,
          onClick: async b => {
            const v = $('#vpin', b).value.trim();
            if (!/^\d{4,6}$/.test(v)) { $('#vpinErr', b).textContent = 'The PIN must be 4–6 digits'; return true; }
            const nv = host && host.setupVault ? host : null;
            if (!hasPin) {
              const v2 = $('#vpin2', b).value.trim();
              if (v !== v2) { $('#vpinErr', b).textContent = 'The two PINs do not match'; return true; }
              if (nv) {
                if (!nv.setupVault(v)) { $('#vpinErr', b).textContent = 'Could not save the PIN — check the “All files” permission'; return true; }
              } else {
                localStorage.setItem('vaultPin', await sha256hex(v));
              }
              toast('Private PIN set · files are now encrypted');
              finish(true);
              return false;
            }
            if (nv && nv.unlockVault && nv.unlockVault(v)) { finish(true); return false; }
            // one-time upgrade from the older SHA-256 PIN file
            const legacyHash = legacy ? localStorage.getItem('vaultPin') : null;
            if (legacyHash && await sha256hex(v) === legacyHash) {
              try { if (nv) nv.setupVault(v); } catch (_) { }
              toast('Vault upgraded to AES-256');
              finish(true);
              return false;
            }
            $('#vpinErr', b).textContent = 'Wrong PIN — try again';
            return true;
          },
        },
      ],
    });
  });
}

export async function ensureVaultUnlocked() {
  if (vaultUnlocked) return true;
  const host = window.PdfMasterHost;
  let hasPin = false, legacy = false;
  try {
    if (host && host.hasVaultPin) {
      hasPin = !!host.hasVaultPin();
      if (hasPin) {
        try {
          const g = host.getPin ? host.getPin() : null;
          legacy = !!g && /^[0-9a-f]{64}$/i.test(g);
          if (legacy) localStorage.setItem('vaultPin', g);
        } catch (_) { /* ignore */ }
      }
    } else if (host && host.getPin) {
      const g = host.getPin();
      if (g) {
        legacy = /^[0-9a-f]{64}$/i.test(g);
        if (legacy) localStorage.setItem('vaultPin', g);
        hasPin = true;
      }
    }
  } catch (_) { /* browser preview */ }
  if (!hasPin) hasPin = !!localStorage.getItem('vaultPin');
  const ok = await askPin(hasPin, legacy);
  if (ok) vaultUnlocked = true;
  return ok;
}

export async function openPrivateSpace() {
  const host = window.PdfMasterHost;
  if (host && host.hasAllFiles && !host.hasAllFiles()) {
    modal({
      title: 'Allow file access',
      body: '<p class="note">Private space lives in hidden phone storage. Grant “All files” access to unlock your encrypted photos and videos — nothing leaves your device.</p>',
      actions: [
        { label: 'Not now' },
        { label: 'Allow access', primary: true, onClick: () => { host.requestAllFiles(); return true; } },
      ],
    });
    return;
  }
  const ok = await ensureVaultUnlocked();
  if (!ok) return;
  showView('tool');
  $('#toolTitle').textContent = 'Private space';
  const root = $('#toolRoot');
  root.innerHTML = '';
  try {
    await T.vaultTool(root);
  } catch (e) {
    root.innerHTML = `<div class="empty" style="padding:30px 20px"><b>Could not open private space</b>${escapeHtml(e.message)}</div>`;
  }
}

/* ---------- about ---------- */
async function renderAbout() {
  const list = await allFiles().catch(() => []);
  const total = list.reduce((s, r) => s + (r.size || 0), 0);
  $('#aboutStorage').textContent = list.length
    ? `${list.length} document${list.length === 1 ? '' : 's'} · ${fmtSize(total)} on this device`
    : 'No documents yet';
}
/* ---------- themes ---------- */
const PALETTES = {
  paper:  { label: 'Paper',  dark: false, bg: '#f5f3ee', accent: '#d9480f' },
  ocean:  { label: 'Ocean',  dark: false, bg: '#eef3f8', accent: '#0b6bcb' },
  ink:    { label: 'Ink',    dark: true,  bg: '#121315', accent: '#f5b942' },
  forest: { label: 'Forest', dark: true,  bg: '#0e1511', accent: '#5fd68a' },
  amoled: { label: 'AMOLED', dark: true,  bg: '#000000', accent: '#4cc9f0' },
};
const currentPalette = () => document.documentElement.dataset.palette in PALETTES ? document.documentElement.dataset.palette : 'paper';
function syncSwitches() {
  const dark = PALETTES[currentPalette()].dark;
  const reduced = document.documentElement.dataset.motion === 'reduced';
  $('#swTheme')?.classList.toggle('on', dark);
  $('#swMotion')?.classList.toggle('on', reduced);
  $('#swTheme')?.setAttribute('aria-checked', String(dark));
  $('#swMotion')?.setAttribute('aria-checked', String(reduced));
  $$('#themeGrid .theme-sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.p === currentPalette())));
}
function applyPalette(name) {
  const p = PALETTES[name] ? name : 'paper';
  const root = document.documentElement;
  root.dataset.palette = p;
  root.dataset.theme = PALETTES[p].dark ? 'dark' : 'light';
  try {
    localStorage.setItem('palette', p);
    localStorage.setItem(PALETTES[p].dark ? 'lastDark' : 'lastLight', p);
  } catch (_) { }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', PALETTES[p].bg);
  const btn = $('#btnTheme');
  if (btn) btn.innerHTML = ic(PALETTES[p].dark ? 'sun' : 'moon', 20);
  if (btn) btn.setAttribute('aria-label', PALETTES[p].dark ? 'Switch to light theme' : 'Switch to dark theme');
  try {   // keep the Android status bar in step with the theme
    const SB = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StatusBar;
    if (SB) { SB.setBackgroundColor({ color: PALETTES[p].bg }); SB.setStyle({ style: PALETTES[p].dark ? 'DARK' : 'LIGHT' }); }
  } catch (_) { }
  syncSwitches();
}
function toggleDark() {
  const dark = PALETTES[currentPalette()].dark;
  const last = localStorage.getItem(dark ? 'lastLight' : 'lastDark');
  applyPalette(PALETTES[last] && PALETTES[last].dark !== dark ? last : (dark ? 'paper' : 'ink'));
}
function buildThemeGrid() {
  const g = $('#themeGrid');
  if (!g) return;
  g.innerHTML = '';
  Object.entries(PALETTES).forEach(([id, p]) => {
    const b = el('button', 'theme-sw', `<i style="background:${p.bg};--sw-accent:${p.accent}"></i>${p.label}`);
    b.dataset.p = id;
    b.setAttribute('aria-label', p.label + ' theme');
    b.onclick = () => applyPalette(id);
    g.appendChild(b);
  });
}

/* ---------- boot ---------- */
if (localStorage.getItem('motion') === 'reduced') document.documentElement.dataset.motion = 'reduced';

function wire() {
  hydrateAll();
  buildThemeGrid();
  applyPalette(currentPalette());

  $$('[data-back]').forEach(b => b.onclick = goBack);
  $$('#tabbar button').forEach(b => b.onclick = () => {
    const go = b.dataset.go;
    if (go === 'scan') { openTool(TOOLS.find(t => t.id === 'scan')); return; }
    state.back = [];
    showView(go, false);
  });

  $('#btnTheme').onclick = toggleDark;
  $('#btnAbout').onclick = () => showView('about');
  $('#swTheme').onclick = toggleDark;
  $('#swMotion').onclick = () => {
    const on = document.documentElement.dataset.motion === 'reduced';
    if (on) { delete document.documentElement.dataset.motion; localStorage.setItem('motion', 'full'); }
    else { document.documentElement.dataset.motion = 'reduced'; localStorage.setItem('motion', 'reduced'); }
    syncSwitches();
  };
  $('#btnClearLib').onclick = () => {
    import('./core.js').then(({ modal }) => {
      modal({
        title: 'Clear library?',
        body: '<p class="note">Removes every document saved in PDF Master on this phone. Files you exported stay in your Downloads or Documents folder.</p>',
        actions: [
          { label: 'Cancel' },
          {
            label: 'Clear', primary: true, onClick: async () => {
              await clearFiles(); toast('Library cleared');
              renderHome(); renderAbout();
            },
          },
        ],
      });
    });
  };

  $('#nameInput').oninput = e => {
    localStorage.setItem('userName', e.target.value.slice(0, 24));
    applyName();
  };
  $('#btnOpenPdf').onclick = openFromDevice;
  $('#btnBrowse').onclick = browseDeviceStorage;

  // Swipe down on the More page to jump straight into the private space
  const aboutView = $('#view-about');
  let pullY = null;
  aboutView.addEventListener('touchstart', e => {
    pullY = e.touches[0] ? e.touches[0].clientY : null;
  }, { passive: true });
  aboutView.addEventListener('touchend', e => {
    const t = e.changedTouches[0];
    const atTop = window.scrollY <= 6 && !document.getElementById('overlay').classList.contains('open') && !document.getElementById('readerSheet').classList.contains('open');
    if (pullY != null && t && t.clientY - pullY > 90 && atTop) openPrivateSpace();
    pullY = null;
  }, { passive: true });
  $('#btnQuickScan').onclick = () => openTool(TOOLS.find(t => t.id === 'scan'));
  $('#btnQuickMerge').onclick = () => openTool(TOOLS.find(t => t.id === 'merge'));
  $('#btnToolsScan').onclick = () => openTool(TOOLS.find(t => t.id === 'scan'));
  $('#btnSeeAll').onclick = () => showView('files');
  $('#btnAllTools').onclick = () => showView('tools');

  $('#homeSearch').oninput = e => {
    state.q = e.target.value;
    $('#searchClear').classList.toggle('hidden', !state.q);
    renderHome();
  };
  $('#searchClear').onclick = () => {
    state.q = ''; $('#homeSearch').value = '';
    $('#searchClear').classList.add('hidden');
    renderHome();
  };
  $('#btnExitSearch').onclick = () => { state.q = ''; $('#homeSearch').value = ''; renderHome(); };

  $('#libSearch').oninput = e => { state.libQ = e.target.value; renderFiles(); };
  $('#libFilters').onclick = e => {
    const chip = e.target.closest('.chip'); if (!chip) return;
    state.libFilter = chip.dataset.filter;
    $$('#libFilters .chip').forEach(c => c.classList.toggle('active', c === chip));
    renderFiles();
  };
  $('#libSort').onclick = () => {
    const order = ['newest', 'name', 'size', 'oldest'];
    state.libSort = order[(order.indexOf(state.libSort) + 1) % order.length];
    renderFiles();
  };

  syncSwitches();

  // Android hardware back button: close overlays first, then navigate back
  const AppPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (AppPlugin) {
    AppPlugin.addListener('backButton', () => {
      const ov = $('#overlay');
      const sheetEl = $('#readerSheet');
      if (ov && ov.classList.contains('open')) { document.getElementById('modalClose')?.click(); return; }
      if (sheetEl && sheetEl.classList.contains('open')) { document.getElementById('sheetClose')?.click(); return; }
      if (state.view === 'reader' && readerChromeOpen()) return;
      if (state.view !== 'home') { goBack(); return; }
      AppPlugin.exitApp();
    });
  }

  // PDFs opened from another app ("Open with PDF Master" / default viewer)
  const takeHostIntent = async () => {
    const host = window.PdfMasterHost;
    if (!host || !host.takeData) return;
    try {
      const name = host.takeName() || 'Opened PDF.pdf';
      const data = host.takeData();
      if (!data) return;
      const rec = await saveToLibrary(name, b64ToBytes(data));
      toast('Opened ' + rec.name);
      openReader(rec);
      renderHome();
    } catch (e) { toast('Could not open that file'); }
  };
  window.addEventListener('pdfmaster-intent', takeHostIntent);
  setTimeout(takeHostIntent, 450);

  // vault lock request coming from the vault tool
  window.addEventListener('pdfmaster-lock', () => {
    vaultUnlocked = false;
    try { if (window.PdfMasterHost && window.PdfMasterHost.lockVault) window.PdfMasterHost.lockVault(); } catch (_) { }
    toast('Private space locked');
    showView('about');
  });
}

async function boot() {
  wire();
  await renderHome();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // When a new worker replaces an existing one (i.e. after an app update),
    // reload once so the fresh HTML/CSS/JS is used immediately instead of on
    // the next launch. A first-ever install has no controller and is skipped.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      const last = +(sessionStorage.getItem('swRefreshAt') || 0);
      if (Date.now() - last < 8000) return;
      sessionStorage.setItem('swRefreshAt', String(Date.now()));
      location.reload();
    });
    navigator.serviceWorker.register('sw.js')
      .then(reg => { reg.update().catch(() => { }); })
      .catch(() => { });
  }
  const p = new URLSearchParams(location.search).get('open');
  if (p) { const rec = await getFile(p); if (rec) openReader(rec); }
}
boot();

export { TOOLS, state };
window.PDFMASTER = { saveToLibrary, openReader, TOOLS, showView, hydrateIcons, canBrowseDevice, openPrivateSpace, ensureVaultUnlocked };
