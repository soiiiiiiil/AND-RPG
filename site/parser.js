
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

// 최종 레이드: 레비아탄, 레라지에, 레퀴엠, 가브리엘, 지옥사전(가미긴 N/H), 삼총사, 파이몬 (진행 순서)
// 삼총사·파이몬은 클리어 횟수가 저장되지 않아서 관련 아이템 보유로 추정합니다.
//  - 삼총사: 전능한 별의 편린(I0BX) 보유
//  - 파이몬: 서쪽의 왕관, 이백 군단의 행렬 보유
const FINAL = ['레비아탄', '레라지에', '레퀴엠', '가브리엘', '지옥사전', '삼총사', '파이몬'];

const PAIMON_RE = /서쪽의 ?왕관|이백 ?군단의 ?행렬/;

// 삼총사 판정은 전능한 별의 편린 코드 하나만 사용
const STAR_CODE = 'I0BX';

const plain = s => String(s || '').replace(/\|c[0-9a-fA-F]{8}|\|r/g, '');

function calcFinal(rc, ia, equip, bag) {
  const clears = [
    rc[0] || 0,
    rc[1] || 0,
    rc[2] || 0,
    rc[3] || 0,
    (rc[4] || 0) + (rc[5] || 0)
  ];

  const all = [...equip, ...bag].filter(Boolean);

  const evidence = (test, logIdx) => {
    const byItem = all.filter(test).map(i => plain(i.name || i.code));
    const byLog = logIdx
      .filter(k => (ia[k] || 0) > 0)
      .map(k => WATCH[k]);

    return [...new Set(byItem.length ? byItem : byLog)];
  };

  // 삼총사: 전능한 별의 편린(I0BX) 보유 여부만 확인
  // 다른 별의 편린 코드 및 Ia 획득 기록은 판정에 사용하지 않음
  const star = [
    ...new Set(
      all
        .filter(i => i.code === STAR_CODE)
        .map(i => plain(i.name || i.code))
    )
  ];

  // 파이몬: 기존 판정 방식 유지
  const paimon = evidence(
    i => i.name && PAIMON_RE.test(plain(i.name)),
    [14, 15]
  );

  const list = FINAL.map((name, i) => {
    if (i === 4) {
      return {
        name,
        clears: clears[4],
        cleared: clears[4] > 0,
        n: rc[4] || 0,
        h: rc[5] || 0
      };
    }

    if (i < 4) {
      return {
        name,
        clears: clears[i],
        cleared: clears[i] > 0
      };
    }

    const ev = i === 5 ? star : paimon;

    return {
      name,
      clears: null,
      cleared: ev.length > 0,
      inferred: true,
      verb: i === 5 ? '진행' : '클리어',
      evidence: ev
    };
  });

  let top = null;

  list.forEach(r => {
    if (r.cleared) top = r.name;
  });

  return { list, top };
}

function toCharacter(name, raw, savedAt) {
  const equip = [];
  const bag = [];

  for (let i = 1; i <= 6; i++) {
    equip.push(
      entry(
        raw['hero_item' + i],
        items,
        raw['hero_item' + i + 'char'] || 0
      )
    );

    bag.push(
      entry(
        raw['bag_item' + i],
        items,
        raw['bag_item' + i + 'char'] || 0
      )
    );
  }

  const packs = {};

  for (const [k, keys] of Object.entries(PACKS)) {
    const v = nums(raw[k]);

    packs[k] = Object.fromEntries(
      keys.map((key, i) => [key, v[i] ?? 0])
    );
  }

  const rc = nums(raw.Rc);
  const ia = nums(raw.Ia);

  return {
    name,
    savedAt,

    hero: entry(raw.hero, units, 0),

    gold: raw.heroGold,
    tree: raw.herotree,
    lumber: raw.heroLumber,
    lumber2: raw.heroLumber2,
    exp: raw.heroExp,

    stats: {
      str: raw.heroStr,
      dex: raw.heroDex,
      int: raw.heroInt
    },

    equip,
    bagUnit: entry(raw.bag, units, 0),
    bag,
    packs,

    raids: RAIDS.map((n, i) => ({
      name: n,
      clears: rc[i] || 0
    })),

    finalRaid: calcFinal(rc, ia, equip, bag),

    // Ia 값:
    // 0=없음, 1=기록 이전 보유,
    // 9999=획득 기록 없음(의심),
    // 그 외=획득 월일(MMDD)
    watch: WATCH.map((n, i) => {
      const v = ia[i] || 0;

      return {
        name: n,
        value: v,
        state:
          v === 0
            ? 'none'
            : v === 1
              ? 'legacy'
              : v === 9999
                ? 'suspect'
                : 'date'
      };
    }),

    log: String(raw.Il || '')
      .split(';')
      .filter(Boolean)
      .map(s => {
        const m = s.match(/^(\d{4}|----)\s+(.*?)\s+<-\s+(.*)$/);

        return m
          ? {
              date: m[1],
              item: m[2],
              source: m[3]
            }
          : { raw: s };
      })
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
      out.push(
        toCharacter(
          name,
          parseData(tds.eq(1)),
          tds.last().text().trim()
        )
      );
    } catch (e) {
      out.push({
        name,
        error: '파싱 실패: ' + e.message
      });
    }
  });

  return out;
}

module.exports = { parseLogResult, rawcode };


module.exports = { parseLogResult, rawcode };
