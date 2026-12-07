// 05 이미지의 주요 색을 추출하고 대비 보정 전후를 비교한다.
import {
  hex,
  kmeans,
  samplePixels,
  ratio,
  fixContrast,
  chroma,
  WHITE,
} from '../core/color.js';

const PANEL = `
  <div class="panel-block">
    <h3>주요 색 5개 <small>클릭 시 HEX 복사</small></h3>
    <div class="swatches" data-ref="chips"></div>
  </div>
  <div class="panel-block">
    <h3>포인트 색 <small>작업실 이미지 클릭 시 스포이드</small></h3>
    <div class="dots" data-ref="dots" role="radiogroup" aria-label="포인트 색 선택"></div>
  </div>
  <div class="panel-block">
    <h3>명도 대비 점검 <small>WCAG 2.1 AA</small></h3>
    <p class="hint">본문 텍스트는 배경과 4.5:1 이상의 명도 대비를 권장합니다. 기존 색조(Hue)는 유지한 채 명도만 조정해 가독성을 확보합니다.</p>
  </div>`;

let ctx, ref, out, unsub, timer;
let colors = []; // [{ rgb, lab, share }]
let roles = null; // { bg, text, sub, point }
let pointIdx = 0,
  picked = null;
const fixed = true; // 보정 전·후를 처음부터 나란히 표시

function mount(c) {
  ctx = c;
  ctx.panel.innerHTML = PANEL;
  ref = {};
  ctx.panel.querySelectorAll('[data-ref]').forEach((el) => {
    ref[el.dataset.ref] = el;
  });
  out = ctx.results.show('색 대비 보정 전후').body;
  ctx.stage.setPointer({ down: pick, move: pick });
  unsub = ctx.subscribe(analyze);
  analyze();
}

function unmount() {
  unsub?.();
  clearTimeout(timer);
  ref = null;
}

/* ---------- 추출 ---------- */
function analyze() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const src = ctx.state.source;
    if (!src || !ref) return;
    const pts = samplePixels(src);
    colors = kmeans(pts, 5);
    picked = null;
    // 포인트 기본값: 너무 밝거나 어둡지 않은 색 가운데 가장 채도가 높은 색
    const mids = colors
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.lab[0] > 22 && c.lab[0] < 82);
    pointIdx =
      (mids.length ? mids : colors.map((c, i) => ({ c, i }))).sort(
        (a, b) => chroma(b.c.lab) - chroma(a.c.lab),
      )[0]?.i ?? 0;
    renderAll();
  }, 30);
}

function pick(p) {
  if (!p.inside) return;
  const src = ctx.state.source;
  const x = Math.min(src.width - 1, Math.floor(p.x * src.width));
  const y = Math.min(src.height - 1, Math.floor(p.y * src.height));
  const d = src
    .getContext('2d', { willReadFrequently: true })
    .getImageData(x, y, 1, 1).data;
  if (d[3] < 128) return;
  picked = [d[0], d[1], d[2]];
  ctx.stage.setOverlay((g, r) => {
    const cx = r.x + r.w * p.x,
      cy = r.y + r.h * p.y;
    g.beginPath();
    g.arc(cx, cy, 12, 0, Math.PI * 2);
    g.fillStyle = hex(picked);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
  });
  renderAll();
}

// 역할 정하기: 가장 밝은 색 = 배경, 가장 어두운 색 = 본문, 중간 밝기 = 보조 글자
function assignRoles() {
  const byL = [...colors].sort((a, b) => b.lab[0] - a.lab[0]);
  const bg = byL[0].rgb;
  const text = byL[byL.length - 1].rgb;
  const point = picked || colors[pointIdx].rgb;
  const rest = byL.slice(1, -1).filter((c) => c.rgb !== point);
  const sub = (
    rest.sort((a, b) => Math.abs(a.lab[0] - 60) - Math.abs(b.lab[0] - 60))[0] ||
    byL[Math.min(1, byL.length - 1)]
  ).rgb;
  return { bg, text, sub, point };
}

/* ---------- 화면 ---------- */
function renderAll() {
  if (!ref || !colors.length) return;
  roles = assignRoles();
  renderChips();
  renderResults();
}

