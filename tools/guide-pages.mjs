/* 검색으로 들어오는 두 안내 페이지: /food/(수락산역 맛집·먹자골목) · /weather/(수락산 날씨)
   가격·영업시간은 content/site-data.json 에서 읽고, 날씨는 빌드할 때 받아 글로도 박아 둔다(검색로봇이 읽게). */
import fs from 'node:fs';
import path from 'node:path';

/* ── 날씨 받기 ── 자료: MET Norway(출처 표시). 못 받으면 36시간 안의 저장본을 쓴다 */
export async function getWeather(ROOT) {
  const cache = path.join(ROOT, 'content/weather.json');
  const old = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, 'utf8')) : null;
  if (old && Date.now() - Date.parse(old.at) < 3 * 3600e3) return old;
  try {
    const r = await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.6778&lon=127.0553',
      { headers: { 'User-Agent': 'static-weather-page-builder/1.0' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const series = j.properties.timeseries.map(x => {
      const d = x.data, one = d.next_1_hours, six = d.next_6_hours, any = one || six || d.next_12_hours;
      return { t: x.time, temp: d.instant.details.air_temperature, wind: d.instant.details.wind_speed,
        sym: any ? any.summary.symbol_code : '', r1: one ? one.details.precipitation_amount : null, r6: six ? six.details.precipitation_amount : null };
    });
    const w = { at: new Date().toISOString(), series };
    fs.writeFileSync(cache, JSON.stringify(w) + '\n');
    return w;
  } catch (e) {
    console.log('날씨를 새로 받지 못함:', e.message);
    return old && Date.now() - Date.parse(old.at) < 36 * 3600e3 ? old : null;
  }
}

const KST = 9 * 3600e3;
const DROP = 3.8; /* (637m - 50m) × 0.0065 — js/weather.js 와 같은 값 */
const kDay = ms => new Date(ms + KST).toISOString().slice(0, 10);
const dayName = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()];
const md = d => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
const sky = c => /thunder/.test(c) ? '천둥번개' : /sleet/.test(c) ? '진눈깨비' : /snow/.test(c) ? '눈' : /rain/.test(c) ? '비' : /fog/.test(c) ? '안개'
  : /partlycloudy/.test(c) ? '구름 조금' : /cloudy/.test(c) ? '흐림' : /fair/.test(c) ? '대체로 맑음' : '맑음';

function memo(v) {
  if (/천둥/.test(v.sky)) return '능선·바위 산행은 미루세요';
  if (/눈|진눈깨비/.test(v.sky) || (v.rain >= 0.5 && v.lo - DROP <= 0)) return '결빙 주의, 아이젠 필수';
  if (/비/.test(v.sky) || v.rain >= 1) return '젖은 바위 미끄럼 주의';
  if (v.lo - DROP <= -8) return '정상 강추위, 방한 장비 챙기기';
  if (v.lo - DROP <= 0) return '정상 영하, 장갑·아이젠 챙기기';
  if (v.wind >= 8) return '능선 강풍 주의';
  if (v.hi >= 30) return '한낮 산행 피하기';
  return '걷기 좋음';
}

function days(w, today) {
  const out = [];
  for (let k = 0; k < 8 && out.length < 7; k++) {
    const d = kDay(Date.parse(today + 'T00:00:00+09:00') + k * 864e5);
    const pts = w.series.filter(x => kDay(Date.parse(x.t)) === d);
    if (pts.length < 3) continue;
    let rain = 0, until = 0;
    for (const x of pts) {
      const ms = Date.parse(x.t); if (ms < until) continue;
      if (x.r1 != null) { rain += x.r1; until = ms + 3600e3; } else if (x.r6 != null) { rain += x.r6; until = ms + 6 * 3600e3; }
    }
    const noon = Date.parse(d + 'T12:00:00+09:00');
    const mid = pts.filter(x => x.sym).sort((a, b) => Math.abs(Date.parse(a.t) - noon) - Math.abs(Date.parse(b.t) - noon))[0];
    const v = { d, wd: dayName(d), lo: Math.round(Math.min(...pts.map(x => x.temp))), hi: Math.round(Math.max(...pts.map(x => x.temp))),
      rain: Math.round(rain * 10) / 10, wind: Math.round(Math.max(...pts.map(x => x.wind))), sky: sky(mid ? mid.sym : '') };
    v.memo = memo(v);
    out.push(v);
  }
  return out;
}

