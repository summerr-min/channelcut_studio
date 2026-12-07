// 04 긴 상세페이지 이미지를 여러 컷으로 나누고 압축한다.
import { makeCanvas, clamp } from '../core/image.js';
import { canvasToBlob, saveBlob, saveZip } from '../core/download.js';

const PANEL = `
  <div class="try-long" data-ref="tryLong" hidden>
    <p>현재 이미지는 세로 길이가 짧습니다. 긴 상세페이지 샘플로 분할과 압축 효과를 바로 확인할 수 있습니다.</p>
    <button type="button" class="solid-btn" data-ref="tryBtn">긴 상세페이지 샘플(860×2520) 불러오기</button>
  </div>
  <div class="panel-block">
    <h3>분할 높이 <small>작업실에서 분할선 드래그로 미세 조정</small></h3>
    <label class="label" for="sl-h">컷당 최대 높이 <output data-ref="hOut">1000</output>px</label>
    <input type="range" id="sl-h" data-ref="h" min="400" max="2000" step="50" value="1000">
    <label class="check"><input type="checkbox" data-ref="snap" checked> 텍스트·이미지 경계 피해 여백 행에 자동 맞춤</label>
    <p class="hint">작업실 이미지 클릭: 분할선 추가 · 드래그: 위치 이동</p>
    <ol class="slice-list" data-ref="list"></ol>
    <button type="button" class="text-btn" data-ref="reset" hidden>높이 기준으로 재분할</button>
  </div>
  <div class="panel-block">
    <h3>압축</h3>
    <label class="label" for="sl-q">WebP 품질 <output data-ref="qOut">80</output></label>
    <input type="range" id="sl-q" data-ref="q" min="50" max="95" step="5" value="80">
    <p class="hint">품질 80 기준 육안 차이를 최소화하면서 파일 용량을 크게 줄입니다.</p>
  </div>`;

let ctx,
  ref,
  out,
  unsub,
  timer,
  ticket = 0;
let cuts = []; // 자를 y 위치(px). 0과 끝은 넣지 않음
let manual = false;
let drag = -1;
let last = null; // 마지막 계산 결과 { files, ... }
const rowCache = new WeakMap();

function mount(c) {
  ctx = c;
  ctx.panel.innerHTML = PANEL;
  ref = {};
  ctx.panel.querySelectorAll('[data-ref]').forEach((el) => {
    ref[el.dataset.ref] = el;
  });
  const r = ctx.results.show('상세페이지 분할 · 용량 비교');
  out = r.body;
  r.tools.innerHTML =
    '<button type="button" class="solid-btn" data-zip disabled>detail_01.webp~ ZIP 저장</button>';
  r.tools.querySelector('[data-zip]').addEventListener('click', downloadZip);

  ref.tryBtn.addEventListener('click', () =>
    ctx.loadSample('detail_long_sample.png'),
  );
  ref.h.addEventListener('input', () => {
    ref.hOut.textContent = ref.h.value;
    manual = false;
    autoCuts();
  });
  ref.snap.addEventListener('change', () => {
    manual = false;
    autoCuts();
  });
  ref.q.addEventListener('input', () => {
    ref.qOut.textContent = ref.q.value;
    encode();
  });
  ref.reset.addEventListener('click', () => {
    manual = false;
    autoCuts();
  });

  ctx.stage.setPointer({
    down,
    move,
    up: () => {
      drag = -1;
      cuts.sort((a, b) => a - b);
      update();
    },
  });
  ctx.stage.setOverlay(overlay);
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
  ref.tryLong.hidden = src.height / src.width >= 1.6;
  manual = false;
  autoCuts();
}

/* ---------- 분할선 ---------- */
// 픽셀 사이 색 차이가 작은 행을 분할선으로 쓸 여백 후보로 본다.
function rowBusy(src) {
  if (rowCache.has(src)) return rowCache.get(src);
  const w = Math.min(src.width, 400);
  const h = src.height;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, src.width, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const busy = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 1; x < w; x++) {
      const i = (y * w + x) * 4;
      s +=
        Math.abs(d[i] - d[i - 4]) +
        Math.abs(d[i + 1] - d[i - 3]) +
        Math.abs(d[i + 2] - d[i - 2]);
    }
    busy[y] = s / w;
  }
  rowCache.set(src, busy);
  return busy;
}

function autoCuts() {
  const src = ctx.state.source;
  if (!src) return;
  const H = src.height,
    step = +ref.h.value;
  cuts = [];
  if (H > step) {
    const busy = ref.snap.checked ? rowBusy(src) : null;
    let y = step;
    while (y < H - 40) {
      let best = y;
      if (busy) {
        // 기준 높이의 18% 안에서 목표 위치보다 위쪽의 여백 후보를 찾는다.
        const from = Math.max(
          (cuts.at(-1) || 0) + 80,
          Math.round(y - step * 0.18),
        );
        let low = Infinity;
        for (let t = y; t >= from; t--)
          if (busy[t] < low - 0.01) {
            low = busy[t];
            best = t;
          }
      }
      cuts.push(best);
      y = best + step;
    }
  }
  update();
}