function renderChips() {
  ref.chips.innerHTML = colors
    .map(
      (c, i) => `
    <button type="button" class="swatch" data-i="${i}" aria-label="${hex(c.rgb)} 복사">
      <i style="background:${hex(c.rgb)}"></i>
      <span><b>${hex(c.rgb).toUpperCase()}</b><small>${Math.round(c.share * 100)}%</small></span>
    </button>`,
    )
    .join('');
  ref.chips
    .querySelectorAll('.swatch')
    .forEach((b) =>
      b.addEventListener('click', () =>
        copy(hex(colors[+b.dataset.i].rgb).toUpperCase()),
      ),
    );

  const dotsHtml =
    colors
      .map(
        (c, i) => `
    <label class="dot" title="${hex(c.rgb)}"><input type="radio" name="pl-point" value="${i}" ${!picked && i === pointIdx ? 'checked' : ''}>
      <i style="background:${hex(c.rgb)}"></i><span class="sr-only">${hex(c.rgb)}</span></label>`,
      )
      .join('') +
    (picked
      ? `<label class="dot"><input type="radio" name="pl-point" value="picked" checked><i style="background:${hex(picked)}"></i><span class="dot__tag">스포이드</span></label>`
      : '');
  ref.dots.innerHTML = dotsHtml;
  ref.dots.querySelectorAll('input').forEach((el) =>
    el.addEventListener('change', () => {
      if (el.value === 'picked') return;
      pointIdx = +el.value;
      picked = null;
      ctx.stage.setOverlay(null);
      renderAll();
    }),
  );
}

// 점검할 글자·바탕 쌍
function pairs(r) {
  return [
    { id: 'point', name: '포인트 글자', fg: r.point, bg: r.bg },
    { id: 'sub', name: '보조 글자', fg: r.sub, bg: r.bg },
    { id: 'btn', name: '버튼 글자', fg: WHITE, bg: r.point },
    { id: 'body', name: '본문 글자', fg: r.text, bg: r.bg },
  ];
}

function corrected(r) {
  return {
    ...r,
    pointText: fixContrast(r.point, r.bg),
    sub: fixContrast(r.sub, r.bg),
    text: fixContrast(r.text, r.bg),
    btn: fixContrast(r.point, WHITE), // 흰 글자가 읽히도록 버튼 바탕을 어둡게
  };
}

const grade = (v) =>
  v >= 4.5
    ? ['ok', 'AA 통과']
    : v >= 3
      ? ['mid', '큰 글자 한정']
      : ['ng', '기준 미달'];
const tag = (v) => {
  const [k, t] = grade(v);
  return `<span class="ratio ratio--${k}">${v.toFixed(2)}:1 · ${t}</span>`;
};

function mock({ bg, point, pointText, sub, text, btn }, label) {
  const h = (c) => hex(c);
  const checks = [
    ratio(pointText, bg),
    ratio(sub, bg),
    ratio(WHITE, btn),
    ratio(text, bg),
  ];
  return `
    <div class="mock" style="--m-bg:${h(bg)};--m-point:${h(pointText)};--m-sub:${h(sub)};--m-text:${h(text)};--m-btn:${h(btn)}">
      <div class="mock__banner">
        <p class="mock__eyebrow">NEW ARRIVAL</p>
        <p class="mock__title">가볍게 감싸는<br>데일리 이너웨어</p>
        <p class="mock__sub">12.10 – 12.15 · 단 6일간 최대 30%</p>
        <span class="mock__btn">장바구니 담기</span>
      </div>
      <ul class="mock__checks">
        <li><span>포인트 글자</span>${tag(checks[0])}</li>
        <li><span>보조 글자</span>${tag(checks[1])}</li>
        <li><span>버튼 글자</span>${tag(checks[2])}</li>
        <li><span>본문 글자</span>${tag(checks[3])}</li>
      </ul>
      <p class="mock__label">${label}</p>
    </div>`;
}

