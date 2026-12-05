/* app.js — shell, navigation, home, tools catalogue */
import { $, $$, el, toast, pickFile, modal, fileBytes, saveBytes, kb, baseName, escapeHtml } from './core.js';
import { allFiles, delFile, clearFiles, putFile, getFile } from './db.js';
import { openReader } from './reader.js';
import * as T from './tools.js';

const state = { view: 'home', back: [] };

const TOOLS = [
  // --- Popular ---
  { id: 'scan', name: 'Smart Scan', icon: '🖨️', group: 'Popular', run: T.scanTool },
  { id: 'idcard', name: 'Scan ID Card', icon: '🪪', group: 'Popular', run: T.idCardTool },
  { id: 'import', name: 'Import PDF', icon: '📂', group: 'Popular', run: T.importTool },
  { id: 'print', name: 'Print PDF', icon: '🖨️', group: 'Popular', run: T.printTool },
  // --- Edit ---
  { id: 'merge', name: 'Merge PDF', icon: '🗂️', group: 'Edit', run: T.mergeTool },
  { id: 'compress', name: 'Compress', icon: '🗜️', group: 'Edit', run: T.compressTool },
  { id: 'doodle', name: 'Doodle', icon: '🖊️', group: 'Edit', run: T.doodleTool },
  { id: 'addtext', name: 'Add Text', icon: '🅣', group: 'Edit', run: T.addTextTool },
  { id: 'sign', name: 'Signature', icon: '✒️', group: 'Edit', run: T.signTool },
  { id: 'lock', name: 'Lock PDF', icon: '🔒', group: 'Edit', run: T.lockTool },
  { id: 'unlock', name: 'Unlock PDF', icon: '🔓', group: 'Edit', run: T.unlockTool },
  // --- Convert ---
  { id: 'img2pdf', name: 'Image to PDF', icon: '🖼️', group: 'Convert', run: T.img2pdfTool },
  { id: 'docx2pdf', name: 'Docx to PDF', icon: '📄', group: 'Convert', run: T.docx2pdfTool },
  { id: 'txt2pdf', name: 'Text to PDF', icon: '📝', group: 'Convert', run: T.txt2pdfTool },
  { id: 'pdf2jpg', name: 'PDF to JPG', icon: '🏞️', group: 'Convert', run: T.pdf2jpgTool },
  { id: 'pdf2word', name: 'PDF to Word', icon: '📘', group: 'Convert', run: T.pdf2wordTool },
  { id: 'pdf2text', name: 'PDF to Text', icon: '🔤', group: 'Convert', run: T.pdf2textTool },
  { id: 'ppt2pdf', name: 'PPT to PDF', icon: '📊', group: 'Convert', soon: true },
  { id: 'pdf2ppt', name: 'PDF to PPT', icon: '📈', group: 'Convert', soon: true },
  // --- Organize ---
  { id: 'split', name: 'Split PDF', icon: '✂️', group: 'Organize', run: T.splitTool },
  { id: 'rotate', name: 'Rotate', icon: '🔄', group: 'Organize', run: T.rotateTool },
  { id: 'delpages', name: 'Delete Pages', icon: '🗑️', group: 'Organize', run: T.deletePagesTool },
  { id: 'reorder', name: 'Reorder', icon: '🔀', group: 'Organize', run: T.reorderTool },
  { id: 'pagenum', name: 'Page Numbers', icon: '🔢', group: 'Organize', run: T.pageNumTool },
  { id: 'watermark', name: 'Watermark', icon: '💧', group: 'Organize', run: T.watermarkTool },
  // --- Extra ---
  { id: 'extract', name: 'Extract Pages', icon: '📑', group: 'Organize', run: T.extractTool },
  { id: 'meta', name: 'Properties', icon: 'ℹ️', group: 'Edit', run: T.metaTool },
];

/* ---------- view switching ---------- */
export function showView(id, opts = {}) {
  if (id !== state.view) {
    if (opts.noBack || state.view === 'home') state.back = [{ v: state.view }];
    else state.back = [{ v: state.view }];
  }
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + id));
  state.view = id;
  const tabs = $('#tabbar');
  const noTab = id === 'reader' || id === 'tool' || id === 'tools' || id === 'about';
  tabs.classList.toggle('hidden', noTab);
  document.body.style.paddingBottom = noTab ? '0' : '';
  window.scrollTo(0, 0);
}
function goHome() { showView('home'); renderHome(); }
function goTools() { showView('tools'); renderTools(); }
function goAbout() {
  showView('about');
  const root = document.getElementById('toolsRoot');
  // about uses tools view when triggered from tab; handled below
}

/* ---------- home ---------- */
async function renderHome() {
  const list = await allFiles();
  const box = $('#recentList');
  const empty = $('#recentEmpty');
  box.innerHTML = '';
  empty.classList.toggle('hidden', list.length > 0);
  list.slice(0, 8).forEach(rec => {
    const b = el('button', 'recent-item',
      `${rec.thumb ? `<img class="thumb" src="${rec.thumb}" alt="">` : '<div class="thumb"></div>'}
       <div style="flex:1;min-width:0"><b>${escapeHtml(rec.name)}</b>
       <small class="muted">${rec.pages} pages · ${kb(rec.size)} · ${new Date(rec.openedAt).toLocaleDateString()}</small></div>
       <span class="muted" style="padding:6px">›</span>`);
    b.onclick = () => openReader(rec);
    b.oncontextmenu = async e => {
      e.preventDefault();
      await delFile(rec.id);
      toast('Removed from library');
      renderHome();
    };
    box.appendChild(b);
  });

  const q = $('#quickGrid');
  q.innerHTML = '';
  ['scan', 'merge', 'compress', 'sign', 'img2pdf', 'pdf2jpg'].forEach(id => {
    const t = TOOLS.find(x => x.id === id);
    const tile = el('button', 'tile', `<div class="ico">${t.icon}</div><span>${t.name}</span>`);
    tile.onclick = () => openTool(t);
    q.appendChild(tile);
  });
}

