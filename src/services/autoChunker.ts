import { registerPlugin } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

export interface NativeFFmpegPlugin {
  execute(options: { command: string }): Promise<{ returnCode: number; output?: string }>;
}

export const NativeFFmpeg = registerPlugin<NativeFFmpegPlugin>('NativeFFmpeg');

export interface VideoChunk {
  index: number;
  videoPath: string;
  audioPath: string;
  startSec: number;
  durationSec: number;
}

export async function splitLongVideoIntoChunks(
  inputVideoPath: string,
  chunkDurationSec = 600,
  onProgress?: (msg: string, pct: number) => void
): Promise<VideoChunk[]> {
  const workDir = 'yaykhae_chunks';
  await Filesystem.mkdir({ path: workDir, directory: Directory.Cache, recursive: true }).catch(() => {});
  const dirUri = await Filesystem.getUri({ path: workDir, directory: Directory.Cache });
  const baseDir = dirUri.uri.replace('file://', '');
  const cleanInput = inputVideoPath.replace('file://', '');

  onProgress?.('ဗီဒီယိုဖိုင်ကြီးကို ၁၀ မိနစ်စီ အပိုင်းခွဲနေပါသည်...', 10);
  const splitCmd = `-y -i "${cleanInput}" -c copy -map 0 -segment_time ${chunkDurationSec} -f segment -reset_timestamps 1 "${baseDir}/chunk_%03d.mp4"`;
  const splitRes = await NativeFFmpeg.execute({ command: splitCmd });
  if (splitRes.returnCode !== 0) throw new Error(`Split failed (${splitRes.returnCode})`);

  const listing = await Filesystem.readdir({ path: workDir, directory: Directory.Cache });
  const chunkFiles = listing.files
    .map((f) => (typeof f === 'string' ? f : f.name))
    .filter((name) => name.startsWith('chunk_') && name.endsWith('.mp4'))
    .sort();

  const chunks: VideoChunk[] = [];
  for (let i = 0; i < chunkFiles.length; i++) {
    const vPath = `${baseDir}/${chunkFiles[i]}`;
    const aPath = `${baseDir}/audio_${String(i).padStart(3, '0')}.mp3`;
    onProgress?.(`အပိုင်း (${i + 1}/${chunkFiles.length}) အသံခွဲနေပါသည်...`, 20 + Math.round(((i + 1) / chunkFiles.length) * 70));
    await NativeFFmpeg.execute({ command: `-y -i "${vPath}" -vn -ac 1 -ar 16000 -b:a 64k "${aPath}"` });
    chunks.push({ index: i, videoPath: vPath, audioPath: aPath, startSec: i * chunkDurationSec, durationSec: chunkDurationSec });
  }
  return chunks;
}

export async function concatRenderedChunks(renderedPaths: string[], finalOutputPath: string): Promise<string> {
  const listContent = renderedPaths.map((p) => `file '${p.replace('file://', '')}'`).join('\n');
  await Filesystem.writeFile({ path: 'yaykhae_chunks/concat_list.txt', data: listContent, directory: Directory.Cache, encoding: Encoding.UTF8 });
  const listUri = await Filesystem.getUri({ path: 'yaykhae_chunks/concat_list.txt', directory: Directory.Cache });
  const res = await NativeFFmpeg.execute({ command: `-y -f concat -safe 0 -i "${listUri.uri.replace('file://', '')}" -c copy "${finalOutputPath.replace('file://', '')}"` });
  if (res.returnCode !== 0) throw new Error(`Concat failed (${res.returnCode})`);
  return finalOutputPath;
}
