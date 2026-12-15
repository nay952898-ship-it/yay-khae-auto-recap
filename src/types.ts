export type UserStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  contact: string;
  role: UserRole;
  status: UserStatus;
  dailyExports: number;
  lastExportDate: string;
  exportCredits: number;
  createdAt: string;
  note?: string;
}

export type WorkflowStep = 1 | 2 | 3 | 4 | 5;

export interface VideoAssetState {
  fileName: string;
  originalSizeBytes: number;
  processedSizeBytes: number;
  duration: number;
  width: number;
  height: number;
  wasDownscaled: boolean;
  url: string;
  file: File | Blob;
}

export interface BlurBoxConfig {
  enabled: boolean;
  x: number; // normalized 0..1 relative to 9:16 canvas
  y: number;
  width: number;
  height: number;
  intensity: number; // px blur
}

export interface WatermarkConfig {
  enabled: boolean;
  url: string | null;
  scale: number; // 0.08 .. 0.35 of canvas width
  opacity: number; // 0.2 .. 1.0
  margin: number; // normalized margin from top-right
}

export interface SubtitleChunk {
  id: string;
  segmentId: string;
  startTime: number;
  endTime: number;
  text: string;
}

export interface OriginalTranscriptLine {
  id: string;
  startTime: number;
  endTime: number;
  originalText: string;
  speaker?: string;
}

export interface DialogueSegment {
  id: string;
  startTime: number;
  endTime: number;
  speaker: string;
  originalText: string;
  burmeseText: string;
  chunks: SubtitleChunk[];
  ttsAudioBase64?: string;
  ttsMimeType?: string;
  ttsDuration?: number;
  ttsVoiceId?: BurmeseVoiceId;
  ttsError?: string;
}

export type BurmeseVoiceId =
  | 'ko_arkar'
  | 'ma_eichaw'
  | 'ma_thetsu'
  | 'ma_yunwadi'
  | 'ma_myulay';

export interface BurmeseVoiceOption {
  id: BurmeseVoiceId;
  name: string;
  genderLabel: string;
  description: string;
  geminiVoiceName: 'Charon' | 'Kore' | 'Zephyr' | 'Puck' | 'Fenrir';
  stylePrompt: string;
}

export const BURMESE_VOICES: BurmeseVoiceOption[] = [
  {
    id: 'ko_arkar',
    name: 'ကိုအာကာ',
    genderLabel: 'အမျိုးသား',
    description: 'တည်ငြိမ်ပြီး ကြည်လင်သော ဇာတ်ကြောင်းပြော အသံ',
    geminiVoiceName: 'Charon',
    stylePrompt: 'Calm, clear, natural male Burmese conversational dubbing voice',
  },
  {
    id: 'ma_eichaw',
    name: 'မအိချော',
    genderLabel: 'အမျိုးသမီး',
    description: 'နွေးထွေးပြီး သဘာဝကျသော စကားပြော အသံ',
    geminiVoiceName: 'Kore',
    stylePrompt: 'Warm, friendly, natural female Burmese conversational dubbing voice',
  },
  {
    id: 'ma_thetsu',
    name: 'မသဲစု',
    genderLabel: 'အမျိုးသမီး',
    description: 'သွက်လက်ကြည်လင်ပြီး အားပါသော အသံ',
    geminiVoiceName: 'Zephyr',
    stylePrompt: 'Bright, energetic, crisp female Burmese dubbing voice',
  },
  {
    id: 'ma_yunwadi',
    name: 'မယွန်းဝတီ',
    genderLabel: 'အမျိုးသမီး',
    description: 'ခံစားချက် အတက်အကျ ပေါ်လွင်သော ဒရာမာအသံ',
    geminiVoiceName: 'Kore',
    stylePrompt: 'Expressive, emotional, dramatic female Burmese movie dialogue dubbing voice',
  },
  {
    id: 'ma_myulay',
    name: 'မမြူလေး',
    genderLabel: 'လူငယ်',
    description: 'နူးညံ့ချိုသာပြီး ပေါ့ပါးသော လူငယ်အသံ',
    geminiVoiceName: 'Puck',
    stylePrompt: 'Soft, youthful, gentle Burmese conversational voice',
  },
];

export interface DubbingVoiceSettings {
  voiceId: BurmeseVoiceId;
  speed: number; // 0.75 .. 1.5
  pitch: number; // 0.8 .. 1.25
}

export interface ExportResult {
  url: string;
  blob: Blob;
  mimeType: string;
  extension: string;
  duration: number;
  sizeBytes: number;
  mode: 'web-mediarecorder' | 'capacitor-ffmpeg';
}
