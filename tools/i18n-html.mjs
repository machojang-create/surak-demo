/* 완성된 한국어 화면(HTML)을 외국어 화면으로 바꾼다.
   - 글만 바꾸고 태그·주소는 그대로 둔다. 문장 안의 태그는 <x1>…</x1> 자리표로 바꿔 번역한다.
   - lang 속성이 붙은 칸(한국어 원래 이름, 언어 단추, 날씨 번역 틀)은 건드리지 않는다.
   - 번역이 없는 문장은 한국어 그대로 두고 miss 에 적는다(tools/translate.mjs 가 채운다). */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const INLINE = new Set(['a', 'strong', 'em', 'b', 'i', 'br', 'small', 'sup', 'sub', 'mark', 'u', 'cite', 'q', 'span', 'code', 'time', 'wbr']);
const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
/* 번역해야 하는 화면 주소(/game/ 과 그림·파일은 그대로) */
export const LOCAL = /^\/(?:$|#|(?:shop|play|people|column|trail|food|weather)\/)/;

const TOKEN = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)(?:\s+[^\s"'=<>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*\s*(\/?)>|[^<]+|</g;

function parse(html) {
  const root = { tag: '#root', open: '', close: '', kids: [] };
  const stack = [root];
  for (const m of html.matchAll(TOKEN)) {
    const s = m[0], top = stack[stack.length - 1];
    if (s.startsWith('<!') || m[1]) top.kids.push({ raw: s });
    else if (m[2]) {
      const t = m[2].toLowerCase();
      let i = stack.length - 1;
      while (i > 0 && stack[i].tag !== t) i--;
      if (i > 0) { stack[i].close = s; stack.length = i; } else top.kids.push({ raw: s });
    } else if (m[3]) {
      const el = { tag: m[3].toLowerCase(), open: s, close: '', kids: [] };
      top.kids.push(el);
      if (!VOID.has(el.tag) && !m[4]) stack.push(el);
    } else top.kids.push({ text: s });
  }
  return root;
}
const out = n => n.raw ?? n.text ?? n.open + n.kids.map(out).join('') + n.close;

const dec = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const enc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (open, name) => { const m = open.match(new RegExp(`\\s${name}="([^"]*)"`)); return m ? m[1] : null; };
const setAttr = (open, name, v) => open.replace(new RegExp(`(\\s${name}=")[^"]*(")`), (_, a, b) => a + v + b);
const allInline = n => n.kids.every(k => !k.tag || (INLINE.has(k.tag) && allInline(k)));

export function localize(html, { code, htmlLang, base, t }) {
  const href = u => (u.startsWith('/') && !u.startsWith('//') && LOCAL.test(u)) ? `/${code}${u}` : u;
  const T = ko => t(ko.replace(/\s+/g, ' ').trim());
  const keepSpace = (raw, v) => raw.match(/^\s*/)[0] + v + raw.match(/\s*$/)[0];

  function attrs(el) {
    if (el.tag === 'a') { const h = attr(el.open, 'href'); if (h) el.open = setAttr(el.open, 'href', href(h)); }
    for (const a of ['alt', 'aria-label', 'title', 'placeholder']) {
      const v = attr(el.open, a);
      if (v && HANGUL.test(v)) el.open = setAttr(el.open, a, enc(T(dec(v))));
    }
    if (el.tag === 'meta') {
      const key = attr(el.open, 'name') || attr(el.open, 'property');
      const v = attr(el.open, 'content');
      if (v && HANGUL.test(v) && /^(description|og:title|og:description|og:site_name)$/.test(key || '')) el.open = setAttr(el.open, 'content', enc(T(dec(v))));
    }
  }

  /* 문장 안의 태그를 자리표로 바꾼다 */
  function unit(el) {
    const map = []; let n = 0;
    const src = kids => kids.map(k => {
      if (k.text != null) return k.text;
      if (k.raw != null) return '';
      if (/\slang="/.test(k.open) || VOID.has(k.tag) || !k.kids.length) { n++; map.push([`<x${n}/>`, out(k)]); return `<x${n}/>`; }
      attrs(k);
      const i = ++n; map.push([`<x${i}>`, k.open], [`</x${i}>`, k.close]);
      return `<x${i}>${src(k.kids)}</x${i}>`;
    }).join('');
    const raw = el.kids.map(k => k).length ? src(el.kids) : '';
    const key = raw.replace(/\s+/g, ' ').trim();
    let v = t(key).replace(/&(?!#?\w+;)/g, '&amp;').replace(/<(?!\/?x\d+\/?>)/g, '&lt;');
    for (const [ph, real] of map) v = v.split(ph).join(real);
    el.kids = [{ text: keepSpace(raw, v) }];
  }

  function jsonld(raw) {
    const m = raw.match(/^(<script type="application\/ld\+json">)([\s\S]*)(<\/script>)$/);
    if (!m) return raw;
    const walk = (v, k) => {
      if (Array.isArray(v)) return v.map(x => walk(x, k));
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([key]) => key !== 'keywords').map(([key, x]) => [key, walk(x, key)]));
      if (typeof v !== 'string') return v;
      if (k === 'inLanguage') return htmlLang;
      if (v.startsWith(base + '/')) return base + href(v.slice(base.length));
      return HANGUL.test(v) ? T(v) : v;
    };
    return m[1] + JSON.stringify(walk(JSON.parse(m[2]))).replace(/</g, '\\u003c') + m[3];
  }

  function walk(el) {
    if (el.tag !== '#root' && el.tag !== 'html') {
      if (/\slang="/.test(el.open)) return;
      attrs(el);
    }
    if (el.tag === 'svg') return;
    const direct = el.kids.some(k => k.text != null && HANGUL.test(k.text));
    if (direct && !['#root', 'html', 'head', 'body'].includes(el.tag) && allInline(el)) { unit(el); return; }
    for (const k of el.kids) {
      if (k.raw != null) k.raw = jsonld(k.raw);
      else if (k.text != null) { if (HANGUL.test(k.text)) k.text = keepSpace(k.text, enc(T(dec(k.text)))); }
      else walk(k);
    }
  }
  const root = parse(html);
  walk(root);
  return out(root);
}
