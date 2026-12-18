import type { SlotMedia, TemplateClip, VideoTemplate } from '../types/template';
import { deterministicShakeOffset, interpolateKeyframes } from '../utils/easing';

export interface RenderOptions {
  /** Whether to draw subtle beat vignette & frame polish */
  enableVignette?: boolean;
  /** Optional scale factor for blur radius relative to 1080p reference */
  referenceWidth?: number;
}

function getSourceDimensions(source: HTMLImageElement | HTMLCanvasElement): { w: number; h: number } {
  if (source instanceof HTMLImageElement) {
    return {
      w: source.naturalWidth || source.width || 720,
      h: source.naturalHeight || source.height || 1280,
    };
  }
  return {
    w: source.width || 720,
    h: source.height || 1280,
  };
}

/**
 * Draws an image/canvas into a target box with cover-fit plus user crop (zoom, offsetX, offsetY).
 */
function drawSlotImageFitted(
  ctx: CanvasRenderingContext2D,
  slot: SlotMedia,
  boxWidth: number,
  boxHeight: number,
  extraScale: number
): void {
  const { w: srcW, h: srcH } = getSourceDimensions(slot.source);
  if (srcW <= 0 || srcH <= 0) return;

  const boxAspect = boxWidth / boxHeight;
  const srcAspect = srcW / srcH;

  let baseW: number;
  let baseH: number;
  if (srcAspect > boxAspect) {
    baseH = boxHeight;
    baseW = baseH * srcAspect;
  } else {
    baseW = boxWidth;
    baseH = baseW / srcAspect;
  }

  const totalZoom = Math.max(0.5, slot.crop.zoom) * extraScale;
  const drawW = baseW * totalZoom;
  const drawH = baseH * totalZoom;

  const maxOffsetX = Math.max(0, (drawW - boxWidth) / 2) + boxWidth * 0.25;
  const maxOffsetY = Math.max(0, (drawH - boxHeight) / 2) + boxHeight * 0.25;

  const dx = slot.crop.offsetX * maxOffsetX;
  const dy = slot.crop.offsetY * maxOffsetY;

  ctx.drawImage(slot.source, -drawW / 2 + dx, -drawH / 2 + dy, drawW, drawH);
}

export function findActiveClip(
  template: VideoTemplate,
  time: number
): { clip: TemplateClip; prevClip: TemplateClip | null; clipIndex: number } | null {
  if (template.clips.length === 0) return null;

  const clampedTime = Math.max(0, Math.min(template.duration, time));
  for (let i = 0; i < template.clips.length; i++) {
    const clip = template.clips[i];
    const isLast = i === template.clips.length - 1;
    if (clampedTime >= clip.startTime && (clampedTime < clip.endTime || (isLast && clampedTime <= clip.endTime + 0.001))) {
      return {
        clip,
        prevClip: i > 0 ? template.clips[i - 1] : null,
        clipIndex: i,
      };
    }
  }

  const lastIdx = template.clips.length - 1;
  return {
    clip: template.clips[lastIdx],
    prevClip: lastIdx > 0 ? template.clips[lastIdx - 1] : null,
    clipIndex: lastIdx,
  };
}

/**
 * Deterministically renders the exact video frame at timestamp `time` (seconds)
 * onto the provided 2D canvas context. Used identically by both real-time preview and offline exporter.
 */
export function renderFrameAtTime(
  ctx: CanvasRenderingContext2D,
  template: VideoTemplate,
  time: number,
  slots: SlotMedia[],
  width: number,
  height: number,
  options: RenderOptions = {}
): void {
  const refWidth = options.referenceWidth ?? template.width ?? 1080;
  const resRatio = width / refWidth;

  // Clear canvas
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.fillStyle = '#070709';
  ctx.fillRect(0, 0, width, height);

  const match = findActiveClip(template, time);
  if (!match) {
    ctx.restore();
    return;
  }

  const { clip, prevClip } = match;
  const localTime = Math.max(0, time - clip.startTime);
  const state = interpolateKeyframes(clip.keyframes, localTime);

  const safeSlotIndex = ((clip.slotIndex % Math.max(1, slots.length)) + slots.length) % Math.max(1, slots.length);
  const slot = slots[safeSlotIndex];

  if (!slot) {
    ctx.restore();
    return;
  }

  // Optional smooth crossfade from previous clip during fade transitionIn
  if (clip.transitionIn === 'fade' && prevClip && localTime < 0.45) {
    const prevSlotIdx = ((prevClip.slotIndex % slots.length) + slots.length) % slots.length;
    const prevSlot = slots[prevSlotIdx];
    if (prevSlot) {
      const prevLocal = Math.max(0, prevClip.endTime - prevClip.startTime);
      const prevState = interpolateKeyframes(prevClip.keyframes, prevLocal);
      drawClipLayer(ctx, template, prevSlot, prevState, width, height, resRatio, 1 - state.opacity * 0.85, time);
    }
  }

  // Draw active clip layer
  drawClipLayer(ctx, template, slot, state, width, height, resRatio, state.opacity, time);

  // White flash overlay (Beat Drop / Retro Flash)
  if (state.flashOpacity > 0.005) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.flashOpacity);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle dark cinematic edge vignette
  if (options.enableVignette !== false) {
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.35,
      width / 2,
      height / 2,
      height * 0.68
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function drawClipLayer(
  ctx: CanvasRenderingContext2D,
  template: VideoTemplate,
  slot: SlotMedia,
  state: ReturnType<typeof interpolateKeyframes>,
  width: number,
  height: number,
  resRatio: number,
  alphaOverride: number,
  globalTime: number
): void {
  const shake = deterministicShakeOffset(globalTime, state.shakeIntensity, width);

  // 1. Background blur-fill mode (draws blurred enlarged background behind 4:5/portrait foreground frame)
  if (template.backgroundMode === 'blur-fill') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alphaOverride * 0.92));
    const bgBlur = Math.max(12, Math.round(24 * resRatio));
    ctx.filter = `blur(${bgBlur}px) brightness(0.65)`;
    ctx.translate(width / 2 + shake.dx * 0.4, height / 2 + shake.dy * 0.4);
    drawSlotImageFitted(ctx, slot, width, height, 1.25);
    ctx.restore();

    // Soft dark scrim above & below center frame like mobile video editors
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 2. Foreground subject frame
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alphaOverride));

  const blurPx = state.blur * resRatio;
  if (blurPx > 0.25) {
    ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
  }

  const tx = width / 2 + state.x * width + shake.dx;
  const ty = height / 2 + state.y * height + shake.dy;
  const rotRad = ((state.rotation + shake.dRot) * Math.PI) / 180;

  ctx.translate(tx, ty);
  ctx.rotate(rotRad);

  if (template.backgroundMode === 'blur-fill') {
    // Draw clean centered portrait/4:5 window so top/bottom blurred backdrop shines
    const fgW = width * 0.94;
    const fgH = height * 0.72;
    const cornerR = Math.round(width * 0.025);
    ctx.beginPath();
    ctx.roundRect((-fgW / 2) * state.scale, (-fgH / 2) * state.scale, fgW * state.scale, fgH * state.scale, cornerR);
    ctx.clip();
    drawSlotImageFitted(ctx, slot, fgW, fgH, state.scale);
  } else {
    drawSlotImageFitted(ctx, slot, width, height, state.scale);
  }

  ctx.restore();
}
