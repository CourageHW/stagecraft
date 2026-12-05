import { evaluateSceneAtTime } from '../core';
import type {
  AspectRatioPreset,
  BackgroundPresetId,
  CameraKeyframe,
  CursorKeyframe,
  DeviceFrameStyle,
  HookOverlayKind,
  SceneDocument,
  SpringPresetId,
  TemplateId,
} from '../core/types';
import { applySceneOperations, clamp } from './operations';
import type { DirectorResponse, SceneOperation } from './types';

type SpringPreset = Exclude<SpringPresetId, 'custom'>;
type NamedBackdrop = Exclude<BackgroundPresetId, 'custom'>;
type RecipeId = 'keynote' | 'reels' | 'readme';
type OverlayIntent = 'payment' | 'review' | 'notify' | 'search' | 'metric' | 'callout' | 'wipe';
type AddOverlayOp = Extract<SceneOperation, { type: 'add_overlay' }>;
interface Pt { x: number; y: number }

const HANGUL = /[가-힣]/;
const NUM = '(\\d+(?:\\.\\d+)?)';
const SEC = '(?:s|sec|secs|second|seconds)(?![a-z])';
const r = (src: string, flags = 'i') => new RegExp(src, flags);
const round = (v: number, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

/* ------------------------------------------------------------------ */
/* Text preparation                                                    */
/* ------------------------------------------------------------------ */

interface Prepared {
  /** lower-cased text with quoted strings replaced by ⟦n⟧ placeholders */
  text: string;
  quotes: string[];
}

function prepare(prompt: string): Prepared {
  const quotes: string[] = [];
  const hold = (q: string) => `⟦${quotes.push(q.trim()) - 1}⟧`;
  let text = prompt
    .replace(/[“”«»]/g, '"')
    .replace(/"([^"]{1,200})"/g, (_, q: string) => hold(q))
    .replace(/[「『]([^」』]{1,200})[」』]/g, (_, q: string) => hold(q))
    .replace(/‘([^’]{1,200})’/g, (_, q: string) => hold(q))
    .replace(/(^|[\s(:=])'([^'\n]{1,160})'(?=$|[\s,.;:!?)]|[가-힣])/g, (_, pre: string, q: string) => pre + hold(q));
  text = text
    .toLowerCase()
    .replace(/before\s*(?:and|&|\/|-|vs\.?)\s*after/g, 'before/after')
    .replace(/비포\s*(?:앤|and|&|\/)?\s*애프터/g, '비포/애프터')
    .replace(/\s+/g, ' ')
    .trim();
  return { text, quotes };
}

function splitClauses(text: string): string[] {
  return text
    .split(
      /[;\n]|,(?!\d)|\.(?=\s|$)|!|\?|\s+(?:and then|and|then|also|plus|with|after that|while)\s+|\s*(?:그리고|그 다음에?|그다음에?|다음으로|또한|및)\s*|(?<=[가-힣])(?:고|며|면서|한 ?뒤|한 ?다음|하고 ?나서)\s+/,
    )
    .map((c) => c?.trim())
    .filter((c): c is string => !!c && c.length > 0);
}

const quoteIn = (clause: string, quotes: string[]): string | undefined => {
  const m = clause.match(/⟦(\d+)⟧/);
  return m ? quotes[Number(m[1])] : undefined;
};
const firstIndex = (text: string, re: RegExp) => {
  const m = re.exec(text);
  return m ? m.index : -1;
};
/** Picks the option whose pattern appears earliest in the text. */
function earliest<T>(text: string, table: [RegExp, T][]): T | undefined {
  let best: { idx: number; value: T } | undefined;
  for (const [re, value] of table) {
    const idx = firstIndex(text, re);
    if (idx >= 0 && (!best || idx < best.idx)) best = { idx, value };
  }
  return best?.value;
}
/** Picks the first option in table order whose pattern matches (priority order). */
const firstMatch = <T,>(text: string, table: [RegExp, T][]) => table.find(([re]) => re.test(text))?.[1];

/* ------------------------------------------------------------------ */
/* Vocabulary                                                          */
/* ------------------------------------------------------------------ */

const ASPECT_TABLE: [RegExp, AspectRatioPreset][] = [
  [/\b9\s*[:x×/]\s*16\b|\breels?\b|릴스|\bshorts\b|쇼츠|tiktok|틱톡|\bvertical\b|\bportrait\b|세로/, '9:16'],
  [/\b16\s*[:x×/]\s*9\b|youtube|유튜브|\blandscape\b|가로\s*(?:형|화면|영상|비율|로)|와이드스크린|widescreen/, '16:9'],
  [/\b1\s*[:x×/]\s*1\b|\bsquare\b|정사각|instagram feed|인스타\s*피드/, '1:1'],
  [/readme|리드미|\b2\s*[:x×/]\s*1\b|github|깃허브|깃헙|배너|\bbanner\b/, 'readme'],
];

const FRAME_TABLE: [RegExp, DeviceFrameStyle][] = [
  [/frameless|no\s*(?:device\s*)?frame|without\s*(?:a\s*)?frame|프레임\s*(?:없|제거|빼|리스)|bare\s*screen/, 'none'],
  [/iphone|아이폰|휴대폰|핸드폰|스마트폰|phone\s*frame|mobile\s*frame/, 'iphone-pro'],
  [/\barc\b|아크|browser|브라우저|chrome|크롬|safari|사파리/, 'arc-browser'],
  [/floating\s*glass|\bglass\b(?!\s*reflection)|유리(?!\s*반사)|글래스|플로팅/, 'floating-glass'],
  [/macos|mac\s*os|\bmac\b|macbook|맥북|맥\s*(?:os|창|윈도|프레임)|\bwindow\s*frame\b/, 'macos-dark'],
];

const BACKDROP_TABLE: [RegExp, NamedBackdrop][] = [
  [/sunset|노을|선셋|석양/, 'sunset-ray'],
  [/obsidian|aurora|옵시디언|오로라/, 'obsidian-aurora'],
  [/editorial|에디토리얼|paper|종이|\bsand\b|샌드|모래|베이지|light\s*(?:mode|background|backdrop)|밝은\s*배경/, 'editorial-sand'],
  [/blueprint|블루프린트|청사진|그리드\s*배경|grid\s*(?:background|backdrop)/, 'blueprint-noir'],
  [/emerald|에메랄드|초록|녹색|\bgreen\b|carbon|카본/, 'emerald-carbon'],
  [/titanium|티타늄|\bmist\b|미스트|silver|실버|회색|\bgr[ae]y\b/, 'titanium-mist'],
  [/\bwarm\b|따뜻|따듯|웜\s*(?:톤|스튜디오)?/, 'warm-studio'],
];

const SPRING_TABLE: [RegExp, SpringPreset][] = [
  [/silky|smooth|부드럽|부드러|실키|매끄럽|매끈/, 'silky'],
  [/snappy|\bsnap\b|punchy|\bquick\b|빠르게|빠릿|빠르|쫀득|쫀쫀|스냅/, 'snappy'],
  [/bouncy|bounce|통통|탄성|바운스|탱탱|튕/, 'bouncy'],
  [/cinema|cinematic|시네마|영화\s*같|천천히|느리게|\bslow\b/, 'cinema'],
];

