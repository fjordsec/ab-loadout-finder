/**
 * Main UI controller for AB Loadout Forge (GitHub Pages static web app).
 * Zero external dependencies; safe DOM rendering via createElement + replaceChildren.
 */

import {
  OPTIC_BUCKET_LABELS,
  OPTIC_BUCKET_ORDER,
  WeaponParetoSolver,
  buildPricedCatalogs,
  buildSocketTree,
  evaluateWeaponBuild,
  fetchLivePrices,
  getDefaultPreset,
  isExcludedName,
  isOnShelf,
  isSightAttachment,
  loadBaseData,
  opticBucket,
  opticScopeLabel,
  pickBestAmmo,
  pruneOrphanedParts,
  resolveOpticFilter,
  runLoadoutSearch,
} from './solver.js';
import { createIcon, iconNameForCategory, iconNameForWeaponClass } from './icons.js';
import {
  buildShareUrlForBuild,
  buildShareUrlForSearch,
  formatBuildAsText,
  parseInitialUrl,
} from './share.js';

const THEME_KEY = 'ab_loadout_theme_v1';

const state = {
  baseData: null,
  liveMap: null,
  priceMeta: { source: 'loading', ageMinutes: null, error: null },
  priceField: 'real_avg_price',
  catalogs: null,
  activeTab: 'finder',
  finderOpts: {
    budget: 60000,
    rounds: 90,
    tier: 4,
    legMeta: false,
    weaponClass: '',
    weapon: '',
    fullAuto: false,
    optic: 'none',
    suppressor: false,
    minErgo: 0,
    ergoWeight: 0.35,
    sort: 'combat',
    useKit: false,
    armorTier: 4,
    helmetTier: 4,
    needHeadset: true,
    minSound: 0.2,
    needVisor: false,
    rigSlots: 10,
    bagSlots: 16,
    useRodriguez: true,
    includeLaunchers: false,
    includeOffShelf: false,
  },
  finderOut: null,
  selectedResultIdx: 0,
  diffOnly: false,
  builder: {
    weaponId: null,
    partIds: [],
    ammoId: null,
    rounds: 90,
    title: '',
    showOffShelf: false,
    gear: {
      armorId: null,
      rigId: null,
      helmetId: null,
      visorId: null,
      headsetId: null,
      backpackId: null,
    },
  },
};

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = String(v);
    else if (k.startsWith('data-')) node.setAttribute(k, String(v));
    else if (k.startsWith('aria-')) node.setAttribute(k, String(v));
    else if (k in node && k !== 'list' && k !== 'type') node[k] = v;
    else node.setAttribute(k, String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child == null || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

const fmt = (n) => Math.trunc(Number(n || 0)).toLocaleString();
const fmtDelta = (n) => {
  const v = Math.round(Number(n || 0));
  if (v > 0) return `+${v}`;
  return String(v);
};

let toastTimer = null;
function showToast(msg) {
  const toast = $('toast-region');
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2600);
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(okMsg);
  }
}

/* ---------------- Theme Management (Modern Web Guidance) ---------------- */

function getEffectiveTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(mode) {
  if (mode === 'dark' || mode === 'light') {
    document.documentElement.dataset.theme = mode;
  } else {
    delete document.documentElement.dataset.theme;
  }
  const eff = getEffectiveTheme();
  const iconWrap = $('theme-icon');
  iconWrap.replaceChildren(createIcon(eff === 'dark' ? 'sun' : 'moon', { size: 16 }));
  $('theme-toggle-btn').title = eff === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  applyTheme(saved);
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', () => {
    if (!localStorage.getItem(THEME_KEY)) applyTheme(null);
  });
  $('theme-toggle-btn').addEventListener('click', () => {
    const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });
}

/* ---------------- Native Dialog Fallback (Modern Web Guidance) ---------------- */

function initDialogFallbacks() {
  const dialog = $('rodriguez-dialog');
  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, d) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

/* ---------------- Accessible Tabs ---------------- */

function selectTab(tabName, { focus = false } = {}) {
  state.activeTab = tabName;
  const tabs = [
    { name: 'finder', btn: $('tab-finder'), panel: $('panel-finder') },
    { name: 'builder', btn: $('tab-builder'), panel: $('panel-builder') },
  ];
  for (const t of tabs) {
    const active = t.name === tabName;
    t.btn.setAttribute('aria-selected', String(active));
    t.btn.tabIndex = active ? 0 : -1;
    t.panel.hidden = !active;
    if (active && focus) t.btn.focus();
  }
  const shareBtnLabel = $('share-current-btn').querySelector('span:last-child');
  shareBtnLabel.textContent = tabName === 'builder' ? 'Copy Build Link' : 'Copy Search Link';
  if (tabName === 'builder' && state.catalogs) {
    ensureBuilderInitialized();
    renderBuilder();
  }
}

function initTabs() {
  const tabBtns = [$('tab-finder'), $('tab-builder')];
  tabBtns[0].addEventListener('click', () => selectTab('finder'));
  tabBtns[1].addEventListener('click', () => selectTab('builder'));

  const tablist = document.querySelector('[role="tablist"]');
  tablist.addEventListener('keydown', (e) => {
    const idx = tabBtns.indexOf(document.activeElement);
    if (idx < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabBtns.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabBtns.length) % tabBtns.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabBtns.length - 1;
      selectTab(nextIdx === 0 ? 'finder' : 'builder', { focus: true });
    }
  });
}

/* ---------------- Static UI Icons ---------------- */

function initStaticIcons() {
  $('brand-icon').replaceChildren(createIcon('optics', { size: 20 }));
  $('rodriguez-icon').replaceChildren(createIcon('coins', { size: 15 }));
  $('refresh-icon').replaceChildren(createIcon('refresh', { size: 14 }));
  $('tab-finder-icon').replaceChildren(createIcon('search', { size: 15 }));
  $('tab-builder-icon').replaceChildren(createIcon('wrench', { size: 15 }));
  $('share-current-icon').replaceChildren(createIcon('share', { size: 15 }));
  $('builder-opt-icon').replaceChildren(createIcon('spark', { size: 15 }));
  $('builder-copy-icon').replaceChildren(createIcon('copy', { size: 15 }));
  $('rodriguez-close-icon').replaceChildren(createIcon('close', { size: 16 }));
}

/* ---------------- Catalog Repricing & Status Bar ---------------- */

function rebuildCatalogs() {
  state.catalogs = buildPricedCatalogs(state.baseData, state.liveMap, {
    priceField: state.priceField,
    useLive: Boolean(state.liveMap),
    useRodriguez: state.finderOpts.useRodriguez,
  });
  renderHeaderStatus();
  populateFilterDropdowns();
  populateBuilderWeaponList();
}

