import { AuthUser } from '../types';

const TOKEN_STORAGE_KEY = 'yaykhe_auth_token';
const GEMINI_KEY_STORAGE_KEY = 'yaykhe_gemini_api_key';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function getStoredGeminiKey(): string {
  return localStorage.getItem(GEMINI_KEY_STORAGE_KEY) || '';
}

export function setStoredGeminiKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const userGeminiKey = getStoredGeminiKey();

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (userGeminiKey) {
    headers.set('x-gemini-api-key', userGeminiKey);
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4MB raw binary chunks (zero Base64, bypasses 32MB proxy limit)

async function apiUploadMedia<T>(
  url: string,
  file: File | Blob,
  onProgress?: (stage: 'uploading' | 'analyzing', pct: number) => void
): Promise<T> {
  const token = getStoredToken();
  const userGeminiKey = getStoredGeminiKey();
  const mimeType = file.type || 'video/mp4';

  const authHeaders = new Headers();
  if (token) {
    authHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (userGeminiKey) {
    authHeaders.set('x-gemini-api-key', userGeminiKey);
  }

  // 1. Initialize server-side temp file upload
  onProgress?.('uploading', 0);
  const initHeaders = new Headers(authHeaders);
  initHeaders.set('Content-Type', 'application/json');
  const initRes = await fetch('/api/gemini/upload/init', {
    method: 'POST',
    headers: initHeaders,
    body: JSON.stringify({ mimeType }),
  });
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || !initData.uploadId) {
    throw new Error(initData.error || `Upload init failed (${initRes.status})`);
  }

  const uploadId: string = initData.uploadId;
  const totalBytes = Math.max(1, file.size);

  // 2. Stream raw binary slices via file.slice() — zero FileReader, zero Base64
  for (let offset = 0; offset < file.size; offset += UPLOAD_CHUNK_BYTES) {
    const chunk = file.slice(offset, Math.min(file.size, offset + UPLOAD_CHUNK_BYTES));
    const chunkHeaders = new Headers(authHeaders);
    chunkHeaders.set('Content-Type', 'application/octet-stream');

    const chunkRes = await fetch(
      `/api/gemini/upload/chunk/${encodeURIComponent(uploadId)}`,
      {
        method: 'POST',
        headers: chunkHeaders,
        body: chunk,
      }
    );
    const chunkData = await chunkRes.json().catch(() => ({}));
    if (!chunkRes.ok) {
      throw new Error(chunkData.error || `Chunk upload failed (${chunkRes.status})`);
    }
    const pct = Math.min(100, Math.round(((offset + chunk.size) / totalBytes) * 100));
    onProgress?.('uploading', pct);
  }

  // 3. Trigger Gemini Files API upload + gemini-3.5-flash-lite analysis
  onProgress?.('analyzing', 100);
  const finalHeaders = new Headers(authHeaders);
  finalHeaders.set('Content-Type', 'application/json');
  finalHeaders.set('x-upload-id', uploadId);

  const res = await fetch(url, {
    method: 'POST',
    headers: finalHeaders,
    body: JSON.stringify({ uploadId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const apiClient = {
  login(username: string, password: string) {
    return apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  requestAccess(payload: {
    displayName: string;
    username: string;
    contact: string;
    password: string;
    note: string;
  }) {
    return apiFetch<{ message: string; user: AuthUser }>('/api/auth/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminLogin(passcode: string) {
    return apiFetch<{ token: string; user: AuthUser }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  getMe() {
    return apiFetch<{ user: AuthUser }>('/api/auth/me');
  },

  adminListUsers() {
    return apiFetch<{ users: AuthUser[] }>('/api/admin/users');
  },

  adminUpdateUser(
    id: string,
    patch: { status?: AuthUser['status']; role?: AuthUser['role']; resetDaily?: boolean }
  ) {
    return apiFetch<{ user: AuthUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  adminDeleteUser(id: string) {
    return apiFetch<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  rewardAdWatched() {
    return apiFetch<{ user: AuthUser }>('/api/usage/reward-ad', {
      method: 'POST',
    });
  },

  consumeExportCredit() {
    return apiFetch<{ user: AuthUser }>('/api/usage/consume-export', {
      method: 'POST',
    });
  },

  getGeminiStatus() {
    return apiFetch<{ hasServerKey: boolean }>('/api/gemini/status');
  },

  extractOriginalTranscript(
    file: File | Blob,
    onProgress?: (stage: 'uploading' | 'analyzing', pct: number) => void
  ) {
    return apiUploadMedia<{
      lines: Array<{
        id: string;
        startTime: number;
        endTime: number;
        speaker?: string;
        originalText: string;
      }>;
    }>('/api/gemini/extract-transcript', file, onProgress);
  },

  transcribeVideoFile(
    file: File | Blob,
    onProgress?: (stage: 'uploading' | 'analyzing', pct: number) => void
  ) {
    return apiUploadMedia<{
      segments: Array<{
        id: string;
        startTime: number;
        endTime: number;
        speaker: string;
        originalText: string;
        burmeseText: string;
      }>;
    }>('/api/gemini/transcribe-media', file, onProgress);
  },

  translateTranscriptLines(
    transcriptLines: Array<{
      id: string;
      startTime: number;
      endTime: number;
      originalText: string;
      speaker?: string;
    }>
  ) {
    return apiFetch<{
      segments: Array<{
        id: string;
        startTime: number;
        endTime: number;
        speaker: string;
        originalText: string;
        burmeseText: string;
      }>;
    }>('/api/gemini/transcribe', {
      method: 'POST',
      body: JSON.stringify({ transcriptLines }),
    });
  },

  synthesizeSpeech(text: string, voiceId: string) {
    return apiFetch<{ audioBase64: string; mimeType: string }>('/api/gemini/tts', {
      method: 'POST',
      body: JSON.stringify({ text, voiceId }),
    });
  },
};
