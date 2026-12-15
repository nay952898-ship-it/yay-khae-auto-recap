import { BlurBoxConfig, WatermarkConfig } from '../types';

export const TARGET_WIDTH = 720;
export const TARGET_HEIGHT = 1280;
export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100MB

/**
 * Auto-downscales oversized videos (>100MB or >1080p) into smooth 720x1280 (9:16)
 * using an offscreen canvas + MediaRecorder while preserving the original audio track.
 */
export async function downscaleVideoTo720p(
  sourceUrl: string,
  onProgress: (pct: number) => void
): Promise<Blob> {
  const video = document.createElement('video');
  video.src = sourceUrl;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.muted = false;
  video.volume = 1;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('ဗီဒီယို 720p ချုံ့ရန် ဖတ်ရှုမရပါ။'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_WIDTH;
  canvas.height = TARGET_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context မရရှိပါ။');

  const canvasStream = canvas.captureStream(30);
  const combinedTracks = [...canvasStream.getVideoTracks()];

  // Preserve original audio track during Step 1 normalization so Step 3 can transcribe it
  const captureEl = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  const srcStream = captureEl.captureStream?.() || captureEl.mozCaptureStream?.();
  if (srcStream) {
    srcStream.getAudioTracks().forEach((t) => combinedTracks.push(t));
  }

  const outputStream = new MediaStream(combinedTracks);
  const mimeCandidates = [
    'video/mp4;codecs=avc1,mp4a',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const selectedMime =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  const recorder = new MediaRecorder(outputStream, {
    mimeType: selectedMime,
    videoBitsPerSecond: 2_800_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const completion = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: selectedMime }));
    };
    recorder.onerror = () => reject(new Error('720p ဗီဒီယို ချုံ့ခြင်း မအောင်မြင်ပါ။'));
  });

  video.currentTime = 0;
  recorder.start(250);
  await video.play();

  const duration = Math.max(0.5, video.duration || 1);
  let rafId = 0;

  const drawFrame = () => {
    drawVideoFit9x16(ctx, video, TARGET_WIDTH, TARGET_HEIGHT);
    const pct = Math.min(99, Math.round((video.currentTime / duration) * 100));
    onProgress(pct);
    if (!video.ended && !video.paused) {
      rafId = requestAnimationFrame(drawFrame);
    }
  };
  rafId = requestAnimationFrame(drawFrame);

  await new Promise<void>((resolve) => {
    video.onended = () => resolve();
  });

  cancelAnimationFrame(rafId);
  onProgress(100);
  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  const blob = await completion;
  outputStream.getTracks().forEach((t) => t.stop());
  return blob;
}

export function drawVideoFit9x16(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasWidth: number,
  canvasHeight: number
) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const vw = video.videoWidth || canvasWidth;
  const vh = video.videoHeight || canvasHeight;
  if (vw === 0 || vh === 0) return;

  const videoAspect = vw / vh;
  const canvasAspect = canvasWidth / canvasHeight;

  let drawW = canvasWidth;
  let drawH = canvasHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (videoAspect > canvasAspect) {
    // Landscape or wider source: fit width cleanly inside 9:16 frame
    drawW = canvasWidth;
    drawH = canvasWidth / videoAspect;
    offsetY = (canvasHeight - drawH) / 2;
  } else {
    // Portrait or taller source: cover height cleanly
    drawH = canvasHeight;
    drawW = canvasHeight * videoAspect;
    offsetX = (canvasWidth - drawW) / 2;
  }

  ctx.drawImage(video, offsetX, offsetY, drawW, drawH);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export function drawCompositedFrame(params: {
  ctx: CanvasRenderingContext2D;
  video: HTMLVideoElement;
  width: number;
  height: number;
  blurBox: BlurBoxConfig;
  watermarkImg: HTMLImageElement | null;
  watermark: WatermarkConfig;
  activeSubtitleText: string | null;
}) {
  const {
    ctx,
    video,
    width,
    height,
    blurBox,
    watermarkImg,
    watermark,
    activeSubtitleText,
  } = params;

  // 1. Base 9:16 Video Frame
  drawVideoFit9x16(ctx, video, width, height);

  // 2. Blur Box Region
  if (blurBox.enabled && blurBox.width > 0.01 && blurBox.height > 0.01) {
    const bx = Math.round(blurBox.x * width);
    const by = Math.round(blurBox.y * height);
    const bw = Math.round(blurBox.width * width);
    const bh = Math.round(blurBox.height * height);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.clip();

    if (typeof (ctx as unknown as { filter?: string }).filter === 'string') {
      ctx.filter = `blur(${blurBox.intensity}px)`;
      drawVideoFit9x16(ctx, video, width, height);
      ctx.filter = 'none';
    } else {
      (ctx as CanvasRenderingContext2D).fillStyle = 'rgba(13, 13, 15, 0.78)';
      (ctx as CanvasRenderingContext2D).fillRect(bx, by, bw, bh);
    }
    ctx.restore();
  }

  // 3. Top-Right Watermark Logo
  if (watermark.enabled && watermarkImg && watermarkImg.complete && watermarkImg.naturalWidth > 0) {
    const logoW = Math.round(width * watermark.scale);
    const aspect = watermarkImg.naturalHeight / watermarkImg.naturalWidth;
    const logoH = Math.round(logoW * aspect);
    const marginPx = Math.round(width * watermark.margin);
    const wx = width - logoW - marginPx;
    const wy = marginPx;

    ctx.save();
    ctx.globalAlpha = watermark.opacity;
    ctx.drawImage(watermarkImg, wx, wy, logoW, logoH);
    ctx.restore();
  }

  // 4. Yellow Burmese Captions (#FACC15) on Dark Pill (rgba(0,0,0,0.45)) ONLY when text is active
  if (activeSubtitleText && activeSubtitleText.trim().length > 0) {
    const fontSize = Math.round(width * 0.044); // ~32px on 720px canvas
    ctx.save();
    ctx.font = `700 ${fontSize}px "Noto Sans Myanmar", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxTextWidth = width * 0.82;
    const lines = wrapLines(ctx, activeSubtitleText.trim(), maxTextWidth);
    const lineHeight = Math.round(fontSize * 1.42);
    const maxLineW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);

    const padX = Math.round(width * 0.045);
    const padY = Math.round(width * 0.024);
    const pillW = Math.min(width * 0.9, maxLineW + padX * 2);
    const pillH = lines.length * lineHeight + padY * 2;
    const pillX = (width - pillW) / 2;
    const pillY = height * 0.79 - pillH / 2;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, Math.min(20, pillH / 2));
    ctx.fill();

    ctx.fillStyle = '#FACC15';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;

    lines.forEach((line, idx) => {
      const ly = pillY + padY + lineHeight * (idx + 0.5);
      ctx.fillText(line, width / 2, ly);
    });
    ctx.restore();
  }
}
