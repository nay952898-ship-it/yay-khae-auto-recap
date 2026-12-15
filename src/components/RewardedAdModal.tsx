import { useEffect, useState } from 'react';
import { Play, X, CheckCircle2, Film } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { AuthUser } from '../types';

interface RewardedAdModalProps {
  open: boolean;
  dailyExports: number;
  onClose: () => void;
  onRewardEarned: (updatedUser: AuthUser) => void;
}

const AD_DURATION_SEC = 5;

export function RewardedAdModal({
  open,
  dailyExports,
  onClose,
  onRewardEarned,
}: RewardedAdModalProps) {
  const [watching, setWatching] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(AD_DURATION_SEC);
  const [claimLoading, setClaimLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setWatching(false);
      setSecondsLeft(AD_DURATION_SEC);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!watching) return;
    if (secondsLeft <= 0) {
      setWatching(false);
      setClaimLoading(true);
      apiClient
        .rewardAdWatched()
        .then((res) => {
          onRewardEarned(res.user);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'ဆုလက်ဆောင် ရယူ၍ မရပါ။');
        })
        .finally(() => {
          setClaimLoading(false);
        });
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [watching, secondsLeft, onRewardEarned]);

  if (!open) return null;

  const progressPct = Math.round(((AD_DURATION_SEC - secondsLeft) / AD_DURATION_SEC) * 100);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#18181C] border border-[#27272E] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white">
            ဗီဒီယို ထုတ်ယူရန် ကြော်ငြာ ကြည့်ရှုပါ
          </h2>
          {!watching && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-[#A1A1AA] hover:text-white"
              aria-label="ပိတ်မည်"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] mb-4 space-y-2">
          <div className="text-xs text-[#D4D4D8] flex items-center justify-between tabular-nums">
            <span>📊 ယနေ့ ဖန်တီးမှု: {dailyExports} / ၂၀ ပုဒ်</span>
            <span className="text-[#FACC15] font-medium">VIP ကြေးမလို</span>
          </div>
          <p className="text-xs text-[#9CA3AF] leading-relaxed">
            ကြော်ငြာ ၁ ကြိမ် ကြည့်ရှုပြီးတိုင်း ဗီဒီယို ၁ ပုဒ် အခမဲ့ ထုတ်ယူခွင့် ရရှိပါမည် (တစ်နေ့ အများဆုံး ၂၀ ပုဒ်)။
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}

        {watching || claimLoading ? (
          <div className="rounded-xl bg-[#0D0D0F] border border-[#2C2C35] p-5 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FF5722]/15 border border-[#FF5722]/40 flex items-center justify-center">
              <Film className="w-6 h-6 text-[#FF5722]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                {claimLoading
                  ? 'ဗီဒီယို ထုတ်ယူခွင့် အတည်ပြုနေပါသည်...'
                  : `ကြော်ငြာ ပြသနေပါသည် · ${secondsLeft} စက္ကန့်`}
              </p>
              <p className="text-xs text-[#9CA3AF] mt-1">
                ပြီးဆုံးသည်အထိ မပိတ်ဘဲ ခေတ္တစောင့်ဆိုင်းပေးပါ။
              </p>
            </div>
            <div className="w-full h-2 rounded-full bg-[#18181C] overflow-hidden">
              <div
                className="h-full bg-[#FF5722] transition-all duration-300"
                style={{ width: `${claimLoading ? 100 : progressPct}%` }}
              />
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={dailyExports >= 20}
            onClick={() => {
              setSecondsLeft(AD_DURATION_SEC);
              setWatching(true);
            }}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {dailyExports >= 20 ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>ယနေ့ ၂၀ ပုဒ် ပြည့်သွားပါပြီ</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>ကြော်ငြာ ကြည့်ရှုပြီး Export ခွင့် ရယူမည်</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
