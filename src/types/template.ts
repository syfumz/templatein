export type TemplateCategory = 'Jedag-Jedug' | 'Estetik' | 'Import Saya';

export type BackgroundMode = 'cover' | 'blur-fill';

export type TransitionType = 'cut' | 'flash' | 'fade';

export type EasingType = 'linear' | 'easeOutCubic' | 'easeInOutQuad' | 'bounceOut';

export interface Keyframe {
  /** Time relative to clip start (in seconds) */
  time: number;
  /** Horizontal offset normalized (-1 to 1 relative to canvas width, 0 = center) */
  x: number;
  /** Vertical offset normalized (-1 to 1 relative to canvas height, 0 = center) */
  y: number;
  /** Uniform scale multiplier (1 = base fit) */
  scale: number;
  /** Rotation in degrees */
  rotation: number;
  /** Opacity from 0 to 1 */
  opacity: number;
  /** Blur radius in px (at 1080p reference width) */
  blur: number;
  /** Camera shake amplitude (0 to 1) */
  shakeIntensity: number;
  /** White flash overlay opacity (0 to 1) */
  flashOpacity: number;
  /** Easing function to interpolate FROM this keyframe TO the next */
  easing: EasingType;
}

export interface TemplateClip {
  /** 0-based index of the photo slot used by this clip */
  slotIndex: number;
  /** Clip start timestamp in seconds */
  startTime: number;
  /** Clip end timestamp in seconds */
  endTime: number;
  /** Transition style on clip entry */
  transitionIn: TransitionType;
  /** Ordered list of keyframes within [0, endTime - startTime] */
  keyframes: Keyframe[];
}

export interface VideoTemplate {
  id: string;
  title: string;
  category: TemplateCategory;
  tags: string[];
  /** Total duration in seconds */
  duration: number;
  /** Tempo in beats per minute for synthesized beat & rhythm */
  bpm: number;
  /** Reference width (e.g. 1080) */
  width: number;
  /** Reference height (e.g. 1920) */
  height: number;
  backgroundMode: BackgroundMode;
  slotsCount: number;
  clips: TemplateClip[];
  /** Optional accent color used for procedural thumbnail styling */
  accentColor?: string;
  /** Optional metadata for user-imported templates */
  importedFrom?: 'xml' | 'json';
  importedAt?: number;
}

export interface SlotCrop {
  /** Normalized pan offset X (-1 to 1) */
  offsetX: number;
  /** Normalized pan offset Y (-1 to 1) */
  offsetY: number;
  /** Zoom multiplier (1 to 3) */
  zoom: number;
}

export interface SlotMedia {
  slotIndex: number;
  /** Image element or canvas ready to draw */
  source: HTMLImageElement | HTMLCanvasElement;
  /** Object URL to revoke on replacement/cleanup (only for user-uploaded files) */
  objectUrl?: string;
  /** True if user uploaded a custom photo */
  isCustom: boolean;
  fileName?: string;
  crop: SlotCrop;
}

export interface ImportSummary {
  template: VideoTemplate;
  detectedSlots: number;
  duration: number;
  dimensions: string;
  skippedEffects: string[];
  warnings: string[];
}

export type ExportResolutionId = '720p' | '1080p';
export type ExportFps = 30 | 60;

export interface ExportProgress {
  phase: 'preparing' | 'rendering-audio' | 'encoding-frames' | 'finalizing' | 'done' | 'error' | 'canceled';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  message: string;
}

export interface ExportResult {
  blob: Blob;
  url: string;
  filename: string;
  mimeType: string;
  formatLabel: string;
  usedFallback: boolean;
}
