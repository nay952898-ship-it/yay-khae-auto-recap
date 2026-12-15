import { useState } from 'react';
import {
  Sparkles,
  Check,
  FileJson,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Loader2,
  AlertCircle,
  Play,
  ExternalLink,
} from 'lucide-react';
import {
  DialogueSegment,
  OriginalTranscriptLine,
  VideoAssetState,
} from '../../types';
import { apiClient } from '../../services/apiClient';
import {
  attachSubtitleChunks,
  buildManualTranslationPrompt,
  formatTimestamp,
  parseManualDialogueJson,
  splitBurmeseIntoSubtitleChunks,
} from '../../utils/burmeseSubtitle';

interface Step3DialogueProps {
  videoAsset: VideoAssetState | null;
  originalTranscript: OriginalTranscriptLine[];
  segments: DialogueSegment[];
  onChangeSegments: (next: DialogueSegment[]) => void;
  onSeekVideo: (seconds: number) => void;
  onBack: () => void;
  onNext: () => void;
}

type TranslateMode = 'auto' | 'manual';

export function Step3Dialogue({
  videoAsset,
  originalTranscript,
  segments,
  onChangeSegments,
  onSeekVideo,
  onBack,
  onNext,
}: Step3DialogueProps) {
  const [mode, setMode] = useState<TranslateMode>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [manualJsonText, setManualJsonText] = useState('');

  const handleAutoTranslate = async () => {
    if (!videoAsset) return;
    setError(null);
    setLoading(true);
    try {
      const res =
        originalTranscript.length > 0
          ? await apiClient.translateTranscriptLines(originalTranscript)
          : await apiClient.transcribeVideoFile(videoAsset.file);
      const withChunks = attachSubtitleChunks(res.segments);
      if (withChunks.length === 0) {
        setError(
          'ဗီဒီယိုထဲတွင် ပြောစကား ဒိုင်ယာလော့ခ် မတွေ့ရှိပါ။ Manual စနစ်ဖြင့် ထည့်သွင်းနိုင်ပါသည်။'
        );
      }
      onChangeSegments(withChunks);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Auto ဘာသာပြန်ခြင်း မအောင်မြင်ပါ။'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyBundle = async () => {
    setError(null);
    try {
      const bundledText = buildManualTranslationPrompt(originalTranscript);
      await navigator.clipboard.writeText(bundledText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setError('Clipboard သို့ ကူးယူ၍ မရပါ။');
    }
  };

  const handleImportManualJson = () => {
    setError(null);
    try {
      const imported = parseManualDialogueJson(manualJsonText, originalTranscript);
      onChangeSegments(imported);
      setManualJsonText('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'JSON ပုံစံ မှားယွင်းနေပါသည်။'
      );
    }
  };

  const updateSegment = (
    id: string,
    patch: Partial<
      Pick<DialogueSegment, 'startTime' | 'endTime' | 'burmeseText' | 'speaker'>
    >
  ) => {
    onChangeSegments(
      segments.map((seg) => {
        if (seg.id !== id) return seg;
        const nextStart = patch.startTime ?? seg.startTime;
        const nextEnd = Math.max(nextStart + 0.3, patch.endTime ?? seg.endTime);
        const nextText = patch.burmeseText ?? seg.burmeseText;
        return {
          ...seg,
          ...patch,
          startTime: nextStart,
          endTime: nextEnd,
          burmeseText: nextText,
          chunks: splitBurmeseIntoSubtitleChunks(
            seg.id,
            nextText,
            nextStart,
            nextEnd
          ),
          ttsAudioBase64:
            patch.burmeseText !== undefined && patch.burmeseText !== seg.burmeseText
              ? undefined
              : seg.ttsAudioBase64,
        };
      })
    );
  };

  const addEmptySegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].endTime : 0;
    const start = Number((lastEnd + 0.2).toFixed(2));
    const end = Number((start + 2.5).toFixed(2));
    const id = `seg-new-${Date.now()}`;
    const text = 'ဒီနေရာမှာ မြန်မာ စကားပြော စာသား ထည့်ပါ';
    onChangeSegments([
      ...segments,
      {
        id,
        startTime: start,
        endTime: end,
        speaker: 'ပြောသူ ၁',
        originalText: '',
        burmeseText: text,
        chunks: splitBurmeseIntoSubtitleChunks(id, text, start, end),
      },
    ]);
  };

  const removeSegment = (id: string) => {
    onChangeSegments(segments.filter((s) => s.id !== id));
  };

  return (
    <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="text-base sm:text-lg font-bold text-white">
          ၃။ ဘာသာပြန်ခြင်း
        </h2>
        <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
          အဆင့် (၂) မှ ထုတ်ယူထားသော မူရင်းစာသားများကို Auto သို့မဟုတ် Manual (Prompt + JSON) စနစ်ဖြင့် မြန်မာစကားပြောသို့ ဘာသာပြန်ပြီး စာလုံး ၃–၅ လုံးစီ ခွဲပေးပါမည်။
        </p>
      </div>

      {/* Auto vs Manual Segmented Switch */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0D0D0F] border border-[#23232A] rounded-xl">
        <button
          type="button"
          onClick={() => {
            setMode('auto');
            setError(null);
          }}
          className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
            mode === 'auto'
              ? 'bg-[#FF5722] text-white'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Auto (Gemini 3.5 Flash Lite)
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('manual');
            setError(null);
          }}
          className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors truncate ${
            mode === 'manual'
              ? 'bg-[#FF5722] text-white'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Manual — မူရင်းစာသား + Prompt ကူးယူရန်
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {mode === 'auto' ? (
        <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-3">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF] tabular-nums">
            <span>
              {originalTranscript.length > 0
                ? `အဆင့် (၂) မူရင်းစာသား ${originalTranscript.length} ကြောင်း အသင့်ရှိပါသည်`
                : 'ဗီဒီယိုအသံမှ တိုက်ရိုက် ဘာသာပြန်ပါမည်'}
            </span>
          </div>
          <button
            type="button"
            disabled={!videoAsset || loading}
            onClick={() => void handleAutoTranslate()}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>မြန်မာစကားပြောသို့ ဘာသာပြန်နေပါသည်...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Auto ဒိုင်ယာလော့ခ် ဘာသာပြန်မည်</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-4">
          {/* Step 2 Original Transcript Bundle Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#D4D4D8] tabular-nums">
              {originalTranscript.length > 0 ? (
                <>
                  အဆင့် (၂) မှ မူရင်းစာသား{' '}
                  <span className="text-[#FACC15] font-semibold">
                    {originalTranscript.length} ကြောင်း
                  </span>{' '}
                  ပါဝင်ပြီး ဖြစ်ပါသည် (ဗီဒီယို ထပ်တင်ရန် မလိုပါ)
                </>
              ) : (
                <span className="text-amber-300">
                  အဆင့် (၂) တွင် မူရင်းစာသား မထုတ်ယူရသေးပါ — ယခု ခလုတ်နှိပ်၍ ထုတ်ယူနိုင်ပါသည်
                </span>
              )}
            </span>

            {originalTranscript.length === 0 && (
              <button
                type="button"
                onClick={onBack}
                className="text-[#FF5722] hover:underline font-semibold"
              >
                ← အဆင့် (၂) တွင် မူရင်းစာသား ထုတ်ယူရန်
              </button>
            )}
          </div>

          {/* One-Tap Copy Transcript + Prompt Button */}
          <button
            type="button"
            onClick={() => void handleCopyBundle()}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#18181C] border border-[#FF5722]/70 hover:border-[#FF5722] text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
          >
            {copiedPrompt ? (
              <>
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>မူရင်းစာသားနှင့် Prompt ကူးယူပြီးပါပြီ!</span>
              </>
            ) : (
              <span>
                📋 မူရင်းစာသားနှင့် Prompt ကူးရန် (Copy Transcript + Prompt)
              </span>
            )}
          </button>

          <a
            href="https://aistudio.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722]/50 text-xs text-[#FACC15] flex items-center justify-between transition-colors"
          >
            <span>Google AI Studio တွင် စာသား Paste ချပြီး ဘာသာပြန်ခိုင်းရန်</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>

          {/* Always-visible Paste JSON Box + Import JSON Button */}
          <div className="space-y-2.5 pt-2 border-t border-[#23232A]">
            <label className="block text-xs font-semibold text-[#D4D4D8]">
              📥 JSON ပြန်ထည့်ရန် (Paste JSON here)
            </label>
            <textarea
              rows={6}
              value={manualJsonText}
              onChange={(e) => setManualJsonText(e.target.value)}
              placeholder='[{"id": "line-1", "startTime": 0.5, "endTime": 2.8, "originalText": "...", "burmeseText": "မင်္ဂလာပါ ခင်ဗျာ"}]'
              className="w-full p-3 rounded-xl bg-[#18181C] border border-[#2C2C35] font-mono text-xs text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
            />
            <button
              type="button"
              disabled={!manualJsonText.trim()}
              onClick={handleImportManualJson}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-40 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              <FileJson className="w-4 h-4" />
              <span>Import JSON</span>
            </button>
          </div>
        </div>
      )}

      {/* Dialogue Lines & 3-5 Word Chunks List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            ဒိုင်ယာလော့ခ် စာကြောင်းများ ({segments.length})
          </h3>
          <button
            type="button"
            onClick={addEmptySegment}
            className="min-h-[40px] px-3 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] hover:border-[#FF5722] text-xs font-medium text-white flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 text-[#FF5722]" />
            <span>စာကြောင်း ထည့်မည်</span>
          </button>
        </div>

        {segments.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#0D0D0F] border border-[#23232A] text-center text-xs text-[#71717A]">
            ဒိုင်ယာလော့ခ် မရှိသေးပါ။ Auto ဘာသာပြန်ခလုတ်ကို နှိပ်ပါ သို့မဟုတ် Manual JSON ထည့်သွင်းပါ။
          </div>
        ) : (
          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {segments.map((seg, idx) => (
              <div
                key={seg.id}
                className="p-3.5 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#9CA3AF] tabular-nums">
                    <span className="font-mono text-[#FACC15]">#{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => onSeekVideo(seg.startTime)}
                      className="min-h-[32px] px-2 rounded-lg bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] text-white flex items-center gap-1 font-mono"
                      title="ဤအချိန်သို့ ခုန်ကြည့်မည်"
                    >
                      <Play className="w-3 h-3 fill-current text-[#FF5722]" />
                      <span>{formatTimestamp(seg.startTime)}</span>
                    </button>
                    <span>→</span>
                    <span className="font-mono">{formatTimestamp(seg.endTime)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeSegment(seg.id)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10"
                    aria-label="ဖျက်မည်"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Time Adjusters */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-[#71717A] flex items-center gap-1.5">
                    <span>စချိန်(s)</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      value={seg.startTime}
                      onChange={(e) =>
                        updateSegment(seg.id, {
                          startTime: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg bg-[#18181C] border border-[#2C2C35] font-mono text-xs text-white tabular-nums"
                    />
                  </label>
                  <label className="text-[11px] text-[#71717A] flex items-center gap-1.5">
                    <span>ဆုံးချိန်(s)</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0.3}
                      value={seg.endTime}
                      onChange={(e) =>
                        updateSegment(seg.id, {
                          endTime: Math.max(seg.startTime + 0.3, Number(e.target.value)),
                        })
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg bg-[#18181C] border border-[#2C2C35] font-mono text-xs text-white tabular-nums"
                    />
                  </label>
                </div>

                {seg.originalText && (
                  <p className="text-[11px] text-[#71717A] leading-relaxed">
                    မူရင်း: {seg.originalText}
                  </p>
                )}

                <textarea
                  rows={2}
                  value={seg.burmeseText}
                  onChange={(e) =>
                    updateSegment(seg.id, { burmeseText: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#18181C] border border-[#2C2C35] text-sm text-white focus:outline-none focus:border-[#FF5722]"
                />

                {/* 3-to-5-word subtitle chunks preview */}
                <div className="text-[11px] text-[#9CA3AF] space-y-1 pt-1 border-t border-[#1E1E24]">
                  <span className="block text-[#71717A]">
                    စာတန်းထိုး အပိုင်းများ (၃–၅ လုံးစီ · {seg.chunks.length} ပိုင်း):
                  </span>
                  <div className="space-y-1">
                    {seg.chunks.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[#FACC15]">{c.text}</span>
                        <span className="font-mono tabular-nums text-[10px] text-[#71717A] shrink-0">
                          {formatTimestamp(c.startTime)}–{formatTimestamp(c.endTime)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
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
          disabled={segments.length === 0}
          onClick={onNext}
          className="flex-1 sm:flex-initial min-h-[48px] px-5 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <span>အဆင့် (၄) မြန်မာအသံထည့်ရန်</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
