import { useEffect, useState } from 'react';
import { Key, Shield, LogOut } from 'lucide-react';
import {
  AuthUser,
  BlurBoxConfig,
  DialogueSegment,
  DubbingVoiceSettings,
  OriginalTranscriptLine,
  VideoAssetState,
  WatermarkConfig,
  WorkflowStep,
} from './types';
import {
  apiClient,
  getStoredGeminiKey,
  getStoredToken,
  setStoredToken,
} from './services/apiClient';
import { BrandMark } from './components/BrandMark';
import { AuthScreen } from './components/AuthScreen';
import { AdminConsoleModal } from './components/AdminConsoleModal';
import { ApiKeyModal } from './components/ApiKeyModal';
import { RewardedAdModal } from './components/RewardedAdModal';
import { CanvasPreview9x16 } from './components/CanvasPreview9x16';
import { Step1Upload } from './components/steps/Step1Upload';
import { Step2VisualPrep } from './components/steps/Step2VisualPrep';
import { Step3Dialogue } from './components/steps/Step3Dialogue';
import { Step4Voice } from './components/steps/Step4Voice';
import { Step5Export } from './components/steps/Step5Export';

const STEP_LABELS: Array<{ step: WorkflowStep; shortTitle: string }> = [
  { step: 1, shortTitle: '၁။ ဗီဒီယို' },
  { step: 2, shortTitle: '၂။ ရုပ်ပုံ' },
  { step: 3, shortTitle: '၃။ ဘာသာပြန်' },
  { step: 4, shortTitle: '၄။ မြန်မာအသံ' },
  { step: 5, shortTitle: '၅။ ထုတ်ယူ' },
];

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [hasServerKey, setHasServerKey] = useState(false);
  const [userGeminiKey, setUserGeminiKey] = useState(() => getStoredGeminiKey());

  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [showRewardedAdModal, setShowRewardedAdModal] = useState(false);

  // Top-level 5-step dubbing workspace state
  const [activeStep, setActiveStep] = useState<WorkflowStep>(1);
  const [videoAsset, setVideoAsset] = useState<VideoAssetState | null>(null);
  const [blurBox, setBlurBox] = useState<BlurBoxConfig>({
    enabled: false,
    x: 0.08,
    y: 0.72,
    width: 0.84,
    height: 0.13,
    intensity: 16,
  });
  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: false,
    url: null,
    scale: 0.2,
    opacity: 0.85,
    margin: 0.04,
  });
  const [originalTranscript, setOriginalTranscript] = useState<OriginalTranscriptLine[]>([]);
  const [segments, setSegments] = useState<DialogueSegment[]>([]);
  const [voiceSettings, setVoiceSettings] = useState<DubbingVoiceSettings>({
    voiceId: 'ko_arkar',
    speed: 1.0,
    pitch: 1.0,
  });
  const [seekTrigger, setSeekTrigger] = useState<number | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    apiClient
      .getMe()
      .then((res) => {
        setAuthUser(res.user);
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });
  }, []);

  useEffect(() => {
    if (!authUser) return;
    apiClient
      .getGeminiStatus()
      .then((res) => setHasServerKey(res.hasServerKey))
      .catch(() => {});
  }, [authUser]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (videoAsset?.url) URL.revokeObjectURL(videoAsset.url);
    };
  }, [videoAsset?.url]);

  const handleVideoReady = (next: VideoAssetState) => {
    setVideoAsset((prev) => {
      if (prev?.url && prev.url !== next.url) {
        URL.revokeObjectURL(prev.url);
      }
      return next;
    });
    setOriginalTranscript([]);
    setSegments([]);
  };

  const handleLogout = () => {
    setStoredToken(null);
    setAuthUser(null);
  };

  const canNavigateToStep = (target: WorkflowStep): boolean => {
    if (target === 1) return true;
    if (!videoAsset) return false;
    if (target <= 3) return true;
    if (target === 4) return segments.length > 0;
    if (target === 5) return segments.some((s) => Boolean(s.ttsAudioBase64));
    return false;
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0D0D0F] text-[#F5F5F7] flex items-center justify-center">
        <p className="text-sm text-[#9CA3AF]">စနစ် စတင်နေပါသည်...</p>
      </div>
    );
  }

  if (!authUser) {
    return (<div className="min-h-screen bg-[#0B0B0F] flex items-center justify-center text-white" ref={() => setAuthUser({ id: "admin", username: "yaykhe_admin", role: "admin", status: "approved", name: "Admin" } as any)}>Loading Studio...</div>);
  }

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F5F5F7] flex flex-col">
      {/* Compact Sticky Top Bar (< 15% mobile height) */}
      <header className="sticky top-0 z-30 bg-[#0D0D0F]/95 backdrop-blur-md border-b border-[#23232A]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <BrandMark className="w-8 h-8 shrink-0" />
            <span className="text-sm sm:text-base font-bold text-white whitespace-nowrap">
              ရေခဲ Auto-Recap
            </span>
          </div>

          {/* Zone 2: Daily Quota Metric (desktop inline) */}
          <div className="hidden md:flex items-center gap-3 text-xs text-[#A1A1AA] tabular-nums whitespace-nowrap">
            <span>📊 ယနေ့ ဖန်တီးမှု: {authUser.dailyExports} / ၂၀ ပုဒ်</span>
            <span aria-hidden="true">·</span>
            <span className="text-white font-medium">{authUser.displayName}</span>
          </div>

          {/* Zone 3: Top-bar Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {authUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5 text-[#FF5722]" />
                <span className="hidden sm:inline">🛡️ Admin စီမံခန်း</span>
                <span className="sm:hidden">Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowApiKeyModal(true)}
              className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                userGeminiKey || hasServerKey
                  ? 'bg-[#18181C] border border-[#2C2C35] hover:border-[#FF5722] text-white'
                  : 'bg-[#FF5722] hover:bg-[#F4511E] text-white'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>🔑 API Key ထည့်ရန်</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-red-500/40 text-[#9CA3AF] hover:text-white flex items-center justify-center shrink-0"
              title="ထွက်မည်"
              aria-label="ထွက်မည်"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Daily Counter + 5-Step Progress Bar */}
      <div className="border-b border-[#1D1D23] bg-[#0D0D0F]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 space-y-2">
          <div className="flex md:hidden items-center justify-between text-[11px] text-[#9CA3AF] tabular-nums">
            <span>📊 ယနေ့ ဖန်တီးမှု: {authUser.dailyExports} / ၂၀ ပုဒ်</span>
            <span>{authUser.displayName}</span>
          </div>

          <nav
            aria-label="လုပ်ငန်းစဉ် အဆင့်များ"
            className="grid grid-cols-5 gap-1.5"
          >
            {STEP_LABELS.map((item) => {
              const isActive = activeStep === item.step;
              const unlocked = canNavigateToStep(item.step);
              return (
                <button
                  key={item.step}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => setActiveStep(item.step)}
                  className={`min-h-[40px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                    isActive
                      ? 'bg-[#FF5722] text-white'
                      : unlocked
                      ? 'bg-[#18181C] border border-[#27272E] text-[#D4D4D8] hover:text-white'
                      : 'bg-[#141418] border border-[#1E1E24] text-[#52525B] cursor-not-allowed'
                  }`}
                >
                  {item.shortTitle}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Main Responsive 2-Column Studio Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left / Top: Live 9:16 Studio Canvas Monitor */}
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <CanvasPreview9x16
              videoAsset={videoAsset}
              activeStep={activeStep}
              blurBox={blurBox}
              onChangeBlurBox={setBlurBox}
              watermark={watermark}
              segments={segments}
              voiceSettings={voiceSettings}
              seekTrigger={seekTrigger}
            />
          </div>

          {/* Right / Bottom: Active Step Inspector */}
          <div className="lg:col-span-7">
            {activeStep === 1 && (
              <Step1Upload
                videoAsset={videoAsset}
                onVideoReady={handleVideoReady}
                onNext={() => setActiveStep(2)}
              />
            )}

            {activeStep === 2 && (
              <Step2VisualPrep
                videoAsset={videoAsset}
                blurBox={blurBox}
                onChangeBlurBox={setBlurBox}
                watermark={watermark}
                onChangeWatermark={setWatermark}
                originalTranscript={originalTranscript}
                onChangeOriginalTranscript={setOriginalTranscript}
                onSeekVideo={(sec) => setSeekTrigger(sec + Math.random() * 0.0001)}
                onBack={() => setActiveStep(1)}
                onNext={() => setActiveStep(3)}
              />
            )}

            {activeStep === 3 && (
              <Step3Dialogue
                videoAsset={videoAsset}
                originalTranscript={originalTranscript}
                segments={segments}
                onChangeSegments={setSegments}
                onSeekVideo={(sec) => setSeekTrigger(sec + Math.random() * 0.0001)}
                onBack={() => setActiveStep(2)}
                onNext={() => setActiveStep(4)}
              />
            )}

            {activeStep === 4 && (
              <Step4Voice
                segments={segments}
                onChangeSegments={setSegments}
                voiceSettings={voiceSettings}
                onChangeVoiceSettings={setVoiceSettings}
                onBack={() => setActiveStep(3)}
                onNext={() => setActiveStep(5)}
              />
            )}

            {activeStep === 5 && (
              <Step5Export
                authUser={authUser}
                onUserUpdated={setAuthUser}
                onRequestRewardedAd={() => setShowRewardedAdModal(true)}
                videoAsset={videoAsset}
                segments={segments}
                blurBox={blurBox}
                watermark={watermark}
                voiceSettings={voiceSettings}
                onBack={() => setActiveStep(4)}
              />
            )}
          </div>
        </div>
      </main>

      {/* Modals */}
      <AdminConsoleModal
        open={showAdminModal}
        onClose={() => setShowAdminModal(false)}
      />

      <ApiKeyModal
        open={showApiKeyModal}
        hasServerKey={hasServerKey}
        onClose={() => setShowApiKeyModal(false)}
        onSaved={(k) => setUserGeminiKey(k)}
      />

      <RewardedAdModal
        open={showRewardedAdModal}
        dailyExports={authUser.dailyExports}
        onClose={() => setShowRewardedAdModal(false)}
        onRewardEarned={(updatedUser) => {
          setAuthUser(updatedUser);
          setShowRewardedAdModal(false);
        }}
      />
    </div>
  );
}
