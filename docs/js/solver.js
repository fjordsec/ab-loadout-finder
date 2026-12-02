/**
 * Exact full-tree Pareto budget loadout optimizer, gear kit solver,
 * Rodriguez seasonal vendor converter, and live market price loader
 * for Arena Breakout Mobile.
 */

export const DEFAULT_PRICES_URL =
  'https://raw.githubusercontent.com/fjordsec/ab-market-prices/main/live_prices.json';
export const CACHE_STORAGE_KEY = 'ab_loadout_live_prices_v1';
export const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export const EXCLUDED_NAME_TOKENS = [
  'moba',
  'novice',
  'decontam',
  'prototype',
  'flare',
  'training',
  'shield',
];

export const LAUNCHER_NAME_TOKENS = ['rpg', 'grenade launcher'];

export const OPTIC_BUCKET_ORDER = ['1x', '2x', 'mid', 'lpvo', 'sniper', 'thermal'];

export const OPTIC_BUCKET_LABELS = {
  '1x': '1x Red Dot / Holo',
  '2x': '1.5x-2x Low Zoom',
  mid: '3x-4x Fixed Mid',
  lpvo: 'Variable / LPVO',
  sniper: '10x+ Long Range',
  thermal: 'Thermal',
};

export const OPTIC_PRESET_ALIASES = {
  any: 'any',
  '1x': '1x',
  reddot: '1x',
  holo: '1x',
  reflex: '1x',
  cqb: '1x',
  '2x': '2x',
  low: '2x',
  '1.5x-2x': '2x',
  mid: 'mid',
  '3x-4x': 'mid',
  medium: 'mid',
  lpvo: 'lpvo',
  variable: 'lpvo',
  hybrid: 'lpvo',
  sniper: 'sniper',
  long: 'sniper',
  high: 'sniper',
  '10x+': 'sniper',
  thermal: 'thermal',
};

export function isExcludedName(name, includeLaunchers = false) {
  const nl = String(name || '').toLowerCase();
  if (EXCLUDED_NAME_TOKENS.some((tok) => nl.includes(tok))) return true;
  if (!includeLaunchers && LAUNCHER_NAME_TOKENS.some((tok) => nl.includes(tok))) return true;
  return false;
}

export function isOnShelf(item, requireShelf = true) {
  if (!requireShelf) return true;
  return Boolean(item && item.on_the_shelf);
}

export function tagMatches(itemTag, reqTag) {
  return Boolean(itemTag) && (itemTag === reqTag || itemTag.startsWith(reqTag + '.'));
}

export function primaryFits(a, sock) {
  const ptag = a.assemble_tag || '';
  const sup = sock.support_tags || [];
  for (let i = 0; i < sup.length; i++) {
    if (tagMatches(ptag, sup[i])) return true;
  }
  return false;
}

export function isSightAttachment(a) {
  return (
    a?.category === 'optics' &&
    String(a.assemble_tag || '').startsWith('Assemble.Sight.')
  );
}

export function isRealOptic(a) {
  return isSightAttachment(a) && !String(a.name || '').toLowerCase().includes('thermal');
}

export function parseOpticZooms(a) {
  const sc = String(a?.stats?.scope || '').trim();
  const matches = sc.match(/\d+(?:\.\d+)?/g);
  if (matches && matches.length) return matches.map(Number);
  const nameMatches = [...String(a?.name || '').matchAll(/(\d+(?:\.\d+)?)\s*x/gi)];
  return nameMatches.map((m) => Number(m[1]));
}

export function opticScopeLabel(a) {
  const sc = String(a?.stats?.scope || '').trim();
  if (sc) return sc;
  const zooms = parseOpticZooms(a);
  if (zooms.length) return zooms.map((z) => `${z}x`).join('/');
  return '';
}

export function opticBucket(a) {
  if (String(a?.name || '').toLowerCase().includes('thermal')) return 'thermal';
  const zooms = parseOpticZooms(a);
  const maxZ = zooms.length ? Math.max(...zooms) : 1.0;
  if (maxZ >= 10.0) return 'sniper';
  if (zooms.length > 1) return 'lpvo';
  if (maxZ >= 3.0) return 'mid';
  if (maxZ >= 1.5) return '2x';
  return '1x';
}

export function parseRpm(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const nums = val.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length) {
      let sum = 0;
      for (const n of nums) sum += Number(n);
      return sum / nums.length;
    }
  }
  return 0;
}

export function resolveOpticFilter(A, spec = null, requireShelf = true) {
  const allSights = [];
  for (const a of Object.values(A)) {
    if (
      isSightAttachment(a) &&
      (a.standard_price || 0) > 0 &&
      !isExcludedName(a.name) &&
      isOnShelf(a, requireShelf)
    ) {
      allSights.push(a);
    }
  }

  if (!spec || spec === 'none') {
    const ids = new Set();
    for (const a of allSights) {
      if (!String(a.name || '').toLowerCase().includes('thermal')) ids.add(Number(a.id));
    }
    return { requireOptic: false, allowedOpticIds: ids, label: '' };
  }

  const q = String(spec).trim().toLowerCase();
  if (!q || q === 'any') {
    const ids = new Set();
    for (const a of allSights) {
      if (!String(a.name || '').toLowerCase().includes('thermal')) ids.add(Number(a.id));
    }
    return { requireOptic: true, allowedOpticIds: ids, label: 'any' };
  }

  if (Object.hasOwn(OPTIC_PRESET_ALIASES, q)) {
    const bucket = OPTIC_PRESET_ALIASES[q];
    const ids = new Set();
    for (const a of allSights) {
      if (opticBucket(a) === bucket) ids.add(Number(a.id));
    }
    return { requireOptic: true, allowedOpticIds: ids, label: bucket };
  }

  if (/^\d+$/.test(q)) {
    const ids = new Set();
    for (const a of allSights) {
      if (String(a.id) === q) ids.add(Number(a.id));
    }
    const label = A[q]?.name || q;
    return { requireOptic: true, allowedOpticIds: ids, label };
  }

  if (/^\d+(?:\.\d+)?x(?:\/\d+(?:\.\d+)?x)*$/.test(q)) {
    const ids = new Set();
    for (const a of allSights) {
      if (
        !String(a.name || '').toLowerCase().includes('thermal') &&
        opticScopeLabel(a).toLowerCase() === q
      ) {
        ids.add(Number(a.id));
      }
    }
    return { requireOptic: true, allowedOpticIds: ids, label: q };
  }

  const ids = new Set();
  for (const a of allSights) {
    if (
      String(a.name || '').toLowerCase().includes(q) ||
      String(a.short_name || '').toLowerCase().includes(q) ||
      opticScopeLabel(a).toLowerCase().includes(q)
    ) {
      ids.add(Number(a.id));
    }
  }
  return { requireOptic: true, allowedOpticIds: ids, label: String(spec).trim() };
}

