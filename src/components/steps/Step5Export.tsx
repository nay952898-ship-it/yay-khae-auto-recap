import { useState } from 'react';
import {
  Download,
  Film,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Play,
} from 'lucide-react';
import {
  AuthUser,
  BlurBoxConfig,
  DialogueSegment,
  DubbingVoiceSettings,
  ExportResult,
  VideoAssetState,
  WatermarkConfig,
} from '../../types';
import { apiClient } from '../../services/apiClient';
import {
  buildFfmpegCommand,
  exportDubbedVideoWeb,
  generateSrtFromSegments,
  isCapacitorNative,
} from '../../services/videoExportService';

interface Step5ExportProps {
  authUser: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onRequestRewardedAd: () => void;
  videoAsset: VideoAssetState | null;
  segments: DialogueSegment[];
  blurBox: BlurBoxConfig;
  watermark: WatermarkConfig;
  voiceSettings: DubbingVoiceSettings;
  onBack: () => void;
}

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function Step5Export({
  authUser,
  onUserUpdated,
  onRequestRewardedAd,
  videoAsset,
  segments,
  blurBox,
  watermark,
  voiceSettings,
  onBack,
}: Step5ExportProps) {
  const [exporting, setExporting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBridgeInfo, setShowBridgeInfo] = useState(false);

  const readyAudioCount = segments.filter((s) => Boolean(s.ttsAudioBase64)).length;
  const totalChunks = segments.reduce((sum, s) => sum + s.chunks.length, 0);
  const dailyReached = authUser.dailyExports >= 20;
  const needsAdWatch = authUser.exportCredits <= 0;

  const handleExport = async () => {
    if (!videoAsset) return;
    if (dailyReached) {
      setError('ယနေ့အတွက် ဗီဒီယို ၂၀ ပုဒ် ကန့်သတ်ချက် ပြည့်သွားပါပြီ။');
      return;
    }
    if (needsAdWatch) {
      onRequestRewardedAd();
      return;
    }

    setError(null);
    setExporting(true);
    setProgressPct(0);

    try {
      const exported = await exportDubbedVideoWeb({
        videoUrl: videoAsset.url,
        duration: videoAsset.duration,
        segments,
        blurBox,
        watermark,
        voiceSettings,
        monitorAudioDuringExport: true,
        onProgress: (pct) => setProgressPct(pct),
      });

      const usageRes = await apiClient.consumeExportCredit();
      onUserUpdated(usageRes.user);
      setResult((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return exported;
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'ဗီဒီယို ထုတ်ယူမှု မအောင်မြင်ပါ။'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const baseName = (videoAsset?.fileName || 'yaykhe-recap').replace(/\.[^.]+$/, '');
    const a = document.createElement('a');
    a.href = result.url;
    a.download = `${baseName}-burmese.${result.extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const sampleFfmpegCmd = buildFfmpegCommand({
    inputVideoPath: '/storage/emulated/0/Download/input.mp4',
    watermarkPath: watermark.enabled ? '/cache/watermark.png' : null,
    srtPath: '/cache/yaykhe_captions.srt',
    ttsClipPaths: segments
      .filter((s) => Boolean(s.ttsAudioBase64))
      .map((s, idx) => ({ path: `/cache/tts_clip_${idx}.wav`, startTime: s.startTime })),
    outputPath: '/storage/emulated/0/Movies/yaykhe_dubbed.mp4',
    blurBox,
    watermark,
    voiceSettings,
  });

  return (
    <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="text-base sm:text-lg font-bold text-white">
          ၅။ အပြီးသတ် ထုတ်ယူခြင်း
        </h2>
        <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
          မူရင်းအသံ လုံးဝပိတ် (<span className="font-mono text-white">muted = true</span>) ပြီး မြန်မာအသံဖိုင်များကို <span className="font-mono text-white">startTime</span> အတိုင်း တိကျစွာ ပေါင်းစပ်ကာ အဝါရောင် (<span className="font-mono text-[#FACC15]">#FACC15</span>) မြန်မာစာတန်းထိုးဖြင့် 1.0x ထုတ်ယူပါမည်။
        </p>
      </div>

      {/* Render Pipeline Summary */}
      <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-2 text-xs text-[#D4D4D8] tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-[#9CA3AF]">📊 ယနေ့ ဖန်တီးမှု</span>
          <span className="font-semibold text-white">{authUser.dailyExports} / ၂၀ ပုဒ်</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#9CA3AF]">လက်ရှိ Export ခွင့်</span>
          <span
            className={`font-semibold ${
              authUser.exportCredits > 0 ? 'text-emerald-400' : 'text-[#FACC15]'
            }`}
          >
            {authUser.exportCredits > 0
              ? `${authUser.exportCredits} ပုဒ် အသင့်ရှိ`
              : 'ကြော်ငြာ ၁ ကြိမ် ကြည့်ရန် လိုအပ်'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#9CA3AF]">မြန်မာအသံ အပိုင်းများ</span>
          <span>
            {readyAudioCount} / {segments.length} ပိုင်း (AudioContext Isolated)
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#9CA3AF]">စာတန်းထိုး အပိုင်း (၃–၅ လုံး)</span>
          <span>{totalChunks} ခု (#FACC15)</span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {exporting && (
        <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#FF5722]/40 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white font-semibold flex items-center gap-2">
              <Loader2 className="w-4 h-4 text-[#FF5722] animate-spin" />
              <span>ဗီဒီယို အပြီးသတ် ပေါင်းစပ်နေပါသည် (1.0x)...</span>
            </span>
            <span className="font-mono tabular-nums text-[#FACC15]">{progressPct}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#18181C] overflow-hidden">
            <div
              className="h-full bg-[#FF5722] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Primary Export / Rewarded Ad Gate Action */}
      {needsAdWatch && !dailyReached ? (
        <button
          type="button"
          disabled={exporting || !videoAsset}
          onClick={onRequestRewardedAd}
          className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>ကြော်ငြာ ၁ ကြိမ် ကြည့်ရှုပြီး ဗီဒီယို ထုတ်ယူမည်</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={exporting || !videoAsset || dailyReached}
          onClick={() => void handleExport()}
          className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          {exporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>ထုတ်ယူနေပါသည် ({progressPct}%)</span>
            </>
          ) : (
            <>
              <Film className="w-4 h-4" />
              <span>720p (9:16) ဗီဒီယို ထုတ်ယူမည်</span>
            </>
          )}
        </button>
      )}

      {/* Completed Video Result */}
      {result && (
        <div className="p-4 rounded-xl bg-[#0D0D0F] border border-emerald-500/40 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>ဗီဒီယို ထုတ်ယူမှု ပြီးစီးပါပြီ</span>
            </span>
            <span className="font-mono tabular-nums text-[#9CA3AF]">
              {formatBytes(result.sizeBytes)} · {result.extension.toUpperCase()}
            </span>
          </div>

          <video
            src={result.url}
            controls
            playsInline
            className="w-full max-w-[260px] mx-auto aspect-[9/16] rounded-xl bg-black border border-[#27272E]"
          />

          <button
            type="button"
            onClick={handleDownload}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>ဖုန်း / စက်ထဲသို့ သိမ်းဆည်းမည်</span>
          </button>
        </div>
      )}

      {/* Capacitor Native FFmpeg APK Bridge */}
      <div className="border-t border-[#23232A] pt-3">
        <button
          type="button"
          onClick={() => setShowBridgeInfo((v) => !v)}
          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D0D0F] border border-[#23232A] text-xs text-[#9CA3AF] hover:text-white flex items-center justify-between"
        >
          <span className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#FF5722]" />
            <span>
              Capacitor Android APK FFmpeg Bridge ({isCapacitorNative() ? 'Native Active' : 'Web Ready'})
            </span>
          </span>
          {showBridgeInfo ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showBridgeInfo && (
          <div className="mt-2.5 p-3.5 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-2.5 text-[11px] text-[#9CA3AF]">
            <p className="leading-relaxed">
              Android APK အဖြစ် ထုတ်ပိုးသည့်အခါ <span className="font-mono text-white">videoExportService.ts</span> ရှိ <span className="font-mono text-white">exportWithCapacitorFFmpeg</span> မှ အောက်ပါ FFmpeg filtergraph ဖြင့် Hardware-accelerated H.264 MP4 ထုတ်ပေးနိုင်ပါသည်။
            </p>
            <pre className="p-2.5 rounded-lg bg-[#18181C] border border-[#27272E] font-mono text-[10px] text-[#FACC15] overflow-x-auto whitespace-pre-wrap break-all">
              {sampleFfmpegCmd}
            </pre>
            <details>
              <summary className="cursor-pointer text-xs text-white py-1">
                SRT စာတန်းထိုး ဖိုင်စာသား ကြည့်ရန်
              </summary>
              <pre className="mt-1 p-2.5 rounded-lg bg-[#18181C] border border-[#27272E] font-mono text-[10px] text-[#D4D4D8] overflow-x-auto">
                {generateSrtFromSegments(segments) || '(စာတန်းထိုး မရှိသေးပါ)'}
              </pre>
            </details>
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="pt-1 flex justify-start">
        <button
          type="button"
          disabled={exporting}
          onClick={onBack}
          className="min-h-[48px] px-4 py-3 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm font-medium text-[#D4D4D8] hover:text-white flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>အဆင့် (၄) သို့ ပြန်သွားမည်</span>
        </button>
      </div>
    </div>
  );
}
