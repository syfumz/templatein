import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Film, X } from 'lucide-react';
import { APP_CONFIG } from '../config';
import { exportTemplateVideo } from '../engine/exporter';
import type {
  ExportFps,
  ExportProgress,
  ExportResolutionId,
  ExportResult,
  SlotMedia,
  VideoTemplate,
} from '../types/template';

interface ExportModalProps {
  template: VideoTemplate;
  slots: SlotMedia[];
  customAudioBuffer: AudioBuffer | null;
  onClose: () => void;
}

export function ExportModal({
  template,
  slots,
  customAudioBuffer,
  onClose,
}: ExportModalProps) {
  const [resolutionId, setResolutionId] = useState<ExportResolutionId>('720p');
  const [fps, setFps] = useState<ExportFps>(30);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const resultUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  const selectedRes =
    APP_CONFIG.exportPresets.resolutions.find((r) => r.id === resolutionId) ??
    APP_CONFIG.exportPresets.resolutions[0];

  const handleStartExport = async () => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setResult(null);
    setErrorMsg(null);
    setProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: Math.round(template.duration * fps),
      percent: 0,
      message: 'Menyiapkan mesin render...',
    });

    try {
      const exportResult = await exportTemplateVideo({
        template,
        slots,
        customAudioBuffer,
        width: selectedRes.width,
        height: selectedRes.height,
        fps,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });

      resultUrlRef.current = exportResult.url;
      setResult(exportResult);
      setProgress({
        phase: 'done',
        currentFrame: Math.round(template.duration * fps),
        totalFrames: Math.round(template.duration * fps),
        percent: 100,
        message: 'Video selesai dirender!',
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setProgress(null);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengekspor video.');
      }
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
  };

  const handleClose = () => {
    if (isExporting) {
      abortRef.current?.abort();
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Video"
    >
      <div className="w-full max-w-md rounded-t-3xl border border-white/[0.1] bg-[#141414] p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D4FF38]/15 text-[#D4FF38]">
              <Film className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#F5F5F5]">Export Video</h2>
              <p className="max-w-[230px] truncate text-xs text-[#9CA3AF]">{template.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup modal export"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F5F5F5]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Warning Notice */}
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <span>Biarkan tab ini tetap terbuka sampai proses ekspor selesai.</span>
        </div>

        {/* Configuration State */}
        {!isExporting && !result && (
          <div className="space-y-4">
            <div>
              <span className="mb-2 block text-xs font-semibold text-[#9CA3AF]">Resolusi</span>
              <div className="grid grid-cols-2 gap-2.5">
                {APP_CONFIG.exportPresets.resolutions.map((res) => {
                  const active = resolutionId === res.id;
                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => setResolutionId(res.id)}
                      className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-[#D4FF38] bg-[#D4FF38]/10'
                          : 'border-white/[0.08] bg-[#0A0A0A] hover:border-white/20'
                      }`}
                    >
                      <span className={`text-sm font-bold ${active ? 'text-[#D4FF38]' : 'text-[#F5F5F5]'}`}>
                        {res.label}
                      </span>
                      <span className="mt-0.5 font-mono text-[11px] text-[#9CA3AF]">
                        {res.dimensionsLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-semibold text-[#9CA3AF]">Frame Rate (FPS)</span>
              <div className="grid grid-cols-2 gap-2.5">
                {APP_CONFIG.exportPresets.fpsOptions.map((option) => {
                  const active = fps === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setFps(option)}
                      className={`flex h-11 cursor-pointer items-center justify-center rounded-xl border font-mono text-xs font-bold transition-colors ${
                        active
                          ? 'border-[#D4FF38] bg-[#D4FF38]/10 text-[#D4FF38]'
                          : 'border-white/[0.08] bg-[#0A0A0A] text-[#F5F5F5] hover:border-white/20'
                      }`}
                    >
                      {option} fps
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200" role="alert">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              onClick={handleStartExport}
              className="flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-[#D4FF38] text-sm font-bold text-[#0A0A0A] active:scale-[0.98]"
            >
              Mulai Export
            </button>
          </div>
        )}

        {/* Rendering Progress State */}
        {isExporting && progress && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F5F5F5]">{progress.message}</span>
              <span className="font-mono font-bold text-[#D4FF38] tabular-nums">
                {progress.percent}%
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#0A0A0A]">
              <div
                className="h-full rounded-full bg-[#D4FF38] transition-[width] duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <p className="text-[11px] text-[#9CA3AF] tabular-nums">
              {selectedRes.dimensionsLabel} · {fps} fps · {template.duration} detik
            </p>

            <button
              type="button"
              onClick={handleCancelExport}
              className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-white/[0.12] bg-[#0A0A0A] text-xs font-semibold text-[#F5F5F5] hover:border-red-400/50 hover:text-red-300"
            >
              Batal
            </button>
          </div>
        )}

        {/* Completed State */}
        {!isExporting && result && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#D4FF38]/30 bg-[#0A0A0A] p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#D4FF38]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Video Siap Disimpan</span>
              </div>
              <div className="mt-2 space-y-1 text-xs text-[#9CA3AF]">
                <p>
                  Format: <span className="font-semibold text-[#F5F5F5]">{result.formatLabel}</span>
                </p>
                <p className="tabular-nums">
                  Ukuran file:{' '}
                  <span className="font-mono font-semibold text-[#F5F5F5]">
                    {(result.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </p>
                {result.usedFallback && (
                  <p className="pt-1 text-[11px] text-amber-300">
                    Browser ini menggunakan mode fallback MediaRecorder. File terunduh dalam format {result.formatLabel}.
                  </p>
                )}
              </div>
            </div>

            <a
              href={result.url}
              download={result.filename}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D4FF38] text-sm font-bold text-[#0A0A0A] active:scale-[0.98]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Simpan Video</span>
            </a>

            <button
              type="button"
              onClick={handleClose}
              className="flex h-10 w-full cursor-pointer items-center justify-center rounded-xl text-xs font-semibold text-[#9CA3AF] hover:text-[#F5F5F5]"
            >
              Kembali ke Editor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
