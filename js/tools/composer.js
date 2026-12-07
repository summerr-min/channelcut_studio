// 02 상품 사진과 문구를 합성해 PC·모바일·피드용 배너를 그린다.
import { makeCanvas, hasAlpha, roundRect } from '../core/image.js';
import { canvasToBlob, saveBlob, saveZip } from '../core/download.js';
import { fromHex, hex, fixContrast, WHITE } from '../core/color.js';

const SANS =
  '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", sans-serif';
const SERIF = '"Instrument Serif", "Times New Roman", serif';
const CAN_TRACK =
  typeof CanvasRenderingContext2D !== 'undefined' &&
  'letterSpacing' in CanvasRenderingContext2D.prototype;

const SIZES = [
  { id: 'pc', name: 'PC 기획전 배너', w: 1920, h: 720 },
  { id: 'mo', name: '모바일 메인 배너', w: 1080, h: 1350 },
  { id: 'sq', name: '정사각 피드', w: 1080, h: 1080 },
];
const MOODS = [
  {
    id: 'linen',
    name: '크림 리넨',
    bg: '#f2ebe0',
    panel: '#e6d9c7',
    ink: '#2a2622',
    sub: '#6b6158',
    accent: '#a4552f',
  },
  {
    id: 'sage',
    name: '세이지',
    bg: '#e5e9df',
    panel: '#d2dacb',
    ink: '#22302a',
    sub: '#54615a',
    accent: '#4c6a54',
  },
  {
    id: 'blush',
    name: '블러시',
    bg: '#f6e6e0',
    panel: '#ecd1c7',
    ink: '#3a2420',
    sub: '#76574f',
    accent: '#b0434e',
  },
  {
    id: 'night',
    name: '미드나잇',
    bg: '#1f232c',
    panel: '#2b313d',
    ink: '#f4eee6',
    sub: '#b9b2a8',
    accent: '#d9a866',
  },
];
const LAYOUTS = {
  float: { name: '플로팅', desc: '바닥 그림자 위 상품 배치', alpha: true },
  arch: { name: '아치 무대', desc: '아치 배경 안 상품 배치', alpha: true },
  split: {
    name: '스플릿',
    desc: '이미지·문구 2분할',
    alpha: true,
    opaque: true,
  },
  frame: {
    name: '에디토리얼 프레임',
    desc: '오프셋 라인 액자 구성',
    opaque: true,
  },
  full: {
    name: '풀블리드',
    desc: '전면 이미지 + 그라데이션 문구',
    opaque: true,
  },
};

const PANEL = `
  <div class="mode-note" data-ref="mode"></div>
  <div class="panel-block">
    <h3>배치</h3>
    <div class="layout-list" data-ref="layouts" role="radiogroup" aria-label="배치"></div>
  </div>
  <div class="panel-block">
    <h3>무드</h3>
    <div class="moods" data-ref="moods" role="radiogroup" aria-label="무드"></div>
  </div>
  <div class="panel-block">
    <h3>문구</h3>
    <label class="label" for="cp-eyebrow">영문 머리말</label>
    <input type="text" id="cp-eyebrow" data-ref="eyebrow" maxlength="28" value="Winter Innerwear Edit">
    <label class="label" for="cp-title">큰 제목 <small>Enter로 줄바꿈</small></label>
    <textarea id="cp-title" data-ref="title" rows="2" maxlength="40">가볍게 감싸는
겨울 이너웨어</textarea>
    <label class="label" for="cp-sub">보조 문구</label>
    <input type="text" id="cp-sub" data-ref="sub" maxlength="36" value="12.10 – 12.15 · 단 6일, 최대 30% 할인">
    <label class="label" for="cp-cta">버튼 문구</label>
    <input type="text" id="cp-cta" data-ref="cta" maxlength="14" value="지금 보러 가기">
  </div>
  <div class="panel-block">
    <h3>뱃지</h3>
    <div class="seg" role="radiogroup" aria-label="뱃지 모양">
      <label><input type="radio" name="cp-badge" value="pill" checked><span>필 태그</span></label>
      <label><input type="radio" name="cp-badge" value="stamp"><span>라인 스탬프</span></label>
      <label><input type="radio" name="cp-badge" value="tag"><span>라인 태그</span></label>
      <label><input type="radio" name="cp-badge" value="none"><span>없음</span></label>
    </div>
    <div class="row">
      <label class="label" for="cp-big">큰 글자</label>
      <input type="text" id="cp-big" data-ref="big" maxlength="6" value="30%">
      <label class="label" for="cp-small">작은 글자</label>
      <input type="text" id="cp-small" data-ref="small" maxlength="10" value="OFF">
    </div>
  </div>`;

