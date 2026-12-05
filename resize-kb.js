/* /resize-kb — 사진 용량(KB)·픽셀 규격 맞추기. 서버 없이 Canvas 재인코딩으로 처리합니다. */
(() => {
  const T = window.Toolkit;

  const dropzone = document.getElementById('resizeDrop');
  const fileInput = document.getElementById('resizeInput');
  const fileNameEl = document.getElementById('resizeSelected');
  const targetKbEl = document.getElementById('targetKb');
  const widthEl = document.getElementById('targetWidth');
  const heightEl = document.getElementById('targetHeight');
  const fitEl = document.getElementById('fitMode');
  const formatEl = document.getElementById('outFormat');
  const runBtn = document.getElementById('resizeRun');
  const statusEl = document.getElementById('resizeStatus');
  const resultBox = document.getElementById('resizeResult');
  const outNameEl = document.getElementById('resizeOutName');
  const badgeEl = document.getElementById('resizeBadge');
  const origSizeEl = document.getElementById('resizeOrigSize');
  const newSizeEl = document.getElementById('resizeNewSize');
  const dimsEl = document.getElementById('resizeDims');
  const qualityEl = document.getElementById('resizeQuality');
  const previewEl = document.getElementById('resizePreview');
  const downloadEl = document.getElementById('resizeDownload');
  const noteEl = document.getElementById('resizeNote');

  const state = { file: null, url: null, blob: null };
  let busy = false;

  // ---------- 파일 선택 ----------
  dropzone.setAttribute('tabindex', '0');
  dropzone.setAttribute('role', 'button');
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  ['dragenter', 'dragover'].forEach((evt) => dropzone.addEventListener(evt, (e) => {
    e.preventDefault(); dropzone.classList.add('dragover');
  }));
  ['dragleave', 'drop'].forEach((evt) => dropzone.addEventListener(evt, (e) => {
    e.preventDefault(); dropzone.classList.remove('dragover');
  }));
  dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) selectFile(file);
  });
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) selectFile(file);
    fileInput.value = '';
  });

  // ---------- 규격 프리셋 ----------
  document.querySelectorAll('.chip[data-kb]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip[data-kb]').forEach((c) => {
        c.classList.remove('active');
        c.setAttribute('aria-pressed', 'false');
      });
      chip.classList.add('active');
      chip.setAttribute('aria-pressed', 'true');
      targetKbEl.value = chip.dataset.kb;
      widthEl.value = chip.dataset.w || '';
      heightEl.value = chip.dataset.h || '';
      fitEl.value = chip.dataset.fit || 'cover';
      if (state.file) process();
    });
  });

  runBtn.addEventListener('click', () => { if (state.file) process(); });

  function selectFile(file) {
    if (!file.type.startsWith('image/') && !T.isHeic(file)) {
      showStatus('이미지 파일(JPG·PNG·WebP·HEIC)을 선택해 주세요.', true);
      return;
    }
    state.file = file;
    fileNameEl.textContent = file.name;
    fileNameEl.hidden = false;
    runBtn.hidden = false;
    process();
  }

  function showStatus(message, isError) {
    statusEl.hidden = false;
    statusEl.textContent = message;
    statusEl.className = isError ? 'status status-error' : 'status';
  }

  function readTargetKb() {
    const value = parseFloat(targetKbEl.value);
    if (!Number.isFinite(value) || value <= 0) return 100;
    return Math.min(Math.max(value, 5), 20000);
  }

  function readPixels(el) {
    const value = parseInt(el.value, 10);
    return Number.isFinite(value) && value > 0 ? Math.min(value, 8000) : null;
  }

  // 품질을 이분 탐색해 목표 용량 이하로 맞춘다.
  async function encodeUnderTarget(canvas, type, targetBytes) {
    const highest = await T.canvasToBlob(canvas, type, 0.95);
    if (highest.size <= targetBytes) return { blob: highest, quality: 0.95, ok: true };

    let lo = 0.3;
    let hi = 0.95;
    let best = null;
    let bestQ = 0;
    for (let i = 0; i < 7; i++) {
      const q = (lo + hi) / 2;
      const blob = await T.canvasToBlob(canvas, type, q);
      if (blob.size <= targetBytes) { best = blob; bestQ = q; lo = q; } else { hi = q; }
    }
    if (best) return { blob: best, quality: bestQ, ok: true };

    const floor = await T.canvasToBlob(canvas, type, 0.3);
    return { blob: floor, quality: 0.3, ok: floor.size <= targetBytes };
  }

  function draw(canvas, bitmap, fixedSize) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (!fixedSize) {
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } else if (fitEl.value === 'contain') {
      T.drawContain(ctx, bitmap, canvas.width, canvas.height, '#ffffff');
    } else {
      T.drawCover(ctx, bitmap, canvas.width, canvas.height);
    }
  }

  async function process() {
    if (busy || !state.file) return;
    busy = true;
    runBtn.disabled = true;
    showStatus('처리 중… 파일은 이 브라우저 밖으로 나가지 않습니다.');

    try {
      const targetKb = readTargetKb();
      const targetBytes = targetKb * 1024;
      const type = formatEl.value === 'webp' ? 'image/webp' : 'image/jpeg';
      const ext = type === 'image/webp' ? 'webp' : 'jpg';

      const { bitmap } = await T.decodeFile(state.file);

      const wantW = readPixels(widthEl);
      const wantH = readPixels(heightEl);
      const fixedSize = !!(wantW && wantH);

      let outW = wantW || (wantH ? Math.round(bitmap.width * (wantH / bitmap.height)) : bitmap.width);
      let outH = wantH || (wantW ? Math.round(bitmap.height * (wantW / bitmap.width)) : bitmap.height);
      outW = Math.max(1, outW);
      outH = Math.max(1, outH);

      let canvas = T.makeCanvas(outW, outH);
      draw(canvas, bitmap, fixedSize);
      let encoded = await encodeUnderTarget(canvas, type, targetBytes);

      // 픽셀 규격을 지정하지 않았을 때만, 목표 용량에 닿을 때까지 크기를 줄인다.
      let shrinkCount = 0;
      while (!encoded.ok && !fixedSize && shrinkCount < 8 && Math.min(outW, outH) > 80) {
        outW = Math.max(1, Math.round(outW * 0.85));
        outH = Math.max(1, Math.round(outH * 0.85));
        canvas = T.makeCanvas(outW, outH);
        draw(canvas, bitmap, false);
        encoded = await encodeUnderTarget(canvas, type, targetBytes);
        shrinkCount++;
      }

      if (state.url) URL.revokeObjectURL(state.url);
      state.blob = encoded.blob;
      state.url = URL.createObjectURL(encoded.blob);

      const name = `${T.baseName(state.file.name)}_${outW}x${outH}.${ext}`;
      outNameEl.textContent = name;
      origSizeEl.textContent = T.formatBytes(state.file.size);
      newSizeEl.textContent = T.formatBytes(encoded.blob.size);
      dimsEl.textContent = `${bitmap.width}×${bitmap.height} → ${outW}×${outH}`;
      qualityEl.textContent = type === 'image/webp' ? `WebP ${encoded.quality.toFixed(2)}` : `JPG ${encoded.quality.toFixed(2)}`;

      const met = encoded.blob.size <= targetBytes;
      badgeEl.className = `badge ${met ? 'badge-ok' : 'badge-warn'}`;
      badgeEl.textContent = met
        ? `목표 달성 · ${targetKb}KB 이하`
        : `목표 미달 · 최소 ${T.formatBytes(encoded.blob.size)}`;

      if (met) {
        noteEl.hidden = true;
      } else {
        noteEl.hidden = false;
        noteEl.innerHTML = fixedSize
          ? '<strong>픽셀 규격을 유지한 채로는 목표 용량에 닿지 못했습니다.</strong> 규격 픽셀을 지키는 것이 우선이라 크기를 줄이지 않았습니다. 기관이 픽셀을 정하지 않았다면 가로·세로 칸을 비우고 다시 시도해 보세요.'
          : '<strong>이 사진은 목표 용량까지 줄이지 못했습니다.</strong> 이미 단순한 사진이라 압축 여지가 적습니다. 목표 KB를 조금 올리거나 가로 픽셀을 직접 지정해 보세요.';
      }

      previewEl.src = state.url;
      downloadEl.href = state.url;
      downloadEl.download = name;
      downloadEl.textContent = `결과 다운로드 (${T.formatBytes(encoded.blob.size)})`;
      resultBox.hidden = false;
      showStatus('완료 — 결과를 확인하고 다운로드하세요.');

      // 실측 검증용(테스트에서 읽음)
      window.__lheicResult = {
        size: encoded.blob.size,
        width: outW,
        height: outH,
        type,
        name,
        targetBytes,
        met
      };
      window.__lheicOutputUrl = state.url;
    } catch (err) {
      console.error(err);
      showStatus(err && err.message ? err.message : '처리 중 오류가 발생했습니다.', true);
    } finally {
      busy = false;
      runBtn.disabled = false;
    }
  }
})();