function renderHeaderStatus() {
  const { updatedCount, latestTs, rodInfo } = state.catalogs;
  const dot = $('price-dot');
  const txt = $('price-status-text');

  const shortDate = latestTs ? latestTs.replace('T', ' ').slice(0, 16) + ' UTC' : '';
  if (state.priceMeta.source === 'live') {
    dot.dataset.state = 'live';
    txt.textContent = `Live (${updatedCount}) · ${shortDate}`;
  } else if (state.priceMeta.source === 'cache') {
    dot.dataset.state = 'cache';
    txt.textContent = `Cached ${state.priceMeta.ageMinutes}m · ${shortDate}`;
  } else {
    dot.dataset.state = 'fallback';
    txt.textContent = `Fallback snapshot · ${shortDate}`;
  }

  const rodBtn = $('rodriguez-pill');
  if (rodInfo) {
    rodBtn.hidden = false;
    $('rodriguez-pill-text').textContent = `1 Token = ${rodInfo.rate.toFixed(2)} K (${rodInfo.best.name})`;
    renderRodriguezDialog(rodInfo);
  } else {
    rodBtn.hidden = true;
  }
}

function renderRodriguezDialog(rodInfo) {
  const tbody = $('rodriguez-rates-tbody');
  const rows = rodInfo.exchanges.map((ex, idx) =>
    el('tr', {}, [
      el('th', { scope: 'row' }, [
        ex.name,
        idx === 0 ? el('span', { className: 'badge badge--accent', text: ' Best' }) : null,
      ]),
      el('td', { className: 'num', text: `${fmt(ex.market_price)} K` }),
      el('td', { className: 'num', text: fmt(ex.tokens) }),
      el('td', {
        className: `num ${idx === 0 ? 'stat-good' : ''}`,
        text: `${ex.koen_per_token.toFixed(2)} K`,
      }),
    ]),
  );
  tbody.replaceChildren(...rows);
}

function populateFilterDropdowns() {
  const { W, A, hasShelfData } = state.catalogs;
  const reqShelf = hasShelfData && !state.finderOpts.includeOffShelf;

  // Weapon classes
  const classSel = $('weapon-class-select');
  const prevClass = state.finderOpts.weaponClass;
  const classes = [
    ...new Set(
      Object.values(W)
        .filter(
          (w) =>
            (w.standard_price || 0) >= 50 &&
            !isExcludedName(w.name, state.finderOpts.includeLaunchers) &&
            isOnShelf(w, reqShelf),
        )
        .map((w) => w.weapon_class)
        .filter(Boolean),
    ),
  ].sort();

  const classOpts = [
    el('option', { value: '', text: 'All Classes' }),
    ...classes.map((c) => el('option', { value: c, text: c })),
  ];
  classSel.replaceChildren(...classOpts);
  classSel.value = classes.includes(prevClass) ? prevClass : '';

  // Specific optics grouped by bucket
  const optSel = $('specific-optic-select');
  const byBucket = new Map(OPTIC_BUCKET_ORDER.map((k) => [k, []]));
  for (const a of Object.values(A)) {
    if (
      !isSightAttachment(a) ||
      (a.standard_price || 0) <= 0 ||
      isExcludedName(a.name) ||
      !isOnShelf(a, reqShelf)
    ) {
      continue;
    }
    const bk = opticBucket(a);
    byBucket.get(bk)?.push(a);
  }

  const children = [el('option', { value: '', text: '— Use preset above —' })];
  for (const bk of OPTIC_BUCKET_ORDER) {
    const items = (byBucket.get(bk) || []).toSorted(
      (a, b) => a.standard_price - b.standard_price || a.name.localeCompare(b.name),
    );
    if (!items.length) continue;
    const og = el('optgroup', { label: OPTIC_BUCKET_LABELS[bk] });
    for (const item of items) {
      const sc = opticScopeLabel(item) || '1x';
      og.append(
        el('option', {
          value: String(item.id),
          text: `[${sc}] ${item.name} (${fmt(item.standard_price)} K)`,
        }),
      );
    }
    children.push(og);
  }
  optSel.replaceChildren(...children);
  if (/^\d+$/.test(String(state.finderOpts.optic || ''))) {
    optSel.value = String(state.finderOpts.optic);
  } else {
    optSel.value = '';
  }
}

/* ---------------- Finder Controls & Search Execution ---------------- */

function syncControlsFromOpts() {
  const o = state.finderOpts;
  $('budget-input').value = String(o.budget);
  $('budget-range').value = String(Math.min(400000, Math.max(15000, o.budget)));
  $('budget-output').textContent = fmt(o.budget);
  $('rounds-input').value = String(o.rounds);
  $('ammo-tier-select').value = o.legMeta ? 'leg' : String(o.tier);
  $('weapon-class-select').value = o.weaponClass;
  $('weapon-filter-input').value = o.weapon;
  $('sort-select').value = o.sort;
  $('suppressor-check').checked = o.suppressor;
  $('full-auto-check').checked = o.fullAuto;
  $('rodriguez-check').checked = o.useRodriguez;
  $('kit-check').checked = o.useKit;
  $('kit-fieldset').hidden = !o.useKit;
  $('armor-tier-select').value = String(o.armorTier);
  $('helmet-tier-select').value = String(o.helmetTier);
  $('min-sound-select').value = String(o.minSound);
  $('headset-check').checked = o.needHeadset;
  $('visor-check').checked = o.needVisor;
  $('bag-slots-input').value = String(o.bagSlots);
  $('rig-slots-input').value = String(o.rigSlots);
  $('min-ergo-input').value = String(o.minErgo);
  $('ergo-weight-input').value = String(o.ergoWeight);
  $('launchers-check').checked = o.includeLaunchers;
  $('offshelf-check').checked = o.includeOffShelf;
  syncOpticChips(o.optic);
}

function syncOpticChips(opticVal) {
  const chips = $('optic-preset-chips').querySelectorAll('button[data-optic]');
  const isSpecific = /^\d+$/.test(String(opticVal || ''));
  for (const ch of chips) {
    const active = !isSpecific && ch.dataset.optic === (opticVal || 'none');
    ch.classList.toggle('chip--active', active);
    ch.setAttribute('aria-checked', String(active));
  }
  $('specific-optic-select').value = isSpecific ? String(opticVal) : '';
}

let searchTimer = null;
function scheduleSearch(delayMs = 50) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(executeSearch, delayMs);
}

function executeSearch() {
  if (!state.catalogs) return;
  const t0 = performance.now();
  const out = runLoadoutSearch(state.catalogs, state.finderOpts);
  const elapsed = (performance.now() - t0).toFixed(0);
  state.finderOut = out;
  if (state.selectedResultIdx >= out.results.length) {
    state.selectedResultIdx = 0;
  }
  renderKitCard(out.kit);
  renderFinderResults(out, elapsed);
}

