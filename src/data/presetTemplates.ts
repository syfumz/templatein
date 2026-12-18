import type { Keyframe, TemplateClip, VideoTemplate } from '../types/template';

function kf(
  time: number,
  overrides: Partial<Omit<Keyframe, 'time'>> = {}
): Keyframe {
  return {
    time,
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    blur: 0,
    shakeIntensity: 0,
    flashOpacity: 0,
    easing: 'easeOutCubic',
    ...overrides,
  };
}

/**
 * Helper to generate beat-synced jedag-jedug clips with bounce, shake, and flash.
 */
function buildBeatDropClips(): TemplateClip[] {
  // 128 BPM => 1 beat = 0.46875s. 12s total across 3 slots (6 clips, 2s each)
  const segments = [
    { slotIndex: 0, startTime: 0, endTime: 2.0, dir: 1 },
    { slotIndex: 1, startTime: 2.0, endTime: 4.0, dir: -1 },
    { slotIndex: 2, startTime: 4.0, endTime: 6.0, dir: 1 },
    { slotIndex: 0, startTime: 6.0, endTime: 8.0, dir: -1 },
    { slotIndex: 1, startTime: 8.0, endTime: 10.0, dir: 1 },
    { slotIndex: 2, startTime: 10.0, endTime: 12.0, dir: -1 },
  ];

  return segments.map((seg, idx) => ({
    slotIndex: seg.slotIndex,
    startTime: seg.startTime,
    endTime: seg.endTime,
    transitionIn: idx === 0 ? 'cut' : 'flash',
    keyframes: [
      kf(0, {
        scale: 1.24,
        rotation: seg.dir * 3.5,
        shakeIntensity: 0.72,
        flashOpacity: idx === 0 ? 0.35 : 0.78,
        blur: 4,
        easing: 'bounceOut',
      }),
      kf(0.24, {
        scale: 1.03,
        rotation: seg.dir * -1.2,
        shakeIntensity: 0.28,
        flashOpacity: 0,
        blur: 0,
        easing: 'easeOutCubic',
      }),
      kf(0.95, {
        scale: 1.12,
        rotation: 0,
        shakeIntensity: 0.08,
        flashOpacity: 0,
        easing: 'easeOutCubic',
      }),
      kf(1.0, {
        scale: 1.2,
        rotation: seg.dir * -2.2,
        shakeIntensity: 0.52,
        flashOpacity: 0.42,
        easing: 'bounceOut',
      }),
      kf(1.35, {
        scale: 1.04,
        rotation: 0,
        shakeIntensity: 0.1,
        flashOpacity: 0,
        easing: 'easeInOutQuad',
      }),
      kf(2.0, {
        scale: 1.1,
        x: seg.dir * 0.025,
        rotation: seg.dir * 1.2,
        shakeIntensity: 0,
        flashOpacity: 0,
      }),
    ],
  }));
}

function buildEstetikSlowZoomClips(): TemplateClip[] {
  // 15s total, 3 slots, 5s each with blur-fill and silky slow zoom + crossfade
  const segments = [
    { slotIndex: 0, startTime: 0, endTime: 5.0, panX: -0.02, zoomStart: 1.02, zoomEnd: 1.16 },
    { slotIndex: 1, startTime: 5.0, endTime: 10.0, panX: 0.02, zoomStart: 1.14, zoomEnd: 1.03 },
    { slotIndex: 2, startTime: 10.0, endTime: 15.0, panX: 0, zoomStart: 1.02, zoomEnd: 1.18 },
  ];

  return segments.map((seg) => ({
    slotIndex: seg.slotIndex,
    startTime: seg.startTime,
    endTime: seg.endTime,
    transitionIn: 'fade',
    keyframes: [
      kf(0, {
        scale: seg.zoomStart,
        x: seg.panX,
        opacity: 0.15,
        blur: 6,
        easing: 'easeOutCubic',
      }),
      kf(0.65, {
        scale: seg.zoomStart + (seg.zoomEnd - seg.zoomStart) * 0.18,
        x: seg.panX * 0.7,
        opacity: 1,
        blur: 0,
        easing: 'easeInOutQuad',
      }),
      kf(4.4, {
        scale: seg.zoomEnd * 0.98,
        x: -seg.panX * 0.8,
        opacity: 1,
        blur: 0,
        easing: 'easeInOutQuad',
      }),
      kf(5.0, {
        scale: seg.zoomEnd,
        x: -seg.panX,
        opacity: 0.4,
        blur: 4,
      }),
    ],
  }));
}

