/*
 * FrameBoost AI — asosiy interfeys mantig‘i: yuklash, sozlamalar, progress, bekor qilish.
 * Natijani solishtirish (compare.js) alohida faylda.
 */
(function () {
  'use strict';

  const FB = window.FB;
  const FPS_OPTIONS = [24, 25, 30, 48, 50, 60, 120];
  const $ = (id) => document.getElementById(id);

  let state = freshState();

  function freshState() {
    return {
      file: null,
      ext: '',
      previewUrl: null,
      resultUrl: null,
      meta: null,            // { width, height, duration, fps, fpsSource }
      analyzing: false,
      analysisId: 0,
      busy: false,
      job: null,
      timer: null,
      startedAt: 0,
      stages: [],
      stageIndex: -1,
      outputName: 'frameboost.mp4'
    };
  }

  // ---------- Yordamchilar ----------

  function setStatus(text) {
    $('statusLive').textContent = text;
  }

  function setList(ul, items) {
    ul.innerHTML = '';
    items.forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      ul.appendChild(li);
    });
    ul.hidden = items.length === 0;
  }

  function showUploadError(message) {
    const box = $('uploadError');
    box.textContent = message;
    box.hidden = false;
  }

  function clearUploadError() {
    const box = $('uploadError');
    box.textContent = '';
    box.hidden = true;
  }

  function currentMode() {
    const checked = document.querySelector('input[name="mode"]:checked');
    return checked ? checked.value : 'fps';
  }

  function setBusy(on) {
    state.busy = on;
    $('settingsForm').disabled = on;
    $('dropzone').setAttribute('aria-disabled', String(on));
    $('clearFileBtn').disabled = on;
  }

  // ---------- Fayl yuklash va tahlil ----------

  function handleFile(file) {
    clearUploadError();
    if (state.busy) {
      showUploadError('Qayta ishlash davom etmoqda. Avval uni tugating yoki bekor qiling.');
      return;
    }
    const ext = FB.media.extOf(file.name);
    if (!FB.media.ALLOWED_EXT.includes(ext)) {
      showUploadError('Faqat MP4, MOV yoki WebM formatidagi video yuklash mumkin.');
      return;
    }
    if (file.size === 0) {
      showUploadError('Fayl bo‘sh.');
      return;
    }
    if (file.size > FB.media.MAX_BYTES) {
      showUploadError(`Fayl hajmi ${FB.media.formatBytes(FB.media.MAX_BYTES)} dan oshmasligi kerak.`);
      return;
    }

    resetAll();
    const token = ++state.analysisId;
    state.file = file;
    state.ext = ext;
    state.analyzing = true;
    state.previewUrl = URL.createObjectURL(file);
    state.outputName = safeOutputName(file.name);

    $('fileCard').hidden = false;
    $('fileName').textContent = file.name;
    $('fileSize').textContent = FB.media.formatBytes(file.size);
    $('previewVideo').src = state.previewUrl;
    state.meta = { width: 0, height: 0, duration: NaN, fps: undefined, fpsSource: null };
    renderFileInfo();
    setStatus('Video tahlil qilinmoqda.');
    refreshPlan();

    analyzeFile(file, state.previewUrl, ext, token);
  }

  async function analyzeFile(file, url, ext, token) {
    try {
      const meta = await FB.media.loadMetadata(url);
      if (token !== state.analysisId) return;
      if (!meta.width || !meta.height) {
        throw new Error('Video oqimi topilmadi. Fayl buzilgan bo‘lishi mumkin.');
      }
      state.meta = { width: meta.width, height: meta.height, duration: meta.duration, fps: undefined, fpsSource: null };
      renderFileInfo();

      let fps = null;
      let source = null;
      if (ext === 'mp4' || ext === 'mov') {
        fps = await FB.probeMp4Fps(file);
        if (token !== state.analysisId) return;
        if (fps) source = 'exact';
      }
      if (!fps) {
        $('fileFpsNote').textContent = 'FPS ijro etish orqali o‘lchanmoqda…';
        fps = await FB.media.estimateFps(url);
        if (token !== state.analysisId) return;
        if (fps) source = 'estimate';
      }

      state.meta.fps = fps;
      state.meta.fpsSource = source;
      state.analyzing = false;
      renderFileInfo();
      populateFpsOptions(fps);
      setStatus('Video tahlil qilindi.');
      refreshPlan();
    } catch (err) {
      if (token !== state.analysisId) return;
      resetAll();
      showUploadError(err.message || 'Videoni o‘qib bo‘lmadi.');
    }
  }

  function safeOutputName(name) {
    const base = String(name || 'video').replace(/\.[^.]+$/, '');
    return base.replace(/[^\w.-]+/g, '_') + '_frameboost.mp4';
  }

  function renderFileInfo() {
    const m = state.meta;
    if (!m) return;
    $('fileDuration').textContent = FB.media.formatDuration(m.duration);
    $('fileRes').textContent = FB.media.formatRes(m.width, m.height);
    $('fileFps').textContent = FB.media.formatFps(m.fps, m.fpsSource);

    let note;
    if (m.fps === undefined) note = 'Tahlil qilinmoqda…';
    else if (m.fpsSource === 'exact') note = 'Aniq aniqlandi (konteyner jadvalidan).';
    else if (m.fpsSource === 'estimate') note = 'Taxminiy qiymat (ijro etish orqali o‘lchandi).';
    else note = 'Manba FPS aniqlanmadi — maqsadli FPS ni qo‘lda tanlang.';
    $('fileFpsNote').textContent = note;
  }

  // ---------- Sozlamalar ----------

  function populateFpsOptions(srcFps) {
    const select = $('targetFps');
    const options = new Map();
    if (srcFps) {
      const doubled = FB.roundFps(srcFps * 2);
      if (doubled && doubled <= FB.processor.FPS_MAX) options.set(doubled, `${doubled} FPS (2×)`);
    }
    FPS_OPTIONS.forEach((f) => {
      if (srcFps && f <= srcFps + 0.01) return;
      if (!options.has(f)) options.set(f, `${f} FPS`);
    });

    const entries = [...options.entries()].sort((a, b) => a[0] - b[0]);
    select.innerHTML = '';
    entries.forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = label;
      select.appendChild(option);
    });

    const doubledValue = srcFps ? FB.roundFps(srcFps * 2) : null;
    let pick = null;
    if (doubledValue && options.has(doubledValue)) pick = doubledValue;
    else if (options.has(60)) pick = 60;
    else if (entries.length) pick = entries[entries.length - 1][0];
    if (pick !== null) select.value = String(pick);

    $('targetFpsHint').textContent = srcFps
      ? `Manba FPS: ${srcFps}. Maqsad FPS manbadan katta bo‘lishi kerak.`
      : 'Manba FPS aniqlanmadi — maqsadli FPS ni qo‘lda tanlang.';
  }

  function syncModeVisibility() {
    const mode = currentMode();
    $('fpsGroup').hidden = mode === 'quality';
    $('qualityGroup').hidden = mode === 'fps';
    document.querySelectorAll('.mode-card').forEach((card) => {
      card.classList.toggle('is-selected', card.querySelector('input').checked);
    });
  }

  function readSettings() {
    const m = state.meta || {};
    return {
      mode: currentMode(),
      width: m.width || 0,
      height: m.height || 0,
      fps: m.fps || null,
      duration: m.duration || 0,
      targetFps: Number($('targetFps').value),
      targetRes: $('targetRes').value,
      denoise: $('optDenoise').checked,
      sharpen: $('optSharpen').checked,
      artifacts: $('optArtifacts').checked
    };
  }

  function refreshPlan() {
    syncModeVisibility();
    const startBtn = $('startBtn');

    if (!state.meta || state.analyzing) {
      setList($('planErrors'), []);
      setList($('planWarnings'), []);
      startBtn.disabled = true;
      $('startHint').textContent = state.analyzing
        ? 'Video tahlil qilinmoqda…'
        : 'Qayta ishlashni boshlash uchun avval video yuklang.';
      return null;
    }

    const plan = FB.processor.planFromSettings(readSettings());
    setList($('planErrors'), plan.errors);
    setList($('planWarnings'), plan.warnings);
    startBtn.disabled = !plan.valid || state.busy;
    $('startHint').textContent = plan.valid
      ? 'Sozlamalar tayyor. Boshlash tugmasini bosing.'
      : 'Yuqoridagi xatolikni tuzating.';
    return plan;
  }

  // ---------- Progress ----------

  function buildStages(plan) {
    let processLabel = 'Sifat yaxshilash';
    if (plan.hasFps && plan.hasQuality) processLabel = 'Kadr interpolyatsiyasi (FPS) va sifat yaxshilash';
    else if (plan.hasFps) processLabel = 'Kadr interpolyatsiyasi (FPS)';
    return [
      { id: 'load', label: 'FFmpeg motorini yuklash' },
      { id: 'decode', label: 'Video dekodlash' },
      { id: 'process', label: processLabel },
      { id: 'encode', label: 'MP4 kodlash' },
      { id: 'finalize', label: 'Yakunlash' }
    ];
  }

  function renderStages() {
    const list = $('progressStages');
    list.innerHTML = '';
    state.stages.forEach((stage, i) => {
      const li = document.createElement('li');
      li.className = i < state.stageIndex ? 'is-done' : i === state.stageIndex ? 'is-active' : 'is-pending';
      const dot = document.createElement('span');
      dot.className = 'stage-dot';
      dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = stage.label;
      li.append(dot, label);
      list.appendChild(li);
    });
  }

  function setStage(id) {
    const idx = state.stages.findIndex((s) => s.id === id);
    if (idx > state.stageIndex) {
      state.stageIndex = idx;
      renderStages();
    }
  }

  function setProgress(p) {
    const pct = Math.round(Math.min(1, Math.max(0, p)) * 100);
    $('progressBar').style.width = pct + '%';
    $('progressPercent').textContent = pct + '%';
    $('progressTrack').setAttribute('aria-valuenow', String(pct));
  }

  function updateElapsed() {
    const sec = Math.floor((Date.now() - state.startedAt) / 1000);
    $('progressElapsed').textContent = `Vaqt: ${FB.media.formatDuration(sec)}`;
  }

  function startTimer() {
    state.startedAt = Date.now();
    updateElapsed();
    state.timer = setInterval(updateElapsed, 1000);
  }

  function stopTimer() {
    clearInterval(state.timer);
    state.timer = null;
  }

  // ---------- Qayta ishlashni boshqarish ----------

  function startJob() {
    const plan = refreshPlan();
    if (!plan || !plan.valid || state.busy) return;

    setBusy(true);
    state.stages = buildStages(plan);
    state.stageIndex = -1;
    renderStages();
    setProgress(0);
    $('processError').hidden = true;
    $('closeProgressBtn').hidden = true;
    $('cancelBtn').disabled = false;
    $('progressCard').hidden = false;
    $('progressCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setStatus('Qayta ishlash boshlandi.');
    startTimer();
    refreshPlan();

    const hooks = {
      onStage(stage) {
        if (stage === 'load') setStage('load');
        else if (stage === 'write' || stage === 'exec') setStage('decode');
        else if (stage === 'finalize') setStage('finalize');
      },
      onProgress(p) {
        setProgress(p);
        if (p >= 0.02) setStage('process');
        if (p >= 0.95) setStage('encode');
      }
    };

    const job = FB.processor.startProcessing(state.file, plan, hooks);
    state.job = job;
    job.promise
      .then(onJobSuccess, onJobFailure)
      .finally(finishJob);
  }

  function cancelJob() {
    if (!state.job) return;
    $('cancelBtn').disabled = true;
    setStatus('Qayta ishlash bekor qilinmoqda…');
    state.job.cancel();
  }

  function finishJob() {
    state.job = null;
    stopTimer();
    setBusy(false);
    refreshPlan();
  }

  async function onJobSuccess(blob) {
    state.stageIndex = state.stages.length;
    renderStages();
    setProgress(1);
    $('progressCard').hidden = true;

    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    state.resultUrl = URL.createObjectURL(blob);
    await window.FBCompare.showResult(state.previewUrl, state.resultUrl, {
      original: {
        width: state.meta.width,
        height: state.meta.height,
        duration: state.meta.duration,
        fps: state.meta.fps,
        fpsSource: state.meta.fpsSource,
        size: state.file.size
      },
      outputName: state.outputName,
      blob
    });
    setStatus('Qayta ishlash tugadi. Natijani tomosha qiling yoki yuklab oling.');
  }

  function onJobFailure(err) {
    if (err && err.name === 'CancelledError') {
      $('progressCard').hidden = true;
      setStatus('Qayta ishlash bekor qilindi.');
      return;
    }
    const message = (err && err.message) || 'Noma’lum xatolik yuz berdi.';
    $('processErrorMsg').textContent = message;
    $('processErrorDetails').textContent = (err && err.details) || '(tafsilot yo‘q)';
    $('processError').hidden = false;
    $('cancelBtn').disabled = true;
    $('closeProgressBtn').hidden = false;
    setStatus('Xatolik: ' + message);
  }

  // ---------- Tiklash ----------

  function resetAll() {
    stopTimer();
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    const keepId = state.analysisId;
    state = freshState();
    state.analysisId = keepId;

    $('fileCard').hidden = true;
    $('progressCard').hidden = true;
    $('previewVideo').removeAttribute('src');
    $('previewVideo').load();
    window.FBCompare.reset();
    populateFpsOptions(null);
    setBusy(false);
    refreshPlan();
  }

  // ---------- Hodisalar ----------

  function init() {
    const dropzone = $('dropzone');
    const fileInput = $('fileInput');

    dropzone.addEventListener('click', () => {
      if (!state.busy) fileInput.click();
    });
    dropzone.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !state.busy) {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (file) handleFile(file);
    });

    ['dragenter', 'dragover'].forEach((type) => {
      dropzone.addEventListener(type, (e) => {
        e.preventDefault();
        if (!state.busy) dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((type) => {
      dropzone.addEventListener(type, () => dropzone.classList.remove('is-dragover'));
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      if (state.busy) return;
      const file = e.dataTransfer && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
    // Sahifaga tashlangan fayl brauzer tomonidan ochilib ketmasligi uchun
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      if (!dropzone.contains(e.target)) e.preventDefault();
    });

    document.querySelectorAll('input[name="mode"]').forEach((radio) => {
      radio.addEventListener('change', refreshPlan);
    });
    ['targetFps', 'targetRes'].forEach((id) => $(id).addEventListener('change', refreshPlan));
    ['optDenoise', 'optSharpen', 'optArtifacts'].forEach((id) => $(id).addEventListener('change', refreshPlan));

    $('clearFileBtn').addEventListener('click', () => {
      if (state.busy) return;
      resetAll();
      setStatus('Video olib tashlandi.');
    });
    $('startBtn').addEventListener('click', startJob);
    $('cancelBtn').addEventListener('click', cancelJob);
    $('closeProgressBtn').addEventListener('click', () => {
      $('progressCard').hidden = true;
    });
    $('newVideoBtn').addEventListener('click', () => {
      resetAll();
      $('stepUpload').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    populateFpsOptions(null);
    refreshPlan();
  }

  init();
})();
