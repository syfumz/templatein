import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileCode2, Upload, X } from 'lucide-react';
import type { ImportSummary, VideoTemplate } from '../types/template';
import { SAMPLE_ALIGHT_MOTION_XML, parseTemplateInput } from '../utils/amXmlParser';

interface ImportModalProps {
  onClose: () => void;
  onImportComplete: (template: VideoTemplate) => void;
}

export function ImportModal({ onClose, onImportComplete }: ImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runParse = (text: string) => {
    setErrorMsg(null);
    setSummary(null);
    try {
      const parsed = parseTemplateInput(text);
      setSummary(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file preset.');
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setRawText(content);
      runParse(content);
    } catch {
      setErrorMsg('Gagal membaca file dari perangkat.');
    }
  };

  const handleLoadSample = () => {
    setRawText(SAMPLE_ALIGHT_MOTION_XML);
    runParse(SAMPLE_ALIGHT_MOTION_XML);
  };

  const handleUseTemplate = () => {
    if (!summary) return;
    onImportComplete(summary.template);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import Template XML atau JSON"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-[#141414] p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#F5F5F5]">Import Template XML / JSON</h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Unggah file preset <span className="text-[#F5F5F5]">.xml Alight Motion</span> atau{' '}
              <span className="text-[#F5F5F5]">.json</span>, atau tempel kodenya langsung.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal import"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F5F5F5]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* File Picker & Sample Action */}
        <div className="mb-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#0A0A0A] px-3 text-xs font-semibold text-[#F5F5F5] hover:border-[#D4FF38]/60"
          >
            <Upload className="h-4 w-4 text-[#D4FF38]" aria-hidden="true" />
            <span>Pilih File .xml/.json</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSample}
            className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#0A0A0A] px-3 text-xs font-semibold text-[#9CA3AF] hover:text-[#F5F5F5]"
          >
            <FileCode2 className="h-4 w-4" aria-hidden="true" />
            <span>Contoh XML AM</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xml,.json,text/xml,application/xml,application/json"
          onChange={handleFileSelect}
          className="hidden"
          aria-label="Upload file preset XML atau JSON"
        />

        {/* Paste Textarea */}
        <label htmlFor="import-xml-textarea" className="mb-1.5 block text-xs font-medium text-[#9CA3AF]">
          Atau tempel teks XML / JSON di sini:
        </label>
        <textarea
          id="import-xml-textarea"
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (summary) setSummary(null);
            if (errorMsg) setErrorMsg(null);
          }}
          rows={6}
          placeholder='<scene title="Preset Saya" width="1080" height="1920" totalTime="10000">...</scene>'
          className="w-full rounded-xl border border-white/[0.08] bg-[#0A0A0A] p-3 font-mono text-xs text-[#F5F5F5] placeholder-[#9CA3AF]/50 focus:border-[#D4FF38] focus:outline-none"
        />

        {!summary && (
          <button
            type="button"
            onClick={() => runParse(rawText)}
            className="mt-3 flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#D4FF38] text-sm font-bold text-[#0A0A0A] active:scale-[0.98]"
          >
            Baca &amp; Cek Preset
          </button>
        )}

        {/* Validation Error */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Parsed Summary */}
        {summary && (
          <div className="mt-4 space-y-3 rounded-2xl border border-[#D4FF38]/30 bg-[#0A0A0A] p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4FF38]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Preset berhasil dibaca</span>
            </div>

            <div className="grid grid-cols-2 gap-y-2 text-xs">
              <div>
                <span className="text-[#9CA3AF]">Judul</span>
                <p className="truncate font-semibold text-[#F5F5F5]">{summary.template.title}</p>
              </div>
              <div>
                <span className="text-[#9CA3AF]">Slot Foto</span>
                <p className="font-semibold text-[#F5F5F5] tabular-nums">{summary.detectedSlots} slot</p>
              </div>
              <div>
                <span className="text-[#9CA3AF]">Durasi</span>
                <p className="font-mono font-semibold text-[#F5F5F5] tabular-nums">
                  {summary.duration} detik
                </p>
              </div>
              <div>
                <span className="text-[#9CA3AF]">Dimensi</span>
                <p className="font-mono font-semibold text-[#F5F5F5] tabular-nums">
                  {summary.dimensions}
                </p>
              </div>
            </div>

            {summary.skippedEffects.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-[#141414] p-2.5 text-[11px] text-[#9CA3AF]">
                <span className="font-semibold text-[#F5F5F5]">
                  Efek dilewati ({summary.skippedEffects.length}):{' '}
                </span>
                <span>{summary.skippedEffects.join(', ')}</span>
              </div>
            )}

            {summary.warnings.length > 0 && (
              <p className="text-[11px] text-amber-300/90">{summary.warnings.join(' ')}</p>
            )}

            <button
              type="button"
              onClick={handleUseTemplate}
              className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#D4FF38] text-sm font-bold text-[#0A0A0A] active:scale-[0.98]"
            >
              Simpan &amp; Edit Template
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
