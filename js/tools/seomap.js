// 06 배너 위에 지정한 영역을 이미지 기준 비율로 저장한다.
// 링크의 위치와 크기에 % 값을 사용해 배너가 줄어들어도 같은 부분을 가리킨다.
import { clamp } from '../core/image.js';
import { canvasToBlob } from '../core/download.js';

const PANEL = `
  <div class="panel-block">
    <h3>클릭 영역 <small>작업실 이미지 위 드래그</small></h3>
    <p class="hint">좌측 이미지 위를 드래그해 링크 영역을 지정하세요. 생성된 박스는 클릭해 선택하거나 드래그해 위치를 옮길 수 있습니다.</p>
    <div class="row"><button type="button" class="line-btn" data-ref="example">예시 영역 추가</button><button type="button" class="line-btn" data-ref="clear">영역 전체 초기화</button></div>
    <ol class="hs-list" data-ref="list"></ol>
  </div>
  <div class="panel-block">
    <h3>이미지 정보</h3>
    <label class="label" for="hs-src">이미지 주소(src) <small>쇼핑몰 업로드 경로로 교체</small></label>
    <input type="text" id="hs-src" data-ref="src">
    <label class="label" for="hs-alt">이미지 전체 설명(alt)</label>
    <input type="text" id="hs-alt" data-ref="alt" value="FITLUNA 겨울 기획전 메인 배너">
    <label class="check"><input type="checkbox" data-ref="ld"> 검색엔진용 JSON-LD(링크 목록) 포함</label>
  </div>`;

let ctx, ref, out, unsub, timer;
let boxes = []; // { x, y, w, h (0~1), href, label }
let sel = -1;
let act = null; // 끌기 상태 { mode: 'new'|'move', start, orig }
let previewUrl = '';
let width = 'pc';
let showBoxes = true;

function mount(c) {
  ctx = c;
  ctx.panel.innerHTML = PANEL;
  ref = {};
  ctx.panel.querySelectorAll('[data-ref]').forEach((el) => {
    ref[el.dataset.ref] = el;
  });
  out = ctx.results.show('반응형 클릭 영역 코드');

  ref.example.addEventListener('click', () => addExample(true));
  ref.clear.addEventListener('click', () => {
    boxes = [];
    sel = -1;
    update();
  });
  ['src', 'alt'].forEach((k) => ref[k].addEventListener('input', render));
  ref.ld.addEventListener('change', render);
  ctx.stage.setPointer({ down, move, up });
  ctx.stage.setOverlay(overlay);
  unsub = ctx.subscribe(onSource);
  onSource();
}

function unmount() {
  unsub?.();
  clearTimeout(timer);
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = '';
  ref = null;
}

async function onSource() {
  const src = ctx.state.source;
  if (!src || !ref) return;
  boxes = [];
  sel = -1;
  ref.src.value = `${ctx.state.name}.jpg`;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(await canvasToBlob(src, 'image/jpeg', 0.85));
  addExample(false); // 탭을 열면 예시 영역 1개로 미리보기·코드를 바로 표시
}

// 예시 영역: 가로형 배너는 오른쪽 상품, 그 밖에는 가운데 상품 자리
function addExample(more) {
  const src = ctx.state.source;
  const wide = src.width / src.height > 1.3;
  const list = wide
    ? [
        {
          x: 0.6,
          y: 0.01,
          w: 0.23,
          h: 0.96,
          href: 'https://example.com/product/black-stocking',
          label: '블랙 스타킹 상품 상세 보기',
        },
        {
          x: 0.05,
          y: 0.3,
          w: 0.42,
          h: 0.4,
          href: 'https://example.com/event/winter',
          label: '겨울 기획전 전체 상품 보기',
        },
      ]
    : [
        {
          x: 0.2,
          y: 0.2,
          w: 0.6,
          h: 0.5,
          href: 'https://example.com/product/1',
          label: '상품 상세 보기',
        },
        {
          x: 0.1,
          y: 0.76,
          w: 0.8,
          h: 0.16,
          href: 'https://example.com/event/1',
          label: '기획전 전체 상품 보기',
        },
      ];
  const next = list[boxes.length % list.length];
  boxes = more ? [...boxes, { ...next }] : [{ ...list[0] }];
  sel = boxes.length - 1;
  update();
}

/* ---------- 작업실에서 그리기 ---------- */
const inside = (b, p) =>
  p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

function down(p) {
  const hit = boxes
    .map((b, i) => i)
    .reverse()
    .find((i) => inside(boxes[i], p));
  if (hit !== undefined) {
    sel = hit;
    act = { mode: 'move', start: p, orig: { ...boxes[hit] } };
  } else {
    boxes.push({ x: p.x, y: p.y, w: 0, h: 0, href: '', label: '' });
    sel = boxes.length - 1;
    act = { mode: 'new', start: p };
  }
  ctx.stage.redraw();
}

