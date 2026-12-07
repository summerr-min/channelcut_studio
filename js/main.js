// 채널컷 스튜디오: 화면 틀, 샘플·업로드, 도구 전환
import {
  state,
  setSource,
  resetSource,
  undo,
  subscribe,
} from './core/state.js';
import { fileToCanvas, urlToCanvas, safeName, hasAlpha } from './core/image.js';
import * as stage from './core/stage.js';

const $ = (id) => document.getElementById(id);

/* ---------- 샘플 (연습용 가칭 브랜드 FITLUNA 이미지만) ---------- */
const SAMPLES = [
  { file: 'camisole.jpg', label: '캐미솔 상품컷', short: '캐미솔' },
  {
    file: 'stocking_black.jpg',
    label: '블랙 스타킹 단독컷 (배경 제거 테스트용)',
    short: '스타킹 단독컷',
  },
  {
    file: 'detail_long_sample.png',
    label: '긴 상세페이지 860×2520 (분할 테스트용)',
    short: '긴 상세페이지',
  },
  {
    file: 'banner_clean.jpg',
    label: '메인 배너 (클릭 영역 테스트용)',
    short: '메인 배너',
  },
  { file: 'model_earring.jpg', label: '귀걸이 모델컷', short: '모델컷' },
];

/* ---------- 도구 6칸 ---------- */
const ICON = {
  cutout:
    '<path d="M6 3v4M3 6h4M18 3v4M21 6h-4M6 21v-4M3 18h4M18 21v-4M21 18h-4" /><path d="M9 16c0-3 1.5-6 3-8 1.5 2 3 5 3 8a3 3 0 0 1-6 0Z" />',
  composer:
    '<rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 15l3-3 2 2 3-4 3 5" /><circle cx="17" cy="8.5" r="1.4" />',
  channelcut:
    '<rect x="3" y="4" width="8" height="8" rx="1.5" /><rect x="13" y="4" width="8" height="5" rx="1.5" /><rect x="13" y="11" width="8" height="9" rx="1.5" /><rect x="3" y="14" width="8" height="6" rx="1.5" />',
  slicer:
    '<rect x="6" y="2.5" width="12" height="19" rx="2" /><path d="M3 9h18M3 15h18" stroke-dasharray="2 2" />',
  palette:
    '<circle cx="12" cy="12" r="9" /><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" opacity=".25" />',
  seomap:
    '<rect x="3" y="4" width="18" height="16" rx="2" /><rect x="6" y="8" width="7" height="5" rx="1" stroke-dasharray="2 1.5" /><path d="M15 15l4 4M15 15h3M15 15v3" />',
};
const TOOLS = [
  {
    id: 'cutout',
    no: '01',
    title: '배경 제거',
    desc: '투명 누끼 · 여백 재단 · 바닥 그림자',
    ready: true,
    load: () => import('./tools/cutout.js'),
  },
  {
    id: 'composer',
    no: '02',
    title: '배너·뱃지 합성',
    desc: '무드 프리셋 · 프로모션 뱃지 · 타이포',
    ready: true,
    load: () => import('./tools/composer.js'),
  },
  {
    id: 'channelcut',
    no: '03',
    title: '채널별 규격 변환',
    desc: '커머스 · SNS 멀티 규격 일괄 리사이즈',
    ready: true,
    load: () => import('./tools/channelcut.js'),
  },
  {
    id: 'slicer',
    no: '04',
    title: '상세 분할·압축',
    desc: '긴 상세페이지 컷 분할 · WebP 경량화',
    ready: true,
    load: () => import('./tools/slicer.js'),
  },
  {
    id: 'palette',
    no: '05',
    title: '색 추출·대비 점검',
    desc: '주요 색상 추출 · WCAG 4.5:1 보정',
    ready: true,
    load: () => import('./tools/palette.js'),
  },
  {
    id: 'seomap',
    no: '06',
    title: '반응형 클릭 영역',
    desc: '% 좌표 링크 오버레이 · 대체 텍스트',
    ready: true,
    load: () => import('./tools/seomap.js'),
  },
];

let current = null; // { id, mod }
let switching = 0;

function renderTools() {
  const grid = $('toolGrid');
  grid.innerHTML = '';
  TOOLS.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tool-card';
    b.id = `tab-${t.id}`;
    b.dataset.id = t.id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', 'false');
    b.setAttribute('aria-controls', 'toolPanel');
    b.tabIndex = -1;
    b.innerHTML =
      `<span class="tool-card__no">${t.no}</span>` +
      `<svg class="tool-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[t.id]}</svg>` +
      `<span class="tool-card__title">${t.title}</span>` +
      `<span class="tool-card__desc">${t.desc}</span>`;
    b.addEventListener('click', () => openTool(t.id));
    grid.appendChild(b);
  });
  // 탭 목록 키보드: 화살표·Home·End로 이동, Enter·Space로 열기(버튼 기본 동작)
  grid.addEventListener('keydown', (e) => {
    const cards = [...grid.querySelectorAll('.tool-card')];
    const i = cards.indexOf(document.activeElement);
    if (i < 0) return;
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const move = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: cols,
      ArrowUp: -cols,
      Home: -i,
      End: cards.length - 1 - i,
    }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    const next = cards[(i + move + cards.length) % cards.length];
    cards.forEach((c) => {
      c.tabIndex = c === next ? 0 : -1;
    });
    next.focus();
  });
}