function down(p) {
  const src = ctx.state.source;
  const y = clamp(p.y, 0, 1) * src.height;
  const tol = 14 / (ctx.stage.getRect().scale || 1); // 화면에서 14px 안쪽이면 그 선을 잡음
  drag = cuts.findIndex((c) => Math.abs(c - y) <= tol);
  if (drag < 0) {
    if (y < 40 || y > src.height - 40 || cuts.some((c) => Math.abs(c - y) < 40))
      return;
    cuts.push(Math.round(y));
    drag = cuts.length - 1;
  }
  manual = true;
  ctx.stage.redraw();
}

function move(p) {
  if (drag < 0) return;
  const H = ctx.state.source.height;
  cuts[drag] = Math.round(clamp(p.y, 0, 1) * H);
  cuts[drag] = clamp(cuts[drag], 40, H - 40);
  ctx.stage.redraw();
  renderList();
}

function overlay(g, r) {
  const src = ctx.state.source;
  if (!src) return;
  const k = r.h / src.height;
  const all = [0, ...[...cuts].sort((a, b) => a - b), src.height];
  g.font = '700 11px "Pretendard Variable", Pretendard, sans-serif';
  g.textBaseline = 'middle';
  all.slice(0, -1).forEach((y0, i) => {
    const y1 = all[i + 1];
    // 조각 번호
    const label = String(i + 1).padStart(2, '0');
    const ly = r.y + y0 * k + 14;
    g.fillStyle = 'rgba(42,38,34,.82)';
    g.beginPath();
    g.roundRect
      ? g.roundRect(r.x + 8, ly - 9, 30, 18, 9)
      : g.rect(r.x + 8, ly - 9, 30, 18);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.fillText(label, r.x + 23, ly + 0.5);
    g.textAlign = 'right';
    g.fillStyle = 'rgba(42,38,34,.75)';
    g.fillText(`${y1 - y0}px`, r.x + r.w - 8, r.y + y1 * k - 10);
  });
  cuts.forEach((y, i) => {
    const sy = r.y + y * k;
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(r.x, sy);
    g.lineTo(r.x + r.w, sy);
    g.stroke();
    g.strokeStyle = i === drag ? '#8f4a28' : '#b3623a';
    g.lineWidth = 2;
    g.setLineDash([7, 5]);
    g.beginPath();
    g.moveTo(r.x, sy);
    g.lineTo(r.x + r.w, sy);
    g.stroke();
    g.setLineDash([]);
    // 손잡이
    g.fillStyle = '#b3623a';
    g.beginPath();
    g.arc(r.x + r.w / 2, sy, 6, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.stroke();
  });
}

function slices() {
  const H = ctx.state.source.height;
  const all = [0, ...[...cuts].sort((a, b) => a - b), H];
  return all.slice(0, -1).map((y, i) => ({ y, h: all[i + 1] - y }));
}

function renderList() {
  if (!ref) return;
  const list = slices();
  ref.list.innerHTML = list
    .map(
      (s, i) =>
        `<li><span>detail_${String(i + 1).padStart(2, '0')}</span><small>${s.y}–${s.y + s.h} · ${s.h}px</small>${i > 0 ? `<button type="button" class="chip__del" data-del="${i - 1}" aria-label="${i + 1}번째 분할선 지우기">×</button>` : ''}</li>`,
    )
    .join('');
  ref.list.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', () => {
      const sorted = [...cuts].sort((a, x) => a - x);
      sorted.splice(+b.dataset.del, 1);
      cuts = sorted;
      manual = true;
      update();
    }),
  );
  ref.reset.hidden = !manual;
}

function update() {
  ctx.stage.redraw();
  renderList();
  encode();
}

/* ---------- 압축 ---------- */
function encode() {
  clearTimeout(timer);
  timer = setTimeout(doEncode, 250);
}

let webpOk = null;
async function doEncode() {
  const src = ctx.state.source;
  if (!src || !ref) return;
  const my = ++ticket;
  const q = +ref.q.value / 100;
  out.innerHTML = '<p class="empty">압축 및 용량 계산 중…</p>';
  const files = [];
  for (const [i, s] of slices().entries()) {
    const c = makeCanvas(src.width, s.h);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height); // 투명한 곳은 흰색으로(상세페이지 바탕)
    g.drawImage(src, 0, s.y, src.width, s.h, 0, 0, src.width, s.h);
    const png = await canvasToBlob(c, 'image/png');
    let blob = await canvasToBlob(c, 'image/webp', q);
    if (webpOk === null) webpOk = blob.type === 'image/webp';
    // WebP로 저장하지 못하는 브라우저(일부 사파리)는 JPG로 대신 저장
    if (!webpOk) blob = await canvasToBlob(c, 'image/jpeg', q);
    if (my !== ticket || !ref) return;
    files.push({
      name: `detail_${String(i + 1).padStart(2, '0')}.${webpOk ? 'webp' : 'jpg'}`,
      blob,
      png,
      w: c.width,
      h: s.h,
    });
  }
  last = { files };
  render(files);
}

