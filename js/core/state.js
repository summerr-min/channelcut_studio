// 현재 이미지와 되돌리기 기록을 공유한다. 도구에서 적용한 결과가 다음 도구의 입력이 된다.

const MAX_HISTORY = 6;
const listeners = new Set();

export const state = {
  source: null, // HTMLCanvasElement
  name: 'image', // 저장 파일 이름에 쓰는 기본 이름
  from: '', // 어디서 온 이미지인지 (sample / upload / 도구 번호)
  history: [], // 이전 단계 { source, name, from }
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

// 샘플·업로드처럼 새로 시작할 때는 기록을 비움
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
