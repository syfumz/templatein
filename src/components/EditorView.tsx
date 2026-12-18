import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Music, Pause, Pencil, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { APP_CONFIG } from '../config';
import { TimelineAudioController, synthesizeBeatAudioBuffer } from '../engine/audioEngine';
import { findActiveClip, renderFrameAtTime } from '../engine/renderer';
import type { SlotCrop, SlotMedia, VideoTemplate } from '../types/template';
import { createDefaultSlots, revokeSlotMediaList } from '../utils/defaultAssets';
import { formatTimecode } from '../utils/easing';
import { ExportModal } from './ExportModal';
import { SlotCropModal } from './SlotCropModal';

interface EditorViewProps {
  template: VideoTemplate;
  onBack: () => void;
}

export function EditorView({ template, onBack }: EditorViewProps) {
  const [slots, setSlots] = useState<SlotMedia[]>(() => createDefaultSlots(template.slotsCount));
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number>(0);
  const [editingSlotIndex, setEditingSlotIndex] = useState<number | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);

  const [customAudioBuffer, setCustomAudioBuffer] = useState<AudioBuffer | null>(null);
  const [customAudioName, setCustomAudioName] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioControllerRef = useRef<TimelineAudioController | null>(null);
  const slotsRef = useRef<SlotMedia[]>(slots);
  slotsRef.current = slots;

  const currentTimeRef = useRef(0);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  // Compute adaptive preview canvas resolution (~0.52x) for 60fps mobile smoothness
  const previewDims = useMemo(() => {
    const w = Math.max(320, Math.round((template.width || 1080) * APP_CONFIG.previewScale));
    const h = Math.max(568, Math.round((template.height || 1920) * APP_CONFIG.previewScale));
    return { w, h };
  }, [template.width, template.height]);

  // Reset slots when template changes & clean up previous Object URLs
  useEffect(() => {
    const fresh = createDefaultSlots(template.slotsCount);
    setSlots((prev) => {
      revokeSlotMediaList(prev);
      return fresh;
    });
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setSelectedSlotIndex(0);
    setCustomAudioBuffer(null);
    setCustomAudioName(null);
  }, [template.id, template.slotsCount]);

  // Cleanup all slot URLs on unmount
  useEffect(() => {
    return () => {
      revokeSlotMediaList(slotsRef.current);
    };
  }, []);

  // Initialize Web Audio controller & synthesized BPM beat buffer
  useEffect(() => {
    let cancelled = false;
    const ctrl = new TimelineAudioController();
    ctrl.setDuration(template.duration);
    ctrl.setMuted(isMuted);
    audioControllerRef.current = ctrl;

    synthesizeBeatAudioBuffer(template.bpm, template.duration)
      .then((buf) => {
        if (cancelled) return;
        ctrl.setBuffer(buf);
        if (isPlayingRef.current) {
          ctrl.play(currentTimeRef.current).catch(() => {});
        }
      })
      .catch(() => {
        // Fallback monotonic timer continues seamlessly
      });

    return () => {
      cancelled = true;
      ctrl.dispose();
      audioControllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template.id, template.bpm, template.duration]);

  // Sync mute state
  useEffect(() => {
    audioControllerRef.current?.setMuted(isMuted);
  }, [isMuted]);

  // Sync custom uploaded audio buffer
  useEffect(() => {
    if (!audioControllerRef.current) return;
    if (customAudioBuffer) {
      audioControllerRef.current.setBuffer(customAudioBuffer);
    }
  }, [customAudioBuffer]);

  // Render single deterministic frame helper
  const drawFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      renderFrameAtTime(ctx, template, t, slotsRef.current, previewDims.w, previewDims.h, {
        referenceWidth: template.width || 1080,
      });
    },
    [template, previewDims]
  );

  // Main requestAnimationFrame loop synced to audio clock
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = previewDims.w;
      canvas.height = previewDims.h;
    }

    drawFrame(currentTimeRef.current);

    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      if (isPlayingRef.current) {
        const ctrl = audioControllerRef.current;
        const t = ctrl ? ctrl.getCurrentTime() : (currentTimeRef.current + 1 / 60) % template.duration;
        currentTimeRef.current = t;
        drawFrame(t);

        // Throttle React UI timecode / active slot updates to ~15Hz
        if (now - lastUiSync > 66) {
          lastUiSync = now;
          setCurrentTime(t);
          const match = findActiveClip(template, t);
          if (match) {
            setSelectedSlotIndex(match.clip.slotIndex);
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [template, previewDims, drawFrame]);

  // Redraw immediately when slots or pause state changes
  useEffect(() => {
    drawFrame(currentTimeRef.current);
  }, [slots, drawFrame]);

  const togglePlay = async () => {
    const ctrl = audioControllerRef.current;
    if (isPlaying) {
      const pausedAt = ctrl ? ctrl.pause() : currentTimeRef.current;
      currentTimeRef.current = pausedAt;
      setCurrentTime(pausedAt);
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      if (ctrl) {
        await ctrl.play(currentTimeRef.current).catch(() => {});
      }
    }
  };

  const handleScrub = (nextTime: number) => {
    const clamped = Math.max(0, Math.min(template.duration, nextTime));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    audioControllerRef.current?.seek(clamped);
    drawFrame(clamped);
    const match = findActiveClip(template, clamped);
    if (match) {
      setSelectedSlotIndex(match.clip.slotIndex);
    }
  };

  const handleOpenSlotEditor = (slotIdx: number) => {
    if (isPlaying) {
      const pausedAt = audioControllerRef.current?.pause() ?? currentTimeRef.current;
      currentTimeRef.current = pausedAt;
      setCurrentTime(pausedAt);
      setIsPlaying(false);
    }
    // Jump preview to the first clip using this slot so user sees context
    const clipForSlot = template.clips.find((c) => c.slotIndex === slotIdx);
    if (clipForSlot) {
      handleScrub(clipForSlot.startTime + 0.15);
    }
    setSelectedSlotIndex(slotIdx);
    setEditingSlotIndex(slotIdx);
  };

  const handleSaveSlot = (
    slotIndex: number,
    updated: {
      crop: SlotCrop;
      newSource?: HTMLImageElement;
      newObjectUrl?: string;
      newFileName?: string;
    }
  ) => {
    setSlots((prev) =>
      prev.map((item) => {
        if (item.slotIndex !== slotIndex) return item;
        if (updated.newObjectUrl && item.objectUrl && item.objectUrl !== updated.newObjectUrl) {
          URL.revokeObjectURL(item.objectUrl);
        }
        return {
          ...item,
          crop: updated.crop,
          source: updated.newSource ?? item.source,
          objectUrl: updated.newObjectUrl ?? item.objectUrl,
          isCustom: updated.newSource ? true : item.isCustom,
          fileName: updated.newFileName ?? item.fileName,
        };
      })
    );
    setEditingSlotIndex(null);
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioError(null);
    try {
      const ctrl = audioControllerRef.current ?? new TimelineAudioController();
      audioControllerRef.current = ctrl;
      const decoded = await ctrl.decodeAudioFile(file);
      setCustomAudioBuffer(decoded);
      setCustomAudioName(file.name);
      ctrl.setBuffer(decoded);
      if (isMuted) setIsMuted(false);
    } catch {
      setAudioError('Format audio tidak didukung atau file rusak.');
    }
    e.target.value = '';
  };

  const handleResetDefaultAudio = async () => {
    setCustomAudioBuffer(null);
    setCustomAudioName(null);
    setAudioError(null);
    if (audioControllerRef.current) {
      const buf = await synthesizeBeatAudioBuffer(template.bpm, template.duration);
      audioControllerRef.current.setBuffer(buf);
    }
  };

  const progressPct = template.duration > 0 ? Math.min(100, (currentTime / template.duration) * 100) : 0;

  return (
    <div className="flex min-h-dvh flex-col bg-[#0A0A0A]" data-state={isPlaying ? 'playing' : 'paused'}>
      {/* Top Editor Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0A0A0A]/90 px-3 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali ke beranda"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#F5F5F5] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-[#F5F5F5]">
          {template.title}
        </h1>

        <button
          type="button"
          onClick={() => {
            if (isPlaying) {
              const pausedAt = audioControllerRef.current?.pause() ?? currentTimeRef.current;
              currentTimeRef.current = pausedAt;
              setCurrentTime(pausedAt);
              setIsPlaying(false);
            }
            setShowExportModal(true);
          }}
          className="flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#D4FF38] px-4 text-xs font-bold text-[#0A0A0A] transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          Export
        </button>
      </header>

      {/* Main Preview Canvas Area */}
      <main className="flex flex-1 flex-col items-center justify-between px-4 pb-5 pt-3">
        <div className="flex w-full flex-1 items-center justify-center">
          <div className="relative aspect-[9/16] h-[min(56dvh,490px)] max-w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141414] shadow-2xl">
            <canvas
              ref={canvasRef}
              data-testid="editor-canvas"
              onClick={togglePlay}
              className="h-full w-full cursor-pointer object-contain"
            />
          </div>
        </div>

        {/* Interactive Timeline Scrubber */}
        <div className="mt-3 w-full">
          <div className="relative flex h-6 items-center">
            <div className="pointer-events-none h-1 w-full overflow-hidden rounded-full bg-white/[0.14]">
              <div
                className="h-full bg-[#D4FF38]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={template.duration}
              step={0.02}
              value={currentTime}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label="Timeline video"
              className="lime-range absolute inset-0 h-full w-full opacity-0"
            />
          </div>

          {/* Playback Controls Row */}
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-medium text-[#F5F5F5] tabular-nums">
              {formatTimecode(currentTime)}{' '}
              <span className="text-[#9CA3AF]">· {formatTimecode(template.duration)}</span>
            </span>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Jeda preview' : 'Putar preview'}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#F5F5F5] transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38]"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              )}
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#F5F5F5] transition-colors hover:bg-white/[0.08]"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 text-[#9CA3AF]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#141414] px-2.5 text-[11px] font-semibold text-[#F5F5F5] hover:border-[#D4FF38]/60"
              >
                <Music className="h-3.5 w-3.5 text-[#D4FF38]" aria-hidden="true" />
                <span className="whitespace-nowrap">Ganti Audio</span>
              </button>
            </div>
          </div>

          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a"
            onChange={handleAudioUpload}
            className="hidden"
            aria-label="Unggah musik lokal"
          />

          {/* Custom audio indicator or error */}
          {customAudioName && (
            <div className="mt-1.5 flex items-center justify-center gap-2 text-[11px] text-[#D4FF38]">
              <span className="max-w-[230px] truncate">Audio: {customAudioName}</span>
              <button
                type="button"
                onClick={handleResetDefaultAudio}
                aria-label="Kembalikan audio bawaan"
                className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-[#F5F5F5]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          )}

          {audioError && (
            <p className="mt-1 text-center text-[11px] text-red-400" role="alert">
              {audioError}
            </p>
          )}

          {/* Subtle HD export disclaimer */}
          <p className="mt-2 text-center text-[11px] text-[#9CA3AF]">
            Preview bisa terlihat kurang tajam dibanding hasil export HD
          </p>

          {/* Horizontal Numbered Slot Strip */}
          <div
            className="no-scrollbar mt-3 flex items-center gap-2.5 overflow-x-auto pb-1"
            aria-label="Daftar slot foto"
          >
            {slots.map((slot) => {
              const isActive = slot.slotIndex === selectedSlotIndex;
              return (
                <SlotThumbnailButton
                  key={slot.slotIndex}
                  slot={slot}
                  isActive={isActive}
                  onClick={() => handleOpenSlotEditor(slot.slotIndex)}
                />
              );
            })}
          </div>
        </div>
      </main>

      {/* Bottom Sheet Crop & Photo Picker */}
      {editingSlotIndex !== null && slots[editingSlotIndex] && (
        <SlotCropModal
          slot={slots[editingSlotIndex]}
          onClose={() => setEditingSlotIndex(null)}
          onSave={handleSaveSlot}
        />
      )}

      {/* Video Export Modal */}
      {showExportModal && (
        <ExportModal
          template={template}
          slots={slots}
          customAudioBuffer={customAudioBuffer}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}

interface SlotThumbnailButtonProps {
  slot: SlotMedia;
  isActive: boolean;
  onClick: () => void;
}

function SlotThumbnailButton({ slot, isActive, onClick }: SlotThumbnailButtonProps) {
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = thumbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 96;
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);

    const src = slot.source;
    const sw = src instanceof HTMLImageElement ? src.naturalWidth || src.width : src.width;
    const sh = src instanceof HTMLImageElement ? src.naturalHeight || src.height : src.height;
    if (sw > 0 && sh > 0) {
      const side = Math.min(sw, sh);
      const sx = (sw - side) / 2;
      // For default procedural cards, frame the upper-middle portrait glow cleanly without slicing bottom text
      const sy = slot.isCustom ? (sh - side) / 2 : Math.max(0, Math.round((sh - side) * 0.25));
      ctx.drawImage(src, sx, sy, side, side, 0, 0, size, size);
    }
  }, [slot.source, slot.isCustom]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Edit foto slot ${slot.slotIndex + 1}`}
      className={`relative h-[68px] w-[68px] shrink-0 cursor-pointer overflow-hidden rounded-xl bg-[#141414] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38] ${
        isActive ? 'border-2 border-[#D4FF38]' : 'border border-white/[0.12] opacity-85 hover:opacity-100'
      }`}
    >
      <canvas ref={thumbCanvasRef} className="h-full w-full object-cover" />
      <div className="absolute inset-0 bg-black/25" />

      {/* Slot number top-left */}
      <span className="absolute left-1.5 top-1 text-[11px] font-extrabold text-white drop-shadow tabular-nums">
        {slot.slotIndex + 1}
      </span>

      {/* Pencil badge center */}
      <span
        className={`absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-lg shadow-md ${
          isActive ? 'bg-[#D4FF38] text-[#0A0A0A]' : 'bg-black/60 text-white'
        }`}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </button>
  );
}