const TEMPLATE_TABLE: [RegExp, TemplateId][] = [
  [/keynote|키노트|glide|글라이드/, 'keynote-glide'],
  [/ios|revenue\s*hook|핀테크|fintech|매출\s*훅/, 'ios-revenue-hook'],
  [/search\s*opener|서치\s*오프너|검색\s*오프너|spotlight/, 'search-opener'],
  [/kinetic|키네틱|metrics?\s*template|지표\s*템플릿/, 'kinetic-metrics'],
  [/before\/after|비포\/애프터|wipe|와이프|비교/, 'before-after-wipe'],
];

const RECIPES: [RegExp, RecipeId][] = [
  [/viral|바이럴|(?:reels?|릴스|shorts|쇼츠|tiktok|틱톡).*(?:auto|자동|연출)|(?:auto[- ]?direct|자동\s*연출).*(?:reels?|릴스|shorts|쇼츠|tiktok|틱톡)/, 'reels'],
  [/readme.*(?:hero|히어로|최적화|optimi[sz])|(?:optimi[sz]e|최적화).*readme|github\s*hero|깃허브\s*히어로|리드미\s*히어로/, 'readme'],
  [/(?:auto[- ]?direct|자동\s*연출|오토\s*디렉).*(?:keynote|키노트)|(?:keynote|키노트).*(?:auto|자동|연출|tour|투어|style|스타일)|apple\s*keynote|애플\s*키노트/, 'keynote'],
];
const GENERIC_AUTO = /auto[- ]?direct|자동\s*연출|알아서\s*연출|오토\s*디렉/;

const RE = {
  template: /template|템플릿|\bpreset\b|프리셋/,
  zoomOut: /zoom[- ]?out|줌\s*아웃|축소|전체\s*(?:화면|보기)|wide\s*shot|와이드\s*샷|reset\s*(?:the\s*)?camera|원래\s*크기/,
  zoom: /zoom|줌|확대|클로즈업|close[- ]?up|punch[- ]?in|push[- ]?in|focus\s*on|포커스|크게\s*보|자세히|dolly/,
  tilt: /tilt|기울|\b3d\b|3d|perspective|원근|orbit|궤도|회전|rotate|\bangle\b|앵글|입체/,
  flat: /\bflat\b|정면|평평|straight\s*on|no\s*tilt|기울기\s*(?:없|제거|빼)/,
  click: /click|클릭|\btap\b|탭(?:하|해)|\bpress\b|누르|눌러/,
  overlayWord: /overlays?|오버레이|hooks?\b|훅|모든|\ball\b|전부|everything/,
  clear: /\b(?:clear|remove|delete|hide|drop|wipe out)\b|지워|지우|삭제|제거|없애|빼\s*줘|빼$|치워|숨겨/,
  title: /\btitle\b|제목|타이틀/,
  url: /(?:url|주소|도메인|domain)\s*(?:to|:|=|을|를|은|는)?\s*([\w.-]+\.[a-z]{2,}(?:\/[\w./-]*)?)|\b((?:[\w-]+\.)+(?:com|io|so|dev|app|ai|co|net|org|xyz|me|kr|tech|sh|gg|design)(?:\/[\w./-]*)?)\b/,
  strong: /강조|강하게|강렬|dramatic|extreme|크게|많이|확\s|hard|heavy|bold|tight|deep|깊게|더\s*가까이/,
  slight: /살짝|조금|약간|slight|subtle|gentle|a\s*bit|a\s*little|soft/,
};

const OVERLAY_RE: Record<OverlayIntent, RegExp> = {
  review: /review|리뷰|별점|평점|five[- ]star|\b5[- ]?stars?\b|5\s*점|★/,
  payment: /stripe|스트라이프|결제|payment|payout|정산|입금|\bsales?\s*(?:alert|notification)|매출\s*알림|구매\s*알림|\$\s?\d|₩\s?\d|\d\s*(?:원|달러)/,
  notify: /notification|notif\b|알림|\bpush\b|푸시|\btoast\b|토스트|배너\s*알림/,
  search: /spotlight|search\s*bar|\bsearch\b|검색|서치|typing|타이핑/,
  metric: /metric|counter|카운터|odometer|지표|\bkpi\b|수치|badge|배지|뱃지|[+\-]\s?\d[\d,.]*\s?%|\d+(?:\.\d+)?\s*[x×]\s*(?:faster|quicker|speed|boost|growth|more|lift)|\d+(?:\.\d+)?\s*배\s*(?:더\s*)?(?:빠|성장|향상|증가)/,
  callout: /callout|콜아웃|\bpill\b|\blabel\b|라벨|레이블|caption|자막|말풍선|문구|highlight|하이라이트|강조\s*(?:문구|라벨|텍스트)|\btag\b/,
  wipe: /before\/after|비포\/애프터|비포|애프터|전후\s*비교|\bwipe\b|와이프|laser|레이저|split\s*compare|비교\s*(?:슬라이드|와이프|화면)/,
};

const KIND_OF: Record<OverlayIntent, HookOverlayKind> = {
  payment: 'notification-card',
  review: 'notification-card',
  notify: 'notification-card',
  search: 'search-bar',
  metric: 'metric-badge',
  callout: 'callout-pill',
  wipe: 'wipe-compare',
};

const CORNER_REGIONS: [RegExp, Pt][] = [
  [/top[- ]?left|upper[- ]?left|좌측\s*상단|왼쪽\s*(?:상단|위)|좌상단|상단\s*(?:좌측|왼쪽)/, { x: 0.25, y: 0.25 }],
  [/top[- ]?right|upper[- ]?right|우측\s*상단|오른쪽\s*(?:상단|위)|우상단|상단\s*(?:우측|오른쪽)/, { x: 0.75, y: 0.25 }],
  [/bottom[- ]?left|lower[- ]?left|좌측\s*하단|왼쪽\s*(?:하단|아래)|좌하단|하단\s*(?:좌측|왼쪽)/, { x: 0.25, y: 0.75 }],
  [/bottom[- ]?right|lower[- ]?right|우측\s*하단|오른쪽\s*(?:하단|아래)|우하단|하단\s*(?:우측|오른쪽)/, { x: 0.75, y: 0.75 }],
];
const EDGE_REGIONS: [RegExp, Pt][] = [
  [/\btop\b|\bupper\b|상단|위쪽|맨\s*위/, { x: 0.5, y: 0.22 }],
  [/\bbottom\b|\blower\b|하단|아래쪽|맨\s*아래/, { x: 0.5, y: 0.78 }],
  [/\bleft\b|좌측|왼쪽/, { x: 0.25, y: 0.5 }],
  [/\bright\b|우측|오른쪽/, { x: 0.75, y: 0.5 }],
  [/\bcent(?:er|re)\b|\bmiddle\b|중앙|가운데|정중앙/, { x: 0.5, y: 0.5 }],
];
const SEMANTIC_REGIONS: [RegExp, Pt | 'button'][] = [
  [/button|버튼|\bcta\b|submit|제출|구매하기/, 'button'],
  [/chart|graph|차트|그래프|plot/, { x: 0.45, y: 0.5 }],
  [/sidebar|사이드바|side\s*menu|\bmenu\b|메뉴/, { x: 0.12, y: 0.5 }],
  [/header|헤더|\bnav(?:bar|igation)?\b|네비|toolbar|툴바/, { x: 0.5, y: 0.12 }],
  [/search\s*(?:box|field|input)|검색창/, { x: 0.5, y: 0.18 }],
  [/table|테이블|\b표\b|\blist\b|리스트|목록/, { x: 0.5, y: 0.72 }],
  [/\bkpi\b|metric|숫자|지표|stat/, { x: 0.28, y: 0.28 }],
  [/\bcard\b|카드/, { x: 0.3, y: 0.35 }],
  [/\bform\b|폼|input|입력/, { x: 0.5, y: 0.55 }],
];