const kb = (n) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(2)}MB`
    : `${Math.round(n / 1024)}KB`;

function render(files) {
  const before = files.reduce((a, f) => a + f.png.size, 0);
  const after = files.reduce((a, f) => a + f.blob.size, 0);
  const save = Math.round((1 - after / before) * 100);
  const fmt = webpOk ? 'WebP' : 'JPG';
  const zip = document.querySelector('[data-zip]');
  if (zip) zip.disabled = false;

  const head = document.createElement('div');
  head.className = 'savings';
  head.innerHTML = `
    <div class="savings__num"><small>PNG 분할 저장 시</small><b>${kb(before)}</b></div>
    <span class="savings__arrow" aria-hidden="true">→</span>
    <div class="savings__num"><small>${fmt}(품질 ${ref.q.value}) 저장 시</small><b>${kb(after)}</b></div>
    <div class="savings__rate" aria-label="용량 ${save}% 절감"><b>−${save}%</b><small>${files.length}컷 합계 절감률</small></div>
    ${webpOk ? '' : '<p class="hint savings__note">현재 브라우저는 WebP 인코딩을 지원하지 않아 JPG로 비교했습니다.</p>'}`;

  const grid = document.createElement('div');
  grid.className = 'slice-grid';
  files.forEach((f, i) => {
    const url = URL.createObjectURL(f.blob);
    const card = document.createElement('article');
    card.className = 'slice-card';
    card.innerHTML = `<div class="slice-card__img"><img src="${url}" alt="${i + 1}번째 분할 컷 미리보기" width="${f.w}" height="${f.h}"></div>
      <div class="slice-card__meta"><strong>${f.name}</strong><small>${f.w}×${f.h} · ${kb(f.png.size)} → ${kb(f.blob.size)}</small>
      <button type="button" class="line-btn" data-save>저장</button></div>`;
    card
      .querySelector('img')
      .addEventListener(
        'load',
        () => setTimeout(() => URL.revokeObjectURL(url), 1000),
        { once: true },
      );
    card
      .querySelector('[data-save]')
      .addEventListener('click', () => saveBlob(f.blob, f.name));
    grid.appendChild(card);
  });

  const code = document.createElement('div');
  code.className = 'code';
  code.innerHTML =
    '<div class="code__head"><h4>상세페이지 HTML <small>ZIP 내 detail.html 포함</small></h4><button type="button" class="line-btn" data-copy>복사</button></div><pre><code></code></pre>';
  const html = detailHtml(files);
  code.querySelector('code').textContent = html;
  code.querySelector('[data-copy]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(html);
      ctx.toast('HTML 복사 완료');
    } catch {
      ctx.toast('복사에 실패했습니다. 코드를 직접 선택해 복사하세요.');
    }
  });
  out.replaceChildren(head, grid, code);
}

// 조각을 빈틈 없이 이어 붙이는 코드: 첫 조각만 바로 불러오고 나머지는 스크롤할 때(lazy)
function detailHtml(files) {
  const imgs = files
    .map(
      (f, i) =>
        `  <img src="${f.name}" width="${f.w}" height="${f.h}" alt="상세 설명 ${i + 1} (이미지 내 핵심 문구 입력)"${i ? ' loading="lazy"' : ''} decoding="async">`,
    )
    .join('\n');
  return `<div class="detail">\n${imgs}\n</div>\n<style>\n  .detail { max-width: ${files[0]?.w || 860}px; margin: 0 auto; }\n  .detail img { display: block; width: 100%; height: auto; }\n</style>`;
}

async function downloadZip() {
  if (!last) return;
  const btn = document.querySelector('[data-zip]');
  btn.disabled = true;
  try {
    await saveZip(
      [
        ...last.files.map((f) => ({ name: f.name, blob: f.blob })),
        {
          name: 'detail.html',
          blob: new Blob([detailHtml(last.files)], { type: 'text/html' }),
        },
      ],
      `${ctx.state.name}_detail.zip`,
    );
    ctx.toast('ZIP 저장 완료');
  } catch (err) {
    console.error(err);
    ctx.toast('ZIP 생성에 실패했습니다. 컷별 [저장]을 이용하세요.');
  } finally {
    btn.disabled = false;
  }
}

export default { mount, unmount };
