/*
 * FrameBoost AI — Original va yangi videoni sinxron solishtirish.
 * Ikkala video bir vaqtda ijro etiladi, vaqt farqi tuzatib turiladi,
 * ovoz esa bir vaqtning o‘zida faqat bittasida eshitiladi.
 */
(function () {
  'use strict';

  const FB = window.FB;
  const $ = (id) => document.getElementById(id);
  const DRIFT_TOLERANCE_SEC = 0.25;

  let audioOn = 'orig';   // 'orig' | 'enh'
  let scrubbing = false;

  const orig = $('origVideo');
  const enh = $('enhVideo');

  function formatTime(sec) {
    return FB.media.formatDuration(sec);
  }

  function updatePlayButton() {
    $('playToggle').textContent = orig.paused ? '▶ Ijro etish' : '❚❚ Pauza';
  }

  function updateTimeUI() {
    const dur = Number.isFinite(orig.duration) ? orig.duration : 0;
    $('timeLabel').textContent = `${formatTime(orig.currentTime)} / ${formatTime(dur)}`;
    if (!scrubbing) $('seek').value = String(orig.currentTime);
  }

  function applyAudio() {
    orig.muted = audioOn !== 'orig';
    enh.muted = audioOn !== 'enh';
    $('audioToggle').textContent = `Ovoz: ${audioOn === 'orig' ? 'Original' : 'Yangi'}`;
  }

  function setMetaCell(id, text) {
    $(id).textContent = text;
  }

  async function measureResult(resultUrl, blob) {
    const meta = await FB.media.loadMetadata(resultUrl).catch(() => null);
    const fps = await FB.probeMp4Fps(blob);
    return {
      width: meta ? meta.width : 0,
      height: meta ? meta.height : 0,
      duration: meta ? meta.duration : NaN,
      fps,
      size: blob.size
    };
  }

  /**
   * Natija oynasini ko‘rsatadi.
   * info: { original: {width,height,duration,fps,fpsSource,size}, outputName, blob }
   */
  async function showResult(originalUrl, resultUrl, info) {
    orig.src = originalUrl;
    enh.src = resultUrl;
    audioOn = 'orig';
    applyAudio();
    updatePlayButton();

    const o = info.original;
    setMetaCell('metaOrigRes', FB.media.formatRes(o.width, o.height));
    setMetaCell('metaOrigFps', FB.media.formatFps(o.fps, o.fpsSource));
    setMetaCell('metaOrigDur', FB.media.formatDuration(o.duration));
    setMetaCell('metaOrigSize', FB.media.formatBytes(o.size));
    setMetaCell('metaNewRes', '…');
    setMetaCell('metaNewFps', '…');
    setMetaCell('metaNewDur', '…');
    setMetaCell('metaNewSize', FB.media.formatBytes(info.blob.size));

    const download = $('downloadBtn');
    download.href = resultUrl;
    download.setAttribute('download', info.outputName);
    download.hidden = false;

    $('resultCard').hidden = false;
    $('resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });

    const n = await measureResult(resultUrl, info.blob);
    setMetaCell('metaNewRes', FB.media.formatRes(n.width, n.height));
    setMetaCell('metaNewFps', FB.media.formatFps(n.fps, 'exact'));
    setMetaCell('metaNewDur', FB.media.formatDuration(n.duration));
  }

  function reset() {
    orig.pause();
    enh.pause();
    orig.removeAttribute('src');
    enh.removeAttribute('src');
    orig.load();
    enh.load();
    $('resultCard').hidden = true;
    const download = $('downloadBtn');
    download.hidden = true;
    download.removeAttribute('href');
    ['metaOrigRes', 'metaOrigFps', 'metaOrigDur', 'metaOrigSize',
     'metaNewRes', 'metaNewFps', 'metaNewDur', 'metaNewSize'].forEach((id) => setMetaCell(id, '—'));
    $('seek').value = '0';
    $('seek').max = '0';
    $('timeLabel').textContent = '0:00 / 0:00';
    audioOn = 'orig';
    applyAudio();
    updatePlayButton();
  }

  function wire() {
    $('playToggle').addEventListener('click', () => {
      if (orig.paused) {
        orig.play().catch(() => {
          const box = $('statusLive');
          box.textContent = 'Videoni ijro etib bo‘lmadi. Qayta urinib ko‘ring.';
        });
      } else {
        orig.pause();
      }
    });

    orig.addEventListener('play', () => {
      enh.play().catch(() => {});
      updatePlayButton();
    });
    orig.addEventListener('pause', () => {
      enh.pause();
      updatePlayButton();
    });
    orig.addEventListener('ended', () => {
      enh.pause();
      updatePlayButton();
    });
    orig.addEventListener('loadedmetadata', () => {
      $('seek').max = String(Number.isFinite(orig.duration) ? orig.duration : 0);
      updateTimeUI();
    });
    orig.addEventListener('seeked', () => {
      enh.currentTime = orig.currentTime;
    });
    orig.addEventListener('timeupdate', () => {
      if (!orig.paused && Math.abs(enh.currentTime - orig.currentTime) > DRIFT_TOLERANCE_SEC) {
        enh.currentTime = orig.currentTime;
      }
      updateTimeUI();
    });

    const seek = $('seek');
    seek.addEventListener('pointerdown', () => { scrubbing = true; });
    seek.addEventListener('pointerup', () => { scrubbing = false; });
    seek.addEventListener('input', () => {
      const t = Number(seek.value);
      orig.currentTime = t;
      enh.currentTime = t;
      $('timeLabel').textContent = `${formatTime(t)} / ${formatTime(orig.duration || 0)}`;
    });

    $('audioToggle').addEventListener('click', () => {
      audioOn = audioOn === 'orig' ? 'enh' : 'orig';
      applyAudio();
    });

    [orig, enh].forEach((video) => {
      video.addEventListener('error', () => {
        $('statusLive').textContent = 'Natija videosini ijro etib bo‘lmadi.';
      });
    });

    applyAudio();
    updatePlayButton();
  }

  wire();

  window.FBCompare = { showResult, reset };
})();
