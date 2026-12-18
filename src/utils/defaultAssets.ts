import type { SlotCrop, SlotMedia } from '../types/template';

const SLOT_PALETTES = [
  { bg1: '#181C12', bg2: '#3B4D17', accent: '#D4FF38', glow: 'rgba(212, 255, 56, 0.36)', tag: 'POTRET UTAMA' },
  { bg1: '#141726', bg2: '#2B3561', accent: '#9DB2FF', glow: 'rgba(157, 178, 255, 0.32)', tag: 'MOMEN BEAT' },
  { bg1: '#23141B', bg2: '#54233B', accent: '#FF8FC3', glow: 'rgba(255, 143, 195, 0.32)', tag: 'HIGHLIGHT' },
  { bg1: '#12211D', bg2: '#1F4D42', accent: '#6EE7B7', glow: 'rgba(110, 231, 183, 0.32)', tag: 'TRANSISI' },
  { bg1: '#241B12', bg2: '#5A3E1B', accent: '#FCD34D', glow: 'rgba(252, 211, 77, 0.32)', tag: 'FINALE' },
];

/**
 * Generates an aesthetic vertical 9:16 procedural canvas artwork for a default photo slot,
 * avoiding any external image URL dependencies.
 */
export function generateDefaultSlotCanvas(slotIndex: number, width = 720, height = 1280): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const palette = SLOT_PALETTES[slotIndex % SLOT_PALETTES.length];

  // Rich base linear gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(0.55, palette.bg2);
  grad.addColorStop(1, '#09090B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft radial light orb
  const radial = ctx.createRadialGradient(
    width * (0.35 + ((slotIndex % 3) * 0.15)),
    height * 0.32,
    width * 0.05,
    width * 0.5,
    height * 0.4,
    width * 0.78
  );
  radial.addColorStop(0, palette.glow);
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid texture
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  const step = Math.round(width / 9);
  for (let x = step; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = step; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Geometric portrait frame silhouette
  const cx = width / 2;
  const cy = height * 0.44;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy - width * 0.14, width * 0.12, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(cx - width * 0.22, cy + width * 0.03, width * 0.44, width * 0.32, width * 0.14);
  ctx.stroke();
  ctx.restore();

  // Diagonal light ribbon
  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate((-18 * Math.PI) / 180);
  const ribbonGrad = ctx.createLinearGradient(-width, -40, width, 40);
  ribbonGrad.addColorStop(0, 'rgba(255,255,255,0)');
  ribbonGrad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
  ribbonGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(-width, -60, width * 2, 120);
  ctx.restore();

  // Editorial label "Foto N"
  const label = `Foto ${slotIndex + 1}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = palette.accent;
  ctx.font = `600 ${Math.round(width * 0.032)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(palette.tag, cx, height * 0.72);

  ctx.fillStyle = '#F5F5F5';
  ctx.font = `800 ${Math.round(width * 0.115)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(label, cx, height * 0.79);

  ctx.fillStyle = 'rgba(245, 245, 245, 0.58)';
  ctx.font = `500 ${Math.round(width * 0.034)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('Ketuk slot untuk ganti foto', cx, height * 0.85);

  // Corner registration marks
  const m = Math.round(width * 0.07);
  const l = Math.round(width * 0.045);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m, m + l);
  ctx.lineTo(m, m);
  ctx.lineTo(m + l, m);
  ctx.moveTo(width - m - l, m);
  ctx.lineTo(width - m, m);
  ctx.lineTo(width - m, m + l);
  ctx.moveTo(m, height - m - l);
  ctx.lineTo(m, height - m);
  ctx.lineTo(m + l, height - m);
  ctx.moveTo(width - m - l, height - m);
  ctx.lineTo(width - m, height - m);
  ctx.lineTo(width - m, height - m - l);
  ctx.stroke();

  return canvas;
}

export const DEFAULT_SLOT_CROP: SlotCrop = {
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
};

export function createDefaultSlots(slotsCount: number, seedOffset = 0): SlotMedia[] {
  const count = Math.max(1, slotsCount);
  const result: SlotMedia[] = [];
  for (let i = 0; i < count; i++) {
    result.push({
      slotIndex: i,
      source: generateDefaultSlotCanvas(i + seedOffset),
      isCustom: false,
      crop: { ...DEFAULT_SLOT_CROP },
    });
  }
  return result;
}

export function loadImageFile(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gagal membaca file gambar. Pastikan format JPG, PNG, atau WebP valid.'));
    };
    img.src = objectUrl;
  });
}

export function revokeSlotMediaList(slots: SlotMedia[]): void {
  for (const slot of slots) {
    if (slot.objectUrl) {
      URL.revokeObjectURL(slot.objectUrl);
    }
  }
}
