// 이미지 불러오기·변환 도우미

export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_PIXELS = 50e6;
const TYPES = /^image\/(png|jpeg|webp)$/;

// 파일을 캔버스로 변환한다. 오류 메시지는 화면에 그대로 표시한다.
export async function fileToCanvas(file) {
  if (!file) throw new Error('파일이 없습니다.');
  if (!TYPES.test(file.type))
    throw new Error('PNG, JPG, WebP 이미지만 열 수 있습니다.');
  if (file.size > MAX_BYTES) throw new Error('20MB 이하 이미지만 지원합니다.');
  const img = await loadImage(URL.createObjectURL(file), true);
  if (img.naturalWidth * img.naturalHeight > MAX_PIXELS)
    throw new Error('5천만 화소 이하 이미지만 지원합니다.');
  return imageToCanvas(img);
}

export async function urlToCanvas(url) {
  return imageToCanvas(await loadImage(url, false));
}

function loadImage(src, revoke) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (revoke) URL.revokeObjectURL(src);
      resolve(img);
    };
    img.onerror = () => {
      if (revoke) URL.revokeObjectURL(src);
      reject(new Error('이미지를 열지 못했습니다.'));
    };
    img.src = src;
  });
}

export function imageToCanvas(img) {
  const c = makeCanvas(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
  );
  c.getContext('2d').drawImage(img, 0, 0);
  return c;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function cloneCanvas(src) {
  const c = makeCanvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

export function averageColor(src) {
  const c = makeCanvas(1, 1);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0, 1, 1);
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
  return '#' + [r, gr, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// 축소한 작업 이미지에서 투명 픽셀이 있는지 확인한다.
export function hasAlpha(src) {
  const s = 64;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0, s, s);
  const d = g.getImageData(0, 0, s, s).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

export function safeName(name) {
  return (
    (name || 'image')
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w가-힣-]+/g, '_')
      .slice(0, 40) || 'image'
  );
}

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
