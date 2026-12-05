/* lheic.com 공통 이미지 도구 유틸 — 모든 처리는 브라우저 안에서만 이루어집니다. */
(() => {
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return '-';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function isHeic(file) {
    const name = (file.name || '').toLowerCase();
    return name.endsWith('.heic') || name.endsWith('.heif') ||
      file.type === 'image/heic' || file.type === 'image/heif';
  }

  async function decodeBlob(blob) {
    if ('createImageBitmap' in window) {
      try {
        return await createImageBitmap(blob, { imageOrientation: 'from-image' });
      } catch (err) {
        // 일부 브라우저/포맷은 createImageBitmap을 지원하지 않음 → <img>로 재시도
      }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('이미지를 읽을 수 없습니다. 파일이 손상되었거나 지원하지 않는 형식입니다.'));
        img.src = url;
      });
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // HEIC/HEIF는 브라우저가 직접 못 읽으므로 heic2any(WASM)로 먼저 PNG로 푼다.
  async function decodeFile(file) {
    let source = file;
    if (isHeic(file)) {
      if (typeof window.heic2any !== 'function') {
        throw new Error('HEIC 파일은 이 도구에서 바로 열 수 없습니다. 먼저 HEIC → JPG 변환기로 변환해 주세요.');
      }
      const out = await window.heic2any({ blob: file, toType: 'image/png' });
      source = Array.isArray(out) ? out[0] : out;
    }
    const bitmap = await decodeBlob(source);
    return { bitmap, width: bitmap.width, height: bitmap.height };
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  // 대상 사각형을 꽉 채우고 넘치는 부분을 중앙 기준으로 잘라낸다 (증명사진 비율 맞추기)
  function drawCover(ctx, bitmap, width, height) {
    const scale = Math.max(width / bitmap.width, height / bitmap.height);
    const dw = bitmap.width * scale;
    const dh = bitmap.height * scale;
    ctx.drawImage(bitmap, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }

  // 비율을 유지하며 대상 사각형 안에 맞추고 남는 곳을 배경색으로 채운다
  function drawContain(ctx, bitmap, width, height, background) {
    ctx.fillStyle = background || '#ffffff';
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width / bitmap.width, height / bitmap.height);
    const dw = bitmap.width * scale;
    const dh = bitmap.height * scale;
    ctx.drawImage(bitmap, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('이미지를 다시 저장하지 못했습니다. 다른 형식으로 시도해 주세요.'));
      }, type, quality);
    });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
  }

  function baseName(name) {
    return String(name || 'image').replace(/\.[^.]+$/, '');
  }

  window.Toolkit = {
    formatBytes,
    isHeic,
    decodeFile,
    makeCanvas,
    drawCover,
    drawContain,
    canvasToBlob,
    downloadBlob,
    escapeHtml,
    baseName
  };
})();
