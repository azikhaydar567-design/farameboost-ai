/*
 * FrameBoost AI — video metama’lumotlari va formatlash yordamchilari.
 * Davomiylik va o‘lcham HTML5 video elementidan olinadi.
 */
(function (root) {
  'use strict';

  const FB = (root.FB = root.FB || {});

  const MAX_MB = 300;
  const MAX_BYTES = MAX_MB * 1024 * 1024;
  const ALLOWED_EXT = ['mp4', 'mov', 'webm'];

  function extOf(name) {
    const match = /\.([a-z0-9]+)$/i.exec(name || '');
    return match ? match[1].toLowerCase() : '';
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return '—';
    if (bytes < 1024) return bytes + ' B';
    const units = ['KB', 'MB', 'GB'];
    let value = bytes / 1024;
    let i = 0;
    while (value >= 1024 && i < units.length - 1) {
      value /= 1024;
      i++;
    }
    return value.toFixed(value >= 100 ? 0 : 1) + ' ' + units[i];
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '—';
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function formatRes(width, height) {
    return width && height ? `${width}×${height}` : '—';
  }

  /** undefined = hali tahlil qilinmoqda, null = aniqlanmadi, son = FPS. */
  function formatFps(fps, source) {
    if (fps === undefined) return 'Aniqlanmoqda…';
    if (!fps) return 'Aniqlanmadi';
    return source === 'estimate' ? `≈ ${fps} FPS` : `${fps} FPS`;
  }

  /** Video URL dan o‘lcham va davomiylikni o‘qiydi. */
  function loadMetadata(url) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      let timer = null;
      const done = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeAttribute('src');
        video.load();
        fn(value);
      };
      const collect = () => ({
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight
      });

      timer = setTimeout(
        () => done(reject, new Error('Video ma’lumotlari 15 soniyada o‘qilmadi.')),
        15000
      );

      video.onloadedmetadata = () => {
        if (Number.isFinite(video.duration)) {
          done(resolve, collect());
          return;
        }
        // Ba’zi WebM fayllarda davomiylik darhol ma’lum bo‘lmaydi — oxiriga o‘tib aniqlaymiz.
        video.ontimeupdate = () => {
          video.ontimeupdate = null;
          video.currentTime = 0;
          done(resolve, collect());
        };
        video.currentTime = 1e101;
      };
      video.onerror = () =>
        done(reject, new Error('Brauzer bu videoni o‘qiy olmadi. Kodek yoki format qo‘llab-quvvatlanmaydi (tavsiya: H.264 MP4).'));
      video.src = url;
    });
  }

  /**
   * Videoni qisqa muddat ijro etib, taqdim etilgan kadrlar soni orqali FPS ni taxmin qiladi.
   * Faqat aniq jadval topilmaganda ishlatiladi (WebM va fragmentli MP4).
   */
  function estimateFps(url, options) {
    const opts = options || {};
    const seconds = opts.seconds || 1.5;
    const timeoutMs = opts.timeoutMs || 10000;

    return new Promise((resolve) => {
      if (!HTMLVideoElement.prototype.requestVideoFrameCallback) {
        resolve(null);
        return;
      }

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';

      let first = null;
      let finished = false;
      let timer = null;

      const finish = (value) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        video.pause();
        video.removeAttribute('src');
        video.load();
        resolve(Number.isFinite(value) && value > 0 ? FB.roundFps(value) : null);
      };

      const onFrame = (_now, meta) => {
        if (finished) return;
        const sample = { frames: meta.presentedFrames, t: meta.mediaTime };
        if (!first) {
          first = sample;
        } else if (sample.t - first.t >= seconds && sample.frames > first.frames) {
          finish((sample.frames - first.frames) / (sample.t - first.t));
          return;
        }
        video.requestVideoFrameCallback(onFrame);
      };

      timer = setTimeout(() => finish(null), timeoutMs);
      video.onloadeddata = () => {
        video.requestVideoFrameCallback(onFrame);
        video.play().catch(() => finish(null));
      };
      video.onerror = () => finish(null);
      video.src = url;
    });
  }

  FB.media = {
    MAX_BYTES,
    ALLOWED_EXT,
    extOf,
    formatBytes,
    formatDuration,
    formatRes,
    formatFps,
    loadMetadata,
    estimateFps
  };
})(typeof window !== 'undefined' ? window : globalThis);
