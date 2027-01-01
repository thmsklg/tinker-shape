// Simple line icons in the text colour (emoji would use a different font).
// Classic script (works from a double-clicked file): <script src="icons.js"></script>, then ICONS.name or applyIcons().
// In the HTML: <button data-icon="name">
;(() => {

const svg = (d, line = 1.6) =>
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
// for icons with many parts: as thin as the Compact style makes the others
const thin = (d) => svg(d, 1.2)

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
  user: svg('<circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="6.3" r="2.1"/><path d="M3.9 12.6a4.4 4.4 0 0 1 8.2 0"/>'),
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
  torus: thin('<ellipse cx="8" cy="8" rx="6.3" ry="4.6"/><path d="M4.8 7.1c.5 1.3 1.7 2 3.2 2s2.7-.7 3.2-2M5.7 8.2c.5-.7 1.3-1.1 2.3-1.1s1.8.4 2.3 1.1"/>'),
  pyramid: thin('<path d="M8 1.8L2 11.2l5 3 7-3zM8 1.8l-1 12.4"/>'),
  triangle: thin('<path d="M5.5 3.8L1.8 12.8h7.4zM5.5 3.8l5-1.6 3.7 9-5 1.6"/>'),
  hemisphere: thin('<path d="M2 10.4a6 6 0 0 1 12 0"/><ellipse cx="8" cy="10.4" rx="6" ry="2.2"/>'),
  polygon: thin('<path d="M5 2.8h6l3 2.6-3 2.6H5L2 5.4zM2 5.4v5.2l3 2.6h6l3-2.6V5.4M5 8v5.2M11 8v5.2"/>'),
  star: thin('<path d="M8 1.9L9.7 6.2L14.3 6.5L10.8 9.4L11.9 13.8L8 11.4L4.1 13.8L5.2 9.4L1.7 6.5L6.3 6.2z"/>'),
  thread: thin('<path d="M5 4.6V2.2h6v1M5 11.4v2.4h6v-3.6M4 6l8-2.2M4 9l8-2.2M4 12l8-2.2"/>'),
  nut: thin('<path d="M4.7 2.4h6.6L14.6 8l-3.3 5.6H4.7L1.4 8z"/><circle cx="8" cy="8" r="2.7"/>'),
  gear: thin('<path d="M12.8 6.8L14.6 7L14.6 9L12.8 9.2L12.2 10.5L13.4 12L12 13.4L10.5 12.2L9.2 12.8L9 14.6L7 14.6L6.8 12.8L5.5 12.2L4 13.4L2.6 12L3.8 10.5L3.2 9.2L1.4 9L1.4 7L3.2 6.8L3.8 5.5L2.6 4L4 2.6L5.5 3.8L6.8 3.2L7 1.4L9 1.4L9.2 3.2L10.5 3.8L12 2.6L13.4 4L12.2 5.5z"/><circle cx="8" cy="8" r="1.9"/>'),
  // modelling: what makes or changes a body
  sketch: thin('<path d="M2 14h12M10.8 1.8l2.5 2.5-6.9 6.9-3.2.7.7-3.2z"/>'),
  extrude: thin('<path d="M4.5 4.5H14V14H4.5zM4.5 4.5L2 2h9.5L14 4.5M2 2v9.5L4.5 14" stroke-width="1.1"/><path d="M8.5 8.5H14V14H8.5z" stroke-width="1.1" fill="currentColor" fill-opacity=".4"/>'),
  revolve: thin('<path d="M12.1 4.1a6 6 0 1 0 0 7.8L9.3 9.5a2.3 2.3 0 1 1 0-3z" fill="currentColor" fill-opacity=".4"/><path d="M10.2 8h4.6" stroke-dasharray="1.2 2.2"/>'),
  sweep: thin('<path d="M2 13v-1.5C2 8.3 4.4 7 6.5 7c2 0 3-1 3-4h4c0 5.3-2.3 7.8-6 7.8-1 0-1.5.4-1.5 1.2v1c0 1.3-4 1.3-4 0z" fill="currentColor" fill-opacity=".4"/><ellipse cx="11.5" cy="3" rx="2" ry="1.1"/>'),
  loft: thin('<path d="M4.8 3c0 4-.8 7-2.8 9.5L8 14.3l6-1.8c-2-2.5-2.8-5.5-2.8-9.5" fill="currentColor" fill-opacity=".4"/><ellipse cx="8" cy="3" rx="3.2" ry="1.3"/>'),
  shell: thin('<path d="M4.5 4.5H14V14H4.5zM4.5 4.5L2 2h9.5L14 4.5M2 2v9.5L4.5 14" stroke-width="1.1"/><path d="M7.2 4.5v6.2h4.1V4.5z" stroke-width="1.1" fill="currentColor" fill-opacity=".4"/>'),
  draft: thin('<path d="M8.4 4.4H14V14H4.8z" fill="currentColor" fill-opacity=".4"/><path d="M8.4 4.4L6.2 2h5.5L14 4.4M6.2 2L2 11.6 4.8 14"/>'),
  patternLine: thin('<rect x="2" y="2" width="4.6" height="4.6" rx=".6"/><rect x="9.4" y="2" width="4.6" height="4.6" rx=".6" fill="currentColor" fill-opacity=".4"/><rect x="2" y="9.4" width="4.6" height="4.6" rx=".6" fill="currentColor" fill-opacity=".4"/><rect x="9.4" y="9.4" width="4.6" height="4.6" rx=".6" fill="currentColor" fill-opacity=".4"/>'),
  patternCircle: thin('<circle cx="5.6" cy="3" r="2" stroke-width="1.1"/><circle cx="12.7" cy="5.7" r="2" stroke-width="1.1" fill="currentColor" fill-opacity=".4"/><circle cx="10.4" cy="13" r="2" stroke-width="1.1" fill="currentColor" fill-opacity=".4"/><circle cx="3.3" cy="10.3" r="2" stroke-width="1.1" fill="currentColor" fill-opacity=".4"/><path d="M1.5 5.2l13 5.6" stroke-width="1" stroke-dasharray="1.4 2.2"/>'),
  variable: thin('<path d="M4 2.5c-2 3-2 8 0 11M12 2.5c2 3 2 8 0 11M5.9 5.9c1.3-.6 1.8.5 2.1 2.1s.8 2.7 2.1 2.1M10.3 5.7l-4.6 4.6"/>'),
  // drawing on a plane: a ring is a point that is clicked
  line: thin('<path d="M4.9 11.1l6.2-6.2"/><circle cx="3.4" cy="12.6" r="1.6" stroke-width="1.1"/><circle cx="12.6" cy="3.4" r="1.6" stroke-width="1.1"/>'),
  rectangle: thin('<path d="M3.4 10.5V3.4h7.1M12.6 5.5v7.1H5.5"/><circle cx="12.6" cy="3.4" r="1.6" stroke-width="1.1"/><circle cx="3.4" cy="12.6" r="1.6" stroke-width="1.1"/>'),
  rectangleCentre: thin('<path d="M10.5 3.4H2.4v9.4h10.2V5.5"/><circle cx="12.6" cy="3.4" r="1.6" stroke-width="1.1"/><circle cx="7.5" cy="8.1" r="1.6" stroke-width="1.1"/>'),
  circle: thin('<path d="M12.5 6a5.6 5.6 0 1 1-2.5-2.5"/><circle cx="11.6" cy="4.4" r="1.6" stroke-width="1.1"/><circle cx="7.5" cy="8.5" r="1.6" stroke-width="1.1"/>'),
  arc: thin('<path d="M2.8 9.7a5.6 5.6 0 0 1 3.3-3.5M9.9 6.2a5.6 5.6 0 0 1 3.3 3.5"/><circle cx="2.4" cy="11.6" r="1.6" stroke-width="1.1"/><circle cx="8" cy="5.8" r="1.6" stroke-width="1.1"/><circle cx="13.6" cy="11.6" r="1.6" stroke-width="1.1"/><circle cx="8" cy="11.6" r="1" fill="currentColor" stroke="none"/>'),
  roundCorner: thin('<path d="M2.5 13.5V10A7.5 7.5 0 0 1 10 2.5h3.5"/><path d="M2.5 5.5v-3h3" stroke-width="1.1" stroke-dasharray="1.3 2"/>'),
  trim: thin('<circle cx="3.6" cy="4.5" r="1.9"/><circle cx="3.6" cy="11.5" r="1.9"/><path d="M5.2 5.6L14 12.5M5.2 10.4L14 3.5"/>'),
  extend: thin('<path d="M1.5 8H5" stroke-width="1.9"/><circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.8" cy="8" r="0.9" fill="currentColor" stroke="none"/><path d="M14 2.5v11"/>'),
  offset: thin('<path d="M2 13.5V6.5a4 4 0 0 1 8 0v1.3h4v5.7H9.7M5 13.5v-7a1 1 0 0 1 2 0v4.2h4.1"/>'),
  useEdge: thin('<path d="M4.5 4.5H14V14H4.5zM4.5 4.5L2 2h9.5L14 4.5M2 2v9.5L4.5 14" stroke-width="1.1"/><path d="M4.5 4.9v8.7" stroke-width="2.2"/>'),
  construction: thin('<path d="M2 2.5v11"/><path d="M14 2.5v11" stroke-dasharray="2.2 2.2"/><path d="M11 5.5H5M6.6 3.9L5 5.5l1.6 1.6M5 10.5h6M9.4 8.9l1.6 1.6-1.6 1.6" stroke-width="1.1"/>'),
  dimension: thin('<path d="M4.8 11.2l6.4-6.4M8 4.8h3.2V8M8 11.2H4.8V8M11.6 1.7l2.7 2.7M1.7 11.6l2.7 2.7"/>'),
  // rules between lines and points
  coincident: thin('<path d="M2 14l3.3-3.3M10.7 5.3L14 2"/><path d="M10.9 10.9L13.7 13.7" stroke-width="1.9"/><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none"/>'),
  horizontal: thin('<path d="M2.5 8h11" stroke-width="1.9"/>'),
  vertical: thin('<path d="M8 2.5v11" stroke-width="1.9"/>'),
  parallel: thin('<path d="M2.2 5.7l8 8" stroke-width="1.9"/><path d="M6.3 2.3l7.7 7.7"/>'),
  perpendicular: thin('<path d="M2.5 13.3h11" stroke-width="1.9"/><path d="M6.5 2v10M6.5 7.8h4.5v4"/>'),
  equal: thin('<path d="M4 5.8h8M4 10.2h8" stroke-width="1.9"/>'),
  tangent: thin('<path d="M2.2 12L12 2.2" stroke-width="1.9"/><circle cx="10.6" cy="10" r="3.6"/>'),
  // parts put together: a shaded part moves, an arrow shows how
  insert: thin('<path d="M2 7.4l4.5-2 4.5 2v4.8l-4.5 2-4.5-2zM2 7.4l4.5 2 4.5-2M6.5 9.4v4.8M12.5 1.5v5M10 4h5"/>'),
  pin: thin('<path d="M5.2 1.8h5.6M6.2 1.8v4L3.8 9.2h8.4L9.8 5.8v-4" fill="currentColor" fill-opacity=".4"/><path d="M8 9.2v5.3"/>'),
  assembly: thin('<path d="M1.8 3.5h5v3h2.5v3H6.8v3h-5z"/><path d="M9.2 3.5h5v9h-5v-1.3h2.3V4.8H9.2z" fill="currentColor" fill-opacity=".4"/>'),
  mateFastened: thin('<path d="M1.8 4h6.2v8H1.8z"/><path d="M8 4h6.2v8H8z" fill="currentColor" fill-opacity=".4"/><path d="M4.9 8h6.2M4.9 6.6v2.8M11.1 6.6v2.8" stroke-width="1.7"/>'),
  mateRevolute: thin('<path d="M8 1.2v13.6" stroke-dasharray="1.6 2.2"/><path d="M4.8 5.9C3 6.4 1.8 7.2 1.8 8.1c0 1.7 2.8 3 6.2 3s6.2-1.3 6.2-3c0-1.3-1.6-2.3-4-2.7M12.1 3.7l-1.9 1.7 1.5 2.1"/>'),
  mateSlider: thin('<path d="M4 5.5h8v5H4z" fill="currentColor" fill-opacity=".4"/><path d="M8 5.5V1.2M8 10.5v4.3M6.2 3L8 1.2 9.8 3M6.2 13L8 14.8 9.8 13"/>'),
  mateCylindrical: thin('<path d="M8 1.2v13.6M6.2 3L8 1.2 9.8 3M6.2 13L8 14.8 9.8 13"/><path d="M4.8 5.9C3 6.4 1.8 7.2 1.8 8.1c0 1.7 2.8 3 6.2 3s6.2-1.3 6.2-3c0-1.3-1.6-2.3-4-2.7M12.1 3.7l-1.9 1.7 1.5 2.1"/>'),
  matePlanar: thin('<path d="M1.5 10.3L8 7l6.5 3.3L8 13.6z"/><path d="M5 10.3l3-1.5 3 1.5-3 1.5z" fill="currentColor" fill-opacity=".4"/><path d="M3 3.5h10M4.8 1.7L3 3.5l1.8 1.8M11.2 1.7L13 3.5l-1.8 1.8"/>'),
  mateBall: thin('<circle cx="8" cy="7.4" r="2.9" fill="currentColor" fill-opacity=".4"/><path d="M10.2 5.2l3.6-3.6" stroke-width="1.9"/><path d="M2.2 8.4h1.3a4.6 4.6 0 0 0 9 0h1.3v5.8H2.2z"/>'),
  // lists of parts and features
  eye: thin('<path d="M1.5 8C3 5.2 5.3 3.8 8 3.8S13 5.2 14.5 8C13 10.8 10.7 12.2 8 12.2S3 10.8 1.5 8z"/><circle cx="8" cy="8" r="2"/>'),
  eyeOff: thin('<path d="M6.2 4.1A7 7 0 0 1 8 3.8c2.7 0 5 1.4 6.5 4.2a9 9 0 0 1-1.9 2.4M10.2 11.8a7 7 0 0 1-2.2.4c-2.7 0-5-1.4-6.5-4.2a9 9 0 0 1 2.4-2.8M2.5 2.5l11 11"/>'),
  origin: thin('<circle cx="8" cy="8" r="4"/><circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/><path d="M8 1.5V4M8 12v2.5M1.5 8H4M12 8h2.5"/>'),
  filter: thin('<path d="M2 3h12L9.5 8.5v3.3l-3 1.7v-5z"/>'),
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
