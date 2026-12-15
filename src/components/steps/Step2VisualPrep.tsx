import { ChangeEvent, useState } from 'react';
import {
  Eye,
  EyeOff,
  ImagePlus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  FileText,
  Loader2,
  AlertCircle,
  Play,
  Plus,
} from 'lucide-react';
import {
  BlurBoxConfig,
  OriginalTranscriptLine,
  VideoAssetState,
  WatermarkConfig,
} from '../../types';
import { apiClient } from '../../services/apiClient';
import { formatTimestamp } from '../../utils/burmeseSubtitle';

interface Step2VisualPrepProps {
  videoAsset: VideoAssetState | null;
  blurBox: BlurBoxConfig;
  onChangeBlurBox: (next: BlurBoxConfig) => void;
  watermark: WatermarkConfig;
  onChangeWatermark: (next: WatermarkConfig) => void;
  originalTranscript: OriginalTranscriptLine[];
  onChangeOriginalTranscript: (next: OriginalTranscriptLine[]) => void;
  onSeekVideo: (seconds: number) => void;
  onBack: () => void;
  onNext: () => void;
}

export function Step2VisualPrep({
  videoAsset,
  blurBox,
  onChangeBlurBox,
  watermark,
  onChangeWatermark,
  originalTranscript,
  onChangeOriginalTranscript,
  onSeekVideo,
  onBack,
  onNext,
}: Step2VisualPrepProps) {
  const [extracting, setExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState<string>('');
  const [extractError, setExtractError] = useState<string | null>(null);

  const handleWatermarkFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (watermark.url) {
      URL.revokeObjectURL(watermark.url);
    }
    const url = URL.createObjectURL(file);
    onChangeWatermark({
      ...watermark,
      enabled: true,
      url,
    });
  };

  const clearWatermark = () => {
    if (watermark.url) {
      URL.revokeObjectURL(watermark.url);
    }
    onChangeWatermark({
      ...watermark,
      enabled: false,
      url: null,
    });
  };

  const handleExtractTranscript = async () => {
    if (!videoAsset) return;
    setExtractError(null);
    setExtracting(true);
    setExtractStatus('ဗီဒီယို တင်နေပါသည် (0%)...');
    try {
      const res = await apiClient.extractOriginalTranscript(
        videoAsset.file,
        (stage, pct) => {
          if (stage === 'uploading') {
            setExtractStatus(`ဗီဒီယို တင်နေပါသည် (${pct}%)...`);
          } else {
            setExtractStatus('Gemini Files API ဖြင့် မူရင်းစာသား ထုတ်ယူနေပါသည်...');
          }
        }
      );
      if (res.lines.length === 0) {
        setExtractError('ဗီဒီယိုထဲတွင် မူရင်းပြောစကား စာသား မတွေ့ရှိပါ။');
      }
      onChangeOriginalTranscript(res.lines);
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : 'မူရင်းစာသား ထုတ်ယူခြင်း မအောင်မြင်ပါ။'
      );
    } finally {
      setExtracting(false);
      setExtractStatus('');
    }
  };

  const updateLine = (
    id: string,
    patch: Partial<Pick<OriginalTranscriptLine, 'startTime' | 'endTime' | 'originalText'>>
  ) => {
    onChangeOriginalTranscript(
      originalTranscript.map((line) => {
        if (line.id !== id) return line;
        const start = patch.startTime ?? line.startTime;
        const end = Math.max(start + 0.3, patch.endTime ?? line.endTime);
        return {
          ...line,
          ...patch,
          startTime: start,
          endTime: end,
        };
      })
    );
  };

  const addLine = () => {
    const lastEnd =
      originalTranscript.length > 0
        ? originalTranscript[originalTranscript.length - 1].endTime
        : 0;
    const start = Number((lastEnd + 0.2).toFixed(2));
    const end = Number((start + 2.5).toFixed(2));
    onChangeOriginalTranscript([
      ...originalTranscript,
      {
        id: `line-${originalTranscript.length + 1}`,
        startTime: start,
        endTime: end,
        originalText: '',
      },
    ]);
  };

  const removeLine = (id: string) => {
    onChangeOriginalTranscript(
      originalTranscript
        .filter((l) => l.id !== id)
        .map((l, idx) => ({ ...l, id: `line-${idx + 1}` }))
    );
  };

  return (
    <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="text-base sm:text-lg font-bold text-white">
          ၂။ ရုပ်ပုံ ပြင်ဆင်ခြင်းနှင့် မူရင်းစာသား ထုတ်ယူခြင်း
        </h2>
        <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
          Blur Box / Watermark ချိန်ညှိပြီးနောက် ဗီဒီယိုထဲမှ မူရင်းပြောစကားများကို အချိန်အတိအကျဖြင့် ထုတ်ယူပါ။
        </p>
      </div>

      {/* Original Transcript Extraction Section */}
      <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              မူရင်းစာသား ထုတ်ယူခြင်း
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5 leading-relaxed">
              <span className="font-mono text-[#D4D4D8]">id, startTime, endTime, originalText</span> အတိအကျ ထုတ်ယူထားပါက အဆင့် (၃) တွင် ဗီဒီယို ထပ်တင်စရာမလိုဘဲ စာသားသီးသန့်ဖြင့် ဘာသာပြန်နိုင်ပါမည်။
            </p>
          </div>
        </div>

        {extractError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{extractError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!videoAsset || extracting}
            onClick={() => void handleExtractTranscript()}
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {extracting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{extractStatus || 'မူရင်းစာသား ထုတ်ယူနေပါသည်...'}</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                <span>
                  {originalTranscript.length > 0
                    ? 'မူရင်းစာသား အသစ်ပြန်ထုတ်မည်'
                    : 'မူရင်းစာသား ထုတ်ယူမည်'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={addLine}
            className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] text-xs font-medium text-white flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-[#FF5722]" />
            <span>စာကြောင်းထည့်</span>
          </button>
        </div>

        {originalTranscript.length > 0 && (
          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1 pt-1">
            {originalTranscript.map((line) => (
              <div
                key={line.id}
                className="p-3 rounded-xl bg-[#18181C] border border-[#27272E] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#9CA3AF] tabular-nums">
                    <span className="font-mono text-[#FACC15]">{line.id}</span>
                    <button
                      type="button"
                      onClick={() => onSeekVideo(line.startTime)}
                      className="min-h-[30px] px-2 rounded-lg bg-[#0D0D0F] border border-[#2C2C35] hover:border-[#FF5722] text-white flex items-center gap-1 font-mono"
                    >
                      <Play className="w-3 h-3 fill-current text-[#FF5722]" />
                      <span>{formatTimestamp(line.startTime)}</span>
                    </button>
                    <span>→</span>
                    <span className="font-mono">{formatTimestamp(line.endTime)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeLine(line.id)}
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10"
                    aria-label="ဖျက်မည်"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-[#71717A] flex items-center gap-1.5">
                    <span>startTime</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      value={line.startTime}
                      onChange={(e) =>
                        updateLine(line.id, {
                          startTime: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg bg-[#0D0D0F] border border-[#2C2C35] font-mono text-xs text-white tabular-nums"
                    />
                  </label>
                  <label className="text-[11px] text-[#71717A] flex items-center gap-1.5">
                    <span>endTime</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0.3}
                      value={line.endTime}
                      onChange={(e) =>
                        updateLine(line.id, {
                          endTime: Math.max(line.startTime + 0.3, Number(e.target.value)),
                        })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg bg-[#0D0D0F] border border-[#2C2C35] font-mono text-xs text-white tabular-nums"
                    />
                  </label>
                </div>

                <textarea
                  rows={2}
                  value={line.originalText}
                  placeholder="မူရင်းစကားပြော စာသား..."
                  onChange={(e) =>
                    updateLine(line.id, { originalText: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D0F] border border-[#2C2C35] text-xs text-white focus:outline-none focus:border-[#FF5722]"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Blur Box Section */}
      <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Blur Box (မူရင်းစာတန်း ဖုံးရန်)
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              9:16 ပုံပေါ်တွင် တိုက်ရိုက် ဆွဲရွှေ့ ချိန်ညှိပါ
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChangeBlurBox({ ...blurBox, enabled: !blurBox.enabled })
            }
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              blurBox.enabled
                ? 'bg-[#FF5722] text-white'
                : 'bg-[#18181C] border border-[#2C2C35] text-[#A1A1AA]'
            }`}
          >
            {blurBox.enabled ? (
              <>
                <Eye className="w-4 h-4" />
                <span>ဖွင့်ထားသည်</span>
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4" />
                <span>ပိတ်ထားသည်</span>
              </>
            )}
          </button>
        </div>

        {blurBox.enabled && (
          <>
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-[#D4D4D8]">ဝါးနှုန်း (Blur Intensity)</span>
                <span className="font-mono tabular-nums text-[#FACC15]">
                  {blurBox.intensity}px
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={32}
                step={2}
                value={blurBox.intensity}
                onChange={(e) =>
                  onChangeBlurBox({
                    ...blurBox,
                    intensity: Number(e.target.value),
                  })
                }
                className="w-full h-2 rounded-lg bg-[#18181C] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeBlurBox({
                    ...blurBox,
                    enabled: true,
                    x: 0.08,
                    y: 0.72,
                    width: 0.84,
                    height: 0.13,
                  })
                }
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722]/60 text-xs text-[#D4D4D8] font-medium"
              >
                အောက်ခြေ စာတန်းနေရာ
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeBlurBox({
                    ...blurBox,
                    enabled: true,
                    x: 0.06,
                    y: 0.06,
                    width: 0.36,
                    height: 0.1,
                  })
                }
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722]/60 text-xs text-[#D4D4D8] font-medium"
              >
                အပေါ်ထောင့် Logo နေရာ
              </button>
            </div>
          </>
        )}
      </div>

      {/* Top-Right Watermark Logo Section */}
      <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Watermark Logo (ညာဘက်အပေါ်ထောင့်)
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              Channel Logo PNG ဖိုင် ထည့်သွင်းနိုင်ပါသည်
            </p>
          </div>
          {watermark.url && (
            <button
              type="button"
              onClick={clearWatermark}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#18181C] border border-[#2C2C35] text-red-400 hover:border-red-500/40"
              title="Logo ဖယ်ရှားမည်"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        <label className="min-h-[48px] px-4 py-3 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] flex items-center justify-center gap-2 text-xs font-semibold text-white cursor-pointer transition-colors">
          <ImagePlus className="w-4 h-4 text-[#FF5722]" />
          <span>{watermark.url ? 'Logo အသစ် ပြောင်းရွေးမည်' : 'Watermark Logo တင်ရန်'}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleWatermarkFile}
            className="hidden"
          />
        </label>

        {watermark.url && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-[#D4D4D8]">အရွယ်အစား</span>
                <span className="font-mono tabular-nums text-[#FACC15]">
                  {Math.round(watermark.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.35}
                step={0.01}
                value={watermark.scale}
                onChange={(e) =>
                  onChangeWatermark({
                    ...watermark,
                    scale: Number(e.target.value),
                  })
                }
                className="w-full h-2 rounded-lg bg-[#18181C] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-[#D4D4D8]">ထင်ရှားမှု (Opacity)</span>
                <span className="font-mono tabular-nums text-[#FACC15]">
                  {Math.round(watermark.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={watermark.opacity}
                onChange={(e) =>
                  onChangeWatermark({
                    ...watermark,
                    opacity: Number(e.target.value),
                  })
                }
                className="w-full h-2 rounded-lg bg-[#18181C] cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="pt-2 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] px-4 py-3 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm font-medium text-[#D4D4D8] hover:text-white flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>နောက်သို့</span>
        </button>
        <button
          type="button"
          onClick={onNext}
          className="flex-1 sm:flex-initial min-h-[48px] px-5 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <span>အဆင့် (၃) ဘာသာပြန်ရန်</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
