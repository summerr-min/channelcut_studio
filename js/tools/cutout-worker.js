// 화면과 별도로 배경 제거를 처리함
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
      // 모델 다운로드와 배경 제거 진행 상태를 전달함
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
