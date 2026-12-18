import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import type { ExportFps, ExportProgress, ExportResult, SlotMedia, VideoTemplate } from '../types/template';
import { prepareAudioBufferForExport } from './audioEngine';
import { renderFrameAtTime } from './renderer';

export interface ExportVideoParams {
  template: VideoTemplate;
  slots: SlotMedia[];
  customAudioBuffer: AudioBuffer | null;
  width: number;
  height: number;
  fps: ExportFps;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}

function sanitizeFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'templatein-video';
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function checkMediabunnyWebCodecsSupport(width: number, height: number, fps: number): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') {
    return false;
  }
  try {
    const [videoOk, audioOk] = await Promise.all([
      canEncodeVideo('avc', { width, height, frameRate: fps }),
      canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 44100 }),
    ]);
    return videoOk && audioOk;
  } catch {
    return false;
  }
}

async function exportWithMediabunny(
  params: ExportVideoParams,
  audioBuffer: AudioBuffer,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): Promise<ExportResult> {
  const { template, slots, width, height, fps, signal, onProgress } = params;
  const totalFrames = Math.max(1, Math.round(template.duration * fps));
  const frameDuration = 1 / fps;

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality('high'),
    keyFrameInterval: 2,
  });

  const audioSource = new AudioBufferSource({
    codec: 'aac',
    quality: new Quality('high'),
  });

  output.addVideoTrack(videoSource, { frameRate: fps });
  output.addAudioTrack(audioSource);

  try {
    await output.start();

    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        await output.cancel().catch(() => {});
        throw new DOMException('Ekspor dibatalkan oleh pengguna.', 'AbortError');
      }

      const timestamp = i * frameDuration;
      renderFrameAtTime(ctx, template, timestamp, slots, width, height);
      await videoSource.add(timestamp, frameDuration);

      const percent = Math.min(92, Math.round(((i + 1) / totalFrames) * 88) + 4);
      onProgress({
        phase: 'encoding-frames',
        currentFrame: i + 1,
        totalFrames,
        percent,
        message: `Merender frame ${i + 1} / ${totalFrames}...`,
      });

      if (i % 4 === 0) {
        await yieldToMainThread();
      }
    }

    if (signal.aborted) {
      await output.cancel().catch(() => {});
      throw new DOMException('Ekspor dibatalkan oleh pengguna.', 'AbortError');
    }

    onProgress({
      phase: 'finalizing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 95,
      message: 'Menggabungkan audio & menyelesaikan MP4...',
    });

    await audioSource.add(audioBuffer);
    videoSource.close();
    audioSource.close();
    await output.finalize();

    const buffer = target.buffer;
    if (!buffer) {
      throw new Error('Buffer hasil MP4 kosong.');
    }

    const blob = new Blob([buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);

    return {
      blob,
      url,
      filename: `${sanitizeFilename(template.title)}-${width}x${height}.mp4`,
      mimeType: 'video/mp4',
      formatLabel: 'MP4 (H.264 / AAC)',
      usedFallback: false,
    };
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
}

function selectSupportedMediaRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm'; label: string } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser tidak mendukung MediaRecorder maupun WebCodecs.');
  }
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm'; label: string }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (MediaRecorder)' },
    { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4 (MediaRecorder)' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM VP9 (Fallback)' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM VP8 (Fallback)' },
    { mimeType: 'video/webm', ext: 'webm', label: 'WebM (Fallback)' },
  ];

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm', label: 'WebM (Fallback)' };
}

async function exportWithMediaRecorderFallback(
  params: ExportVideoParams,
  audioBuffer: AudioBuffer,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): Promise<ExportResult> {
  const { template, slots, width, height, fps, signal, onProgress } = params;
  const totalFrames = Math.max(1, Math.round(template.duration * fps));
  const frameIntervalMs = 1000 / fps;
  const { mimeType, ext, label } = selectSupportedMediaRecorderMime();

  const stream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSrc: AudioBufferSourceNode | null = null;

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      const dest = audioCtx.createMediaStreamDestination();
      audioSrc = audioCtx.createBufferSource();
      audioSrc.buffer = audioBuffer;
      audioSrc.connect(dest);
      for (const track of dest.stream.getAudioTracks()) {
        stream.addTrack(track);
      }
    }
  } catch {
    // Proceed with video-only fallback if AudioContext stream fails
  }

  const recorderOptions: MediaRecorderOptions = mimeType
    ? { mimeType, videoBitsPerSecond: width >= 1080 ? 8_000_000 : 4_500_000 }
    : { videoBitsPerSecond: width >= 1080 ? 8_000_000 : 4_500_000 };

  const recorder = new MediaRecorder(stream, recorderOptions);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || `video/${ext}` }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder gagal merekam stream video.'));
    };
  });

  renderFrameAtTime(ctx, template, 0, slots, width, height);
  recorder.start(250);
  if (audioSrc) {
    audioSrc.start(0);
  }

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        if (recorder.state !== 'inactive') recorder.stop();
        throw new DOMException('Ekspor dibatalkan oleh pengguna.', 'AbortError');
      }

      const timestamp = i / fps;
      renderFrameAtTime(ctx, template, timestamp, slots, width, height);

      const percent = Math.min(94, Math.round(((i + 1) / totalFrames) * 90) + 4);
      onProgress({
        phase: 'encoding-frames',
        currentFrame: i + 1,
        totalFrames,
        percent,
        message: `Merender frame ${i + 1} / ${totalFrames} (Mode Fallback)...`,
      });

      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }

    onProgress({
      phase: 'finalizing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 96,
      message: `Menyelesaikan file ${ext.toUpperCase()}...`,
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;
    const url = URL.createObjectURL(blob);

    return {
      blob,
      url,
      filename: `${sanitizeFilename(template.title)}-${width}x${height}.${ext}`,
      mimeType: blob.type || `video/${ext}`,
      formatLabel: label,
      usedFallback: true,
    };
  } finally {
    if (audioSrc) {
      try {
        audioSrc.stop();
        audioSrc.disconnect();
      } catch {
        // Ignore
      }
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}

export async function exportTemplateVideo(params: ExportVideoParams): Promise<ExportResult> {
  const { template, customAudioBuffer, width, height, fps, signal, onProgress } = params;
  const totalFrames = Math.max(1, Math.round(template.duration * fps));

  onProgress({
    phase: 'rendering-audio',
    currentFrame: 0,
    totalFrames,
    percent: 2,
    message: 'Menyiapkan trek audio...',
  });

  const audioBuffer = await prepareAudioBufferForExport(template.bpm, template.duration, customAudioBuffer);

  if (signal.aborted) {
    throw new DOMException('Ekspor dibatalkan oleh pengguna.', 'AbortError');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Tidak dapat membuat Canvas 2D untuk ekspor video.');
  }

  try {
    const canUseWebCodecs = await checkMediabunnyWebCodecsSupport(width, height, fps);

    if (canUseWebCodecs) {
      try {
        return await exportWithMediabunny(params, audioBuffer, canvas, ctx);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Automatic fallback if WebCodecs encoder fails mid-flight
        return await exportWithMediaRecorderFallback(params, audioBuffer, canvas, ctx);
      }
    }

    return await exportWithMediaRecorderFallback(params, audioBuffer, canvas, ctx);
  } finally {
    // Release canvas buffer memory
    canvas.width = 0;
    canvas.height = 0;
  }
}
