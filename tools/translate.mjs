/* 홈페이지 번역 — 빠진 문장만 번역해 content/i18n/ 에 쌓는다(<언어>.json = 매장 안내, page-<언어>.json = 나머지 모든 화면).
   예약된 연재·칼럼도 공개일을 앞당겨 돌려 미리 번역해 둔다(월요일 자동 공개 작업에는 키가 없다).
   쓰는 법: node tools/translate.mjs   (키는 내 컴퓨터의 ~/.nyang_api_key, 저장소에는 넣지 않는다) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { LANGS, sources } from './i18n-strings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/site-data.json'), 'utf8'));
const KEY = fs.readFileSync(path.join(os.homedir(), '.nyang_api_key'), 'utf8').trim();
const MODEL = 'claude-sonnet-5-5';
const GLOSSARY = `Fixed names (use exactly):
팔선당 = en "Palseondang" / zh "八仙堂" / ja "八仙堂"
쿠마키친 = en "Kuma Kitchen" / zh "Kuma Kitchen 熊厨房" / ja "クマキッチン"
오공김밥 = en "50 Gimbap" / zh "50紫菜包饭" / ja "オゴンキンパ"
수락산 = en "Suraksan Mountain" / zh "水落山" / ja "水落山（スラクサン）"
수락산역 = en "Suraksan Station" / zh "水落山站" / ja "水落山駅"
수락산 디자인거리 = en "Suraksan Design Street" / zh "水落山设计街" / ja "水落山デザイン通り"
김밥 = en "gimbap" / zh "紫菜包饭" / ja "キンパ"
짜장면 = en "jajangmyeon (black bean noodles)" / zh "炸酱面" / ja "チャジャン麺"
짬뽕 = en "jjamppong (spicy seafood noodle soup)" / zh "韩式海鲜辣汤面" / ja "チャンポン（辛い海鮮麺）"
네이버 = en "Naver" / zh "Naver" / ja "NAVER"
Addresses: en uses the official romanised form "1F, 60 Dongil-ro 242-gil, Nowon-gu, Seoul"; zh/ja keep the road name in romanised form after the district.`;

const SHOP_SYSTEM = lang => `You translate a Korean neighbourhood restaurant guide into ${lang.name} for foreign visitors in Seoul.
Rules: natural and concise; menu item names should tell a foreigner what the dish is (a short parenthetical is fine); never invent ingredients, prices, hours or claims not in the source; keep numbers, times and station exit numbers exactly; a very short label stays very short.
${GLOSSARY}`;
const PAGE_SYSTEM = lang => `You translate the whole website of a small neighbourhood (Suraksan Station, Seoul) into ${lang.name}: restaurants, a web game, hiking trails, weather, seasonal columns and serialised essays about historical people connected to Suraksan.
Rules:
- Natural, readable prose in the target language. Translate the full meaning; never summarise, drop or add facts. Keep every number, date, distance and price exactly. Keep hedges such as "it is said" as hedges.
- Tags like <x1>…</x1> and <x2/> are formatting placeholders: keep every one exactly once, around the matching words. Keep HTML entities valid and URLs unchanged.
- Output must contain no Hangul at all: romanise or translate Korean names (Chinese and Japanese may use the established hanja/kanji of historical people and places).
- Dates written like "2026. 12. 10. (목)" become the natural short form of the language. "원" is Korean won (₩ / 韩元 / ウォン).
- Short labels and menu buttons stay very short.
수락스트릿 = "Surak Street" in all languages. 노원구 = Nowon-gu / 芦原区 / 蘆原区. 상계동 = Sanggye-dong / 上溪洞 / 上渓洞. 먹자골목 = food alley / 美食街 / グルメ通り. 천상병 = Cheon Sang-byeong / 千祥炳. 김시습 = Kim Si-seup / 金时习 / 金時習. 박세당 = Park Se-dang / 朴世堂. 박태보 = Park Tae-bo / 朴泰辅 / 朴泰輔. 선조 = King Seonjo / 宣祖.
${GLOSSARY}`;

async function translate(lang, list, system) {
  const input = Object.fromEntries(list.map((t, i) => [`s${i}`, t]));
  const props = Object.fromEntries(Object.keys(input).map(k => [k, { type: 'string' }]));
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 16000,
      system: system(lang),
      messages: [{ role: 'user', content: `Translate every value. Return the same keys.\n${JSON.stringify(input)}` }],
      output_config: { format: { type: 'json_schema', schema: { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false } } },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j.error)}`);
  const text = j.content.filter(c => c.type === 'text').map(c => c.text).join('');
  const out = JSON.parse(text);
  return { map: Object.fromEntries(list.map((t, i) => [t, out[`s${i}`]])), usage: j.usage };
}

fs.mkdirSync(path.join(ROOT, 'content/i18n'), { recursive: true });
let inTok = 0, outTok = 0;
for (const lang of LANGS) {
  const file = path.join(ROOT, 'content/i18n', lang.code + '.json');
  const have = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const need = sources(D).filter(t => !have[t]);
  if (!need.length) { console.log(`${lang.code}: 새로 번역할 것 없음`); continue; }
  for (let i = 0; i < need.length; i += 60) {
    const { map, usage } = await translate(lang, need.slice(i, i + 60), SHOP_SYSTEM);
    Object.assign(have, map);
    inTok += usage.input_tokens; outTok += usage.output_tokens;
    fs.writeFileSync(file, JSON.stringify(have, null, 1) + '\n');
  }
  const empty = need.filter(t => !have[t] || !have[t].trim()).length;
  const hangul = need.filter(t => /[가-힣]/.test(have[t] || '')).length;
  console.log(`${lang.code}: ${need.length}문장 번역 · 빈 칸 ${empty} · 한글 남은 칸 ${hangul}`);
}

/* ── 나머지 모든 화면 ── 오늘부터 마지막 예약 공개일까지 하루씩 미리 만들어 보며 문장을 모은다 */
const kst = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const last = [...D.COLUMNS.map(c => c.publish || ''), kst(Date.now() + 70 * 864e5)].sort().pop();
const tmp = path.join(os.tmpdir(), 'surak-harvest.json');
const need = Object.fromEntries(LANGS.map(l => [l.code, new Set()]));
for (let ms = Date.now(); kst(ms) <= last; ms += 864e5) {
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build.mjs')], { env: { ...process.env, BUILD_DATE: kst(ms), I18N_HARVEST: tmp }, stdio: 'ignore' });
  const h = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  for (const l of LANGS) h[l.code].forEach(t => need[l.code].add(t));
}
fs.rmSync(tmp, { force: true });
const marks = t => (t.match(/<\/?x\d+\/?>/g) || []).sort().join('');
const good = (src, v) => !!v && !!v.trim() && marks(src) === marks(v) && !/[가-힣]/.test(v);

