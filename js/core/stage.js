// 작업 이미지를 그리고 이미지 기준 좌표를 도구에 넘김
import { state, subscribe } from './state.js';

const wrap = document.getElementById('stage');
const canvas = document.getElementById('stageCanvas');
const g = canvas.getContext('2d');

let overlay = null; // 이미지 위에 표시를 그리는 함수
let pointer = null; // 0부터 1까지의 이미지 좌표를 받는 함수
let rect = { x: 0, y: 0, w: 0, h: 0, scale: 1 }; // 화면에서 이미지가 그려진 위치와 크기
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

// 이미지 위에 중심점이나 분할선 등을 표시할 때 사용함
export function setOverlay(fn) {
  overlay = fn;
  redraw();
}

// 클릭이나 드래그 위치를 이미지 기준 비율로 넘김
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

// 화면 기준 이미지 위치와 크기를 돌려줌
export const getRect = () => rect;
