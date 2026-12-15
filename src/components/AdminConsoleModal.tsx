import { useEffect, useState } from 'react';
import { X, Check, Ban, RotateCcw, Trash2, RefreshCw } from 'lucide-react';
import { AuthUser } from '../types';
import { apiClient } from '../services/apiClient';

interface AdminConsoleModalProps {
  open: boolean;
  onClose: () => void;
}

const STATUS_LABEL: Record<AuthUser['status'], { text: string; color: string }> = {
  pending: { text: 'စောင့်ဆိုင်းဆဲ', color: 'text-amber-400' },
  approved: { text: 'ခွင့်ပြုပြီး', color: 'text-emerald-400' },
  rejected: { text: 'ပယ်ဖျက်ပြီး', color: 'text-red-400' },
  suspended: { text: 'ရပ်ဆိုင်းထား', color: 'text-zinc-400' },
};

export function AdminConsoleModal({ open, onClose }: AdminConsoleModalProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.adminListUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'စာရင်းရယူ၍ မရပါ။');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadUsers();
    }
  }, [open]);

  if (!open) return null;

  const pendingUsers = users.filter((u) => u.status === 'pending');
  const otherUsers = users.filter((u) => u.status !== 'pending');

  const handleUpdate = async (
    id: string,
    patch: { status?: AuthUser['status']; resetDaily?: boolean }
  ) => {
    setBusyId(id);
    try {
      const res = await apiClient.adminUpdateUser(id, patch);
      setUsers((prev) => prev.map((u) => (u.id === id ? res.user : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ပြင်ဆင်၍ မရပါ။');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await apiClient.adminDeleteUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ဖျက်၍ မရပါ။');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl bg-[#18181C] border border-[#27272E] rounded-t-3xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272E]">
          <div>
            <h2 className="text-base font-bold text-white">🛡️ Admin စီမံခန်း</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              အကောင့် ခွင့်ပြုချက် တောင်းခံမှုများနှင့် နေ့စဉ် ဖန်တီးမှု စာရင်း
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-[#D4D4D8] hover:text-white"
              title="ပြန်လည်စစ်ဆေးမည်"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0D0D0F] border border-[#2C2C35] text-[#D4D4D8] hover:text-white"
              aria-label="ပိတ်မည်"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* Pending Requests */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">
                ခွင့်ပြုချက် စောင့်ဆိုင်းနေသူများ ({pendingUsers.length})
              </h3>
            </div>
            {pendingUsers.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#0D0D0F] border border-[#23232A] text-xs text-[#71717A] text-center">
                စောင့်ဆိုင်းနေသော တောင်းဆိုမှု မရှိသေးပါ။
              </div>
            ) : (
              <div className="divide-y divide-[#23232A] rounded-xl bg-[#0D0D0F] border border-[#23232A]">
                {pendingUsers.map((u) => (
                  <div
                    key={u.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-[#9CA3AF] mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono">{u.username}</span>
                        {u.contact && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{u.contact}</span>
                          </>
                        )}
                      </div>
                      {u.note && (
                        <p className="text-xs text-[#71717A] mt-1 line-clamp-2">{u.note}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleUpdate(u.id, { status: 'approved' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FF5722] hover:bg-[#F4511E] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>ခွင့်ပြုမည်</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleUpdate(u.id, { status: 'rejected' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#18181C] border border-[#2C2C35] hover:border-red-500/50 text-red-300 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>ပယ်ဖျက်မည်</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* All Users */}
          <section>
            <h3 className="text-sm font-semibold text-white mb-3">
              အသုံးပြုသူ စာရင်း ({otherUsers.length})
            </h3>
            <div className="divide-y divide-[#23232A] rounded-xl bg-[#0D0D0F] border border-[#23232A]">
              {otherUsers.map((u) => {
                const st = STATUS_LABEL[u.status];
                return (
                  <div
                    key={u.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white">
                        <span className="truncate">{u.displayName}</span>
                        {u.role === 'admin' && (
                          <span className="text-xs font-medium text-[#FF5722]">· Admin</span>
                        )}
                      </div>
                      <div className="text-xs text-[#9CA3AF] mt-1 flex flex-wrap items-center gap-1.5 tabular-nums">
                        <span className="font-mono">{u.username}</span>
                        <span aria-hidden="true">·</span>
                        <span className={st.color}>{st.text}</span>
                        <span aria-hidden="true">·</span>
                        <span>ယနေ့ ဖန်တီးမှု: {u.dailyExports} / ၂၀ ပုဒ်</span>
                      </div>
                    </div>

                    {u.id !== 'admin-root' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {u.status !== 'approved' ? (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => void handleUpdate(u.id, { status: 'approved' })}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/30 text-emerald-300 text-xs font-medium whitespace-nowrap"
                          >
                            ပြန်ဖွင့်မည်
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => void handleUpdate(u.id, { status: 'suspended' })}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#18181C] border border-[#2C2C35] text-[#D4D4D8] text-xs font-medium whitespace-nowrap"
                          >
                            ရပ်ဆိုင်းမည်
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleUpdate(u.id, { resetDaily: true })}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#18181C] border border-[#2C2C35] text-[#D4D4D8] hover:text-white"
                          title="နေ့စဉ်ကန့်သတ်ချက် ပြန်စမည်"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleDelete(u.id)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#18181C] border border-[#2C2C35] text-red-400 hover:border-red-500/40"
                          title="အကောင့် ဖျက်မည်"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
