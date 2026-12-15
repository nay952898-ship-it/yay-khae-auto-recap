import { useState, FormEvent } from 'react';
import { Shield, UserCheck, Send, Lock, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { AuthUser } from '../types';
import { apiClient, setStoredToken } from '../services/apiClient';
import { BrandMark } from './BrandMark';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

type AuthTab = 'login' | 'request' | 'admin';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Request Access fields
  const [reqDisplayName, setReqDisplayName] = useState('');
  const [reqUsername, setReqUsername] = useState('');
  const [reqContact, setReqContact] = useState('');
  const [reqPassword, setReqPassword] = useState('');
  const [reqNote, setReqNote] = useState('');

  // Admin Passcode
  const [adminPasscode, setAdminPasscode] = useState('');

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const res = await apiClient.login(username, password);
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ဝင်ရောက်၍ မရပါ။');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAccess = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const res = await apiClient.requestAccess({
        displayName: reqDisplayName,
        username: reqUsername,
        contact: reqContact,
        password: reqPassword,
        note: reqNote,
      });
      setSuccessMessage(res.message);
      setReqDisplayName('');
      setReqUsername('');
      setReqContact('');
      setReqPassword('');
      setReqNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'တောင်းဆိုမှု မအောင်မြင်ပါ။');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const res = await apiClient.adminLogin(adminPasscode);
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin ဝင်ရောက်မှု မအောင်မြင်ပါ။');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F5F5F7] flex flex-col justify-center px-4 py-8">
      <div className="w-full max-w-md mx-auto">
        {/* Brand Header */}
        <div className="flex items-center gap-3.5 mb-6">
          <BrandMark className="w-11 h-11 shrink-0" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              ရေခဲ Auto-Recap
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              တိုက်ရိုက် မြန်မာစကားပြော ဒိုင်ယာလော့ခ် အသံသွင်းစတူဒီယို
            </p>
          </div>
        </div>

        {/* Main Card */}
        <div className="bg-[#18181C] border border-[#27272E] rounded-2xl p-5 sm:p-6 shadow-2xl">
          {/* Segmented Control */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0D0D0F] border border-[#23232A] rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
                setSuccessMessage(null);
              }}
              className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-[#FF5722] text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>ဝင်ရောက်ရန်</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('request');
                setError(null);
                setSuccessMessage(null);
              }}
              className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'request'
                  ? 'bg-[#FF5722] text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>ခွင့်ပြုချက်</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setError(null);
                setSuccessMessage(null);
              }}
              className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'admin'
                  ? 'bg-[#FF5722] text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>Admin</span>
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-4 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-200 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">
                  အတည်ပြုပြီး အကောင့်ဖြင့် ဝင်ရောက်ရန်
                </h2>
                <p className="text-xs text-[#9CA3AF] mt-1">
                  Admin မှ ခွင့်ပြုပြီးသော အကောင့်အမည်နှင့် စကားဝှက်ကို ထည့်သွင်းပါ။
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                    အကောင့်အမည် (Username / Email)
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ဥပမာ - kyawkyaw"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                    စကားဝှက်
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                <span>{loading ? 'စစ်ဆေးနေပါသည်...' : 'စတူဒီယိုသို့ ဝင်ရောက်မည်'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-2 border-t border-[#23232A] flex items-center justify-between text-xs text-[#9CA3AF]">
                <span>အကောင့် မရှိသေးပါက</span>
                <button
                  type="button"
                  onClick={() => {
                    setTab('request');
                    setError(null);
                  }}
                  className="text-[#FF5722] hover:underline font-medium min-h-[44px] px-1"
                >
                  ခွင့်ပြုချက် တောင်းခံရန် →
                </button>
              </div>
            </form>
          )}

          {tab === 'request' && (
            <form onSubmit={handleRequestAccess} className="space-y-3.5">
              <div>
                <h2 className="text-base font-semibold text-white">
                  ခွင့်ပြုချက် တောင်းခံရန်
                </h2>
                <p className="text-xs text-[#9CA3AF] mt-1">
                  အခမဲ့ နေ့စဉ် ၂၀ ပုဒ်အထိ ဖန်တီးနိုင်ရန် Admin ထံ အကောင့်ခွင့်ပြုချက် တောင်းခံပါ။
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D4D4D8] mb-1">
                  အမည်အပြည့်အစုံ
                </label>
                <input
                  type="text"
                  required
                  value={reqDisplayName}
                  onChange={(e) => setReqDisplayName(e.target.value)}
                  placeholder="ဥပမာ - ကိုကျော်သူ"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D8] mb-1">
                    အကောင့်အမည် (Username)
                  </label>
                  <input
                    type="text"
                    required
                    value={reqUsername}
                    onChange={(e) => setReqUsername(e.target.value)}
                    placeholder="kyawthu"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D8] mb-1">
                    စကားဝှက် (အနည်းဆုံး ၄ လုံး)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={reqPassword}
                    onChange={(e) => setReqPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D4D4D8] mb-1">
                  ဖုန်း / Telegram / Email (ဆက်သွယ်ရန်)
                </label>
                <input
                  type="text"
                  value={reqContact}
                  onChange={(e) => setReqContact(e.target.value)}
                  placeholder="09... သို့မဟုတ် @username"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D4D4D8] mb-1">
                  မှတ်ချက် (အသုံးပြုလိုသည့် ရည်ရွယ်ချက်)
                </label>
                <textarea
                  rows={2}
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="TikTok / Reels ဗီဒီယို မြန်မာအသံသွင်းရန်"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>{loading ? 'ပေးပို့နေပါသည်...' : 'ခွင့်ပြုချက် တောင်းခံရန်'}</span>
              </button>
            </form>
          )}

          {tab === 'admin' && (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <span>🛡️ Admin စီမံခန်း ဝင်ရောက်ရန်</span>
                </h2>
                <p className="text-xs text-[#9CA3AF] mt-1">
                  အသုံးပြုသူ တောင်းဆိုမှုများကို အတည်ပြုရန် Admin Passcode ထည့်သွင်းပါ။
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                  Admin Passcode
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="Admin Passcode ရိုက်ထည့်ပါ"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-sm text-white placeholder-[#52525B] focus:outline-none focus:border-[#FF5722]"
                  />
                </div>
                <p className="text-[11px] text-[#71717A] mt-1.5">
                  စတင်အသုံးပြုရန် မူလ Passcode: <span className="font-mono text-[#A1A1AA]">yaykhe2026</span>
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                <Shield className="w-4 h-4" />
                <span>{loading ? 'စစ်ဆေးနေပါသည်...' : '🛡️ Admin စီမံခန်း ဖွင့်မည်'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Clean footer info (No VIP paywalls) */}
        <p className="text-center text-xs text-[#71717A] mt-5">
          VIP ကြေးမလို · ကြော်ငြာ ၁ ကြိမ် = ဗီဒီယို ၁ ပုဒ် (တစ်နေ့ ၂၀ ပုဒ်အထိ အခမဲ့)
        </p>
      </div>
    </div>
  );
}