function move(p) {
  if (!act || sel < 0) return;
  const b = boxes[sel];
  const x = clamp(p.x, 0, 1),
    y = clamp(p.y, 0, 1);
  if (act.mode === 'new') {
    b.x = Math.min(act.start.x, x);
    b.y = Math.min(act.start.y, y);
    b.w = Math.abs(x - act.start.x);
    b.h = Math.abs(y - act.start.y);
  } else {
    b.x = clamp(act.orig.x + (p.x - act.start.x), 0, 1 - b.w);
    b.y = clamp(act.orig.y + (p.y - act.start.y), 0, 1 - b.h);
  }
  ctx.stage.redraw();
}

function up() {
  if (act?.mode === 'new') {
    const b = boxes[sel];
    // 너무 작으면(그냥 클릭) 지움
    if (b.w < 0.02 || b.h < 0.02) {
      boxes.splice(sel, 1);
      sel = -1;
    }
  }
  act = null;
  update();
  if (sel >= 0)
    ref?.list
      .querySelector(`[data-i="${sel}"] input`)
      ?.focus({ preventScroll: true });
}

function overlay(g, r) {
  g.font = '700 12px "Pretendard Variable", Pretendard, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  boxes.forEach((b, i) => {
    const x = r.x + b.x * r.w,
      y = r.y + b.y * r.h,
      w = b.w * r.w,
      h = b.h * r.h;
    g.fillStyle = i === sel ? 'rgba(179,98,58,.26)' : 'rgba(179,98,58,.14)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = i === sel ? '#2a2622' : '#b3623a';
    g.lineWidth = i === sel ? 2.5 : 1.5;
    g.setLineDash(i === sel ? [] : [6, 4]);
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
    g.fillStyle = i === sel ? '#2a2622' : '#b3623a';
    g.beginPath();
    g.arc(x + 14, y + 14, 11, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(String(i + 1), x + 14, y + 14.5);
  });
}

/* ---------- 패널 목록 ---------- */
function update() {
  ctx.stage.redraw();
  renderList();
  render();
}

function renderList() {
  if (!ref) return;
  ref.clear.disabled = boxes.length === 0;
  ref.list.innerHTML = boxes
    .map(
      (b, i) => `
    <li class="hs-item ${i === sel ? 'is-sel' : ''}" data-i="${i}">
      <div class="hs-item__head"><b>영역 ${i + 1}</b><small>${pct(b.x)} · ${pct(b.y)} · ${pct(b.w)} × ${pct(b.h)}</small>
        <button type="button" class="chip__del" data-del aria-label="영역 ${i + 1} 삭제">×</button></div>
      <label class="label" for="hs-href-${i}">링크 주소</label>
      <input type="text" id="hs-href-${i}" data-k="href" inputmode="url" placeholder="https://" value="${esc(b.href)}">
      <label class="label" for="hs-label-${i}">링크 설명 <small>스크린 리더 낭독 텍스트</small></label>
      <input type="text" id="hs-label-${i}" data-k="label" placeholder="예: 블랙 스타킹 상품 보러 가기" value="${esc(b.label)}">
      ${!b.label.trim() ? '<p class="warn">링크 설명이 없으면 스크린 리더가 URL만 읽습니다.</p>' : ''}
    </li>`,
    )
    .join('');
  ref.list.querySelectorAll('.hs-item').forEach((li) => {
    const i = +li.dataset.i;
    li.addEventListener('focusin', () => {
      if (sel !== i) {
        sel = i;
        ctx.stage.redraw();
        li.parentElement
          .querySelectorAll('.hs-item')
          .forEach((x) => x.classList.toggle('is-sel', x === li));
      }
    });
    li.querySelectorAll('input').forEach((inp) =>
      inp.addEventListener('input', () => {
        boxes[i][inp.dataset.k] = inp.value;
        if (inp.dataset.k === 'label') {
          const warn = li.querySelector('.warn');
          if (inp.value.trim() && warn) warn.remove();
        }
        render();
      }),
    );
    li.querySelector('[data-del]').addEventListener('click', () => {
      boxes.splice(i, 1);
      sel = -1;
      update();
    });
  });
}

/* ---------- 코드 ---------- */
const pct = (v) => `${(Math.round(v * 10000) / 100).toString()}%`;
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function code() {
  const src = ctx.state.source;
  const links = boxes
    .map(
      (
        b,
      ) => `  <a class="hotspot__link" href="${esc(b.href || '#')}" style="left: ${pct(b.x)}; top: ${pct(b.y)}; width: ${pct(b.w)}; height: ${pct(b.h)};">
    <span class="sr-only">${esc(b.label || '링크 설명 입력')}</span>
  </a>`,
    )
    .join('\n');
  const html = `<!-- 반응형 클릭 영역: % 좌표 기준이라 이미지 크기가 바뀌어도 위치가 유지됩니다 -->
<div class="hotspot">
  <img src="${esc(ref.src.value)}" alt="${esc(ref.alt.value)}" width="${src.width}" height="${src.height}">
${links}
</div>`;
  const css = `.hotspot { position: relative; max-width: ${src.width}px; margin: 0 auto; }
.hotspot img { display: block; width: 100%; height: auto; }
.hotspot__link { position: absolute; display: block; border-radius: 4px; }
.hotspot__link:focus-visible { outline: 3px solid #b3623a; outline-offset: 2px; }
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}`;
  const ld = ref.ld.checked
    ? `<script type="application/ld+json">
${JSON.stringify(
  {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: boxes.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: b.href || '',
      name: b.label || '',
    })),
  },
  null,
  2,
)}
</script>`
    : '';
  return { html, css, ld };
}