export function extractPriceAndShelf(val, priceField = 'real_avg_price') {
  if (typeof val === 'number') return { price: Math.trunc(val), shelf: null };
  if (val && typeof val === 'object') {
    const shelf = val.on_the_shelf ?? null;
    if (
      val.avg_price == null &&
      val.standard_price == null &&
      shelf == null &&
      (val.real_avg_price || 0) <= 10
    ) {
      return { price: null, shelf: null };
    }
    const order = [priceField, 'real_avg_price', 'avg_price', 'standard_price'];
    let price = null;
    for (const k of order) {
      const v = val[k];
      if (v != null && Math.trunc(Number(v)) > 0) {
        price = Math.trunc(Number(v));
        break;
      }
    }
    return { price, shelf };
  }
  return { price: null, shelf: null };
}

export async function fetchJsonWithTimeout(url, timeoutMs = 12000) {
  const signal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
  const resp = await fetch(url, { signal, cache: 'no-store' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching ${url}`);
  }
  return resp.json();
}

export async function loadBaseData(dataBaseUrl = './data') {
  const [W, A, B, G, rodriguez] = await Promise.all([
    fetchJsonWithTimeout(`${dataBaseUrl}/weapons.json`, 20000),
    fetchJsonWithTimeout(`${dataBaseUrl}/attachments.json`, 20000),
    fetchJsonWithTimeout(`${dataBaseUrl}/ammo.json`, 15000),
    fetchJsonWithTimeout(`${dataBaseUrl}/gear.json`, 15000),
    fetchJsonWithTimeout(`${dataBaseUrl}/rodriguez.json`, 15000).catch(() => null),
  ]);
  return { W, A, B, G, rodriguez };
}

export async function fetchLivePrices({
  url = DEFAULT_PRICES_URL,
  fallbackUrl = './data/live_prices_fallback.json',
  forceRefresh = false,
} = {}) {
  if (!forceRefresh && typeof localStorage !== 'undefined') {
    try {
      const cached = localStorage.getItem(CACHE_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        const ageMs = Date.now() - (parsed.savedAt || 0);
        if (parsed.data && ageMs >= 0 && ageMs < CACHE_TTL_MS) {
          return {
            data: parsed.data,
            source: 'cache',
            ageMinutes: Math.floor(ageMs / 60000),
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  try {
    const data = await fetchJsonWithTimeout(url, 12000);
    if (!data || typeof data !== 'object' || Object.keys(data).length === 0) {
      throw new Error('Empty live_prices.json payload');
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          CACHE_STORAGE_KEY,
          JSON.stringify({ savedAt: Date.now(), data }),
        );
      } catch {
        // Quota exceeded on some private browsing modes - non-fatal
      }
    }
    return { data, source: 'live', ageMinutes: 0 };
  } catch (liveErr) {
    // Try stale localStorage cache first
    if (typeof localStorage !== 'undefined') {
      try {
        const cached = localStorage.getItem(CACHE_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed.data) {
            return {
              data: parsed.data,
              source: 'stale-cache',
              ageMinutes: Math.floor((Date.now() - (parsed.savedAt || 0)) / 60000),
              error: liveErr.message,
            };
          }
        }
      } catch {
        // Ignore
      }
    }
    // Bundled static fallback snapshot
    const fallbackData = await fetchJsonWithTimeout(fallbackUrl, 15000);
    return {
      data: fallbackData,
      source: 'fallback',
      ageMinutes: null,
      error: liveErr.message,
    };
  }
}

export function applyRodriguezVendor(W, A, B, G, rod, liveMap, priceField = 'real_avg_price') {
  if (!rod) return null;
  const exchanges = [];
  for (const ex of rod.token_exchanges || []) {
    const iid = String(ex.item_id);
    let price = null;
    if (liveMap && Object.hasOwn(liveMap, iid)) {
      price = extractPriceAndShelf(liveMap[iid], priceField).price;
    }
    const finalPrice = price && price > 0 ? price : Number(ex.fallback_price || 0);
    const tokens = Number(ex.tokens || 1);
    if (finalPrice > 0 && tokens > 0) {
      exchanges.push({
        item_id: ex.item_id,
        name: ex.name,
        tokens,
        market_price: finalPrice,
        koen_per_token: finalPrice / tokens,
      });
    }
  }
  if (!exchanges.length) return null;
  exchanges.sort((a, b) => a.koen_per_token - b.koen_per_token);
  const best = exchanges[0];
  const rate = best.koen_per_token;

  const toKoen = (entry) =>
    entry.currency === 'token'
      ? Math.max(1, Math.round(entry.cost * rate))
      : Math.trunc(entry.cost);

  for (const [sk, entry] of Object.entries(rod.items || {})) {
    const kCost = toKoen(entry);
    for (const tbl of [A, B]) {
      if (Object.hasOwn(tbl, sk)) {
        tbl[sk].standard_price = kCost;
        tbl[sk].on_the_shelf = 1;
        tbl[sk].vendor = 'Rodriguez';
        if (entry.currency === 'token') tbl[sk].vendor_tokens = entry.cost;
      }
    }
    for (const cat of Object.values(G)) {
      if (Object.hasOwn(cat, sk)) {
        cat[sk].standard_price = kCost;
        cat[sk].on_the_shelf = 1;
        cat[sk].vendor = 'Rodriguez';
        if (entry.currency === 'token') cat[sk].vendor_tokens = entry.cost;
      }
    }
  }

  for (const [wid, entry] of Object.entries(rod.weapons || {})) {
    if (!Object.hasOwn(W, wid)) continue;
    const presetK = toKoen(entry);
    let partsK = 0;
    for (const pid of entry.default_parts || []) {
      const pa = A[String(pid)];
      if (pa) partsK += Math.trunc(pa.standard_price || 0);
    }
    W[wid].standard_price = Math.max(100, presetK - partsK);
    W[wid].on_the_shelf = 1;
    W[wid].vendor = 'Rodriguez';
    if (entry.currency === 'token') W[wid].vendor_tokens = entry.cost;
  }

  return { best, exchanges, rate };
}

export function buildPricedCatalogs(
  baseData,
  liveMap,
  { priceField = 'real_avg_price', useLive = true, useRodriguez = true } = {},
) {
  const W = structuredClone(baseData.W);
  const A = structuredClone(baseData.A);
  const B = structuredClone(baseData.B);
  const G = structuredClone(baseData.G);

  let updatedCount = 0;
  let latestTs = '';

  if (useLive && liveMap) {
    for (const [k, rawVal] of Object.entries(liveMap)) {
      const sk = String(k);
      if (rawVal && typeof rawVal === 'object' && rawVal.updated_at) {
        const ts = String(rawVal.updated_at);
        if (ts > latestTs) latestTs = ts;
      }
      const { price, shelf } = extractPriceAndShelf(rawVal, priceField);
      if (price == null && shelf == null) continue;
      let hit = false;
      for (const tbl of [W, A, B]) {
        if (Object.hasOwn(tbl, sk)) {
          if (price != null) tbl[sk].standard_price = price;
          if (shelf != null) tbl[sk].on_the_shelf = Math.trunc(Number(shelf));
          hit = true;
        }
      }
      for (const cat of Object.values(G)) {
        if (Object.hasOwn(cat, sk)) {
          if (price != null) cat[sk].standard_price = price;
          if (shelf != null) cat[sk].on_the_shelf = Math.trunc(Number(shelf));
          hit = true;
        }
      }
      if (hit) updatedCount += 1;
    }
  }

  const rodInfo =
    useRodriguez && baseData.rodriguez
      ? applyRodriguezVendor(W, A, B, G, baseData.rodriguez, useLive ? liveMap : null, priceField)
      : null;

  const hasShelfData = Object.values(W).some((w) => Object.hasOwn(w, 'on_the_shelf'));

  return {
    W,
    A,
    B,
    G,
    updatedCount,
    latestTs,
    rodInfo,
    hasShelfData,
  };
}

export function getDefaultPreset(w) {
  const presets = w.presets || [];
  if (!presets.length) return null;
  for (const p of presets) {
    if (String(p.name || '').toLowerCase().includes('default') && p.can_fire) return p;
  }
  for (const p of presets) {
    if (p.can_fire) return p;
  }
  return presets[0];
}

const KEEP_WEIGHTS = [0.0, 0.35, 0.75];

export class WeaponParetoSolver {
  constructor(A, { ergoWeight = 0.35, allowedOpticIds = null, requireShelf = true } = {}) {
    this.A = A;
    this.ergoWeight = ergoWeight;
    this.requireShelf = requireShelf;
    if (allowedOpticIds != null) {
      this.allowedOpticIds = new Set(allowedOpticIds);
    } else {
      this.allowedOpticIds = new Set();
      for (const [k, v] of Object.entries(A)) {
        if (isRealOptic(v) && isOnShelf(v, requireShelf)) {
          this.allowedOpticIds.add(Number(k));
        }
      }
    }
    this.conflicts = new Map();
    for (const [k, v] of Object.entries(A)) {
      const cids = v.conflicted_item_ids;
      if (cids && cids.length) {
        this.conflicts.set(Number(k), new Set(cids));
      }
    }
    this.subtreeCache = new Map();
  }

  isValidOptic(aid) {
    return this.allowedOpticIds.has(aid);
  }

  hasConflict(ids1, ids2) {
    for (let i = 0; i < ids1.length; i++) {
      const c1 = this.conflicts.get(ids1[i]);
      if (c1) {
        for (let j = 0; j < ids2.length; j++) {
          if (c1.has(ids2[j])) return true;
        }
      }
    }
    return false;
  }

  prunePareto(opts) {
    const byKey = new Map();
    for (let i = 0; i < opts.length; i++) {
      const o = opts[i];
      const key = (o.reqMask << 2) | (o.hasOptic ? 2 : 0) | (o.isSilenced ? 1 : 0);
      let grp = byKey.get(key);
      if (!grp) {
        grp = [];
        byKey.set(key, grp);
      }
      grp.push(o);
    }

    const out = [];
    for (const grp of byKey.values()) {
      const kept = [];
      const seen = new Set();
      for (let wi = 0; wi < KEEP_WEIGHTS.length; wi++) {
        const ew = KEEP_WEIGHTS[wi];
        grp.sort(
          (a, b) =>
            a.cost - b.cost ||
            (b.vrec + b.hrec + ew * b.ergo) - (a.vrec + a.hrec + ew * a.ergo),
        );
        let best = -1e9;
        for (let i = 0; i < grp.length; i++) {
          const o = grp[i];
          const sc = o.vrec + o.hrec + ew * o.ergo;
          if (sc > best + 0.05) {
            if (!seen.has(o.key)) {
              kept.push(o);
              seen.add(o.key);
            }
            best = sc;
          }
        }
      }
      for (let i = 0; i < kept.length; i++) out.push(kept[i]);
    }
    return out;
  }

  partSatisfiesMask(a, reqTags) {
    if (!reqTags.length) return 0;
    let mask = 0;
    const t1 = a.assemble_tag || '';
    const t2 = a.sub_assemble_tag || '';
    for (let i = 0; i < reqTags.length; i++) {
      const rt = reqTags[i];
      if (tagMatches(t1, rt) || (t2 && tagMatches(t2, rt))) {
        mask |= 1 << i;
      }
    }
    return mask;
  }

  solveSubtree(aid, wConf, reqTags, reqKey, depth = 0) {
    const ckey = `${aid}|${reqKey}`;
    if (wConf.size === 0 && this.subtreeCache.has(ckey)) {
      return this.subtreeCache.get(ckey);
    }

    const a = this.A[String(aid)];
    const st = a.stats || {};
    const baseMask = this.partSatisfiesMask(a, reqTags);
    const baseOpt = {
      cost: Math.trunc(a.standard_price || 0),
      vrec: Number(st.vertical_recoil || 0),
      hrec: Number(st.horizontal_recoil || 0),
      ergo: Number(st.ergonomics || 0),
      acc: Number(st.accuracy || 0),
      hasOptic: this.isValidOptic(aid),
      isSilenced: Boolean(st.silencer_type),
      reqMask: baseMask,
      parts: [aid],
      key: String(aid),
    };
    if (depth >= 5) return [baseOpt];

    const aConf = this.conflicts.get(aid);
    const aReq = a.adapter_fire_require_tags || [];
    let accOpts = [baseOpt];

    const sockets = a.sockets || [];
    for (let si = 0; si < sockets.length; si++) {
      const sock = sockets[si];
      const sname = sock.socket_name || '';
      if (sname.startsWith('patron') || sname === 'mod_ornamentSocket') continue;

      let sockSatisfiesAReq = false;
      if (aReq.length) {
        const sup = sock.support_tags || [];
        for (let i = 0; i < sup.length && !sockSatisfiesAReq; i++) {
          for (let j = 0; j < aReq.length; j++) {
            if (tagMatches(sup[i], aReq[j]) || tagMatches(aReq[j], sup[i])) {
              sockSatisfiesAReq = true;
              break;
            }
          }
        }
      }

      let cands = [];
      if (!sockSatisfiesAReq) {
        cands.push({
          cost: 0,
          vrec: 0,
          hrec: 0,
          ergo: 0,
          acc: 0,
          hasOptic: false,
          isSilenced: false,
          reqMask: 0,
          parts: [],
          key: '',
        });
      }

      const compIds = sock.compatible_ids || [];
      for (let ci = 0; ci < compIds.length; ci++) {
        const cid = compIds[ci];
        if (cid === aid || wConf.has(cid) || (aConf && aConf.has(cid))) continue;
        const ca = this.A[String(cid)];
        if (
          !ca ||
          (ca.standard_price || 0) <= 0 ||
          isExcludedName(ca.name) ||
          !isOnShelf(ca, this.requireShelf)
        ) {
          continue;
        }
        if (!primaryFits(ca, sock) || ca.sub_assemble_tag) continue;
        if (ca.category === 'optics' && !this.isValidOptic(cid) && !sockSatisfiesAReq) continue;
        if (ca.category === 'flashlights' || ca.category === 'lasers' || ca.category === 'bipods') {
          continue;
        }
        const sub = this.solveSubtree(cid, wConf, reqTags, reqKey, depth + 1);
        for (let k = 0; k < sub.length; k++) cands.push(sub[k]);
      }

      if (!cands.length) return [];
      cands = this.prunePareto(cands);

      const nxt = [];
      for (let i = 0; i < accOpts.length; i++) {
        const o1 = accOpts[i];
        for (let j = 0; j < cands.length; j++) {
          const o2 = cands[j];
          if (o1.hasOptic && o2.hasOptic) continue;
          if (o2.parts.length && this.hasConflict(o1.parts, o2.parts)) continue;
          const parts = o2.parts.length ? o1.parts.concat(o2.parts) : o1.parts;
          nxt.push({
            cost: o1.cost + o2.cost,
            vrec: o1.vrec + o2.vrec,
            hrec: o1.hrec + o2.hrec,
            ergo: o1.ergo + o2.ergo,
            acc: o1.acc + o2.acc,
            hasOptic: o1.hasOptic || o2.hasOptic,
            isSilenced: o1.isSilenced || o2.isSilenced,
            reqMask: o1.reqMask | o2.reqMask,
            parts,
            key: o2.key ? `${o1.key},${o2.key}` : o1.key,
          });
        }
      }
      accOpts = this.prunePareto(nxt);
      if (!accOpts.length) return [];
    }

    if (wConf.size === 0) {
      this.subtreeCache.set(ckey, accOpts);
    }
    return accOpts;
  }

  checkBuildFireLegal(w, partIds) {
    const req = new Set(w.fire_require_tags || []);
    const provided = [];
    for (let i = 0; i < partIds.length; i++) {
      const a = this.A[String(partIds[i])];
      if (!a) continue;
      for (const rt of a.adapter_fire_require_tags || []) req.add(rt);
      if (a.assemble_tag) provided.push(a.assemble_tag);
      if (a.sub_assemble_tag) provided.push(a.sub_assemble_tag);
    }
    for (const rt of req) {
      if (!provided.some((pt) => tagMatches(pt, rt))) return false;
    }
    return true;
  }

  solveWeapon(
    w,
    gunBudget,
    { requireOptic = false, requireSuppressor = false, minErgo = 0 } = {},
  ) {
    const wConf = new Set(w.conflicted_item_ids || []);
    const reqTags = [...new Set(w.fire_require_tags || [])].sort();
    const reqKey = reqTags.join(',');
    const allReqMask = (1 << reqTags.length) - 1;

    const preset = getDefaultPreset(w);
    let defaultMagCap = 0;
    if (preset) {
      for (const p of preset.parts || []) {
        const a = this.A[String(p.item_id)];
        if (a && a.category === 'magazines') {
          defaultMagCap = Math.max(defaultMagCap, Math.trunc(a.stats?.ammo_capacity || 0));
        }
      }
    }

    const sockNames = [];
    const sockOpts = new Map();

    for (const sock of w.direct_sockets || []) {
      const sname = sock.socket_name || '';
      if (sname.startsWith('patron') || sname === 'mod_ornamentSocket') continue;

      const mustFill = sname === 'mod_magazine' || sname === 'mod_barrel';
      let opts = [];
      if (!mustFill) {
        opts.push({
          cost: 0,
          vrec: 0,
          hrec: 0,
          ergo: 0,
          acc: 0,
          hasOptic: false,
          isSilenced: false,
          reqMask: 0,
          parts: [],
          key: '',
        });
      }

      for (const cid of sock.compatible_ids || []) {
        if (wConf.has(cid)) continue;
        const ca = this.A[String(cid)];
        if (
          !ca ||
          (ca.standard_price || 0) <= 0 ||
          isExcludedName(ca.name) ||
          !isOnShelf(ca, this.requireShelf)
        ) {
          continue;
        }
        if (!primaryFits(ca, sock) || ca.sub_assemble_tag) continue;
        if (ca.category === 'optics' && !this.isValidOptic(cid)) {
          if (!reqTags.some((rt) => tagMatches(ca.assemble_tag || '', rt))) continue;
        }
        if (ca.category === 'flashlights' || ca.category === 'lasers' || ca.category === 'bipods') {
          continue;
        }
        if (sname === 'mod_magazine') {
          const cap = Math.trunc(ca.stats?.ammo_capacity || 0);
          const minCap = defaultMagCap > 0 ? Math.min(20, defaultMagCap) : 0;
          if (cap < minCap) continue;
        }
        const sub = this.solveSubtree(cid, wConf, reqTags, reqKey, 0);
        for (let k = 0; k < sub.length; k++) opts.push(sub[k]);
      }

      if (sname === 'mod_magazine' && opts.length) {
        const byCap = new Map();
        for (const o of opts) {
          const cap = Math.trunc(this.A[String(o.parts[0])]?.stats?.ammo_capacity || 0);
          const prev = byCap.get(cap);
          if (!prev || o.cost < prev.cost) byCap.set(cap, o);
        }
        if (byCap.has(defaultMagCap)) {
          opts = [byCap.get(defaultMagCap)];
        } else {
          let cheapest = null;
          for (const o of byCap.values()) {
            if (!cheapest || o.cost < cheapest.cost) cheapest = o;
          }
          opts = cheapest ? [cheapest] : [];
        }
      } else {
        opts = this.prunePareto(opts);
      }

      if (opts.length) {
        sockNames.push(sname);
        sockOpts.set(sname, opts);
      }
    }

    // Group sockets connected by cross-socket conflicts
    const sockParts = new Map();
    for (const sn of sockNames) {
      const s = new Set();
      for (const o of sockOpts.get(sn)) {
        for (const pid of o.parts) s.add(pid);
      }
      sockParts.set(sn, s);
    }

    const adj = new Map();
    for (const sn of sockNames) adj.set(sn, new Set());
    for (let i = 0; i < sockNames.length; i++) {
      const s1 = sockNames[i];
      const c1s = new Set();
      for (const p of sockParts.get(s1)) {
        const conf = this.conflicts.get(p);
        if (conf) for (const c of conf) c1s.add(c);
      }
      if (!c1s.size) continue;
      for (let j = i + 1; j < sockNames.length; j++) {
        const s2 = sockNames[j];
        const p2s = sockParts.get(s2);
        for (const c of c1s) {
          if (p2s.has(c)) {
            adj.get(s1).add(s2);
            adj.get(s2).add(s1);
            break;
          }
        }
      }
    }

    const visited = new Set();
    const groups = [];
    for (const sn of sockNames) {
      if (visited.has(sn)) continue;
      const comp = [];
      const stack = [sn];
      visited.add(sn);
      while (stack.length) {
        const u = stack.pop();
        comp.push(u);
        for (const v of adj.get(u)) {
          if (!visited.has(v)) {
            visited.add(v);
            stack.push(v);
          }
        }
      }
      groups.push(comp);
    }

    const groupOpts = [];
    for (const comp of groups) {
      if (comp.length === 1) {
        groupOpts.push(sockOpts.get(comp[0]));
        continue;
      }
      comp.sort((a, b) => sockOpts.get(a).length - sockOpts.get(b).length);
      let joint = [
        {
          cost: 0,
          vrec: 0,
          hrec: 0,
          ergo: 0,
          acc: 0,
          hasOptic: false,
          isSilenced: false,
          reqMask: 0,
          parts: [],
          key: '',
        },
      ];
      for (const sn of comp) {
        const sOpts = sockOpts.get(sn);
        const nxt = [];
        for (let i = 0; i < joint.length; i++) {
          const o1 = joint[i];
          for (let j = 0; j < sOpts.length; j++) {
            const o2 = sOpts[j];
            if (o1.cost + o2.cost > gunBudget) continue;
            if (o1.hasOptic && o2.hasOptic) continue;
            if (o1.parts.length && o2.parts.length && this.hasConflict(o1.parts, o2.parts)) {
              continue;
            }
            const parts = o2.parts.length ? o1.parts.concat(o2.parts) : o1.parts;
            nxt.push({
              cost: o1.cost + o2.cost,
              vrec: o1.vrec + o2.vrec,
              hrec: o1.hrec + o2.hrec,
              ergo: o1.ergo + o2.ergo,
              acc: o1.acc + o2.acc,
              hasOptic: o1.hasOptic || o2.hasOptic,
              isSilenced: o1.isSilenced || o2.isSilenced,
              reqMask: o1.reqMask | o2.reqMask,
              parts,
              key: o1.key && o2.key ? `${o1.key},${o2.key}` : o1.key || o2.key,
            });
          }
        }
        joint = nxt.length > 4000 ? this.prunePareto(nxt) : nxt;
      }
      groupOpts.push(this.prunePareto(joint));
    }

    const st = w.stats || {};
    let cur = [
      {
        cost: Math.trunc(w.standard_price || 0),
        vrec: Number(st.vertical_recoil || 0),
        hrec: Number(st.horizontal_recoil || 0),
        ergo: Number(st.ergonomics || 0),
        acc: Number(st.accuracy || 0),
        hasOptic: false,
        isSilenced: false,
        reqMask: 0,
        parts: [],
        key: '',
      },
    ];

    for (const gopts of groupOpts) {
      const nxt = [];
      for (let i = 0; i < cur.length; i++) {
        const o1 = cur[i];
        for (let j = 0; j < gopts.length; j++) {
          const o2 = gopts[j];
          if (o1.cost + o2.cost > gunBudget) continue;
          if (o1.hasOptic && o2.hasOptic) continue;
          const parts = o2.parts.length ? o1.parts.concat(o2.parts) : o1.parts;
          nxt.push({
            cost: o1.cost + o2.cost,
            vrec: o1.vrec + o2.vrec,
            hrec: o1.hrec + o2.hrec,
            ergo: o1.ergo + o2.ergo,
            acc: o1.acc + o2.acc,
            hasOptic: o1.hasOptic || o2.hasOptic,
            isSilenced: o1.isSilenced || o2.isSilenced,
            reqMask: o1.reqMask | o2.reqMask,
            parts,
            key: o1.key && o2.key ? `${o1.key},${o2.key}` : o1.key || o2.key,
          });
        }
      }
      cur = this.prunePareto(nxt);
      if (!cur.length) return null;
    }

    const valid = [];
    for (const o of cur) {
      if (o.cost > gunBudget) continue;
      if ((o.reqMask & allReqMask) !== allReqMask) continue;
      if (requireOptic && !o.hasOptic) continue;
      if (requireSuppressor && !o.isSilenced) continue;
      if (Math.min(100, Math.max(0, o.ergo)) < minErgo) continue;
      if (!this.checkBuildFireLegal(w, o.parts)) continue;
      valid.push(o);
    }
    if (!valid.length) return null;

    let best = valid[0];
    let bestScore =
      Math.min(100, best.vrec) + Math.min(100, best.hrec) + this.ergoWeight * Math.min(100, best.ergo);
    for (let i = 1; i < valid.length; i++) {
      const o = valid[i];
      const sc =
        Math.min(100, o.vrec) + Math.min(100, o.hrec) + this.ergoWeight * Math.min(100, o.ergo);
      if (sc > bestScore || (sc === bestScore && o.cost < best.cost)) {
        best = o;
        bestScore = sc;
      }
    }

    return evaluateWeaponBuild(w, best.parts, this.A);
  }
}

export function evaluateWeaponBuild(w, partIds, A) {
  const st = w.stats || {};
  let cost = Math.trunc(w.standard_price || 0);
  let vrec = Number(st.vertical_recoil || 0);
  let hrec = Number(st.horizontal_recoil || 0);
  let ergo = Number(st.ergonomics || 0);
  let acc = Number(st.accuracy || 0);
  let magCap = Math.trunc(st.ammo_capacity || 0);
  let firingPower = '';
  let hasOptic = false;
  let opticName = '';
  let opticScope = '';
  let silenced = false;

  const preset = getDefaultPreset(w);
  const defaultIds = new Set(
    preset
      ? (preset.parts || [])
          .map((p) => Number(p.item_id))
          .filter((pid) => pid !== Number(w.id))
      : [],
  );

  const req = new Set(w.fire_require_tags || []);
  const provided = [];
  const validParts = [];

  for (const rawPid of partIds) {
    const pid = Number(rawPid);
    const pa = A[String(pid)];
    if (!pa) continue;
    const ast = pa.stats || {};
    cost += Math.trunc(pa.standard_price || 0);
    vrec += Number(ast.vertical_recoil || 0);
    hrec += Number(ast.horizontal_recoil || 0);
    ergo += Number(ast.ergonomics || 0);
    acc += Number(ast.accuracy || 0);
    if (ast.ammo_capacity) magCap = Math.max(magCap, Math.trunc(ast.ammo_capacity));
    if (ast.firing_power) firingPower = ast.firing_power;
    if (ast.silencer_type) silenced = true;
    if (isSightAttachment(pa)) {
      hasOptic = true;
      opticName = pa.name;
      opticScope = opticScopeLabel(pa);
    }
    for (const rt of pa.adapter_fire_require_tags || []) req.add(rt);
    if (pa.assemble_tag) provided.push(pa.assemble_tag);
    if (pa.sub_assemble_tag) provided.push(pa.sub_assemble_tag);

    validParts.push({
      id: pid,
      name: pa.name,
      short_name: pa.short_name || '',
      category: pa.category,
      cost: Math.trunc(pa.standard_price || 0),
      vrec: Number(ast.vertical_recoil || 0),
      hrec: Number(ast.horizontal_recoil || 0),
      ergo: Number(ast.ergonomics || 0),
      scope: isSightAttachment(pa) ? opticScopeLabel(pa) : '',
      is_stock: defaultIds.has(pid),
      vendor: pa.vendor || '',
      vendor_tokens: pa.vendor_tokens || 0,
    });
  }

  const missingTags = [];
  for (const rt of req) {
    if (!provided.some((pt) => tagMatches(pt, rt))) {
      missingTags.push(rt);
    }
  }

  const equippedSet = new Set(validParts.map((p) => p.id));
  const removedStockParts = [...defaultIds]
    .filter((pid) => !equippedSet.has(pid) && Object.hasOwn(A, String(pid)))
    .sort((a, b) => a - b)
    .map((pid) => {
      const pa = A[String(pid)];
      return {
        id: pid,
        name: pa.name,
        short_name: pa.short_name || '',
        category: pa.category,
        cost: Math.trunc(pa.standard_price || 0),
      };
    });

  return {
    weapon_id: Number(w.id),
    weapon_name: w.name,
    short_name: w.short_name || '',
    weapon_class: w.weapon_class,
    caliber: w.caliber || '',
    fire_rate: st.fire_rate ?? 0,
    rpm: parseRpm(st.fire_rate),
    types_of_fire: st.types_of_fire || '',
    base_cost: Math.trunc(w.standard_price || 0),
    vendor: w.vendor || '',
    vendor_tokens: w.vendor_tokens || 0,
    fire_legal: missingTags.length === 0,
    missing_tags: missingTags,
    stats: {
      cost,
      vrec: Math.round(Math.min(100, Math.max(0, vrec)) * 10) / 10,
      hrec: Math.round(Math.min(100, Math.max(0, hrec)) * 10) / 10,
      ergo: Math.round(Math.min(100, Math.max(0, ergo)) * 10) / 10,
      acc: Math.round(Math.min(100, Math.max(0, acc)) * 10) / 10,
      mag_cap: magCap,
      has_optic: hasOptic,
      optic_name: opticName,
      optic_scope: opticScope,
      silenced,
      firing_power: firingPower,
    },
    parts: validParts,
    removed_stock_parts: removedStockParts,
  };
}

export function pickBestAmmo(w, B, minTier = 4, legMeta = false, requireShelf = true) {
  const cands = [];
  for (const bid of w.compatible_ammo || []) {
    const b = B[String(bid)];
    if (
      !b ||
      (b.standard_price || 0) < 15 ||
      isExcludedName(b.name) ||
      !isOnShelf(b, requireShelf)
    ) {
      continue;
    }
    const s = b.stats || {};
    const dmg = Number(s.base_damage || 0) * Math.trunc(s.shots_in_one_bullet || 1);
    const penLv = Math.trunc(s.penetration_level || 0);
    const pen = Number(s.penetration_factor || 0);
    if (legMeta) {
      cands.push({ k1: dmg, k2: -b.standard_price, k3: 0, k4: 0, item: b });
    } else {
      if (penLv < minTier) continue;
      const tierPenalty = penLv === minTier ? 0 : 1;
      cands.push({ k1: -tierPenalty, k2: -b.standard_price, k3: pen, k4: dmg, item: b });
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => b.k1 - a.k1 || b.k2 - a.k2 || b.k3 - a.k3 || b.k4 - a.k4);
  return cands[0].item;
}

export function armorQualityScore(a) {
  const dur = Number(a.durability || 0);
  const destr = Math.max(0.2, Number(a.destructibility || 0.5));
  const effDur = dur / destr;
  const zones = new Set(a.protect_zones || []);
  const zoneBonus =
    1.0 +
    (zones.has('Upper Abdomen') ? 0.12 : 0.0) +
    (zones.has('Lower Abdomen') ? 0.06 : 0.0) +
    (zones.has('Shoulder') ? 0.05 : 0.0);
  const movePen = Math.abs(Number(a.move_speed || 0));
  const ergoPen = Math.abs(Number(a.ergonomics || 0));
  const mobility = Math.max(0.6, 1.0 - 2.0 * movePen - 0.015 * ergoPen);
  return effDur * zoneBonus * mobility;
}

export function optimizeGearKit(
  G,
  {
    armorTier = 4,
    helmetTier = 4,
    needHeadset = true,
    minSound = 0.2,
    needVisor = false,
    rigSlots = 10,
    bagSlots = 16,
    requireShelf = true,
  } = {},
) {
  if (!G || !G.chest_rigs) return null;
  const shelfOk = (item) =>
    item && (!requireShelf || Boolean(item.on_the_shelf)) && (item.standard_price || 0) > 100;

  const unarmoredRigs = Object.values(G.chest_rigs).filter(
    (r) => shelfOk(r) && r.total_slots >= rigSlots && r.mag_2slot_count >= 2,
  );
  unarmoredRigs.sort((a, b) => a.standard_price - b.standard_price || b.total_slots - a.total_slots);
  const cheapestRig = unarmoredRigs[0] || null;

  const bodyOptions = [];
  if (armorTier > 0) {
    if (cheapestRig) {
      for (const a of Object.values(G.body_armor || {})) {
        if (!shelfOk(a) || a.armor_level !== armorTier) continue;
        const cost = a.standard_price + cheapestRig.standard_price;
        const q = armorQualityScore(a);
        bodyOptions.push({
          mode: 'vest+rig',
          cost,
          quality: q,
          value: q / (cost / 10000.0),
          armor: a,
          rig: cheapestRig,
          slots: cheapestRig.total_slots,
          move_speed: a.move_speed || 0,
          ergonomics: a.ergonomics || 0,
        });
      }
    }
    for (const ar of Object.values(G.armored_rigs || {})) {
      if (!shelfOk(ar) || ar.armor_level !== armorTier) continue;
      if (ar.total_slots < rigSlots || ar.mag_2slot_count < 2) continue;
      const cost = ar.standard_price;
      const q = armorQualityScore(ar) * (1.0 + 0.01 * Math.max(0, ar.total_slots - rigSlots));
      bodyOptions.push({
        mode: 'armored_rig',
        cost,
        quality: q,
        value: q / (cost / 10000.0),
        armor: ar,
        rig: null,
        slots: ar.total_slots,
        move_speed: ar.move_speed || 0,
        ergonomics: ar.ergonomics || 0,
      });
    }
    bodyOptions.sort((a, b) => b.value - a.value || a.cost - b.cost);
  } else if (cheapestRig) {
    bodyOptions.push({
      mode: 'rig_only',
      cost: cheapestRig.standard_price,
      quality: 0,
      value: 0,
      armor: null,
      rig: cheapestRig,
      slots: cheapestRig.total_slots,
      move_speed: 0,
      ergonomics: 0,
    });
  }

  const headsets = Object.values(G.headsets || {})
    .filter((h) => shelfOk(h) && Number(h.sound_dist || 0) >= minSound)
    .toSorted(
      (a, b) => a.standard_price - b.standard_price || Number(b.sound_dist || 0) - Number(a.sound_dist || 0),
    );
  const visors = G.visors || {};

  const headOptions = [];
  if (helmetTier > 0) {
    for (const hm of Object.values(G.helmets || {})) {
      if (!shelfOk(hm) || hm.armor_level !== helmetTier) continue;
      const rej = new Set(hm.rejected_items || []);
      const builtInSnd = Number(hm.sound_dist || 0);

      let chosenVisor = null;
      if (needVisor) {
        const vcands = (hm.compatible_visors || [])
          .map((vid) => visors[String(vid)])
          .filter((v) => v && shelfOk(v));
        if (!vcands.length) continue;
        vcands.sort((a, b) => b.armor_level - a.armor_level || a.standard_price - b.standard_price);
        chosenVisor = vcands[0];
      }

      const hsChoices = [];
      if (!needHeadset) {
        hsChoices.push([null, builtInSnd]);
      } else if (builtInSnd > 0) {
        if (builtInSnd >= minSound) hsChoices.push([null, builtInSnd]);
      } else {
        for (const hs of headsets) {
          if (rej.has(hs.id) || new Set(hs.rejected_items || []).has(hm.id)) continue;
          hsChoices.push([hs, Number(hs.sound_dist || 0)]);
          break;
        }
      }

      for (const [hs, snd] of hsChoices) {
        const cost =
          hm.standard_price +
          (hs ? hs.standard_price : 0) +
          (chosenVisor ? chosenVisor.standard_price : 0);
        const dur = Number(hm.durability || 0) / Math.max(0.25, Number(hm.destructibility || 0.5));
        const zBonus = 1.0 + 0.1 * Math.max(0, (hm.protect_zones || []).length - 1);
        const sndBonus = 1.0 + snd;
        const q = dur * zBonus * sndBonus;
        headOptions.push({
          cost,
          quality: q,
          value: q / (cost / 10000.0),
          helmet: hm,
          visor: chosenVisor,
          headset: hs,
          sound_dist: snd,
          move_speed: hm.move_speed || 0,
          ergonomics: hm.ergonomics || 0,
        });
      }
    }
    headOptions.sort((a, b) => b.value - a.value || a.cost - b.cost);
  } else if (needHeadset && headsets.length) {
    const hs = headsets[0];
    headOptions.push({
      cost: hs.standard_price,
      quality: Number(hs.sound_dist || 0) * 100,
      value: 100,
      helmet: null,
      visor: null,
      headset: hs,
      sound_dist: Number(hs.sound_dist || 0),
      move_speed: 0,
      ergonomics: 0,
    });
  }

  let bag = null;
  if (bagSlots > 0) {
    const bags = Object.values(G.backpacks || {}).filter(
      (b) => shelfOk(b) && b.total_slots >= bagSlots,
    );
    if (bags.length) {
      bags.sort((a, b) => a.standard_price - b.standard_price || b.total_slots - a.total_slots);
      bag = bags[0];
    }
  }

  const bestBody = bodyOptions[0] || null;
  const bestHead = headOptions[0] || null;
  const totalCost =
    (bestBody ? bestBody.cost : 0) +
    (bestHead ? bestHead.cost : 0) +
    (bag ? bag.standard_price : 0);
  const totalSlots = (bestBody ? bestBody.slots : 0) + (bag ? bag.total_slots : 0);
  const totalMove =
    Math.round(((bestBody ? bestBody.move_speed : 0) + (bestHead ? bestHead.move_speed : 0)) * 1000) /
    1000;
  const totalErgo =
    Math.round(((bestBody ? bestBody.ergonomics : 0) + (bestHead ? bestHead.ergonomics : 0)) * 10) /
    10;

  return {
    total_cost: totalCost,
    total_slots: totalSlots,
    move_speed: totalMove,
    ergonomics: totalErgo,
    body: bestBody,
    head: bestHead,
    backpack: bag,
    alt_bodies: bodyOptions.slice(0, 4),
    alt_heads: headOptions.slice(0, 4),
  };
}

export function runLoadoutSearch(catalogs, opts) {
  const { W, A, B, G, hasShelfData } = catalogs;
  const requireShelf = hasShelfData && !opts.includeOffShelf;
  const { requireOptic, allowedOpticIds, label: opticLabel } = resolveOpticFilter(
    A,
    opts.optic || null,
    requireShelf,
  );

  if (requireOptic && allowedOpticIds.size === 0) {
    return { kit: null, gearCost: 0, results: [], opticLabel, error: 'No matching optics available.' };
  }

  let kit = null;
  let gearCost = 0;
  if (opts.useKit) {
    kit = optimizeGearKit(G, {
      armorTier: opts.armorTier,
      helmetTier: opts.helmetTier,
      needHeadset: opts.needHeadset,
      minSound: opts.minSound,
      needVisor: opts.needVisor,
      rigSlots: opts.rigSlots,
      bagSlots: opts.bagSlots,
      requireShelf,
    });
    if (kit) gearCost = kit.total_cost;
  }

  const weaponBudget = opts.budget - gearCost;
  if (weaponBudget <= 0) {
    return {
      kit,
      gearCost,
      results: [],
      opticLabel,
      error: `Gear kit alone costs ${gearCost.toLocaleString()} Koen, exceeding budget of ${opts.budget.toLocaleString()} Koen.`,
    };
  }

  const solver = new WeaponParetoSolver(A, {
    ergoWeight: opts.ergoWeight,
    allowedOpticIds,
    requireShelf,
  });

  const wclassQ = (opts.weaponClass || '').toLowerCase();
  const weaponQ = (opts.weapon || '').trim().toLowerCase();
  const results = [];

  for (const [wid, w] of Object.entries(W)) {
    if (
      (w.standard_price || 0) < 50 ||
      isExcludedName(w.name, opts.includeLaunchers) ||
      !isOnShelf(w, requireShelf)
    ) {
      continue;
    }
    if (wclassQ && !String(w.weapon_class || '').toLowerCase().includes(wclassQ)) continue;
    if (weaponQ && !String(w.name || '').toLowerCase().includes(weaponQ) && weaponQ !== wid) {
      continue;
    }
    if (opts.fullAuto && !String(w.stats?.types_of_fire || '').toLowerCase().includes('full')) {
      continue;
    }

    const ammo = pickBestAmmo(w, B, opts.tier, opts.legMeta, requireShelf);
    if (!ammo) continue;
    const ammoCost = Math.trunc(ammo.standard_price || 0) * opts.rounds;
    const gunBudget = weaponBudget - ammoCost;
    if (gunBudget < (w.standard_price || 0)) continue;

    const build = solver.solveWeapon(w, gunBudget, {
      requireOptic,
      requireSuppressor: opts.suppressor,
      minErgo: opts.minErgo,
    });
    if (!build) continue;

    const rpm = build.rpm;
    const ast = ammo.stats || {};
    const dmgPerShot = Number(ast.base_damage || 0) * Math.trunc(ast.shots_in_one_bullet || 1);
    const dps = Math.round(((dmgPerShot * rpm) / 60.0) * 10) / 10;
    const totalCost = build.stats.cost + ammoCost + gearCost;
    const st = build.stats;

    const ctrl = (st.vrec + st.hrec) / 2.0;
    const usability = Math.max(0.35, Math.min(1.4, (ctrl + 0.25 * st.ergo) / 80.0));
    const combatScore = dps * usability;
    const valueScore = combatScore / (totalCost / 10000.0);

    results.push({
      score: Math.round((opts.sort === 'value' ? valueScore : combatScore) * 10) / 10,
      combat_score: Math.round(combatScore * 10) / 10,
      value_score: Math.round(valueScore * 10) / 10,
      total_cost: totalCost,
      gun_cost: st.cost,
      ammo_cost: ammoCost,
      gear_cost: gearCost,
      dps,
      ammo,
      build,
    });
  }

  results.sort((a, b) => b.score - a.score || a.total_cost - b.total_cost);
  return { kit, gearCost, results, opticLabel, error: null };
}

/**
 * Build a hierarchical socket tree from a weapon + flat equipped partIds
 * so the interactive Gunsmith Builder can display, swap, and prune child sockets cleanly.
 */
export function buildSocketTree(w, equippedIds, A, { requireShelf = true, includeLaunchers = false } = {}) {
  const remaining = new Set(equippedIds.map(Number));
  const allEquipped = new Set(equippedIds.map(Number));
  const wConf = new Set(w.conflicted_item_ids || []);

  const allConflictedByOthers = (skipId) => {
    const blocked = new Set(wConf);
    for (const pid of allEquipped) {
      if (pid === skipId) continue;
      const pa = A[String(pid)];
      if (!pa) continue;
      for (const c of pa.conflicted_item_ids || []) blocked.add(c);
    }
    return blocked;
  };

  function collectNode(sockets, parentId, depth = 0) {
    const nodes = [];
    for (const sock of sockets || []) {
      const sname = sock.socket_name || '';
      if (sname.startsWith('patron') || sname === 'mod_ornamentSocket') continue;

      let chosenId = null;
      for (const cid of sock.compatible_ids || []) {
        if (remaining.has(cid)) {
          const ca = A[String(cid)];
          if (ca && primaryFits(ca, sock)) {
            chosenId = cid;
            remaining.delete(cid);
            break;
          }
        }
      }

      const blocked = allConflictedByOthers(chosenId);
      const candidates = [];
      for (const cid of sock.compatible_ids || []) {
        if (cid === parentId) continue;
        const ca = A[String(cid)];
        if (!ca) continue;
        if (!primaryFits(ca, sock)) continue;
        if (cid !== chosenId) {
          if (
            (ca.standard_price || 0) <= 0 ||
            isExcludedName(ca.name, includeLaunchers) ||
            !isOnShelf(ca, requireShelf)
          ) {
            continue;
          }
        }
        const conflicts =
          blocked.has(cid) ||
          (ca.conflicted_item_ids || []).some((c) => c !== chosenId && allEquipped.has(c));
        candidates.push({
          id: cid,
          name: ca.name,
          short_name: ca.short_name || '',
          category: ca.category,
          cost: Math.trunc(ca.standard_price || 0),
          vrec: Number(ca.stats?.vertical_recoil || 0),
          hrec: Number(ca.stats?.horizontal_recoil || 0),
          ergo: Number(ca.stats?.ergonomics || 0),
          scope: isSightAttachment(ca) ? opticScopeLabel(ca) : '',
          silenced: Boolean(ca.stats?.silencer_type),
          mag_cap: Math.trunc(ca.stats?.ammo_capacity || 0),
          vendor: ca.vendor || '',
          conflicts,
        });
      }

      if (!candidates.length && chosenId == null) continue;
      candidates.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));

      let children = [];
      if (chosenId != null && depth < 5) {
        const chosenItem = A[String(chosenId)];
        if (chosenItem && chosenItem.sockets?.length) {
          children = collectNode(chosenItem.sockets, chosenId, depth + 1);
        }
      }

      nodes.push({
        socket_name: sname,
        part_name: sock.part_name || sname,
        parent_id: parentId,
        chosen_id: chosenId,
        candidates,
        children,
      });
    }
    return nodes;
  }

  return collectNode(w.direct_sockets, Number(w.id), 0);
}

/**
 * Given a weapon and a list of part IDs, prune any orphaned child parts
 * whose parent socket was removed or swapped.
 */
export function pruneOrphanedParts(w, partIds, A) {
  const tree = buildSocketTree(w, partIds, A, { requireShelf: false, includeLaunchers: true });
  const kept = [];
  function walk(nodes) {
    for (const n of nodes) {
      if (n.chosen_id != null) kept.push(n.chosen_id);
      if (n.children.length) walk(n.children);
    }
  }
  walk(tree);
  return kept;
}
