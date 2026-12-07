// 03 채널별 규격 변환과 이미지 저장
import { makeCanvas, averageColor, clamp, roundRect } from '../core/image.js';
import { canvasToBlob, saveBlob, saveZip, EXT } from '../core/download.js';

const GROUPS = [
  { id: 'commerce', name: '커머스' },
  { id: 'sns', name: 'SNS' },
  { id: 'web', name: '웹사이트' },
];
const PRESETS = [
  {
    g: 'commerce',
    id: 'thumb',
    name: '상품 썸네일',
    w: 1000,
    h: 1000,
    on: true,
  },
  { g: 'commerce', id: 'detail', name: '상세 첫 컷', w: 860, h: 1100 },
  {
    g: 'commerce',
    id: 'banner',
    name: '기획전 배너',
    w: 1920,
    h: 1080,
    on: true,
  },
  { g: 'commerce', id: 'mbanner', name: '모바일 띠배너', w: 1080, h: 360 },
  { g: 'sns', id: 'feed', name: '인스타 피드', w: 1080, h: 1350, on: true },
  { g: 'sns', id: 'square', name: '인스타 정사각', w: 1080, h: 1080 },
  { g: 'sns', id: 'reels', name: '스토리·릴스', w: 1080, h: 1920, on: true },
  { g: 'sns', id: 'yt', name: '유튜브 썸네일', w: 1280, h: 720 },
  { g: 'sns', id: 'x', name: 'X 게시물', w: 1600, h: 900 },
  { g: 'web', id: 'hero', name: '메인 비주얼 PC', w: 1920, h: 600 },
  { g: 'web', id: 'mhero', name: '메인 비주얼 모바일', w: 1080, h: 1440 },
  { g: 'web', id: 'og', name: '링크 미리보기(OG)', w: 1200, h: 630 },
];
const FONT =
  '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", sans-serif';

const PANEL = `
  <div class="panel-block">
    <h3>채널 규격 <small>여러 개 선택</small></h3>
    <div class="tabs" data-ref="tabs" role="tablist" aria-label="업종"></div>
    <div class="chips" data-ref="chips"></div>
    <details class="custom">
      <summary>직접 크기 추가</summary>
      <div class="custom__row">
        <label>가로<input type="number" data-ref="cw" min="100" max="4000" placeholder="1200"></label>
        <span>×</span>
        <label>세로<input type="number" data-ref="ch" min="100" max="4000" placeholder="600"></label>
        <button type="button" class="line-btn" data-ref="addCustom">추가</button>
      </div>
    </details>
  </div>
  <div class="panel-block">
    <h3>맞추는 방식 <small>작업실 이미지 클릭으로 중심점 지정</small></h3>
    <div class="seg" role="radiogroup" aria-label="맞추는 방식">
      <label><input type="radio" name="cc-fit" value="contain" checked><span>전체 보이기</span></label>
      <label><input type="radio" name="cc-fit" value="cover"><span>꽉 채우기(잘림)</span></label>
    </div>
    <div data-ref="fillOpts" class="panel-block">
      <span class="label">빈 공간 채우기</span>
      <div class="seg" role="radiogroup" aria-label="빈 공간 채우기">
        <label><input type="radio" name="cc-fill" value="blur" checked><span>흐린 배경</span></label>
        <label><input type="radio" name="cc-fill" value="edge"><span>가장자리</span></label>
        <label><input type="radio" name="cc-fill" value="color"><span>단색</span></label>
      </div>
      <div class="row" data-ref="colorRow" hidden>
        <label class="label" for="cc-color">배경색</label>
        <input type="color" id="cc-color" data-ref="fillColor" value="#ffffff">
        <button type="button" class="text-btn" data-ref="autoColor">사진에서 뽑기</button>
      </div>
      <label class="label" for="cc-pad">여백 <output data-ref="padOut">6</output>%</label>
      <input type="range" id="cc-pad" data-ref="pad" min="0" max="25" value="6">
    </div>
  </div>
  <div class="panel-block">
    <h3>문구 <small>선택</small></h3>
    <label class="label" for="cc-badge">배지 문구</label>
    <input type="text" id="cc-badge" data-ref="badge" maxlength="20" placeholder="예: 오늘만 30%">
    <label class="label" for="cc-caption">아래 문구</label>
    <input type="text" id="cc-caption" data-ref="caption" maxlength="30" placeholder="예: 겨울 기획전 12.10 ~ 12.15">
    <div class="row">
      <label class="label" for="cc-pos">배지 위치</label>
      <select id="cc-pos" data-ref="badgePos">
        <option value="tl">왼쪽 위</option><option value="tr">오른쪽 위</option>
        <option value="bl">왼쪽 아래</option><option value="br">오른쪽 아래</option>
      </select>
      <label class="label" for="cc-bcolor">색</label>
      <input type="color" id="cc-bcolor" data-ref="badgeColor" value="#b3623a">
    </div>
  </div>
  <div class="panel-block">
    <h3>저장 형식</h3>
    <div class="seg" role="radiogroup" aria-label="저장 형식">
      <label><input type="radio" name="cc-fmt" value="image/jpeg" checked><span>JPG</span></label>
      <label><input type="radio" name="cc-fmt" value="image/webp"><span>WebP</span></label>
      <label><input type="radio" name="cc-fmt" value="image/png"><span>PNG</span></label>
    </div>
  </div>`;

