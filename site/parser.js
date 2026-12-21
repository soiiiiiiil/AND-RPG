const cheerio = require('cheerio');
const items = require('./data/items.json');
const units = require('./data/units.json');

const PACKS = {
  Ge: ['geBook','geMask1','geMask2','geMask3'],
  Pv: ['pvCurse','pvGrace','pvProf','pvUnlock','pvEss'],
  Ps: [1,2,3,4,5,6].map(i => 'pvStone' + i),
  Pl: ['pvRuns','pvClears','pvBoss','pvRift','pvStoneGet','pvProfGet','pvEssGet','pvTry','pvOk','pvEssC','pvFailC','pvFailG'],
};
const RAIDS = ['레비아탄','레라지에','레퀴엠','가브리엘','가미긴N','가미긴H'];
// 맵의 감시(Watch) 대상 아이템 16종, Ia 배열 순서와 동일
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
    // Ia 값: 0=없음, 1=기록 이전 보유, 9999=획득 기록 없음(의심), 그 외=획득 월일(MMDD)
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
