import { GoogleGenAI } from '@google/genai';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { splitLongVideoIntoChunks } from './autoChunker';

export interface TranscriptSegment {
  id: string;
  startTime: number;
  endTime: number;
  speaker?: string;
  originalText: string;
}

async function transcribeBlob(ai: GoogleGenAI, blob: Blob, mimeType: string, offset: number): Promise<TranscriptSegment[]> {
  const up = await ai.files.upload({ file: blob, config: { mimeType } });
  let st = up;
  while (st.state === 'PROCESSING') {
    await new Promise((r) => setTimeout(r, 2000));
    st = await ai.files.get({ name: up.name! });
  }
  if (st.state === 'FAILED') throw new Error('Gemini file processing failed');
  const res = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      { fileData: { fileUri: st.uri!, mimeType } },
      'Extract all spoken dialogue with timestamps in seconds. Return ONLY a JSON array: [{"startTime":0,"endTime":2,"speaker":"A","originalText":"..."}]. No markdown.'
    ],
  });
  await ai.files.delete({ name: up.name! }).catch(() => {});
  const clean = (res.text || '[]').replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
  const arr = JSON.parse(clean);
  if (!Array.isArray(arr)) return [];
  return arr.map((x: any, i: number) => ({
    id: `seg_${Math.round(offset)}_${i}_${Date.now()}`,
    startTime: Number(x.startTime || 0) + offset,
    endTime: Number(x.endTime || 0) + offset,
    speaker: x.speaker || 'Speaker',
    originalText: String(x.originalText || '').trim(),
  })).filter((s) => s.originalText.length > 0);
}

export async function extractTranscriptDirectOrChunked(
  file: File | Blob,
  apiKey: string,
  onProgress?: (stage: 'uploading' | 'analyzing', pct: number) => void
): Promise<{ lines: TranscriptSegment[] }> {
  if (!apiKey) throw new Error('API Key ထည့်သွင်းထားခြင်း မရှိသေးပါ။ ညာဘက်အပေါ်ထောင့်ရှိ API Key ခလုတ်တွင် အရင်ထည့်ပါ။');
  const ai = new GoogleGenAI({ apiKey });

  if (Capacitor.isNativePlatform() && file.size > 45 * 1024 * 1024) {
    onProgress?.('uploading', 5);
    const tmp = `yaykhae_in_${Date.now()}.mp4`;
    const b64 = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result || '').split(',')[1] || '');
      r.onerror = () => rej(new Error('File read failed'));
      r.readAsDataURL(file);
    });
    await Filesystem.writeFile({ path: tmp, data: b64, directory: Directory.Cache });
    const uri = await Filesystem.getUri({ path: tmp, directory: Directory.Cache });
    const chunks = await splitLongVideoIntoChunks(uri.uri, 600, (_m, p) => onProgress?.('uploading', Math.min(40, Math.round(p * 0.4))));

    const all: TranscriptSegment[] = [];
    for (let i = 0; i < chunks.length; i++) {
      onProgress?.('analyzing', 40 + Math.round(((i + 1) / chunks.length) * 58));
      const rd = await Filesystem.readFile({ path: chunks[i].audioPath });
      const bin = atob(String(rd.data));
      const u8 = new Uint8Array(bin.length);
      for (let b = 0; b < bin.length; b++) u8[b] = bin.charCodeAt(b);
      all.push(...await transcribeBlob(ai, new Blob([u8], { type: 'audio/mp3' }), 'audio/mp3', chunks[i].startSec));
    }
    onProgress?.('analyzing', 100);
    return { lines: all };
  }

  onProgress?.('uploading', 25);
  const lines = await transcribeBlob(ai, file, file.type || 'video/mp4', 0);
  onProgress?.('analyzing', 100);
  return { lines };
}
