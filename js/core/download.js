// 저장 도우미 (개별 파일, ZIP)

export const EXT = {
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/png': 'png',
};

export function canvasToBlob(canvas, type = 'image/png', quality = 0.9) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error('이미지를 생성하지 못했습니다.')),
      type,
      type === 'image/png' ? undefined : quality,
    );
  });
}

export function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// files: [{ name, blob }]
export async function saveZip(files, zipName) {
  // JSZip은 index.html에서 일반 스크립트로 먼저 불러옴 (폴더 안 파일이라 외부 차단에도 동작)
  if (typeof window.JSZip === 'undefined')
    throw new Error('ZIP 기능을 불러오지 못했습니다.');
  const zip = new window.JSZip();
  files.forEach((f) => zip.file(f.name, f.blob));
  saveBlob(await zip.generateAsync({ type: 'blob' }), zipName);
}
