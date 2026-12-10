/* 매장 안내 번역 — 빠진 문장만 번역해 content/i18n/<언어>.json 에 쌓는다.
   쓰는 법: node tools/translate.mjs   (키는 내 컴퓨터의 ~/.nyang_api_key, 저장소에는 넣지 않는다) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

async function translate(lang, list) {
  const input = Object.fromEntries(list.map((t, i) => [`s${i}`, t]));
  const props = Object.fromEntries(Object.keys(input).map(k => [k, { type: 'string' }]));
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 16000,
      system: `You translate a Korean neighbourhood restaurant guide into ${lang.name} for foreign visitors in Seoul.
Rules: natural and concise; menu item names should tell a foreigner what the dish is (a short parenthetical is fine); never invent ingredients, prices, hours or claims not in the source; keep numbers, times and station exit numbers exactly; a very short label stays very short.
${GLOSSARY}`,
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
    const { map, usage } = await translate(lang, need.slice(i, i + 60));
    Object.assign(have, map);
    inTok += usage.input_tokens; outTok += usage.output_tokens;
    fs.writeFileSync(file, JSON.stringify(have, null, 1) + '\n');
  }
  const empty = need.filter(t => !have[t] || !have[t].trim()).length;
  const hangul = need.filter(t => /[가-힣]/.test(have[t] || '')).length;
  console.log(`${lang.code}: ${need.length}문장 번역 · 빈 칸 ${empty} · 한글 남은 칸 ${hangul}`);
}
console.log(`토큰 입력 ${inTok} · 출력 ${outTok}`);
