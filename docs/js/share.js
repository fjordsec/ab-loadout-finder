/**
 * Serverless URL sharing encoder/decoder using URLSearchParams + compact base36 IDs.
 * Supports two modes:
 *   1. Shared build (?b=...) — exact weapon, attachment IDs, ammo, rounds, and optional gear IDs.
 *   2. Shared finder search (?s=...) — budget, ammo tier, optic, kit, and filter constraints.
 */

const toB36 = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.trunc(Number(n)).toString(36) : '');
const fromB36 = (s) => {
  if (!s || !/^[0-9a-z]+$/i.test(s)) return 0;
  const n = parseInt(s, 36);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Compact build string format:
 *   v1.<wid36>.<p1_p2_p3>.<ammo36>.<rounds36>.<ar36>.<rg36>.<hm36>.<vs36>.<hs36>.<bg36>
 */
export function encodeBuildParam(buildState) {
  const w = toB36(buildState.weaponId);
  if (!w) return '';
  const parts = (buildState.partIds || [])
    .map(toB36)
    .filter(Boolean)
    .join('_');
  const a = toB36(buildState.ammoId || 0);
  const r = toB36(buildState.rounds || 90);
  const g = buildState.gear || {};
  const gearSegs = [
    toB36(g.armorId || 0),
    toB36(g.rigId || 0),
    toB36(g.helmetId || 0),
    toB36(g.visorId || 0),
    toB36(g.headsetId || 0),
    toB36(g.backpackId || 0),
  ];
  // Trim trailing empty gear segments for shorter URLs
  while (gearSegs.length && gearSegs[gearSegs.length - 1] === '') {
    gearSegs.pop();
  }
  const fields = ['1', w, parts, a, r, ...gearSegs];
  return fields.join('.');
}

export function decodeBuildParam(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const segs = raw.split('.');
  if (segs[0] !== '1' || segs.length < 3) return null;
  const weaponId = fromB36(segs[1]);
  if (!weaponId) return null;
  const partIds = segs[2]
    ? segs[2]
        .split('_')
        .map(fromB36)
        .filter((x) => x > 0)
    : [];
  const ammoId = fromB36(segs[3] || '');
  const rounds = Math.min(600, Math.max(0, fromB36(segs[4] || '') || 90));
  const gear = {
    armorId: fromB36(segs[5] || '') || null,
    rigId: fromB36(segs[6] || '') || null,
    helmetId: fromB36(segs[7] || '') || null,
    visorId: fromB36(segs[8] || '') || null,
    headsetId: fromB36(segs[9] || '') || null,
    backpackId: fromB36(segs[10] || '') || null,
  };
  return { weaponId, partIds, ammoId: ammoId || null, rounds, gear };
}

export function buildShareUrlForBuild(buildState, title = '') {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('b', encodeBuildParam(buildState));
  if (title && title.trim()) {
    url.searchParams.set('n', title.trim().slice(0, 60));
  }
  return url.toString();
}

export function buildShareUrlForSearch(opts) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  const sp = url.searchParams;
  sp.set('m', 'find');
  if (opts.budget !== 60000) sp.set('budget', String(opts.budget));
  if (opts.rounds !== 90) sp.set('rounds', String(opts.rounds));
  if (opts.tier !== 4) sp.set('tier', String(opts.tier));
  if (opts.legMeta) sp.set('leg', '1');
  if (opts.weaponClass) sp.set('cls', opts.weaponClass);
  if (opts.weapon) sp.set('w', opts.weapon);
  if (opts.fullAuto) sp.set('fa', '1');
  if (opts.optic && opts.optic !== 'none') sp.set('opt', opts.optic);
  if (opts.suppressor) sp.set('sup', '1');
  if (opts.minErgo > 0) sp.set('ergo', String(opts.minErgo));
  if (opts.ergoWeight !== 0.35) sp.set('ew', String(opts.ergoWeight));
  if (opts.sort !== 'combat') sp.set('sort', opts.sort);
  if (opts.useKit) {
    sp.set('kit', '1');
    sp.set('at', String(opts.armorTier));
    sp.set('ht', String(opts.helmetTier));
    if (!opts.needHeadset) sp.set('hs', '0');
    if (opts.minSound !== 0.2) sp.set('snd', String(opts.minSound));
    if (opts.needVisor) sp.set('vis', '1');
    if (opts.rigSlots !== 10) sp.set('rs', String(opts.rigSlots));
    if (opts.bagSlots !== 16) sp.set('bs', String(opts.bagSlots));
  }
  if (!opts.useRodriguez) sp.set('rod', '0');
  if (opts.includeLaunchers) sp.set('lnch', '1');
  if (opts.includeOffShelf) sp.set('off', '1');
  return url.toString();
}