let ctx,
  ref,
  out,
  unsub,
  timer,
  zipBtn,
  ticket = 0;
let layout = 'split',
  mood = 'linen',
  alpha = null;
const boxCache = new WeakMap();

function mount(c) {
  ctx = c;
  ctx.panel.innerHTML = PANEL;
  ref = {};
  ctx.panel.querySelectorAll('[data-ref]').forEach((el) => {
    ref[el.dataset.ref] = el;
  });
  const r = ctx.results.show('배너 결과 · 3가지 크기');
  out = r.body;
  r.tools.innerHTML =
    '<span class="hint">PC · 모바일 · 피드 3종 동시 생성</span><button type="button" class="solid-btn" data-zip>전체 ZIP 저장</button>';
  zipBtn = r.tools.querySelector('[data-zip]');
  zipBtn.addEventListener('click', downloadZip);

  renderMoods();
  ['eyebrow', 'title', 'sub', 'cta', 'big', 'small'].forEach((k) =>
    ref[k].addEventListener('input', render),
  );
  ctx.panel
    .querySelectorAll('input[name="cp-badge"]')
    .forEach((el) => el.addEventListener('change', render));
  unsub = ctx.subscribe(onSource);
  onSource();
}

function unmount() {
  unsub?.();
  clearTimeout(timer);
  ref = null;
}

function onSource() {
  const src = ctx.state.source;
  if (!src || !ref) return;
  const was = alpha;
  alpha = hasAlpha(src);
  const ok = (id) => (alpha ? LAYOUTS[id].alpha : LAYOUTS[id].opaque);
  // 투명 여부가 바뀌거나 현재 배치를 쓸 수 없으면 기본 배치를 선택한다.
  if (was !== alpha || !ok(layout)) layout = alpha ? 'float' : 'split';
  ref.mode.innerHTML = alpha
    ? '<b>투명 누끼 이미지</b> 플로팅·아치 배치를 추천합니다. 불투명 사각 사진은 스플릿·프레임 배치를 추천합니다.'
    : '<b>불투명 사각 사진</b> 스플릿·프레임 배치를 추천합니다. 투명 누끼 이미지는 플로팅 배치를 자동으로 추천합니다.';
  ref.mode.dataset.kind = alpha ? 'alpha' : 'opaque';
  renderLayouts();
  render();
}

function renderLayouts() {
  ref.layouts.innerHTML = Object.entries(LAYOUTS)
    .filter(([, l]) => (alpha ? l.alpha : l.opaque))
    .map(
      ([
        id,
        l,
      ]) => `<label class="layout-opt"><input type="radio" name="cp-layout" value="${id}" ${id === layout ? 'checked' : ''}>
      <span>${schematic(id)}<b>${l.name}</b><small>${l.desc}</small></span></label>`,
    )
    .join('');
  ref.layouts.querySelectorAll('input').forEach((el) =>
    el.addEventListener('change', () => {
      layout = el.value;
      render();
    }),
  );
}