function renderKitCard(kit) {
  const box = $('kit-summary-card');
  if (!kit) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const tiles = [];

  const addTile = (iconName, label, item, sub) => {
    tiles.push(
      el('div', { className: 'kit-item-tile' }, [
        el('span', { className: 'kit-item-icon' }, createIcon(iconName, { size: 17 })),
        el('div', { className: 'kit-item-body' }, [
          el('div', { className: 'kit-item-top' }, [
            el('span', { text: `${label}: ${item.name}` }),
            el('span', { className: 'mono-val stat-warn', text: `${fmt(item.standard_price)} K` }),
          ]),
          el('div', { className: 'kit-item-sub', text: sub }),
        ]),
      ]),
    );
  };

  if (kit.body) {
    if (kit.body.mode === 'armored_rig') {
      const ar = kit.body.armor;
      addTile(
        'rig',
        'Armored Rig',
        ar,
        `T${ar.armor_level} · dur ${ar.durability} ${ar.material} · ${ar.total_slots} slots`,
      );
    } else if (kit.body.mode === 'vest+rig') {
      const ar = kit.body.armor;
      const rg = kit.body.rig;
      addTile('armor', 'Body Armor', ar, `T${ar.armor_level} · dur ${ar.durability} ${ar.material}`);
      addTile('rig', 'Chest Rig', rg, `${rg.total_slots} slots (${rg.mag_2slot_count}x 2-slot)`);
    } else if (kit.body.rig) {
      const rg = kit.body.rig;
      addTile('rig', 'Chest Rig', rg, `${rg.total_slots} slots`);
    }
  }
  if (kit.head) {
    if (kit.head.helmet) {
      const hm = kit.head.helmet;
      const bi = !kit.head.headset && kit.head.sound_dist > 0 ? ` · built-in +${kit.head.sound_dist.toFixed(2)}` : '';
      addTile('helmet', 'Helmet', hm, `T${hm.armor_level} · dur ${hm.durability} ${hm.material}${bi}`);
    }
    if (kit.head.visor) {
      addTile('visor', 'Visor', kit.head.visor, `T${kit.head.visor.armor_level} · dur ${kit.head.visor.durability}`);
    }
    if (kit.head.headset) {
      const hs = kit.head.headset;
      addTile('headset', 'Headset', hs, `Pickup ${hs.sound_pick} · Dist +${Number(hs.sound_dist).toFixed(2)}`);
    }
  }
  if (kit.backpack) {
    addTile('backpack', 'Backpack', kit.backpack, `${kit.backpack.total_slots} slots`);
  }

  box.replaceChildren(
    el('div', { className: 'kit-card-head' }, [
      el('h3', { text: `Optimal Raid Gear Kit — ${fmt(kit.total_cost)} Koen` }),
      el('span', {
        className: 'muted mono-val',
        text: `${kit.total_slots} slots · Move ${(kit.move_speed * 100).toFixed(0)}% · Ergo ${fmtDelta(kit.ergonomics)}`,
      }),
    ]),
    el('div', { className: 'kit-items-grid' }, tiles),
  );
}

function renderFinderResults(out, elapsedMs) {
  const alertBox = $('finder-alert');
  if (out.error) {
    alertBox.textContent = out.error;
    alertBox.hidden = false;
  } else if (out.results.length === 0) {
    alertBox.textContent =
      'No valid loadouts matched these constraints. Try increasing budget, lowering ammo tier, or relaxing optic/suppressor filters.';
    alertBox.hidden = false;
  } else {
    alertBox.hidden = true;
  }

  const o = state.finderOpts;
  const modeLabel = o.legMeta ? 'Leg-Meta' : `T${o.tier}+ Pen`;
  const optNote = out.opticLabel ? ` · Optic: ${out.opticLabel}` : '';
  $('results-subtitle').textContent = `${out.results.length} builds · ${modeLabel} · ${o.rounds} rds${optNote} · ${elapsedMs}ms`;

  const tbody = $('results-tbody');
  const topRows = out.results.slice(0, 35);
  const trNodes = topRows.map((r, idx) => {
    const b = r.build;
    const s = b.stats;
    const am = r.ammo;
    const ams = am.stats || {};
    const selected = idx === state.selectedResultIdx;

    const weaponLabel = el('div', { className: 'weapon-cell' }, [
      el('span', { className: 'weapon-class-icon' }, createIcon(iconNameForWeaponClass(b.weapon_class), { size: 16 })),
      el('span', { text: b.weapon_name }),
      b.vendor === 'Rodriguez' ? el('span', { className: 'badge badge--accent', text: 'Rod' }) : null,
      s.silenced ? el('span', { className: 'badge badge--good', text: 'Sup' }) : null,
    ]);

    const tr = el(
      'tr',
      {
        'aria-selected': String(selected),
        tabIndex: 0,
      },
      [
        el('td', { 'data-label': '#', className: 'num', text: String(idx + 1) }),
        el('th', { scope: 'row' }, weaponLabel),
        el('td', { 'data-label': 'Total', className: 'num stat-warn', text: fmt(r.total_cost) }),
        el('td', { 'data-label': 'Gun', className: 'num', text: fmt(r.gun_cost) }),
        el('td', { 'data-label': 'Ammo', className: 'num', text: fmt(r.ammo_cost) }),
        el('td', { 'data-label': 'RPM', className: 'num', text: String(Math.round(b.rpm)) }),
        el('td', { 'data-label': 'VRec', className: 'num stat-good', text: String(Math.round(s.vrec)) }),
        el('td', { 'data-label': 'HRec', className: 'num stat-good', text: String(Math.round(s.hrec)) }),
        el('td', { 'data-label': 'Ergo', className: 'num stat-info', text: String(Math.round(s.ergo)) }),
        el('td', { 'data-label': 'DPS', className: 'num', text: String(Math.round(r.dps)) }),
        el('td', { 'data-label': 'Optic' }, [
          s.has_optic
            ? el('span', { className: 'badge badge--info', text: s.optic_scope || '1x' })
            : el('span', { className: 'muted', text: 'Iron' }),
        ]),
        el('td', {
          'data-label': 'Ammo',
          text: `${am.short_name || am.name} (T${ams.penetration_level} · ${fmt(am.standard_price)} K)`,
        }),
      ],
    );

    const onSelect = () => {
      state.selectedResultIdx = idx;
      for (const row of tbody.children) row.setAttribute('aria-selected', 'false');
      tr.setAttribute('aria-selected', 'true');
      renderSelectedDetail(r, out.kit);
    };
    tr.addEventListener('click', onSelect);
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect();
      }
    });
    return tr;
  });

  tbody.replaceChildren(...trNodes);
  if (topRows.length) {
    renderSelectedDetail(topRows[state.selectedResultIdx], out.kit);
  } else {
    $('selected-build-detail').hidden = true;
  }
}

function buildStateFromFinderResult(r, kit) {
  const gear = {
    armorId: null,
    rigId: null,
    helmetId: null,
    visorId: null,
    headsetId: null,
    backpackId: null,
  };
  if (kit) {
    if (kit.body?.armor) gear.armorId = kit.body.armor.id;
    if (kit.body?.rig) gear.rigId = kit.body.rig.id;
    if (kit.head?.helmet) gear.helmetId = kit.head.helmet.id;
    if (kit.head?.visor) gear.visorId = kit.head.visor.id;
    if (kit.head?.headset) gear.headsetId = kit.head.headset.id;
    if (kit.backpack) gear.backpackId = kit.backpack.id;
  }
  return {
    weaponId: r.build.weapon_id,
    partIds: r.build.parts.map((p) => p.id),
    ammoId: r.ammo.id,
    rounds: state.finderOpts.rounds,
    gear,
  };
}

