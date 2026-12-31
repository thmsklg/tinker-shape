// Simple line icons in the text colour (emoji would use a different font).
// Classic script (works from a double-clicked file): <script src="icons.js"></script>, then ICONS.name or applyIcons().
// In the HTML: <button data-icon="name">
;(() => {

const svg = (d) =>
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`

const ICONS = {
  check: svg('<path d="M3 8.5l3.2 3L13 4.5" stroke-width="1.8"/>'),
  plus: svg('<path d="M8 3v10M3 8h10"/>'),
  play: svg('<path d="M5 3.5v9l7-4.5z" fill="currentColor"/>'),
  pause: svg('<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.2"/>'),
  prev: svg('<path d="M4 3.5v9M12.5 3.5v9L6 8z" fill="currentColor"/>'),
  next: svg('<path d="M12 3.5v9M3.5 3.5v9L10 8z" fill="currentColor"/>'),
  back: svg('<path d="M10 3.5L5.5 8l4.5 4.5"/>'),
  sound: svg(
    '<path d="M2.5 6v4h2.5l3.5 3V3L5 6z" fill="currentColor"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4"/>',
  ),
  muted: svg('<path d="M2.5 6v4h2.5l3.5 3V3L5 6z" fill="currentColor"/><path d="M11 6l4 4M15 6l-4 4"/>'),
  full: svg('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
  edit: svg('<path d="M10.5 2.5l3 3-8 8H2.5v-3z"/>'),
  close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  right: svg('<path d="M6 3.5L10.5 8 6 12.5" stroke-width="1.8"/>'),
  down: svg('<path d="M3.5 6L8 10.5 12.5 6" stroke-width="1.8"/>'),
  expandAll: svg('<path d="M4.5 3.5L8 7l3.5-3.5M4.5 9L8 12.5 11.5 9"/>'),
  collapseAll: svg('<path d="M4.5 7L8 3.5 11.5 7M4.5 12.5L8 9l3.5 3.5"/>'),
  cog: svg(
    '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/><circle cx="8" cy="8" r="4.6"/>',
  ),
  panelLeft: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M6 2.5v11"/>'),
  panelRight: svg('<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M10 2.5v11"/>'),
  // history panel: restore from the bin, open a folder
  restore: svg('<path d="M5.5 4.5L2.5 7l3 2.5"/><path d="M2.5 7h7a3.5 3.5 0 0 1 0 7H7"/>'),
  folder: svg('<path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.5 1.6h6.3a1 1 0 0 1 1 1v5.3a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/>'),
  // open outside the app (Explorer, the default player): a box with an arrow leaving it
  external: svg('<path d="M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7"/><path d="M9.5 2.5h4v4M13.5 2.5L8 8"/>'),
  // turn a picture a quarter left / right: a circle arrow
  rotL: svg('<path d="M3 6.5A5.2 5.2 0 1 1 3.4 10"/><path d="M2.5 3v3.5H6"/>'),
  rotR: svg('<path d="M13 6.5A5.2 5.2 0 1 0 12.6 10"/><path d="M13.5 3v3.5H10"/>'),
  // turn upside down (180 degrees): a half circle arrow
  rot180: svg('<path d="M2 11a5 5 0 0 1 10 0"/><path d="M9.8 9l2.2 2.3L14.2 9"/>'),
  refresh: svg('<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/>'),
  loop: svg(
    '<path d="M3 7.5V6a2 2 0 0 1 2-2h7.5"/><path d="M10.5 2.5L12.5 4l-2 1.5"/><path d="M13 8.5V10a2 2 0 0 1-2 2H3.5"/><path d="M5.5 13.5L3.5 12l2-1.5"/>',
  ),
  // level: sound turned to one loudness (Normalize): arrows from above and below meet at a line
  level: svg('<path d="M2.5 8h11M8 1.5v4M6 3.5l2 2 2-2M8 14.5v-4M6 12.5l2-2 2 2"/>'),
  // cut: scissors (Ctrl+X: files waiting to be moved)
  cut: svg('<circle cx="4.5" cy="11.5" r="2"/><circle cx="11.5" cy="11.5" r="2"/><path d="M5.9 10L12 2.5M10.1 10L4 2.5"/>'),
  more: svg(
    '<circle cx="3.5" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r="1.2" fill="currentColor" stroke="none"/>',
  ),
  redo: svg('<path d="M10.5 4.5L13.5 7l-3 2.5"/><path d="M13.5 7h-7a3.5 3.5 0 0 0 0 7H9"/>'),
  copy: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5V3a.5.5 0 0 0-.5-.5H3a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5h.5"/>'),
  trash: svg('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5"/>'),
  // arrow keys in the shortcut list
  arrowLeft: svg('<path d="M13 8H3.5M7 4.5L3.5 8 7 11.5"/>'),
  arrowRight: svg('<path d="M3 8h9.5M9 4.5L12.5 8 9 11.5"/>'),
  arrowUp: svg('<path d="M8 13V3.5M4.5 7L8 3.5 11.5 7"/>'),
  arrowDown: svg('<path d="M8 3v9.5M4.5 9L8 12.5 11.5 9"/>'),
  // workspace folder types
  fpv: svg('<rect x="1.5" y="4.5" width="9" height="7" rx="1.5"/><path d="M10.5 7l4-2v6l-4-2"/>'),
  shadow: svg(
    '<rect x="1.5" y="4.5" width="13" height="7.5" rx="3"/><path d="M5 6.8v3M3.5 8.3h3"/><circle cx="10.5" cy="7.5" r=".6" fill="currentColor"/><circle cx="12" cy="9" r=".6" fill="currentColor"/>',
  ),
  photos: svg(
    '<rect x="1.5" y="3" width="13" height="10" rx="1.5"/><circle cx="5.5" cy="6.5" r="1.2"/><path d="M2 12l4-4 3 3 2-2 3.5 3.5"/>',
  ),
  music: svg(
    '<path d="M6 12V3.8l7.5-1.6v8.3"/><circle cx="4.2" cy="12" r="1.8" fill="currentColor"/><circle cx="11.7" cy="10.5" r="1.8" fill="currentColor"/>',
  ),
  undo: svg('<path d="M5.5 4.5L2.5 7l3 2.5"/><path d="M2.5 7h7a3.5 3.5 0 0 1 0 7H7"/>'),
  paste: svg('<path d="M5.5 3.5H4a1 1 0 0 0-1 1V13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V4.5a1 1 0 0 0-1-1h-1.5"/><rect x="5.5" y="2" width="5" height="3" rx="1"/>'),
  duplicate: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M9.5 7.8v3.4M7.8 9.5h3.4M10.5 3.5V3a.5.5 0 0 0-.5-.5H3a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5h.5"/>'),
  upload: svg('<path d="M8 10.5V2.5M4.8 5.5L8 2.5l3.2 3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2"/>'),
  download: svg('<path d="M8 2.5v8M4.8 7.5L8 10.5l3.2-3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2"/>'),
  save: svg('<path d="M3.5 2.5h7l3 3v7a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/><path d="M5 2.5v3.5h5V2.5M5 13.5V9.5h6v4"/>'),
  warning: svg('<path d="M8 2.5l6 11H2z"/><path d="M8 6.5v3.2M8 11.6v.1"/>'),
  // drawing in 3D: what to do with a shape
  move: svg('<path d="M8 1.8v12.4M1.8 8h12.4M6 3.8l2-2 2 2M6 12.2l2 2 2-2M3.8 6l-2 2 2 2M12.2 6l2 2-2 2"/>'),
  mirror: svg('<path d="M8 2v12" stroke-dasharray="1.6 2.2"/><path d="M5.5 4.5v7H2zM10.5 4.5v7H14z"/>'),
  align: svg('<path d="M2.5 2v12"/><rect x="5" y="3.5" width="8.5" height="3.2" rx=".8"/><rect x="5" y="9.3" width="5" height="3.2" rx=".8"/>'),
  home: svg('<path d="M2 7.8L8 2.5l6 5.3M4 6.5v7h8v-7"/>'),
  ground: svg('<path d="M8 2v7.5M5 6.8l3 3 3-3M2.5 13.5h11"/>'),
  plane: svg('<path d="M1.5 10L8 6.5l6.5 3.5L8 13.5z"/><path d="M8 7.5V2M6.2 3.6L8 1.8l1.8 1.8"/>'),
  ruler: svg('<path d="M10.8 1.8l3.4 3.4-9 9-3.4-3.4z"/><path d="M8.8 3.8l1.4 1.4M6.5 6.1l1.4 1.4M4.2 8.4l1.4 1.4"/>'),
  group: svg('<path d="M10 6V3.5a1 1 0 0 0-1-1H3.5a1 1 0 0 0-1 1V9a1 1 0 0 0 1 1H6v2.5a1 1 0 0 0 1 1h5.5a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1z"/>'),
  ungroup: svg('<rect x="2" y="2" width="6" height="6" rx="1"/><rect x="8.8" y="8.8" width="5.2" height="5.2" rx="1"/>'),
  subtract: svg('<path d="M10 6V3.5a1 1 0 0 0-1-1H3.5a1 1 0 0 0-1 1V9a1 1 0 0 0 1 1H6V7a1 1 0 0 1 1-1z"/><path d="M12 6h.5a1 1 0 0 1 1 1v.5M13.5 10.5v2a1 1 0 0 1-1 1h-2M8 13.5H7a1 1 0 0 1-1-1V12"/>'),
  intersect: svg('<rect x="2.5" y="2.5" width="7.5" height="7.5" rx="1" stroke-dasharray="1.8 2"/><rect x="6" y="6" width="7.5" height="7.5" rx="1" stroke-dasharray="1.8 2"/><path d="M6 6h4v4H6z" fill="currentColor"/>'),
  roundEdge: svg('<path d="M2.5 13.5V8A5.5 5.5 0 0 1 8 2.5h5.5"/><path d="M2.5 4.8V2.5h2.3" stroke-dasharray="1.4 2"/>'),
  flatEdge: svg('<path d="M2.5 13.5V8L8 2.5h5.5"/><path d="M2.5 4.8V2.5h2.3" stroke-dasharray="1.4 2"/>'),
  // the shapes themselves
  box: svg('<path d="M8 1.8l5.5 3v6.4L8 14.2l-5.5-3V4.8z"/><path d="M2.5 4.8L8 7.8l5.5-3M8 7.8v6.4"/>'),
  cylinder: svg('<ellipse cx="8" cy="3.8" rx="5" ry="2"/><path d="M3 3.8v8.4c0 1.1 2.2 2 5 2s5-.9 5-2V3.8"/>'),
  sphere: svg('<circle cx="8" cy="8" r="6"/><path d="M2 8c0 1.4 2.7 2.4 6 2.4s6-1 6-2.4"/>'),
  cone: svg('<path d="M8 1.8L3 12c0 1.2 2.2 2.1 5 2.1s5-.9 5-2.1z"/>'),
  ring: svg('<ellipse cx="8" cy="8" rx="6.2" ry="4.4"/><ellipse cx="8" cy="7.4" rx="2.6" ry="1.5"/>'),
  text: svg('<path d="M3 4.5V3h10v1.5M8 3v10M6 13h4"/>'),
  mesh: svg('<path d="M8 1.8l6 4-2.2 7.4H4.2L2 5.8z"/><path d="M2 5.8h12M8 1.8L5.2 5.8l2.8 7.4 2.8-7.4z"/>'),
}

// Fill every [data-icon] element below root. Safe to call again: an icon that is already there is replaced, not added twice.
function applyIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    el.querySelector(':scope > svg')?.remove()
    el.insertAdjacentHTML('afterbegin', ICONS[el.dataset.icon] || '')
  }
}

window.ICONS = ICONS
window.applyIcons = applyIcons
})()