let ctx, ref, presets, tab, focus, autoColor, timer, unsub, zipBtn, out;

function mount(c) {
  ctx = c;
  presets = PRESETS.map((p) => ({ on: false, ...p }));
  tab = 'commerce';
  ctx.panel.innerHTML = PANEL;
  ref = {};
  ctx.panel.querySelectorAll('[data-ref]').forEach((el) => {
    ref[el.dataset.ref] = el;
  });

  const r = ctx.results.show('채널별 결과');
  out = r.body;
  r.tools.innerHTML =
    '<span class="hint" data-info></span><button type="button" class="solid-btn" data-zip>전체 ZIP 저장</button>';
  zipBtn = r.tools.querySelector('[data-zip]');
  zipBtn.addEventListener('click', downloadZip);

  bind();
  renderChips();
  resetForSource();
  unsub = ctx.subscribe(() => {
    resetForSource();
  });

  // 작업실 클릭 → 중심점
  ctx.stage.setPointer({
    down: (p) => setFocus(p),
    move: (p) => setFocus(p),
  });
  ctx.stage.setOverlay((g, rect) => {
    if (radio('cc-fit') !== 'cover') return;
    const x = rect.x + rect.w * focus.x,
      y = rect.y + rect.h * focus.y;
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.fillStyle = '#b3623a';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
  });
}

function unmount() {
  unsub?.();
  clearTimeout(timer);
}

function resetForSource() {
  focus = { x: 0.5, y: 0.5 };
  if (!ctx.state.source) return;
  autoColor = averageColor(ctx.state.source);
  if (radio('cc-fill') === 'color') ref.fillColor.value = autoColor;
  ctx.stage.redraw();
  render();
}

function setFocus(p) {
  focus = { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) };
  if (radio('cc-fit') !== 'cover') {
    ctx.panel.querySelector('input[name="cc-fit"][value="cover"]').checked =
      true;
    syncFit();
  }
  ctx.stage.redraw();
  render();
}

/* ---------- 설정 ---------- */
const radio = (name) =>
  ctx.panel.querySelector(`input[name="${name}"]:checked`).value;
function opts() {
  return {
    fit: radio('cc-fit'),
    fill: radio('cc-fill'),
    fillColor: ref.fillColor.value,
    pad: +ref.pad.value / 100,
    badge: ref.badge.value.trim(),
    caption: ref.caption.value.trim(),
    badgePos: ref.badgePos.value,
    badgeColor: ref.badgeColor.value,
    fmt: radio('cc-fmt'),
  };
}

function syncFit() {
  ref.fillOpts.hidden = radio('cc-fit') === 'cover';
  ctx.stage.redraw();
}

function bind() {
  ctx.panel.querySelectorAll('input[name="cc-fit"]').forEach((el) =>
    el.addEventListener('change', () => {
      syncFit();
      render();
    }),
  );
  ctx.panel.querySelectorAll('input[name="cc-fill"]').forEach((el) =>
    el.addEventListener('change', () => {
      ref.colorRow.hidden = radio('cc-fill') !== 'color';
      if (radio('cc-fill') === 'color') ref.fillColor.value = autoColor;
      render();
    }),
  );
  ctx.panel
    .querySelectorAll('input[name="cc-fmt"]')
    .forEach((el) => el.addEventListener('change', render));
  ref.autoColor.addEventListener('click', () => {
    ref.fillColor.value = autoColor;
    render();
  });
  ref.pad.addEventListener('input', () => {
    ref.padOut.textContent = ref.pad.value;
    render();
  });
  ['fillColor', 'badge', 'caption', 'badgePos', 'badgeColor'].forEach((k) =>
    ref[k].addEventListener('input', render),
  );
  ref.addCustom.addEventListener('click', () => {
    const w = Math.round(+ref.cw.value),
      h = Math.round(+ref.ch.value);
    if (!(w >= 100 && w <= 4000 && h >= 100 && h <= 4000))
      return ctx.toast('가로·세로는 100~4000px 범위로 입력하세요.');
    presets.push({
      g: tab,
      id: `custom${w}x${h}`,
      name: '직접 입력',
      w,
      h,
      on: true,
      custom: true,
    });
    ref.cw.value = ref.ch.value = '';
    renderChips();
    render();
  });
}