function renderStatBars(stats, extra = {}) {
  const mkBar = (label, val, fillClass = '') =>
    el('div', { className: 'stat-tile' }, [
      el('div', { className: 'stat-tile-top' }, [
        el('span', { text: label }),
        el('span', { className: 'stat-tile-val', text: String(val) }),
      ]),
      el('div', { className: 'stat-meter' }, [
        el('div', {
          className: `stat-meter-fill ${fillClass}`,
          style: `inline-size: ${Math.max(0, Math.min(100, Number(val) || 0))}%`,
        }),
      ]),
    ]);

  const nodes = [
    mkBar('V. Recoil', stats.vrec, 'stat-meter-fill--good'),
    mkBar('H. Recoil', stats.hrec, 'stat-meter-fill--good'),
    mkBar('Ergonomics', stats.ergo, 'stat-meter-fill--info'),
    mkBar('Accuracy', stats.acc, ''),
  ];
  if (extra.dps != null) {
    nodes.push(
      el('div', { className: 'stat-tile' }, [
        el('div', { className: 'stat-tile-top' }, [
          el('span', { text: 'DPS / RPM' }),
          el('span', { className: 'stat-tile-val', text: `${Math.round(extra.dps)}` }),
        ]),
        el('div', {
          className: 'muted mono-val',
          style: 'font-size:0.75rem',
          text: `${extra.fireRate} RPM · Mag ${stats.mag_cap}`,
        }),
      ]),
    );
  }
  return el('div', { className: 'stat-bars' }, nodes);
}

function renderSelectedDetail(r, kit) {
  const card = $('selected-build-detail');
  card.hidden = false;
  const b = r.build;
  const s = b.stats;
  const am = r.ammo;

  const customizeBtn = el(
    'button',
    { type: 'button', className: 'btn btn--primary' },
    [createIcon('wrench', { size: 14 }), el('span', { text: 'Customize in Builder' })],
  );
  customizeBtn.addEventListener('click', () => {
    const bs = buildStateFromFinderResult(r, kit);
    loadIntoBuilder(bs, '');
    selectTab('builder');
  });

  const shareBtn = el(
    'button',
    { type: 'button', className: 'btn btn--secondary' },
    [createIcon('share', { size: 14 }), el('span', { text: 'Share Build Link' })],
  );
  shareBtn.addEventListener('click', () => {
    const bs = buildStateFromFinderResult(r, kit);
    const url = buildShareUrlForBuild(bs);
    copyText(url, 'Build share link copied to clipboard.');
  });

  const visibleParts = state.diffOnly ? b.parts.filter((p) => !p.is_stock) : b.parts;
  const partRows = [];

  if (!state.diffOnly) {
    partRows.push(
      el('li', { className: 'part-row' }, [
        createIcon(iconNameForWeaponClass(b.weapon_class), { size: 15 }),
        el('span', { className: 'part-cat', text: 'Base Gun' }),
        el('span', { className: 'part-name' }, [
          b.weapon_name,
          b.vendor === 'Rodriguez' ? el('span', { className: 'badge badge--accent', text: ' Rodriguez' }) : null,
        ]),
        el('span', { className: 'part-deltas muted', text: b.caliber }),
        el('span', { className: 'part-cost', text: `${fmt(b.base_cost)} K` }),
      ]),
    );
  }

  for (const p of visibleParts) {
    const sn = p.short_name && p.short_name !== p.name ? ` [${p.short_name}]` : '';
    const vCls = p.vrec > 0 ? 'stat-good' : p.vrec < 0 ? 'stat-bad' : 'muted';
    const hCls = p.hrec > 0 ? 'stat-good' : p.hrec < 0 ? 'stat-bad' : 'muted';
    const eCls = p.ergo > 0 ? 'stat-info' : p.ergo < 0 ? 'stat-bad' : 'muted';
    partRows.push(
      el('li', { className: `part-row ${p.is_stock ? 'part-row--stock' : ''}` }, [
        createIcon(iconNameForCategory(p.category), { size: 15 }),
        el('span', { className: 'part-cat', text: p.category.replace('_', ' ') }),
        el('span', { className: 'part-name' }, [
          `${p.name}${sn}`,
          p.is_stock ? el('span', { className: 'muted', text: ' (stock)' }) : null,
          p.vendor === 'Rodriguez' ? el('span', { className: 'badge badge--accent', text: ' Rod' }) : null,
        ]),
        el('span', { className: 'part-deltas' }, [
          el('span', { className: vCls, text: `V${fmtDelta(p.vrec)}` }),
          el('span', { className: hCls, text: `H${fmtDelta(p.hrec)}` }),
          el('span', { className: eCls, text: `E${fmtDelta(p.ergo)}` }),
        ]),
        el('span', { className: 'part-cost', text: `${fmt(p.cost)} K` }),
      ]),
    );
  }

  for (const rp of b.removed_stock_parts) {
    partRows.push(
      el('li', { className: 'part-row part-row--removed' }, [
        createIcon(iconNameForCategory(rp.category), { size: 15 }),
        el('span', { className: 'part-cat', text: rp.category.replace('_', ' ') }),
        el('span', { className: 'part-name', text: `${rp.name} (removed stock)` }),
        el('span', { className: 'part-deltas muted', text: '—' }),
        el('span', { className: 'part-cost muted', text: `${fmt(rp.cost)} K` }),
      ]),
    );
  }

  const subParts = [
    `Total ${fmt(r.total_cost)} K`,
    `Gun ${fmt(r.gun_cost)} K`,
    `${state.finderOpts.rounds}x ${am.name} (${fmt(r.ammo_cost)} K)`,
  ];
  if (r.gear_cost > 0) subParts.push(`Gear ${fmt(r.gear_cost)} K`);

  card.replaceChildren(
    el('div', { className: 'detail-head' }, [
      el('div', {}, [
        el('div', { className: 'detail-title' }, [
          createIcon(iconNameForWeaponClass(b.weapon_class), { size: 20 }),
          el('h3', { text: b.weapon_name }),
          s.has_optic ? el('span', { className: 'badge badge--info', text: s.optic_scope || '1x' }) : null,
          s.silenced ? el('span', { className: 'badge badge--good', text: 'Suppressed' }) : null,
        ]),
        el('div', { className: 'muted mono-val', style: 'font-size:0.82rem;margin-top:0.2rem', text: subParts.join(' · ') }),
      ]),
      el('div', { className: 'detail-actions' }, [customizeBtn, shareBtn]),
    ]),
    renderStatBars(s, { dps: r.dps, fireRate: b.fire_rate }),
    el('ul', { className: 'parts-list' }, partRows),
  );
}

/* ---------------- Interactive Gunsmith Builder ---------------- */

