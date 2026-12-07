// 01 배경 제거 결과의 투명 여백과 그림자를 조정하고 PNG로 저장한다.
// 배경 제거를 처음 실행할 때 Worker에서 라이브러리와 모델을 불러온다.
import { makeCanvas, clamp } from '../core/image.js';
import { canvasToBlob, saveBlob } from '../core/download.js';

const PANEL = `
  <div class="panel-block">
    <h3>배경 제거 <small>브라우저 내 로컬 처리</small></h3>
    <p class="hint">최초 실행 시 브라우저용 배경 제거 모델(약 56MB)을 불러옵니다. 백그라운드 스레드(Web Worker)에서 처리되어 작업 중에도 화면이 멈추지 않습니다.</p>
    <button type="button" class="solid-btn" data-ref="run">배경 제거 시작</button>
    <div class="job" data-ref="job" hidden aria-live="polite">
      <div class="job__head"><strong data-ref="step">1/2 모델 다운로드</strong><span data-ref="pct">0%</span></div>
      <div class="job__bar" data-ref="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="배경 제거 진행률"><i></i></div>
      <p class="job__note" data-ref="note">최초 1회 다운로드 · 이후 브라우저 캐시 사용</p>
    </div>
  </div>
  <div class="panel-block" data-ref="opts" hidden>
    <h3>다듬기</h3>
    <label class="check"><input type="checkbox" data-ref="trim" checked> 투명 여백 잘라내기</label>
    <label class="label" for="co-pad">상품 둘레 여백 <output data-ref="padOut">6</output>%</label>
    <input type="range" id="co-pad" data-ref="pad" min="0" max="25" value="6">
    <label class="label" for="co-shadow">바닥 그림자 <output data-ref="shadowOut">35</output>%</label>
    <input type="range" id="co-shadow" data-ref="shadow" min="0" max="80" value="35">
    <span class="label">미리보기 배경 <small>(저장 파일은 투명 PNG)</small></span>
    <div class="seg" role="radiogroup" aria-label="미리보기 배경">
      <label><input type="radio" name="co-bg" value="check" checked><span>투명 격자</span></label>
      <label><input type="radio" name="co-bg" value="white"><span>흰색</span></label>
      <label><input type="radio" name="co-bg" value="cream"><span>크림</span></label>
    </div>
  </div>`;

let worker = null;
let jobSeq = 0;
let running = null; // 계산 중인 { id, source }
const cache = new WeakMap(); // 원본 캔버스 → { cut, ms }
let ctx, ref, unsub, out, timer, tick;

function mount(c) {
  ctx = c;
  ctx.panel.innerHTML = PANEL;
  ref = {};
  ctx.panel.querySelectorAll('[data-ref]').forEach((el) => {
    ref[el.dataset.ref] = el;
  });
  out = ctx.results.show('배경 제거 결과').body;

  ref.run.addEventListener('click', start);
  ref.pad.addEventListener('input', () => {
    ref.padOut.textContent = ref.pad.value;
    render();
  });
  ref.shadow.addEventListener('input', () => {
    ref.shadowOut.textContent = ref.shadow.value;
    render();
  });
  ref.trim.addEventListener('change', render);
  ctx.panel
    .querySelectorAll('input[name="co-bg"]')
    .forEach((el) => el.addEventListener('change', paintBg));
  unsub = ctx.subscribe(sync);
  sync();
}

function unmount() {
  unsub?.();
  clearTimeout(timer);
  clearInterval(tick);
  ctx.stage.setOverlay(null);
  ref = null;
  // 계산은 멈추지 않음. 끝나면 결과를 저장해 두었다가 다시 열 때 보여 줌
}

// 작업실 이미지가 바뀌거나 도구를 다시 열 때 화면 상태 맞추기
function sync() {
  if (!ref) return;
  const src = ctx.state.source;
  const done = src && cache.get(src);
  const busy = running && running.source === src;
  ref.opts.hidden = !done;
  ref.run.disabled = !!running;
  if (running && !busy) ref.run.textContent = '다른 이미지 처리 중…';
  else ref.run.textContent = done ? '다시 실행' : '배경 제거 시작';
  if (!busy) {
    ref.job.hidden = true;
    clearInterval(tick);
    ctx.stage.setOverlay(null);
  } else showBusyOverlay();
  if (done) render();
  else
    out.innerHTML =
      '<p class="empty">[배경 제거 시작] 실행 시 원본과 결과를 나란히 표시합니다.</p>';
}

/* ---------- 계산 ---------- */
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./cutout-worker.js', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = onWorker;
  worker.onerror = (e) =>
    fail(e.message || 'Web Worker를 시작하지 못했습니다.');
  return worker;
}