function renderTabs() {
  ref.tabs.innerHTML = '';
  GROUPS.forEach((gr) => {
    const n = presets.filter((p) => p.g === gr.id && p.on).length;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(tab === gr.id));
    b.innerHTML = `${gr.name}${n ? ` <em>${n}</em>` : ''}`;
    b.addEventListener('click', () => {
      tab = gr.id;
      renderChips();
    });
    ref.tabs.appendChild(b);
  });
}

function renderChips() {
  renderTabs();
  ref.chips.innerHTML = '';
  presets.forEach((p, i) => {
    if (p.g !== tab) return;
    const label = document.createElement('label');
    label.className = 'chip';
    label.innerHTML = `<input type="checkbox" ${p.on ? 'checked' : ''}><span>${p.name}<small>${p.w} × ${p.h}</small></span>`;
    label.querySelector('input').addEventListener('change', (e) => {
      p.on = e.target.checked;
      renderTabs();
      render();
    });
    if (p.custom) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'chip__del';
      del.setAttribute('aria-label', `${p.w}×${p.h} 삭제`);
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.preventDefault();
        presets.splice(i, 1);
        renderChips();
        render();
      });
      label.appendChild(del);
    }
    ref.chips.appendChild(label);
  });
}

/* ---------- 그리기 ---------- */
function draw(W, H, o) {
  const src = ctx.state.source;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const iw = src.width,
    ih = src.height;
  if (o.fit === 'cover') {
    const s = Math.max(W / iw, H / ih);
    const dw = iw * s,
      dh = ih * s;
    const dx = clamp(W / 2 - dw * focus.x, W - dw, 0);
    const dy = clamp(H / 2 - dh * focus.y, H - dh, 0);
    g.drawImage(src, dx, dy, dw, dh);
  } else {
    const s = Math.min(W / iw, H / ih) * (1 - o.pad * 2);
    const dw = Math.round(iw * s),
      dh = Math.round(ih * s);
    const dx = Math.round((W - dw) / 2),
      dy = Math.round((H - dh) / 2);
    fillBackground(g, W, H, o, { dx, dy, dw, dh });
    g.drawImage(src, dx, dy, dw, dh);
  }
  drawText(g, W, H, o);
  return c;
}

function fillBackground(g, W, H, o, r) {
  const src = ctx.state.source;
  const iw = src.width,
    ih = src.height;
  if (o.fill === 'color') {
    g.fillStyle = o.fillColor;
    g.fillRect(0, 0, W, H);
  } else if (o.fill === 'blur') {
    // ctx.filter 대신 이미지를 작게 줄인 뒤 두 번 확대해 흐린 배경을 만든다.
    const s = Math.max(W / iw, H / ih) * 1.1;
    const dw = iw * s,
      dh = ih * s;
    const tiny = makeCanvas(Math.max(4, W / 32), Math.max(4, H / 32));
    const tg = tiny.getContext('2d');
    tg.imageSmoothingQuality = 'high';
    tg.drawImage(src, (W - dw) / 2 / 32, (H - dh) / 2 / 32, dw / 32, dh / 32);
    const mid = makeCanvas(Math.max(8, W / 8), Math.max(8, H / 8));
    const mg = mid.getContext('2d');
    mg.imageSmoothingQuality = 'high';
    mg.drawImage(tiny, 0, 0, mid.width, mid.height);
    g.drawImage(mid, 0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.18)';
    g.fillRect(0, 0, W, H);
  } else {
    g.fillStyle = autoColor;
    g.fillRect(0, 0, W, H);
    g.drawImage(src, 0, 0, 1, ih, 0, r.dy, r.dx + 1, r.dh);
    g.drawImage(
      src,
      iw - 1,
      0,
      1,
      ih,
      r.dx + r.dw - 1,
      r.dy,
      W - r.dx - r.dw + 1,
      r.dh,
    );
    g.drawImage(src, 0, 0, iw, 1, r.dx, 0, r.dw, r.dy + 1);
    g.drawImage(
      src,
      0,
      ih - 1,
      iw,
      1,
      r.dx,
      r.dy + r.dh - 1,
      r.dw,
      H - r.dy - r.dh + 1,
    );
    g.drawImage(src, 0, 0, 1, 1, 0, 0, r.dx + 1, r.dy + 1);
    g.drawImage(
      src,
      iw - 1,
      0,
      1,
      1,
      r.dx + r.dw - 1,
      0,
      W - r.dx - r.dw + 1,
      r.dy + 1,
    );
    g.drawImage(
      src,
      0,
      ih - 1,
      1,
      1,
      0,
      r.dy + r.dh - 1,
      r.dx + 1,
      H - r.dy - r.dh + 1,
    );
    g.drawImage(
      src,
      iw - 1,
      ih - 1,
      1,
      1,
      r.dx + r.dw - 1,
      r.dy + r.dh - 1,
      W - r.dx - r.dw + 1,
      H - r.dy - r.dh + 1,
    );
  }
}

