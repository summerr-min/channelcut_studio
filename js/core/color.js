// 색 계산: RGB ↔ Lab, WCAG 명도 대비, k-means 주요 색 추출
import { makeCanvas } from './image.js';

export const hex = (c) =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
export const fromHex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const lin = (v) => {
  v /= 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const unlin = (v) =>
  255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

// 사람 눈에 비슷한 색끼리 묶이도록 Lab 공간을 사용
export function toLab([r, g, b]) {
  const R = lin(r),
    G = lin(g),
    B = lin(b);
  const f = (t) =>
    t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = f(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function toRgb([L, a, b]) {
  const fy = (L + 16) / 116,
    fx = fy + a / 500,
    fz = fy - b / 200;
  const inv = (t) =>
    t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
  const X = inv(fx) * 0.95047,
    Y = inv(fy),
    Z = inv(fz) * 1.08883;
  return [
    unlin(X * 3.2406 + Y * -1.5372 + Z * -0.4986),
    unlin(X * -0.9689 + Y * 1.8758 + Z * 0.0415),
    unlin(X * 0.0557 + Y * -0.204 + Z * 1.057),
  ].map((v) => Math.round(Math.max(0, Math.min(255, v))));
}

// WCAG 2.x 명도 대비
export const luminance = ([r, g, b]) =>
  0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a, b) => {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
export const WHITE = [255, 255, 255];
export const INK = [42, 38, 34];
export const onColor = (bg) =>
  ratio(bg, WHITE) >= ratio(bg, INK) ? WHITE : INK;

// Lab의 a, b 값을 유지하면서 밝기(L)를 조정해 대비를 맞춘다.
export function fixContrast(fg, bg, target = 4.5) {
  if (ratio(fg, bg) >= target) return fg;
  const lab = toLab(fg);
  const dir = luminance(bg) > 0.18 ? -1 : 1; // 밝은 바탕이면 글자를 어둡게
  for (let L = lab[0]; L >= 0 && L <= 100; L += dir * 0.5) {
    const c = toRgb([L, lab[1], lab[2]]);
    if (ratio(c, bg) >= target) return c;
  }
  return dir < 0 ? [0, 0, 0] : WHITE;
}

const d2 = (p, q) =>
  (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

// 사진 → 투명한 곳을 뺀 작은 픽셀 목록(Lab)
export function samplePixels(src, max = 140) {
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const c = makeCanvas(src.width * k, src.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const pts = [];
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] > 200) pts.push(toLab([d[i], d[i + 1], d[i + 2]]));
  return pts;
}

// 기존 중심점에서 멀리 떨어진 색부터 고른다. 난수를 쓰지 않아 초기값이 일정하다.
export function kmeans(pts, k) {
  if (!pts.length) return [];
  const cents = [pts[Math.floor(pts.length / 2)]];
  while (cents.length < k) {
    let best = -1,
      bi = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const d = Math.min(...cents.map((c) => d2(pts[i], c)));
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    cents.push(pts[bi]);
  }
  const assign = new Int32Array(pts.length).fill(-1);
  for (let it = 0; it < 15; it++) {
    const sum = cents.map(() => [0, 0, 0, 0]);
    let moved = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let bj = 0,
        bd = Infinity;
      for (let j = 0; j < cents.length; j++) {
        const d = d2(p, cents[j]);
        if (d < bd) {
          bd = d;
          bj = j;
        }
      }
      if (assign[i] !== bj) moved++;
      assign[i] = bj;
      const s = sum[bj];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    }
    sum.forEach((s, j) => {
      if (s[3]) cents[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
    if (!moved) break;
  }
  const count = cents.map(() => 0);
  assign.forEach((j) => count[j]++);
  return cents
    .map((lab, j) => ({ lab, rgb: toRgb(lab), share: count[j] / pts.length }))
    .filter((c) => c.share > 0)
    .sort((a, b) => b.share - a.share);
}

export const chroma = (lab) => Math.hypot(lab[1], lab[2]);
