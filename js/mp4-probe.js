/*
 * FrameBoost AI — MP4/MOV konteyner tahlili.
 * Faqat "moov" (metama'lumot) qutisi o‘qiladi, video esa xotiraga yuklanmaydi.
 * FPS video trekdagi "stts" jadvalidan aniq hisoblanadi.
 */
(function (root) {
  'use strict';

  const STANDARD_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120];

  /** Qiymatni eng yaqin standart kadr tezligiga yaxlitlaydi (masalan 29.9700 -> 29.97). */
  function roundFps(value) {
    if (!Number.isFinite(value) || value <= 0) return null;
    let best = null;
    let bestDiff = Infinity;
    for (const std of STANDARD_FPS) {
      const diff = Math.abs(value - std);
      if (diff < bestDiff) {
        best = std;
        bestDiff = diff;
      }
    }
    if (bestDiff < 0.03) return best;
    return Math.round(value * 100) / 100;
  }

  function fourcc(view, offset) {
    return String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
  }

  /** Berilgan oraliqdagi ISO BMFF qutilarini ro‘yxatlaydi. */
  function parseBoxes(view, start, end) {
    const boxes = [];
    let pos = start;
    while (pos + 8 <= end) {
      let size = view.getUint32(pos);
      let header = 8;
      if (size === 1) {
        if (pos + 16 > end) break;
        size = Number(view.getBigUint64(pos + 8));
        header = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < header || pos + size > end) break;
      boxes.push({ type: fourcc(view, pos + 4), start: pos, end: pos + size, data: pos + header });
      pos += size;
    }
    return boxes;
  }

  function findBox(view, parent, type) {
    return parseBoxes(view, parent.data, parent.end).find((b) => b.type === type) || null;
  }

  /** "moov" ichidan birinchi video trekning kadr tezligini hisoblaydi. */
  function fpsFromMoov(view) {
    const moov = parseBoxes(view, 0, view.byteLength).find((b) => b.type === 'moov');
    if (!moov) return null;

    const traks = parseBoxes(view, moov.data, moov.end).filter((b) => b.type === 'trak');
    for (const trak of traks) {
      const mdia = findBox(view, trak, 'mdia');
      if (!mdia) continue;

      const hdlr = findBox(view, mdia, 'hdlr');
      if (!hdlr || fourcc(view, hdlr.data + 8) !== 'vide') continue;

      const mdhd = findBox(view, mdia, 'mdhd');
      const minf = findBox(view, mdia, 'minf');
      const stbl = minf ? findBox(view, minf, 'stbl') : null;
      const stts = stbl ? findBox(view, stbl, 'stts') : null;
      if (!mdhd || !stts) continue;

      const version = view.getUint8(mdhd.data);
      const timescale = view.getUint32(mdhd.data + (version === 1 ? 20 : 12));
      const entries = view.getUint32(stts.data + 4);

      let frames = 0;
      let ticks = 0;
      for (let i = 0; i < entries; i++) {
        const p = stts.data + 8 + i * 8;
        if (p + 8 > stts.end) break;
        const count = view.getUint32(p);
        frames += count;
        ticks += count * view.getUint32(p + 4);
      }
      if (frames > 0 && ticks > 0 && timescale > 0) {
        return (frames * timescale) / ticks;
      }
    }
    return null;
  }

  /** Fayl boshidan yuqori darajadagi qutini qidiradi, faqat sarlavhalarni o‘qiydi. */
  async function findTopLevelBox(blob, type) {
    let pos = 0;
    while (pos + 8 <= blob.size) {
      const len = Math.min(16, blob.size - pos);
      const view = new DataView(await blob.slice(pos, pos + len).arrayBuffer());
      let size = view.getUint32(0);
      if (size === 1) {
        size = Number(view.getBigUint64(8));
      } else if (size === 0) {
        size = blob.size - pos;
      }
      if (size < 8) return null;
      if (fourcc(view, 4) === type) {
        return { start: pos, end: Math.min(pos + size, blob.size) };
      }
      pos += size;
    }
    return null;
  }

  /** MP4/MOV (Blob yoki File) uchun aniq FPS. Topilmasa null qaytaradi. */
  async function probeMp4Fps(blob) {
    try {
      const box = await findTopLevelBox(blob, 'moov');
      if (!box) return null;
      const buffer = await blob.slice(box.start, box.end).arrayBuffer();
      return roundFps(fpsFromMoov(new DataView(buffer)));
    } catch (_) {
      return null;
    }
  }

  root.FB = root.FB || {};
  root.FB.roundFps = roundFps;
  root.FB.probeMp4Fps = probeMp4Fps;
  root.FB.fpsFromMoov = fpsFromMoov;
})(typeof window !== 'undefined' ? window : globalThis);