function drawText(g, W, H, o) {
  const base = Math.min(W, H);
  const m = Math.round(base * 0.05);
  const capH = o.caption ? Math.round(base * 0.12) : 0;
  if (o.badge) {
    const fs = Math.round(base * 0.065);
    g.font = `800 ${fs}px ${FONT}`;
    const bw = g.measureText(o.badge).width + fs * 1.1,
      bh = fs * 1.7;
    const right = o.badgePos.endsWith('r'),
      bottom = o.badgePos.startsWith('b');
    const x = right ? W - m - bw : m;
    const y = bottom ? H - m - bh - capH : m;
    g.fillStyle = o.badgeColor;
    roundRect(g, x, y, bw, bh, bh / 2);
    g.fill();
    g.fillStyle = readable(o.badgeColor);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(o.badge, x + bw / 2, y + bh / 2 + fs * 0.04);
  }
  if (o.caption) {
    const fs = Math.round(base * 0.045);
    g.fillStyle = 'rgba(42,38,34,.8)';
    g.fillRect(0, H - capH, W, capH);
    g.font = `700 ${fs}px ${FONT}`;
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(o.caption, W / 2, H - capH / 2, W - m * 2);
  }
}

function readable(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 >
    160
    ? '#2a2622'
    : '#ffffff';
}

/* ---------- 결과 ---------- */
// 짧은 시간에 연속된 설정 변경은 한 번의 그리기로 묶는다.
function render() {
  clearTimeout(timer);
  timer = setTimeout(doRender, 30);
}

function doRender() {
  if (!ctx.state.source || !out) return;
  const list = presets.filter((p) => p.on);
  const info = zipBtn.parentElement.querySelector('[data-info]');
  if (!list.length) {
    out.innerHTML = '<p class="empty">채널 규격을 하나 이상 선택하세요.</p>';
    zipBtn.disabled = true;
    info.textContent = '';
    return;
  }
  zipBtn.disabled = false;
  const o = opts();
  const grid = document.createElement('div');
  grid.className = 'out-grid';
  list.forEach((p) => {
    const canvas = draw(p.w, p.h, o);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${p.name} ${p.w}×${p.h} 미리보기`);
    const card = document.createElement('article');
    card.className = 'out-card';
    card.innerHTML =
      `<div class="out-card__img"></div>` +
      `<div class="out-card__meta"><div><strong>${p.name}</strong><small>${p.w} × ${p.h}</small></div>` +
      `<div class="out-card__btns"><button type="button" class="line-btn" data-send>작업실에 적용</button><button type="button" class="line-btn" data-save>저장</button></div></div>`;
    card.querySelector('.out-card__img').appendChild(canvas);
    card
      .querySelector('[data-save]')
      .setAttribute('aria-label', `${p.name} 저장`);
    card
      .querySelector('[data-send]')
      .setAttribute('aria-label', `${p.name}을 작업실 이미지로 적용`);
    card.querySelector('[data-save]').addEventListener('click', async () => {
      saveBlob(await canvasToBlob(canvas, o.fmt), fileName(p, o.fmt));
    });
    card
      .querySelector('[data-send]')
      .addEventListener('click', () => ctx.sendToStage(canvas, { from: '03' }));
    grid.appendChild(card);
  });
  out.replaceChildren(grid);
  info.textContent = `${list.length}개 규격`;
}

const fileName = (p, fmt) =>
  `${ctx.state.name}_${p.id}_${p.w}x${p.h}.${EXT[fmt]}`;

async function downloadZip() {
  const list = presets.filter((p) => p.on);
  if (!list.length) return;
  zipBtn.disabled = true;
  zipBtn.textContent = '생성 중…';
  try {
    const o = opts();
    const files = [];
    for (const p of list)
      files.push({
        name: fileName(p, o.fmt),
        blob: await canvasToBlob(draw(p.w, p.h, o), o.fmt),
      });
    await saveZip(files, `${ctx.state.name}_channelcut.zip`);
    ctx.toast('ZIP 저장 완료');
  } catch (err) {
    console.error(err);
    ctx.toast('ZIP 생성에 실패했습니다. 이미지별 [저장]을 이용하세요.');
  } finally {
    zipBtn.disabled = false;
    zipBtn.textContent = '전체 ZIP 저장';
  }
}

export default { mount, unmount };