function populateBuilderWeaponList() {
  const { W, hasShelfData } = state.catalogs;
  const reqShelf = hasShelfData && !state.builder.showOffShelf;
  const sel = $('builder-weapon-select');
  const weapons = Object.values(W)
    .filter(
      (w) =>
        (w.standard_price || 0) >= 50 &&
        !isExcludedName(w.name, true) &&
        (isOnShelf(w, reqShelf) || Number(w.id) === Number(state.builder.weaponId)),
    )
    .toSorted((a, b) => a.weapon_class.localeCompare(b.weapon_class) || a.name.localeCompare(b.name));

  const grouped = new Map();
  for (const w of weapons) {
    const cls = w.weapon_class || 'Other';
    if (!grouped.has(cls)) grouped.set(cls, []);
    grouped.get(cls).push(w);
  }

  const nodes = [];
  for (const [cls, list] of grouped.entries()) {
    const og = el('optgroup', { label: cls });
    for (const w of list) {
      const rodTag = w.vendor === 'Rodriguez' ? ' [Rodriguez]' : '';
      og.append(
        el('option', {
          value: String(w.id),
          text: `${w.name}${rodTag} (${fmt(w.standard_price)} K)`,
        }),
      );
    }
    nodes.push(og);
  }
  sel.replaceChildren(...nodes);
  if (state.builder.weaponId) {
    sel.value = String(state.builder.weaponId);
  }
}

function ensureBuilderInitialized() {
  if (state.builder.weaponId && state.catalogs.W[String(state.builder.weaponId)]) return;
  const fallbackWid =
    state.finderOut?.results?.[0]?.build?.weapon_id ||
    (state.catalogs.W['101010002'] ? 101010002 : Number(Object.keys(state.catalogs.W)[0]));
  loadStockWeaponInBuilder(fallbackWid);
}

function loadStockWeaponInBuilder(weaponId) {
  const w = state.catalogs.W[String(weaponId)];
  if (!w) return;
  const preset = getDefaultPreset(w);
  const partIds = preset
    ? (preset.parts || []).map((p) => Number(p.item_id)).filter((pid) => pid !== Number(w.id))
    : [];
  const ammo =
    pickBestAmmo(w, state.catalogs.B, 4, false, state.catalogs.hasShelfData) ||
    pickBestAmmo(w, state.catalogs.B, 1, false, false);
  state.builder.weaponId = Number(w.id);
  state.builder.partIds = partIds;
  state.builder.ammoId = ammo ? Number(ammo.id) : null;
  $('builder-weapon-select').value = String(w.id);
}

function loadIntoBuilder(buildState, title = '') {
  const w = state.catalogs.W[String(buildState.weaponId)];
  if (!w) {
    showToast('Weapon in shared link not found in catalog.');
    return;
  }
  state.builder.weaponId = Number(buildState.weaponId);
  state.builder.partIds = (buildState.partIds || []).filter((pid) =>
    Object.hasOwn(state.catalogs.A, String(pid)),
  );
  state.builder.ammoId = buildState.ammoId || null;
  state.builder.rounds = buildState.rounds ?? 90;
  state.builder.title = title || '';
  state.builder.gear = {
    armorId: buildState.gear?.armorId || null,
    rigId: buildState.gear?.rigId || null,
    helmetId: buildState.gear?.helmetId || null,
    visorId: buildState.gear?.visorId || null,
    headsetId: buildState.gear?.headsetId || null,
    backpackId: buildState.gear?.backpackId || null,
  };
  populateBuilderWeaponList();
  $('builder-weapon-select').value = String(state.builder.weaponId);
  $('builder-name-input').value = state.builder.title;
  $('builder-rounds-input').value = String(state.builder.rounds);
  renderBuilder();
}

function renderSocketNodes(nodes, container, nested = false) {
  for (const node of nodes) {
    const wrap = el('div', {
      className: `socket-node ${nested ? 'socket-node--nested' : ''}`,
    });

    const chosen = node.candidates.find((c) => c.id === node.chosen_id) || null;
    const cat = chosen?.category || node.candidates[0]?.category || 'mounts';
    const sel = el('select', { 'aria-label': node.part_name });
    sel.append(el('option', { value: '', text: '— Empty —' }));
    for (const c of node.candidates) {
      const scopeTag = c.scope ? `[${c.scope}] ` : '';
      const deltaBits = [];
      if (c.vrec) deltaBits.push(`V${fmtDelta(c.vrec)}`);
      if (c.hrec) deltaBits.push(`H${fmtDelta(c.hrec)}`);
      if (c.ergo) deltaBits.push(`E${fmtDelta(c.ergo)}`);
      if (c.mag_cap) deltaBits.push(`${c.mag_cap}rd`);
      const dStr = deltaBits.length ? ` (${deltaBits.join(' ')})` : '';
      const confTag = c.conflicts ? ' [CONFLICT]' : '';
      sel.append(
        el('option', {
          value: String(c.id),
          text: `${scopeTag}${c.name} — ${fmt(c.cost)} K${dStr}${confTag}`,
          disabled: c.conflicts,
        }),
      );
    }
    sel.value = node.chosen_id != null ? String(node.chosen_id) : '';
    sel.addEventListener('change', () => {
      const nextId = sel.value ? Number(sel.value) : null;
      const w = state.catalogs.W[String(state.builder.weaponId)];
      let nextParts = state.builder.partIds.filter((pid) => pid !== node.chosen_id);
      if (nextId != null && !nextParts.includes(nextId)) {
        nextParts.push(nextId);
      }
      state.builder.partIds = pruneOrphanedParts(w, nextParts, state.catalogs.A);
      renderBuilder();
    });

    const metaText = chosen ? `${fmt(chosen.cost)} K` : '0 K';
    wrap.append(
      el('div', { className: 'socket-row' }, [
        el('span', { className: 'socket-label' }, [
          createIcon(iconNameForCategory(cat), { size: 15 }),
          el('span', { text: node.part_name }),
        ]),
        sel,
        el('span', { className: 'socket-meta', text: metaText }),
      ]),
    );

    if (node.children.length) {
      renderSocketNodes(node.children, wrap, true);
    }
    container.append(wrap);
  }
}

function getSelectedBuilderGearItems() {
  const G = state.catalogs.G || {};
  const g = state.builder.gear;
  const out = [];
  const lookup = (id, dicts) => {
    if (!id) return null;
    for (const d of dicts) {
      if (d && Object.hasOwn(d, String(id))) return d[String(id)];
    }
    return null;
  };
  const ar = lookup(g.armorId, [G.body_armor, G.armored_rigs]);
  if (ar) out.push({ key: 'armorId', label: ar.total_slots ? 'Armored Rig' : 'Body Armor', icon: ar.total_slots ? 'rig' : 'armor', item: ar });
  const rg = lookup(g.rigId, [G.chest_rigs]);
  if (rg) out.push({ key: 'rigId', label: 'Chest Rig', icon: 'rig', item: rg });
  const hm = lookup(g.helmetId, [G.helmets]);
  if (hm) out.push({ key: 'helmetId', label: 'Helmet', icon: 'helmet', item: hm });
  const vs = lookup(g.visorId, [G.visors]);
  if (vs) out.push({ key: 'visorId', label: 'Visor', icon: 'visor', item: vs });
  const hs = lookup(g.headsetId, [G.headsets]);
  if (hs) out.push({ key: 'headsetId', label: 'Headset', icon: 'headset', item: hs });
  const bg = lookup(g.backpackId, [G.backpacks]);
  if (bg) out.push({ key: 'backpackId', label: 'Backpack', icon: 'backpack', item: bg });
  return out;
}

