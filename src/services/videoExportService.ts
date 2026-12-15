import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import {
  BlurBoxConfig,
  DialogueSegment,
  DubbingVoiceSettings,
  ExportResult,
  WatermarkConfig,
} from '../types';
import {
  drawCompositedFrame,
  TARGET_HEIGHT,
  TARGET_WIDTH,
} from './mediaProcessor';

export interface CapacitorFFmpegPlugin {
  execute(options: { command: string }): Promise<{ returnCode: number; output?: string }>;
}

const NativeFFmpeg = registerPlugin<CapacitorFFmpegPlugin>('FFmpeg');

export function isCapacitorNative(): boolean {
  return Capacitor.isNativePlatform();
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function decodeBase64AudioToBuffer(
  audioCtx: BaseAudioContext,
  base64: string
): Promise<AudioBuffer> {
  const bytes = base64ToUint8Array(base64);
  const arrayBuf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  return audioCtx.decodeAudioData(arrayBuf);
}

export function findActiveSubtitleText(
  segments: DialogueSegment[],
  currentTime: number
): string | null {
  for (const seg of segments) {
    for (const chunk of seg.chunks) {
      if (currentTime >= chunk.startTime && currentTime <= chunk.endTime) {
        return chunk.text;
      }
    }
  }
  return null;
}

function formatSrtTimestamp(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(msTotal / 3_600_000);
  const mins = Math.floor((msTotal % 3_600_000) / 60_000);
  const secs = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(
    2,
    '0'
  )}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function generateSrtFromSegments(segments: DialogueSegment[]): string {
  let index = 1;
  const entries: string[] = [];
  for (const seg of segments) {
    for (const chunk of seg.chunks) {
      if (!chunk.text.trim()) continue;
      entries.push(
        `${index}\n${formatSrtTimestamp(chunk.startTime)} --> ${formatSrtTimestamp(
          chunk.endTime
        )}\n${chunk.text.trim()}`
      );
      index++;
    }
  }
  return entries.join('\n\n');
}

/**
 * Builds deterministic FFmpeg filtergraph arguments for Capacitor Android APK native export.
 */
export function buildFfmpegCommand(params: {
  inputVideoPath: string;
  watermarkPath: string | null;
  srtPath: string;
  ttsClipPaths: Array<{ path: string; startTime: number }>;
  outputPath: string;
  blurBox: BlurBoxConfig;
  watermark: WatermarkConfig;
  voiceSettings: DubbingVoiceSettings;
}): string {
  const {
    inputVideoPath,
    watermarkPath,
    srtPath,
    ttsClipPaths,
    outputPath,
    blurBox,
    watermark,
    voiceSettings,
  } = params;

  const inputs: string[] = [`-i "${inputVideoPath}"`];
  let nextInputIdx = 1;
  let watermarkIdx = -1;
  if (watermark.enabled && watermarkPath) {
    inputs.push(`-i "${watermarkPath}"`);
    watermarkIdx = nextInputIdx++;
  }

  const audioInputs: Array<{ idx: number; delayMs: number }> = [];
  for (const clip of ttsClipPaths) {
    inputs.push(`-i "${clip.path}"`);
    audioInputs.push({
      idx: nextInputIdx++,
      delayMs: Math.max(0, Math.round(clip.startTime * 1000)),
    });
  }

  const videoFilters: string[] = [
    `[0:v]scale=${TARGET_WIDTH}:${TARGET_HEIGHT}:force_original_aspect_ratio=decrease,pad=${TARGET_WIDTH}:${TARGET_HEIGHT}:(ow-iw)/2:(oh-ih)/2:black[base]`,
  ];
  let currentV = '[base]';

  if (blurBox.enabled && blurBox.width > 0.01 && blurBox.height > 0.01) {
    const bx = Math.round(blurBox.x * TARGET_WIDTH);
    const by = Math.round(blurBox.y * TARGET_HEIGHT);
    const bw = Math.max(4, Math.round(blurBox.width * TARGET_WIDTH));
    const bh = Math.max(4, Math.round(blurBox.height * TARGET_HEIGHT));
    const sigma = Math.max(4, Math.round(blurBox.intensity));
    videoFilters.push(
      `${currentV}split[v_main][v_blur_src];` +
        `[v_blur_src]crop=${bw}:${bh}:${bx}:${by},boxblur=${sigma}:1[v_blurred];` +
        `[v_main][v_blurred]overlay=${bx}:${by}[v_with_blur]`
    );
    currentV = '[v_with_blur]';
  }

  if (watermarkIdx >= 0) {
    const logoW = Math.round(TARGET_WIDTH * watermark.scale);
    const marginPx = Math.round(TARGET_WIDTH * watermark.margin);
    videoFilters.push(
      `[${watermarkIdx}:v]scale=${logoW}:-1,format=rgba,colorchannelmixer=aa=${watermark.opacity.toFixed(
        2
      )}[wm];` +
        `${currentV}[wm]overlay=W-w-${marginPx}:${marginPx}[v_with_wm]`
    );
    currentV = '[v_with_wm]';
  }

  // Yellow Burmese captions (#FACC15 -> &H0015CCFA in ASS BGR) with semi-transparent dark box (rgba(0,0,0,0.45))
  const escapedSrt = srtPath.replace(/:/g, '\\:');
  videoFilters.push(
    `${currentV}subtitles='${escapedSrt}':force_style='FontName=Noto Sans Myanmar,FontSize=20,PrimaryColour=&H0015CCFA,BackColour=&H73000000,BorderStyle=4,Outline=0,Shadow=0,Alignment=2,MarginV=85'[v_out]`
  );

  // Audio filtergraph: isolated TTS clips scheduled at exact startTime (original audio stripped via -an / omitted 0:a)
  let audioMap = '';
  if (audioInputs.length > 0) {
    const tempo = Math.max(0.5, Math.min(2.0, voiceSettings.speed)).toFixed(2);
    const delayedLabels: string[] = [];
    audioInputs.forEach((a, i) => {
      const label = `[a${i}]`;
      videoFilters.push(
        `[${a.idx}:a]atempo=${tempo},adelay=${a.delayMs}|${a.delayMs}${label}`
      );
      delayedLabels.push(label);
    });
    videoFilters.push(
      `${delayedLabels.join('')}amix=inputs=${delayedLabels.length}:normalize=0[a_out]`
    );
    audioMap = '-map "[a_out]" -c:a aac -b:a 192k';
  } else {
    audioMap = '-an';
  }

  return `${inputs.join(' ')} -filter_complex "${videoFilters.join(
    ';'
  )}" -map "[v_out]" ${audioMap} -c:v libx264 -preset veryfast -crf 22 -r 30 -movflags +faststart "${outputPath}"`;
}

/**
 * Capacitor Native Android FFmpeg Bridge ready for APK packaging
 * using @capacitor/core + @capacitor/filesystem + native FFmpeg plugin
 * (compatible with @capawesome-team/capacitor-ffmpeg or FFmpegKit).
 */
export async function exportWithCapacitorFFmpeg(params: {
  inputVideoPath: string;
  watermarkPath: string | null;
  segments: DialogueSegment[];
  blurBox: BlurBoxConfig;
  watermark: WatermarkConfig;
  voiceSettings: DubbingVoiceSettings;
  onProgress?: (pct: number) => void;
}): Promise<{ outputPath: string; command: string }> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error(
      'Capacitor Native FFmpeg Plugin မတွေ့ပါ (Android APK ပတ်ဝန်းကျင်တွင်သာ အလုပ်လုပ်ပါသည်)။'
    );
  }

  params.onProgress?.(10);
  const srtContent = generateSrtFromSegments(params.segments);
  const srtFile = await Filesystem.writeFile({
    path: 'yaykhe_captions.srt',
    data: srtContent,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });

  const ttsClipPaths: Array<{ path: string; startTime: number }> = [];
  for (let i = 0; i < params.segments.length; i++) {
    const seg = params.segments[i];
    if (!seg.ttsAudioBase64) continue;
    const saved = await Filesystem.writeFile({
      path: `tts_clip_${i}.wav`,
      data: seg.ttsAudioBase64,
      directory: Directory.Cache,
    });
    ttsClipPaths.push({ path: saved.uri, startTime: seg.startTime });
  }

  params.onProgress?.(35);
  const outUri = await Filesystem.getUri({
    path: `yaykhe_dubbed_${Date.now()}.mp4`,
    directory: Directory.Cache,
  });

  const command = buildFfmpegCommand({
    inputVideoPath: params.inputVideoPath,
    watermarkPath: params.watermarkPath,
    srtPath: srtFile.uri,
    ttsClipPaths,
    outputPath: outUri.uri,
    blurBox: params.blurBox,
    watermark: params.watermark,
    voiceSettings: params.voiceSettings,
  });

  const res = await NativeFFmpeg.execute({ command });
  if (res.returnCode !== 0) {
    throw new Error(`FFmpeg Native Export မအောင်မြင်ပါ (code ${res.returnCode})`);
  }

  params.onProgress?.(100);
  return { outputPath: outUri.uri, command };
}

