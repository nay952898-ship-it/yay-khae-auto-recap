import { useState, FormEvent } from 'react';
import { Key, ExternalLink, X, CheckCircle2, Trash2 } from 'lucide-react';
import { getStoredGeminiKey, setStoredGeminiKey } from '../services/apiClient';

interface ApiKeyModalProps {
  open: boolean;
  hasServerKey: boolean;
  onClose: () => void;
  onSaved: (key: string) => void;
}

export function ApiKeyModal({ open, hasServerKey, onClose, onSaved }: ApiKeyModalProps) {
  const [inputKey, setInputKey] = useState(() => getStoredGeminiKey());
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputKey.trim();
    if (trimmed && !trimmed.startsWith('AIza')) {
      setError('Gemini API Key သည် "AIza..." ဖြင့် စတင်ရပါမည်။');
      return;
    }
    setError(null);
    setStoredGeminiKey(trimmed);
    onSaved(trimmed);
    onClose();
  };

  const handleClear = () => {
    setInputKey('');
    setStoredGeminiKey('');
    onSaved('');
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#18181C] border border-[#27272E] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Key className="w-5 h-5 text-[#FF5722]" />
            <h2 className="text-base font-bold text-white">🔑 API Key ထည့်ရန်</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-[#A1A1AA] hover:text-white"
            aria-label="ပိတ်မည်"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#A1A1AA] leading-relaxed mb-4">
          Google AI Studio မှ အခမဲ့ Gemini API Key (<span className="font-mono text-white">AIza...</span>) ကို ကိုယ်တိုင် ထည့်သွင်းအသုံးပြုနိုင်ပါသည်။ Key ကို သင့်စက်ထဲတွင်သာ သိမ်းဆည်းထားပါမည်။
        </p>

        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[44px] mb-4 px-3.5 py-2.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] hover:border-[#FF5722]/60 text-xs font-medium text-[#FACC15] flex items-center justify-between transition-colors"
        >
          <span>Google AI Studio တွင် အခမဲ့ API Key ရယူရန်</span>
          <ExternalLink className="w-4 h-4 shrink-0" />
        </a>

        {hasServerKey && !inputKey && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>စနစ်၏ မူလ Gemini Key အသင့်ချိတ်ဆက်ပြီး ဖြစ်ပါသည်။ ကိုယ်ပိုင် Key ထည့်လိုပါက အောက်တွင် ရိုက်ထည့်နိုင်ပါသည်။</span>
          </div>
        )}

        {error && (
          <div className="mb-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
              Gemini API Key
            </label>
            <input
              type="password"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] font-mono text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
            />
          </div>

          <div className="flex items-center gap-2.5">
            {inputKey && (
              <button
                type="button"
                onClick={handleClear}
                className="min-h-[46px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-xs font-medium text-red-300 hover:border-red-500/40 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>ဖျက်မည်</span>
              </button>
            )}
            <button
              type="submit"
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] text-white text-sm font-semibold transition-colors"
            >
              သိမ်းဆည်းမည်
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