await Promise.all(LANGS.map(async lang => {
  const file = path.join(ROOT, 'content/i18n', 'page-' + lang.code + '.json');
  const have = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  let todo = [...need[lang.code]];
  const total = todo.length;
  if (!total) { console.log(`${lang.code} 화면: 새로 번역할 것 없음`); return; }
  for (let round = 0; round < 3 && todo.length; round++) {
    const batches = [];
    let cur = [], size = 0;
    for (const t of todo) {
      if (cur.length && (size + t.length > (round ? 1500 : 3500) || cur.length >= (round ? 8 : 40))) { batches.push(cur); cur = []; size = 0; }
      cur.push(t); size += t.length;
    }
    if (cur.length) batches.push(cur);
    let next = 0;
    await Promise.all([0, 1, 2].map(async () => {
      while (next < batches.length) {
        const list = batches[next++];
        try {
          const { map, usage } = await translate(lang, list, PAGE_SYSTEM);
          inTok += usage.input_tokens; outTok += usage.output_tokens;
          for (const k of list) if (good(k, map[k])) have[k] = map[k];
          fs.writeFileSync(file, JSON.stringify(have, null, 1) + '\n');
        } catch (e) { console.log(`${lang.code} 묶음 실패(다시 함): ${e.message.slice(0, 160)}`); await new Promise(r => setTimeout(r, 20000)); }
      }
    }));
    todo = todo.filter(k => !have[k]);
  }
  console.log(`${lang.code} 화면: ${total}문장 중 ${total - todo.length}문장 번역 · 남음 ${todo.length}`);
  todo.slice(0, 5).forEach(t => console.log('   남음:', t.slice(0, 120)));
}));
console.log(`토큰 입력 ${inTok} · 출력 ${outTok}`);
