/* tools.js — all PDF tools, 100% on-device */
import {
  $, el, toast, busy, modal, sheet, pickFile, fileBytes, saveBytes, saveBlob,
  PDFDocument, StandardFonts, rgb, degrees, pdfjs, renderPageCanvas,
  canvasToJpeg, canvasToPng, b64ToBytes, parseRange, kb, baseName, sleep, escapeHtml,
  loadEditable, imageToJpeg, toWinAnsi, needsUnicode, freeCanvas, isEncrypted,
} from './core.js';
import { icon } from './icons.js';
import { scannerTool } from './scanner.js';

/* ---------------- shared ui ---------------- */
function pickCard(root, { accept = 'application/pdf', multiple = false, hint = 'Choose a PDF from this device', onChange } = {}) {
  const wrap = el('div');
  const zone = el('div', 'dropzone', `<span class="dz-ico">${icon('folder', 20)}</span>
    <b>Select file${multiple ? 's' : ''}</b>${hint}`);
  const list = el('div', 'picklist');
  const consume = async files => {
    list.innerHTML = '';
    (multiple ? files : [files[0]]).forEach(file => list.appendChild(el('div', 'pi',
      `<span class="pi-ico">${icon('doc', 17)}</span><b>${escapeHtml(file.name)}</b><span class="muted">${kb(file.size)}</span>`)));
    try { onChange && await onChange(multiple ? [...files] : files.slice(0, 1)); }
    catch (e) {
      console.error(e);
      list.innerHTML = '';
      toast(e && e.name === 'PasswordException' ? 'This PDF is password protected. Use Unlock PDF first.' : 'Cannot open this file: ' + (e && e.message || e));
    }
  };
  zone.onclick = async () => {
    const f = await pickFile(accept, multiple);
    if (!f || (multiple && !f.length)) return;
    consume(multiple ? f : [f]);
  };
  wrap.appendChild(zone);
  wrap.appendChild(list);
  root.appendChild(wrap);
  // handed over from the reader ("Open in editor")
  if (window.__pendingFile) {
    const f = window.__pendingFile;
    window.__pendingFile = null;
    setTimeout(() => consume([f]), 0);
  }
  return { zone, list };
}

function toolbarBtn(root, label, onClick, cls = 'primary') {
  const b = el('button', cls, label);
  b.style.marginTop = '10px';
  b.onclick = onClick;
  root.appendChild(b);
  return b;
}

async function finishPdf(bytes, name, open = true) {
  const { saveToLibrary } = await import('./app.js');
  const rec = await saveToLibrary(name, bytes);
  toast('Done · ' + name);
  if (open) { const { openReader } = await import('./reader.js'); openReader(rec); }
  return rec;
}

const outName = (f, suffix) => `${baseName(f?.name)}-${suffix}.pdf`;
const A4 = [595.28, 841.89];

/* Text the standard PDF fonts cannot draw (Hindi, Arabic, Chinese, emoji…) is
   rendered with the device's own fonts and placed as a transparent image. */
async function rasterText(text, size, color) {
  const lines = String(text).split('\n');
  const S = 3;                                   // oversample for crisp output
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `${size * S}px system-ui, "Noto Sans", "Noto Sans Devanagari", sans-serif`;
  g.font = font;
  const wpx = Math.max(...lines.map(l => g.measureText(l).width)) + 4 * S;
  const lh = size * 1.3 * S;
  c.width = Math.ceil(wpx); c.height = Math.ceil(lh * lines.length + 4 * S);
  const g2 = c.getContext('2d');
  g2.font = font; g2.fillStyle = color; g2.textBaseline = 'top';
  lines.forEach((l, i) => g2.fillText(l, 2 * S, i * lh + 2 * S));
  const bytes = b64ToBytes(canvasToPng(c));
  const out = { bytes, w: c.width / S, h: c.height / S };
  freeCanvas(c);
  return out;
}

/* ================= IMPORT / PRINT ================= */
export async function importTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  toolbarBtn(root, 'Open PDF', async () => {
    if (!file) return toast('Pick a PDF first');
    const bytes = await fileBytes(file);
    await finishPdf(bytes, file.name, true);
  });
}

export async function printTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  toolbarBtn(root, 'Print', async () => {
    if (!file) return toast('Pick a PDF first');
    const bytes = await fileBytes(file);
    const host = window.PdfMasterHost;
    if (host && host.printPdf) {
      const b64 = await new Promise(res => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(',')[1]);
        fr.readAsDataURL(new Blob([bytes], { type: 'application/pdf' }));
      });
      host.printPdf(b64, file.name || 'document.pdf');
      return toast('Opening print dialog…');
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const w = window.open(url, '_blank');
    if (!w) {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;width:0;height:0;left:-9999px';
      f.src = url;
      f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); };
      document.body.appendChild(f);
    }
  });
}

/* ================= MERGE ================= */
export async function mergeTool(root) {
  const files = [];
  const wrap = el('div');
  const zone = el('div', 'dropzone', '<b>Add PDFs</b>Tap to add files, then use ↑ ↓ to set the order');
  const list = el('div', 'picklist');
  zone.onclick = async () => {
    const picked = await pickFile('application/pdf', true);
    if (!picked || !picked.length) return;
    picked.forEach(f => files.push(f));
    paint();
  };
  const paint = () => {
    list.innerHTML = '';
    files.forEach((f, i) => {
      const row = el('div', 'pi', `<span class="pi-ico">${icon('doc', 17)}</span><b>${escapeHtml(f.name)}</b>
        <button class="mini-btn" data-up aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="mini-btn" data-dn aria-label="Move down" ${i === files.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="mini-btn" data-rm aria-label="Remove">✕</button>`);
      row.querySelector('[data-rm]').onclick = () => { files.splice(i, 1); paint(); };
      row.querySelector('[data-up]').onclick = () => { [files[i - 1], files[i]] = [files[i], files[i - 1]]; paint(); };
      row.querySelector('[data-dn]').onclick = () => { [files[i + 1], files[i]] = [files[i], files[i + 1]]; paint(); };
      list.appendChild(row);
    });
  };
  wrap.append(zone, list);
  root.appendChild(wrap);

  toolbarBtn(root, 'Merge PDFs', async () => {
    if (files.length < 2) return toast('Add at least 2 PDFs');
    busy(true, 'Merging…');
    try {
      const out = await PDFDocument.create();
      for (const f of files) {
        const src = await loadEditable(await fileBytes(f));
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach(p => out.addPage(p));
      }
      const bytes = await out.save();
      busy(false);
      await finishPdf(bytes, 'merged.pdf');
    } catch (e) { busy(false); toast('Merge failed: ' + e.message); }
  });
}

/* ================= COMPRESS ================= */
export async function compressTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  const f = el('div', 'field', `<label>Quality</label>
    <select id="cq"><option value="0.9">High quality (larger)</option>
    <option value="0.7" selected>Balanced (recommended)</option>
    <option value="0.5">Small size</option>
    <option value="0.35">Maximum compression</option></select>`);
  root.appendChild(f);
  const note = el('p', 'note', 'Pages are re-rendered as optimised JPEGs. Text becomes non-selectable — that is how the size drops.');
  root.appendChild(note);

  toolbarBtn(root, 'Compress PDF', async () => {
    if (!file) return toast('Pick a PDF first');
    const q = +$('#cq', root).value;
    busy(true, 'Compressing…');
    try {
      const srcBytes = await fileBytes(file);
      const src = await pdfjs.getDocument({ data: srcBytes }).promise;
      const out = await PDFDocument.create();
      const scale = q >= 0.9 ? 1.6 : q >= 0.7 ? 1.25 : q >= 0.5 ? 1.0 : 0.75;
      for (let i = 1; i <= src.numPages; i++) {
        const page = await src.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        const c = await renderPageCanvas(src, i, scale);
        const img = await out.embedJpg(b64ToBytes(canvasToJpeg(c, q)));
        freeCanvas(c);
        const p = out.addPage([vp.width, vp.height]);
        p.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
        busy(true, `Compressing page ${i}/${src.numPages}…`);
      }
      const bytes = await out.save({ useObjectStreams: true });
      busy(false);
      if (bytes.byteLength >= file.size) {
        toast('This PDF is already well optimised — try a smaller quality setting.', 3800);
        return;
      }
      const saved = Math.max(0, 100 - (bytes.byteLength / file.size) * 100).toFixed(0);
      toast(`Compressed · ${kb(file.size)} → ${kb(bytes.byteLength)} (−${saved}%)`, 3500);
      await finishPdf(bytes, outName(file, 'compressed'));
    } catch (e) { busy(false); toast('Compress failed: ' + e.message); }
  });
}

/* ================= SPLIT / EXTRACT ================= */
export async function splitTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `<label>Mode</label>
    <select id="sm">
      <option value="range">Split by ranges (one PDF per range)</option>
      <option value="every">Every N pages</option>
      <option value="all">Every page separately</option>
    </select>`));
  root.appendChild(el('div', 'field', `<label>Ranges (e.g. 1-3,4-6,7-) or N</label>
    <input id="sr" type="text" value="1-2,3-" />`));
  const sm = $('#sm', root), sr = $('#sr', root), srLabel = sr.previousElementSibling;
  const defaults = { range: ['1-2,3-', 'Ranges (e.g. 1-3,4-6,7-)'], every: ['2', 'Pages per file'], all: ['', 'Nothing to enter — one file per page'] };
  sm.onchange = () => { const [v, l] = defaults[sm.value]; sr.value = v; srLabel.textContent = l; sr.disabled = sm.value === 'all'; };

  toolbarBtn(root, 'Split PDF', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Splitting…');
    try {
      const src = await loadEditable(await fileBytes(file));
      const total = src.getPageCount();
      const mode = $('#sm', root).value;
      let parts = [];
      if (mode === 'range') {
        const raw = $('#sr', root).value.split(',').map(s => s.trim()).filter(Boolean);
        parts = raw.map(r => ({ name: r.replace('-', '_'), pages: parseRange(r, total) })).filter(p => p.pages.length);
      } else if (mode === 'every') {
        const n = Math.max(1, parseInt($('#sr', root).value) || 1);
        for (let i = 1; i <= total; i += n)
          parts.push({ name: `${i}-${Math.min(total, i + n - 1)}`, pages: parseRange(`${i}-${Math.min(total, i + n - 1)}`, total) });
      } else {
        parts = Array.from({ length: total }, (_, i) => ({ name: String(i + 1), pages: [i + 1] }));
      }
      if (!parts.length) throw new Error('No valid range');
      const zip = new JSZip();
      for (const p of parts) {
        const out = await PDFDocument.create();
        const pages = await out.copyPages(src, p.pages.map(n => n - 1));
        pages.forEach(pg => out.addPage(pg));
        zip.file(`${baseName(file.name)}_${p.name}.pdf`, await out.save());
      }
      busy(false);
      saveBlob(await zip.generateAsync({ type: 'blob' }), `${baseName(file.name)}-split.zip`);
      toast(`Split into ${parts.length} files`);
      setTimeout(async () => (await import('./app.js')).renderHome(), 400);
    } catch (e) { busy(false); toast('Split failed: ' + e.message); }
  });
}

