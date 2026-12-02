/**
 * Clean, original geometric inline SVG icon library (no proprietary game art).
 * Returns safe DOM SVGElement nodes using createElementNS.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  // UI icons
  refresh: [
    ['path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
    ['path', { d: 'M3 3v5h5' }],
    ['path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }],
    ['path', { d: 'M16 16h5v5' }],
  ],
  share: [
    ['circle', { cx: '18', cy: '5', r: '3' }],
    ['circle', { cx: '6', cy: '12', r: '3' }],
    ['circle', { cx: '18', cy: '19', r: '3' }],
    ['line', { x1: '8.59', y1: '13.51', x2: '15.42', y2: '17.49' }],
    ['line', { x1: '15.41', y1: '6.51', x2: '8.59', y2: '10.49' }],
  ],
  copy: [
    ['rect', { x: '9', y: '9', width: '13', height: '13', rx: '2' }],
    ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
  ],
  check: [['polyline', { points: '20 6 9 17 4 12' }]],
  search: [
    ['circle', { cx: '11', cy: '11', r: '7' }],
    ['line', { x1: '21', y1: '21', x2: '16.65', y2: '16.65' }],
  ],
  wrench: [
    ['path', { d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' }],
  ],
  sliders: [
    ['line', { x1: '4', y1: '6', x2: '20', y2: '6' }],
    ['line', { x1: '4', y1: '12', x2: '20', y2: '12' }],
    ['line', { x1: '4', y1: '18', x2: '20', y2: '18' }],
    ['circle', { cx: '9', cy: '6', r: '2', fill: 'currentColor' }],
    ['circle', { cx: '15', cy: '12', r: '2', fill: 'currentColor' }],
    ['circle', { cx: '11', cy: '18', r: '2', fill: 'currentColor' }],
  ],
  sun: [
    ['circle', { cx: '12', cy: '12', r: '4' }],
    ['path', { d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41' }],
  ],
  moon: [['path', { d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' }]],
  coins: [
    ['circle', { cx: '9', cy: '9', r: '6' }],
    ['path', { d: 'M15.47 11.12A6 6 0 1 1 11.12 15.47' }],
    ['path', { d: 'M9 6.5v5' }],
  ],
  spark: [
    ['polygon', { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' }],
  ],
  info: [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['line', { x1: '12', y1: '16', x2: '12', y2: '12' }],
    ['line', { x1: '12', y1: '8', x2: '12.01', y2: '8' }],
  ],
  close: [
    ['line', { x1: '18', y1: '6', x2: '6', y2: '18' }],
    ['line', { x1: '6', y1: '6', x2: '18', y2: '18' }],
  ],
  alert: [
    ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
    ['line', { x1: '12', y1: '9', x2: '12', y2: '13' }],
    ['line', { x1: '12', y1: '17', x2: '12.01', y2: '17' }],
  ],

  // Attachment & weapon category geometric icons
  optics: [
    ['circle', { cx: '12', cy: '12', r: '8' }],
    ['circle', { cx: '12', cy: '12', r: '2.2' }],
    ['line', { x1: '12', y1: '2', x2: '12', y2: '6' }],
    ['line', { x1: '12', y1: '18', x2: '12', y2: '22' }],
    ['line', { x1: '2', y1: '12', x2: '6', y2: '12' }],
    ['line', { x1: '18', y1: '12', x2: '22', y2: '12' }],
  ],
  muzzles: [
    ['rect', { x: '3', y: '8', width: '14', height: '8', rx: '2' }],
    ['line', { x1: '17', y1: '10', x2: '21', y2: '10' }],
    ['line', { x1: '17', y1: '14', x2: '21', y2: '14' }],
    ['line', { x1: '7', y1: '8', x2: '7', y2: '16' }],
    ['line', { x1: '11', y1: '8', x2: '11', y2: '16' }],
  ],
  suppressed: [
    ['rect', { x: '2', y: '9', width: '13', height: '6', rx: '1.5' }],
    ['path', { d: 'M18 9l4 6M22 9l-4 6' }],
  ],
  barrels: [
    ['line', { x1: '2', y1: '10', x2: '22', y2: '10' }],
    ['line', { x1: '2', y1: '14', x2: '22', y2: '14' }],
    ['rect', { x: '3', y: '8', width: '4', height: '8', rx: '1' }],
  ],
  handguards: [
    ['rect', { x: '3', y: '7', width: '18', height: '10', rx: '2' }],
    ['line', { x1: '7', y1: '11', x2: '10', y2: '11' }],
    ['line', { x1: '14', y1: '11', x2: '17', y2: '11' }],
    ['line', { x1: '7', y1: '14', x2: '10', y2: '14' }],
    ['line', { x1: '14', y1: '14', x2: '17', y2: '14' }],
  ],
  foregrips: [
    ['rect', { x: '4', y: '4', width: '16', height: '4', rx: '1' }],
    ['path', { d: 'M10 8l-1 12h4l1-12' }],
  ],
  pistol_grips: [
    ['path', { d: 'M7 4h9l-2 16H9L7 4z' }],
    ['line', { x1: '9', y1: '9', x2: '14', y2: '9' }],
    ['line', { x1: '9.5', y1: '13', x2: '13.5', y2: '13' }],
  ],
  stocks: [
    ['path', { d: 'M3 6h4v12H3z' }],
    ['path', { d: 'M7 8l14 2v4l-14 2' }],
  ],
  magazines: [
    ['path', { d: 'M8 3h8l-1 10-3 8H7l2-8L8 3z' }],
    ['line', { x1: '9', y1: '7', x2: '15', y2: '7' }],
  ],
  mounts: [
    ['rect', { x: '3', y: '9', width: '18', height: '6', rx: '1' }],
    ['line', { x1: '7', y1: '6', x2: '7', y2: '9' }],
    ['line', { x1: '12', y1: '6', x2: '12', y2: '9' }],
    ['line', { x1: '17', y1: '6', x2: '17', y2: '9' }],
  ],
  receivers: [
    ['path', { d: 'M3 8h18v7H9l-2 3H3V8z' }],
    ['line', { x1: '7', y1: '11', x2: '15', y2: '11' }],
  ],
  charging_handles: [
    ['path', { d: 'M4 12h14' }],
    ['path', { d: 'M18 8v8' }],
    ['path', { d: 'M4 9l3 3-3 3' }],
  ],
  gas_blocks: [
    ['rect', { x: '6', y: '6', width: '12', height: '12', rx: '2' }],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  ammo: [
    ['path', { d: 'M9 21V9l3-6 3 6v12H9z' }],
    ['line', { x1: '9', y1: '17', x2: '15', y2: '17' }],
  ],

  // Weapon class silhouettes (clean geometric)
  rifle: [
    ['path', { d: 'M2 10h13l2-2h5v3h-5l-1 2h-4l-1 5h-2l1-5H7l-2 4H2v-7z' }],
    ['path', { d: 'M11 13l1 5' }],
  ],
  smg: [
    ['path', { d: 'M3 9h14v4h-4l-1 6h-2l1-6H8l-1 4H4l1-4H3V9z' }],
    ['line', { x1: '17', y1: '11', x2: '21', y2: '11' }],
  ],
  sniper: [
    ['path', { d: 'M2 12h11l2-2h7v2h-7l-1 2H7l-3 3H2v-5z' }],
    ['rect', { x: '8', y: '6', width: '7', height: '3', rx: '1' }],
  ],
  shotgun: [
    ['path', { d: 'M2 11h19v2H10l-3 4H2v-6z' }],
    ['line', { x1: '11', y1: '15', x2: '18', y2: '15' }],
  ],
  pistol: [
    ['path', { d: 'M4 7h15v4h-7l-2 8H6l2-8H4V7z' }],
  ],
  crossbow: [
    ['line', { x1: '3', y1: '12', x2: '21', y2: '12' }],
    ['path', { d: 'M15 4c3 3 3 13 0 16' }],
    ['line', { x1: '15', y1: '4', x2: '7', y2: '12' }],
    ['line', { x1: '15', y1: '20', x2: '7', y2: '12' }],
  ],
  launcher: [
    ['rect', { x: '3', y: '8', width: '16', height: '6', rx: '1' }],
    ['polygon', { points: '19 7 22 11 19 15' }],
    ['line', { x1: '8', y1: '14', x2: '8', y2: '19' }],
    ['line', { x1: '14', y1: '14', x2: '14', y2: '18' }],
  ],

  // Gear slots
  armor: [
    ['path', { d: 'M12 2L4 5v6c0 5.5 3.4 9.7 8 11 4.6-1.3 8-5.5 8-11V5l-8-3z' }],
  ],
  rig: [
    ['rect', { x: '4', y: '6', width: '16', height: '14', rx: '2' }],
    ['path', { d: 'M8 6V3M16 6V3' }],
    ['rect', { x: '7', y: '11', width: '4', height: '6', rx: '1' }],
    ['rect', { x: '13', y: '11', width: '4', height: '6', rx: '1' }],
  ],
  helmet: [
    ['path', { d: 'M4 14a8 8 0 0 1 16 0v3H4v-3z' }],
    ['path', { d: 'M4 17l3 3h10l3-3' }],
  ],
  visor: [
    ['path', { d: 'M4 8h16v6a8 8 0 0 1-16 0V8z' }],
    ['line', { x1: '4', y1: '11', x2: '20', y2: '11' }],
  ],
  headset: [
    ['path', { d: 'M4 14v-2a8 8 0 0 1 16 0v2' }],
    ['rect', { x: '3', y: '13', width: '4', height: '7', rx: '1.5' }],
    ['rect', { x: '17', y: '13', width: '4', height: '7', rx: '1.5' }],
  ],
  backpack: [
    ['rect', { x: '5', y: '6', width: '14', height: '15', rx: '3' }],
    ['path', { d: 'M9 6V4a3 3 0 0 1 6 0v2' }],
    ['rect', { x: '8', y: '12', width: '8', height: '5', rx: '1' }],
  ],
};

export function createIcon(name, { size = 16, className = '', label = '' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (className) svg.setAttribute('class', className);
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }

  const shapes = ICON_PATHS[name] || ICON_PATHS.rifle;
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    svg.appendChild(el);
  }
  return svg;
}

export function iconNameForWeaponClass(weaponClass) {
  const c = String(weaponClass || '').toLowerCase();
  if (c.includes('submachine') || c.includes('smg')) return 'smg';
  if (c.includes('marksman') || c.includes('bolt')) return 'sniper';
  if (c.includes('shotgun')) return 'shotgun';
  if (c.includes('pistol')) return 'pistol';
  if (c.includes('crossbow')) return 'crossbow';
  if (c.includes('launcher')) return 'launcher';
  return 'rifle';
}

export function iconNameForCategory(category) {
  if (Object.hasOwn(ICON_PATHS, category)) return category;
  return 'mounts';
}