function renderBuilderAmmoAndGear(w) {
  const { B, G, hasShelfData } = state.catalogs;
  const reqShelf = hasShelfData && !state.builder.showOffShelf;

  // Ammo dropdown
  const ammoSel = $('builder-ammo-select');
  const ammoList = (w.compatible_ammo || [])
    .map((id) => B[String(id)])
    .filter(
      (b) =>
        b &&
        (b.standard_price || 0) >= 15 &&
        !isExcludedName(b.name, true) &&
        (isOnShelf(b, reqShelf) || Number(b.id) === Number(state.builder.ammoId)),
    )
    .toSorted(
      (a, b) =>
        (b.stats?.penetration_level || 0) - (a.stats?.penetration_level || 0) ||
        (a.standard_price || 0) - (b.standard_price || 0),
    );

  const ammoOpts = [
    el('option', { value: '', text: '— None —' }),
    ...ammoList.map((b) => {
      const s = b.stats || {};
      return el('option', {
        value: String(b.id),
        text: `T${s.penetration_level} ${b.name} (pen ${Math.round(s.penetration_factor || 0)} · dmg ${Math.round(s.base_damage || 0)} · ${fmt(b.standard_price)} K)`,
      });
    }),
  ];
  ammoSel.replaceChildren(...ammoOpts);
  ammoSel.value = state.builder.ammoId ? String(state.builder.ammoId) : '';

  // Gear dropdowns
  const gearGrid = $('builder-gear-grid');
  const g = state.builder.gear;
  const filterItems = (dict, keepId) =>
    Object.values(dict || {})
      .filter((x) => (x.standard_price || 0) > 100 && (isOnShelf(x, reqShelf) || x.id === keepId))
      .toSorted((a, b) => (b.armor_level || 0) - (a.armor_level || 0) || a.standard_price - b.standard_price);

  const slots = [
    {
      key: 'armorId',
      label: 'Body Armor / Armored Rig',
      items: [...filterItems(G.body_armor, g.armorId), ...filterItems(G.armored_rigs, g.armorId)],
      fmtItem: (x) => `T${x.armor_level} ${x.name}${x.total_slots ? ` (${x.total_slots}s)` : ''} — ${fmt(x.standard_price)} K`,
    },
    {
      key: 'rigId',
      label: 'Chest Rig (Unarmored)',
      items: filterItems(G.chest_rigs, g.rigId),
      fmtItem: (x) => `${x.name} (${x.total_slots}s) — ${fmt(x.standard_price)} K`,
    },
    {
      key: 'helmetId',
      label: 'Helmet',
      items: filterItems(G.helmets, g.helmetId),
      fmtItem: (x) => `T${x.armor_level} ${x.name} — ${fmt(x.standard_price)} K`,
    },
    {
      key: 'visorId',
      label: 'Face Visor',
      items: filterItems(G.visors, g.visorId),
      fmtItem: (x) => `T${x.armor_level} ${x.name} — ${fmt(x.standard_price)} K`,
    },
    {
      key: 'headsetId',
      label: 'Headset',
      items: filterItems(G.headsets, g.headsetId),
      fmtItem: (x) => `${x.name} (+${Number(x.sound_dist || 0).toFixed(2)}) — ${fmt(x.standard_price)} K`,
    },
    {
      key: 'backpackId',
      label: 'Backpack',
      items: filterItems(G.backpacks, g.backpackId),
      fmtItem: (x) => `${x.name} (${x.total_slots}s) — ${fmt(x.standard_price)} K`,
    },
  ];

  const slotNodes = slots.map((s) => {
    const sel = el('select', { id: `gear-sel-${s.key}` });
    sel.append(el('option', { value: '', text: '— None —' }));
    for (const item of s.items) {
      sel.append(el('option', { value: String(item.id), text: s.fmtItem(item) }));
    }
    sel.value = g[s.key] ? String(g[s.key]) : '';
    sel.addEventListener('change', () => {
      state.builder.gear[s.key] = sel.value ? Number(sel.value) : null;
      // Clear separate chest rig if an armored rig is picked
      if (s.key === 'armorId' && G.armored_rigs && Object.hasOwn(G.armored_rigs, String(state.builder.gear.armorId))) {
        state.builder.gear.rigId = null;
      }
      renderBuilder();
    });
    return el('div', { className: 'control-group' }, [
      el('label', { htmlFor: `gear-sel-${s.key}`, text: s.label }),
      sel,
    ]);
  });
  gearGrid.replaceChildren(...slotNodes);
}