/* ------------------------------------------------------------------ */
/* Value extractors                                                    */
/* ------------------------------------------------------------------ */

interface TimeInfo {
  at?: number;
  range?: [number, number];
  forSec?: number;
}

export function parseTimeInfo(clause: string): TimeInfo {
  const info: TimeInfo = {};
  const range =
    clause.match(r(`(?:from|between)\\s*${NUM}\\s*(?:${SEC})?\\s*(?:to|until|till|and|-|–|~)\\s*${NUM}\\s*(?:${SEC})?`)) ??
    clause.match(r(`${NUM}\\s*초?\\s*(?:부터|에서)\\s*${NUM}\\s*초\\s*(?:까지)?`)) ??
    clause.match(r(`${NUM}\\s*(?:${SEC}|초)?\\s*(?:-|–|~)\\s*${NUM}\\s*(?:${SEC}|초)`));
  if (range) {
    const a = parseFloat(range[1]), b = parseFloat(range[2]);
    info.range = a <= b ? [a, b] : [b, a];
    info.at = info.range[0];
  }
  const forMatch = clause.match(r(`\\bfor\\s*${NUM}\\s*${SEC}`)) ?? clause.match(r(`${NUM}\\s*초\\s*(?:동안|간)`));
  if (forMatch) info.forSec = parseFloat(forMatch[1]);
  if (info.at === undefined) {
    const at =
      clause.match(r(`(?:\\bat|@|\\baround|\\bby|\\bstarting(?:\\s*at)?|\\bafter)\\s*${NUM}\\s*(?:${SEC})?(?![\\d.]*\\s*[x×%])`)) ??
      clause.match(r(`${NUM}\\s*초\\s*(?:에|쯤|즈음|때|지점|경|부터|후|무렵)`)) ??
      (forMatch ? null : clause.match(r(`${NUM}\\s*(?:${SEC}|초)`)));
    if (at) info.at = parseFloat(at[1]);
  }
  return info;
}

function parseZoom(clause: string): number | undefined {
  const m = clause.match(/(\d+(?:\.\d+)?)\s*(?:x|×|배)(?![a-z가-힣]*\s*(?:faster|빠|성장|향상|증가|more))/i);
  if (m) return parseFloat(m[1]);
  const pct = clause.match(/(?:zoom|줌|확대)\D{0,8}?(\d{2,3})\s*%|(\d{2,3})\s*%\s*(?:zoom|줌|확대)/);
  if (pct) return parseFloat(pct[1] ?? pct[2]) / 100;
  return undefined;
}

function parseRegion(clause: string, doc: SceneDocument): Pt | undefined {
  const coords =
    clause.match(/\(\s*(0?\.\d+|[01](?:\.0+)?)\s*,\s*(0?\.\d+|[01](?:\.0+)?)\s*\)/) ??
    clause.match(/x\s*[=:]\s*(0?\.\d+|[01])\s*,?\s*y\s*[=:]\s*(0?\.\d+|[01])/);
  if (coords) return { x: parseFloat(coords[1]), y: parseFloat(coords[2]) };
  const corner = firstMatch(clause, CORNER_REGIONS);
  if (corner) return corner;
  const semantic = firstMatch(clause, SEMANTIC_REGIONS);
  if (semantic === 'button') {
    const click = doc.cursorTrack.find((k) => k.clicked);
    return click ? { x: click.x, y: click.y } : { x: 0.78, y: 0.8 };
  }
  if (semantic) return semantic;
  return earliest(clause, EDGE_REGIONS);
}

interface Money {
  text: string;
}
const CURRENCY: Record<string, { symbol: string; decimals: number }> = {
  $: { symbol: '$', decimals: 2 },
  '€': { symbol: '€', decimals: 2 },
  '£': { symbol: '£', decimals: 2 },
  '₩': { symbol: '₩', decimals: 0 },
  '¥': { symbol: '¥', decimals: 0 },
};
const MULT: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, 천: 1e3, 만: 1e4, 억: 1e8 };

export function parseMoney(clause: string): Money | undefined {
  let symbol: string | undefined, raw: string | undefined, mult: string | undefined;
  const pre = clause.match(/([$€£₩¥])\s?(\d[\d,]*(?:\.\d+)?)\s*(k|m|b|천|만|억)?(?![a-z])/i);
  if (pre) [, symbol, raw, mult] = pre;
  else {
    const post = clause.match(
      /(\d[\d,]*(?:\.\d+)?)\s*(천|만|억)?\s*(원|달러|dollars?|usd|krw|won|eur|euros?|유로|엔|yen|jpy|파운드|gbp)/i,
    );
    if (!post) return undefined;
    raw = post[1];
    mult = post[2];
    const unit = post[3].toLowerCase();
    symbol = /원|krw|won/.test(unit) ? '₩' : /유로|eur/.test(unit) ? '€' : /엔|yen|jpy/.test(unit) ? '¥' : /파운드|gbp/.test(unit) ? '£' : '$';
  }
  const base = parseFloat(raw!.replace(/,/g, ''));
  if (!Number.isFinite(base)) return undefined;
  const value = base * (mult ? MULT[mult.toLowerCase()] ?? 1 : 1);
  const cur = CURRENCY[symbol!] ?? CURRENCY.$;
  const text = cur.symbol + value.toLocaleString('en-US', { minimumFractionDigits: cur.decimals, maximumFractionDigits: cur.decimals });
  return { text };
}

interface MetricValue {
  value: number;
  prefix?: string;
  suffix?: string;
}