/* 날마다 바뀌는 날씨 문장은 번역 API 없이 이 틀로 만든다(자동 갱신 작업에는 키가 없다) */
const SKY = { '천둥번개': ['Thunderstorms', '雷阵雨', '雷雨'], '진눈깨비': ['Sleet', '雨夹雪', 'みぞれ'], '눈': ['Snow', '雪', '雪'], '비': ['Rain', '雨', '雨'], '안개': ['Fog', '雾', '霧'], '구름 조금': ['Partly cloudy', '少云', '晴れ時々くもり'], '흐림': ['Cloudy', '阴', 'くもり'], '대체로 맑음': ['Mostly sunny', '大部晴朗', 'おおむね晴れ'], '맑음': ['Sunny', '晴', '晴れ'] };
const MEMO = { '능선·바위 산행은 미루세요': ['Postpone ridge and rock routes', '请推迟山脊和岩石路线', '尾根・岩場の登山は延期を'], '결빙 주의, 아이젠 필수': ['Ice: crampons essential', '注意结冰，必须带冰爪', '凍結注意、アイゼン必携'], '젖은 바위 미끄럼 주의': ['Wet rocks are slippery', '岩石湿滑，请小心', '濡れた岩は滑ります'], '정상 강추위, 방한 장비 챙기기': ['Bitter cold on top: bring winter gear', '山顶严寒，请带好防寒装备', '山頂は厳寒、防寒装備を'], '정상 영하, 장갑·아이젠 챙기기': ['Below zero on top: gloves and crampons', '山顶零下，请带手套和冰爪', '山頂は氷点下、手袋とアイゼンを'], '능선 강풍 주의': ['Strong wind on the ridge', '山脊风大，请注意', '尾根の強風に注意'], '한낮 산행 피하기': ['Avoid hiking at midday', '避免正午登山', '日中の登山は避けて'], '걷기 좋음': ['Good for walking', '适合徒步', '歩きやすい日'] };
const WD = { '일': ['Sun', '周日', '日'], '월': ['Mon', '周一', '月'], '화': ['Tue', '周二', '火'], '수': ['Wed', '周三', '水'], '목': ['Thu', '周四', '木'], '금': ['Fri', '周五', '金'], '토': ['Sat', '周六', '土'] };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function weatherBlocks(list, stamp) {
  return lang => {
    if (!list.length) return { sum: '', tbl: '' };
    const k = { en: 0, zh: 1, ja: 2 }[lang];
    const sk = v => SKY[v.sky][k], wd = v => WD[v.wd][k];
    const day = v => lang === 'en' ? `${wd(v)}, ${MON[+v.d.slice(5, 7) - 1]} ${+v.d.slice(8, 10)}` : lang === 'zh' ? `${+v.d.slice(5, 7)}月${+v.d.slice(8, 10)}日（${wd(v)}）` : `${+v.d.slice(5, 7)}月${+v.d.slice(8, 10)}日（${wd(v)}）`;
    const f = list[0], hi = n => Math.round(n - DROP);
    const weekend = list.filter(v => v.wd === '토' || v.wd === '일').slice(0, 2);
    const sum = lang === 'en' ? `<p class="lead">${day(f)}: ${sk(f)} on Suraksan. Around Suraksan Station ${f.lo}° to ${f.hi}°C; the 637 m summit is estimated at ${hi(f.lo)}° to ${hi(f.hi)}°C.</p>`
      : lang === 'zh' ? `<p class="lead">${day(f)}水落山天气：${sk(f)}。水落山站一带气温${f.lo}至${f.hi}度，637米主峰约${hi(f.lo)}至${hi(f.hi)}度（估算）。</p>`
        : `<p class="lead">${day(f)}の水落山は${sk(f)}。水落山駅周辺の気温は${f.lo}度から${f.hi}度、標高637mの主峰は約${hi(f.lo)}度から${hi(f.hi)}度（目安）です。</p>`;
    const wk = weekend.length ? '<p>' + (lang === 'en' ? 'This weekend: ' : lang === 'zh' ? '本周末：' : '今週末：') + weekend.map(v => `${day(v)} ${sk(v)} ${v.lo}~${v.hi}°C`).join(lang === 'en' ? '; ' : '、') + '</p>' : '';
    const H = { en: ['7-day weather forecast', 'Date', 'Sky · hiking note', 'Station', 'Summit (est.)', `Forecast received ${stamp.slice(0, 10)} ${stamp.slice(11, 16)} (KST). Data: MET Norway. Later days may change; check warnings at the <a href="https://www.weather.go.kr/" target="_blank" rel="noopener">Korea Meteorological Administration</a> before you go.`],
      zh: ['水落山7天天气预报', '日期', '天气 · 登山提示', '水落山站', '山顶（估算）', `预报获取时间 ${stamp.slice(0, 10)} ${stamp.slice(11, 16)}（韩国时间）。数据来源 MET Norway。日期越远越可能变化，出发前请查看<a href="https://www.weather.go.kr/" target="_blank" rel="noopener">韩国气象厅</a>的预警。`],
      ja: ['水落山の7日間天気予報', '日付', '天気 · 登山メモ', '水落山駅', '山頂（目安）', `${stamp.slice(0, 10)} ${stamp.slice(11, 16)}（韓国時間）に取得した予報です。データ：MET Norway。先の日付ほど変わる可能性があるため、出発前に<a href="https://www.weather.go.kr/" target="_blank" rel="noopener">韓国気象庁</a>の注意報を確認してください。`] }[lang];
    const tbl = `<h2 class="h2">${H[0]}</h2>
<div class="tbl wxt"><table><thead><tr><th>${H[1]}</th><th>${H[2]}</th><th>${H[3]}</th><th>${H[4]}</th></tr></thead><tbody>
${list.map(v => `<tr><th>${v.d.slice(5).replace('-', '/')} (${wd(v)})</th><td><strong>${sk(v)}</strong>${v.rain >= 0.1 ? ` ${v.rain}mm` : ''}<br/><small>${MEMO[v.memo][k]}</small></td><td class="n">${v.lo}° / ${v.hi}°</td><td class="n">${hi(v.lo)}° / ${hi(v.hi)}°</td></tr>`).join('\n')}
</tbody></table></div>
<p class="small">${H[5]}</p>`;
    return { sum: sum + wk, tbl };
  };
}