export async function extractTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `<label>Pages to extract (e.g. 2-4,8)</label>
    <input id="pr" type="text" value="1" />`));
  toolbarBtn(root, 'Extract', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Extracting…');
    try {
      const src = await loadEditable(await fileBytes(file));
      const pages = parseRange($('#pr', root).value, src.getPageCount());
      if (!pages.length) throw new Error('Empty range');
      const out = await PDFDocument.create();
      (await out.copyPages(src, pages.map(n => n - 1))).forEach(p => out.addPage(p));
      busy(false);
      await finishPdf(await out.save(), outName(file, 'extract'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

/* ================= DELETE / REORDER / ROTATE ================= */
async function pageChips(root, count, selected = new Set()) {
  const grid = el('div', 'pagechips');
  for (let i = 1; i <= count; i++) {
    const lab = el('label', selected.has(i) ? 'sel' : '', `<input type="checkbox" value="${i}" ${selected.has(i) ? 'checked' : ''}>${i}`);
    lab.querySelector('input').onchange = e => lab.classList.toggle('sel', e.target.checked);
    grid.appendChild(lab);
  }
  root.appendChild(el('p', 'note', 'Tap pages to select'));
  root.appendChild(grid);
  return { get: () => [...grid.querySelectorAll('input:checked')].map(i => +i.value) };
}

export async function deletePagesTool(root) {
  let file, chips;
  pickCard(root, {
    onChange: async f => { file = f[0]; chips?.remove(); chips = el('div'); root.appendChild(chips); chips._c = await pageChips(chips, (await pdfjs.getDocument({ data: await fileBytes(file) }).promise).numPages); },
  });
  toolbarBtn(root, 'Delete selected pages', async () => {
    if (!file) return toast('Pick a PDF first');
    const del = new Set(chips?._c.get() || []);
    if (!del.size) return toast('Select pages');
    busy(true, 'Deleting…');
    try {
      const src = await loadEditable(await fileBytes(file));
      const keep = src.getPageIndices().filter(i => !del.has(i + 1));
      if (!keep.length) throw new Error('Cannot delete every page');
      const out = await PDFDocument.create();
      (await out.copyPages(src, keep)).forEach(p => out.addPage(p));
      busy(false);
      await finishPdf(await out.save(), outName(file, 'pages-removed'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

export async function reorderTool(root) {
  let file, listEl;
  root.appendChild(el('p', 'note', 'Page order (comma separated). e.g. 3,1,2 reverses the first three pages.'));
  const inp = el('div', 'field', '<label>New order</label><input id="ord" type="text" value="1">');
  pickCard(root, {
    onChange: async f => {
      file = f[0];
      const d = await pdfjs.getDocument({ data: await fileBytes(file) }).promise;
      inp.querySelector('input').value = Array.from({ length: d.numPages }, (_, i) => i + 1).join(',');
    },
  });
  root.appendChild(inp);
  toolbarBtn(root, 'Apply order', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Reordering…');
    try {
      const src = await loadEditable(await fileBytes(file));
      const order = $('#ord', root).value.split(',').map(s => parseInt(s.trim())).filter(n => n >= 1 && n <= src.getPageCount());
      if (!order.length) throw new Error('Invalid order');
      const out = await PDFDocument.create();
      (await out.copyPages(src, order.map(n => n - 1))).forEach(p => out.addPage(p));
      busy(false);
      await finishPdf(await out.save(), outName(file, 'reordered'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

export async function rotateTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `<label>Rotation</label><select id="ra">
    <option value="90">90° clockwise</option><option value="180">180°</option>
    <option value="270">90° counter-clockwise</option></select>`));
  root.appendChild(el('div', 'field', `<label>Pages (blank = all)</label><input id="rp" type="text" placeholder="all"></div>`));
  toolbarBtn(root, 'Rotate', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Rotating…');
    try {
      const src = await loadEditable(await fileBytes(file));
      const angle = +$('#ra', root).value;
      const pages = parseRange($('#rp', root).value, src.getPageCount());
      const targets = pages.length ? pages : src.getPageIndices().map(i => i + 1);
      targets.forEach(n => {
        const p = src.getPage(n - 1);
        p.setRotation(degrees((p.getRotation().angle + angle) % 360));
      });
      busy(false);
      await finishPdf(await src.save(), outName(file, 'rotated'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

/* ================= PAGE NUMBERS / WATERMARK / META ================= */
export async function pageNumTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `<label>Format</label><select id="pf">
    <option value="n">1</option><option value="nx">1 / N</option>
    <option value="pn" selected>Page 1</option><option value="pnx">Page 1 of N</option></select>`));
  root.appendChild(el('div', 'field', `<label>Position</label><select id="pp">
    <option value="bottom-center">Bottom centre</option><option value="bottom-right">Bottom right</option>
    <option value="top-right">Top right</option><option value="bottom-left">Bottom left</option></select>`));
  root.appendChild(el('div', 'field', `<label>Start number</label><input id="ps" type="number" value="1">`));
  toolbarBtn(root, 'Add page numbers', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Numbering…');
    try {
      const doc = await loadEditable(await fileBytes(file));
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const fmt = $('#pf', root).value, pos = $('#pp', root).value, start = +(($('#ps', root).value) || 1);
      const total = doc.getPageCount();
      doc.getPages().forEach((page, i) => {
        const n = (Number.isFinite(start) ? start : 1) + i;
        const label = fmt === 'n' ? `${n}` : fmt === 'nx' ? `${n} / ${total}` :
          fmt === 'pn' ? `Page ${n}` : `Page ${n} of ${total}`;
        const size = 11, w = font.widthOfTextAtSize(label, size);
        const { width, height } = page.getSize();
        let x = (width - w) / 2, y = 22;
        if (pos === 'bottom-right') { x = width - w - 28; y = 22; }
        if (pos === 'bottom-left') { x = 28; y = 22; }
        if (pos === 'top-right') { x = width - w - 28; y = height - 28; }
        page.drawText(label, { x, y, size, font, color: rgb(0.25, 0.28, 0.35) });
      });
      busy(false);
      await finishPdf(await doc.save(), outName(file, 'numbered'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

export async function watermarkTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `<label>Watermark text</label><input id="wt" type="text" value="CONFIDENTIAL">`));
  root.appendChild(el('div', 'field', `<label>Opacity</label><input id="wo" type="range" min="5" max="60" value="18">`));
  root.appendChild(el('div', 'field', `<label>Angle</label><select id="wa">
    <option value="45" selected>Diagonal 45°</option><option value="0">Horizontal</option></select>`));
  toolbarBtn(root, 'Apply watermark', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Watermarking…');
    try {
      const doc = await loadEditable(await fileBytes(file));
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const conv = toWinAnsi($('#wt', root).value || 'DRAFT');
      const text = conv.text.replace(/\s+/g, ' ').trim() || 'DRAFT';
      if (conv.lost) toast('Some characters are not supported in watermarks and were replaced with “?”', 3500);
      const alpha = +$('#wo', root).value / 100;
      const angle = +$('#wa', root).value;
      doc.getPages().forEach(page => {
        const { width, height } = page.getSize();
        const size = Math.min(64, Math.max(20, width / (text.length * 0.7)));
        const w = font.widthOfTextAtSize(text, size);
        page.drawText(text, {
          x: (width - w * Math.cos(angle * Math.PI / 180)) / 2,
          y: height / 2 - (angle ? w * 0.35 : 0),
          size, font, color: rgb(0.9, 0.15, 0.25), opacity: alpha,
          rotate: degrees(angle),
        });
      });
      busy(false);
      await finishPdf(await doc.save(), outName(file, 'watermarked'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

export async function metaTool(root) {
  let file;
  pickCard(root, {
    onChange: async f => {
      file = f[0];
      const d = await loadEditable(await fileBytes(file));
      $('#mt', root).value = d.getTitle() || '';
      $('#ma', root).value = d.getAuthor() || '';
      $('#ms', root).value = d.getSubject() || '';
    },
  });
  root.appendChild(el('div', 'field', '<label>Title</label><input id="mt" type="text">'));
  root.appendChild(el('div', 'field', '<label>Author</label><input id="ma" type="text">'));
  root.appendChild(el('div', 'field', '<label>Subject</label><input id="ms" type="text">'));
  toolbarBtn(root, 'Save properties', async () => {
    if (!file) return toast('Pick a PDF first');
    let d;
    try { d = await loadEditable(await fileBytes(file)); } catch (e) { return toast(e.message); }
    d.setTitle($('#mt', root).value);
    d.setAuthor($('#ma', root).value);
    d.setSubject($('#ms', root).value);
    d.setProducer('PDF Master');
    busy(true, 'Saving…');
    try { await finishPdf(await d.save(), outName(file, 'meta')); }
    catch (e) { toast(e.message); }
    busy(false);
  });
}

/* ================= CREATE: IMAGE / TEXT / DOCX ================= */
export async function img2pdfTool(root) {
  const imgs = [];
  const zone = el('div', 'dropzone', '<b>Choose images</b>JPG or PNG — tap to add several');
  const list = el('div', 'picklist');
  zone.onclick = async () => {
    const fs = await pickFile('image/*', true);
    (Array.isArray(fs) ? fs : fs ? [fs] : []).forEach(f => {
      imgs.push(f);
      const row = el('div', 'pi', `<span class="pi-ico">${icon('image', 17)}</span><b>${escapeHtml(f.name)}</b><button class="mini-btn" aria-label="Remove">✕</button>`);
      row.querySelector('button').onclick = () => { imgs.splice(imgs.indexOf(f), 1); row.remove(); };
      list.appendChild(row);
    });
  };
  root.append(zone, list);
  toolbarBtn(root, 'Create PDF', async () => {
    if (!imgs.length) return toast('Add images first');
    busy(true, 'Building PDF…');
    try {
      const doc = await PDFDocument.create();
      for (const f of imgs) {
        busy(true, `Adding ${imgs.indexOf(f) + 1}/${imgs.length}…`);
        const img = await doc.embedJpg(await imageToJpeg(f));
        const page = doc.addPage(img.width > img.height ? [A4[1], A4[0]] : A4);
        const { width, height } = page.getSize();
        const m = 24;
        const s = Math.min((width - m * 2) / img.width, (height - m * 2) / img.height);
        page.drawImage(img, {
          x: (width - img.width * s) / 2, y: (height - img.height * s) / 2,
          width: img.width * s, height: img.height * s,
        });
      }
      busy(false);
      await finishPdf(await doc.save(), 'images.pdf');
    } catch (e) { busy(false); toast('Failed: ' + e.message); }
  });
}

export async function txt2pdfTool(root) {
  let file;
  pickCard(root, { accept: '.txt,text/plain', hint: 'A .txt file becomes a clean PDF', onChange: f => (file = f[0]) });
  toolbarBtn(root, 'Convert to PDF', async () => {
    if (!file) return toast('Pick a text file');
    busy(true, 'Converting…');
    const text = await file.text();
    try {
      const bytes = await textToPdf(text, baseName(file.name));
      busy(false);
      if (textToPdf.lastLossy) toast('Some characters (e.g. non-Latin scripts) are not supported and were replaced with “?”', 4200);
      await finishPdf(bytes, outName(file, 'pdf'));
    } catch (e) { busy(false); toast('Failed: ' + e.message); }
  });
}

export async function textToPdf(input, title = 'Document') {
  // input: plain string, or an array of { text, h } blocks (h = heading level 0-3)
  const blocks = Array.isArray(input) ? input : String(input).split(/\r?\n/).map(t => ({ text: t, h: 0 }));
  let lostChars = false;
  const clean = t => { const r = toWinAnsi(t); if (r.lost) lostChars = true; return r.text.replace(/[\r\n]+/g, ' '); };
  title = clean(title);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const size = 11.5, leading = 16, margin = 56;
  let page = doc.addPage(A4);
  let { width, height } = page.getSize();
  let y = height - margin;
  const maxW = width - margin * 2;

  const write = (line, f = font, s = size, gap = leading) => {
    if (y < margin + leading) { page = doc.addPage(A4); y = height - margin; }
    page.drawText(line, { x: margin, y, size: s, font: f, color: rgb(0.1, 0.11, 0.14) });
    y -= gap;
  };
  const wrap = (str, f, s) => {
    const words = [], lines = [];
    // break words that are wider than the page so they never run off the edge
    str.split(/\s+/).forEach(w => {
      while (w && f.widthOfTextAtSize(w, s) > maxW) {
        let n = w.length;
        while (n > 1 && f.widthOfTextAtSize(w.slice(0, n), s) > maxW) n--;
        words.push(w.slice(0, n)); w = w.slice(n);
      }
      if (w) words.push(w);
    });
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (f.widthOfTextAtSize(test, s) > maxW && cur) { lines.push(cur); cur = w; }
      else cur = test;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  };
  wrap(title, bold, 20).forEach(l => write(l, bold, 20, 26));
  y -= 6;
  const HS = { 1: 18, 2: 15, 3: 13 };
  blocks.forEach(b => {
    const t = clean(b.text);
    if (!t.trim()) { y -= leading * 0.6; return; }
    if (b.h) {
      y -= 6;
      wrap(t, bold, HS[b.h] || 13).forEach(l => write(l, bold, HS[b.h] || 13, (HS[b.h] || 13) + 7));
      y -= 2;
    } else {
      wrap(t, font, size).forEach(l => write(l, font, size));
      y -= 3;
    }
  });
  textToPdf.lastLossy = lostChars;
  return await doc.save();
}

export async function docx2pdfTool(root) {
  let file;
  pickCard(root, { accept: '.docx', hint: 'Word .docx → PDF (text & headings)', onChange: f => (file = f[0]) });
  root.appendChild(el('p', 'note', 'Formatting is simplified: text, headings and paragraphs are kept, complex layouts and images are not.'));
  toolbarBtn(root, 'Convert to PDF', async () => {
    if (!file) return toast('Pick a .docx file');
    busy(true, 'Reading Word file…');
    try {
      const res = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
      const div = document.createElement('div');
      div.innerHTML = res.value;
      const blocks = [];
      const clean = t => t.replace(/\s+/g, ' ').trim();
      const walk = n => {
        if (n.nodeType !== 1) return;
        const tag = n.tagName.toLowerCase();
        if (tag === 'ul' || tag === 'ol') {
          [...n.children].forEach((li, i) => blocks.push({ text: (tag === 'ol' ? `${i + 1}. ` : '\u2022 ') + clean(li.textContent), h: 0 }));
        } else if (tag === 'table') {
          n.querySelectorAll('tr').forEach(tr => blocks.push({ text: [...tr.children].map(c => clean(c.textContent)).join('  |  '), h: 0 }));
        } else if (/^h[1-6]$/.test(tag)) {
          blocks.push({ text: clean(n.textContent), h: Math.min(3, +tag[1]) });
        } else if (tag === 'p' || !n.children.length) {
          blocks.push({ text: clean(n.textContent), h: 0 });
        } else { [...n.children].forEach(walk); }
      };
      [...div.children].forEach(walk);
      busy(true, 'Laying out PDF…');
      const bytes = await textToPdf(blocks, baseName(file.name));
      busy(false);
      if (textToPdf.lastLossy) toast('Some characters are not supported and were replaced with “?”', 4200);
      await finishPdf(bytes, outName(file, 'from-docx'));
    } catch (e) { busy(false); toast('Failed: ' + e.message); }
  });
}

/* ================= EXPORT ================= */
export async function pdf2jpgTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `<label>Resolution</label><select id="js">
    <option value="1">Screen (fast)</option><option value="2" selected>High</option>
    <option value="3">Print quality</option></select>`));
  toolbarBtn(root, 'Export images', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Rendering pages…');
    try {
      const doc = await pdfjs.getDocument({ data: await fileBytes(file) }).promise;
      const scale = +$('#js', root).value;
      const zip = new JSZip();
      for (let i = 1; i <= doc.numPages; i++) {
        const c = await renderPageCanvas(doc, i, scale);
        zip.file(`${baseName(file.name)}-page-${String(i).padStart(2, '0')}.jpg`,
          canvasToJpeg(c, 0.9), { base64: true });
        busy(true, `Rendering page ${i}/${doc.numPages}…`);
      }
      busy(false);
      if (doc.numPages === 1) {
        saveBlob(await zip.files[Object.keys(zip.files)[0]].async('blob'), `${baseName(file.name)}-page-1.jpg`);
      } else {
        saveBlob(await zip.generateAsync({ type: 'blob' }), `${baseName(file.name)}-jpg.zip`);
      }
      setTimeout(async () => (await import('./app.js')).renderHome(), 300);
    } catch (e) { busy(false); toast('Failed: ' + e.message); }
  });
}

async function pageTextLines(doc, n) {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  const rows = [];                       // [{ y, items }] — items within 3pt share a line
  tc.items.forEach(it => {
    if (!it.str || !it.str.trim() && !it.str.length) return;
    const y = it.transform[5];
    let row = rows.find(r => Math.abs(r.y - y) <= 3);
    if (!row) { row = { y, items: [] }; rows.push(row); }
    row.items.push({ x: it.transform[4], w: it.width || 0, s: it.str, size: Math.abs(it.transform[0]) || 10 });
  });
  return rows.sort((a, b) => b.y - a.y).map(r => {
    const items = r.items.sort((a, b) => a.x - b.x);
    let line = '', prevEnd = null;
    items.forEach(i => {
      // runs are often split per word with no space item between them
      if (prevEnd != null && i.x - prevEnd > i.size * 0.18 && !/^\s/.test(i.s) && !/\s$/.test(line)) line += ' ';
      line += i.s;
      prevEnd = i.x + i.w;
    });
    return line.replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
}

export async function pdf2textTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  toolbarBtn(root, 'Extract text', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Reading text…');
    try {
      const doc = await pdfjs.getDocument({ data: await fileBytes(file) }).promise;
      let out = '';
      for (let i = 1; i <= doc.numPages; i++) {
        const lines = await pageTextLines(doc, i);
        out += `\n\n--- Page ${i} ---\n` + (lines.join('\n') || '(no extractable text — scanned page?)');
        busy(true, `Reading page ${i}/${doc.numPages}…`);
      }
      busy(false);
      saveBlob(new Blob([out], { type: 'text/plain' }), `${baseName(file.name)}.txt`);
      setTimeout(async () => (await import('./app.js')).renderHome(), 300);
    } catch (e) { busy(false); toast(e.message); }
  });
}

const xmlEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function pdf2wordTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('p', 'note', 'Creates an editable .docx with the document text. Images, tables and exact layout are not preserved.'));
  toolbarBtn(root, 'Convert to Word', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Converting…');
    try {
      const doc = await pdfjs.getDocument({ data: await fileBytes(file) }).promise;
      const paras = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const lines = await pageTextLines(doc, i);
        paras.push(...lines);
        if (i < doc.numPages) paras.push('');
        busy(true, `Reading page ${i}/${doc.numPages}…`);
      }
      const zip = new JSZip();
      zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
      zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
      const body = paras.map(p => `<w:p><w:r><w:t xml:space="preserve">${xmlEsc(p)}</w:t></w:r></w:p>`).join('');
      zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`);
      busy(false);
      saveBlob(await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
        `${baseName(file.name)}.docx`);
      setTimeout(async () => (await import('./app.js')).renderHome(), 300);
    } catch (e) { busy(false); toast(e.message); }
  });
}

/* ================= LOCK / UNLOCK ================= */
export async function unlockTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('p', 'note', 'Removes copy/print restrictions and passwords. Password-protected files are re-created from page images, so their text is no longer selectable.'));
  toolbarBtn(root, 'Unlock PDF', async () => {
    if (!file) return toast('Pick a PDF first');
    busy(true, 'Unlocking…');
    try {
      const bytes = await fileBytes(file);
      if (!isEncrypted(bytes)) {
        busy(false);
        return toast('This PDF is not protected — nothing to unlock.');
      }
      let doc, pw;
      for (let attempt = 0; attempt < 5; attempt++) {
        try { doc = await pdfjs.getDocument({ data: bytes.slice(0), password: pw }).promise; break; }
        catch (e) {
          if (!e || e.name !== 'PasswordException') throw e;
          busy(false);
          pw = await askPassword(attempt > 0);
          if (pw == null) return;
          busy(true, 'Unlocking…');
        }
      }
      if (!doc) throw new Error('Wrong password');
      const out = await PDFDocument.create();
      for (let i = 1; i <= doc.numPages; i++) {
        busy(true, `Decrypting page ${i}/${doc.numPages}…`);
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
        const c = await renderPageCanvas(doc, i, 2);
        const img = await out.embedJpg(b64ToBytes(canvasToJpeg(c, 0.88)));
        freeCanvas(c);
        const p = out.addPage([vp.width, vp.height]);
        p.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      }
      busy(false);
      await finishPdf(await out.save(), outName(file, 'unlocked'));
    } catch (e) { busy(false); toast('Could not unlock: ' + e.message); }
  });
}

function askPassword(wrong) {
  return new Promise(res => {
    const body = el('div', '', `<div class="field"><label>PDF password</label><input id="pw" type="password"></div>
      <p class="note" style="color:var(--danger)">${wrong ? 'Wrong password — try again.' : ''}</p>`);
    const m = modal({
      title: 'Password required',
      body,
      actions: [
        { label: 'Cancel', onClick: () => { res(null); } },
        { label: 'Unlock', primary: true, onClick: (b) => { res($('#pw', b).value); } },
      ],
    });
    m.onClose = () => res(null);
    setTimeout(() => $('#pw', body)?.focus(), 120);
  });
}

export async function lockTool(root) {
  let file;
  pickCard(root, { onChange: f => (file = f[0]) });
  root.appendChild(el('div', 'field', `
    <label>Open password</label>
    <input id="lock-pw" type="password" placeholder="At least 4 characters" autocomplete="new-password">
    <small>Anyone opening the PDF will need this password. AES-256 encryption, on this device.</small>`));
  root.appendChild(el('div', 'field', `
    <label>Confirm password</label>
    <input id="lock-pw2" type="password" placeholder="Repeat the password" autocomplete="new-password">`));
  root.appendChild(el('p', 'note', 'The password cannot be recovered. Keep a copy of the original file.'));
  toolbarBtn(root, 'Lock PDF', async () => {
    if (!file) return toast('Pick a PDF first');
    const pw = $('#lock-pw', root).value;
    const pw2 = $('#lock-pw2', root).value;
    if (pw.length < 4) return toast('Use at least 4 characters');
    if (pw !== pw2) return toast('Passwords do not match');
    busy(true, 'Encrypting PDF…');
    try {
      const PDFLibEnc = await loadEncryptLib();
      const bytes = await fileBytes(file);
      if (isEncrypted(bytes)) throw new Error('This PDF is already password protected.');
      const doc = await PDFLibEnc.PDFDocument.load(bytes);
      doc.encrypt({ userPassword: pw, ownerPassword: pw });
      const out = await doc.save();
      busy(false);
      const name = outName(file, 'locked');
      // keep it in the library and export a copy; do not auto-open (it now needs the password)
      const { saveToLibrary } = await import('./app.js');
      await saveToLibrary(name, out);
      saveBytes(out, name);
      toast('Locked with AES-256 · ' + name, 3200);
    } catch (e) {
      busy(false);
      console.error(e);
      toast('Could not lock: ' + (e.message || e));
    }
  });
}

/* lazy-load the encryption-capable pdf-lib fork (kept out of the critical path) */
let encLibPromise = null;
function loadEncryptLib() {
  if (window.PDFLibEnc) return Promise.resolve(window.PDFLibEnc);
  if (encLibPromise) return encLibPromise;
  encLibPromise = new Promise((resolve, reject) => {
    const prev = window.PDFLib;
    const s = document.createElement('script');
    s.src = 'vendor/pdf-lib-encrypt.min.js';
    s.onload = () => {
      window.PDFLibEnc = window.PDFLib;
      if (prev) window.PDFLib = prev; // keep the app's original copy untouched
      resolve(window.PDFLibEnc);
    };
    s.onerror = () => reject(new Error('encryption module could not be loaded'));
    document.head.appendChild(s);
  });
  return encLibPromise;
}

/* ================= POWERPOINT ================= */
const decodeXml = s => String(s)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const winAnsi = s => String(s)
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
  .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...')
  .replace(/[^\x20-\x7E]/g, ' ');

function wrapText(text, font, size, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (font.widthOfTextAtSize(test, size) > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/* PPTX → PDF: pulls the real slide text and lays it out on 16:9 pages */
export async function ppt2pdfTool(root) {
  let file;
  pickCard(root, {
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    hint: 'Choose a PowerPoint file (.pptx)',
  });
  root.appendChild(el('div', 'field', `
    <label>Layout</label>
    <select id="ppt-layout">
      <option value="text">Editable text, one page per slide</option>
      <option value="images">Exact look — render each slide as an image first</option>
    </select>
    <small>“Editable text” keeps titles and bullet text. For pixel-perfect slides, export them as PNG/JPG and use Image to PDF.</small>`));
  toolbarBtn(root, 'Convert to PDF', async () => {
    if (!file) return toast('Pick a .pptx file first');
    busy(true, 'Reading slides…');
    try {
      const zip = await JSZip.loadAsync(await fileBytes(file));
      const names = Object.keys(zip.files)
        .filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => (+a.match(/(\d+)/)[1]) - (+b.match(/(\d+)/)[1]));
      if (!names.length) throw new Error('No slides found in this file');

      const pdf = await PDFDocument.create();
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const W = 960, H = 540;

      for (let i = 0; i < names.length; i++) {
        busy(true, `Slide ${i + 1}/${names.length}…`);
        const xml = await zip.file(names[i]).async('string');
        const texts = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
          .map(m => winAnsi(decodeXml(m[1])).trim())
          .filter(Boolean);
        const page = pdf.addPage([W, H]);
        page.drawRectangle({ x: 0, y: H - 64, width: W, height: 64, color: rgb(0.98, 0.98, 1) });
        page.drawText(`Slide ${i + 1}`, {
          x: W - 120, y: H - 42, size: 13, font, color: rgb(0.45, 0.48, 0.58),
        });
        const title = texts.shift() || `Slide ${i + 1}`;
        let y = H - 100;
        for (const line of wrapText(title, bold, 30, W - 120).slice(0, 2)) {
          page.drawText(line, { x: 60, y, size: 30, font: bold, color: rgb(0.09, 0.1, 0.16) });
          y -= 38;
        }
        y -= 12;
        page.drawLine({ start: { x: 60, y }, end: { x: 120, y }, thickness: 3, color: rgb(0.36, 0.39, 0.98) });
        y -= 34;
        const body = texts.join('  ·  ');
        for (const line of wrapText(body, font, 17, W - 120)) {
          if (y < 50) break;
          page.drawText(line, { x: 60, y, size: 17, font, color: rgb(0.18, 0.2, 0.28) });
          y -= 26;
        }
      }
      busy(false);
      await finishPdf(await pdf.save(), outName(file, 'slides'));
    } catch (e) {
      busy(false);
      console.error(e);
      toast('Could not convert: ' + (e.message || e));
    }
  });
}

/* PDF → PPTX: one full-bleed slide image per page, generated locally */
export async function pdf2pptTool(root) {
  let file, doc;
  pickCard(root, {
    onChange: async f => {
      file = f[0];
      try { doc = await pdfjs.getDocument({ data: await fileBytes(file) }).promise; }
      catch (e) { toast('Cannot open this PDF'); }
    },
  });
  root.appendChild(el('div', 'field', `
    <label>Slide size</label>
    <select id="ppt-size">
      <option value="16x9">Widescreen 16:9</option>
      <option value="4x3">Standard 4:3</option>
    </select>
    <small>Each PDF page becomes one slide image, so the deck looks exactly like your document.</small>`));
  toolbarBtn(root, 'Convert to PPTX', async () => {
    if (!file || !doc) return toast('Pick a PDF first');
    busy(true, 'Preparing slides…');
    try {
      const PptxGenJS = await loadPptxLib();
      const pptx = new PptxGenJS();
      const wide = $('#ppt-size', root).value !== '4x3';
      pptx.layout = wide ? 'LAYOUT_16x9' : 'LAYOUT_4x3';
      const [SW, SH] = wide ? [10, 5.625] : [10, 7.5];
      for (let i = 1; i <= doc.numPages; i++) {
        busy(true, `Slide ${i}/${doc.numPages}…`);
        const vp = (await doc.getPage(i)).getViewport({ scale: 1.6 });
        const c = await renderPageCanvas(doc, i, 1.6);
        const b64 = canvasToJpeg(c, 0.85);
        const ar = vp.width / vp.height;
        let w = SW, h = SW / ar;
        if (h > SH) { h = SH; w = SH * ar; }
        const s = pptx.addSlide();
        s.addImage({
          data: 'data:image/jpeg;base64,' + b64,
          x: (SW - w) / 2, y: (SH - h) / 2, w, h,
        });
      }
      busy(true, 'Writing PPTX…');
      const blob = await pptx.write({ outputType: 'blob' });
      busy(false);
      saveBlob(blob, `${baseName(file.name)}.pptx`);
      toast('PPTX ready · ' + baseName(file.name) + '.pptx');
    } catch (e) {
      busy(false);
      console.error(e);
      toast('Could not convert: ' + (e.message || e));
    }
  });
}

let pptxLibPromise = null;
function loadPptxLib() {
  if (window.PptxGenJS) return Promise.resolve(window.PptxGenJS);
  if (pptxLibPromise) return pptxLibPromise;
  pptxLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/pptxgen.bundle.js';
    s.onload = () => resolve(window.PptxGenJS);
    s.onerror = () => reject(new Error('PowerPoint engine could not be loaded'));
    document.head.appendChild(s);
  });
  return pptxLibPromise;
}

/* ================= SIGN / TEXT / DOODLE ================= */
async function annotateSetup(root, mode) {
  let file, doc, pageNo = 1, pos = null, pageCanvas;
  pickCard(root, {
    onChange: async f => {
      file = f[0];
      if (!pageCanvas) {
        pageCanvas = el('div', '', '');
        pageCanvas.style.cssText = 'position:relative;margin:10px 0;overflow:hidden;border-radius:10px;background:#fff';
        root.appendChild(pageCanvas);
      }
      doc = await pdfjs.getDocument({ data: await fileBytes(file) }).promise;
      await drawPreview();
    },
  });
  const pnav = el('div', 'row');
  pnav.style.cssText = 'align-items:center;gap:6px;margin:8px 0';
  const pPrev = el('button', 'ghost', '‹');
  const pLabel = el('b', '', 'Page 1');
  const pNext = el('button', 'ghost', '›');
  [pPrev, pLabel, pNext].forEach(n => { n.style.flex = '0 0 auto'; pnav.appendChild(n); });
  pLabel.style.flex = '1';
  pLabel.style.textAlign = 'center';
  root.appendChild(pnav);
  pPrev.onclick = () => { if (!doc) return; pageNo = Math.max(1, pageNo - 1); drawPreview(); };
  pNext.onclick = () => { if (!doc) return; pageNo = Math.min(doc.numPages, pageNo + 1); drawPreview(); };

  async function drawPreview() {
    if (!doc) return;
    pageNo = Math.max(1, Math.min(pageNo, doc.numPages));
    pLabel.textContent = `Page ${pageNo} / ${doc.numPages}`;
    const vp = (await doc.getPage(pageNo)).getViewport({ scale: 1 });
    const targetW = Math.min(root.clientWidth || 340, 420);
    const s = targetW / vp.width;
    const c = await renderPageCanvas(doc, pageNo, s);
    c.style.width = '100%'; c.style.display = 'block';
    pageCanvas.innerHTML = '';
    pageCanvas.appendChild(c);
    pageCanvas.onclick = e => {
      const r = pageCanvas.getBoundingClientRect();
      pos = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
      const dot = el('div', '', '');
      dot.style.cssText = `position:absolute;left:${pos.x * 100}%;top:${pos.y * 100}%;width:14px;height:14px;
        margin:-7px 0 0 -7px;border-radius:50%;background:#2563eb;border:2px solid #fff;box-shadow:0 0 0 2px #2563eb`;
      pageCanvas.querySelectorAll('.dot').forEach(d => d.remove());
      dot.className = 'dot';
      pageCanvas.appendChild(dot);
      toast(`Placed at ${Math.round(pos.x * 100)}%, ${Math.round(pos.y * 100)}%`);
    };
    toast('Tap the page to choose placement');
  }
  return { get file() { return file; }, get doc() { return doc; }, get pageNo() { return pageNo; }, get pos() { return pos; } };
}

export async function addTextTool(root) {
  const st = await annotateSetup(root, 'text');
  root.appendChild(el('div', 'field', `<label>Text</label><input id="tx" type="text" placeholder="Your text">`));
  const sizeRow = el('div', 'row');
  sizeRow.appendChild(el('div', 'field', `<label>Size</label><input id="ts" type="number" value="20">`));
  root.appendChild(sizeRow);
  root.appendChild(el('div', 'field', `<label>Colour</label><input id="tc" type="color" value="#1f2937">`));
  toolbarBtn(root, 'Place text', async () => {
    if (!st.file) return toast('Pick a PDF first');
    if (!st.pos) return toast('Tap the page to place the text');
    busy(true, 'Writing…');
    try {
      const doc = await loadEditable(await fileBytes(st.file));
      const page = doc.getPage(st.pageNo - 1);
      const { width, height } = page.getSize();
      const hex = $('#tc', root).value;
      const col = rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
      const text = $('#tx', root).value || 'Text';
      const size = +$('#ts', root).value || 20;
      if (needsUnicode(text)) {
        const png = await rasterText(text, size, hex);
        const emb = await doc.embedPng(png.bytes);
        page.drawImage(emb, { x: st.pos.x * width, y: height - st.pos.y * height - png.h, width: png.w, height: png.h });
      } else {
        const font = await doc.embedFont(StandardFonts.Helvetica);
        page.drawText(toWinAnsi(text).text, { x: st.pos.x * width, y: height - st.pos.y * height - size * 0.8, size, font, color: col });
      }
      busy(false);
      await finishPdf(await doc.save(), outName(st.file, 'text'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

export async function signTool(root) {
  const st = await annotateSetup(root, 'sign');
  root.appendChild(el('p', 'note', 'Draw your signature below, then tap the page where it should go.'));
  const padWrap = el('div', '');
  const canvas = document.createElement('canvas');
  canvas.className = 'sigpad';
  canvas.width = 600; canvas.height = 220;
  padWrap.appendChild(canvas);
  const clr = el('button', 'link', 'Clear');
  padWrap.appendChild(clr);
  root.appendChild(padWrap);

  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111827';
  let drawing = false;
  const pt = e => {
    const r = canvas.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return { x: (t.clientX - r.left) / r.width * canvas.width, y: (t.clientY - r.top) / r.height * canvas.height };
  };
  const start = e => { drawing = true; ctx.beginPath(); const p = pt(e); ctx.moveTo(p.x, p.y); e.preventDefault(); };
  const move = e => { if (!drawing) return; const p = pt(e); ctx.lineTo(p.x, p.y); ctx.stroke(); e.preventDefault(); };
  const end = () => { drawing = false; };
  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  clr.onclick = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

  root.appendChild(el('div', 'field', `<label>Signature width (% of page width)</label>
    <input id="sw" type="range" min="10" max="60" value="28">`));

  toolbarBtn(root, 'Apply signature', async () => {
    if (!st.file) return toast('Pick a PDF first');
    if (!st.pos) return toast('Tap the page to place the signature');
    busy(true, 'Signing…');
    try {
      const doc = await loadEditable(await fileBytes(st.file));
      const page = doc.getPage(st.pageNo - 1);
      const { width, height } = page.getSize();
      const png = await doc.embedPng(b64ToBytes(canvasToPng(canvas)));
      const w = width * (+$('#sw', root).value / 100);
      const h = w * (canvas.height / canvas.width);
      page.drawImage(png, {
        x: Math.min(st.pos.x * width, width - w),
        y: Math.max(0, height - st.pos.y * height - h / 2),
        width: w, height: h,
      });
      busy(false);
      await finishPdf(await doc.save(), outName(st.file, 'signed'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

export async function doodleTool(root) {
  let file, doc, pageNo = 1, ink = null, inkCtx = null;
  let strokes = [];                       // per-page stroke lists are kept so pages can be revisited
  const pages = new Map();                // pageNo -> strokes[]
  const holder = el('div', '');
  holder.style.cssText = 'position:relative;margin:10px 0;background:#fff;border-radius:10px;overflow:hidden;touch-action:none';
  pickCard(root, {
    onChange: async f => {
      file = f[0];
      doc = await pdfjs.getDocument({ data: await fileBytes(file) }).promise;
      pages.clear(); pageNo = 1;
      if (!holder.parentNode) root.insertBefore(holder, pickAnchor);
      await draw();
    },
  });
  const pickAnchor = el('div');            // keeps the preview right under the file picker
  root.appendChild(pickAnchor);
  const nav = el('div', 'row');
  nav.style.cssText = 'align-items:center;gap:6px;margin:8px 0';
  const pPrev = el('button', 'ghost', '‹'), pNext = el('button', 'ghost', '›');
  const pLabel = el('b', '', 'Page 1');
  pLabel.style.cssText = 'flex:1;text-align:center';
  [pPrev, pLabel, pNext].forEach(n => { if (n !== pLabel) n.style.flex = '0 0 auto'; nav.appendChild(n); });
  root.appendChild(nav);
  pPrev.onclick = () => { if (doc && pageNo > 1) { pageNo--; draw(); } };
  pNext.onclick = () => { if (doc && pageNo < doc.numPages) { pageNo++; draw(); } };

  const doodleRow = el('div', 'row');
  doodleRow.appendChild(el('div', 'field', `<label>Colour</label><input id="dc" type="color" value="#e11d48">`));
  doodleRow.appendChild(el('div', 'field', `<label>Pen size</label><input id="dw" type="range" min="1" max="14" value="3">`));
  root.appendChild(doodleRow);
  const btns = el('div', 'row');
  const undo = el('button', 'ghost', 'Undo');
  const clear = el('button', 'ghost', 'Clear page');
  btns.append(undo, clear);
  root.appendChild(btns);

  const repaint = () => {
    if (!inkCtx) return;
    inkCtx.clearRect(0, 0, ink.width, ink.height);
    strokes.forEach(st => {
      inkCtx.strokeStyle = st.color; inkCtx.lineWidth = st.w * ink.width / 340;
      inkCtx.lineCap = inkCtx.lineJoin = 'round';
      inkCtx.beginPath();
      st.pts.forEach((p, i) => { const X = p.x * ink.width, Y = p.y * ink.height; i ? inkCtx.lineTo(X, Y) : inkCtx.moveTo(X, Y); });
      if (st.pts.length === 1) inkCtx.lineTo(st.pts[0].x * ink.width + 0.1, st.pts[0].y * ink.height);
      inkCtx.stroke();
    });
  };

  async function draw() {
    if (!doc) return;
    pageNo = Math.max(1, Math.min(pageNo, doc.numPages));
    pLabel.textContent = `Page ${pageNo} / ${doc.numPages}`;
    strokes = pages.get(pageNo) || [];
    pages.set(pageNo, strokes);
    const vp = (await doc.getPage(pageNo)).getViewport({ scale: 1 });
    const cssW = Math.min(holder.clientWidth || root.clientWidth || 340, 520);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const view = await renderPageCanvas(doc, pageNo, (cssW / vp.width) * dpr);
    view.style.cssText = 'width:100%;display:block';
    // transparent ink layer on top — only this layer is saved into the PDF, so the page stays sharp
    ink = document.createElement('canvas');
    ink.width = 1400; ink.height = Math.round(1400 * vp.height / vp.width);
    ink.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair';
    inkCtx = ink.getContext('2d');
    holder.innerHTML = ''; holder.append(view, ink);
    repaint();
    let cur = null;
    const pt = e => {
      const r = ink.getBoundingClientRect();
      return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
    };
    ink.onpointerdown = e => {
      try { ink.setPointerCapture(e.pointerId); } catch (_) { }
      cur = { color: $('#dc', root).value, w: +$('#dw', root).value, pts: [pt(e)] };
      strokes.push(cur); repaint(); e.preventDefault();
    };
    ink.onpointermove = e => { if (cur) { cur.pts.push(pt(e)); repaint(); } };
    ink.onpointerup = ink.onpointercancel = () => { cur = null; };
  }
  undo.onclick = () => { if (!strokes.length) return toast('Nothing to undo'); strokes.pop(); repaint(); };
  clear.onclick = () => { strokes.length = 0; repaint(); };

  toolbarBtn(root, 'Save drawing into PDF', async () => {
    if (!file || !doc) return toast('Pick a PDF first');
    const marked = [...pages.entries()].filter(([, st]) => st.length);
    if (!marked.length) return toast('Draw something first');
    busy(true, 'Saving…');
    try {
      const docLib = await loadEditable(await fileBytes(file));
      for (const [n, st] of marked) {
        const page = docLib.getPage(n - 1);
        const { width, height } = page.getSize();
        const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
        const layer = document.createElement('canvas');
        layer.width = 2000; layer.height = Math.round(2000 * vp.height / vp.width);
        const g = layer.getContext('2d');
        g.lineCap = g.lineJoin = 'round';
        st.forEach(s0 => {
          g.strokeStyle = s0.color; g.lineWidth = s0.w * layer.width / 340;
          g.beginPath();
          s0.pts.forEach((p, i) => { const X = p.x * layer.width, Y = p.y * layer.height; i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
          if (s0.pts.length === 1) g.lineTo(s0.pts[0].x * layer.width + 0.1, s0.pts[0].y * layer.height);
          g.stroke();
        });
        const png = await docLib.embedPng(b64ToBytes(canvasToPng(layer)));
        freeCanvas(layer);
        page.drawImage(png, { x: 0, y: 0, width, height });
      }
      busy(false);
      await finishPdf(await docLib.save(), outName(file, 'doodle'));
    } catch (e) { busy(false); toast(e.message); }
  });
}

/* ================= SCAN ================= */
/* Native camera capture — system camera app with the real Android permission dialog */
let lastCameraError = '';
async function nativeCamera(Cam) {
  lastCameraError = '';
  try {
    let st = await Cam.checkPermissions();
    if (!st || st.camera !== 'granted') st = await Cam.requestPermissions({ permissions: ['camera'] });
    if (!st || st.camera !== 'granted') { lastCameraError = 'Camera permission denied'; return null; }
  } catch (_) { /* plugin may prompt on its own */ }

  // Try a full-quality data URL first, then lighter variants: some devices
  // fail the bridge transfer for very large base64 strings.
  const attempts = [
    { quality: 85, allowEditing: false, resultType: 'dataUrl', source: 'CAMERA', direction: 'REAR', saveToGallery: false, width: 1800, height: 2400, correctOrientation: true },
    { quality: 80, allowEditing: false, resultType: 'dataUrl', source: 'CAMERA', saveToGallery: false },
    { quality: 70, resultType: 'dataUrl', source: 'CAMERA' },
  ];
  for (const opts of attempts) {
    try {
      const photo = await Cam.getPhoto(opts);
      if (photo && photo.dataUrl) {
        const b64 = String(photo.dataUrl).split(',')[1];
        if (!b64) { lastCameraError = 'Empty photo'; continue; }
        return new File([b64ToBytes(b64)], 'scan-' + Date.now() + '.jpg', { type: 'image/jpeg' });
      }
      const url = photo && (photo.webPath || photo.path);
      if (url) {
        const blob = await (await fetch(url)).blob();
        return new File([blob], 'scan-' + Date.now() + '.jpg', { type: blob.type || 'image/jpeg' });
      }
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/cancel/i.test(msg)) return null;     // user backed out — no error banner
      lastCameraError = msg;
    }
  }
  return null;
}

/* WebView file chooser fallback — opens the phone camera without the plugin. */
function systemCameraCapture() {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.setAttribute('capture', 'environment');
    inp.style.display = 'none';
    inp.onchange = () => {
      const f = inp.files && inp.files[0] ? inp.files[0] : null;
      inp.remove();
      res(f);
    };
    document.body.appendChild(inp);
    inp.click();
  });
}

async function cameraSession(onShots) {
  const Cap = window.Capacitor;
  const Cam = Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.Plugins && Cap.Plugins.Camera;

  // Android: native camera plugin so permissions + system UI behave correctly
  if (Cam) {
    const body = el('div', '');
    const grid = el('div', 'scan-grid');
    grid.id = 'scanGrid';
    const count = el('p', 'note', '0 pages captured');
    count.id = 'scanCount';
    body.append(grid, count);
    const shots = [];
    const addShot = f => {
      if (!f) return;
      shots.push(f);
      const img = document.createElement('img');
      img.src = URL.createObjectURL(f);
      grid.appendChild(img);
      count.textContent = `${shots.length} page${shots.length > 1 ? 's' : ''} captured`;
    };
    const btns = el('div', 'row');
    btns.style.marginTop = '12px';
    const cap = el('button', 'primary', 'Capture page');
    cap.style.cssText = 'flex:1;padding:13px;border-radius:14px;background:var(--accent);color:#fff;font-weight:600';
    const gal = el('button', 'ghost', 'Gallery');
    gal.style.cssText = 'flex:0 0 auto;padding:13px 14px;border-radius:14px;background:var(--card)';
    const done = el('button', 'ghost', 'Done');
    done.style.cssText = 'flex:0 0 auto;padding:13px 18px;border-radius:14px;background:var(--card)';
    btns.append(cap, gal, done);
    body.appendChild(btns);
    const errLine = el('p', 'note', '');
    errLine.style.cssText = 'color:var(--danger);margin-top:8px';
    const sysBtn = el('button', 'ghost', 'Open phone camera instead');
    sysBtn.style.cssText = 'width:100%;padding:12px;border-radius:12px;background:var(--card);margin-top:6px;display:none';
    body.append(errLine, sysBtn);
    const m = modal({ title: 'Scan pages', body, actions: [] });

    cap.onclick = async () => {
      cap.disabled = true;
      errLine.textContent = '';
      const f = await nativeCamera(Cam);
      cap.disabled = false;
      if (f) { addShot(f); return; }
      errLine.textContent = lastCameraError ? 'Camera: ' + lastCameraError : '';
      sysBtn.style.display = 'block';
    };
    sysBtn.onclick = async () => {
      const f = await systemCameraCapture();
      if (f) { addShot(f); errLine.textContent = ''; sysBtn.style.display = 'none'; }
    };
    gal.onclick = async () => {
      const fs = await pickFile('image/*', true);
      (Array.isArray(fs) ? fs : fs ? [fs] : []).forEach(addShot);
    };
    done.onclick = () => { m.close(); onShots(shots); };
    return;
  }

  // Browser fallback: live preview via getUserMedia
  const body = el('div', '');
  body.innerHTML = `<video id="cam" playsinline autoplay muted style="width:100%;border-radius:14px;background:#000"></video>
    <div class="row" style="margin-top:10px">
      <button id="shot" class="primary" style="padding:12px;border-radius:12px;background:var(--accent);color:#fff">Capture</button>
      <button id="done" style="padding:12px;border-radius:12px;background:var(--card)">Done</button>
    </div>
    <p class="note" id="scanCount">0 pages captured</p>`;
  const m = modal({ title: 'Scan pages', body, actions: [] });
  const video = $('#cam', body);
  const shots = [];
  let stream;
  m.onClose = () => { try { stream && stream.getTracks().forEach(t => t.stop()); } catch (_) {} };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } });
    video.srcObject = stream;
  } catch (e) {
    body.innerHTML = `<p class="note">Camera not available (${e.message}). Use "Pick image" instead.</p>`;
    const b = el('button', 'primary', 'Pick image instead');
    b.style.cssText = 'width:100%;padding:14px;border-radius:14px;background:var(--accent);color:#fff';
    b.onclick = async () => { m.close(); onShots(await pickFile('image/*', true)); };
    body.appendChild(b);
    return;
  }
  $('#shot', body).onclick = () => {
    // raw colour frame — scanning filters run in the scanner review step
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    shots.push(c);
    $('#scanCount', body).textContent = `${shots.length} page${shots.length > 1 ? 's' : ''} captured`;
  };
  $('#done', body).onclick = () => {
    m.close();
    onShots(shots);
  };
}

/* Downscale + clean a capture so scanned pages are sharp and small. */
export async function scanTool(root) {
  await scannerTool(root, {
    capture: () => new Promise(res => cameraSession(shots => res(shots || []))),
    finish: (bytes, name) => finishPdf(bytes, name),
  });
}

export async function idCardTool(root) {
  root.appendChild(el('p', 'note', 'Capture the front and back of an ID card. Both sides are placed on one A4 page.'));
  const slots = [null, null];
  const wrap = el('div', 'row');
  [0, 1].forEach(i => {
    const box = el('button', 'dropzone', `<b>${i === 0 ? 'Front' : 'Back'}</b>Tap to capture`);
    box.style.minHeight = '110px';
    box.onclick = async () => {
      const Cap = window.Capacitor;
      const Cam = Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.Plugins && Cap.Plugins.Camera;
      let f = Cam ? await nativeCamera(Cam) : null;
      if (!f) f = await pickFile('image/*');
      if (f) { slots[i] = f; box.innerHTML = `<b>${i === 0 ? 'Front' : 'Back'}</b><img src="${URL.createObjectURL(f)}" style="width:100%;border-radius:8px">`; }
    };
    wrap.appendChild(box);
  });
  root.appendChild(wrap);
  root.appendChild(el('div', 'field', '<label>Note text (optional)</label><input id="idn" type="text" placeholder="e.g. ID copy – 2026">'));
  toolbarBtn(root, 'Create ID PDF', async () => {
    if (!slots[0] && !slots[1]) return toast('Add at least one side');
    busy(true, 'Building…');
    try {
      const doc = await PDFDocument.create();
      const page = doc.addPage(A4);
      const { width, height } = page.getSize();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      let y = height - 70;
      const note = $('#idn', root)?.value || '';
      if (note) page.drawText(note, { x: 50, y, size: 12, font });
      y -= 40;
      for (const f of slots) {
        if (!f) continue;
        const img = await doc.embedJpg(await imageToJpeg(f, { maxSide: 2400 }));
        const maxW = width - 100, maxH = height / 3;
        const s = Math.min(maxW / img.width, maxH / img.height);
        page.drawImage(img, { x: 50, y: y - img.height * s, width: img.width * s, height: img.height * s });
        y -= img.height * s + 30;
      }
      busy(false);
      await finishPdf(await doc.save(), 'id-card.pdf');
    } catch (e) { busy(false); toast(e.message); }
  });
}

/* ================= PRIVATE VAULT ================= */
export async function vaultTool(root) {
  const host = window.PdfMasterHost;
  if (!host || !host.listHidden) {
    root.appendChild(el('p', 'note', 'Private Vault works inside the Android app. Open PDF Master on your phone to hide photos and videos.'));
    return;
  }
  const { ensureVaultUnlocked } = await import('./app.js');
  if (!(await ensureVaultUnlocked())) {
    root.appendChild(el('p', 'note', 'Private space is locked. Unlock it to see hidden items.'));
    return;
  }
  if (!host.hasAllFiles || !host.hasAllFiles()) {
    root.appendChild(el('p', 'note', 'Allow “All files” access so the vault can move photos and videos out of your gallery. Everything stays on this phone.'));
    toolbarBtn(root, 'Allow file access', () => host.requestAllFiles());
    return;
  }
  toolbarBtn(root, 'Lock private space', () => window.dispatchEvent(new Event('pdfmaster-lock')), 'ghost');
  root.appendChild(el('p', 'note', 'Only the photos and videos you pick are moved into the encrypted vault. Every other file stays in your phone and gallery untouched. Hidden items are AES-256 encrypted and survive app reinstall.'));

  const hiddenList = el('div', 'file-list');
  const mediaList = el('div', 'file-list');

  const refreshHidden = () => {
    let items = [];
    try { items = JSON.parse(host.listHidden() || '[]'); } catch (_) { }
    hiddenList.innerHTML = '';
    if (!items.length) {
      hiddenList.appendChild(el('div', 'empty', `<span>${icon('shield', 24)}</span><b>Nothing hidden yet</b>Hidden photos and videos will appear here.`));
      return;
    }
    items.forEach(it => {
      const kind = it.t === 'video' ? 'video' : it.t === 'image' ? 'image' : 'doc';
      const row = el('div', 'file-row', `
        <span class="fr-thumb">${icon(kind, 18)}</span>
        <div class="fr-body"><b>${escapeHtml(it.n)}</b><small>${kb(it.s || 0)} · hidden</small></div>
        <div class="row-actions">
          <button class="mini-btn" data-unhide title="Restore">${icon('download', 16)}</button>
          <button class="mini-btn" data-del title="Delete">${icon('trash', 16)}</button>
        </div>`);
      row.querySelector('[data-unhide]').onclick = e => {
        e.stopPropagation();
        if (host.unhide(it.n)) { toast('Restored to Gallery (Pictures/Movies)'); refreshHidden(); }
        else toast('Could not restore that file');
      };
      row.querySelector('[data-del]').onclick = e => {
        e.stopPropagation();
        modal({
          title: 'Delete forever?',
          body: `<p class="note">“${escapeHtml(it.n)}” will be permanently deleted from the vault.</p>`,
          actions: [
            { label: 'Cancel' },
            { label: 'Delete', primary: true, onClick: () => { host.deleteHidden(it.n); refreshHidden(); } },
          ],
        });
      };
      if (it.t === 'image') {
        row.onclick = () => {
          const data = host.readHidden(it.n);
          if (!data) return toast('Could not open that image');
          modal({
            title: it.n,
            body: `<img src="data:${/\.(png)$/i.test(it.n) ? 'image/png' : /\.(webp)$/i.test(it.n) ? 'image/webp' : /\.(gif)$/i.test(it.n) ? 'image/gif' : 'image/jpeg'};base64,${data}" style="width:100%;border-radius:14px;display:block" alt="">`,
            actions: [{ label: 'Close', primary: true }],
          });
        };
      }
      hiddenList.appendChild(row);
    });
  };

  const showMedia = () => {
    busy(true, 'Scanning gallery…');
    let items = [];
    try { items = JSON.parse(host.listMedia() || '[]'); } catch (_) { }
    busy(false);
    mediaList.innerHTML = '';
    if (!items.length) {
      mediaList.appendChild(el('div', 'empty', `<span>${icon('image', 24)}</span><b>No photos or videos found</b>`));
      return;
    }
    items.slice(0, 400).forEach(it => {
      const row = el('div', 'file-row', `
        <span class="fr-thumb">${icon(it.t === 'video' ? 'video' : 'image', 18)}</span>
        <div class="fr-body"><b>${escapeHtml(it.n)}</b><small>${kb(it.s || 0)}</small></div>
        <button class="mini-btn" data-hide title="Hide">${icon('eyeOff', 17)}</button>`);
      row.querySelector('[data-hide]').onclick = e => {
        e.stopPropagation();
        modal({
          title: 'Hide this ' + (it.t === 'video' ? 'video' : 'photo') + '?',
          body: `<p class="note">“${escapeHtml(it.n)}” will be moved out of your gallery into the private vault. You can restore it any time.</p>`,
          actions: [
            { label: 'Cancel' },
            {
              label: 'Hide', primary: true, onClick: () => {
                const ok = host.hideFile(it.p || it.u, it.n);
                if (ok) { toast('Hidden from gallery'); showMedia(); }
                else toast('Could not hide that file');
              },
            },
          ],
        });
      };
      mediaList.appendChild(row);
    });
  };

  const tabs = el('div', 'chips');
  const tabHidden = el('button', 'chip active', 'Hidden items');
  const tabGallery = el('button', 'chip', 'Hide from gallery');
  tabs.append(tabHidden, tabGallery);
  const panelHidden = el('div');
  panelHidden.appendChild(hiddenList);
  const panelGallery = el('div', 'hidden');
  panelGallery.appendChild(mediaList);
  tabHidden.onclick = () => {
    tabHidden.classList.add('active'); tabGallery.classList.remove('active');
    panelHidden.classList.remove('hidden'); panelGallery.classList.add('hidden');
    refreshHidden();
  };
  tabGallery.onclick = () => {
    tabGallery.classList.add('active'); tabHidden.classList.remove('active');
    panelGallery.classList.remove('hidden'); panelHidden.classList.add('hidden');
    showMedia();
  };
  root.append(tabs, panelHidden, panelGallery);
  refreshHidden();
}

/* ================= EDIT PDF ================= */
function hexRgb(hex) {
  const h = String(hex || '#1f2937').replace('#', '');
  return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
}

function fileToDataUrl(file) {
  // PNG stays lossless (keeps transparency); everything else becomes an upright JPEG.
  if (/png$/i.test(file.type || '')) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
  return imageToJpeg(file, { maxSide: 2000 }).then(bytes => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return 'data:image/jpeg;base64,' + btoa(bin);
  });
}

export async function editTool(root, ctx) {
  const source = ctx && ctx.bytes ? ctx : null;
  let bytes = source ? new Uint8Array(source.bytes) : null;
  let name = source ? source.name : 'document.pdf';
  let jsDoc = null, pageNo = 1, tool = 'text';
  let signData = null, imageData = null, penStroke = null, lastSwipe = 0;
  const anns = [];

  root.innerHTML = '';
  const intro = el('p', 'note', source
    ? `Editing “${escapeHtml(name)}”. “Save a copy” creates a new file — your original stays untouched.`
    : 'Pick a PDF, then add text, signature, images, highlights or freehand notes. “Save a copy” keeps the original untouched.');
  root.appendChild(intro);

  if (!bytes) {
    pickCard(root, {
      onChange: async f => {
        if (!f[0]) return;
        bytes = new Uint8Array(await fileBytes(f[0]));
        name = f[0].name || 'document.pdf';
        intro.textContent = `Editing “${name}”. “Save a copy” creates a new file.`;
        await load();
      },
    });
  }

  const chips = el('div', 'chips');
  const TOOLSET = [['text', 'Text'], ['sign', 'Signature'], ['image', 'Image'], ['highlight', 'Highlight'], ['pen', 'Pen']];
  const chipEls = TOOLSET.map(([id, label]) => {
    const b = el('button', 'chip' + (id === tool ? ' active' : ''), label);
    b.onclick = () => { tool = id; chipEls.forEach(x => x.classList.toggle('active', x === b)); renderControls(); draw(); };
    chips.appendChild(b);
    return b;
  });
  root.appendChild(chips);

  const nav = el('div', 'row');
  nav.style.cssText = 'align-items:center;gap:6px;margin:10px 0';
  const prev = el('button', 'ghost', '‹');
  const next = el('button', 'ghost', '›');
  const pageLabel = el('b', '', 'Page 1');
  pageLabel.style.cssText = 'flex:1;text-align:center';
  const rot = el('button', 'ghost', '⟳');
  const del = el('button', 'ghost', '🗑');
  const undo = el('button', 'ghost', '↶');
  [prev, pageLabel, next, rot, del, undo].forEach(n => { n.style.flex = '0 0 auto'; nav.appendChild(n); });
  pageLabel.style.flex = '1';
  root.appendChild(nav);

  const stage = el('div');
  stage.style.cssText = 'position:relative;margin:6px 0 12px;border-radius:12px;overflow:hidden;background:#fff;min-height:120px';
  root.appendChild(stage);

  const controls = el('div');
  root.appendChild(controls);

  const saveBtn = el('button', 'primary', 'Save a copy');
  saveBtn.style.marginTop = '12px';
  root.appendChild(saveBtn);

  prev.onclick = () => { if (!jsDoc) return; pageNo = Math.max(1, pageNo - 1); draw(); };
  next.onclick = () => { if (!jsDoc) return; pageNo = Math.min(jsDoc.numPages, pageNo + 1); draw(); };
  rot.onclick = () => mutate(doc => {
    const p = doc.getPage(pageNo - 1);
    p.setRotation(degrees((p.getRotation().angle + 90) % 360));
  });
  del.onclick = () => {
    if (!jsDoc || jsDoc.numPages < 2) return toast('A PDF needs at least one page');
    mutate(doc => doc.removePage(pageNo - 1));
  };
  undo.onclick = () => { if (!anns.length) return toast('Nothing to undo'); anns.pop(); draw(); };

  async function load() {
    if (!bytes) return;
    jsDoc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    pageNo = Math.max(1, Math.min(pageNo, jsDoc.numPages));
    await draw();
  }

  async function mutate(fn) {
    if (!bytes) return toast('Pick a PDF first');
    busy(true, 'Working…');
    try {
      const doc = await loadEditable(bytes);
      fn(doc);
      bytes = new Uint8Array(await doc.save());
      if (anns.length) { anns.length = 0; toast('Annotations cleared after page change'); }
      await load();
    } catch (e) { toast(e.message || String(e)); }
    busy(false);
  }

  async function draw() {
    if (!jsDoc) return;
    const vp = (await jsDoc.getPage(pageNo)).getViewport({ scale: 1 });
    const targetW = Math.min(stage.clientWidth || root.clientWidth || 340, 520);
    const c = await renderPageCanvas(jsDoc, pageNo, targetW / vp.width);
    c.style.cssText = 'width:100%;display:block';
    stage.innerHTML = '';
    stage.appendChild(c);
    pageLabel.textContent = `Page ${pageNo} / ${jsDoc.numPages}`;

    const layer = el('div');
    layer.style.cssText = 'position:absolute;inset:0';
    stage.appendChild(layer);

    anns.filter(a => a.page === pageNo).forEach(a => {
      if (a.type === 'text') {
        const d = el('div', '', escapeHtml(a.text).replace(/\n/g, '<br>'));
        const k = (stage.clientWidth || c.clientWidth || vp.width) / vp.width;   // preview px per PDF point
        d.style.cssText = `position:absolute;left:${a.x * 100}%;top:${a.y * 100}%;transform:translate(0,-50%);font:${a.size * k}px/1.2 system-ui,sans-serif;color:${a.color};white-space:nowrap;pointer-events:none`;
        layer.appendChild(d);
      } else if (a.type === 'highlight') {
        const d = el('div');
        d.style.cssText = `position:absolute;left:${a.x * 100}%;top:${a.y * 100}%;width:${a.w * 100}%;height:${a.h * 100}%;transform:translate(-50%,-50%);background:${a.color};opacity:.38;pointer-events:none`;
        layer.appendChild(d);
      } else if (a.type === 'image') {
        const im = el('img');
        im.src = a.dataUrl;
        im.style.cssText = `position:absolute;left:${a.x * 100}%;top:${a.y * 100}%;width:${a.w * 100}%;transform:translate(-50%,-50%);pointer-events:none`;
        layer.appendChild(im);
      }
    });

    const pen = document.createElement('canvas');
    pen.width = c.width; pen.height = c.height;
    pen.style.cssText = `position:absolute;inset:0;width:100%;height:100%;touch-action:none;pointer-events:${tool === 'pen' ? 'auto' : 'none'}`;
    stage.appendChild(pen);

    function drawPen() {
      const g = pen.getContext('2d');
      g.clearRect(0, 0, pen.width, pen.height);
      anns.filter(a => a.page === pageNo && a.type === 'pen').forEach(a => {
        g.beginPath();
        g.lineWidth = Math.max(1, a.width * (pen.width / vp.width));
        g.strokeStyle = a.color; g.lineCap = 'round'; g.lineJoin = 'round';
        a.points.forEach((p, i) => { const X = p.x * pen.width, Y = p.y * pen.height; i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
        g.stroke();
      });
    }
    drawPen();

    stage.onclick = e => {
      if (tool === 'pen') return;
      if (Date.now() - lastSwipe < 450) return;
      const r = c.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      if (tool === 'text') {
        const text = ($('#etext', controls)?.value || '').trim();
        if (!text) return toast('Type the text first');
        anns.push({ page: pageNo, type: 'text', x, y, text, size: +($('#esize', controls)?.value || 18), color: $('#ecolor', controls)?.value || '#1f2937' });
      } else if (tool === 'highlight') {
        anns.push({ page: pageNo, type: 'highlight', x, y, w: (+($('#ew', controls)?.value || 40)) / 100, h: (+($('#eh', controls)?.value || 6)) / 100, color: $('#ecolor', controls)?.value || '#fde047' });
      } else if (tool === 'image') {
        if (!imageData) return toast('Pick an image first');
        anns.push({ page: pageNo, type: 'image', x, y, w: (+($('#ew', controls)?.value || 30)) / 100, dataUrl: imageData });
      } else if (tool === 'sign') {
        if (!signData) return toast('Draw your signature first');
        anns.push({ page: pageNo, type: 'image', x, y, w: (+($('#ew', controls)?.value || 28)) / 100, dataUrl: signData });
      }
      draw();
    };

    // swipe / drag left-right on the page to change pages (pen has its own drawing layer)
    if (tool !== 'pen') {
      let sx = null, sy = null;
      stage.onpointerdown = e => {
        sx = e.clientX; sy = e.clientY;
        try { stage.setPointerCapture(e.pointerId); } catch (_) { }
      };
      stage.onpointerup = e => {
        if (sx == null) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        sx = sy = null;
        if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
        lastSwipe = Date.now();
        if (dx < 0) {
          if (pageNo < jsDoc.numPages) { pageNo++; draw(); } else toast('Last page');
        } else if (pageNo > 1) { pageNo--; draw(); } else toast('First page');
      };
      stage.onpointercancel = () => { sx = sy = null; };
    } else {
      stage.onpointerdown = null;
      stage.onpointerup = null;
      stage.onpointercancel = null;
    }

    let active = false;
    const pt = e => {
      const r = pen.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
      };
    };
    pen.onpointerdown = e => {
      if (tool !== 'pen') return;
      active = true;
      try { pen.setPointerCapture(e.pointerId); } catch (_) { }
      penStroke = { page: pageNo, type: 'pen', color: $('#ecolor', controls)?.value || '#2563eb', width: +($('#ew', controls)?.value || 2.5), points: [pt(e)] };
      anns.push(penStroke);
      drawPen();
    };
    pen.onpointermove = e => { if (!active || !penStroke) return; penStroke.points.push(pt(e)); drawPen(); };
    pen.onpointerup = pen.onpointercancel = () => { active = false; penStroke = null; };
  }

  function renderControls() {
    controls.innerHTML = '';
    const field = (id, label, type, val, attrs = '') => {
      const f = el('div', 'field', `<label>${label}</label><input id="${id}" type="${type}" value="${val}" ${attrs}>`);
      controls.appendChild(f);
    };
    if (tool === 'text') {
      field('etext', 'Text', 'text', '', 'placeholder="Type here"');
      field('esize', 'Size', 'number', '18', 'min="6" max="90"');
      field('ecolor', 'Colour', 'color', '#1f2937');
    } else if (tool === 'highlight') {
      field('ecolor', 'Colour', 'color', '#fde047');
      field('ew', 'Width %', 'number', '40', 'min="5" max="95"');
      field('eh', 'Height %', 'number', '6', 'min="2" max="25"');
    } else if (tool === 'pen') {
      field('ecolor', 'Pen colour', 'color', '#2563eb');
      field('ew', 'Pen width', 'number', '2.5', 'min="0.5" max="10" step="0.5"');
      controls.appendChild(el('p', 'note', 'Draw directly on the page with your finger.'));
    } else if (tool === 'image') {
      field('ew', 'Width %', 'number', '30', 'min="5" max="90"');
      const b = el('button', 'ghost', 'Choose image');
      b.onclick = async () => {
        const f = await pickFile('image/*');
        if (!f) return;
        imageData = await fileToDataUrl(f);
        renderControls();
      };
      controls.appendChild(b);
      if (imageData) {
        const im = el('img');
        im.src = imageData;
        im.style.cssText = 'width:90px;border-radius:8px;margin-top:8px;display:block';
        controls.appendChild(im);
      }
    } else if (tool === 'sign') {
      field('ew', 'Width %', 'number', '28', 'min="5" max="60"');
      const pad = document.createElement('canvas');
      pad.width = 600; pad.height = 220;
      pad.style.cssText = 'width:100%;background:#fff;border:1px solid var(--stroke);border-radius:10px;touch-action:none;margin-top:8px';
      controls.appendChild(pad);
      const g = pad.getContext('2d');
      g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#111827';
      let drawing = false;
      const pos = e => {
        const r = pad.getBoundingClientRect();
        return { x: (e.clientX - r.left) / r.width * pad.width, y: (e.clientY - r.top) / r.height * pad.height };
      };
      pad.onpointerdown = e => { drawing = true; try { pad.setPointerCapture(e.pointerId); } catch (_) { } const p = pos(e); g.beginPath(); g.moveTo(p.x, p.y); };
      pad.onpointermove = e => { if (!drawing) return; const p = pos(e); g.lineTo(p.x, p.y); g.stroke(); };
      pad.onpointerup = pad.onpointercancel = () => { drawing = false; signData = pad.toDataURL('image/png'); };
      const clr = el('button', 'link', 'Clear signature');
      clr.onclick = () => { g.clearRect(0, 0, pad.width, pad.height); signData = null; };
      controls.appendChild(clr);
    }
  }

  saveBtn.onclick = async () => {
    if (!bytes) return toast('Pick a PDF first');
    busy(true, 'Saving…');
    try {
      const doc = await loadEditable(bytes);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (const a of anns) {
        const page = doc.getPage(a.page - 1);
        const { width, height } = page.getSize();
        const px = a.x * width, py = height - a.y * height;
        if (a.type === 'text') {
          const size = a.size || 18;
          if (needsUnicode(a.text)) {
            const r = await rasterText(a.text, size, a.color);
            const emb = await doc.embedPng(r.bytes);
            page.drawImage(emb, { x: px, y: py - r.h / 2 - 0, width: r.w, height: r.h });
          } else {
            toWinAnsi(a.text).text.split('\n').forEach((ln, i) => {
              page.drawText(ln, { x: px, y: py - size * (0.85 + i * 1.25), size, font, color: hexRgb(a.color) });
            });
          }
        } else if (a.type === 'image') {
          const b = b64ToBytes(String(a.dataUrl).split(',')[1]);
          const img = /^data:image\/png/i.test(a.dataUrl) ? await doc.embedPng(b) : await doc.embedJpg(b);
          const w = a.w * width, h = w * (img.height / img.width);
          page.drawImage(img, { x: px - w / 2, y: py - h / 2, width: w, height: h });
        } else if (a.type === 'highlight') {
          const w = a.w * width, h = a.h * height;
          page.drawRectangle({ x: px - w / 2, y: py - h / 2, width: w, height: h, color: hexRgb(a.color), opacity: 0.38 });
        } else if (a.type === 'pen' && a.points.length > 1) {
          for (let i = 1; i < a.points.length; i++) {
            const p0 = a.points[i - 1], p1 = a.points[i];
            page.drawLine({
              start: { x: p0.x * width, y: height - p0.y * height },
              end: { x: p1.x * width, y: height - p1.y * height },
              thickness: a.width || 2, color: hexRgb(a.color), lineCap: 1,
            });
          }
        }
      }
      const out = await doc.save();
      busy(false);
      await finishPdf(out, name.replace(/\.pdf$/i, '') + '-edited.pdf');
    } catch (e) {
      busy(false);
      toast(e.message || String(e));
    }
  };

  renderControls();
  if (bytes) await load();
}

export async function runEditor(rec) {
  const { showView } = await import('./app.js');
  showView('tool');
  document.getElementById('toolTitle').textContent = 'Edit PDF';
  await editTool(document.getElementById('toolRoot'), rec);
}
