import { useState, ChangeEvent } from 'react';
import { Upload, Film, CheckCircle2, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { VideoAssetState } from '../../types';
import {
  downscaleVideoTo720p,
  MAX_FILE_SIZE_BYTES,
} from '../../services/mediaProcessor';
import { formatTimestamp } from '../../utils/burmeseSubtitle';

interface Step1UploadProps {
  videoAsset: VideoAssetState | null;
  onVideoReady: (next: VideoAssetState) => void;
  onNext: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Step1Upload({ videoAsset, onVideoReady, onNext }: Step1UploadProps) {
  const [processing, setProcessing] = useState(false);
  const [downscalePct, setDownscalePct] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setProcessing(true);
    setDownscalePct(null);
    setStatusNote('ဗီဒီယို အချက်အလက် စစ်ဆေးနေပါသည်...');

    const rawUrl = URL.createObjectURL(file);

    try {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.playsInline = true;
      probe.muted = true;
      probe.src = rawUrl;

      await new Promise<void>((resolve, reject) => {
        probe.onloadedmetadata = () => {
          probe.currentTime = 0.1; // Instant mobile thumbnail seek
          resolve();
        };
        probe.onerror = () =>
          reject(new Error('ဗီဒီယို ဖိုင်ကို ဖတ်ရှု၍ မရပါ။ MP4 ဖိုင်ဖြစ်ကြောင်း စစ်ဆေးပါ။'));
      });

      const vw = probe.videoWidth || 720;
      const vh = probe.videoHeight || 1280;
      const dur = probe.duration || 0;
      const isOversized =
        file.size > MAX_FILE_SIZE_BYTES || Math.max(vw, vh) > 1080;

      if (isOversized) {
        setStatusNote(
          'ဗီဒီယို အရွယ်အစား ကြီးမားနေသဖြင့် 720p (720×1280 · 9:16) သို့ အလိုအလျောက် ချုံ့နေပါသည်...'
        );
        setDownscalePct(0);
        const downscaledBlob = await downscaleVideoTo720p(rawUrl, (pct) => {
          setDownscalePct(pct);
        });
        URL.revokeObjectURL(rawUrl);

        const nextUrl = URL.createObjectURL(downscaledBlob);
        onVideoReady({
          fileName: file.name,
          originalSizeBytes: file.size,
          processedSizeBytes: downscaledBlob.size,
          duration: dur,
          width: 720,
          height: 1280,
          wasDownscaled: true,
          url: nextUrl,
          file: downscaledBlob,
        });
      } else {
        onVideoReady({
          fileName: file.name,
          originalSizeBytes: file.size,
          processedSizeBytes: file.size,
          duration: dur,
          width: vw,
          height: vh,
          wasDownscaled: false,
          url: rawUrl,
          file,
        });
      }
      setStatusNote(null);
      setDownscalePct(null);
    } catch (err) {
      URL.revokeObjectURL(rawUrl);
      setError(err instanceof Error ? err.message : 'ဗီဒီယို ထည့်သွင်းမှု မအောင်မြင်ပါ။');
      setStatusNote(null);
      setDownscalePct(null);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="text-base sm:text-lg font-bold text-white">
          ၁။ ဗီဒီယို ထည့်သွင်းခြင်း
        </h2>
        <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
          ဖုန်း သို့မဟုတ် ကွန်ပျူတာထဲမှ MP4 ဗီဒီယိုကို ရွေးချယ်ပါ။ 100MB သို့မဟုတ် 1080p ထက် ကျော်လွန်ပါက 720p (9:16) သို့ အလိုအလျောက် ချုံ့ပေးပါမည်။
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <label
        className={`block rounded-2xl border-2 border-dashed transition-colors p-6 text-center cursor-pointer ${
          processing
            ? 'border-[#FF5722]/50 bg-[#0D0D0F] pointer-events-none'
            : 'border-[#2C2C35] hover:border-[#FF5722] bg-[#0D0D0F]'
        }`}
      >
        <input
          type="file"
          accept="video/mp4,video/*"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
          disabled={processing}
        />
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#18181C] border border-[#27272E] flex items-center justify-center mb-3">
          {processing ? (
            <Loader2 className="w-6 h-6 text-[#FF5722] animate-spin" />
          ) : (
            <Upload className="w-6 h-6 text-[#FF5722]" />
          )}
        </div>
        <p className="text-sm font-semibold text-white">
          {processing ? statusNote : 'MP4 ဗီဒီယို ရွေးချယ်ရန် နှိပ်ပါ'}
        </p>
        <p className="text-xs text-[#71717A] mt-1">
          9:16 TikTok / Reels / Shorts · 16:9 ဖိုင်များကိုလည်း 9:16 ဘောင်ထဲ အလိုအလျောက် ချိန်ညှိပေးပါမည်
        </p>

        {downscalePct !== null && (
          <div className="mt-4 max-w-xs mx-auto space-y-1.5">
            <div className="w-full h-2 rounded-full bg-[#18181C] overflow-hidden">
              <div
                className="h-full bg-[#FF5722] transition-all duration-200"
                style={{ width: `${downscalePct}%` }}
              />
            </div>
            <p className="text-xs font-mono tabular-nums text-[#FACC15]">
              720p ပြောင်းလဲမှု: {downscalePct}%
            </p>
          </div>
        )}
      </label>

      {videoAsset && !processing && (
        <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#18181C] border border-[#27272E] flex items-center justify-center shrink-0">
            <Film className="w-5 h-5 text-[#FACC15]" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-white truncate">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{videoAsset.fileName}</span>
            </div>
            <div className="text-xs text-[#9CA3AF] mt-1 flex flex-wrap items-center gap-1.5 tabular-nums">
              <span>
                {videoAsset.width}×{videoAsset.height}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatTimestamp(videoAsset.duration)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(videoAsset.processedSizeBytes)}</span>
              {videoAsset.wasDownscaled && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">720p သို့ ချုံ့ပြီး</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="pt-2 flex justify-end">
        <button
          type="button"
          disabled={!videoAsset || processing}
          onClick={onNext}
          className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <span>အဆင့် (၂) ရုပ်ပုံ ပြင်ဆင်ရန်</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
