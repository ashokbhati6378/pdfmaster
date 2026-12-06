/* icons.js — refined line icon set (no emoji), 24px grid */
const P = {
  home: '<path d="M3.6 10.4 12 3.7l8.4 6.7V19a1.7 1.7 0 0 1-1.7 1.7h-3.4v-5.9H8.7v5.9H5.3A1.7 1.7 0 0 1 3.6 19Z"/>',
  files: '<path d="M4 7.8A2.2 2.2 0 0 1 6.2 5.6h3.3l2 2.2h6.3A2.2 2.2 0 0 1 20 10v7.2a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 17.2Z"/>',
  scan: '<path d="M4 9V6.6A2.6 2.6 0 0 1 6.6 4H9M15 4h2.4A2.6 2.6 0 0 1 20 6.6V9M20 15v2.4A2.6 2.6 0 0 1 17.4 20H15M9 20H6.6A2.6 2.6 0 0 1 4 17.4V15"/><path d="M4 12h16"/>',
  grid: '<rect x="4" y="4" width="6.4" height="6.4" rx="2"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="2"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="2"/><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="2"/>',
  user: '<circle cx="12" cy="8.4" r="3.6"/><path d="M5 20c.6-3.4 3.5-5.4 7-5.4s6.4 2 7 5.4"/>',
  search: '<circle cx="11" cy="11" r="6.4"/><path d="m16 16 4 4"/>',
  star: '<path d="m12 4.4 2.35 4.76 5.25.77-3.8 3.7.9 5.23L12 16.4l-4.7 2.46.9-5.23-3.8-3.7 5.25-.77Z"/>',
  plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
  chevron: '<path d="m9.6 5.6 6.4 6.4-6.4 6.4"/>',
  chevronLeft: '<path d="m14.4 5.6-6.4 6.4 6.4 6.4"/>',
  close: '<path d="m6.4 6.4 11.2 11.2M17.6 6.4 6.4 17.6"/>',
  share: '<path d="M12 15.6V4.4m0 0L8 8.4m4-4 4 4"/><path d="M5.2 13.6v4.8a1.6 1.6 0 0 0 1.6 1.6h10.4a1.6 1.6 0 0 0 1.6-1.6v-4.8"/>',
  print: '<path d="M7.2 9V4.8h9.6V9"/><rect x="4" y="9" width="16" height="7.2" rx="2.2"/><path d="M7.4 13.6h9.2v5.6H7.4z"/>',
  download: '<path d="M12 4.4v10.4m0 0 4-4m-4 4-4-4"/><path d="M4.8 17.6v1.2a1.6 1.6 0 0 0 1.6 1.6h11.2a1.6 1.6 0 0 0 1.6-1.6v-1.2"/>',
  moon: '<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>',
  merge: '<path d="M6 4v5.2a4 4 0 0 0 4 4h4.4"/><path d="M18 4v5.2a4 4 0 0 1-4 4H5.6"/><path d="M15.2 10.4 18 13.2l-2.8 2.8M8.8 10.4 6 13.2l2.8 2.8"/><path d="M12 17v3.4"/>',
  compress: '<path d="M9 4v3.4a2 2 0 0 1-2 2H4M15 4v3.4a2 2 0 0 0 2 2h3M9 20v-3.4a2 2 0 0 0-2-2H4M15 20v-3.4a2 2 0 0 1 2-2h3"/>',
  pen: '<path d="M4.8 19.2l4.5-1 9.3-9.3a2.2 2.2 0 0 0-3.1-3.1l-9.3 9.3Z"/><path d="m13.6 7.7 3.1 3.1"/>',
  text: '<path d="M5 6.6V5h14v1.6M12 5v14M8.6 19h6.8"/>',
  signature: '<path d="M4 17.4c3.4.6 4.7-8.6 7.2-8.6 2.2 0-.8 8.3 1.6 8.3 1.5 0 2-3.4 3.4-3.4 1.1 0 1.4 2.1 3 2.1"/><path d="M4 20.6h16"/>',
  lock: '<rect x="4.6" y="10.4" width="14.8" height="9.6" rx="3"/><path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4"/><path d="M12 14.2v2"/>',
  unlock: '<rect x="4.6" y="10.4" width="14.8" height="9.6" rx="3"/><path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.2-1.6"/><path d="M12 14.2v2"/>',
  image: '<rect x="3.8" y="5" width="16.4" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m5.5 17 4.3-4.2 3.4 3.2 2.4-2.3 3 3.1"/>',
  video: '<rect x="3.4" y="6.2" width="12.4" height="11.6" rx="2.6"/><path d="m15.8 12 4.4-2.8v5.6L15.8 12Z"/>',
  eyeOff: '<path d="m4 4 16 16"/><path d="M10.6 6.5A9.9 9.9 0 0 1 12 6.4c4.6 0 8 5.6 8 5.6a15 15 0 0 1-3.1 3.5"/><path d="M6.4 9A15.6 15.6 0 0 0 4 12s3.4 5.6 8 5.6a8.7 8.7 0 0 0 3-.5"/><path d="M9.9 10a3 3 0 0 0 4.1 4.2"/>',
  doc: '<path d="M6 4.6h7l5 5V19a1.6 1.6 0 0 1-1.6 1.6H6A1.6 1.6 0 0 1 4.4 19V6.2A1.6 1.6 0 0 1 6 4.6Z"/><path d="M13 4.6v5h5"/>',
  jpg: '<rect x="3.8" y="5" width="16.4" height="14" rx="3"/><path d="M5.6 16.6 9.9 12l3.3 3.1 2.2-2.1 3 3"/>',
  word: '<path d="M6 4.6h7l5 5V19a1.6 1.6 0 0 1-1.6 1.6H6A1.6 1.6 0 0 1 4.4 19V6.2A1.6 1.6 0 0 1 6 4.6Z"/><path d="m8 12.4 1.2 4.2 1.4-3 1.4 3L13.2 12.4"/>',
  txt: '<path d="M6 4.6h7l5 5V19a1.6 1.6 0 0 1-1.6 1.6H6A1.6 1.6 0 0 1 4.4 19V6.2A1.6 1.6 0 0 1 6 4.6Z"/><path d="M8 13h8M8 16.4h5.4"/>',
  split: '<circle cx="7.4" cy="6.6" r="2.4"/><circle cx="7.4" cy="17.4" r="2.4"/><path d="M9.4 8.2 19 17M9.4 15.8 19 7"/>',
  rotate: '<path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1"/><path d="M19.6 4.4v4.2h-4.2"/>',
  trash: '<path d="M5 7.4h14M9.4 7.4V5.6a1.2 1.2 0 0 1 1.2-1.2h2.8a1.2 1.2 0 0 1 1.2 1.2v1.8"/><path d="M6.6 7.4l.8 11a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5l.8-11"/><path d="M10.4 11v5M13.6 11v5"/>',
  reorder: '<path d="M8 5.4h11M8 12h11M8 18.6h11"/><circle cx="4.4" cy="5.4" r=".9"/><circle cx="4.4" cy="12" r=".9"/><circle cx="4.4" cy="18.6" r=".9"/>',
  hash: '<path d="M5 9.4h14M5 14.6h14"/><path d="M10.2 4.4 8.8 19.6M15.2 4.4l-1.4 15.2"/>',
  droplet: '<path d="M12 3.8c3.3 4 5.6 6.6 5.6 9.6a5.6 5.6 0 1 1-11.2 0c0-3 2.3-5.6 5.6-9.6Z"/>',
  extract: '<path d="M5.2 8.4V6.2A1.8 1.8 0 0 1 7 4.4h6.6l4.6 4.6v9.2a1.8 1.8 0 0 1-1.8 1.8h-3"/><path d="M13.4 4.4v4.8h4.8"/><path d="M8.6 13.4v6.2m0 0 2.4-2.4m-2.4 2.4-2.4-2.4"/>',
  info: '<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5.4"/><circle cx="12" cy="7.9" r=".9" fill="currentColor" stroke="none"/>',
  slides: '<rect x="3.8" y="4.6" width="16.4" height="11.4" rx="2.4"/><path d="M12 16v3.4M8.6 21h6.8"/><path d="M7.4 8.4h9M7.4 11.6h5.6"/>',
  camera: '<path d="M4 8.6a1.6 1.6 0 0 1 1.6-1.6h2.2l1.5-2h5.4l1.5 2h2.2A1.6 1.6 0 0 1 20 8.6v8.2a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 16.8Z"/><circle cx="12" cy="12.6" r="3.4"/>',
  sparkles: '<path d="M12 4.2l1.5 3.9 3.9 1.5-3.9 1.5L12 15l-1.5-3.9L6.6 9.6l3.9-1.5Z"/><path d="M18 15.2l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.2 14.4a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H4.3a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V4.3a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.5 1Z"/>',
  arrowLeft: '<path d="M19 12H5.4m0 0 6-6m-6 6 6 6"/>',
  check: '<path d="m5 12.8 4.4 4.4L19 6.8"/>',
  more: '<circle cx="5.4" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.6" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  zoomIn: '<circle cx="11" cy="11" r="6.4"/><path d="m16 16 4 4M11 8.6v4.8M8.6 11h4.8"/>',
  zoomOut: '<circle cx="11" cy="11" r="6.4"/><path d="m16 16 4 4M8.6 11h4.8"/>',
  pages: '<rect x="4.2" y="4.4" width="6.4" height="8" rx="1.6"/><rect x="13.4" y="4.4" width="6.4" height="8" rx="1.6"/><rect x="4.2" y="15.2" width="6.4" height="4.4" rx="1.6"/><rect x="13.4" y="15.2" width="6.4" height="4.4" rx="1.6"/>',
  folder: '<path d="M4 8.2A2.2 2.2 0 0 1 6.2 6h3.1l1.8 2h6.7A2.2 2.2 0 0 1 20 10.2v6.6a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 16.8Z"/>',
  shield: '<path d="M12 3.8 19 6.6v5.2c0 4-3 7-7 8.4-4-1.4-7-4.4-7-8.4V6.6Z"/><path d="m9 12 2.1 2.1L15 10"/>',
  clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3 1.8"/>',
};

export function icon(name, size = 22, cls = '') {
  const body = P[name] || P.doc;
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${body}</svg>`;
}

const TOOL_ICONS = {
  scan: 'camera', idcard: 'scan', import: 'folder', print: 'print',
  merge: 'merge', compress: 'compress', doodle: 'pen', addtext: 'text', sign: 'signature',
  lock: 'lock', unlock: 'unlock', meta: 'info',
  img2pdf: 'image', docx2pdf: 'word', txt2pdf: 'txt', pdf2jpg: 'jpg', pdf2word: 'word',
  pdf2text: 'txt', ppt2pdf: 'slides', pdf2ppt: 'slides',
  split: 'split', rotate: 'rotate', delpages: 'trash', reorder: 'reorder',
  pagenum: 'hash', watermark: 'droplet', extract: 'extract',
  vault: 'shield',
};
export const toolIcon = id => TOOL_ICONS[id] || 'doc';
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(n => {
    if (n.dataset.done === '1') return;
    n.innerHTML = icon(n.dataset.icon, +(n.dataset.size || 22), n.dataset.iclass || '');
    n.dataset.done = '1';
  });
}
export default P;