// 배치 버튼 안의 작은 도식
function schematic(id) {
  const p = {
    float:
      '<rect x="2" y="16" width="36" height="8" fill="currentColor" opacity=".12"/><rect x="4" y="7" width="12" height="2" rx="1"/><rect x="4" y="11" width="9" height="2" rx="1" opacity=".5"/><rect x="24" y="4" width="9" height="13" rx="3" opacity=".7"/><ellipse cx="28.5" cy="18" rx="6" ry="1.2" opacity=".3"/>',
    arch: '<rect x="4" y="7" width="12" height="2" rx="1"/><rect x="4" y="11" width="9" height="2" rx="1" opacity=".5"/><path d="M22 23V11a6.5 6.5 0 0 1 13 0v12Z" fill="currentColor" opacity=".15"/><rect x="25" y="9" width="7" height="12" rx="2.5" opacity=".7"/>',
    split:
      '<rect x="20" y="1" width="19" height="22" fill="currentColor" opacity=".55"/><rect x="4" y="8" width="11" height="2" rx="1"/><rect x="4" y="12" width="8" height="2" rx="1" opacity=".5"/>',
    frame:
      '<rect x="23" y="6" width="13" height="15" fill="none" stroke="currentColor" opacity=".5"/><rect x="21" y="3" width="13" height="15" fill="currentColor" opacity=".55"/><rect x="4" y="8" width="11" height="2" rx="1"/><rect x="4" y="12" width="8" height="2" rx="1" opacity=".5"/>',
    full: '<rect x="1" y="1" width="38" height="22" fill="currentColor" opacity=".45"/><rect x="1" y="1" width="20" height="22" fill="#fff" opacity=".55"/><rect x="4" y="8" width="11" height="2" rx="1"/><rect x="4" y="12" width="8" height="2" rx="1" opacity=".5"/>',
  }[id];
  return `<svg viewBox="0 0 40 24" aria-hidden="true" fill="currentColor"><rect x=".5" y=".5" width="39" height="23" rx="2" fill="none" stroke="currentColor" opacity=".25"/>${p}</svg>`;
}

function renderMoods() {
  ref.moods.innerHTML = MOODS.map(
    (
      m,
    ) => `<label class="mood"><input type="radio" name="cp-mood" value="${m.id}" ${m.id === mood ? 'checked' : ''}>
    <span><i style="background:${m.bg}"></i><i style="background:${m.panel}"></i><i style="background:${m.accent}"></i>${m.name}</span></label>`,
  ).join('');
  ref.moods.querySelectorAll('input').forEach((el) =>
    el.addEventListener('change', () => {
      mood = el.value;
      render();
    }),
  );
}

/* ---------- 설정 ---------- */
function opts() {
  const m = MOODS.find((x) => x.id === mood);
  const bg = fromHex(m.bg);
  return {
    m,
    // 머리말·뱃지 글자가 바탕에서 읽히도록 포인트 색 밝기를 4.5:1에 맞춤
    accentText: hex(fixContrast(fromHex(m.accent), bg)),
    accentFill: hex(fixContrast(fromHex(m.accent), WHITE)),
    eyebrow: ref.eyebrow.value.trim(),
    title: ref.title.value.replace(/\r/g, '').trim(),
    sub: ref.sub.value.trim(),
    cta: ref.cta.value.trim(),
    badge: ctx.panel.querySelector('input[name="cp-badge"]:checked').value,
    big: ref.big.value.trim(),
    small: ref.small.value.trim(),
  };
}

/* ---------- 글자 ---------- */
// Canvas에 기본 글꼴로 그려지는 것을 피하려고 문구에 쓰는 웹폰트를 먼저 불러온다.
async function fontsReady(o) {
  const ko = [o.title, o.sub, o.cta, o.big, o.small].join('') || '가';
  await Promise.all([
    document.fonts.load(`800 64px ${SANS}`, ko),
    document.fonts.load(`500 64px ${SANS}`, ko),
    document.fonts.load(`italic 64px ${SERIF}`, o.eyebrow || 'A'),
  ]).catch(() => {});
  await document.fonts.ready;
}

function font(g, weight, size, family = SANS, style = '') {
  g.font = `${style} ${weight} ${Math.round(size)}px ${family}`.trim();
}
function track(g, px) {
  if (CAN_TRACK) g.letterSpacing = `${px.toFixed(2)}px`;
}

function wrap(g, text, maxW) {
  const lines = [];
  text.split('\n').forEach((para) => {
    const words = para.split(' ');
    let line = '';
    words.forEach((w) => {
      const test = line ? `${line} ${w}` : w;
      if (g.measureText(test).width <= maxW || !line) line = test;
      else {
        lines.push(line);
        line = w;
      }
    });
    // 한 단어가 너무 길면 글자 단위로 자름
    while (g.measureText(line).width > maxW && line.length > 1) {
      let i = line.length - 1;
      while (i > 1 && g.measureText(line.slice(0, i)).width > maxW) i--;
      lines.push(line.slice(0, i));
      line = line.slice(i);
    }
    lines.push(line);
  });
  return lines;
}