function buildBeatCutCepatClips(): TemplateClip[] {
  // 10s total, 4 slots, fast 136 BPM cuts (~0.88s-1.25s per clip)
  const times = [0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.25, 7.5, 8.75, 10.0];
  const clips: TemplateClip[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const startTime = times[i];
    const endTime = times[i + 1];
    const dur = endTime - startTime;
    const dir = i % 2 === 0 ? 1 : -1;
    clips.push({
      slotIndex: i % 4,
      startTime,
      endTime,
      transitionIn: i % 3 === 0 ? 'flash' : 'cut',
      keyframes: [
        kf(0, {
          scale: 1.26,
          rotation: dir * 4.2,
          shakeIntensity: 0.55,
          flashOpacity: i % 3 === 0 ? 0.65 : 0.2,
          easing: 'bounceOut',
        }),
        kf(dur * 0.35, {
          scale: 1.04,
          rotation: dir * -1.4,
          shakeIntensity: 0.14,
          flashOpacity: 0,
          easing: 'easeOutCubic',
        }),
        kf(dur, {
          scale: 1.14,
          rotation: dir * 1.1,
          shakeIntensity: 0.05,
          flashOpacity: 0,
        }),
      ],
    });
  }
  return clips;
}

function buildRetroFlashPortraitClips(): TemplateClip[] {
  // 12s total, 2 slots, 110 BPM, 4 clips of 3s each with edge blur + opening light flash
  const segments = [
    { slotIndex: 0, startTime: 0, endTime: 3.0, rot: -1.5 },
    { slotIndex: 1, startTime: 3.0, endTime: 6.0, rot: 1.5 },
    { slotIndex: 0, startTime: 6.0, endTime: 9.0, rot: 1.2 },
    { slotIndex: 1, startTime: 9.0, endTime: 12.0, rot: -1.2 },
  ];

  return segments.map((seg) => ({
    slotIndex: seg.slotIndex,
    startTime: seg.startTime,
    endTime: seg.endTime,
    transitionIn: 'flash',
    keyframes: [
      kf(0, {
        scale: 1.18,
        rotation: seg.rot,
        blur: 14,
        flashOpacity: 0.85,
        shakeIntensity: 0.32,
        easing: 'easeOutCubic',
      }),
      kf(0.35, {
        scale: 1.05,
        rotation: seg.rot * 0.3,
        blur: 3,
        flashOpacity: 0.08,
        shakeIntensity: 0.05,
        easing: 'easeInOutQuad',
      }),
      kf(1.5, {
        scale: 1.09,
        rotation: 0,
        blur: 0,
        flashOpacity: 0,
        shakeIntensity: 0,
        easing: 'easeInOutQuad',
      }),
      kf(3.0, {
        scale: 1.16,
        rotation: -seg.rot * 0.6,
        blur: 4,
        flashOpacity: 0,
      }),
    ],
  }));
}

export const PRESET_TEMPLATES: VideoTemplate[] = [
  {
    id: 'preset-jedag-jedug-beat-drop',
    title: 'Jedag-Jedug Beat Drop',
    category: 'Jedag-Jedug',
    tags: ['jedag-jedug', 'beat drop', 'shake', 'flash', 'viral'],
    duration: 12,
    bpm: 128,
    width: 1080,
    height: 1920,
    backgroundMode: 'cover',
    slotsCount: 3,
    accentColor: '#D4FF38',
    clips: buildBeatDropClips(),
  },
  {
    id: 'preset-estetik-slow-zoom',
    title: 'Estetik Slow Zoom',
    category: 'Estetik',
    tags: ['estetik', 'slow zoom', 'blur', 'cinematic', 'galau'],
    duration: 15,
    bpm: 90,
    width: 1080,
    height: 1920,
    backgroundMode: 'blur-fill',
    slotsCount: 3,
    accentColor: '#9DB2FF',
    clips: buildEstetikSlowZoomClips(),
  },
  {
    id: 'preset-beat-cut-cepat',
    title: 'Beat Cut Cepat',
    category: 'Jedag-Jedug',
    tags: ['beat cut', 'cepat', 'transisi', 'pulse', 'rotasi'],
    duration: 10,
    bpm: 136,
    width: 1080,
    height: 1920,
    backgroundMode: 'cover',
    slotsCount: 4,
    accentColor: '#FF8FC3',
    clips: buildBeatCutCepatClips(),
  },
  {
    id: 'preset-retro-flash-portrait',
    title: 'Retro Flash Portrait',
    category: 'Estetik',
    tags: ['retro', 'flash', 'portrait', 'blur', 'soft'],
    duration: 12,
    bpm: 110,
    width: 1080,
    height: 1920,
    backgroundMode: 'blur-fill',
    slotsCount: 2,
    accentColor: '#FCD34D',
    clips: buildRetroFlashPortraitClips(),
  },
];