function renderBuilder() {
  const { W, A, B, hasShelfData } = state.catalogs;
  const w = W[String(state.builder.weaponId)];
  if (!w) return;

  const tree = buildSocketTree(w, state.builder.partIds, A, {
    requireShelf: hasShelfData && !state.builder.showOffShelf,
    includeLaunchers: true,
  });
  const sockList = $('builder-sockets-list');
  sockList.replaceChildren();
  renderSocketNodes(tree, sockList, false);

  renderBuilderAmmoAndGear(w);

  const build = evaluateWeaponBuild(w, state.builder.partIds, A);
  const ammo = state.builder.ammoId ? B[String(state.builder.ammoId)] : null;
  const rounds = state.builder.rounds || 0;
  const ammoCost = ammo ? Math.trunc(ammo.standard_price || 0) * rounds : 0;
  const gearItems = getSelectedBuilderGearItems();
  const gearCost = gearItems.reduce((acc, g) => acc + Math.trunc(g.item.standard_price || 0), 0);
  const totalCost = build.stats.cost + ammoCost + gearCost;

  let dps = 0;
  if (ammo && build.rpm > 0) {
    const ast = ammo.stats || {};
    const dmg = Number(ast.base_damage || 0) * Math.trunc(ast.shots_in_one_bullet || 1);
    dps = Math.round(((dmg * build.rpm) / 60.0) * 10) / 10;
  }

  const badges = [
    build.fire_legal
      ? el('span', { className: 'badge badge--good', text: 'Fire Legal' })
      : el('span', { className: 'badge badge--bad', text: `Missing: ${build.missing_tags.map((t) => t.split('.').pop()).join(', ')}` }),
    build.stats.has_optic
      ? el('span', { className: 'badge badge--info', text: `Optic ${build.stats.optic_scope || '1x'}` })
      : el('span', { className: 'badge', text: 'Iron Sights' }),
    build.stats.silenced ? el('span', { className: 'badge badge--good', text: 'Suppressed' }) : null,
  ];

  const shareUrlBtn = el(
    'button',
    { type: 'button', className: 'btn btn--primary', style: 'inline-size:100%' },
    [createIcon('share', { size: 15 }), el('span', { text: 'Copy Shareable Build URL' })],
  );
  shareUrlBtn.addEventListener('click', () => {
    const url = buildShareUrlForBuild(state.builder, state.builder.title);
    history.replaceState(null, '', url);
    copyText(url, 'Shareable build URL copied to clipboard.');
  });

  const partsSummary = el(
    'ul',
    { className: 'parts-list' },
    build.parts.map((p) =>
      el('li', { className: `part-row ${p.is_stock ? 'part-row--stock' : ''}` }, [
        createIcon(iconNameForCategory(p.category), { size: 14 }),
        el('span', { className: 'part-cat', text: p.category.replace('_', ' ') }),
        el('span', { className: 'part-name', text: p.name }),
        el('span', { className: 'part-deltas muted', text: p.scope || '' }),
        el('span', { className: 'part-cost', text: `${fmt(p.cost)} K` }),
      ]),
    ),
  );

  $('builder-summary-card').replaceChildren(
    el('div', { className: 'detail-title' }, [
      createIcon(iconNameForWeaponClass(build.weapon_class), { size: 22 }),
      el('div', {}, [
        el('h3', { style: 'margin:0;font-size:1.05rem', text: state.builder.title || build.weapon_name }),
        el('div', { className: 'muted', style: 'font-size:0.78rem', text: `${build.weapon_name} · ${build.caliber} · ${build.types_of_fire}` }),
      ]),
    ]),
    el('div', { className: 'chip-row' }, badges),
    el('div', { className: 'total-cost-banner' }, [
      el('span', { text: 'Total Loadout Cost' }),
      el('strong', { text: `${fmt(totalCost)} Koen` }),
    ]),
    el('div', { className: 'cost-breakdown' }, [
      el('div', { className: 'cost-box' }, [
        el('span', { className: 'cost-box-label', text: 'Gun + Mods' }),
        el('span', { className: 'cost-box-val', text: `${fmt(build.stats.cost)} K` }),
      ]),
      el('div', { className: 'cost-box' }, [
        el('span', { className: 'cost-box-label', text: `Ammo (${rounds})` }),
        el('span', { className: 'cost-box-val', text: `${fmt(ammoCost)} K` }),
      ]),
      el('div', { className: 'cost-box' }, [
        el('span', { className: 'cost-box-label', text: 'Raid Gear' }),
        el('span', { className: 'cost-box-val', text: `${fmt(gearCost)} K` }),
      ]),
    ]),
    renderStatBars(build.stats, { dps, fireRate: build.fire_rate }),
    shareUrlBtn,
    el('details', { open: true }, [
      el('summary', { className: 'muted', style: 'font-size:0.82rem;cursor:pointer;margin-bottom:0.45rem', text: `Equipped Parts (${build.parts.length})` }),
      partsSummary,
    ]),
  );
}

/* ---------------- Event Wiring ---------------- */

