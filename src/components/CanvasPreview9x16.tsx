import {
  useEffect,
  useRef,
  useState,
  useCallback,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';
import {
  BlurBoxConfig,
  DialogueSegment,
  DubbingVoiceSettings,
  VideoAssetState,
  WatermarkConfig,
  WorkflowStep,
} from '../types';
import {
  drawCompositedFrame,
  TARGET_HEIGHT,
  TARGET_WIDTH,
} from '../services/mediaProcessor';
import {
  decodeBase64AudioToBuffer,
  findActiveSubtitleText,
} from '../services/videoExportService';
import { formatTimestamp } from '../utils/burmeseSubtitle';

interface CanvasPreview9x16Props {
  videoAsset: VideoAssetState | null;
  activeStep: WorkflowStep;
  blurBox: BlurBoxConfig;
  onChangeBlurBox: (next: BlurBoxConfig) => void;
  watermark: WatermarkConfig;
  segments: DialogueSegment[];
  voiceSettings: DubbingVoiceSettings;
  seekTrigger?: number | null;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

export function CanvasPreview9x16({
  videoAsset,
  activeStep,
  blurBox,
  onChangeBlurBox,
  watermark,
  segments,
  voiceSettings,
  seekTrigger,
}: CanvasPreview9x16Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const watermarkImgRef = useRef<HTMLImageElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const decodedBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muteOriginal, setMuteOriginal] = useState(true);

  const dragStateRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    origBox: BlurBoxConfig;
  } | null>(null);

  // Load watermark image element whenever URL changes
  useEffect(() => {
    if (!watermark.url) {
      watermarkImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      watermarkImgRef.current = img;
    };
    img.src = watermark.url;
  }, [watermark.url]);

  // Pre-decode any generated TTS clips for real-time Step 4/5 preview
  useEffect(() => {
    let cancelled = false;
    const decodeMissing = async () => {
      const hasTts = segments.some((s) => Boolean(s.ttsAudioBase64));
      if (!hasTts) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;

      for (const seg of segments) {
        if (cancelled) break;
        if (!seg.ttsAudioBase64) continue;
        const cacheKey = `${seg.id}:${seg.ttsAudioBase64.slice(0, 24)}`;
        if (decodedBuffersRef.current.has(cacheKey)) continue;
        try {
          const buf = await decodeBase64AudioToBuffer(ctx, seg.ttsAudioBase64);
          decodedBuffersRef.current.set(cacheKey, buf);
        } catch {
          // Ignore malformed audio
        }
      }
    };
    void decodeMissing();
    return () => {
      cancelled = true;
    };
  }, [segments]);

  const stopScheduledTts = useCallback(() => {
    scheduledSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    });
    scheduledSourcesRef.current = [];
  }, []);

  const scheduleTtsFromTime = useCallback(
    async (fromSec: number) => {
      stopScheduledTts();
      const hasTts = segments.some((s) => Boolean(s.ttsAudioBase64));
      if (!hasTts) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const now = ctx.currentTime;
      for (const seg of segments) {
        if (!seg.ttsAudioBase64) continue;
        const cacheKey = `${seg.id}:${seg.ttsAudioBase64.slice(0, 24)}`;
        let buf = decodedBuffersRef.current.get(cacheKey);
        if (!buf) {
          try {
            buf = await decodeBase64AudioToBuffer(ctx, seg.ttsAudioBase64);
            decodedBuffersRef.current.set(cacheKey, buf);
          } catch {
            continue;
          }
        }
        const delta = seg.startTime - fromSec;
        if (delta < -buf.duration / voiceSettings.speed) continue;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = voiceSettings.speed;
        src.detune.value = (voiceSettings.pitch - 1) * 1200;
        src.connect(ctx.destination);

        if (delta >= 0) {
          src.start(now + delta);
        } else {
          const offset = Math.max(0, -delta * voiceSettings.speed);
          src.start(now, offset);
        }
        scheduledSourcesRef.current.push(src);
      }
    },
    [segments, stopScheduledTts, voiceSettings.pitch, voiceSettings.speed]
  );

  // Render canvas frame continuously while playing or on state updates
  const renderOnce = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || video.readyState < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const activeSubtitle =
      activeStep >= 3 ? findActiveSubtitleText(segments, video.currentTime) : null;

    drawCompositedFrame({
      ctx,
      video,
      width: TARGET_WIDTH,
      height: TARGET_HEIGHT,
      blurBox,
      watermarkImg: watermarkImgRef.current,
      watermark,
      activeSubtitleText: activeSubtitle,
    });
  }, [activeStep, blurBox, segments, watermark]);

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const video = videoRef.current;
      if (video) {
        setCurrentTime(video.currentTime);
        renderOnce();
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    } else {
      renderOnce();
    }
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, renderOnce]);

  // Re-render when blurBox, watermark, or segments change while paused
  useEffect(() => {
    renderOnce();
  }, [blurBox, watermark, segments, activeStep, renderOnce]);

  // Seek when parent requests jump to a timestamp
  useEffect(() => {
    if (seekTrigger === null || seekTrigger === undefined) return;
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seekTrigger;
    setCurrentTime(seekTrigger);
    if (isPlaying) {
      void scheduleTtsFromTime(seekTrigger);
    }
  }, [seekTrigger, isPlaying, scheduleTtsFromTime]);

  // Force mute source video in Steps 4 & 5 when dubbed audio is present
  const hasAnyDub = segments.some((s) => Boolean(s.ttsAudioBase64));
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const shouldMute = activeStep >= 4 && hasAnyDub ? true : muteOriginal;
    video.muted = shouldMute;
    video.volume = shouldMute ? 0 : 1;
  }, [activeStep, hasAnyDub, muteOriginal]);

  // Reset play state on video change
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(videoAsset?.duration || 0);
    stopScheduledTts();
  }, [videoAsset?.url, videoAsset?.duration, stopScheduledTts]);

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video || !videoAsset) return;
    if (isPlaying) {
      video.pause();
      stopScheduledTts();
      setIsPlaying(false);
    } else {
      if (video.currentTime >= (video.duration || 0) - 0.1) {
        video.currentTime = 0;
      }
      video.playbackRate = 1.0;
      if (activeStep >= 4 && hasAnyDub) {
        video.muted = true;
        video.volume = 0;
        await scheduleTtsFromTime(video.currentTime);
      }
      await video.play();
      setIsPlaying(true);
    }
  };

  const handleScrub = (nextTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (isPlaying && activeStep >= 4 && hasAnyDub) {
      void scheduleTtsFromTime(nextTime);
    }
  };

  // Interactive Blur Box Pointer Handlers (Step 2)
  const startDrag = (e: ReactPointerEvent, mode: DragMode) => {
    if (activeStep !== 2 || !blurBox.enabled) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origBox: { ...blurBox },
    };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const drag = dragStateRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!drag || !rect || rect.width === 0 || rect.height === 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const o = drag.origBox;
    const minSize = 0.08;

    let { x, y, width, height } = o;

    if (drag.mode === 'move') {
      x = Math.max(0, Math.min(1 - width, o.x + dx));
      y = Math.max(0, Math.min(1 - height, o.y + dy));
    } else if (drag.mode === 'se') {
      width = Math.max(minSize, Math.min(1 - o.x, o.width + dx));
      height = Math.max(minSize, Math.min(1 - o.y, o.height + dy));
    } else if (drag.mode === 'sw') {
      const nextX = Math.max(0, Math.min(o.x + o.width - minSize, o.x + dx));
      width = o.x + o.width - nextX;
      x = nextX;
      height = Math.max(minSize, Math.min(1 - o.y, o.height + dy));
    } else if (drag.mode === 'ne') {
      width = Math.max(minSize, Math.min(1 - o.x, o.width + dx));
      const nextY = Math.max(0, Math.min(o.y + o.height - minSize, o.y + dy));
      height = o.y + o.height - nextY;
      y = nextY;
    } else if (drag.mode === 'nw') {
      const nextX = Math.max(0, Math.min(o.x + o.width - minSize, o.x + dx));
      const nextY = Math.max(0, Math.min(o.y + o.height - minSize, o.y + dy));
      width = o.x + o.width - nextX;
      height = o.y + o.height - nextY;
      x = nextX;
      y = nextY;
    }

    onChangeBlurBox({
      ...blurBox,
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3)),
      width: Number(width.toFixed(3)),
      height: Number(height.toFixed(3)),
    });
  };

  const endDrag = () => {
    dragStateRef.current = null;
  };

  return (
    <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-3.5 sm:p-4 flex flex-col items-center">
      <div className="w-full flex items-center justify-between text-xs text-[#9CA3AF] mb-2.5 px-1">
        <span>9:16 စတူဒီယို မြင်ကွင်း</span>
        <span className="font-mono tabular-nums">
          {formatTimestamp(currentTime)} / {formatTimestamp(duration)}
        </span>
      </div>

      {/* Hidden source video driving canvas & instant 0.1s thumbnail seek */}
      {videoAsset && (
        <video
          ref={videoRef}
          src={videoAsset.url}
          playsInline
          preload="auto"
          className="hidden"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setDuration(v.duration || videoAsset.duration);
            if (v.currentTime < 0.05) {
              v.currentTime = 0.1;
            }
          }}
          onSeeked={() => {
            renderOnce();
          }}
          onEnded={() => {
            setIsPlaying(false);
            stopScheduledTts();
          }}
        />
      )}

      {/* 9:16 Viewport Frame */}
      <div
        ref={containerRef}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative w-full max-w-[300px] sm:max-w-[320px] aspect-[9/16] rounded-xl overflow-hidden bg-[#000000] border border-[#27272E] select-none touch-none"
      >
        <canvas
          ref={canvasRef}
          width={TARGET_WIDTH}
          height={TARGET_HEIGHT}
          className="w-full h-full block"
        />

        {!videoAsset && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-5">
            <div className="w-12 h-12 rounded-2xl bg-[#18181C] border border-[#27272E] flex items-center justify-center mb-3 text-xs font-mono text-[#71717A]">
              9:16
            </div>
            <p className="text-xs font-medium text-[#D4D4D8]">
              ဗီဒီယို မထည့်ရသေးပါ
            </p>
            <p className="text-[11px] text-[#71717A] mt-1">
              အဆင့် (၁) တွင် MP4 ဗီဒီယို ဖိုင်ကို ရွေးချယ်ပါ
            </p>
          </div>
        )}

        {/* Interactive Draggable / Resizable Blur Box Overlay in Step 2 */}
        {videoAsset && activeStep === 2 && blurBox.enabled && (
          <div
            onPointerDown={(e) => startDrag(e, 'move')}
            style={{
              left: `${blurBox.x * 100}%`,
              top: `${blurBox.y * 100}%`,
              width: `${blurBox.width * 100}%`,
              height: `${blurBox.height * 100}%`,
            }}
            className="absolute border-2 border-[#FF5722] bg-[#FF5722]/10 rounded-lg cursor-move touch-none"
          >
            <span className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-[#FF5722] text-white text-[10px] font-medium whitespace-nowrap pointer-events-none">
              Blur Box (ရွှေ့/ချုံ့ချဲ့)
            </span>

            {/* Corner Resize Handles */}
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
              const posClass =
                corner === 'nw'
                  ? '-top-2 -left-2 cursor-nwse-resize'
                  : corner === 'ne'
                  ? '-top-2 -right-2 cursor-nesw-resize'
                  : corner === 'sw'
                  ? '-bottom-2 -left-2 cursor-nesw-resize'
                  : '-bottom-2 -right-2 cursor-nwse-resize';
              return (
                <div
                  key={corner}
                  onPointerDown={(e) => startDrag(e, corner)}
                  className={`absolute w-5 h-5 rounded-full bg-white border-2 border-[#FF5722] shadow ${posClass}`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Transport Controls */}
      {videoAsset && (
        <div className="w-full max-w-[320px] mt-3 space-y-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void togglePlay()}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FF5722] hover:bg-[#F4511E] text-white flex items-center justify-center shrink-0 transition-colors"
              aria-label={isPlaying ? 'ရပ်မည်' : 'ဖွင့်မည်'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={currentTime}
              onChange={(e) => handleScrub(Number(e.target.value))}
              className="flex-1 h-2 rounded-lg bg-[#0D0D0F] cursor-pointer"
              aria-label="ဗီဒီယို အချိန်ရွှေ့ရန်"
            />

            <button
              type="button"
              disabled={activeStep >= 4 && hasAnyDub}
              onClick={() => setMuteOriginal((m) => !m)}
              title={
                activeStep >= 4 && hasAnyDub
                  ? 'မြန်မာအသံ စမ်းသပ်နေစဉ် မူရင်းအသံ ပိတ်ထားပါသည်'
                  : 'မူရင်းအသံ ဖွင့်/ပိတ်'
              }
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-[#D4D4D8] disabled:opacity-50 flex items-center justify-center shrink-0"
            >
              {muteOriginal || (activeStep >= 4 && hasAnyDub) ? (
                <VolumeX className="w-4 h-4 text-[#9CA3AF]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#FACC15]" />
              )}
            </button>
          </div>
          {activeStep >= 4 && hasAnyDub && (
            <p className="text-[11px] text-[#9CA3AF] text-center">
              မြန်မာအသံ + စာတန်းထိုး တိုက်ရိုက် တွဲဖက်ပြသနေပါသည် (1.0x)
            </p>
          )}
        </div>
      )}
    </div>
  );
}