export function parseInitialUrl(search = window.location.search) {
  const sp = new URLSearchParams(search);
  const bRaw = sp.get('b');
  if (bRaw) {
    const decoded = decodeBuildParam(bRaw);
    if (decoded) {
      return {
        mode: 'builder',
        build: decoded,
        title: sp.get('n') || '',
      };
    }
  }

  if (sp.has('m') || sp.has('budget') || sp.has('opt') || sp.has('tier') || sp.has('kit')) {
    const num = (k, def, min, max) => {
      const v = Number(sp.get(k));
      if (!Number.isFinite(v)) return def;
      return Math.min(max, Math.max(min, v));
    };
    return {
      mode: 'finder',
      search: {
        budget: num('budget', 60000, 1000, 5000000),
        rounds: num('rounds', 90, 0, 600),
        tier: num('tier', 4, 0, 6),
        legMeta: sp.get('leg') === '1',
        weaponClass: sp.get('cls') || '',
        weapon: sp.get('w') || '',
        fullAuto: sp.get('fa') === '1',
        optic: sp.get('opt') || 'none',
        suppressor: sp.get('sup') === '1',
        minErgo: num('ergo', 0, 0, 100),
        ergoWeight: num('ew', 0.35, 0, 1),
        sort: sp.get('sort') === 'value' ? 'value' : 'combat',
        useKit: sp.get('kit') === '1',
        armorTier: num('at', 4, 0, 6),
        helmetTier: num('ht', 4, 0, 6),
        needHeadset: sp.get('hs') !== '0',
        minSound: num('snd', 0.2, 0, 1),
        needVisor: sp.get('vis') === '1',
        rigSlots: num('rs', 10, 0, 40),
        bagSlots: num('bs', 16, 0, 50),
        useRodriguez: sp.get('rod') !== '0',
        includeLaunchers: sp.get('lnch') === '1',
        includeOffShelf: sp.get('off') === '1',
      },
    };
  }
  return { mode: 'finder', search: null };
}

export function formatBuildAsText(build, ammo, rounds, gearItems, shareUrl) {
  const lines = [];
  const ammoCost = ammo ? Math.trunc(ammo.standard_price || 0) * rounds : 0;
  const gearCost = gearItems.reduce((acc, g) => acc + Math.trunc(g.item.standard_price || 0), 0);
  const total = build.stats.cost + ammoCost + gearCost;
  lines.push(`${build.weapon_name} — ${total.toLocaleString()} Koen`);
  const s = build.stats;
  lines.push(
    `Stats: VRec ${s.vrec} | HRec ${s.hrec} | Ergo ${s.ergo} | Acc ${s.acc} | Mag ${s.mag_cap} | RPM ${build.fire_rate}` +
      (s.optic_scope ? ` | Optic ${s.optic_scope}` : '') +
      (s.silenced ? ' | Suppressed' : ''),
  );
  lines.push(`Base Gun: ${build.weapon_name} (${build.base_cost.toLocaleString()} Koen)`);
  for (const p of build.parts) {
    const tag = p.is_stock ? ' [stock]' : '';
    const sn = p.short_name && p.short_name !== p.name ? ` [${p.short_name}]` : '';
    lines.push(`  + [${p.category}] ${p.name}${sn} (${p.cost.toLocaleString()})${tag}`);
  }
  if (ammo && rounds > 0) {
    lines.push(`Ammo: ${rounds}x ${ammo.name} (${ammoCost.toLocaleString()} Koen)`);
  }
  if (gearItems.length) {
    lines.push(`Gear (${gearCost.toLocaleString()} Koen):`);
    for (const g of gearItems) {
      lines.push(`  - ${g.label}: ${g.item.name} (${Math.trunc(g.item.standard_price || 0).toLocaleString()})`);
    }
  }
  if (shareUrl) {
    lines.push(`Build Link: ${shareUrl}`);
  }
  return lines.join('\n');
}