function wireEvents() {
  $('rodriguez-pill').addEventListener('click', () => {
    $('rodriguez-dialog').showModal();
  });

  $('price-field-select').addEventListener('change', (e) => {
    state.priceField = e.target.value;
    rebuildCatalogs();
    executeSearch();
    if (state.activeTab === 'builder') renderBuilder();
  });

  $('refresh-prices-btn').addEventListener('click', async () => {
    const btn = $('refresh-prices-btn');
    btn.disabled = true;
    try {
      const res = await fetchLivePrices({ forceRefresh: true });
      state.liveMap = res.data;
      state.priceMeta = { source: res.source, ageMinutes: res.ageMinutes, error: res.error || null };
      rebuildCatalogs();
      executeSearch();
      if (state.activeTab === 'builder') renderBuilder();
      showToast(
        res.source === 'live'
          ? 'Live market prices refreshed from GitHub.'
          : `Could not reach GitHub; using ${res.source}.`,
      );
    } catch (err) {
      showToast(`Refresh failed: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  $('share-current-btn').addEventListener('click', () => {
    if (state.activeTab === 'builder') {
      ensureBuilderInitialized();
      const url = buildShareUrlForBuild(state.builder, state.builder.title);
      history.replaceState(null, '', url);
      copyText(url, 'Shareable build link copied.');
    } else {
      const url = buildShareUrlForSearch(state.finderOpts);
      history.replaceState(null, '', url);
      copyText(url, 'Shareable search link copied.');
    }
  });

  // Finder controls
  const setBudget = (val) => {
    const n = Math.max(5000, Math.min(5000000, Math.trunc(Number(val) || 60000)));
    state.finderOpts.budget = n;
    $('budget-input').value = String(n);
    $('budget-range').value = String(Math.min(400000, Math.max(15000, n)));
    $('budget-output').textContent = fmt(n);
    scheduleSearch(60);
  };
  $('budget-range').addEventListener('input', (e) => setBudget(e.target.value));
  $('budget-input').addEventListener('input', (e) => setBudget(e.target.value));
  for (const ch of document.querySelectorAll('button[data-budget]')) {
    ch.addEventListener('click', () => setBudget(ch.dataset.budget));
  }

  $('ammo-tier-select').addEventListener('change', (e) => {
    if (e.target.value === 'leg') {
      state.finderOpts.legMeta = true;
    } else {
      state.finderOpts.legMeta = false;
      state.finderOpts.tier = Number(e.target.value);
    }
    scheduleSearch(20);
  });

  $('rounds-input').addEventListener('input', (e) => {
    state.finderOpts.rounds = Math.max(0, Math.min(600, Math.trunc(Number(e.target.value) || 0)));
    scheduleSearch(80);
  });

  $('optic-preset-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-optic]');
    if (!btn) return;
    state.finderOpts.optic = btn.dataset.optic;
    syncOpticChips(state.finderOpts.optic);
    scheduleSearch(20);
  });

  $('specific-optic-select').addEventListener('change', (e) => {
    state.finderOpts.optic = e.target.value || 'none';
    syncOpticChips(state.finderOpts.optic);
    scheduleSearch(20);
  });

  $('weapon-class-select').addEventListener('change', (e) => {
    state.finderOpts.weaponClass = e.target.value;
    scheduleSearch(20);
  });

  $('weapon-filter-input').addEventListener('input', (e) => {
    state.finderOpts.weapon = e.target.value;
    scheduleSearch(100);
  });

  $('sort-select').addEventListener('change', (e) => {
    state.finderOpts.sort = e.target.value;
    scheduleSearch(20);
  });

  $('suppressor-check').addEventListener('change', (e) => {
    state.finderOpts.suppressor = e.target.checked;
    scheduleSearch(20);
  });

  $('full-auto-check').addEventListener('change', (e) => {
    state.finderOpts.fullAuto = e.target.checked;
    scheduleSearch(20);
  });

  $('rodriguez-check').addEventListener('change', (e) => {
    state.finderOpts.useRodriguez = e.target.checked;
    rebuildCatalogs();
    scheduleSearch(20);
  });

  $('kit-check').addEventListener('change', (e) => {
    state.finderOpts.useKit = e.target.checked;
    $('kit-fieldset').hidden = !e.target.checked;
    scheduleSearch(20);
  });

  $('armor-tier-select').addEventListener('change', (e) => {
    state.finderOpts.armorTier = Number(e.target.value);
    scheduleSearch(20);
  });
  $('helmet-tier-select').addEventListener('change', (e) => {
    state.finderOpts.helmetTier = Number(e.target.value);
    scheduleSearch(20);
  });
  $('min-sound-select').addEventListener('change', (e) => {
    state.finderOpts.minSound = Number(e.target.value);
    scheduleSearch(20);
  });
  $('headset-check').addEventListener('change', (e) => {
    state.finderOpts.needHeadset = e.target.checked;
    scheduleSearch(20);
  });
  $('visor-check').addEventListener('change', (e) => {
    state.finderOpts.needVisor = e.target.checked;
    scheduleSearch(20);
  });
  $('bag-slots-input').addEventListener('input', (e) => {
    state.finderOpts.bagSlots = Math.max(0, Math.trunc(Number(e.target.value) || 0));
    scheduleSearch(80);
  });
  $('rig-slots-input').addEventListener('input', (e) => {
    state.finderOpts.rigSlots = Math.max(0, Math.trunc(Number(e.target.value) || 0));
    scheduleSearch(80);
  });
  $('min-ergo-input').addEventListener('input', (e) => {
    state.finderOpts.minErgo = Math.max(0, Math.min(100, Number(e.target.value) || 0));
    scheduleSearch(80);
  });
  $('ergo-weight-input').addEventListener('input', (e) => {
    state.finderOpts.ergoWeight = Math.max(0, Math.min(1, Number(e.target.value) || 0.35));
    scheduleSearch(80);
  });
  $('launchers-check').addEventListener('change', (e) => {
    state.finderOpts.includeLaunchers = e.target.checked;
    populateFilterDropdowns();
    scheduleSearch(20);
  });
  $('offshelf-check').addEventListener('change', (e) => {
    state.finderOpts.includeOffShelf = e.target.checked;
    populateFilterDropdowns();
    scheduleSearch(20);
  });
  $('diff-only-check').addEventListener('change', (e) => {
    state.diffOnly = e.target.checked;
    if (state.finderOut?.results?.[state.selectedResultIdx]) {
      renderSelectedDetail(state.finderOut.results[state.selectedResultIdx], state.finderOut.kit);
    }
  });

  // Builder controls
  $('builder-weapon-select').addEventListener('change', (e) => {
    loadStockWeaponInBuilder(Number(e.target.value));
    renderBuilder();
  });
  $('builder-name-input').addEventListener('input', (e) => {
    state.builder.title = e.target.value;
    renderBuilder();
  });
  $('builder-offshelf-check').addEventListener('change', (e) => {
    state.builder.showOffShelf = e.target.checked;
    populateBuilderWeaponList();
    renderBuilder();
  });
  $('builder-ammo-select').addEventListener('change', (e) => {
    state.builder.ammoId = e.target.value ? Number(e.target.value) : null;
    renderBuilder();
  });
  $('builder-rounds-input').addEventListener('input', (e) => {
    state.builder.rounds = Math.max(0, Math.min(600, Math.trunc(Number(e.target.value) || 0)));
    renderBuilder();
  });
  $('builder-stock-btn').addEventListener('click', () => {
    loadStockWeaponInBuilder(state.builder.weaponId);
    renderBuilder();
    showToast('Reset weapon to stock default preset.');
  });
  $('builder-optimize-btn').addEventListener('click', () => {
    const w = state.catalogs.W[String(state.builder.weaponId)];
    if (!w) return;
    const reqShelf = state.catalogs.hasShelfData && !state.builder.showOffShelf;
    const { requireOptic, allowedOpticIds } = resolveOpticFilter(
      state.catalogs.A,
      state.finderOpts.optic,
      reqShelf,
    );
    const solver = new WeaponParetoSolver(state.catalogs.A, {
      ergoWeight: state.finderOpts.ergoWeight,
      allowedOpticIds,
      requireShelf: reqShelf,
    });
    const ammo = state.builder.ammoId ? state.catalogs.B[String(state.builder.ammoId)] : null;
    const ammoCost = ammo ? Math.trunc(ammo.standard_price || 0) * (state.builder.rounds || 0) : 0;
    const gunBudget = Math.max(w.standard_price + 2000, state.finderOpts.budget - ammoCost);
    const build = solver.solveWeapon(w, gunBudget, {
      requireOptic,
      requireSuppressor: state.finderOpts.suppressor,
      minErgo: state.finderOpts.minErgo,
    });
    if (!build) {
      showToast('No legal build fit current Finder budget/optic constraints.');
      return;
    }
    state.builder.partIds = build.parts.map((p) => p.id);
    renderBuilder();
    showToast(`Optimized ${w.name} for ${fmt(build.stats.cost)} Koen.`);
  });
  $('builder-copy-text-btn').addEventListener('click', () => {
    const w = state.catalogs.W[String(state.builder.weaponId)];
    if (!w) return;
    const build = evaluateWeaponBuild(w, state.builder.partIds, state.catalogs.A);
    const ammo = state.builder.ammoId ? state.catalogs.B[String(state.builder.ammoId)] : null;
    const gearItems = getSelectedBuilderGearItems();
    const shareUrl = buildShareUrlForBuild(state.builder, state.builder.title);
    const text = formatBuildAsText(build, ammo, state.builder.rounds, gearItems, shareUrl);
    copyText(text, 'Plain-text loadout summary copied.');
  });
}

/* ---------------- Bootstrap ---------------- */

async function bootstrap() {
  initStaticIcons();
  initTheme();
  initDialogFallbacks();
  initTabs();
  wireEvents();

  const initial = parseInitialUrl();
  if (initial.mode === 'finder' && initial.search) {
    Object.assign(state.finderOpts, initial.search);
  }

  try {
    const [baseData, priceRes] = await Promise.all([
      loadBaseData('./data'),
      fetchLivePrices(),
    ]);
    state.baseData = baseData;
    state.liveMap = priceRes.data;
    state.priceMeta = {
      source: priceRes.source,
      ageMinutes: priceRes.ageMinutes,
      error: priceRes.error || null,
    };

    rebuildCatalogs();
    syncControlsFromOpts();
    executeSearch();

    if (initial.mode === 'builder' && initial.build) {
      loadIntoBuilder(initial.build, initial.title);
      selectTab('builder');
      showToast('Loaded shared build from URL.');
    }
  } catch (err) {
    $('price-status-text').textContent = `Load error: ${err.message}`;
    const alertBox = $('finder-alert');
    alertBox.textContent = `Failed to load catalog data: ${err.message}. Serve docs/ over HTTP (or GitHub Pages) so ES modules and JSON fetches work.`;
    alertBox.hidden = false;
  }
}

bootstrap();
