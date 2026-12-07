// 개별 파일과 ZIP 저장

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

// 파일 이름과 데이터를 받아 ZIP으로 묶음
export async function saveZip(files, zipName) {
  // JSZip은 프로젝트에 포함된 파일에서 먼저 불러옴
  if (typeof window.JSZip === 'undefined')
    throw new Error('ZIP 기능을 불러오지 못했습니다.');
  const zip = new window.JSZip();
  files.forEach((f) => zip.file(f.name, f.blob));
  saveBlob(await zip.generateAsync({ type: 'blob' }), zipName);
}
