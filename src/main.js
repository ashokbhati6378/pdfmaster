import { Capacitor } from '@capacitor/core';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './style.css';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const $ = (s, r = document) => r.querySelector(s);
const state = { theme: localStorage.getItem('theme') || 'dark', file: null, pdf: null, page: 1, zoom: 1 };
const DB = 'pdf-master-library';
const iconPaths = {
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5v14A2.5 2.5 0 0 1 6.5 17H20"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  merge: '<path d="M7 3v6a5 5 0 0 0 5 5h5"/><path d="m14 10 3 4-3 4"/><path d="M7 21v-2"/>',
  split: '<path d="M4 4h7v7H4zM13 13h7v7h-7z"/><path d="M20 4h-2a5 5 0 0 0-5 5v6a5 5 0 0 1-5 5H4"/>',
  rotate: '<path d="M20 7v5h-5"/><path d="M20 12a8 8 0 1 0 2 5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/>',
  text: '<path d="M4 7V4h16v3M12 4v16m-4 0h8"/>',
  share: '<path d="M12 16V3m0 0L7 8m5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/>',
  moon: '<path d="M20.8 14.2A8.5 8.5 0 0 1 9.8 3.2 8.5 8.5 0 1 0 20.8 14.2z"/>',
  signature: '<path d="M3 17c4-1 5-9 8-9 2 0 0 6 2 6 1 0 2-2 3-2 2 0 2 4 5 4"/><path d="M3 21h18"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>'
};
function icon(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + iconPaths[name] + '</svg>'; }
function escape(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function humanSize(n) { return n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
function baseName(s) { return String(s || 'document.pdf').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_'); }
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2300); }
function busy(on, msg) { $('#busyLabel').textContent = msg || 'Working…'; $('#busy').classList.toggle('hidden', !on); }

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('docs', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function allDocs() {
  const d = await openDb();
  const result = await new Promise((resolve, reject) => {
    const r = d.transaction('docs').objectStore('docs').getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  d.close();
  return result.sort((a, b) => b.opened - a.opened);
}
async function saveDoc(file) {
  const d = await openDb();
  const item = { id: crypto.randomUUID(), name: file.name, size: file.size, opened: Date.now(), blob: file };
  await new Promise((resolve, reject) => {
    const tx = d.transaction('docs', 'readwrite');
    tx.objectStore('docs').put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  d.close();
  return item;
}
async function docById(id) {
  const d = await openDb();
  const item = await new Promise((resolve, reject) => {
    const r = d.transaction('docs').objectStore('docs').get(id);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  d.close();
  return item;
}
async function deleteDoc(id) {
  const d = await openDb();
  await new Promise(resolve => {
    const tx = d.transaction('docs', 'readwrite');
    tx.objectStore('docs').delete(id);
    tx.oncomplete = resolve;
  });
  d.close();
  renderRecent();
  renderLibrary();
}
async function pickedFiles(types, multiple = false) {
  if (Capacitor.isNativePlatform()) {
    const nativeTypes = types.map(t => t.split(',')[0].trim());
    const result = await FilePicker.pickFiles({ types: nativeTypes, multiple, readData: false });
    return Promise.all((result.files || []).map(async f => {
      const blob = await (await fetch(f.webPath)).blob();
      return new File([blob], f.name || 'document.pdf', { type: f.mimeType || blob.type });
    }));
  }
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = types.join(','); input.multiple = multiple;
    input.onchange = () => resolve(Array.from(input.files || []));
    input.click();
  });
}
async function openPdf(file) {
  if (!file || (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf'))) return toast('Choose a PDF file.');
  try {
    busy(true, 'Opening your PDF…');
    const record = await saveDoc(file);
    state.file = { id: record.id, name: file.name, blob: file };
    state.pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    state.page = 1; state.zoom = 1;
    $('#readerName').textContent = file.name;
    $('#readerInfo').textContent = state.pdf.numPages + (state.pdf.numPages === 1 ? ' page' : ' pages') + ' · ' + humanSize(file.size);
    screen('reader');
    await renderPage();
    renderRecent();
  } catch (e) {
    console.error(e);
    toast('This PDF could not be opened.');
  } finally { busy(false); }
}
async function openSaved(id) {
  const d = await docById(id);
  if (d && d.blob) await openPdf(d.blob);
}
async function renderRecent(filter = '') {
  const list = (await allDocs()).filter(x => x.name.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 6);
  const host = $('#recentList');
  if (!host) return;
  host.innerHTML = list.length ? list.map(rowHtml).join('') : '<div class="empty-state glass"><span class="empty-mark">' + icon('book') + '</span><b>' + (filter ? 'No matches found' : 'Your library is ready') + '</b><small>Choose a PDF from your phone to start reading.</small></div>';
  host.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openSaved(b.dataset.open));
  host.querySelectorAll('[data-delete]').forEach(b => b.onclick = e => { e.stopPropagation(); deleteDoc(b.dataset.delete); });
}
function rowHtml(f) {
  return '<article class="file-row glass"><button class="file-open" data-open="' + f.id + '"><span class="pdf-mini"><b>PDF</b><i></i><i></i><i></i></span><span class="file-label"><b>' + escape(f.name) + '</b><small>' + humanSize(f.size) + ' · ' + new Date(f.opened).toLocaleDateString() + '</small></span>' + icon('chevron') + '</button><button class="delete-doc" data-delete="' + f.id + '" aria-label="Remove">' + icon('close') + '</button></article>';
}
async function renderLibrary() {
  const list = await allDocs();
  const host = $('#libraryList');
  if (!host) return;
  host.innerHTML = list.length ? list.map(rowHtml).join('') : '<div class="empty-state glass"><b>No PDFs yet</b><small>Open a document from your phone and it will appear here.</small></div>';
  host.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openSaved(b.dataset.open));
  host.querySelectorAll('[data-delete]').forEach(b => b.onclick = e => { e.stopPropagation(); deleteDoc(b.dataset.delete); });
}
function screen(name) {
  document.querySelectorAll('.screen').forEach(v => v.classList.toggle('active', v.id === name + 'Screen'));
  document.querySelectorAll('.nav-button').forEach(v => v.classList.toggle('active', v.dataset.screen === name));
  $('.bottom-nav').classList.toggle('hidden', name === 'reader');
  if (name === 'library') renderLibrary();
}
async function renderPage() {
  const page = await state.pdf.getPage(state.page);
  const viewport = page.getViewport({ scale: state.zoom });
  const canvas = document.createElement('canvas');
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width * ratio);
  canvas.height = Math.floor(viewport.height * ratio);
  canvas.style.width = Math.floor(viewport.width) + 'px';
  canvas.style.height = Math.floor(viewport.height) + 'px';
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  $('#pageStage').replaceChildren(canvas);
  await page.render({ canvasContext: ctx, viewport }).promise;
  $('#pageNumber').textContent = state.page + ' / ' + state.pdf.numPages;
  $('#zoomLabel').textContent = Math.round(state.zoom * 100) + '%';
  $('#previousPage').disabled = state.page <= 1;
  $('#nextPage').disabled = state.page >= state.pdf.numPages;
}
async function searchText(q) {
  if (!q.trim() || !state.pdf) { $('#searchResult').textContent = ''; return; }
  $('#searchResult').textContent = 'Searching…';
  for (let i = 1; i <= state.pdf.numPages; i++) {
    const t = await (await state.pdf.getPage(i)).getTextContent();
    if (t.items.map(x => x.str).join(' ').toLowerCase().includes(q.toLowerCase())) {
      state.page = i; await renderPage(); $('#searchResult').textContent = 'Found on page ' + i; return;
    }
  }
  $('#searchResult').textContent = 'No matches';
}
function toolCards() {
  const list = [
    ['merge', 'Merge PDFs', 'Combine selected files', 'merge'],
    ['extract', 'Extract pages', 'Save chosen page ranges', 'split'],
    ['rotate', 'Rotate pages', 'Turn pages by 90 degrees', 'rotate'],
    ['images', 'Images to PDF', 'Create a PDF from photos', 'image'],
    ['text', 'PDF to text', 'Extract selectable text', 'text'],
    ['numbers', 'Page numbers', 'Number every page', 'book'],
    ['watermark', 'Watermark', 'Add a light text mark', 'signature'],
    ['sign', 'Typed signature', 'Add your name to pages', 'signature']
  ];
  return list.map(x => '<button class="tool-card glass" data-tool="' + x[0] + '"><span class="tool-icon">' + icon(x[3]) + '</span><span><b>' + x[1] + '</b><small>' + x[2] + '</small></span>' + icon('chevron') + '</button>').join('');
}
function renderShell() {
  document.documentElement.dataset.theme = state.theme;
  $('#app').innerHTML =
    '<main class="app-shell">' +
    '<section id="homeScreen" class="screen active">' +
    '<header class="topbar"><div class="brand-mark">P<span>·</span></div><div class="brand"><b>PDF MASTER</b><small>by ASHOK BHATI</small></div><button id="themeButton" class="icon-button glass">' + icon(state.theme === 'dark' ? 'sun' : 'moon') + '</button></header>' +
    '<div class="welcome"><p class="eyebrow">YOUR DOCUMENT SPACE</p><h1>Read with<br><em>room to think.</em></h1><p>Your PDFs stay on your device. Open a file to begin.</p></div>' +
    '<button id="openPdf" class="open-card glass"><span class="open-icon">' + icon('plus') + '</span><span><b>Open a PDF</b><small>Browse files on your phone</small></span>' + icon('chevron') + '</button>' +
    '<label class="search-box glass">' + icon('search') + '<input id="librarySearch" placeholder="Search your library"><span class="search-key">⌕</span></label>' +
    '<div class="section-head"><div><p class="eyebrow">PICK UP WHERE YOU LEFT OFF</p><h2>Recent documents</h2></div><button class="link-button" id="allFiles">All files ' + icon('chevron') + '</button></div><div id="recentList" class="recent-list"></div>' +
    '<div class="section-head tools-head"><div><p class="eyebrow">MADE FOR EVERYDAY WORK</p><h2>Quick tools</h2></div><button class="link-button" id="allTools">See all ' + icon('chevron') + '</button></div><div class="tool-grid" id="quickTools"></div>' +
    '<p class="privacy-note">' + icon('folder') + ' Files are opened only when you choose them.</p></section>' +
    '<section id="libraryScreen" class="screen"><header class="sub-head"><button class="icon-button glass back">' + icon('back') + '</button><div><p class="eyebrow">ON THIS DEVICE</p><h1>My library</h1></div><button class="icon-button glass" id="libraryOpen">' + icon('plus') + '</button></header><div class="library-note glass">Your library holds PDFs you opened here. Choose files from your phone any time.</div><div id="libraryList" class="recent-list"></div></section>' +
    '<section id="toolsScreen" class="screen"><header class="sub-head"><button class="icon-button glass back">' + icon('back') + '</button><div><p class="eyebrow">PDF WORKSPACE</p><h1>Tools</h1></div></header><div class="tool-list">' + toolCards() + '</div></section>' +
    '<section id="readerScreen" class="screen reader-screen"><header class="reader-head"><button class="icon-button glass back">' + icon('back') + '</button><div class="reader-title"><b id="readerName">document.pdf</b><small id="readerInfo">PDF</small></div><button id="findButton" class="icon-button glass">' + icon('search') + '</button><button id="shareButton" class="icon-button glass">' + icon('share') + '</button></header>' +
    '<div id="readerSearch" class="reader-search hidden"><input id="findInput" placeholder="Find in document"><span id="searchResult"></span></div>' +
    '<div class="reader-toolbar glass"><button id="zoomOut" class="toolbar-button">−</button><span id="zoomLabel">100%</span><button id="zoomIn" class="toolbar-button">+</button><i></i><button id="previousPage" class="toolbar-button">‹</button><span id="pageNumber">1 / 1</span><button id="nextPage" class="toolbar-button">›</button><button id="nightButton" class="toolbar-button">' + icon('moon') + '</button></div><div id="pageStage" class="page-stage"></div></section>' +
    '<nav class="bottom-nav glass"><button class="nav-button active" data-screen="home">' + icon('book') + '<span>Home</span></button><button class="nav-button" data-screen="library">' + icon('folder') + '<span>Library</span></button><button class="nav-button" data-screen="tools">' + icon('grid') + '<span>Tools</span></button></nav></main>' +
    '<div id="busy" class="busy hidden"><div class="spinner"></div><p id="busyLabel">Working…</p></div><div id="toast" class="toast"></div>';
  $('#quickTools').innerHTML = toolCards().split('</button>').slice(0, 4).join('</button>') + '</button>';
  bind();
  renderRecent();
}
function bind() {
  $('#themeButton').onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', state.theme);
    document.documentElement.dataset.theme = state.theme;
    $('#themeButton').innerHTML = icon(state.theme === 'dark' ? 'sun' : 'moon');
  };
  $('#openPdf').onclick = async () => { try { const f = await pickedFiles(['application/pdf,.pdf']); await openPdf(f[0]); } catch (e) { toast('Could not open the file.'); } };
  $('#libraryOpen').onclick = $('#openPdf').onclick;
  $('#allFiles').onclick = () => screen('library');
  $('#allTools').onclick = () => screen('tools');
  document.querySelectorAll('.back').forEach(b => b.onclick = () => screen('home'));
  document.querySelectorAll('.nav-button').forEach(b => b.onclick = () => screen(b.dataset.screen));
  $('#librarySearch').oninput = e => renderRecent(e.target.value);
  $('#findButton').onclick = () => { $('#readerSearch').classList.toggle('hidden'); $('#findInput').focus(); };
  $('#findInput').oninput = e => searchText(e.target.value);
  $('#zoomOut').onclick = () => { state.zoom = Math.max(.55, state.zoom - .15); renderPage(); };
  $('#zoomIn').onclick = () => { state.zoom = Math.min(2.2, state.zoom + .15); renderPage(); };
  $('#previousPage').onclick = () => { state.page = Math.max(1, state.page - 1); renderPage(); };
  $('#nextPage').onclick = () => { state.page = Math.min(state.pdf.numPages, state.page + 1); renderPage(); };
  $('#nightButton').onclick = () => $('#pageStage').classList.toggle('night');
  $('#shareButton').onclick = () => state.file && saveBlob(state.file.blob, state.file.name);
  $('#pdfInput').onchange = e => { if (e.target.files[0]) openPdf(e.target.files[0]); e.target.value = ''; };
  $('#imageInput').onchange = e => { const list = Array.from(e.target.files || []); if (list.length) imagesToPdf(list); e.target.value = ''; };
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => runTool(b.dataset.tool));
}
async function runTool(id) {
  if (id === 'images') { $('#imageInput').click(); return; }
  try {
    if (id === 'merge') {
      const files = await pickedFiles(['application/pdf,.pdf'], true);
      if (files.length < 2) return toast('Choose two or more PDFs.');
      busy(true, 'Combining PDFs…');
      const out = await PDFDocument.create();
      for (const f of files) { const pdf = await PDFDocument.load(new Uint8Array(await f.arrayBuffer())); (await out.copyPages(pdf, pdf.getPageIndices())).forEach(p => out.addPage(p)); }
      await savePdf(await out.save(), 'merged-document.pdf'); return;
    }
    if (id === 'text') {
      const f = (await pickedFiles(['application/pdf,.pdf']))[0];
      if (!f) return;
      busy(true, 'Reading PDF text…');
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) text += '\n\n--- Page ' + i + ' ---\n' + (await (await pdf.getPage(i)).getTextContent()).items.map(x => x.str).join(' ');
      await saveBlob(new Blob([text.trim()], { type: 'text/plain;charset=utf-8' }), baseName(f.name) + '.txt'); return;
    }
    const f = (await pickedFiles(['application/pdf,.pdf']))[0];
    if (!f) return;
    const data = new Uint8Array(await f.arrayBuffer());
    busy(true, 'Updating your PDF…');
    const pdf = await PDFDocument.load(data);
    if (id === 'rotate') {
      pdf.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + 90) % 360)));
      await savePdf(await pdf.save(), baseName(f.name) + '-rotated.pdf');
    } else if (id === 'extract') {
      const value = prompt('Page range (for example 1, 3-5):', '1');
      if (!value) return;
      const pages = new Set();
      for (const part of value.split(',')) {
        const [a, b] = part.trim().split('-').map(Number);
        if (a > 0) for (let n = a; n <= (b || a) && n <= pdf.getPageCount(); n++) pages.add(n - 1);
      }
      if (!pages.size) return toast('Enter a valid page range.');
      const out = await PDFDocument.create();
      (await out.copyPages(pdf, [...pages].sort((a, b) => a - b))).forEach(p => out.addPage(p));
      await savePdf(await out.save(), baseName(f.name) + '-pages.pdf');
    } else if (id === 'numbers') {
      const start = Math.max(1, Number(prompt('Starting page number:', '1')) || 1);
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      pdf.getPages().forEach((p, i) => p.drawText(String(start + i), { x: p.getWidth() - 42, y: 18, size: 10, font, color: rgb(.3, .34, .43) }));
      await savePdf(await pdf.save(), baseName(f.name) + '-numbered.pdf');
    } else if (id === 'watermark' || id === 'sign') {
      const text = prompt(id === 'sign' ? 'Signature text:' : 'Watermark text:', id === 'sign' ? 'ASHOK BHATI' : 'CONFIDENTIAL');
      if (!text) return;
      const font = await pdf.embedFont(id === 'sign' ? StandardFonts.TimesRomanItalic : StandardFonts.Helvetica);
      pdf.getPages().forEach(p => p.drawText(text, { x: 38, y: id === 'sign' ? 42 : p.getHeight() / 2, size: id === 'sign' ? 18 : 32, font, color: rgb(.38, .42, .5), opacity: id === 'sign' ? .92 : .22, rotate: degrees(id === 'sign' ? 0 : -28) }));
      await savePdf(await pdf.save(), baseName(f.name) + (id === 'sign' ? '-signed.pdf' : '-watermarked.pdf'));
    }
  } catch (e) {
    console.error(e);
    toast('The tool could not finish this file.');
  } finally { busy(false); }
}
async function imagesToPdf(files) {
  try {
    busy(true, 'Creating a PDF…');
    const out = await PDFDocument.create();
    for (const f of files) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const image = f.type === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      const page = out.addPage([image.width, image.height]);
      page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
    }
    await savePdf(await out.save(), 'images.pdf');
  } catch (e) { toast('Choose PNG or JPEG photos.'); }
  finally { busy(false); }
}
async function savePdf(bytes, name) { await saveBlob(new Blob([bytes], { type: 'application/pdf' }), name); }
async function saveBlob(blob, name) {
  if (Capacitor.isNativePlatform()) {
    const reader = new FileReader();
    const data = await new Promise((resolve, reject) => { reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
    const saved = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ title: name, text: 'Created with PDF Master', url: saved.uri, dialogTitle: 'Save or share file' });
  } else {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  toast('Ready to save or share.');
}
renderShell();