/**
 * Web Browser Step 5 Export:
 * - Native 1.0x video playback speed (video.muted = true, video.volume = 0)
 * - Isolated AudioContext scheduling each Burmese TTS clip at exact startTime
 * - Yellow Burmese captions (#FACC15) on dark pill (rgba(0,0,0,0.45)) only when active
 * - MediaRecorder combining canvas.captureStream(30) + isolated TTS audio
 */
export async function exportDubbedVideoWeb(params: {
  videoUrl: string;
  duration: number;
  segments: DialogueSegment[];
  blurBox: BlurBoxConfig;
  watermark: WatermarkConfig;
  voiceSettings: DubbingVoiceSettings;
  monitorAudioDuringExport?: boolean;
  onProgress: (pct: number, currentTime: number) => void;
  onLivePreviewCanvas?: (sourceCanvas: HTMLCanvasElement) => void;
}): Promise<ExportResult> {
  const {
    videoUrl,
    segments,
    blurBox,
    watermark,
    voiceSettings,
    monitorAudioDuringExport = true,
    onProgress,
  } = params;

  const video = document.createElement('video');
  video.src = videoUrl;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.playbackRate = 1.0;
  video.muted = true; // Strictly mute source video so original audio never leaks
  video.volume = 0;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Export အတွက် ဗီဒီယို ဖွင့်၍မရပါ။'));
  });

  let watermarkImg: HTMLImageElement | null = null;
  if (watermark.enabled && watermark.url) {
    watermarkImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = watermark.url!;
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_WIDTH;
  canvas.height = TARGET_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Export Canvas မရရှိပါ။');

  // Isolated AudioContext: ONLY TTS clips are connected here, never the source <video>
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const audioDest = audioCtx.createMediaStreamDestination();
  const masterGain = audioCtx.createGain();
  masterGain.gain.value = 1.0;
  masterGain.connect(audioDest);
  if (monitorAudioDuringExport) {
    masterGain.connect(audioCtx.destination);
  }

  // Pre-decode all generated TTS WAV clips
  const decodedClips: Array<{ startTime: number; buffer: AudioBuffer }> = [];
  for (const seg of segments) {
    if (!seg.ttsAudioBase64) continue;
    try {
      const buffer = await decodeBase64AudioToBuffer(audioCtx, seg.ttsAudioBase64);
      decodedClips.push({ startTime: seg.startTime, buffer });
    } catch {
      // Skip malformed clip cleanly
    }
  }

  const canvasStream = canvas.captureStream(30);
  const tracks = [
    ...canvasStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ];
  const combinedStream = new MediaStream(tracks);

  const mimeCandidates = [
    'video/mp4;codecs=avc1,mp4a',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const selectedMime =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const extension = selectedMime.includes('mp4') ? 'mp4' : 'webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: selectedMime,
    videoBitsPerSecond: 3_500_000,
    audioBitsPerSecond: 128_000,
  });

  const recordedChunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) recordedChunks.push(ev.data);
  };

  const recordingFinished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(recordedChunks, { type: selectedMime }));
    };
    recorder.onerror = () => reject(new Error('MediaRecorder export မအောင်မြင်ပါ။'));
  });

  // Reset to start and synchronize AudioContext scheduling with native 1.0x playback
  video.currentTime = 0;
  video.playbackRate = 1.0;
  video.muted = true;
  video.volume = 0;

  const totalDuration = Math.max(0.5, video.duration || params.duration || 1);
  recorder.start(250);

  const audioBaseTime = audioCtx.currentTime + 0.05;
  const scheduledSources: AudioBufferSourceNode[] = [];
  for (const clip of decodedClips) {
    const src = audioCtx.createBufferSource();
    src.buffer = clip.buffer;
    src.playbackRate.value = voiceSettings.speed;
    src.detune.value = (voiceSettings.pitch - 1) * 1200;
    src.connect(masterGain);
    src.start(audioBaseTime + Math.max(0, clip.startTime));
    scheduledSources.push(src);
  }

  await video.play();

  let rafId = 0;
  const renderLoop = () => {
    const t = video.currentTime;
    const activeText = findActiveSubtitleText(segments, t);

    drawCompositedFrame({
      ctx,
      video,
      width: TARGET_WIDTH,
      height: TARGET_HEIGHT,
      blurBox,
      watermarkImg,
      watermark,
      activeSubtitleText: activeText,
    });

    params.onLivePreviewCanvas?.(canvas);
    onProgress(Math.min(99, Math.round((t / totalDuration) * 100)), t);

    if (!video.ended && !video.paused) {
      rafId = requestAnimationFrame(renderLoop);
    }
  };
  rafId = requestAnimationFrame(renderLoop);

  await new Promise<void>((resolve) => {
    video.onended = () => resolve();
  });

  cancelAnimationFrame(rafId);
  onProgress(100, totalDuration);

  scheduledSources.forEach((s) => {
    try {
      s.stop();
    } catch {
      // Ignore already ended source
    }
  });

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  const blob = await recordingFinished;
  combinedStream.getTracks().forEach((t) => t.stop());
  await audioCtx.close().catch(() => {});

  const url = URL.createObjectURL(blob);
  return {
    url,
    blob,
    mimeType: selectedMime,
    extension,
    duration: totalDuration,
    sizeBytes: blob.size,
    mode: 'web-mediarecorder',
  };
}
