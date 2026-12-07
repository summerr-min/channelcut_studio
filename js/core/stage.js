// 작업 이미지를 그리고 도구에 이미지 기준 포인터 좌표를 전달한다.
import { state, subscribe } from './state.js';

const wrap = document.getElementById('stage');
const canvas = document.getElementById('stageCanvas');
const g = canvas.getContext('2d');

let overlay = null; // (g, rect) => void  도구가 이미지 위에 그릴 것
let pointer = null; // { down, move, up } 이미지 좌표(0~1)를 받는 도구 핸들러
let rect = { x: 0, y: 0, w: 0, h: 0, scale: 1 }; // 화면 안에서 이미지가 그려진 위치(CSS px)
let timer = 0;

export function redraw() {
  clearTimeout(timer);
  timer = setTimeout(draw, 16);
}

function draw() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = wrap.clientWidth,
    ch = wrap.clientHeight;
  if (
    canvas.width !== Math.round(cw * dpr) ||
    canvas.height !== Math.round(ch * dpr)
  ) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cw, ch);
  const src = state.source;
  if (!src) return;
  const pad = 20;
  const scale = Math.min(
    (cw - pad * 2) / src.width,
    (ch - pad * 2) / src.height,
    4,
  );
  const w = src.width * scale,
    h = src.height * scale;
  rect = { x: (cw - w) / 2, y: (ch - h) / 2, w, h, scale };
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, rect.x, rect.y, w, h);
  if (overlay) {
    g.save();
    overlay(g, rect);
    g.restore();
  }
}

// 도구가 표시(중심점, 분할선, 클릭 영역 등)를 그릴 때 사용
export function setOverlay(fn) {
  overlay = fn;
  redraw();
}

// 도구가 클릭·드래그 위치를 받을 때 사용. 좌표는 이미지 기준 0~1
export function setPointer(handlers) {
  pointer = handlers;
  wrap.classList.toggle('is-pick', !!handlers);
}

function toImage(e) {
  const b = canvas.getBoundingClientRect();
  const x = (e.clientX - b.left - rect.x) / rect.w;
  const y = (e.clientY - b.top - rect.y) / rect.h;
  return { x, y, inside: x >= 0 && x <= 1 && y >= 0 && y <= 1 };
}

let dragging = false;
canvas.addEventListener('pointerdown', (e) => {
  if (!pointer || !state.source) return;
  const p = toImage(e);
  if (!p.inside) return;
  dragging = true;
  canvas.setPointerCapture(e.pointerId);
  pointer.down?.(p);
});
canvas.addEventListener('pointermove', (e) => {
  if (dragging && pointer) pointer.move?.(toImage(e));
});
canvas.addEventListener('pointerup', (e) => {
  if (!dragging) return;
  dragging = false;
  pointer?.up?.(toImage(e));
});

new ResizeObserver(redraw).observe(wrap);
subscribe(redraw);

// 화면 안에서 이미지가 그려진 위치(CSS px). 끌기 허용 범위 계산 등에 사용
export const getRect = () => rect;
