const express = require('express');
const path = require('path');
const { parseLogResult } = require('./parser');

const BASE = 'https://m16tool.xyz/Game/pride/UserLog/LogResult';
const TTL = 3 * 60 * 1000;
const cache = new Map();
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/user', async (req, res) => {
  const nick = String(req.query.nick || '').trim();
  if (!nick || nick.length > 30) return res.status(400).json({ error: '닉네임을 확인해 주세요.' });
  const hit = cache.get(nick);
  if (hit && Date.now() - hit.t < TTL) return res.json(hit.data);
  try {
    const r = await fetch(BASE + '?nicName=' + encodeURIComponent(nick), {
      headers: { 'User-Agent': 'and-rpg-site/1.0' }, signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return res.status(502).json({ error: 'M16 응답 오류 ' + r.status });
    const characters = parseLogResult(await r.text());
    const data = { nick, characters };
    cache.set(nick, { t: Date.now(), data });
    res.json(data);
  } catch (e) {
    res.status(502).json({ error: 'M16에 연결하지 못했습니다.' });
  }
});

app.listen(process.env.PORT || 3000, () => console.log('listening'));
