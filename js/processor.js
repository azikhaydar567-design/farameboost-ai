/*
 * FrameBoost AI — qayta ishlash mantig‘i.
 * 1) planFromSettings: sozlamalarni tekshirib, FFmpeg filtrlar rejasini tuzadi (sof funksiya).
 * 2) buildFfmpegArgs: rejadan FFmpeg buyruq argumentlarini hosil qiladi (sof funksiya).
 * 3) startProcessing: FFmpeg.wasm orqali haqiqiy qayta ishlash, real progress va bekor qilish.
 *
 * Eslatma: RIFE va Real-ESRGAN neyron modellari GPU va PyTorch talab qiladi, shuning uchun
 * brauzerda ishlamaydi. FPS interpolyatsiyasi FFmpeg minterpolate (harakat kompensatsiyali,
 * AI emas), sifat yaxshilash esa klassik filtrlar (hqdn3d, unsharp, lanczos) bilan bajariladi.
 */
(function (root) {
  'use strict';

  const FB = (root.FB = root.FB || {});

  const FPS_MAX = 120;
  const HEIGHT_MAX = 2160;
  const FPS_HEAVY_WARN = 60;
  const LONG_VIDEO_WARN_SEC = 20;

  // FFmpeg fayllari loyiha ichida (vendor/ffmpeg) turadi: `npm install` ularni nusxalaydi.
  // Cross-origin (CDN) worker brauzerda ishlamaydi, shuning uchun hamma fayl bir xil originda.
  const VENDOR_BASE = 'vendor/ffmpeg';
  const FFMPEG_JS = `${VENDOR_BASE}/ffmpeg.js`;
  const UTIL_JS = `${VENDOR_BASE}/util.js`;
  const CORE_JS = `${VENDOR_BASE}/ffmpeg-core.js`;
  const CORE_WASM = `${VENDOR_BASE}/ffmpeg-core.wasm`;

  class CancelledError extends Error {
    constructor() {
      super('Qayta ishlash bekor qilindi.');
      this.name = 'CancelledError';
    }
  }

  class ProcessingError extends Error {
    constructor(message, details) {
      super(message);
      this.name = 'ProcessingError';
      this.details = details || '';
    }
  }

  function evenize(n) {
    return Math.max(2, Math.round(n / 2) * 2);
  }

  /** Maqsadli o‘lcham. Manbadan katta bo‘lmasa null (o‘zgarmaydi). */
  function targetSize(width, height, res) {
    if (!width || !height || !res || res === 'keep') return null;
    if (res === '2x') return { w: evenize(width * 2), h: evenize(height * 2) };
    const h = res === '1080' ? 1080 : res === '720' ? 720 : 0;
    if (!h || h <= height) return null;
    return { w: evenize((width * h) / height), h: evenize(h) };
  }

  /**
   * Sozlamalardan FFmpeg rejasini tuzadi.
   * settings: { mode, width, height, fps, duration, targetFps, targetRes, denoise, sharpen, artifacts }
   */
  function planFromSettings(s) {
    const errors = [];
    const warnings = [];
    const wantsFps = s.mode === 'fps' || s.mode === 'combined';
    const wantsQuality = s.mode === 'quality' || s.mode === 'combined';
    const srcFps = s.fps || null;

    let fps = null;
    if (wantsFps) {
      const target = Number(s.targetFps);
      let problem = null;
      if (!Number.isFinite(target) || target <= 0) {
        problem = 'Maqsadli FPS tanlanmagan.';
      } else if (target > FPS_MAX) {
        problem = `Maqsadli FPS ${FPS_MAX} dan oshmasligi kerak.`;
      } else if (srcFps && target <= srcFps + 0.01) {
        problem = `Maqsadli FPS (${target}) manbadagi FPS (${srcFps}) dan katta bo‘lishi kerak.`;
      }
      if (problem) {
        if (s.mode === 'fps') errors.push(problem);
        else warnings.push(problem + ' FPS o‘zgartirilmaydi.');
      } else {
        fps = target;
        if (target > FPS_HEAVY_WARN) {
          warnings.push('120 FPS uchun qayta ishlash ancha uzoq davom etadi.');
        }
        if (s.duration > LONG_VIDEO_WARN_SEC) {
          warnings.push('Uzun video uchun kadr interpolyatsiyasi brauzerda bir necha daqiqa davom etishi mumkin.');
        }
      }
    }

    const size = wantsQuality ? targetSize(s.width, s.height, s.targetRes) : null;
    if (wantsQuality && s.targetRes && s.targetRes !== 'keep' && !size) {
      warnings.push('Tanlangan o‘lcham manbadan katta emas — o‘lcham o‘zgartirilmaydi.');
    }
    if (size && size.h > HEIGHT_MAX) {
      errors.push(`Chiqish o‘lchami ${HEIGHT_MAX}p (4K) dan oshmasligi kerak.`);
    }

    const hasQuality = wantsQuality && Boolean(s.denoise || s.sharpen || s.artifacts || size);
    if (!fps && !hasQuality && errors.length === 0) {
      errors.push('Kamida bitta yaxshilash amalini tanlang.');
    }

    const filters = [];
    if (hasQuality && s.artifacts) filters.push('hqdn3d=4:3:6:4');
    else if (hasQuality && s.denoise) filters.push('hqdn3d=2:1.5:3:3');
    filters.push(size ? `scale=${size.w}:${size.h}:flags=lanczos` : 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    if (hasQuality && s.sharpen) filters.push('unsharp=5:5:0.8:3:3:0.4');
    if (fps) filters.push(`minterpolate=fps=${fps}:mi_mode=mci:mc_mode=obmc:me_mode=bidir:scd=fdiff`);

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      fps,
      srcFps,
      size,
      filters,
      hasFps: Boolean(fps),
      hasQuality
    };
  }

  /** Rejadan FFmpeg argumentlarini hosil qiladi. encoder: 'libx264' yoki 'mpeg4' (zaxira). */
  function buildFfmpegArgs(plan, input, output, encoder) {
    const args = ['-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', plan.filters.join(',')];
    if (encoder === 'mpeg4') {
      args.push('-c:v', 'mpeg4', '-q:v', '4');
    } else {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20');
    }
    args.push('-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-y', output);
    return args;
  }

  // ---------- FFmpeg.wasm (brauzerda, faqat ishga tushirilganda yuklanadi) ----------

  let enginePromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Skript yuklanmadi: ' + src));
      document.head.appendChild(script);
    });
  }

  function loadEngine() {
    if (!enginePromise) {
      enginePromise = (async () => {
        if (!window.FFmpegWASM) await loadScript(FFMPEG_JS);
        if (!window.FFmpegUtil) await loadScript(UTIL_JS);
        const coreURL = await window.FFmpegUtil.toBlobURL(CORE_JS, 'text/javascript');
        const wasmURL = await window.FFmpegUtil.toBlobURL(CORE_WASM, 'application/wasm');
        return { coreURL, wasmURL };
      })().catch((err) => {
        enginePromise = null;
        throw err;
      });
    }
    return enginePromise;
  }

  /** Xatoni tushunarli matnga aylantiradi (worker ErrorEvent larida message bo‘sh bo‘lishi mumkin). */
  function describeError(err) {
    if (!err) return 'Noma’lum xato';
    const parts = [];
    if (err.name) parts.push(String(err.name));
    if (err.message) parts.push(String(err.message));
    if (err.type) parts.push('type=' + err.type);
    if (err.filename) parts.push(`fayl=${err.filename}:${err.lineno || 0}`);
    return parts.length ? parts.join(' | ') : String(err);
  }

  function pushLog(job, message) {
    job.log.push(String(message));
    if (job.log.length > 300) job.log.splice(0, job.log.length - 300);
  }

  function throwIfCancelled(job) {
    if (job.cancelled) throw new CancelledError();
  }

  /** exec ni bekor qilish imkoniyati bilan o‘raydi. */
  function execWithAbort(job, ff, args) {
    return new Promise((resolve, reject) => {
      job.abort = reject;
      ff.exec(args).then(resolve, reject);
    }).finally(() => {
      job.abort = null;
    });
  }

  function disposeInstance(job, ff) {
    if (ff) {
      try {
        ff.terminate();
      } catch (_) {
        /* allaqachon to‘xtatilgan */
      }
    }
    job.ffmpeg = null;
  }

  async function run(job, file, plan, hooks) {
    const ext = FB.media.extOf(file.name) || 'mp4';
    const input = `input.${ext}`;
    const output = 'output.mp4';
    let ff = null;

    try {
      hooks.onStage('load');
      let engine;
      try {
        engine = await loadEngine();
      } catch (err) {
        throw new ProcessingError(
          'FFmpeg fayllari topilmadi yoki yuklanmadi. Loyiha papkasida `npm install` buyrug‘ini ishga tushiring, so‘ng sahifani yangilang.',
          describeError(err)
        );
      }
      throwIfCancelled(job);

      ff = new window.FFmpegWASM.FFmpeg();
      job.ffmpeg = ff;
      ff.on('log', ({ message }) => pushLog(job, message));
      ff.on('progress', ({ progress }) => {
        if (!job.cancelled && Number.isFinite(progress)) {
          hooks.onProgress(Math.min(1, Math.max(0, progress)));
        }
      });
      try {
        await ff.load({ coreURL: engine.coreURL, wasmURL: engine.wasmURL });
      } catch (err) {
        throw new ProcessingError('FFmpeg motorini ishga tushirib bo‘lmadi. Brauzeringiz WebAssembly’ni qo‘llab-quvvatlashini tekshiring.', describeError(err));
      }
      throwIfCancelled(job);

      hooks.onStage('write');
      await ff.writeFile(input, await window.FFmpegUtil.fetchFile(file));
      throwIfCancelled(job);

      hooks.onStage('exec');
      let code = await execWithAbort(job, ff, buildFfmpegArgs(plan, input, output, 'libx264'));
      if (code !== 0) {
        pushLog(job, 'libx264 bilan muvaffaqiyatsiz — mpeg4 kodek bilan qayta urinilmoqda.');
        await ff.deleteFile(output).catch(() => {});
        code = await execWithAbort(job, ff, buildFfmpegArgs(plan, input, output, 'mpeg4'));
      }
      throwIfCancelled(job);

      if (code !== 0) {
        throw new ProcessingError(
          'Video qayta ishlanmadi. Fayl buzilgan bo‘lishi yoki formati qo‘llab-quvvatlanmasligi mumkin.',
          job.log.slice(-25).join('\n')
        );
      }

      hooks.onStage('finalize');
      const data = await ff.readFile(output);
      if (!data || !data.length) {
        throw new ProcessingError('Natija fayli bo‘sh chiqdi.', job.log.slice(-25).join('\n'));
      }
      return new Blob([data], { type: 'video/mp4' });
    } catch (err) {
      if (err instanceof CancelledError || err instanceof ProcessingError) throw err;
      throw new ProcessingError('Kutilmagan xatolik yuz berdi.', describeError(err));
    } finally {
      disposeInstance(job, ff);
    }
  }

  /**
   * Qayta ishlashni boshlaydi. Qaytaradi: { promise, cancel() }.
   * hooks: { onStage(id), onProgress(0..1) }
   */
  function startProcessing(file, plan, hooks) {
    const safeHooks = {
      onStage: (hooks && hooks.onStage) || function () {},
      onProgress: (hooks && hooks.onProgress) || function () {}
    };
    const job = { cancelled: false, ffmpeg: null, abort: null, log: [] };

    job.cancel = function () {
      if (job.cancelled) return;
      job.cancelled = true;
      if (job.abort) job.abort(new CancelledError());
      if (job.ffmpeg) disposeInstance(job, job.ffmpeg);
    };

    job.promise = run(job, file, plan, safeHooks);
    return job;
  }

  root.FB.processor = {
    FPS_MAX,
    targetSize,
    planFromSettings,
    buildFfmpegArgs,
    startProcessing,
    CancelledError,
    ProcessingError
  };
})(typeof window !== 'undefined' ? window : globalThis);
