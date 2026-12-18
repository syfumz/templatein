import { useEffect, useMemo, useRef } from 'react';
import { Image as ImageIcon, Trash2, Volume2, VolumeX } from 'lucide-react';
import { renderFrameAtTime } from '../engine/renderer';
import type { VideoTemplate } from '../types/template';
import { createDefaultSlots } from '../utils/defaultAssets';
import { formatShortDuration } from '../utils/easing';

interface TemplateCardProps {
  template: VideoTemplate;
  isAudioPreviewing: boolean;
  onToggleAudio: (template: VideoTemplate) => void;
  onSelect: (template: VideoTemplate) => void;
  onDeleteImported?: (id: string) => void;
}

export function TemplateCard({
  template,
  isAudioPreviewing,
  onToggleAudio,
  onSelect,
  onDeleteImported,
}: TemplateCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seedOffset = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < template.id.length; i++) {
      sum += template.id.charCodeAt(i);
    }
    return sum % 5;
  }, [template.id]);

  const defaultSlots = useMemo(
    () => createDefaultSlots(template.slotsCount, seedOffset),
    [template.slotsCount, seedOffset]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const w = 270;
    const h = 480;
    canvas.width = w;
    canvas.height = h;

    // Render crisp representative keyframe at rest, or animate smoothly when audio previewing
    if (!isAudioPreviewing) {
      const midClip = template.clips[Math.min(1, template.clips.length - 1)];
      const previewTime = midClip
        ? midClip.startTime + Math.min(0.45, (midClip.endTime - midClip.startTime) * 0.35)
        : Math.min(template.duration * 0.15, 0.5);
      renderFrameAtTime(ctx, template, previewTime, defaultSlots, w, h);
      return;
    }

    let rafId = 0;
    const startPerf = performance.now();
    const tick = (now: number) => {
      const elapsed = ((now - startPerf) / 1000) % template.duration;
      renderFrameAtTime(ctx, template, elapsed, defaultSlots, w, h);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [template, defaultSlots, isAudioPreviewing]);

  return (
    <div className="group flex flex-col gap-2">
      <div className="relative aspect-[9/15] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141414]">
        <button
          type="button"
          onClick={() => onSelect(template)}
          aria-label={`Buka template ${template.title}`}
          className="block h-full w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38]"
        >
          <canvas
            ref={canvasRef}
            data-testid={`template-card-canvas-${template.id}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
        </button>

        {/* Top-left slot count badge */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[11px] font-semibold text-[#F5F5F5] backdrop-blur-sm tabular-nums">
          <ImageIcon className="h-3.5 w-3.5 text-[#D4FF38]" aria-hidden="true" />
          <span>{template.slotsCount}</span>
        </div>

        {/* Top-right duration badge */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-lg bg-black/65 px-2 py-1 font-mono text-[11px] font-semibold text-[#F5F5F5] backdrop-blur-sm tabular-nums">
          {formatShortDuration(template.duration)}
        </div>

        {/* Optional delete button for user-imported templates */}
        {template.category === 'Import Saya' && onDeleteImported && (
          <button
            type="button"
            onClick={() => onDeleteImported(template.id)}
            aria-label={`Hapus template ${template.title}`}
            className="absolute bottom-2.5 left-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-[#9CA3AF] backdrop-blur-sm transition-colors hover:bg-red-500/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {/* Bottom-right mute/unmute audio preview button */}
        <button
          type="button"
          onClick={() => onToggleAudio(template)}
          aria-label={isAudioPreviewing ? `Bisukan preview ${template.title}` : `Dengar beat ${template.title}`}
          className={`absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38] ${
            isAudioPreviewing
              ? 'bg-[#D4FF38] text-[#0A0A0A]'
              : 'bg-black/70 text-[#F5F5F5] hover:bg-black/90'
          }`}
        >
          {isAudioPreviewing ? (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={() => onSelect(template)}
        className="truncate px-0.5 text-left text-sm font-semibold text-[#F5F5F5] transition-colors hover:text-[#D4FF38] focus-visible:outline-none"
      >
        {template.title}
      </button>
    </div>
  );
}