export function parseMetric(clause: string): MetricValue | undefined {
  const re = /([+\-]?)\s?([$₩€£]?)(\d[\d,]*(?:\.\d+)?)\s*(%|x|×|배|ms|k|m|b|만|억|천)?(?![a-z\d])/gi;
  const found: { m: MetricValue; score: number }[] = [];
  for (const match of clause.matchAll(re)) {
    const [whole, sign, cur, digits, unitRaw] = match;
    const after = clause.slice((match.index ?? 0) + whole.length);
    const before = clause.slice(Math.max(0, (match.index ?? 0) - 4), match.index ?? 0);
    if (/^\s*(?:s|sec|secs|seconds?|초|fps|프레임)(?![a-z])/i.test(after)) continue;
    if (/(?:at|@)\s*$/.test(before) || /⟦$/.test(before)) continue;
    const value = parseFloat(digits.replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    const unit = unitRaw?.toLowerCase();
    const suffix = unit === 'x' || unit === '×' || unit === '배' ? '×' : unit === 'k' || unit === 'm' || unit === 'b' ? unit.toUpperCase() : unit;
    const prefix = `${sign ?? ''}${cur ?? ''}` || undefined;
    found.push({ m: { value, prefix, suffix }, score: (prefix ? 1 : 0) + (suffix ? 2 : 0) });
  }
  if (!found.length) return undefined;
  return found.reduce((best, f) => (f.score > best.score ? f : best)).m;
}

/* ------------------------------------------------------------------ */
/* Director context                                                    */
/* ------------------------------------------------------------------ */

interface Explicit {
  aspect?: AspectRatioPreset;
  frame?: DeviceFrameStyle;
  backdrop?: NamedBackdrop;
  durationSec?: number;
  fps?: 30 | 60;
  spring?: SpringPreset;
}

class Ctx {
  readonly ko: boolean;
  readonly duration: number;
  private slot: number;
  constructor(readonly doc: SceneDocument, prompt: string, duration: number) {
    this.ko = HANGUL.test(prompt);
    this.duration = duration;
    this.slot = clamp(round(duration * 0.28, 1), 0.8, Math.max(0.8, duration - 1));
  }
  /** Picks an unused moment on the timeline for prompts that don't say when. */
  nextSlot(): number {
    const t = this.slot;
    this.slot = this.slot + 1.4 > this.duration - 0.6 ? 1 : round(this.slot + 1.4, 1);
    return t;
  }
  t(en: string, ko: string) {
    return this.ko ? ko : en;
  }
}

function detectExplicit(text: string, clauses: string[]): Explicit {
  const out: Explicit = {};
  out.aspect = earliest(text, ASPECT_TABLE);
  out.frame = firstMatch(text, FRAME_TABLE.slice(0, 1)) ?? earliest(text, FRAME_TABLE.slice(1));
  out.backdrop = firstMatch(text, BACKDROP_TABLE);
  // Spring words inside a camera clause tune that keyframe only; elsewhere they restyle every spring.
  const springClauses = clauses.filter((c) => !isCameraClause(c)).join(' | ');
  out.spring = earliest(springClauses, SPRING_TABLE);
  const fps = text.match(/(\d{2,3})\s*(?:fps|프레임|frames?\s*per)/);
  if (fps) out.fps = parseFloat(fps[1]) >= 45 ? 60 : 30;
  const explicitDuration =
    text.match(r(`${NUM}\\s*(?:${SEC}|초)\\s*(?:짜리|길이|분량|영상|long|video|clip|loop|total|duration)`)) ??
    text.match(r(`(?:duration|length|runtime)\\s*(?:to|of|=|:|is)?\\s*${NUM}\\s*(?:${SEC})?`)) ??
    text.match(r(`make\\s*it\\s*${NUM}\\s*${SEC}`)) ??
    text.match(r(`(?:길이|총|전체\\s*길이|영상\\s*길이)\\s*(?:를|을|은|는|이)?\\s*${NUM}\\s*초`)) ??
    text.match(r(`${NUM}\\s*-\\s*second\\s*(?:video|clip|loop)`));
  if (explicitDuration) out.durationSec = parseFloat(explicitDuration[1]);
  else {
    // A bare "6초" / "10s" in a clause with no other intent is a duration request.
    for (const c of clauses) {
      if (hasTimelineIntent(c)) continue;
      if (/(?:에|쯤|부터|까지|\bat\b|@|from|until)/.test(c)) continue;
      const bare = c.match(r(`(?:^|\\s)${NUM}\\s*(?:${SEC}|초)`));
      if (bare) {
        out.durationSec = parseFloat(bare[1]);
        break;
      }
    }
  }
  return out;
}

function overlayIntents(clause: string, hasCamera: boolean): OverlayIntent[] {
  const intents = (Object.keys(OVERLAY_RE) as OverlayIntent[]).filter((k) => OVERLAY_RE[k].test(clause));
  let out = intents;
  if (out.includes('payment') || out.includes('review')) out = out.filter((k) => k !== 'notify');
  if (out.includes('payment') && out.includes('review')) {
    out = /\$|₩|€|£|원|달러|stripe|결제|payout|정산|입금/.test(clause) ? out : out.filter((k) => k !== 'payment');
  }
  // "highlight the chart" is a camera move, not a callout.
  if (hasCamera && out.includes('callout') && !/callout|콜아웃|pill|label|라벨|caption|자막|문구/.test(clause)) {
    out = out.filter((k) => k !== 'callout');
  }
  // currency amounts inside a review / metric clause shouldn't spawn a payment card
  if (out.includes('metric') && out.includes('payment') && !/stripe|결제|payment|payout|정산|입금|알림|notification/.test(clause)) {
    out = out.filter((k) => k !== 'payment');
  }
  return out;
}

function isCameraClause(clause: string): boolean {
  return RE.zoom.test(clause) || RE.zoomOut.test(clause) || RE.flat.test(clause) ||
    (RE.tilt.test(clause) && !/3d\s*(?:zoom\s*)?tour/.test(clause));
}

function hasTimelineIntent(clause: string): boolean {
  return (
    RE.zoom.test(clause) || RE.zoomOut.test(clause) || RE.tilt.test(clause) || RE.click.test(clause) ||
    overlayIntents(clause, false).length > 0
  );
}

/* ------------------------------------------------------------------ */
/* Recipes                                                             */
/* ------------------------------------------------------------------ */

interface RecipeResult {
  ops: SceneOperation[];
  overlayKinds: HookOverlayKind[];
  consumedTiming: boolean;
  intro: string;
}

type CamStep = [number, number, number, number, number, number, number, SpringPreset];
type CurStep = [number, number, number, boolean?];

function storyboard(duration: number, cams: CamStep[], curs: CurStep[]) {
  const cameraTrack: Omit<CameraKeyframe, 'id'>[] = cams.map(([p, zoom, focusX, focusY, rx, ry, rz, spring]) => ({
    timeSec: round(p * duration),
    zoom,
    focusX,
    focusY,
    rotateXDeg: rx,
    rotateYDeg: ry,
    rotateZDeg: rz,
    spring: { preset: spring, stiffness: 0, damping: 0, mass: 1 },
  }));
  const cursorTrack: Omit<CursorKeyframe, 'id'>[] = curs.map(([p, x, y, clicked]) => ({
    timeSec: round(p * duration),
    x,
    y,
    clicked: !!clicked,
    visible: true,
    style: clicked ? 'hand' : 'pointer',
  }));
  return { cameraTrack, cursorTrack };
}

function hotspot(doc: SceneDocument): Pt {
  const click = doc.cursorTrack.find((k) => k.clicked);
  return click ? { x: clamp(click.x, 0.15, 0.85), y: clamp(click.y, 0.15, 0.85) } : { x: 0.45, y: 0.46 };
}

function buildRecipe(id: RecipeId, ctx: Ctx, ex: Explicit): RecipeResult {
  const ops: SceneOperation[] = [];
  const { doc } = ctx;
  const active = doc.slides.find((s) => s.id === doc.activeSlideId);
  const portrait = !!active && active.naturalHeight > active.naturalWidth;
  const hot = hotspot(doc);
  const push = (op: SceneOperation | false) => op && ops.push(op);

  if (id === 'keynote') {
    const d = clamp(ex.durationSec ?? 8, 3, 20);
    push({ type: 'set_timing', durationSec: d, fps: ex.fps ?? 60 });
    push(!ex.aspect && { type: 'set_aspect_ratio', aspectRatio: portrait ? '9:16' : '16:9' });
    push(!ex.frame && { type: 'set_device_frame', deviceFrame: portrait ? 'iphone-pro' : 'macos-dark' });
    push(!ex.backdrop && { type: 'set_backdrop', preset: 'obsidian-aurora' });
    push({ type: 'set_polish', shadowIntensity: 0.72, glassReflection: 0.32, motionBlur: 0.3 });
    const sb = storyboard(d, [
      [0, 1.0, 0.5, 0.5, 8, -14, -2, 'cinema'],
      [0.2, 1.08, 0.5, 0.48, 3, -7, -1, 'silky'],
      [0.4, 1.55, hot.x, hot.y, -3, 8, 1, 'silky'],
      [0.56, 1.55, hot.x, hot.y, -3, 8, 1, 'silky'],
      [0.78, 1.28, 0.7, 0.66, 5, 11, 1, 'silky'],
      [1, 1.0, 0.5, 0.5, 8, -14, -2, 'cinema'],
    ], [
      [0, 0.22, 0.72], [0.22, 0.36, 0.6], [0.33, hot.x, hot.y, true], [0.55, 0.6, 0.52],
      [0.74, 0.72, 0.68, true], [1, 0.22, 0.72],
    ]);
    push({
      type: 'apply_storyboard',
      ...sb,
      overlayTrack: [{
        kind: 'callout-pill', startSec: round(d * 0.36), endSec: round(d * 0.64),
        position: { x: 0.69, y: 0.8 }, title: ctx.t('Revenue up 18.6%', '매출 18.6% 상승'), icon: 'trend', accentColor: '#a7e4c5',
      }],
    });
    push(!!ex.spring && { type: 'set_all_springs', springPreset: ex.spring! });
    return {
      ops, overlayKinds: ['callout-pill'], consumedTiming: true,
      intro: ctx.t('Auto-directed an Apple Keynote–style 3D glide tour.', '애플 키노트 스타일 3D 글라이드 투어를 자동 연출했어요.'),
    };
  }

  if (id === 'reels') {
    const d = clamp(ex.durationSec ?? 7, 3, 20);
    push({ type: 'set_timing', durationSec: d, fps: ex.fps ?? 60 });
    push(!ex.aspect && { type: 'set_aspect_ratio', aspectRatio: '9:16' });
    push(!ex.frame && { type: 'set_device_frame', deviceFrame: portrait || active?.proceduralTheme === 'fintech-mobile' ? 'iphone-pro' : 'floating-glass' });
    push(!ex.backdrop && { type: 'set_backdrop', preset: 'sunset-ray' });
    push({ type: 'set_polish', shadowIntensity: 0.75, glassReflection: 0.35, motionBlur: 0.45 });
    const sb = storyboard(d, [
      [0, 0.98, 0.5, 0.5, -4, 16, 3, 'snappy'],
      [0.1, 1.25, 0.5, 0.42, 2, 4, 0, 'snappy'],
      [0.28, 1.95, hot.x, hot.y, -3, -6, -1, 'bouncy'],
      [0.48, 1.5, 0.62, 0.62, 4, 8, 1, 'snappy'],
      [0.68, 2.15, 0.5, 0.72, -2, -4, 0, 'bouncy'],
      [1, 0.98, 0.5, 0.5, -4, 16, 3, 'snappy'],
    ], [
      [0, 0.7, 0.78], [0.2, hot.x, hot.y + 0.08], [0.28, hot.x, hot.y, true], [0.6, 0.55, 0.7],
      [0.68, 0.5, 0.72, true], [1, 0.7, 0.78],
    ]);
    push({
      type: 'apply_storyboard',
      ...sb,
      overlayTrack: [
        {
          kind: 'notification-card', startSec: round(d * 0.13), endSec: round(d * 0.5), position: { x: 0.5, y: 0.13 },
          appName: 'Stripe', title: ctx.t('Payout received', '정산 입금'),
          subtitle: ctx.t('$2,480.00 arrived in your account.', '$2,480.00 입금 완료'), badgeText: ctx.t('now', '방금'),
          icon: 'stripe', accentColor: '#9384ff',
        },
        {
          kind: 'metric-badge', startSec: round(d * 0.52), endSec: round(d * 0.95), position: { x: 0.5, y: 0.8 },
          title: ctx.t('Revenue growth', '매출 성장'), subtitle: ctx.t('vs. last month', '지난달 대비'),
          metricValue: 340, metricPrefix: '+', metricSuffix: '%', comparisonRatio: 0.23, icon: 'trend', accentColor: '#fbbf24',
        },
      ],
    });
    push(!!ex.spring && { type: 'set_all_springs', springPreset: ex.spring! });
    return {
      ops, overlayKinds: ['notification-card', 'metric-badge'], consumedTiming: true,
      intro: ctx.t('Auto-directed a viral 9:16 Reels cut with punchy zooms and hooks.', '펀치감 있는 줌과 훅으로 9:16 바이럴 릴스를 자동 연출했어요.'),
    };
  }

  // readme hero: short, seamless, lightweight loop for animated SVG
  const d = clamp(ex.durationSec ?? 6, 3, 20);
  push({ type: 'set_timing', durationSec: d, fps: ex.fps ?? 30 });
  push(!ex.aspect && { type: 'set_aspect_ratio', aspectRatio: 'readme' });
  push(!ex.frame && doc.deviceFrame === 'iphone-pro' && { type: 'set_device_frame', deviceFrame: 'arc-browser' });
  push(!ex.backdrop && { type: 'set_backdrop', preset: 'obsidian-aurora', paddingRatio: 0.1 });
  push({ type: 'set_polish', motionBlur: 0.15, watermarkEnabled: false });
  push({
    type: 'apply_storyboard',
    ...storyboard(d, [
      [0, 1.0, 0.5, 0.5, 6, -11, -1.5, 'cinema'],
      [0.3, 1.32, hot.x, hot.y, -2, 6, 0.5, 'silky'],
      [0.62, 1.22, 0.62, 0.58, 2, 9, 1, 'silky'],
      [1, 1.0, 0.5, 0.5, 6, -11, -1.5, 'cinema'],
    ], [[0, 0.24, 0.7], [0.27, hot.x, hot.y, true], [0.62, 0.68, 0.62], [1, 0.24, 0.7]]),
  });
  push(!!ex.spring && { type: 'set_all_springs', springPreset: ex.spring! });
  return {
    ops, overlayKinds: [], consumedTiming: true,
    intro: ctx.t('Optimized a seamless 2:1 README hero loop (light for animated SVG).', '애니메이션 SVG에 가벼운 2:1 README 히어로 루프로 최적화했어요.'),
  };
}

/* ------------------------------------------------------------------ */
/* Clause compilers                                                    */
/* ------------------------------------------------------------------ */

function cameraOps(clause: string, ctx: Ctx, info: TimeInfo): SceneOperation[] {
  const zoomOut = RE.zoomOut.test(clause);
  const tilt = RE.tilt.test(clause) && !/3d\s*(?:zoom\s*)?tour/.test(clause);
  const flat = RE.flat.test(clause);
  const explicitZoom = parseZoom(clause);
  const wantsZoom = zoomOut || RE.zoom.test(clause) || explicitZoom !== undefined;
  if (!wantsZoom && !tilt && !flat) return [];
  const time = info.at ?? ctx.nextSlot();
  const region = parseRegion(clause, ctx.doc);
  const current = evaluateSceneAtTime(ctx.doc, clamp(time, 0, ctx.doc.durationSec)).camera;
  const strong = RE.strong.test(clause);
  let zoom: number;
  if (zoomOut) zoom = explicitZoom && explicitZoom <= 1.2 ? explicitZoom : 1;
  else if (explicitZoom !== undefined) zoom = explicitZoom;
  else if (wantsZoom) zoom = strong ? 2.2 : RE.slight.test(clause) ? 1.25 : 1.6;
  else zoom = Math.max(1.1, round(current.zoom, 2));
  const focus = zoomOut ? { x: 0.5, y: 0.5 } : region ?? (wantsZoom ? { x: 0.5, y: 0.5 } : { x: current.focusX, y: current.focusY });
  const op: Extract<SceneOperation, { type: 'add_camera_keyframe' }> = {
    type: 'add_camera_keyframe',
    timeSec: round(time),
    zoom: round(zoom),
    focusX: round(focus.x, 3),
    focusY: round(focus.y, 3),
  };
  if (flat) Object.assign(op, { rotateXDeg: 0, rotateYDeg: 0, rotateZDeg: 0 });
  else if (tilt) {
    const dir = /\bleft\b|왼쪽|좌측/.test(clause) ? 1 : -1;
    Object.assign(op, strong
      ? { rotateXDeg: 14, rotateYDeg: 22 * dir, rotateZDeg: 3 * dir }
      : { rotateXDeg: 8, rotateYDeg: 13 * dir, rotateZDeg: 2 * dir });
  } else if (wantsZoom) {
    Object.assign(op, { rotateXDeg: 0, rotateYDeg: 0, rotateZDeg: 0 });
  }
  const spring = earliest(clause, SPRING_TABLE);
  if (spring) op.springPreset = spring;
  return [op];
}

function clickOps(clause: string, ctx: Ctx, info: TimeInfo, cameraHandled: boolean): SceneOperation[] {
  const time = info.at ?? ctx.nextSlot();
  const region = parseRegion(clause, ctx.doc) ?? parseRegion('button', ctx.doc)!;
  const ops: SceneOperation[] = [{ type: 'add_cursor_click', timeSec: round(time), x: round(region.x, 3), y: round(region.y, 3), clicked: true, style: 'hand' }];
  if (!cameraHandled) {
    // Screen Studio-style auto-zoom: the camera lands on the target as the click happens.
    ops.push({
      type: 'add_camera_keyframe',
      timeSec: round(Math.max(0, time - 0.4)),
      zoom: 1.45,
      focusX: round(clamp(region.x, 0.05, 0.95), 3),
      focusY: round(clamp(region.y, 0.05, 0.95), 3),
      rotateXDeg: 0,
      rotateYDeg: 0,
      rotateZDeg: 0,
      springPreset: 'snappy',
    });
  }
  return ops;
}

const OVERLAY_DEFAULT_START: Record<HookOverlayKind, number> = {
  'notification-card': 1.2,
  'search-bar': 0.4,
  'metric-badge': 1.8,
  'callout-pill': 2.6,
  'wipe-compare': 1.0,
};
const OVERLAY_DEFAULT_LEN: Record<HookOverlayKind, number> = {
  'notification-card': 3.2,
  'search-bar': 3,
  'metric-badge': 4.5,
  'callout-pill': 2.6,
  'wipe-compare': 99,
};

function overlayOp(intent: OverlayIntent, clause: string, quote: string | undefined, ctx: Ctx, info: TimeInfo): AddOverlayOp {
  const kind = KIND_OF[intent];
  const d = ctx.duration;
  const start = clamp(info.range?.[0] ?? info.at ?? Math.min(OVERLAY_DEFAULT_START[kind], d * 0.3), 0, d - 0.3);
  const end = clamp(info.range?.[1] ?? start + (info.forSec ?? OVERLAY_DEFAULT_LEN[kind]), start + 0.3, kind === 'wipe-compare' ? d - 0.08 : d);
  const vertical = (ctx.doc.aspectRatio === '9:16');
  const edge = firstMatch(clause, CORNER_REGIONS) ?? earliest(clause, EDGE_REGIONS);
  const base = { type: 'add_overlay' as const, kind, startSec: round(start), endSec: round(end) };
  const pos = (x: number, y: number) => (edge ? { x: clamp(edge.x, 0.12, 0.88), y: clamp(edge.y, 0.1, 0.9) } : { x, y });

  switch (intent) {
    case 'payment': {
      const money = parseMoney(clause);
      const payout = /payout|정산|입금|deposit/.test(clause);
      const amt = money?.text ?? (ctx.ko ? '₩3,200,000' : '$2,480.00');
      return {
        ...base,
        position: pos(0.5, vertical ? 0.13 : 0.17),
        appName: 'Stripe',
        title: payout ? ctx.t('Payout received', '정산 입금') : ctx.t('Payment received', '새 결제 완료'),
        subtitle: quote ?? (payout ? ctx.t(`${amt} arrived in your account.`, `${amt} 입금 완료`) : ctx.t(`You received ${amt} from a new customer.`, `신규 고객 결제 ${amt}`)),
        badgeText: ctx.t('now', '방금'),
        icon: 'stripe',
        accentColor: '#9384ff',
      };
    }
    case 'review': {
      const stars = clamp(parseInt(clause.match(/(\d)\s*(?:-?\s*stars?|점)/)?.[1] ?? '5', 10), 1, 5);
      return {
        ...base,
        position: pos(0.5, vertical ? 0.13 : 0.17),
        appName: 'App Store',
        title: `${'★'.repeat(stars)} ${ctx.t(`New ${stars}-star review`, `새 ${stars}점 리뷰`)}`,
        subtitle: quote ? `“${quote}”` : ctx.t('“This replaced our entire launch-video workflow.”', '“런칭 영상 제작 시간이 10분의 1로 줄었어요.”'),
        badgeText: ctx.t('now', '방금'),
        icon: 'star',
        accentColor: '#facc15',
      };
    }
    case 'notify':
      return {
        ...base,
        position: pos(0.5, vertical ? 0.13 : 0.17),
        appName: ctx.t('Stagecraft', 'Stagecraft'),
        title: quote ?? ctx.t('New notification', '새 알림'),
        subtitle: ctx.t('Tap to view details.', '탭해서 자세히 보기'),
        badgeText: ctx.t('now', '방금'),
        icon: 'bell',
        accentColor: '#38bdf8',
      };
    case 'search': {
      const tail = clause.match(/(?:typing|for|검색어)\s*[:：]?\s*([^⟦]{3,80})$/)?.[1]?.trim();
      const query = quote ?? (tail && !/\d\s*(?:s|초)/.test(tail) ? tail : ctx.t('How do I turn screenshots into launch videos?', '스크린샷을 3D 런칭 영상으로 만드는 법'));
      return {
        ...base,
        position: pos(0.5, 0.45),
        title: ctx.t('Search', '검색'),
        typingQuery: query,
        icon: 'search',
        accentColor: '#e7c79e',
      };
    }
    case 'metric': {
      const zoomed = RE.zoom.test(clause) ? clause.replace(/(\d+(?:\.\d+)?)\s*(?:x|×|배)\s*(?:zoom|줌)/, '') : clause;
      const m = parseMetric(zoomed) ?? { value: 8, suffix: '×' };
      const faster = /fast|quick|speed|빠|속도|latency|지연/.test(clause);
      const title = quote ?? (faster ? ctx.t('Faster', '더 빠른 속도')
        : /revenue|매출|arr|mrr|sales/.test(clause) ? ctx.t('Revenue growth', '매출 성장')
        : /conversion|전환/.test(clause) ? ctx.t('Conversion lift', '전환율 상승')
        : /user|사용자|유저|signup|가입/.test(clause) ? ctx.t('Active users', '활성 사용자')
        : ctx.t('Key metric', '핵심 지표'));
      const ratio = m.suffix === '×' && m.value > 1 ? 1 / m.value : m.suffix === '%' && m.value > 0 ? 100 / (100 + m.value) : 0.3;
      return {
        ...base,
        position: pos(0.58, vertical ? 0.8 : 0.78),
        title,
        subtitle: faster ? ctx.t('vs. legacy', '기존 대비') : ctx.t('vs. last quarter', '지난 분기 대비'),
        metricValue: m.value,
        metricPrefix: m.prefix ?? '',
        metricSuffix: m.suffix === 'ms' ? ' ms' : m.suffix ?? '',
        comparisonRatio: round(clamp(ratio, 0.04, 0.9), 3),
        icon: faster ? 'bolt' : 'trend',
        accentColor: faster ? '#b1ee99' : '#fbbf24',
      };
    }
    case 'callout':
      return {
        ...base,
        position: pos(0.69, vertical ? 0.84 : 0.78),
        title: quote ?? ctx.t('Key insight', '핵심 포인트'),
        icon: /fast|빠|bolt/.test(clause) ? 'bolt' : /check|done|완료/.test(clause) ? 'check' : 'trend',
        accentColor: '#a7e4c5',
      };
    case 'wipe':
      return {
        ...base,
        position: { x: 0.5, y: 0.5 },
        title: quote ?? 'After',
        subtitle: 'Before',
        accentColor: '#a8ed91',
      };
  }
}

function polishOp(clause: string, quote: string | undefined): SceneOperation | null {
  const op: Extract<SceneOperation, { type: 'set_polish' }> = { type: 'set_polish' };
  const level = (re: RegExp): number | undefined => {
    const m = re.exec(clause);
    if (!m) return undefined;
    const around = clause.slice(Math.max(0, m.index - 14), m.index + m[0].length + 24);
    const pct = around.match(/(\d{1,3})\s*%/);
    if (pct) return clamp(parseFloat(pct[1]) / 100, 0, 1);
    if (/\b(?:off|none|no|remove|disable|without)\b|없|끄|꺼|제거|빼/.test(around)) return 0;
    if (/\b(?:less|softer|soft|subtle|lower|light)\b|약하|연하|줄|낮|살짝|조금/.test(around)) return 0.3;
    if (/\b(?:more|strong|stronger|heavy|deep|dramatic|max|boost)\b|진하|강하|강렬|키워|높|많이|크게/.test(around)) return 0.9;
    return 0.7;
  };
  const shadow = level(/shadow|그림자/);
  const reflection = level(/reflection|반사|glare|광택/);
  const blur = level(/motion\s*blur|모션\s*블러|블러|\bblur\b/);
  if (shadow !== undefined) op.shadowIntensity = shadow;
  if (reflection !== undefined) op.glassReflection = reflection;
  if (blur !== undefined) op.motionBlur = blur;
  const wm = /watermark|워터마크/.exec(clause);
  if (wm) {
    const around = clause.slice(Math.max(0, wm.index - 12), wm.index + 24);
    op.watermarkEnabled = !/\b(?:off|remove|no|hide|disable|without)\b|없|끄|꺼|제거|빼|숨/.test(around);
    if (op.watermarkEnabled && quote) op.watermarkText = quote;
  }
  return Object.keys(op).length > 1 ? op : null;
}

/* ------------------------------------------------------------------ */
/* Replies                                                             */
/* ------------------------------------------------------------------ */

function suggestionsFor(doc: SceneDocument, ko: boolean, skip: Set<string>): string[] {
  const has = (k: HookOverlayKind) => doc.overlayTrack.some((o) => o.kind === k);
  const pool: [string, boolean, string, string][] = [
    ['reels', doc.aspectRatio !== '9:16', 'Switch to 9:16 Reels with iPhone frame and sunset backdrop', '9:16 릴스로 바꾸고 아이폰 프레임에 노을 배경'],
    ['payment', !has('notification-card'), 'Add a Stripe $2,480 payout notification at 1.2s', '1.2초에 Stripe $2,480 정산 알림 추가'],
    ['zoom', true, 'Zoom 2x into top-right at 2s', '2초에 우측 상단 2배 줌인'],
    ['metric', !has('metric-badge'), 'Add a +340% faster metric badge', '+340% 더 빠른 지표 배지 추가'],
    ['search', !has('search-bar'), 'Add a Spotlight search bar typing "How to ship faster"', '"더 빠르게 출시하는 법" 검색바 타이핑 추가'],
    ['springs', doc.cameraTrack.some((k) => k.spring.preset !== 'bouncy'), 'Make every camera spring bouncy', '카메라 스프링 전부 통통 튀게'],
    ['tilt', true, 'Emphasize the 3D tilt at 4s', '4초에 3D 기울기 강조'],
    ['readme', doc.aspectRatio !== 'readme', 'Optimize as a README hero', 'README 히어로 최적화'],
    ['keynote', true, 'Auto-direct Apple Keynote style', '애플 키노트 자동 연출'],
  ];
  return pool.filter(([id, ok]) => ok && !skip.has(id)).slice(0, 3).map(([, , en, k]) => (ko ? k : en));
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

/**
 * Zero-key bilingual (English + Korean) choreography compiler.
 * Turns a natural-language direction into SceneOperation[] and applies them.
 */
export function runLocalDirector(doc: SceneDocument, prompt: string): DirectorResponse {
  const { text, quotes } = prepare(prompt ?? '');
  const clauses = splitClauses(text);
  const ex = detectExplicit(text, clauses);
  const recipeHit = firstMatch(text, RECIPES) ?? (GENERIC_AUTO.test(text)
    ? (ex.aspect ?? doc.aspectRatio) === '9:16' ? 'reels' : (ex.aspect ?? doc.aspectRatio) === 'readme' ? 'readme' : 'keynote'
    : undefined);
  const ops: SceneOperation[] = [];
  const touched = new Set<string>();

  // 1. Explicit template switch ("switch to the search opener template")
  let templateDuration: number | undefined;
  for (const c of clauses) {
    if (!RE.template.test(c)) continue;
    const templateId = firstMatch(c, TEMPLATE_TABLE);
    if (templateId) {
      ops.push({ type: 'switch_template', templateId, preserveMedia: !/fresh|새로|demo\s*screen|데모\s*화면/.test(c) });
      templateDuration = templateId === 'ios-revenue-hook' ? 7 : templateId === 'search-opener' ? 6 : 8;
      break;
    }
  }
  const baseDuration = ex.durationSec !== undefined ? clamp(ex.durationSec, 3, 20) : templateDuration ?? doc.durationSec;
  const ctx = new Ctx(doc, prompt ?? '', recipeHit ? clamp(ex.durationSec ?? (recipeHit === 'reels' ? 7 : recipeHit === 'readme' ? 6 : 8), 3, 20) : baseDuration);

  // 2. Auto-direct recipe
  let recipe: RecipeResult | undefined;
  if (recipeHit) {
    recipe = buildRecipe(recipeHit, ctx, ex);
    ops.push(...recipe.ops);
    touched.add(recipeHit);
  }

  // 3. Global scene settings
  if (ex.aspect) ops.push({ type: 'set_aspect_ratio', aspectRatio: ex.aspect });
  if (ex.frame) {
    const url = text.match(RE.url);
    ops.push({ type: 'set_device_frame', deviceFrame: ex.frame, ...(url ? { browserUrl: url[1] ?? url[2] } : {}) });
  } else {
    const url = text.match(RE.url);
    if (url && /url|주소|도메인|domain|browser|브라우저/.test(text)) {
      ops.push({ type: 'set_device_frame', deviceFrame: doc.deviceFrame === 'macos-dark' || doc.deviceFrame === 'arc-browser' ? doc.deviceFrame : 'arc-browser', browserUrl: url[1] ?? url[2] });
    }
  }
  const hexes = [...text.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/g)].map((m) => m[0]);
  if (ex.backdrop) {
    ops.push({ type: 'set_backdrop', preset: ex.backdrop, ...(hexes[0] && /배경|backdrop|background|\bbg\b/.test(text) ? { accentColor: hexes[0] } : {}) });
  } else if (hexes.length && /배경|backdrop|background|\bbg\b/.test(text)) {
    ops.push({ type: 'set_backdrop', preset: 'custom', primaryColor: hexes[0], ...(hexes[1] ? { secondaryColor: hexes[1] } : {}) });
  }
  if (!recipe?.consumedTiming && (ex.durationSec !== undefined || ex.fps !== undefined)) {
    ops.push({ type: 'set_timing', ...(ex.durationSec !== undefined ? { durationSec: ex.durationSec } : {}), ...(ex.fps ? { fps: ex.fps } : {}) });
  }

  // 4. Clause-level choreography
  const recipeRe = recipeHit ? RECIPES.find(([, id]) => id === recipeHit)?.[0] : undefined;
  for (const clause of clauses) {
    if (recipeRe?.test(clause) || (recipeHit && GENERIC_AUTO.test(clause))) continue;
    if (RE.template.test(clause) && firstMatch(clause, TEMPLATE_TABLE)) continue;
    const quote = quoteIn(clause, quotes);

    if (RE.title.test(clause) && quote) {
      ops.push({ type: 'set_title', title: quote });
      continue;
    }

    const isCamera = isCameraClause(clause)
      || (parseZoom(clause) !== undefined && parseRegion(clause, doc) !== undefined && !OVERLAY_RE.metric.test(clause));
    const intents = overlayIntents(clause, isCamera);
    const kindsHere = intents.map((i) => KIND_OF[i]);

    if (RE.clear.test(clause) && (RE.overlayWord.test(clause) || kindsHere.length)) {
      const uniqueKinds = [...new Set(kindsHere)];
      if (uniqueKinds.length === 1 && !/\ball\b|모든|전부|다\s*지|everything/.test(clause)) ops.push({ type: 'clear_overlays', kind: uniqueKinds[0] });
      else ops.push({ type: 'clear_overlays' });
      continue;
    }

    const polish = polishOp(clause, quote);
    if (polish) ops.push(polish);

    const info = parseTimeInfo(clause);
    const isClick = RE.click.test(clause);
    let cameraHandled = false;
    if (isCamera) {
      // click + zoom in one clause share the same moment; the camera leads the click slightly
      if (isClick && info.at === undefined) info.at = ctx.nextSlot();
      const cam = cameraOps(clause, ctx, info);
      if (cam.length) {
        if (isClick) (cam[0] as { timeSec: number }).timeSec = round(Math.max(0, info.at! - 0.3));
        ops.push(...cam);
        cameraHandled = true;
        touched.add(RE.tilt.test(clause) ? 'tilt' : 'zoom');
      }
    }
    if (isClick) ops.push(...clickOps(clause, ctx, info, cameraHandled));

    for (const intent of intents) {
      const kind = KIND_OF[intent];
      const specific = !!quote || (intent === 'payment' && !!parseMoney(clause)) || (intent === 'metric' && !!parseMetric(clause));
      if (recipe?.overlayKinds.includes(kind) && !specific) continue;
      if (isCamera && intent === 'metric' && !specific) continue;
      ops.push(overlayOp(intent, clause, intents.length === 1 || intent !== 'wipe' ? quote : undefined, ctx, info));
      touched.add(intent);
    }
  }

  if (ex.spring && !recipe) {
    ops.push({ type: 'set_all_springs', springPreset: ex.spring });
    touched.add('springs');
  }
  if (ex.aspect === '9:16') touched.add('reels');
  if (ex.aspect === 'readme') touched.add('readme');

  // 5. Image-to-Video & Living Photo FX intent detection (EN + KO)
  let videoMotionSuggestion: DirectorResponse['videoMotionSuggestion'];
  const disableLiving = /(리빙|스팀|김|광택|입자|living|steam|caustic|dust).{0,12}(꺼|끄|제거|없애|off|disable|remove)/i.test(text);
  const wantSteam = /커피|에스프레소|추출|크레마|스팀|따라지|김이|pour|espresso|crema|steam|brew/i.test(text);
  const wantCaustics = /광택|빛\s*반사|코스틱|메탈릭|caustic|shimmer|glint|metallic\s*light/i.test(text);
  const wantAmbient = /먼지|입자|빛\s*번짐|분위기\s*모션|living|cinema\s*dust|light\s*leak|ambient\s*motion/i.test(text);
  const wantVideoGen = /영상화|영상으로|동영상으로|움직이게|살아\s*움직|비디오\s*생성|image\s*to\s*video|i2v|animate\s+(this\s+)?(photo|image|still)|turn.{0,20}into\s+(a\s+)?video|bring.{0,18}to\s+life|generate\s+(a\s+)?video/i.test(text);

  if (disableLiving) {
    ops.push({ type: 'set_living_motion', kind: 'none', intensity: 0 });
  } else if (wantSteam || wantCaustics || wantAmbient || wantVideoGen) {
    const livingKind = wantSteam
      ? 'steam-pour'
      : wantCaustics
        ? 'studio-caustics'
        : wantAmbient
          ? 'ambient-cinematic'
          : /espresso|coffee|커피|에스프레소/i.test(doc.title)
            ? 'steam-pour'
            : 'studio-caustics';
    ops.push({ type: 'set_living_motion', kind: livingKind, intensity: 0.85 });
    if (wantVideoGen || wantSteam) {
      videoMotionSuggestion = { prompt, livingKind };
    }
  }

  const result = applySceneOperations(doc, ops);
  const ko = ctx.ko;
  const labels = result.appliedLabels;
  let reply: string;
  if (!labels.length) {
    reply = ko
      ? '요청에서 적용할 연출을 찾지 못했어요. 화면 비율, 프레임, 배경, 줌/클릭 타이밍, 알림·검색·지표 오버레이를 말씀해 주세요.'
      : "I couldn't map that to a concrete scene change yet. Try naming an aspect ratio, frame, backdrop, a timed zoom/click, or a hook overlay.";
  } else {
    const head = recipe?.intro ?? (ko ? `${labels.length}가지 연출을 적용했어요.` : `Applied ${labels.length} change${labels.length > 1 ? 's' : ''}.`);
    const list = labels.slice(0, 5).join(' · ') + (labels.length > 5 ? (ko ? ` 외 ${labels.length - 5}개` : ` +${labels.length - 5} more`) : '');
    reply = `${head} ${list}`;
    if (result.warnings.length) reply += ko ? ` (참고: ${result.warnings[0]})` : ` (Note: ${result.warnings[0]})`;
  }
  return {
    doc: result.doc,
    operations: ops,
    appliedLabels: labels,
    reply,
    suggestions: suggestionsFor(result.doc, ko, touched),
    providerUsed: 'local',
    usedVision: false,
    ...(videoMotionSuggestion ? { videoMotionSuggestion } : {}),
  };
}

/** Internal helpers exposed for the BYOK director & tests. */
export const __localInternals = { prepare, splitClauses, parseTimeInfo, parseZoom, parseMoney, parseMetric };
