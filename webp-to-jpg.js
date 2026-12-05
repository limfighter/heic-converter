/* /webp-to-jpg — WebP·AVIF·PNG·JPG 이미지를 JPG/PNG/WebP로 변환. 브라우저 안에서만 처리합니다. */
(() => {
  const T = window.Toolkit;

  const dropzone = document.getElementById('webpDrop');
  const fileInput = document.getElementById('webpInput');
  const formatEl = document.getElementById('webpFormat');
  const qualityEl = document.getElementById('webpQuality');
  const qualityValueEl = document.getElementById('webpQualityValue');
  const qualityGroup = document.getElementById('webpQualityGroup');
  const statusEl = document.getElementById('webpStatus');
  const listEl = document.getElementById('webpList');
  const zipBtn = document.getElementById('webpZip');
  const selectedEl = document.getElementById('webpSelected');

  let outputs = [];
  let urls = [];
  let busy = false;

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
    if (e.dataTransfer.files && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length) handleFiles(e.target.files);
    fileInput.value = '';
  });

  qualityEl.addEventListener('input', () => { qualityValueEl.textContent = qualityEl.value; });
  formatEl.addEventListener('change', () => {
    qualityGroup.classList.toggle('disabled', formatEl.value === 'png');
  });

  function revokeUrls() {
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls = [];
  }

  // 확장자·MIME은 브라우저가 열지 못한 이유를 구분하는 데 쓴다.
  function isAvif(file) {
    const name = (file.name || '').toLowerCase();
    return name.endsWith('.avif') || file.type === 'image/avif';
  }

  function describeFailure(file, err) {
    if (T.isHeic(file)) {
      return err && err.message ? err.message
        : 'HEIC 파일을 열지 못했습니다. 파일이 손상되지 않았는지 확인해 주세요.';
    }
    if (isAvif(file)) {
      return 'AVIF를 이 브라우저가 지원하지 않거나 파일이 손상되어 열지 못했습니다. 최신 Chrome·Edge·Safari에서 다시 시도하거나, 다른 형식(PNG·JPG)으로 저장한 뒤 변환해 주세요.';
    }
    const base = err && err.message ? `${err.message} ` : '';
    return `${base}파일이 손상되지 않았는지, 브라우저가 지원하지 않는 형식은 아닌지 확인해 주세요.`;
  }

  function setStatus(message) {
    statusEl.hidden = false;
    statusEl.textContent = message;
  }

  function addRow(file) {
    const li = document.createElement('li');
    li.className = 'result-item';
    li.innerHTML = `
      <div class="result-info">
        <span class="result-name">${T.escapeHtml(file.name)}</span>
        <span class="result-meta">${T.formatBytes(file.size)}</span>
      </div>
      <span class="result-status waiting">대기</span>
    `;
    listEl.appendChild(li);
    return li;
  }

  function drawImage(bitmap, type) {
    const canvas = T.makeCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (type === 'image/jpeg') {
      // JPG는 투명도를 지원하지 않으므로 투명 영역을 흰색으로 채운다.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function handleFiles(fileList) {
    if (busy) return;
    busy = true;

    const files = Array.from(fileList).filter((file) => file.type.startsWith('image/') || T.isHeic(file));
    if (!files.length) {
      setStatus('이미지 파일(WebP·AVIF·PNG·JPG)을 선택해 주세요.');
      busy = false;
      return;
    }

    revokeUrls();
    outputs = [];
    listEl.innerHTML = '';
    listEl.hidden = false;
    zipBtn.hidden = true;
    selectedEl.textContent = `${files.length}개 파일 선택됨`;

    const type = formatEl.value === 'png' ? 'image/png'
      : formatEl.value === 'webp' ? 'image/webp' : 'image/jpeg';
    const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    const quality = Math.min(0.98, Math.max(0.4, parseFloat(qualityEl.value) || 0.9));

    let done = 0;
    let failed = 0;
    const usedNames = new Set();
    setStatus(`0 / ${files.length} 변환 중…`);

    for (const file of files) {
      const row = addRow(file);
      const status = row.querySelector('.result-status');
      status.className = 'result-status working';
      status.textContent = '변환 중';

      try {
        const { bitmap } = await T.decodeFile(file);
        const canvas = drawImage(bitmap, type);
        const blob = await T.canvasToBlob(canvas, type, type === 'image/png' ? undefined : quality);

        const base = T.baseName(file.name);
        let name = `${base}.${ext}`;
        let suffix = 2;
        while (usedNames.has(name)) {
          name = `${base}-${suffix}.${ext}`;
          suffix++;
        }
        usedNames.add(name);
        outputs.push({ name, blob, sourceSize: file.size });

        const url = URL.createObjectURL(blob);
        urls.push(url);
        status.className = 'result-status done';
        status.textContent = '완료';
        row.querySelector('.result-meta').textContent = `${T.formatBytes(file.size)} → ${T.formatBytes(blob.size)}`;
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.className = 'result-download';
        link.textContent = '다운로드';
        row.appendChild(link);
      } catch (err) {
        console.error(err);
        failed++;
        status.className = 'result-status error';
        status.textContent = '실패';
        row.querySelector('.result-meta').textContent = describeFailure(file, err);
      }

      done++;
      setStatus(`${done} / ${files.length} 처리 완료${failed ? ` · 실패 ${failed}건` : ''}`);
    };

    if (outputs.length > 1) zipBtn.hidden = false;
    window.__webpResults = outputs.map((o) => ({ name: o.name, size: o.blob.size, type: o.blob.type }));
    busy = false;
  }

  zipBtn.addEventListener('click', async () => {
    if (!outputs.length || typeof window.JSZip !== 'function') return;
    zipBtn.disabled = true;
    const label = zipBtn.textContent;
    zipBtn.textContent = 'ZIP 생성 중…';
    try {
      const zip = new JSZip();
      outputs.forEach(({ name, blob }) => zip.file(name, blob));
      const content = await zip.generateAsync({ type: 'blob' });
      T.downloadBlob(content, 'converted_images.zip');
    } catch (err) {
      console.error(err);
      setStatus('ZIP 파일을 만들지 못했습니다.');
    } finally {
      zipBtn.disabled = false;
      zipBtn.textContent = label;
    }
  });
})();