async function openTool(id) {
  const t = TOOLS.find((x) => x.id === id);
  if (!t) return;
  document.querySelectorAll('.tool-card').forEach((b) => {
    const on = b.dataset.id === id;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  $('toolPanel').setAttribute('aria-labelledby', `tab-${id}`);
  const ticket = ++switching;
  current?.mod?.unmount?.();
  current = null;
  stage.setOverlay(null);
  stage.setPointer(null);
  results.hide();
  const panel = $('toolPanel');
  if (!t.ready) {
    panel.innerHTML = `<div class="soon-box"><strong>${t.no} ${t.title}</strong><br>준비 중</div>`;
    return;
  }
  panel.innerHTML = '<p class="hint">도구 불러오는 중…</p>';
  try {
    const mod = (await t.load()).default;
    if (ticket !== switching) return; // 그 사이 다른 도구를 눌렀으면 무시
    panel.innerHTML = '';
    current = { id, mod };
    mod.mount(context(panel));
  } catch (err) {
    console.error(err);
    panel.innerHTML =
      '<div class="soon-box">도구를 불러오지 못했습니다. 새로고침 후 다시 시도하세요.</div>';
  }
}

/* ---------- 도구에 넘겨주는 공용 기능 ---------- */
const results = {
  show(title) {
    $('resultName').textContent = title;
    $('resultSheet').hidden = false;
    return { body: $('results'), tools: $('resultTools') };
  },
  hide() {
    $('resultSheet').hidden = true;
    $('results').innerHTML = '';
    $('resultTools').innerHTML = '';
  },
};

function context(panel) {
  return {
    panel,
    results,
    stage,
    state,
    toast,
    subscribe,
    loadSample: (file) => loadSample(SAMPLES.findIndex((x) => x.file === file)),
    // 결과를 작업실 이미지로 보내고(다음 도구의 원본), 원하면 그 도구를 바로 엶
    sendToStage(canvas, { from, next } = {}) {
      setSource(canvas, { name: state.name, from });
      toast(
        '작업실 이미지로 적용했습니다. 다른 도구에서 이어서 작업할 수 있습니다.',
      );
      if (next) openTool(next);
    },
  };
}

/* ---------- 샘플·업로드 ---------- */
function renderSamples() {
  const list = $('sampleList');
  SAMPLES.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sample';
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', `샘플: ${s.label}`);
    b.title = s.label;
    b.innerHTML = `<img src="assets/samples/${s.file}" alt="" decoding="async"><span>${s.short}</span>`;
    b.addEventListener('click', () => loadSample(i));
    list.appendChild(b);
  });
}

async function loadSample(i) {
  const s = SAMPLES[i];
  if (!s) return;
  try {
    const c = await urlToCanvas(`assets/samples/${s.file}`);
    resetSource(c, { name: safeName(s.file), from: 'sample' });
    document
      .querySelectorAll('.sample')
      .forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  } catch (err) {
    toast(err.message);
  }
}

async function loadFile(file) {
  try {
    const c = await fileToCanvas(file);
    resetSource(c, { name: safeName(file.name || 'image'), from: 'upload' });
    document
      .querySelectorAll('.sample')
      .forEach((b) => b.setAttribute('aria-pressed', 'false'));
    toast('내 이미지로 교체했습니다.');
  } catch (err) {
    toast(err.message);
  }
}

$('uploadBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => {
  loadFile(e.target.files[0]);
  e.target.value = '';
});
$('undoBtn').addEventListener('click', () => {
  if (undo()) toast('이전 상태로 되돌렸습니다.');
});

const stageEl = $('stage');
['dragenter', 'dragover'].forEach((t) =>
  stageEl.addEventListener(t, (e) => {
    e.preventDefault();
    $('stageDrop').hidden = false;
  }),
);
['dragleave', 'drop'].forEach((t) =>
  stageEl.addEventListener(t, (e) => {
    e.preventDefault();
    $('stageDrop').hidden = true;
  }),
);
stageEl.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));
window.addEventListener('paste', (e) => {
  if (e.target.closest?.('input, textarea')) return;
  const item = [...(e.clipboardData?.items || [])].find((i) =>
    i.type.startsWith('image/'),
  );
  if (item) loadFile(item.getAsFile());
});

subscribe((s) => {
  // 투명 픽셀이 있는 이미지일 때만 작업실 바탕을 투명 격자로
  if (s.source) $('stage').classList.toggle('is-alpha', hasAlpha(s.source));
  const fromText =
    { sample: '샘플', upload: '내 이미지' }[s.from] ||
    (s.from ? `${s.from} 결과` : '');
  $('stageMeta').textContent = s.source
    ? `${s.source.width} × ${s.source.height}px${fromText ? ' · ' + fromText : ''}`
    : '';
  $('undoBtn').disabled = s.history.length === 0;
});

/* ---------- 정보 창·알림 ---------- */
// 스크롤과 함께 키보드 초점도 설명 섹션으로 옮긴다.
$('infoBtn').addEventListener('click', (e) => {
  e.preventDefault();
  const about = $('about');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  about.scrollIntoView({
    behavior: reduce ? 'auto' : 'smooth',
    block: 'start',
  });
  about.focus({ preventScroll: true });
});

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2800);
}

/* ---------- 시작 ---------- */
renderTools();
renderSamples();
await loadSample(0);
openTool('composer');