const bytes = new Map(); // 내려받는 파일별 { cur, total }
let phase = 1,
  startedAt = 0,
  computeAt = 0,
  shown = 0;

async function start() {
  const source = ctx.state.source;
  if (!source || running) return;
  const id = ++jobSeq;
  running = { id, source };
  bytes.clear();
  phase = 1;
  startedAt = performance.now();
  computeAt = 0;
  shown = 0;
  ref.run.disabled = true;
  ref.job.hidden = false;
  setProgress(1, 0);
  showBusyOverlay();
  clearInterval(tick);
  tick = setInterval(updateClock, 250);
  try {
    const blob = await canvasToBlob(source, 'image/png');
    getWorker().postMessage({ id, blob });
  } catch (err) {
    fail(err.message);
  }
}

function onWorker(e) {
  const m = e.data;
  if (!running || m.id !== running.id) return;
  if (m.type === 'progress') {
    if (m.key.startsWith('fetch')) {
      bytes.set(m.key, { cur: m.cur, total: m.total });
      let cur = 0,
        total = 0;
      bytes.forEach((b) => {
        cur += b.cur;
        total += b.total;
      });
      // 파일이 하나씩 추가되며 전체 크기가 늘어나므로, 막대가 뒤로 가지 않게 큰 값만 반영(최소 56MB 기준)
      shown = Math.max(shown, cur / Math.max(total, 56e6));
      if (phase === 1) setProgress(1, shown);
    } else {
      if (phase === 1) {
        phase = 2;
        computeAt = performance.now();
      }
      setProgress(2);
    }
  } else if (m.type === 'done') {
    finish(m.blob);
  } else if (m.type === 'error') {
    fail(m.message);
  }
}

async function finish(blob) {
  const { source } = running;
  const ms = Math.round(performance.now() - startedAt);
  try {
    const bmp = await createImageBitmap(blob);
    const cut = makeCanvas(bmp.width, bmp.height);
    cut.getContext('2d').drawImage(bmp, 0, 0);
    cache.set(source, {
      cut,
      ms,
      computeMs: computeAt ? Math.round(performance.now() - computeAt) : ms,
    });
  } catch (err) {
    return fail(err.message);
  }
  running = null;
  clearInterval(tick);
  ctx.toast(`배경 제거 완료 (${(ms / 1000).toFixed(1)}초)`);
  if (ref && ctx.state.source === source) {
    ctx.stage.setOverlay(null);
    sync();
  }
}

function fail(msg) {
  console.error(msg);
  running = null;
  clearInterval(tick);
  ctx.toast(
    '배경 제거에 실패했습니다. 인터넷 연결을 확인한 뒤 다시 실행하세요.',
  );
  if (ref) {
    ctx.stage.setOverlay(null);
    sync();
  }
}

/* ---------- 진행 표시 ---------- */
function setProgress(step, ratio) {
  if (!ref) return;
  phase = step;
  ref.job.classList.toggle('is-indeterminate', step === 2);
  if (step === 1) {
    const p = Math.round(clamp(ratio, 0, 1) * 100);
    ref.step.textContent = '1/2 모델 다운로드';
    ref.pct.textContent = `${p}%`;
    ref.bar.firstElementChild.style.width = `${p}%`;
    ref.bar.setAttribute('aria-valuenow', String(p));
    ref.note.textContent =
      '최초 1회 다운로드(약 56MB) · 이후 브라우저 캐시 사용';
  } else {
    ref.step.textContent = '2/2 배경 분리';
    ref.bar.firstElementChild.style.width = '';
    ref.bar.removeAttribute('aria-valuenow');
    ref.note.textContent =
      '백그라운드 처리 중 · 다른 도구로 이동해도 작업은 계속됩니다.';
  }
  updateClock();
}

function updateClock() {
  if (!ref || !running) return;
  const s =
    (performance.now() - (phase === 2 && computeAt ? computeAt : startedAt)) /
    1000;
  if (phase === 2) ref.pct.textContent = `${s.toFixed(0)}초`;
}

function showBusyOverlay() {
  ctx.stage.setOverlay((g, r) => {
    g.fillStyle = 'rgba(246,241,233,.55)';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.font = '600 14px "Pretendard Variable", Pretendard, sans-serif';
    const label = '배경 분리 중';
    const w = g.measureText(label).width + 28;
    const x = r.x + r.w / 2 - w / 2,
      y = r.y + r.h / 2 - 18;
    g.fillStyle = '#2a2622';
    g.beginPath();
    g.roundRect ? g.roundRect(x, y, w, 36, 18) : g.rect(x, y, w, 36);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, y + 18);
  });
}

