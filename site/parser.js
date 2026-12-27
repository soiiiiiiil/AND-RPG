
const cheerio = require('cheerio');
const items = require('./data/items.json');
const units = require('./data/units.json');
const JOB = require('./data/jobenchants.json');
const PACKS = {
  Ge: ['geBook','geMask1','geMask2','geMask3'],
  Pv: ['pvCurse','pvGrace','pvProf','pvUnlock','pvEss'],
  Ps: [1,2,3,4,5,6].map(i => 'pvStone' + i),
  Pl: ['pvRuns','pvClears','pvBoss','pvRift','pvStoneGet','pvProfGet','pvEssGet','pvTry','pvOk','pvEssC','pvFailC','pvFailG'],
};
const RAIDS = ['레비아탄','레라지에','레퀴엠','가브리엘','가미긴N','가미긴H'];
const WATCH = ['[축복]레비아탄','[가호]부서진신념','[공허]','[혼돈]','[종말]','[대재앙]레라지에','[은총]로레이','[축복]대재앙',
  '레퀴엠-타락한선율','[가호]어린이그드라실','[은총]서익','별들의편린','지옥사전-전','[가호]타천사가미진','[가호]서쪽의왕관','[은총]이백군단의행렬'];
const rawcode = n => (n ? Buffer.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]).toString('latin1') : null);
const nums = s => String(s || '').split(',').map(Number);
const entry = (n, db, charges) => {
  const code = rawcode(n);
  return code ? { code, name: db[code] || null, charges } : null;
};
function parseData(cell) {
  cell.find('br').replaceWith('\n');
  const t = cell.text().trim().replace(/,\s*$/, '');
  return JSON.parse('{' + t + '}');
}
const FINAL = ['레비아탄', '레라지에', '레퀴엠', '가브리엘', '지옥사전', '삼총사', '파이몬'];
const PAIMON_RE = /서쪽의 ?왕관|이백 ?군단의 ?행렬/;
const STAR_CODE = 'I0BX';
const EGO_CODES = new Set(['I05N', 'I05O', 'I05P', 'I07E', 'I07F', 'I07G', 'I08P', 'I08Q', 'I08R']);
const EGO_GOAL = 20;
const plain = s => String(s || '').replace(/\|c[0-9a-fA-F]{8}|\|r/g, '');
function calcFinal(rc, ia, equip, bag) {
  const clears = [rc[0] || 0, rc[1] || 0, rc[2] || 0, rc[3] || 0, (rc[4] || 0) + (rc[5] || 0)];
  const all = [...equip, ...bag].filter(Boolean);
  const star = all.some(i => i.code === STAR_CODE);
  const egos = all.filter(i => EGO_CODES.has(i.code)).sort((a, b) => (b.charges || 0) - (a.charges || 0));
  const egoMax = egos.length ? (egos[0].charges || 0) : 0;
  const egoName = egos.length ? plain(egos[0].name || egos[0].code) : null;
  const byItem = all.filter(i => i.name && PAIMON_RE.test(plain(i.name))).map(i => plain(i.name));
  const byLog = [14, 15].filter(k => (ia[k] || 0) > 0).map(k => WATCH[k]);
  const paimon = [...new Set(byItem.length ? byItem : byLog)];
  const list = FINAL.map((name, i) => {
    if (i === 4) return { name, clears: clears[4], cleared: clears[4] > 0, n: rc[4] || 0, h: rc[5] || 0 };
    if (i < 4) return { name, clears: clears[i], cleared: clears[i] > 0 };
    if (i === 5) return { name, clears: null, cleared: star && egoMax >= EGO_GOAL, rule: true, star, egoMax: Math.min(egoMax, EGO_GOAL), egoGoal: EGO_GOAL, egoName };
    return { name, clears: null, cleared: paimon.length > 0, inferred: true, verb: '클리어', evidence: paimon };
  });
  let top = null;
  list.forEach(r => { if (r.cleared) top = r.name; });
  return { list, top };
}
function calcGaze(ge) { return { unlocked: ge.geBook === 1 }; }
function calcJob(heroCode, heroName, ge, held) {
  const m = [ge.geMask1 | 0, ge.geMask2 | 0, ge.geMask3 | 0];
  const reg = i => ((m[i > 60 ? 2 : Math.floor((i - 1) / 30)] >>> ((i - 1) % 30)) & 1) === 1;
  const PURE_HERO_CODES = new Set(['O01P', 'O01Q', 'O01R', 'O01S', 'O01X', 'O01Y']);
  const isPureHero = PURE_HERO_CODES.has(heroCode);
  const groups = (JOB.heroPools[heroCode] || []).map(pl => {
    const g = JOB.pools[pl];
    return {
      weapon: g.weapon,
      items: g.enchants
        .filter(e => e.code !== 'I06Z')
        .map(e => ({ name: e.name, owned: reg(e.idx) || held.has(e.code) }))
    };
  });
  const ORIGIN_CODES = new Set(['IS01', 'IS02', 'IS03', 'IS04']);
  const OMEGA_CODES = new Set(['ID01', 'ID02', 'ID03', 'ID04']);
  const hasOrigin = held.has('IPO1') || [...ORIGIN_CODES].some(code => held.has(code));
  const hasOmega = held.has('IPO2') || [...OMEGA_CODES].some(code => held.has(code));
  const special = [
    ...(isPureHero ? [{ weapon: '순수', pool: null, item: { code: 'I06Z', name: '선악' } }] : []),
    ...(hasOrigin ? [{ weapon: '오리진', pool: '18' }] : []),
    ...(hasOmega ? [{ weapon: '오메가', pool: '19' }] : [])
  ];
  for (const s of special) {
    if (s.item) {
      groups.push({
        weapon: s.weapon,
        items: [{ name: s.item.name, owned: held.has(s.item.code) }]
      });
      continue;
    }
    const g = JOB.pools[s.pool];
    groups.push({
      weapon: g.weapon,
      items: g.enchants.map(e => ({ name: e.name, owned: reg(e.idx) || held.has(e.code) }))
    });
  }
  return groups;
}
function toCharacter(name, raw, savedAt) {
  const equip = [], bag = [];
  for (let i = 1; i <= 6; i++) {
    equip.push(entry(raw['hero_item' + i], items, raw['hero_item' + i + 'char'] || 0));
    bag.push(entry(raw['bag_item' + i], items, raw['bag_item' + i + 'char'] || 0));
  }
  const packs = {};
  for (const [k, keys] of Object.entries(PACKS)) {
    const v = nums(raw[k]);
    packs[k] = Object.fromEntries(keys.map((key, i) => [key, v[i] ?? 0]));
  }
  const rc = nums(raw.Rc);
  const ia = nums(raw.Ia);
  return {
    name, savedAt,
    hero: entry(raw.hero, units, 0),
    gold: raw.heroGold, tree: raw.herotree, lumber: raw.heroLumber, lumber2: raw.heroLumber2, exp: raw.heroExp,
    stats: { str: raw.heroStr, dex: raw.heroDex, int: raw.heroInt },
    equip, bagUnit: entry(raw.bag, units, 0), bag, packs,
    raids: RAIDS.map((n, i) => ({ name: n, clears: rc[i] || 0 })),
    finalRaid: calcFinal(rc, ia, equip, bag),
    starGaze: calcGaze(packs.Ge),
    jobEnchants: calcJob(rawcode(raw.hero), units[rawcode(raw.hero)] || '', packs.Ge, new Set([...equip, ...bag].filter(Boolean).map(i => i.code))),
    watch: WATCH.map((n, i) => {
      const v = ia[i] || 0;
      return { name: n, value: v, state: v === 0 ? 'none' : v === 1 ? 'legacy' : v === 9999 ? 'suspect' : 'date' };
    }),
    log: String(raw.Il || '').split(';').filter(Boolean).map(s => {
      const m = s.match(/^(\d{4}|----)\s+(.*?)\s+<-\s+(.*)$/);
      return m ? { date: m[1], item: m[2], source: m[3] } : { raw: s };
    }),
  };
}
function parseLogResult(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('table tbody tr').each((_, tr) => {
    const tds = $(tr).children('td');
    if (tds.length < 3) return;
    const name = tds.eq(0).find('a').first().text().trim();
    try {
      out.push(toCharacter(name, parseData(tds.eq(1)), tds.last().text().trim()));
    } catch (e) {
      out.push({ name, error: '파싱 실패: ' + e.message });
    }
  });
  return out;
}
module.exports = { parseLogResult, rawcode };