export function pageWeather(c, w) {
  const { esc, S, abs, head, layout, write, wxBox, TODAY, ttl } = c;
  const list = w ? days(w, TODAY) : [];
  const top = v => `${Math.round(v.lo - DROP)}° / ${Math.round(v.hi - DROP)}°`;
  const first = list[0];
  const weekend = list.filter(v => v.wd === '토' || v.wd === '일').slice(0, 2);
  const stamp = w ? new Date(Date.parse(w.at) + KST).toISOString() : '';
  const summary = first ? `<p class="lead">${md(first.d)}(${first.wd}) 수락산 날씨는 ${esc(first.sky)}, 수락산역 일대 기온 ${first.lo}도에서 ${first.hi}도입니다. 정상 주봉(637m)은 약 ${Math.round(first.lo - DROP)}도에서 ${Math.round(first.hi - DROP)}도로 어림합니다.</p>
${weekend.length ? `<p>이번 주말은 ${weekend.map(v => `${md(v.d)}(${v.wd}) ${esc(v.sky)} ${v.lo}~${v.hi}도`).join(', ')} 예보입니다.</p>` : ''}` : '';
  const table = list.length ? `<h2 class="h2">수락산 7일 날씨 예보</h2>
<div class="tbl wxt"><table><thead><tr><th>날짜</th><th>하늘 · 산행 메모</th><th>수락산역</th><th>정상(어림)</th></tr></thead><tbody>
${list.map(v => `<tr><th>${v.d.slice(5).replace('-', '/')} (${v.wd})</th><td><strong>${esc(v.sky)}</strong>${v.rain >= 0.1 ? ` ${v.rain}mm` : ''}<br/><small>${esc(v.memo)}</small></td><td class="n">${v.lo}° / ${v.hi}°</td><td class="n">${top(v)}</td></tr>`).join('\n')}
</tbody></table></div>
<p class="small">${stamp.slice(0, 10)} ${stamp.slice(11, 16)}에 받은 예보입니다. 자료 MET Norway. 먼 날짜일수록 바뀔 수 있으니 출발 전에 <a href="https://www.weather.go.kr/" target="_blank" rel="noopener">기상청 날씨누리</a>의 특보를 확인하세요.</p>` : '';
  const faq = [
    ['수락산 정상은 역 앞보다 얼마나 춥나요?', '높이 100m마다 약 0.65도씩 낮아진다고 보면, 해발 637m 주봉은 수락산역 일대보다 약 4도 낮습니다. 바람이 부는 능선에서는 더 춥게 느껴집니다.'],
    ['비나 눈이 온 다음 날 수락산에 올라도 되나요?', '수락산은 바위 구간이 많아 젖거나 얼면 미끄럽습니다. 비 온 직후에는 기차바위·깔딱고개 같은 밧줄 구간을 피하고, 겨울에 눈이 왔다면 아이젠 없이 오르지 마세요.'],
    ['산불조심기간에는 등산로가 닫히나요?', '봄·가을 산불조심기간에는 일부 탐방로가 통제될 수 있습니다. 수락산은 서울 노원구와 경기 의정부시·남양주시에 걸쳐 있으니 출발하는 쪽 지자체 공지를 확인하세요.'],
  ];
  const body = `<div class="wrap narrow"><article class="art">${head('SURAKSAN WEATHER', '수락산 날씨', '오늘·내일·주말 산행 전에 확인하세요. 매일 새벽 갱신합니다.')}
<!--wx:sum-->${summary}<!--/wx:sum-->${wxBox(false)}<!--wx:tbl-->${table}<!--/wx:tbl-->
<h2 class="h2">계절별 수락산 산행 옷차림</h2>
<div class="art-body">
<p><strong>겨울(12~2월)</strong> — 정상은 영하로 내려가는 날이 많습니다. 아이젠, 장갑, 모자, 보온병을 챙기고 해가 일찍 지니 오후 3시 전에는 내려오기 시작하세요.</p>
<p><strong>봄(3~5월)</strong> — 낮에는 따뜻해도 능선 바람은 찹니다. 겉옷 한 벌을 챙기고, 그늘진 곳에 남은 얼음을 조심하세요.</p>
<p><strong>여름(6~8월)</strong> — 소나기와 더위에 대비해 물을 넉넉히 챙깁니다. 비가 많이 온 뒤에는 벽운계곡 물이 갑자기 불 수 있습니다.</p>
<p><strong>가을(9~11월)</strong> — 일교차가 큽니다. 얇은 옷을 겹쳐 입고, 낙엽 덮인 돌을 조심하세요.</p>
</div>
<h2 class="h2">자주 묻는 질문</h2><div class="faq-l">${faq.map(([q, a], i) => `<details class="faq-i"${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
<p class="gl"><a href="/trail/">수락산 등산코스 보기 →</a><a href="/food/">수락산역 맛집 보기 →</a></p></article></div>`;
  write('/weather/', layout({ p: '/weather/', title: ttl('수락산 날씨 — 오늘·주말 산행 예보'), desc: '수락산역과 정상(637m)의 오늘·내일·주말 날씨. 매일 갱신하는 7일 산행 예보와 옷차림 안내.', sec: 'trail', body, image: 'img/trail/jubong_hero.webp',
    keywords: '수락산 날씨, 수락산 날씨 실시간, 수락산 정상 날씨, 수락산 주말 날씨, 수락산 등산',
    crumbs: [['수락스트릿', '/'], ['등산로', '/trail/'], ['수락산 날씨', '/weather/']],
    ld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: '수락산 날씨', url: abs('/weather/'), inLanguage: 'ko-KR', ...(w ? { dateModified: stamp.slice(0, 19) + '+09:00' } : {}), about: { '@type': 'Mountain', name: '수락산' } },
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] }), weatherBlocks(list, stamp));
}

export function pageFood(c) {
  const { esc, img, abs, head, layout, write, SHOPS, ttl } = c;
  const by = k => SHOPS.find(s => s.key === k);
  const P = by('palseondang'), K = by('kumakitchen'), O = by('ogonggimbap');
  const price = (s, n) => { const m = s.menu.find(x => x.n === n); if (!m || !m.p) throw new Error(`맛집 안내: ${s.name} 「${n}」 가격이 메뉴에 없음`); return `${m.p}원`; };
  const blocks = [
    { s: O, h: '수락산역 김밥 — 오공김밥', t: `등산 가는 길에 한 줄 챙기기 좋은 김밥집입니다. 아침 9시에 문을 열고, 김밥 종류가 많아 일행이 저마다 다른 맛을 고를 수 있습니다. 치치불김밥 ${price(O, '치치불김밥')}, 참치김밥 ${price(O, '참치김밥')}, 떡볶이 ${price(O, '떡볶이')}.`, more: '오공김밥 전체 메뉴' },
    { s: K, h: '수락산역 돈까스 — 쿠마키친', t: `주문하면 튀기는 일식 카츠와 우동, 나베를 냅니다. 로스카츠 정식 ${price(K, '로스카츠 정식 (등심돈까스)')}, 히레카츠 정식 ${price(K, '히레카츠 정식 (안심돈까스)')}, 로제 카츠나베 ${price(K, '로제 카츠나베')}. 가족이나 둘이 앉아 점심을 먹기 좋습니다.`, more: '쿠마키친 전체 메뉴' },
    { s: P, h: '수락산역 중국집 — 팔선당', t: `하산 뒤 여럿이 모일 때 고르기 좋은 중식당입니다. 짜장면 ${price(P, '짜장면')}, 짬뽕 ${price(P, '짬뽕')}, 탕수육 ${price(P, '탕수육')}. 요리와 중국 술이 있어 저녁 자리로도 이어집니다.`, more: '팔선당 전체 메뉴' },
  ];
  const when = [
    ['등산 전 아침', '오공김밥이 9시에 문을 엽니다. 포장해서 배낭에 넣어 가세요.'],
    ['하산 후 점심', '쿠마키친과 팔선당 모두 11시부터입니다. 팔선당은 평일 15:00~16:30이 브레이크타임입니다.'],
    ['저녁 식사와 한잔', '팔선당은 22시까지(라스트오더 20:30), 쿠마키친은 21시 30분까지입니다.'],
    ['월요일', '팔선당은 월요일 정기휴무입니다. 쿠마키친은 매일 열고, 오공김밥의 정기휴무는 매월 1·3번째 수요일입니다.'],
    ['차를 가져왔다면', '쿠마키친은 매장 주차가 되지만 자리가 좁습니다. 만차면 인근 공영주차장을 이용하세요. 가장 편한 길은 7호선 수락산역입니다.'],
  ];
  const faq = [
    ['수락산 먹자골목은 어디에 있나요?', '7호선 수락산역 3번 출구 앞, 노원구 상계동의 수락산 디자인거리 일대를 흔히 수락산 먹자골목 또는 수락산역 먹자골목이라고 부릅니다.'],
    ['수락산역 근처에서 아침 일찍 여는 곳이 있나요?', '이 안내의 세 곳 중에서는 오공김밥이 오전 9시에 영업을 시작합니다.'],
    ['상계동·노원구에서 등산하고 먹기 좋은 곳은?', '수락산에서 내려와 바로 먹으려면 수락산역 3번 출구 쪽이 가장 가깝습니다. 가볍게는 김밥, 든든하게는 카츠 정식, 여럿이라면 중식 요리를 권합니다.'],
  ];
  const body = `<div class="wrap narrow"><article class="art">${head('WHERE TO EAT', '수락산역 맛집 · 먹자골목', '김밥, 돈까스, 중국집. 메뉴와 가격을 보고 고르세요.')}
<p class="lead">7호선 수락산역 3번 출구를 나와 몇 분 걸으면 수락산 디자인거리입니다. 흔히 수락산 먹자골목이라 부르는 노원구 상계동의 골목입니다.</p>
<p>여기서는 수락스트릿이 소개하는 세 가게를 비교합니다. 골목의 모든 식당을 모은 목록은 아닙니다.</p>
<div class="tbl"><table><thead><tr><th>가게</th><th>종류</th><th>역에서</th><th>영업</th></tr></thead><tbody>
${[O, K, P].map(s => `<tr><th><a href="/shop/${s.key}/">${esc(s.name)}</a></th><td>${esc(s.cat)}</td><td>${esc(s.walk.replace('수락산역 ', ''))}</td><td>${esc(s.hours[0])}</td></tr>`).join('')}
</tbody></table></div>
${blocks.map(b => `<h2 class="h2">${esc(b.h)}</h2><a href="/shop/${b.s.key}/"><img class="gd-img" src="${img(b.s.hero)}" alt="${esc(b.s.name)} — ${esc(b.s.cat)}" loading="lazy"/></a>
<div class="art-body"><p>${esc(b.t)}</p><p>${esc(b.s.addr)} · 전화 <a href="tel:${b.s.tel.replace(/-/g, '')}">${esc(b.s.tel)}</a></p></div><p class="gl"><a href="/shop/${b.s.key}/#menu">${esc(b.more)} →</a></p>`).join('')}
<h2 class="h2">언제 가느냐에 따라</h2><dl class="when">${when.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
<h2 class="h2">자주 묻는 질문</h2><div class="faq-l">${faq.map(([q, a], i) => `<details class="faq-i"${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
<p class="gl"><a href="/trail/">수락산 등산코스 →</a><a href="/weather/">수락산 날씨 →</a></p></article></div>`;
  write('/food/', layout({ p: '/food/', title: ttl('수락산역 맛집·먹자골목 김밥·돈까스·중식'), desc: '상계동 수락산 먹자골목(디자인거리)의 김밥·돈까스·중국집 메뉴, 가격, 영업시간 비교.', sec: 'shops', body, image: P.hero,
    keywords: '수락산 맛집, 수락산역 맛집, 수락산 먹자골목, 수락산 디자인거리, 상계동 맛집, 노원구 맛집, 수락산역 김밥, 수락산역 돈까스, 수락산역 중국집',
    crumbs: [['수락스트릿', '/'], ['수락산역 맛집', '/food/']],
    ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: '수락산역 맛집', itemListElement: [O, K, P].map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.full || s.name, url: abs(`/shop/${s.key}/`) })) },
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] }));
}