/* ---------- 다듬기: 여백 재단 + 바닥 그림자 ---------- */
function alphaBox(c) {
  const g = c.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = c;
  const d = g.getImageData(0, 0, w, h).data;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0
    ? { x: 0, y: 0, w, h }
    : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const boxCache = new WeakMap();
function finalCanvas(cut) {
  const trim = ref.trim.checked;
  let box = { x: 0, y: 0, w: cut.width, h: cut.height };
  if (trim) {
    if (!boxCache.has(cut)) boxCache.set(cut, alphaBox(cut));
    box = boxCache.get(cut);
  }
  const pad = Math.round(Math.max(box.w, box.h) * (+ref.pad.value / 100));
  const sh = +ref.shadow.value / 100;
  const shH = sh ? Math.round(box.w * 0.09) : 0; // 그림자가 들어갈 아래 공간
  const W = trim ? box.w + pad * 2 : cut.width;
  const H = trim ? box.h + pad * 2 + Math.round(shH / 2) : cut.height;
  const ox = trim ? pad : 0,
    oy = trim ? pad : 0;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  if (sh) {
    // 바닥에 닿는 부분에 납작한 타원 그림자 (ctx.filter 없이 방사형 그라데이션)
    const cx = ox + box.w / 2,
      cy = oy + box.h - shH * 0.15;
    const rx = box.w * 0.42,
      ry = shH / 2;
    g.save();
    g.translate(cx, cy);
    g.scale(1, ry / rx);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, `rgba(42,32,24,${0.55 * sh + 0.1})`);
    grad.addColorStop(0.55, `rgba(42,32,24,${0.22 * sh})`);
    grad.addColorStop(1, 'rgba(42,32,24,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.drawImage(cut, box.x, box.y, box.w, box.h, ox, oy, box.w, box.h);
  return c;
}

/* ---------- 결과 ---------- */
function render() {
  clearTimeout(timer);
  timer = setTimeout(doRender, 40);
}

function doRender() {
  if (!ref) return;
  const src = ctx.state.source;
  const hit = src && cache.get(src);
  if (!hit) return;
  const result = finalCanvas(hit.cut);
  result.setAttribute('role', 'img');
  result.setAttribute('aria-label', '배경을 지운 상품 이미지');
  const before = makeCanvas(src.width, src.height);
  before.getContext('2d').drawImage(src, 0, 0);
  before.setAttribute('role', 'img');
  before.setAttribute('aria-label', '원본 이미지');

  const grid = document.createElement('div');
  grid.className = 'out-grid out-grid--pair';
  grid.innerHTML = `
    <article class="out-card"><div class="out-card__img" data-a></div>
      <div class="out-card__meta"><div><strong>원본</strong><small>${src.width} × ${src.height}</small></div></div></article>
    <article class="out-card"><div class="out-card__img co-preview" data-b></div>
      <div class="out-card__meta"><div><strong>누끼 PNG</strong><small>${result.width} × ${result.height} · 처리 ${(hit.computeMs / 1000).toFixed(1)}초</small></div>
      <div class="out-card__btns"><button type="button" class="line-btn" data-send>작업실에 적용</button><button type="button" class="line-btn" data-save>PNG 저장</button></div></div></article>`;
  grid.querySelector('[data-a]').appendChild(before);
  grid.querySelector('[data-b]').appendChild(result);
  grid.querySelector('[data-save]').addEventListener('click', async () => {
    saveBlob(
      await canvasToBlob(result, 'image/png'),
      `${ctx.state.name}_cutout.png`,
    );
  });
  grid
    .querySelector('[data-send]')
    .addEventListener('click', () => ctx.sendToStage(result, { from: '01' }));

  const next = document.createElement('div');
  next.className = 'next-step';
  next.innerHTML = `<p><strong>다음 단계</strong> 투명 누끼 이미지는 배너 플로팅 배치에 적합합니다.</p>
    <button type="button" class="solid-btn" data-next>02 배너 합성으로 이어가기 →</button>`;
  next
    .querySelector('[data-next]')
    .addEventListener('click', () =>
      ctx.sendToStage(result, { from: '01', next: 'composer' }),
    );

  out.replaceChildren(grid, next);
  paintBg();
}

function paintBg() {
  const box = out?.querySelector('.co-preview');
  if (!box) return;
  const v = ctx.panel.querySelector('input[name="co-bg"]:checked')?.value;
  box.dataset.bg = v;
}

export default { mount, unmount };
