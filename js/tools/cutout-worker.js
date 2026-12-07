// 배경 제거 연산을 화면을 그리는 메인 스레드와 분리한다.
const LIB = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
let lib;

self.onmessage = async (e) => {
  const { id, blob } = e.data;
  try {
    lib ??= await import(LIB);
    const t0 = performance.now();
    const out = await lib.removeBackground(blob, {
      model: 'isnet_quint8',
      device: 'cpu',
      output: { format: 'image/png' },
      // key 예: 'fetch:/models/isnet_quint8', 'compute:inference'
      progress: (key, cur, total) =>
        self.postMessage({ id, type: 'progress', key, cur, total }),
    });
    self.postMessage({
      id,
      type: 'done',
      blob: out,
      ms: Math.round(performance.now() - t0),
    });
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      message: String(err?.message || err),
    });
  }
};