// 머리말 → 큰 제목 → 보조 문구 → 버튼 순서로 위계를 잡아 상자 안에 세로 가운데 정렬
function textBlock(g, box, o, { align = 'left', ink, sub } = {}) {
  ink = ink || o.m.ink;
  sub = sub || o.m.sub;
  let hs = Math.min(box.h * 0.2, box.w * 0.13);
  let lines, total, es, ss, cs;
  for (let i = 0; i < 30; i++) {
    es = hs * 0.5;
    ss = Math.max(hs * 0.34, 14);
    cs = Math.max(hs * 0.32, 13);
    font(g, 800, hs);
    track(g, -hs * 0.03);
    lines = o.title ? wrap(g, o.title, box.w) : [];
    total =
      (o.eyebrow ? es * 1.5 : 0) +
      lines.length * hs * 1.18 +
      (o.sub ? ss * 2.1 : 0) +
      (o.cta ? cs * 3 : 0);
    const widest = Math.max(0, ...lines.map((l) => g.measureText(l).width));
    if (total <= box.h * 0.92 && widest <= box.w && lines.length <= 3) break;
    hs *= 0.93;
  }
  const x = align === 'center' ? box.x + box.w / 2 : box.x;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  let y = box.y + (box.h - total) / 2;
  if (o.eyebrow) {
    font(g, 400, es, SERIF, 'italic');
    track(g, 0);
    g.fillStyle = o.accentText;
    y += es;
    g.fillText(o.eyebrow, x, y);
    y += es * 0.5;
  }
  font(g, 800, hs);
  track(g, -hs * 0.03);
  g.fillStyle = ink;
  lines.forEach((l) => {
    y += hs * 1.18;
    g.fillText(l, x, y - hs * 0.18);
  });
  if (o.sub) {
    font(g, 500, ss);
    track(g, -ss * 0.01);
    g.fillStyle = sub;
    y += ss * 1.7;
    g.fillText(o.sub, x, y, box.w);
    y += ss * 0.4;
  }
  if (o.cta) {
    font(g, 700, cs);
    track(g, 0);
    const label = `${o.cta}  →`;
    const w = g.measureText(label).width;
    y += cs * 2;
    g.fillStyle = ink;
    g.fillText(label, x, y);
    const lx = align === 'center' ? x - w / 2 : x;
    g.fillRect(lx, y + cs * 0.45, w, Math.max(2, cs * 0.08));
  }
  track(g, 0);
}

