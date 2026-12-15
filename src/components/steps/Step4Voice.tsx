import { useRef, useState } from 'react';
import {
  Mic,
  Play,
  Volume2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import {
  BURMESE_VOICES,
  BurmeseVoiceId,
  DialogueSegment,
  DubbingVoiceSettings,
} from '../../types';
import { apiClient } from '../../services/apiClient';
import { decodeBase64AudioToBuffer } from '../../services/videoExportService';
import { formatTimestamp } from '../../utils/burmeseSubtitle';

interface Step4VoiceProps {
  segments: DialogueSegment[];
  onChangeSegments: (next: DialogueSegment[]) => void;
  voiceSettings: DubbingVoiceSettings;
  onChangeVoiceSettings: (next: DubbingVoiceSettings) => void;
  onBack: () => void;
  onNext: () => void;
}

export function Step4Voice({
  segments,
  onChangeSegments,
  voiceSettings,
  onChangeVoiceSettings,
  onBack,
  onNext,
}: Step4VoiceProps) {
  const [generatingAll, setGeneratingAll] = useState(false);
  const [progressIdx, setProgressIdx] = useState(0);
  const [testingVoiceId, setTestingVoiceId] = useState<BurmeseVoiceId | null>(null);
  const [playingSegId, setPlayingSegId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const getAudioCtx = async () => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  const playBase64Clip = async (base64: string, segId?: string) => {
    try {
      activeSourceRef.current?.stop();
    } catch {
      // Ignore
    }
    const ctx = await getAudioCtx();
    const buf = await decodeBase64AudioToBuffer(ctx, base64);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = voiceSettings.speed;
    src.detune.value = (voiceSettings.pitch - 1) * 1200;
    src.connect(ctx.destination);
    if (segId) setPlayingSegId(segId);
    src.onended = () => {
      if (segId) setPlayingSegId(null);
    };
    activeSourceRef.current = src;
    src.start(0);
    return buf.duration;
  };

  const handleSampleVoice = async (voiceId: BurmeseVoiceId) => {
    setError(null);
    setTestingVoiceId(voiceId);
    onChangeVoiceSettings({ ...voiceSettings, voiceId });
    try {
      const sampleText =
        segments[0]?.burmeseText ||
        'မင်္ဂလာပါ၊ ရေခဲ Auto-Recap မှ မြန်မာအသံ စမ်းသပ်နေပါတယ်။';
      const res = await apiClient.synthesizeSpeech(sampleText, voiceId);
      await playBase64Clip(res.audioBase64);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'အသံ စမ်းသပ်မှု မအောင်မြင်ပါ။'
      );
    } finally {
      setTestingVoiceId(null);
    }
  };

  const handleGenerateAll = async () => {
    if (segments.length === 0) return;
    setError(null);
    setGeneratingAll(true);
    setProgressIdx(0);

    const ctx = await getAudioCtx();
    const updated = [...segments];

    for (let i = 0; i < updated.length; i++) {
      setProgressIdx(i + 1);
      const seg = updated[i];
      if (!seg.burmeseText.trim()) continue;
      try {
        const res = await apiClient.synthesizeSpeech(
          seg.burmeseText,
          voiceSettings.voiceId
        );
        const buf = await decodeBase64AudioToBuffer(ctx, res.audioBase64);
        updated[i] = {
          ...seg,
          ttsAudioBase64: res.audioBase64,
          ttsMimeType: res.mimeType,
          ttsDuration: Number(buf.duration.toFixed(2)),
          ttsVoiceId: voiceSettings.voiceId,
          ttsError: undefined,
        };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'အသံထုတ်လုပ်မှု မအောင်မြင်ပါ။';
        updated[i] = {
          ...seg,
          ttsError: msg,
        };
        setError(msg);
      }
      onChangeSegments([...updated]);
    }

    setGeneratingAll(false);
  };

  const readyCount = segments.filter((s) => Boolean(s.ttsAudioBase64)).length;

  return (
    <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="text-base sm:text-lg font-bold text-white">
          ၄။ မြန်မာအသံထည့်ခြင်း
        </h2>
        <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
          ကြိုက်နှစ်သက်ရာ မြန်မာအသံ ၅ မျိုးထဲမှ ရွေးချယ်ပြီး Speed / Pitch ချိန်ညှိကာ ဒိုင်ယာလော့ခ် အားလုံးအတွက် မြန်မာအသံ ထုတ်လုပ်ပါ။
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* 5 Burmese Voices */}
      <div className="space-y-2">
        <span className="text-xs font-semibold text-[#D4D4D8] block">
          မြန်မာအသံ ရွေးချယ်ရန်
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {BURMESE_VOICES.map((voice) => {
            const selected = voiceSettings.voiceId === voice.id;
            const testing = testingVoiceId === voice.id;
            return (
              <div
                key={voice.id}
                onClick={() =>
                  onChangeVoiceSettings({ ...voiceSettings, voiceId: voice.id })
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    onChangeVoiceSettings({ ...voiceSettings, voiceId: voice.id });
                  }
                }}
                className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2.5 ${
                  selected
                    ? 'bg-[#FF5722]/12 border-[#FF5722]'
                    : 'bg-[#0D0D0F] border-[#23232A] hover:border-[#3A3A46]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <span>{voice.name}</span>
                    <span className="text-[11px] font-normal text-[#9CA3AF]">
                      · {voice.genderLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#71717A] mt-0.5 line-clamp-1">
                    {voice.description}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={testing}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleSampleVoice(voice.id);
                  }}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] text-[#FACC15] flex items-center justify-center shrink-0"
                  title={`${voice.name} အသံ စမ်းနားထောင်မည်`}
                >
                  {testing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Speed & Pitch Sliders */}
      <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-white">အသံ အမြန်နှုန်းနှင့် အသံအနိမ့်အမြင့်</span>
          <button
            type="button"
            onClick={() =>
              onChangeVoiceSettings({
                ...voiceSettings,
                speed: 1.0,
                pitch: 1.0,
              })
            }
            className="text-[11px] text-[#9CA3AF] hover:text-white flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>မူလ (1.0x)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#D4D4D8]">အမြန်နှုန်း (Speed)</span>
              <span className="font-mono tabular-nums text-[#FACC15]">
                {voiceSettings.speed.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={voiceSettings.speed}
              onChange={(e) =>
                onChangeVoiceSettings({
                  ...voiceSettings,
                  speed: Number(e.target.value),
                })
              }
              className="w-full h-2 rounded-lg bg-[#18181C] cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#D4D4D8]">အသံအနိမ့်အမြင့် (Pitch)</span>
              <span className="font-mono tabular-nums text-[#FACC15]">
                {voiceSettings.pitch.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.25}
              step={0.05}
              value={voiceSettings.pitch}
              onChange={(e) =>
                onChangeVoiceSettings({
                  ...voiceSettings,
                  pitch: Number(e.target.value),
                })
              }
              className="w-full h-2 rounded-lg bg-[#18181C] cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Generate All Button */}
      <button
        type="button"
        disabled={generatingAll || segments.length === 0}
        onClick={() => void handleGenerateAll()}
        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
      >
        {generatingAll ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              မြန်မာအသံ ထုတ်လုပ်နေပါသည် ({progressIdx} / {segments.length})...
            </span>
          </>
        ) : (
          <>
            <Mic className="w-4 h-4" />
            <span>
              {readyCount === segments.length && segments.length > 0
                ? 'ရွေးချယ်ထားသော အသံဖြင့် အသစ်ပြန်ထုတ်မည်'
                : `ဒိုင်ယာလော့ခ် ${segments.length} ကြောင်းလုံး မြန်မာအသံ ထုတ်မည်`}
            </span>
          </>
        )}
      </button>

      {/* Generated Audio Clips Status */}
      <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
        {segments.map((seg, idx) => (
          <div
            key={seg.id}
            className="p-3 rounded-xl bg-[#0D0D0F] border border-[#23232A] flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-white truncate">
                {idx + 1}. {seg.burmeseText}
              </div>
              <div className="text-[11px] text-[#71717A] mt-0.5 flex items-center gap-1.5 tabular-nums">
                <span className="font-mono">
                  {formatTimestamp(seg.startTime)} → {formatTimestamp(seg.endTime)}
                </span>
                <span aria-hidden="true">·</span>
                {seg.ttsAudioBase64 ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>အသံရရှိပြီး ({seg.ttsDuration ?? 0}s)</span>
                  </span>
                ) : seg.ttsError ? (
                  <span className="text-red-400 truncate">{seg.ttsError}</span>
                ) : (
                  <span>အသံ မထုတ်ရသေးပါ</span>
                )}
              </div>
            </div>

            {seg.ttsAudioBase64 && (
              <button
                type="button"
                onClick={() => void playBase64Clip(seg.ttsAudioBase64!, seg.id)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] text-white flex items-center justify-center shrink-0"
                title="အသံနားထောင်မည်"
              >
                <Play
                  className={`w-4 h-4 fill-current ${
                    playingSegId === seg.id ? 'text-[#FACC15]' : 'text-[#FF5722]'
                  }`}
                />
              </button>
            )}
          </div>
        ))}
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
          disabled={readyCount === 0}
          onClick={onNext}
          className="flex-1 sm:flex-initial min-h-[48px] px-5 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <span>အဆင့် (၅) အပြီးသတ် ထုတ်ယူရန်</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