function renderResults() {
  const r = roles;
  const before = {
    bg: r.bg,
    point: r.point,
    pointText: r.point,
    sub: r.sub,
    text: r.text,
    btn: r.point,
  };
  const fix = corrected(r);
  const after = {
    bg: r.bg,
    point: r.point,
    pointText: fix.pointText,
    sub: fix.sub,
    text: fix.text,
    btn: fix.btn,
  };
  const fails = pairs(r).filter((p) => ratio(p.fg, p.bg) < 4.5).length;

  const changes = [
    ['포인트 글자', r.point, fix.pointText, r.bg],
    ['보조 글자', r.sub, fix.sub, r.bg],
    ['버튼 배경', r.point, fix.btn, WHITE],
    ['본문 글자', r.text, fix.text, r.bg],
  ].filter(([, a, b]) => hex(a) !== hex(b));

  const wrap = document.createElement('div');
  wrap.className = 'compare';
  wrap.innerHTML = `
    <div class="compare__col">
      <h4>보정 전 <small>원본 색상 적용 · 기준 미달 ${fails}곳</small></h4>
      ${mock(before, '일반 조합: 포인트 색 텍스트, 포인트 색 버튼 + 흰색 텍스트')}
    </div>
    <div class="compare__col ${fixed ? 'is-on' : 'is-off'}">
      <h4>보정 후 <small>4.5:1 기준 자동 보정 · ${changes.length}개 색상 조정</small></h4>
      ${
        fixed
          ? mock(after, '색조(Hue) 유지, 명도만 조정해 4.5:1 충족')
          : `
        <div class="compare__wait"></div>`
      }
    </div>`;

  const nodes = [wrap];
  if (fixed) {
    const list = document.createElement('div');
    list.className = 'diff';
    list.innerHTML = changes.length
      ? `<h4>조정된 색상</h4><ul>${changes
          .map(
            ([n, a, b, bg]) => `
          <li><span>${n}</span><i style="background:${hex(a)}"></i><code>${hex(a)}</code> → <i style="background:${hex(b)}"></i><code>${hex(b)}</code>
          <small>${ratio(n === '버튼 배경' ? WHITE : a, n === '버튼 배경' ? a : bg).toFixed(2)} → ${ratio(n === '버튼 배경' ? WHITE : b, n === '버튼 배경' ? b : bg).toFixed(2)}:1</small></li>`,
          )
          .join('')}</ul>`
      : '<h4>조정된 색상</h4><p class="hint">모든 조합이 4.5:1 이상으로 조정할 색상이 없습니다.</p>';
    nodes.push(list);
  }
  nodes.push(codeBlock(r, fix));
  out.replaceChildren(...nodes);
}

function codeBlock(r, fix) {
  const H = (c) => hex(c);
  const palette = colors
    .map(
      (c, i) =>
        `  --palette-${i + 1}: ${H(c.rgb)}; /* ${Math.round(c.share * 100)}% */`,
    )
    .join('\n');
  const css = `:root {
  /* ${ctx.state.name}에서 뽑은 색 (k-means 5개) */
${palette}

  /* 역할별 색${fixed ? ' · 4.5:1 보정 적용' : ''} */
  --color-bg: ${H(r.bg)};
  --color-text: ${H(fixed ? fix.text : r.text)};
  --color-sub: ${H(fixed ? fix.sub : r.sub)};
  --color-point: ${H(r.point)}; /* 큰 장식·아이콘용 */
  --color-point-text: ${H(fixed ? fix.pointText : r.point)}; /* 작은 글자용 */
  --color-button: ${H(fixed ? fix.btn : r.point)};
  --color-on-button: #ffffff;
}`;
  const box = document.createElement('div');
  box.className = 'code';
  box.innerHTML = `<div class="code__head"><h4>CSS 변수</h4><button type="button" class="line-btn" data-copy>:root 복사</button></div><pre><code></code></pre>`;
  box.querySelector('code').textContent = css;
  box
    .querySelector('[data-copy]')
    .addEventListener('click', () => copy(css, 'CSS 변수 복사 완료'));
  return box;
}

async function copy(text, msg) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  ctx.toast(msg || `${text} 복사 완료`);
}

export default { mount, unmount };