/* ---------- 상품·사진 ---------- */
// 투명 누끼의 실제 상품 영역(작게 줄여 빠르게 계산)
function alphaBox(src) {
  if (boxCache.has(src)) return boxCache.get(src);
  const k = Math.min(1, 256 / Math.max(src.width, src.height));
  const c = makeCanvas(src.width * k, src.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width,
    y0 = c.height,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 20) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  const box =
    x1 < 0
      ? { x: 0, y: 0, w: src.width, h: src.height }
      : { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
  boxCache.set(src, box);
  return box;
}

function cover(g, src, x, y, w, h) {
  const s = Math.max(w / src.width, h / src.height);
  const sw = w / s,
    sh = h / s;
  g.drawImage(
    src,
    (src.width - sw) / 2,
    (src.height - sh) / 2,
    sw,
    sh,
    x,
    y,
    w,
    h,
  );
}

// 누끼 상품을 영역 안에 맞추고 바닥에 붙임 + 접지 그림자
function product(g, src, area, { shadow = 0.5 } = {}) {
  const b = alphaBox(src);
  const s = Math.min(area.w / b.w, area.h / b.h);
  const w = b.w * s,
    h = b.h * s;
  const x = area.x + (area.w - w) / 2,
    y = area.y + area.h - h;
  if (shadow) {
    const rx = w * 0.46,
      ry = Math.max(6, w * 0.05);
    g.save();
    g.translate(x + w / 2, y + h - ry * 0.2);
    g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, `rgba(30,22,16,${0.42 * shadow})`);
    gr.addColorStop(0.6, `rgba(30,22,16,${0.14 * shadow})`);
    gr.addColorStop(1, 'rgba(30,22,16,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.drawImage(src, b.x, b.y, b.w, b.h, x, y, w, h);
  return { x, y, w, h };
}

/* ---------- 뱃지 ---------- */
function badge(g, cx, cy, size, o) {
  if (o.badge === 'none' || !o.big) return;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (o.badge === 'pill') {
    const fs = size * 0.26,
      ss = size * 0.15;
    font(g, 800, fs);
    track(g, -fs * 0.02);
    const bw = g.measureText(o.big).width;
    font(g, 700, ss);
    track(g, ss * 0.12);
    const sw = o.small ? g.measureText(o.small).width + ss * 0.5 : 0;
    const h = size * 0.46,
      w = bw + sw + h * 0.9;
    g.fillStyle = o.accentFill;
    roundRect(g, cx - w / 2, cy - h / 2, w, h, h / 2);
    g.fill();
    g.fillStyle = '#fff';
    const left = cx - w / 2 + h * 0.45;
    g.textAlign = 'left';
    font(g, 800, fs);
    track(g, -fs * 0.02);
    g.fillText(o.big, left, cy + fs * 0.04);
    if (o.small) {
      font(g, 700, ss);
      track(g, ss * 0.12);
      g.fillText(o.small, left + bw + ss * 0.5, cy + ss * 0.08);
    }
  } else if (o.badge === 'stamp') {
    const r = size / 2;
    g.translate(cx, cy);
    g.rotate(-0.16);
    g.fillStyle = o.m.bg;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = o.accentText;
    g.lineWidth = Math.max(2, size * 0.02);
    g.stroke();
    g.setLineDash([size * 0.02, size * 0.025]);
    g.lineWidth = Math.max(1, size * 0.008);
    g.beginPath();
    g.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = o.accentText;
    font(g, 800, size * 0.3);
    track(g, -size * 0.008);
    g.fillText(o.big, 0, o.small ? -size * 0.04 : 0, r * 1.5);
    if (o.small) {
      font(g, 700, size * 0.1);
      track(g, size * 0.025);
      g.fillText(o.small, 0, size * 0.18, r * 1.4);
    }
  } else {
    const fs = size * 0.2;
    font(g, 700, fs);
    track(g, fs * 0.04);
    const label = o.small ? `${o.big} ${o.small}` : o.big;
    const tw = g.measureText(label).width;
    const h = size * 0.4,
      w = tw + h * 1.4;
    const x = cx - w / 2,
      y = cy - h / 2;
    g.fillStyle = o.m.bg;
    roundRect(g, x, y, w, h, h / 2);
    g.fill();
    g.strokeStyle = o.accentText;
    g.lineWidth = Math.max(1.5, size * 0.012);
    roundRect(g, x, y, w, h, h / 2);
    g.stroke();
    g.fillStyle = o.accentText;
    g.beginPath();
    g.arc(x + h * 0.5, cy, h * 0.1, 0, Math.PI * 2);
    g.fill();
    g.textAlign = 'left';
    g.fillText(label, x + h * 0.8, cy + fs * 0.05);
  }
  g.restore();
}

/* ---------- 배치 ---------- */
function draw(W, H, o) {
  const src = ctx.state.source;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const wide = W / H > 1.25;
  const m = Math.round(Math.min(W, H) * 0.075);
  const bs = Math.min(W, H) * (wide ? 0.24 : 0.2); // 뱃지 크기
  g.fillStyle = o.m.bg;
  g.fillRect(0, 0, W, H);

  if (layout === 'float') {
    const floorY = wide ? H * 0.74 : H * 0.84;
    g.fillStyle = o.m.panel;
    g.fillRect(0, floorY, W, H - floorY);
    const area = wide
      ? { x: W * 0.5, y: m, w: W * 0.44, h: floorY + (H - floorY) * 0.35 - m }
      : {
          x: m,
          y: H * 0.37,
          w: W - m * 2,
          h: floorY + (H - floorY) * 0.3 - H * 0.37,
        };
    const glow = g.createRadialGradient(
      area.x + area.w / 2,
      area.y + area.h * 0.55,
      0,
      area.x + area.w / 2,
      area.y + area.h * 0.55,
      Math.max(area.w, area.h) * 0.7,
    );
    glow.addColorStop(0, 'rgba(255,255,255,.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    const p = product(g, src, area, { shadow: 0.7 });
    textBlock(
      g,
      wide
        ? { x: m * 1.3, y: m, w: W * 0.4, h: H - m * 2 }
        : { x: m, y: m * 0.9, w: W - m * 2, h: H * 0.33 - m * 0.5 },
      o,
      { align: wide ? 'left' : 'center' },
    );
    badge(g, p.x + p.w - bs * 0.2, p.y + bs * 0.35, bs, o);
  } else if (layout === 'arch') {
    const aw = wide ? Math.min(W * 0.3, H * 0.66) : W * 0.6;
    const ah = wide ? H - m * 1.6 : H * 0.58;
    const ax = wide ? W * 0.7 - aw / 2 : (W - aw) / 2;
    const ay = wide ? m * 1.1 : H - ah - m * 0.9;
    const archPath = (inset = 0) => {
      const r = aw / 2 - inset;
      g.beginPath();
      g.moveTo(ax + inset, ay + ah);
      g.lineTo(ax + inset, ay + r + inset);
      g.arc(ax + aw / 2, ay + r + inset, r, Math.PI, 0);
      g.lineTo(ax + aw - inset, ay + ah);
      g.closePath();
    };
    g.save();
    g.translate(m * 0.35, -m * 0.35);
    archPath();
    g.strokeStyle = o.accentText;
    g.lineWidth = Math.max(1.5, W * 0.0012);
    g.stroke();
    g.restore();
    archPath();
    g.fillStyle = o.m.panel;
    g.fill();
    const p = product(
      g,
      src,
      {
        x: ax + aw * 0.1,
        y: ay + aw * 0.22,
        w: aw * 0.8,
        h: ah - aw * 0.22 - ah * 0.06,
      },
      { shadow: 0.6 },
    );
    textBlock(
      g,
      wide
        ? { x: m * 1.3, y: m, w: W * 0.42, h: H - m * 2 }
        : { x: m, y: m * 0.8, w: W - m * 2, h: H - ah - m * 2.2 },
      o,
      { align: wide ? 'left' : 'center' },
    );
    badge(g, ax + aw - bs * 0.1, ay + aw * 0.42, bs, o);
    void p;
  } else if (layout === 'split') {
    const top = W / H > 0.95 ? 0.54 : 0.6; // 정사각은 문구 칸을 조금 더 넓게
    const ph = wide
      ? { x: W * 0.5, y: 0, w: W * 0.5, h: H }
      : { x: 0, y: 0, w: W, h: H * top };
    if (alpha) {
      g.fillStyle = o.m.panel;
      g.fillRect(ph.x, ph.y, ph.w, ph.h);
      product(
        g,
        src,
        {
          x: ph.x + ph.w * 0.14,
          y: ph.y + ph.h * 0.1,
          w: ph.w * 0.72,
          h: ph.h * 0.8,
        },
        { shadow: 0.6 },
      );
    } else {
      cover(g, src, ph.x, ph.y, ph.w, ph.h);
    }
    const tb = wide
      ? { x: m * 1.3, y: m, w: W * 0.5 - m * 2.4, h: H - m * 2 }
      : {
          x: m,
          y: H * top + m * 0.4,
          w: W - m * 2,
          h: H * (1 - top) - m * 0.8,
        };
    textBlock(g, tb, o, { align: 'left' });
    badge(
      g,
      ph.x + (wide ? m * 0.6 + bs / 2 : W - m * 0.6 - bs / 2),
      ph.y + m * 0.6 + bs / 2.4,
      bs,
      o,
    );
  } else if (layout === 'frame') {
    const fr = wide
      ? { x: W * 0.55, y: m, w: W * 0.45 - m * 1.4, h: H - m * 2 }
      : { x: m * 1.3, y: m, w: W - m * 2.6, h: H * 0.56 };
    const off = Math.min(W, H) * 0.028;
    g.strokeStyle = o.accentText;
    g.lineWidth = Math.max(1.5, Math.min(W, H) * 0.0025);
    g.strokeRect(fr.x - off, fr.y + off, fr.w, fr.h);
    cover(g, src, fr.x, fr.y, fr.w, fr.h);
    // 잡지 캡션
    font(g, 400, Math.min(W, H) * 0.028, SERIF, 'italic');
    g.fillStyle = o.m.sub;
    g.textAlign = wide ? 'right' : 'left';
    g.textBaseline = 'top';
    if (wide)
      g.fillText('No. 01 — the edit', fr.x - off * 2, fr.y + fr.h - off);
    const tb = wide
      ? { x: m * 1.3, y: m, w: W * 0.55 - m * 3.2, h: H - m * 2 }
      : {
          x: m,
          y: fr.y + fr.h + m * 0.6,
          w: W - m * 2,
          h: H - fr.y - fr.h - m * 1.2,
        };
    textBlock(g, tb, o, { align: wide ? 'left' : 'center' });
    badge(g, fr.x + fr.w - bs * 0.15, fr.y + bs * 0.3, bs, o);
  } else {
    cover(g, src, 0, 0, W, H);
    const [r, gg, b] = fromHex(o.m.bg);
    const grad = wide
      ? g.createLinearGradient(0, 0, W, 0)
      : g.createLinearGradient(0, H, 0, 0);
    grad.addColorStop(0, `rgba(${r},${gg},${b},.94)`);
    grad.addColorStop(wide ? 0.36 : 0.32, `rgba(${r},${gg},${b},.86)`);
    grad.addColorStop(wide ? 0.62 : 0.6, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const tb = wide
      ? { x: m * 1.3, y: m, w: W * 0.4, h: H - m * 2 }
      : { x: m, y: H * 0.6, w: W - m * 2, h: H * 0.4 - m };
    textBlock(g, tb, o, { align: 'left' });
    badge(g, W - m - bs / 2, m + bs / 2, bs, o);
  }
  return c;
}

/* ---------- 결과 ---------- */
function render() {
  clearTimeout(timer);
  timer = setTimeout(doRender, 60);
}

async function doRender() {
  if (!ref || !ctx.state.source) return;
  const my = ++ticket;
  const o = opts();
  await fontsReady(o);
  if (my !== ticket || !ref) return;
  const grid = document.createElement('div');
  grid.className = 'out-grid out-grid--banner';
  SIZES.forEach((s) => {
    const canvas = draw(s.w, s.h, o);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      `${s.name} 미리보기: ${o.title.replace(/\n/g, ' ')}`,
    );
    const card = document.createElement('article');
    card.className = `out-card out-card--${s.id}`;
    card.innerHTML = `<div class="out-card__img"></div>
      <div class="out-card__meta"><div><strong>${s.name}</strong><small>${s.w} × ${s.h} · ${LAYOUTS[layout].name}</small></div>
      <div class="out-card__btns"><button type="button" class="line-btn" data-send aria-label="${s.name}을 작업실 이미지로 적용">작업실에 적용</button><button type="button" class="line-btn" data-save aria-label="${s.name} 저장">저장</button></div></div>`;
    card.querySelector('.out-card__img').appendChild(canvas);
    card
      .querySelector('[data-save]')
      .addEventListener('click', async () =>
        saveBlob(await canvasToBlob(canvas, 'image/jpeg', 0.92), fileName(s)),
      );
    card
      .querySelector('[data-send]')
      .addEventListener('click', () => ctx.sendToStage(canvas, { from: '02' }));
    grid.appendChild(card);
  });
  out.replaceChildren(grid);
}

const fileName = (s) => `${ctx.state.name}_banner_${s.id}_${s.w}x${s.h}.jpg`;

async function downloadZip() {
  zipBtn.disabled = true;
  zipBtn.textContent = '생성 중…';
  try {
    const o = opts();
    await fontsReady(o);
    const files = [];
    for (const s of SIZES)
      files.push({
        name: fileName(s),
        blob: await canvasToBlob(draw(s.w, s.h, o), 'image/jpeg', 0.92),
      });
    await saveZip(files, `${ctx.state.name}_banners.zip`);
    ctx.toast('ZIP 저장 완료');
  } catch (err) {
    console.error(err);
    ctx.toast('ZIP 생성에 실패했습니다. 배너별 [저장]을 이용하세요.');
  } finally {
    zipBtn.disabled = false;
    zipBtn.textContent = '전체 ZIP 저장';
  }
}

export default { mount, unmount };
