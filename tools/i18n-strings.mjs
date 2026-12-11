/* 외국어 매장 안내에 들어가는 한국어 문장 모음 — build.mjs 와 translate.mjs 가 같이 쓴다.
   매장 자료(site-data.json)에 메뉴를 더하면 여기서 자동으로 번역 대상이 된다. */
export const LANGS = [
  { code: 'en', short: 'EN', html: 'en', og: 'en_US', label: 'English', name: 'English' },
  { code: 'zh', short: '中', html: 'zh-CN', og: 'zh_CN', label: '中文', name: 'Simplified Chinese' },
  { code: 'ja', short: '日', html: 'ja', og: 'ja_JP', label: '日本語', name: 'Japanese' },
];

/* 화면 고정 문구 */
export const UI = {
  menu: '메뉴', best: '대표', visit: '방문 안내', addr: '주소', way: '오는 길', hours: '영업시간',
  parking: '주차', tel: '전화', call: '전화하기', map: '길찾기', place: '네이버 지도 정보',
  story: '가게 이야기', others: '다른 가게', back: '매장 목록', korean: '주문할 때 보여 주세요 (한국어 이름)',
  note: '메뉴와 가격은 바뀔 수 있습니다. 방문 전에 확인해 주세요.',
  homeTitle: '수락산역 먹자골목의 세 가게',
  homeLead: '서울 지하철 7호선 수락산역 3번 출구에서 걸어서 갈 수 있는 중식, 돈카츠, 김밥 가게입니다. 수락산 등산 전후에 들러 보세요.',
  koreanSite: '한국어 사이트', guide: '외국인 방문객 안내',
  gameTitle: '세 가게가 나오는 웹게임',
  gameLead: '낮에는 장사하고 밤에는 좀비를 막는 무료 웹게임 「수락산 스트릿」입니다. 설치 없이 바로 열립니다. 게임 안의 글은 한국어입니다.',
  gamePlay: '게임 바로 하기',
};

const SHOP_FIELDS = ['cat', 'tagline', 'lead', 'addr', 'way', 'parking'];

export function sources(D) {
  const set = new Set(Object.values(UI));
  const add = v => { if (v && String(v).trim()) set.add(String(v).trim()); };
  for (const s of D.SHOPS) {
    SHOP_FIELDS.forEach(f => add(s[f]));
    s.story.split('\n').forEach(add);
    s.points.forEach(p => { add(p.h); add(p.d); });
    s.menu.forEach(m => { add(m.n); add(m.d); add(m.g); });
    s.hours.forEach(add);
    add(s.menuNote);
  }
  return [...set];
}
