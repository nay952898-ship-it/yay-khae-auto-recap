import { DialogueSegment, OriginalTranscriptLine, SubtitleChunk } from '../types';

/**
 * Splits Burmese text into natural words/tokens using whitespace first and
 * Intl.Segmenter('my', { granularity: 'word' }) for unspaced Burmese clusters.
 */
export function tokenizeBurmeseWords(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const spaceParts = cleaned.split(' ').filter(Boolean);

  // If the text already contains reasonable word spacing, verify no token is an overly long unspaced Burmese block
  const hasIntlSegmenter =
    typeof Intl !== 'undefined' &&
    typeof (Intl as unknown as { Segmenter?: unknown }).Segmenter === 'function';

  if (!hasIntlSegmenter) {
    return spaceParts;
  }

  const segmenter = new Intl.Segmenter('my', { granularity: 'word' });
  const tokens: string[] = [];

  for (const part of spaceParts) {
    // Keep short spaced tokens as-is; break long unspaced Burmese strings into lexical words
    if (part.length <= 8) {
      tokens.push(part);
      continue;
    }
    const segs = Array.from(segmenter.segment(part));
    let buffer = '';
    for (const s of segs) {
      const val = s.segment;
      if (!val.trim()) continue;
      if (s.isWordLike) {
        if (buffer) {
          tokens.push(buffer);
          buffer = '';
        }
        tokens.push(val);
      } else {
        // Attach punctuation (၊ ။) to the preceding token if possible
        if (tokens.length > 0 && /^[၊။,.\-!?…"”'’)]+$/.test(val)) {
          tokens[tokens.length - 1] += val;
        } else {
          buffer += val;
        }
      }
    }
    if (buffer) tokens.push(buffer);
  }

  return tokens.filter(Boolean);
}

/**
 * Splits every Burmese dialogue line into 3-to-5-word subtitle chunks
 * and distributes timestamps proportionally across [startTime, endTime].
 */
export function splitBurmeseIntoSubtitleChunks(
  segmentId: string,
  burmeseText: string,
  startTime: number,
  endTime: number
): SubtitleChunk[] {
  const words = tokenizeBurmeseWords(burmeseText);
  if (words.length === 0) return [];

  const safeStart = Math.max(0, startTime);
  const safeEnd = Math.max(safeStart + 0.3, endTime);
  const totalDuration = safeEnd - safeStart;

  // Group into 3-to-5-word chunks without leaving a 1-word orphan when avoidable
  const groups: string[][] = [];
  let idx = 0;
  while (idx < words.length) {
    const remaining = words.length - idx;
    let take = 4;
    if (remaining <= 5) {
      take = remaining;
    } else if (remaining === 6) {
      take = 3; // 3 + 3
    } else if (remaining === 7) {
      take = 4; // 4 + 3
    } else if (remaining === 8) {
      take = 4; // 4 + 4
    } else if (remaining === 9) {
      take = 5; // 5 + 4
    } else {
      take = 4;
    }
    groups.push(words.slice(idx, idx + take));
    idx += take;
  }

  const chunkStrings = groups.map((g) => g.join(' '));
  const totalChars = chunkStrings.reduce((acc, s) => acc + Math.max(1, s.length), 0);

  let cursor = safeStart;
  return chunkStrings.map((text, i) => {
    const weight = Math.max(1, text.length) / totalChars;
    const isLast = i === chunkStrings.length - 1;
    const chunkEnd = isLast
      ? safeEnd
      : Number((cursor + totalDuration * weight).toFixed(2));
    const chunk: SubtitleChunk = {
      id: `${segmentId}-c${i + 1}`,
      segmentId,
      startTime: Number(cursor.toFixed(2)),
      endTime: Math.max(Number((cursor + 0.15).toFixed(2)), chunkEnd),
      text,
    };
    cursor = chunk.endTime;
    return chunk;
  });
}

export function attachSubtitleChunks(
  segments: Omit<DialogueSegment, 'chunks'>[]
): DialogueSegment[] {
  return segments.map((seg) => ({
    ...seg,
    chunks: splitBurmeseIntoSubtitleChunks(
      seg.id,
      seg.burmeseText,
      seg.startTime,
      seg.endTime
    ),
  }));
}

export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function buildManualTranslationPrompt(
  originalTranscript: OriginalTranscriptLine[] = []
): string {
  const payload = originalTranscript.map((line) => ({
    id: line.id,
    startTime: line.startTime,
    endTime: line.endTime,
    originalText: line.originalText,
  }));

  if (payload.length > 0) {
    return `You are translating an extracted video transcript into natural, everyday conversational Burmese dialogue (မြန်မာစကားပြော) for direct video dubbing.
No video upload is needed—translate the JSON transcript below directly.

Rules:
1. Keep every item's exact "id", "startTime", "endTime", and "originalText" unchanged.
2. Add "burmeseText" with natural spoken Burmese dialogue (မြန်မာစကားပြော အစစ်အမှန်—avoid stiff formal textbook wording) and concise phrasing that fits smoothly inside [startTime, endTime].
3. Optionally add "speaker" (e.g. "ပြောသူ ၁").
4. Return ONLY a valid JSON array (no extra explanation) in this exact schema:
[
  {
    "id": "line-1",
    "startTime": 0.5,
    "endTime": 2.8,
    "speaker": "ပြောသူ ၁",
    "originalText": "Original spoken line",
    "burmeseText": "သဘာဝကျတဲ့ မြန်မာစကားပြော ဘာသာပြန်"
  }
]

Original Transcript JSON:
${JSON.stringify(payload, null, 2)}`;
  }

  return `Listen carefully to the spoken dialogue in this video and return ONLY a valid JSON array (no extra markdown explanation) with exact [startTime, endTime] timestamps in seconds and natural conversational Burmese (မြန်မာစကားပြော) translation for direct dubbing.

Rules:
1. Transcribe every spoken line with accurate startTime and endTime (numbers in seconds, e.g. 1.25).
2. Translate into natural, everyday spoken Burmese dialogue (မြန်မာစကားပြော အစစ်အမှန်). Keep phrasing concise so it fits naturally within the timestamp window.
3. Put spaces between Burmese phrase/word groups where helpful.
4. Output JSON matching this exact format:
[
  {
    "id": "line-1",
    "startTime": 0.5,
    "endTime": 2.8,
    "speaker": "ပြောသူ ၁",
    "originalText": "Original spoken line here",
    "burmeseText": "သဘာဝကျတဲ့ မြန်မာစကားပြော ဘာသာပြန် စာသား"
  }
]`;
}

export function parseManualDialogueJson(
  rawInput: string,
  originalTranscript: OriginalTranscriptLine[] = []
): DialogueSegment[] {
  let cleaned = rawInput.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  const parsed = JSON.parse(cleaned) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('JSON သည် Array ([...]) ပုံစံ ဖြစ်ရပါမည်။');
  }

  const byId = new Map(originalTranscript.map((line) => [line.id, line]));

  const valid = parsed
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const itemId = typeof item.id === 'string' ? item.id.trim() : '';
      const matched = itemId ? byId.get(itemId) : originalTranscript[idx];

      const rawStart = item.startTime ?? item.start ?? matched?.startTime ?? 0;
      const rawEnd =
        item.endTime ?? item.end ?? matched?.endTime ?? Number(rawStart) + 2;
      const startTime = Number(rawStart);
      const endTime = Number(rawEnd);

      const burmeseText = String(
        item.burmeseText ?? item.burmese ?? item.translation ?? item.text ?? ''
      ).trim();
      const originalText = String(
        item.originalText ?? item.original ?? item.source ?? matched?.originalText ?? ''
      ).trim();
      const speaker =
        String(item.speaker ?? matched?.speaker ?? `ပြောသူ ၁`).trim() || 'ပြောသူ ၁';

      if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || !burmeseText) {
        return null;
      }

      const safeStart = Math.max(0, Number(startTime.toFixed(2)));
      const safeEnd = Math.max(safeStart + 0.3, Number(endTime.toFixed(2)));
      const id = itemId || matched?.id || `seg-manual-${idx + 1}-${Date.now()}`;

      return {
        id,
        startTime: safeStart,
        endTime: safeEnd,
        speaker,
        originalText,
        burmeseText,
        chunks: splitBurmeseIntoSubtitleChunks(id, burmeseText, safeStart, safeEnd),
      } satisfies DialogueSegment;
    })
    .filter((seg): seg is DialogueSegment => seg !== null)
    .sort((a, b) => a.startTime - b.startTime);

  if (valid.length === 0) {
    throw new Error('မှန်ကန်သော ဒိုင်ယာလော့ခ် ဒေတာ မတွေ့ပါ။');
  }

  return valid;
}
