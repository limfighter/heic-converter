/* /exif-remove — 사진의 GPS·EXIF 메타데이터를 브라우저에서 제거합니다.
   방법: 파일을 Canvas로 다시 그려 새로 인코딩 → EXIF/GPS/기기정보가 담기지 않은 새 파일이 만들어집니다. */
(() => {
  const T = window.Toolkit;

  const dropzone = document.getElementById('exifDrop');
  const fileInput = document.getElementById('exifInput');
  const selectedEl = document.getElementById('exifSelected');
  const formatEl = document.getElementById('exifFormat');
  const qualityEl = document.getElementById('exifQuality');
  const qualityValueEl = document.getElementById('exifQualityValue');
  const qualityGroup = document.getElementById('exifQualityGroup');
  const statusEl = document.getElementById('exifStatus');
  const beforeBox = document.getElementById('exifBefore');
  const beforeList = document.getElementById('exifBeforeList');
  const resultBox = document.getElementById('exifResult');
  const afterList = document.getElementById('exifAfterList');
  const afterBadge = document.getElementById('exifAfterBadge');
  const previewEl = document.getElementById('exifPreview');
  const downloadEl = document.getElementById('exifDownload');
  const outNameEl = document.getElementById('exifOutName');
  const noteEl = document.getElementById('exifNote');

  const state = { file: null, url: null, blob: null };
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
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) selectFile(file);
  });
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) selectFile(file);
    fileInput.value = '';
  });

  qualityEl.addEventListener('input', () => { qualityValueEl.textContent = qualityEl.value; });
  formatEl.addEventListener('change', () => {
    qualityGroup.classList.toggle('disabled', formatEl.value === 'png');
  });

  // ---------- JPEG EXIF 읽기 (표시용) ----------
  function readU16(dv, offset, little) { return dv.getUint16(offset, little); }
  function readU32(dv, offset, little) { return dv.getUint32(offset, little); }

  function typeSize(type) {
    return { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1;
  }

  function entryValue(dv, tiffStart, entryOffset, little) {
    const type = readU16(dv, entryOffset + 2, little);
    const count = readU32(dv, entryOffset + 4, little);
    const bytes = typeSize(type) * count;
    const valueOffset = bytes <= 4 ? entryOffset + 8 : tiffStart + readU32(dv, entryOffset + 8, little);
    if (valueOffset < 0 || valueOffset + Math.min(bytes, 256) > dv.byteLength) return null;

    if (type === 2) {
      let str = '';
      // count는 파일이 주장하는 값이므로 읽는 길이를 256바이트로 제한한다.
      for (let i = 0; i < Math.min(count, 256); i++) {
        const code = dv.getUint8(valueOffset + i);
        if (code === 0) break;
        str += String.fromCharCode(code);
      }
      return str.trim();
    }
    if (type === 5 || type === 10) {
      const values = [];
      for (let i = 0; i < Math.min(count, 4); i++) {
        const base = valueOffset + i * 8;
        if (base + 8 > dv.byteLength) break;
        const num = type === 5 ? dv.getUint32(base, little) : dv.getInt32(base, little);
        const den = type === 5 ? dv.getUint32(base + 4, little) : dv.getInt32(base + 4, little);
        values.push(den ? num / den : 0);
      }
      return values;
    }
    if (type === 3) return readU16(dv, valueOffset, little);
    if (type === 4 || type === 9) return readU32(dv, valueOffset, little);
    return null;
  }

  function readIfd(dv, tiffStart, ifdOffset, little) {
    const entries = [];
    if (ifdOffset + 2 > dv.byteLength) return { entries };
    const count = readU16(dv, ifdOffset, little);
    for (let i = 0; i < Math.min(count, 200); i++) {
      const entryOffset = ifdOffset + 2 + i * 12;
      if (entryOffset + 12 > dv.byteLength) break;
      const tag = readU16(dv, entryOffset, little);
      entries.push({ tag, value: entryValue(dv, tiffStart, entryOffset, little) });
    }
    return { entries };
  }

  function parseTiff(dv, tiffStart) {
    try {
      const little = readU16(dv, tiffStart, false) === 0x4949;
      if (readU16(dv, tiffStart + 2, little) !== 42) return { isJpeg: true, hasExif: false };
      const ifd0Offset = tiffStart + readU32(dv, tiffStart + 4, little);
      const ifd0 = readIfd(dv, tiffStart, ifd0Offset, little);

      let exifPtr = null;
      let gpsPtr = null;
      let make = null;
      let model = null;
      ifd0.entries.forEach((entry) => {
        if (entry.tag === 0x010F) make = entry.value;
        if (entry.tag === 0x0110) model = entry.value;
        if (entry.tag === 0x8769) exifPtr = entry.value;
        if (entry.tag === 0x8825) gpsPtr = entry.value;
      });

      const exifIfd = exifPtr ? readIfd(dv, tiffStart, tiffStart + exifPtr, little) : { entries: [] };
      const gpsIfd = gpsPtr ? readIfd(dv, tiffStart, tiffStart + gpsPtr, little) : { entries: [] };

      let dateTime = null;
      exifIfd.entries.forEach((entry) => { if (entry.tag === 0x9003) dateTime = entry.value; });

      let latRef = null;
      let lonRef = null;
      let latParts = null;
      let lonParts = null;
      gpsIfd.entries.forEach((entry) => {
        if (entry.tag === 0x0001) latRef = entry.value;
        if (entry.tag === 0x0002) latParts = entry.value;
        if (entry.tag === 0x0003) lonRef = entry.value;
        if (entry.tag === 0x0004) lonParts = entry.value;
      });

      let gps = null;
      if (Array.isArray(latParts) && Array.isArray(lonParts) && latParts.length === 3 && lonParts.length === 3) {
        const lat = latParts[0] + latParts[1] / 60 + latParts[2] / 3600;
        const lon = lonParts[0] + lonParts[1] / 60 + lonParts[2] / 3600;
        gps = {
          lat: (latRef === 'S' ? -lat : lat),
          lon: (lonRef === 'W' ? -lon : lon)
        };
      }

      return {
        isJpeg: true,
        hasExif: true,
        make,
        model,
        dateTime,
        gps,
        tagCount: ifd0.entries.length + exifIfd.entries.length + gpsIfd.entries.length
      };
    } catch (err) {
      return { isJpeg: true, hasExif: true, unparsed: true };
    }
  }

  async function readExif(blob) {
    try {
      const head = await blob.slice(0, Math.min(blob.size, 512 * 1024)).arrayBuffer();
      const dv = new DataView(head);
      if (dv.byteLength < 4 || dv.getUint16(0, false) !== 0xFFD8) {
        return { isJpeg: false, hasExif: false };
      }
      let offset = 2;
      while (offset + 4 <= dv.byteLength) {
        if (dv.getUint8(offset) !== 0xFF) { offset++; continue; }
        const marker = dv.getUint8(offset + 1);
        if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { offset += 2; continue; }
        if (marker === 0xDA || marker === 0xD9) break;
        const length = dv.getUint16(offset + 2, false);
        // 길이가 2 미만이거나 세그먼트가 버퍼를 넘어가면 손상된 파일로 보고 순회를 멈춘다.
        if (length < 2 || offset + 2 + length > dv.byteLength) break;
        if (marker === 0xE1 && length > 8) {
          const start = offset + 4;
          if (dv.getUint8(start) === 0x45 && dv.getUint8(start + 1) === 0x78 &&
              dv.getUint8(start + 2) === 0x69 && dv.getUint8(start + 3) === 0x66) {
            return parseTiff(dv, start + 6);
          }
        }
        offset += 2 + length;
      }
      return { isJpeg: true, hasExif: false };
    } catch (err) {
      return { isJpeg: false, hasExif: false, error: true };
    }
  }

  function addMetaRow(list, key, value) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="meta-key">${T.escapeHtml(key)}</span><span>${T.escapeHtml(value)}</span>`;
    list.appendChild(li);
  }

  function renderBefore(info, file) {
    beforeList.innerHTML = '';
    if (!info.isJpeg) {
      addMetaRow(beforeList, '파일 형식', `${(file.type || '알 수 없음')} — JPEG가 아니어서 미리보기에서 태그를 읽지 못했습니다. 변환 시 함께 제거됩니다.`);
      return;
    }
    if (!info.hasExif) {
      addMetaRow(beforeList, 'EXIF', '없음 — 이미 메타데이터가 없는 파일입니다.');
      return;
    }
    if (info.unparsed) {
      addMetaRow(beforeList, 'EXIF', '태그가 있으나 일부를 해석하지 못했습니다. 변환 시 모두 제거됩니다.');
      return;
    }
    if (info.make || info.model) addMetaRow(beforeList, '기기', [info.make, info.model].filter(Boolean).join(' '));
    if (info.dateTime) addMetaRow(beforeList, '촬영 일시', String(info.dateTime).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
    if (info.gps) addMetaRow(beforeList, 'GPS 위치', `위도 ${info.gps.lat.toFixed(6)}, 경도 ${info.gps.lon.toFixed(6)}`);
    else addMetaRow(beforeList, 'GPS 위치', '없음');
    addMetaRow(beforeList, 'EXIF 태그', `${info.tagCount}개`);
  }

  function selectFile(file) {
    if (!file.type.startsWith('image/') && !T.isHeic(file)) {
      statusEl.hidden = false;
      statusEl.textContent = '이미지 파일(JPG·PNG·WebP·HEIC)을 선택해 주세요.';
      return;
    }
    state.file = file;
    selectedEl.textContent = `${file.name} · ${T.formatBytes(file.size)}`;
    selectedEl.hidden = false;
    beforeBox.hidden = false;
    process();
  }

  function drawImage(bitmap) {
    const canvas = T.makeCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (formatEl.value === 'jpg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function process() {
    if (busy || !state.file) return;
    busy = true;
    statusEl.hidden = false;
    statusEl.textContent = '처리 중… 파일은 브라우저 밖으로 나가지 않습니다.';

    try {
      const before = await readExif(state.file);
      renderBefore(before, state.file);

      const { bitmap } = await T.decodeFile(state.file);
      const canvas = drawImage(bitmap);
      const type = formatEl.value === 'png' ? 'image/png' : 'image/jpeg';
      const quality = Math.min(0.98, Math.max(0.5, parseFloat(qualityEl.value) || 0.92));
      const blob = await T.canvasToBlob(canvas, type, type === 'image/png' ? undefined : quality);

      if (state.url) URL.revokeObjectURL(state.url);
      state.blob = blob;
      state.url = URL.createObjectURL(blob);

      const after = await readExif(blob);
      afterList.innerHTML = '';
      addMetaRow(afterList, 'EXIF 태그', after.hasExif ? `${after.tagCount || 1}개 남음` : '0개 — 모두 제거됨');
      addMetaRow(afterList, 'GPS 위치', after.gps ? '남아 있음 (문제)' : '없음');
      addMetaRow(afterList, '기기·촬영 정보', (after.make || after.model || after.dateTime) ? '남아 있음 (문제)' : '없음');
      const clean = !after.hasExif;
      afterBadge.className = `badge ${clean ? 'badge-ok' : 'badge-warn'}`;
      afterBadge.textContent = clean ? '메타데이터 제거 완료' : '일부 태그가 남았습니다';

      const ext = type === 'image/png' ? 'png' : 'jpg';
      const name = `${T.baseName(state.file.name)}_clean.${ext}`;
      outNameEl.textContent = `${name} · ${T.formatBytes(blob.size)}`;
      previewEl.src = state.url;
      downloadEl.href = state.url;
      downloadEl.download = name;
      downloadEl.textContent = `정리된 사진 다운로드 (${T.formatBytes(blob.size)})`;
      resultBox.hidden = false;
      noteEl.hidden = false;

      statusEl.textContent = '완료 — 정리된 사진을 다운로드하세요. 원본 파일은 그대로 남아 있습니다.';

      // 실측 검증용(테스트에서 읽음)
      window.__exifResult = {
        before: { hasExif: before.hasExif, gps: before.gps || null, tagCount: before.tagCount || 0 },
        after: { hasExif: after.hasExif, gps: after.gps || null, tagCount: after.tagCount || 0 },
        size: blob.size,
        name,
        type
      };
      window.__exifOutputUrl = state.url;
    } catch (err) {
      console.error(err);
      statusEl.textContent = err && err.message ? err.message : '처리 중 오류가 발생했습니다.';
    } finally {
      busy = false;
    }
  }
})();
