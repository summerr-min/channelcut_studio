// 현재 이미지와 되돌리기 기록을 도구 사이에서 공유함

const MAX_HISTORY = 6;
const listeners = new Set();

export const state = {
  source: null, // HTMLCanvasElement
  name: 'image', // 저장할 때 쓸 기본 이름
  from: '', // 샘플이나 업로드 또는 도구 결과 구분
  history: [], // 이전 이미지와 이름 및 출처
};

export function setSource(canvas, { name = state.name, from = '' } = {}) {
  if (state.source) {
    state.history.push({
      source: state.source,
      name: state.name,
      from: state.from,
    });
    if (state.history.length > MAX_HISTORY) state.history.shift();
  }
  state.source = canvas;
  state.name = name;
  state.from = from;
  emit();
}

// 샘플이나 내 사진을 새로 열면 기록을 비움
export function resetSource(canvas, { name, from }) {
  state.history = [];
  state.source = canvas;
  state.name = name;
  state.from = from;
  emit();
}

export function undo() {
  const prev = state.history.pop();
  if (!prev) return false;
  Object.assign(state, prev);
  emit();
  return true;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  listeners.forEach((fn) => fn(state));
}