function render() {
  clearTimeout(timer);
  timer = setTimeout(doRender, 60);
}

function doRender() {
  if (!ref || !previewUrl) return;
  if (!boxes.length) {
    out.tools.innerHTML = '';
    out.body.innerHTML =
      '<p class="empty">작업실 이미지 위를 드래그해 클릭 영역을 지정하면 미리보기와 코드가 생성됩니다.</p>';
    return;
  }
  const { html, css, ld } = code();
  const all = `<style>\n${css}\n</style>\n\n${html}${ld ? `\n\n${ld}` : ''}`;
  out.tools.innerHTML =
    '<button type="button" class="solid-btn" data-all>전체 코드 복사</button>';
  out.tools
    .querySelector('[data-all]')
    .addEventListener('click', () => copy(all, 'CSS와 HTML 복사 완료'));

  const src = ctx.state.source;
  const preview = document.createElement('div');
  preview.className = 'hs-preview';
  preview.innerHTML = `
    <div class="hs-preview__bar">
      <div class="seg" role="radiogroup" aria-label="미리보기 너비">
        <label><input type="radio" name="hs-w" value="pc" ${width === 'pc' ? 'checked' : ''}><span>PC 100%</span></label>
        <label><input type="radio" name="hs-w" value="tab" ${width === 'tab' ? 'checked' : ''}><span>태블릿 768</span></label>
        <label><input type="radio" name="hs-w" value="mo" ${width === 'mo' ? 'checked' : ''}><span>모바일 375</span></label>
      </div>
      <label class="check"><input type="checkbox" data-show ${showBoxes ? 'checked' : ''}> 영역 보기</label>
    </div>
    <div class="hs-preview__stage">
      <div class="hs-frame" data-w="${width}">
        <div class="hotspot ${showBoxes ? 'is-show' : ''}" style="max-width:${src.width}px">
          <img src="${previewUrl}" alt="${esc(ref.alt.value)}" width="${src.width}" height="${src.height}">
          ${boxes.map((b) => `<a class="hotspot__link" href="${esc(b.href || '#')}" style="left:${pct(b.x)};top:${pct(b.y)};width:${pct(b.w)};height:${pct(b.h)}"><span class="sr-only">${esc(b.label)}</span></a>`).join('')}
        </div>
      </div>
      <p class="hint">화면 너비가 바뀌어도 클릭 영역이 이미지 비율에 맞춰 함께 조정됩니다. 미리보기에서는 링크 이동 없이 URL만 표시합니다.</p>
    </div>`;
  preview.querySelectorAll('input[name="hs-w"]').forEach((el) =>
    el.addEventListener('change', () => {
      width = el.value;
      preview.querySelector('.hs-frame').dataset.w = width;
    }),
  );
  preview.querySelector('[data-show]').addEventListener('change', (e) => {
    showBoxes = e.target.checked;
    preview.querySelector('.hotspot').classList.toggle('is-show', showBoxes);
  });
  preview.querySelectorAll('.hotspot__link').forEach((a, i) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      ctx.toast(`영역 ${i + 1} → ${boxes[i].href || '(주소 없음)'}`);
    }),
  );

  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.innerHTML = `<b>적용 방법</b> 카페24·아임웹 등 쇼핑몰 빌더나 자사몰의 <b>HTML 편집</b> 화면에 아래 코드를 그대로 붙여 넣습니다. <code>src</code>는 쇼핑몰에 업로드한 이미지 경로로 교체합니다. CSS 입력란이 따로 있으면 CSS는 해당 영역에, 없으면 <code>&lt;style&gt;</code> 태그째 함께 붙여 넣습니다.`;

  const blocks = [
    ['HTML', html],
    ['CSS', css],
  ];
  if (ld) blocks.push(['JSON-LD', ld]);
  const codes = blocks.map(([name, text]) => {
    const box = document.createElement('div');
    box.className = 'code';
    box.innerHTML = `<div class="code__head"><h4>${name}</h4><button type="button" class="line-btn" data-copy>${name} 복사</button></div><pre><code></code></pre>`;
    box.querySelector('code').textContent = text;
    box
      .querySelector('[data-copy]')
      .addEventListener('click', () => copy(text, `${name} 복사 완료`));
    return box;
  });
  out.body.replaceChildren(preview, tip, ...codes);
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
  ctx.toast(msg);
}

export default { mount, unmount };