/* ---------- tools catalogue ---------- */
function renderTools() {
  const root = $('#toolsRoot');
  root.innerHTML = '';
  const groups = ['Popular', 'Edit', 'Convert', 'Organize'];
  groups.forEach(g => {
    const items = TOOLS.filter(t => t.group === g);
    if (!items.length) return;
    root.appendChild(el('div', 'section-head', `<h2>${g}</h2>`));
    const grid = el('div', 'grid');
    items.forEach(t => {
      const tile = el('button', 'tile', `<div class="ico">${t.icon}</div><span>${t.name}</span>${t.soon ? '<span class="soon">coming soon</span>' : ''}`);
      tile.onclick = () => openTool(t);
      grid.appendChild(tile);
    });
    root.appendChild(grid);
  });
}

async function openTool(tool) {
  showView('tool');
  $('#toolTitle').textContent = tool.name;
  const root = $('#toolRoot');
  root.innerHTML = '';
  if (tool.soon) {
    root.innerHTML = `<div class="note" style="font-size:14px;line-height:1.7">
      <b style="color:var(--text);font-size:17px">${tool.name}</b><br>
      This converter needs a layout engine that is still being packaged for offline use.
      It is planned for the next release.<br><br>
      Meanwhile use <b>Image to PDF</b> or <b>PDF to JPG</b> for slide decks exported as images.</div>`;
    return;
  }
  try {
    await tool.run(root, {
      onDone: (rec) => { if (rec) openReader(rec); else goHome(); },
      openFile: file => openToolFile(tool, file),
    });
  } catch (e) {
    console.error(e);
    root.innerHTML = `<p class="note">Something went wrong: ${escapeHtml(e.message)}</p>`;
  }
}

/* open a produced PDF straight into the reader */
export async function openToolFile(tool, file) {
  const bytes = await fileBytes(file);
  const rec = await saveToLibrary(file.name || tool.name + '.pdf', bytes);
  openReader(rec);
}

export async function saveToLibrary(name, bytes, extra = {}) {
  const id = 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let pages = 0, thumb = '';
  try {
    const pdfjsDoc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    pages = pdfjsDoc.numPages;
    const pg = await pdfjsDoc.getPage(1);
    const vp = pg.getViewport({ scale: 0.25 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    thumb = c.toDataURL('image/jpeg', 0.6);
  } catch (_) { /* encrypted / broken */ }
  const rec = {
    id, name: name || 'document.pdf', size: bytes.byteLength, pages, thumb,
    openedAt: Date.now(), page: 1, bytes, ...extra,
  };
  await putFile(rec);
  return rec;
}

/* ---------- nav wiring ---------- */
$$('[data-back]').forEach(b => b.onclick = () => {
  if (document.querySelector('.drawer.open')) return;
  if (state.view === 'reader') { goHome(); return; }
  goHome();
});
$$('#tabbar button').forEach(b => b.onclick = () => {
  const go = b.dataset.go;
  $$('#tabbar button').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  if (go === 'home') goHome();
  else if (go === 'tools') goTools();
  else if (go === 'scan') openTool(TOOLS.find(t => t.id === 'scan'));
  else if (go === 'about') {
    showView('tools');
    $('#toolTitle').textContent = 'About';
    const root = $('#toolRoot');
    root.innerHTML = `<div class="note">
      <b style="font-size:18px;color:var(--text)">PDF Master</b><br>
      Crafted by <b style="color:var(--accent)">ASHOK BHATI</b><br><br>
      Offline PDF reader &amp; editor. Everything runs on your device — no uploads, no account, no tracking.<br><br>
      Reader · Annotate · Merge · Split · Compress · Sign · Scan · Convert<br><br>
      Powered by pdf.js and pdf-lib. Built as a PWA + Capacitor Android app.<br><br>
      <span class="muted">Version 1.0.0 · © 2026 ASHOK BHATI</span></div>`;
  }
});

/* ---------- theme ---------- */
const savedTheme = localStorage.getItem('theme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
$('#btnTheme').onclick = () => {
  const cur = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = cur;
  localStorage.setItem('theme', cur);
};

/* ---------- actions ---------- */
$('#btnOpenPdf').onclick = async () => {
  const f = await pickFile('application/pdf');
  if (!f) return;
  const bytes = await fileBytes(f);
  const rec = await saveToLibrary(f.name, bytes);
  openReader(rec);
};
$('#btnClearRecent').onclick = async () => {
  await clearFiles();
  toast('Library cleared');
  renderHome();
};

async function boot() {
  renderHome();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // deep link: ?open=<id>
  const p = new URLSearchParams(location.search).get('open');
  if (p) { const rec = await getFile(p); if (rec) openReader(rec); }
}
boot();

export { TOOLS, state, renderHome };
// debug / integration hook
window.PDFMASTER = { saveToLibrary, openReader, TOOLS, showView };
