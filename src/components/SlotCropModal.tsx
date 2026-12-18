import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, X } from 'lucide-react';
import type { SlotCrop, SlotMedia } from '../types/template';
import { DEFAULT_SLOT_CROP, loadImageFile } from '../utils/defaultAssets';

interface SlotCropModalProps {
  slot: SlotMedia;
  onClose: () => void;
  onSave: (
    slotIndex: number,
    updated: {
      crop: SlotCrop;
      newSource?: HTMLImageElement;
      newObjectUrl?: string;
      newFileName?: string;
    }
  ) => void;
}

export function SlotCropModal({ slot, onClose, onSave }: SlotCropModalProps) {
  const [crop, setCrop] = useState<SlotCrop>({ ...slot.crop });
  const [previewSource, setPreviewSource] = useState<HTMLImageElement | HTMLCanvasElement>(slot.source);
  const [pendingObjectUrl, setPendingObjectUrl] = useState<string | undefined>(undefined);
  const [pendingFileName, setPendingFileName] = useState<string | undefined>(slot.fileName);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; startY: number; baseOffsetX: number; baseOffsetY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    baseOffsetX: 0,
    baseOffsetY: 0,
  });

  // Clean up unsaved pending Object URL on unmount if user cancels
  const savedRef = useRef(false);
  useEffect(() => {
    return () => {
      if (!savedRef.current && pendingObjectUrl) {
        URL.revokeObjectURL(pendingObjectUrl);
      }
    };
  }, [pendingObjectUrl]);

  // Draw live 9:16 crop preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const boxW = 216;
    const boxH = 384;
    canvas.width = boxW;
    canvas.height = boxH;

    ctx.fillStyle = '#0A0A0A';
    ctx.fillRect(0, 0, boxW, boxH);

    const srcW =
      previewSource instanceof HTMLImageElement
        ? previewSource.naturalWidth || previewSource.width || 720
        : previewSource.width || 720;
    const srcH =
      previewSource instanceof HTMLImageElement
        ? previewSource.naturalHeight || previewSource.height || 1280
        : previewSource.height || 1280;

    const boxAspect = boxW / boxH;
    const srcAspect = srcW / srcH;

    let baseW: number;
    let baseH: number;
    if (srcAspect > boxAspect) {
      baseH = boxH;
      baseW = baseH * srcAspect;
    } else {
      baseW = boxW;
      baseH = baseW / srcAspect;
    }

    const drawW = baseW * crop.zoom;
    const drawH = baseH * crop.zoom;
    const maxOffX = Math.max(0, (drawW - boxW) / 2) + boxW * 0.25;
    const maxOffY = Math.max(0, (drawH - boxH) / 2) + boxH * 0.25;

    const dx = crop.offsetX * maxOffX;
    const dy = crop.offsetY * maxOffY;

    ctx.save();
    ctx.translate(boxW / 2, boxH / 2);
    ctx.drawImage(previewSource, -drawW / 2 + dx, -drawH / 2 + dy, drawW, drawH);
    ctx.restore();

    // Subtle rule-of-thirds alignment grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(boxW / 3, 0);
    ctx.lineTo(boxW / 3, boxH);
    ctx.moveTo((boxW * 2) / 3, 0);
    ctx.lineTo((boxW * 2) / 3, boxH);
    ctx.moveTo(0, boxH / 3);
    ctx.lineTo(boxW, boxH / 3);
    ctx.moveTo(0, (boxH * 2) / 3);
    ctx.lineTo(boxW, (boxH * 2) / 3);
    ctx.stroke();
  }, [previewSource, crop]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const { img, objectUrl } = await loadImageFile(file);
      if (pendingObjectUrl) {
        URL.revokeObjectURL(pendingObjectUrl);
      }
      setPreviewSource(img);
      setPendingObjectUrl(objectUrl);
      setPendingFileName(file.name);
      setCrop({ ...DEFAULT_SLOT_CROP });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat foto.');
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseOffsetX: crop.offsetX,
      baseOffsetY: crop.offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = (e.clientX - dragStateRef.current.startX) / 140;
    const dy = (e.clientY - dragStateRef.current.startY) / 220;
    setCrop((prev) => ({
      ...prev,
      offsetX: Math.max(-1, Math.min(1, dragStateRef.current.baseOffsetX + dx)),
      offsetY: Math.max(-1, Math.min(1, dragStateRef.current.baseOffsetY + dy)),
    }));
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
  };

  const handleConfirmSave = () => {
    savedRef.current = true;
    onSave(slot.slotIndex, {
      crop,
      newSource: previewSource instanceof HTMLImageElement && pendingObjectUrl ? previewSource : undefined,
      newObjectUrl: pendingObjectUrl,
      newFileName: pendingFileName,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Atur Foto Slot ${slot.slotIndex + 1}`}
    >
      <div className="w-full max-w-md rounded-t-3xl border-t border-white/[0.1] bg-[#141414] px-4 pb-6 pt-3 shadow-2xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20" aria-hidden="true" />

        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#F5F5F5]">
              Atur Foto Slot {slot.slotIndex + 1}
            </h3>
            <p className="text-xs text-[#9CA3AF]">
              Geser langsung pada foto untuk memposisikan wajah atau subjek.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel slot"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F5F5F5]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive 9:16 Drag Crop Frame */}
        <div className="flex flex-col items-center">
          <div className="relative overflow-hidden rounded-2xl border-2 border-[#D4FF38]/70 bg-[#0A0A0A]">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="h-[270px] w-[152px] cursor-grab touch-none active:cursor-grabbing"
              aria-label="Area geser posisi foto 9:16"
            />
          </div>

          {pendingFileName && (
            <p className="mt-2 max-w-[260px] truncate text-[11px] text-[#9CA3AF]">
              File: {pendingFileName}
            </p>
          )}
        </div>

        {/* Sliders: Zoom & X/Y fine tuning */}
        <div className="mt-4 space-y-3 rounded-2xl border border-white/[0.08] bg-[#0A0A0A]/60 p-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="slot-zoom-range" className="font-medium text-[#F5F5F5]">
                Zoom
              </label>
              <span className="font-mono text-[#D4FF38] tabular-nums">{crop.zoom.toFixed(2)}x</span>
            </div>
            <input
              id="slot-zoom-range"
              type="range"
              min={1}
              max={2.6}
              step={0.02}
              value={crop.zoom}
              onChange={(e) => setCrop((p) => ({ ...p, zoom: Number(e.target.value) }))}
              className="lime-range w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <label htmlFor="slot-x-range" className="text-[#9CA3AF]">
                  Posisi X
                </label>
                <span className="font-mono text-[#F5F5F5] tabular-nums">
                  {Math.round(crop.offsetX * 100)}%
                </span>
              </div>
              <input
                id="slot-x-range"
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={crop.offsetX}
                onChange={(e) => setCrop((p) => ({ ...p, offsetX: Number(e.target.value) }))}
                className="lime-range w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <label htmlFor="slot-y-range" className="text-[#9CA3AF]">
                  Posisi Y
                </label>
                <span className="font-mono text-[#F5F5F5] tabular-nums">
                  {Math.round(crop.offsetY * 100)}%
                </span>
              </div>
              <input
                id="slot-y-range"
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={crop.offsetY}
                onChange={(e) => setCrop((p) => ({ ...p, offsetY: Number(e.target.value) }))}
                className="lime-range w-full"
              />
            </div>
          </div>
        </div>

        {errorMsg && (
          <p className="mt-2.5 text-xs font-medium text-red-400" role="alert">
            {errorMsg}
          </p>
        )}

        {/* Hidden native file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Pilih file foto dari galeri"
        />

        {/* Action buttons */}
        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCrop({ ...DEFAULT_SLOT_CROP })}
            aria-label="Reset posisi foto"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0A0A0A] text-[#9CA3AF] hover:text-[#F5F5F5]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#0A0A0A] px-3 text-xs font-semibold text-[#F5F5F5] hover:border-[#D4FF38]/50"
          >
            <ImagePlus className="h-4 w-4 text-[#D4FF38]" aria-hidden="true" />
            <span>Pilih Foto</span>
          </button>

          <button
            type="button"
            onClick={handleConfirmSave}
            className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl bg-[#D4FF38] px-4 text-xs font-bold text-[#0A0A0A] active:scale-[0.98]"
          >
            Simpan
          </button>
        </div>
      </div>
    </div>
  );
}
