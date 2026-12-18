import type { EasingType, ImportSummary, Keyframe, TemplateClip, VideoTemplate } from '../types/template';

function parseTuple(raw: string | null | undefined, fallback: number[]): number[] {
  if (!raw) return fallback;
  const parts = raw
    .split(/[,\s]+/)
    .map((n) => Number(n.trim()))
    .filter((n) => Number.isFinite(n));
  return parts.length > 0 ? parts : fallback;
}

function parseTimeMsOrSec(raw: string | null | undefined, fallbackSec: number): number {
  if (!raw) return fallbackSec;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallbackSec;
  // Alight Motion XML typically stores timestamps in milliseconds (e.g. 2500 = 2.5s)
  return num > 120 ? num / 1000 : num;
}

function normalizeEasing(raw?: string | null): EasingType {
  if (!raw) return 'easeOutCubic';
  const lower = raw.toLowerCase();
  if (lower.includes('linear')) return 'linear';
  if (lower.includes('bounce')) return 'bounceOut';
  if (lower.includes('inout')) return 'easeInOutQuad';
  return 'easeOutCubic';
}

function isMediaLayer(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'media' || tag === 'image') return true;
  if (tag === 'shape') {
    const fillType = (el.getAttribute('fillType') || '').toLowerCase();
    const sAttr = (el.getAttribute('s') || '').toLowerCase();
    const mediaAttr = el.getAttribute('media') || el.getAttribute('src');
    return fillType === 'media' || sAttr.includes('image') || Boolean(mediaAttr);
  }
  return false;
}

function extractPropertyKeyframes(
  layerEl: Element,
  propName: string,
  clipDuration: number
): Array<{ t: number; values: number[]; easing: EasingType }> {
  const results: Array<{ t: number; values: number[]; easing: EasingType }> = [];

  // Look for <property name="location"> or <location value="...">
  const directNodes = Array.from(layerEl.querySelectorAll(`transform > ${propName}, ${propName}`));
  for (const node of directNodes) {
    const kfs = Array.from(node.querySelectorAll('kf'));
    if (kfs.length > 0) {
      for (const kfNode of kfs) {
        const rawT = Number(kfNode.getAttribute('t') ?? '0');
        const t = rawT > 1 && clipDuration > 0 && rawT > clipDuration ? rawT / 1000 : rawT <= 1 ? rawT * clipDuration : rawT;
        const values = parseTuple(kfNode.getAttribute('v'), []);
        if (values.length > 0) {
          results.push({ t, values, easing: normalizeEasing(kfNode.getAttribute('e')) });
        }
      }
    } else {
      const staticVal = node.getAttribute('value') || node.getAttribute('v');
      if (staticVal) {
        results.push({ t: 0, values: parseTuple(staticVal, []), easing: 'easeOutCubic' });
      }
    }
  }

  const propNodes = Array.from(layerEl.querySelectorAll(`property[name="${propName}"]`));
  for (const propNode of propNodes) {
    const kfs = Array.from(propNode.querySelectorAll('kf'));
    for (const kfNode of kfs) {
      const rawT = Number(kfNode.getAttribute('t') ?? '0');
      const t = rawT <= 1 ? rawT * clipDuration : rawT > clipDuration ? rawT / 1000 : rawT;
      const values = parseTuple(kfNode.getAttribute('v'), []);
      if (values.length > 0) {
        results.push({ t, values, easing: normalizeEasing(kfNode.getAttribute('e')) });
      }
    }
    const staticVal = propNode.getAttribute('value');
    if (kfs.length === 0 && staticVal) {
      results.push({ t: 0, values: parseTuple(staticVal, []), easing: 'easeOutCubic' });
    }
  }

  return results.sort((a, b) => a.t - b.t);
}

const KNOWN_SUPPORTED_EFFECTS = new Set([
  'transform',
  'opacity',
  'gaussianblur',
  'blur',
  'flash',
  'oscillate',
  'shake',
]);

function formatEffectLabel(rawId: string): string {
  const clean = rawId.replace(/^com\.alightcreative\.effects\./i, '').replace(/[-_]/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function parseAlightMotionXml(xmlText: string, customParser?: DOMParser): ImportSummary {
  const trimmed = xmlText.trim();
  if (!trimmed.startsWith('<')) {
    throw new Error('Format XML tidak valid. Pastikan teks diawali tag XML (mis. <scene ...>).');
  }

  const parser = customParser ?? new DOMParser();
  const doc = parser.parseFromString(trimmed, 'text/xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('XML preset tidak dapat dibaca. Periksa kembali struktur tag XML Alight Motion.');
  }

  const sceneEl = doc.querySelector('scene') || doc.documentElement;
  if (!sceneEl) {
    throw new Error('Tag <scene> tidak ditemukan dalam file XML.');
  }

  const rawTitle = sceneEl.getAttribute('title') || sceneEl.getAttribute('name') || 'Preset Import XML';
  const width = Math.max(360, Number(sceneEl.getAttribute('width') || 1080) || 1080);
  const height = Math.max(640, Number(sceneEl.getAttribute('height') || 1920) || 1920);
  const rawTotalTime = sceneEl.getAttribute('totalTime') || sceneEl.getAttribute('duration');
  const sceneDuration = Math.max(2, Math.min(60, parseTimeMsOrSec(rawTotalTime, 12)));
  const bpm = Math.max(60, Math.min(180, Number(sceneEl.getAttribute('bpm') || 124) || 124));

  const allElements = Array.from(sceneEl.querySelectorAll('*'));
  const mediaLayers = allElements.filter(isMediaLayer);

  const skippedEffectsSet = new Set<string>();
  const warnings: string[] = [];

  // Detect effects across scene
  const effectElements = allElements.filter((el) => el.tagName.toLowerCase() === 'effect');
  for (const eff of effectElements) {
    const id = eff.getAttribute('id') || eff.getAttribute('name') || 'Efek Eksternal';
    const normalized = id.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isKnown = Array.from(KNOWN_SUPPORTED_EFFECTS).some((k) => normalized.includes(k));
    if (!isKnown) {
      skippedEffectsSet.add(formatEffectLabel(id));
    }
  }

  const clips: TemplateClip[] = [];
  const slotIds = new Map<string, number>();

  if (mediaLayers.length === 0) {
    warnings.push('Layer media/foto tidak ditemukan secara eksplisit; dibuat 2 slot default.');
    clips.push(
      {
        slotIndex: 0,
        startTime: 0,
        endTime: sceneDuration / 2,
        transitionIn: 'cut',
        keyframes: [
          { time: 0, x: 0, y: 0, scale: 1.12, rotation: 0, opacity: 1, blur: 0, shakeIntensity: 0.25, flashOpacity: 0.35, easing: 'easeOutCubic' },
          { time: sceneDuration / 2, x: 0, y: 0, scale: 1.0, rotation: 0, opacity: 1, blur: 0, shakeIntensity: 0, flashOpacity: 0, easing: 'easeOutCubic' },
        ],
      },
      {
        slotIndex: 1,
        startTime: sceneDuration / 2,
        endTime: sceneDuration,
        transitionIn: 'flash',
        keyframes: [
          { time: 0, x: 0, y: 0, scale: 1.18, rotation: -1.5, opacity: 1, blur: 0, shakeIntensity: 0.3, flashOpacity: 0.5, easing: 'bounceOut' },
          { time: sceneDuration / 2, x: 0, y: 0, scale: 1.02, rotation: 0, opacity: 1, blur: 0, shakeIntensity: 0, flashOpacity: 0, easing: 'easeOutCubic' },
        ],
      }
    );
  } else {
    const defaultSlice = sceneDuration / mediaLayers.length;

    mediaLayers.forEach((layer, idx) => {
      const startTime = parseTimeMsOrSec(layer.getAttribute('startTime'), idx * defaultSlice);
      const endTime = parseTimeMsOrSec(layer.getAttribute('endTime'), (idx + 1) * defaultSlice);
      const safeStart = Math.max(0, startTime);
      const safeEnd = Math.max(safeStart + 0.35, endTime);
      const clipDur = safeEnd - safeStart;

      const slotKey = layer.getAttribute('media') || layer.getAttribute('label') || layer.getAttribute('id') || `slot-${idx}`;
      if (!slotIds.has(slotKey)) {
        slotIds.set(slotKey, slotIds.size);
      }
      const slotIndex = slotIds.get(slotKey)!;

      const locKfs = extractPropertyKeyframes(layer, 'location', clipDur);
      const scaleKfs = extractPropertyKeyframes(layer, 'scale', clipDur);
      const rotKfs = extractPropertyKeyframes(layer, 'rotation', clipDur);
      const opKfs = extractPropertyKeyframes(layer, 'opacity', clipDur);

      // Collect unique timestamps across all properties
      const timeSet = new Set<number>([0, clipDur]);
      [...locKfs, ...scaleKfs, ...rotKfs, ...opKfs].forEach((k) => {
        timeSet.add(Number(Math.max(0, Math.min(clipDur, k.t)).toFixed(3)));
      });

      const times = Array.from(timeSet).sort((a, b) => a - b);

      // Check for blur / flash effects on this layer
      const layerEffects = Array.from(layer.querySelectorAll('effect')).map((e) =>
        (e.getAttribute('id') || e.getAttribute('name') || '').toLowerCase()
      );
      const hasBlur = layerEffects.some((e) => e.includes('blur'));
      const hasShake = layerEffects.some((e) => e.includes('shake') || e.includes('oscillate'));
      const hasFlash = layerEffects.some((e) => e.includes('flash'));

      const keyframes: Keyframe[] = times.map((t, kIdx) => {
        const nearest = <T extends { t: number }>(arr: T[]): T | undefined =>
          arr.reduce<T | undefined>((best, cur) => (!best || Math.abs(cur.t - t) < Math.abs(best.t - t) ? cur : best), undefined);

        const loc = nearest(locKfs);
        const sc = nearest(scaleKfs);
        const rot = nearest(rotKfs);
        const op = nearest(opKfs);

        // Normalize Alight Motion center coordinates (width/2, height/2) to [-0.5, 0.5]
        let normX = 0;
        let normY = 0;
        if (loc && loc.values.length >= 2) {
          const rawX = loc.values[0];
          const rawY = loc.values[1];
          normX = Math.abs(rawX) > 2 ? (rawX - width / 2) / width : rawX;
          normY = Math.abs(rawY) > 2 ? (rawY - height / 2) / height : rawY;
        }

        const scaleVal = sc && sc.values.length > 0 ? Math.max(0.4, Math.min(3, sc.values[0])) : kIdx === 0 ? 1.12 : 1.02;
        const rotVal = rot && rot.values.length > 0 ? rot.values[0] : 0;
        const opVal = op && op.values.length > 0 ? Math.max(0, Math.min(1, op.values[0])) : 1;

        return {
          time: t,
          x: Math.max(-0.8, Math.min(0.8, normX)),
          y: Math.max(-0.8, Math.min(0.8, normY)),
          scale: scaleVal,
          rotation: rotVal,
          opacity: opVal,
          blur: hasBlur && kIdx === 0 ? 6 : 0,
          shakeIntensity: hasShake && kIdx === 0 ? 0.45 : 0,
          flashOpacity: hasFlash && kIdx === 0 ? 0.65 : 0,
          easing: sc?.easing || loc?.easing || 'easeOutCubic',
        };
      });

      clips.push({
        slotIndex,
        startTime: safeStart,
        endTime: safeEnd,
        transitionIn: hasFlash ? 'flash' : 'cut',
        keyframes,
      });
    });
  }

  clips.sort((a, b) => a.startTime - b.startTime);
  const computedDuration = Math.max(
    sceneDuration,
    clips.reduce((max, c) => Math.max(max, c.endTime), 0)
  );
  const detectedSlots = Math.max(1, clips.reduce((max, c) => Math.max(max, c.slotIndex + 1), 1));

  const template: VideoTemplate = {
    id: `import-xml-${Date.now()}`,
    title: rawTitle,
    category: 'Import Saya',
    tags: ['import', 'xml', 'alight motion'],
    duration: Number(computedDuration.toFixed(2)),
    bpm,
    width,
    height,
    backgroundMode: height / width > 1.5 ? 'cover' : 'blur-fill',
    slotsCount: detectedSlots,
    clips,
    accentColor: '#D4FF38',
    importedFrom: 'xml',
    importedAt: Date.now(),
  };

  return {
    template,
    detectedSlots,
    duration: template.duration,
    dimensions: `${width} × ${height}`,
    skippedEffects: Array.from(skippedEffectsSet),
    warnings,
  };
}

export function parseInternalJsonTemplate(jsonText: string): ImportSummary {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('Format JSON tidak valid. Periksa tanda kutip dan kurung kurawal.');
  }

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.clips) || raw.clips.length === 0) {
    throw new Error('JSON template wajib memiliki properti "clips" berisi minimal 1 segmen.');
  }

  const width = Number(raw.width) || 1080;
  const height = Number(raw.height) || 1920;
  const clips = raw.clips as TemplateClip[];
  const maxClipEnd = clips.reduce((m, c) => Math.max(m, Number(c.endTime) || 0), 0);
  const duration = Math.max(1, Number(raw.duration) || maxClipEnd || 10);
  const slotsCount = Math.max(
    1,
    Number(raw.slotsCount) || clips.reduce((m, c) => Math.max(m, (Number(c.slotIndex) || 0) + 1), 1)
  );

  const template: VideoTemplate = {
    id: `import-json-${Date.now()}`,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Template JSON Import',
    category: 'Import Saya',
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : ['import', 'json'],
    duration,
    bpm: Number(raw.bpm) || 120,
    width,
    height,
    backgroundMode: raw.backgroundMode === 'blur-fill' ? 'blur-fill' : 'cover',
    slotsCount,
    clips,
    accentColor: '#D4FF38',
    importedFrom: 'json',
    importedAt: Date.now(),
  };

  return {
    template,
    detectedSlots: slotsCount,
    duration,
    dimensions: `${width} × ${height}`,
    skippedEffects: [],
    warnings: [],
  };
}

export function parseTemplateInput(text: string, customParser?: DOMParser): ImportSummary {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Tempel teks XML/JSON atau pilih file preset terlebih dahulu.');
  }
  if (trimmed.startsWith('{')) {
    return parseInternalJsonTemplate(trimmed);
  }
  if (trimmed.startsWith('<')) {
    return parseAlightMotionXml(trimmed, customParser);
  }
  throw new Error('Format tidak dikenali. Gunakan file preset .xml Alight Motion atau .json template.');
}

export const SAMPLE_ALIGHT_MOTION_XML = `<scene title="AM Beat Velocity" width="1080" height="1920" fps="30" totalTime="9000" bpm="132">
  <shape id="layer1" label="Foto 1" s="image" fillType="media" startTime="0" endTime="3000">
    <transform>
      <location>
        <kf t="0" v="540,960,0" e="easeOutCubic"/>
        <kf t="1" v="540,940,0"/>
      </location>
      <scale>
        <kf t="0" v="1.24,1.24" e="bounceOut"/>
        <kf t="0.35" v="1.03,1.03" e="easeOutCubic"/>
        <kf t="1" v="1.12,1.12"/>
      </scale>
      <rotation>
        <kf t="0" v="-3.5" e="easeOutCubic"/>
        <kf t="1" v="0.5"/>
      </rotation>
    </transform>
    <effect id="com.alightcreative.effects.flash"/>
    <effect id="com.alightcreative.effects.motionblur"/>
    <effect id="com.alightcreative.effects.rgbSplit"/>
  </shape>
  <shape id="layer2" label="Foto 2" s="image" fillType="media" startTime="3000" endTime="6000">
    <transform>
      <scale>
        <kf t="0" v="1.22,1.22" e="bounceOut"/>
        <kf t="0.4" v="1.04,1.04"/>
        <kf t="1" v="1.15,1.15"/>
      </scale>
      <rotation>
        <kf t="0" v="3.2" e="easeOutCubic"/>
        <kf t="1" v="-0.8"/>
      </rotation>
    </transform>
    <effect id="com.alightcreative.effects.shake"/>
    <effect id="com.alightcreative.effects.tiles"/>
  </shape>
  <shape id="layer3" label="Foto 3" s="image" fillType="media" startTime="6000" endTime="9000">
    <transform>
      <scale>
        <kf t="0" v="1.26,1.26" e="bounceOut"/>
        <kf t="0.45" v="1.02,1.02"/>
        <kf t="1" v="1.1,1.1"/>
      </scale>
    </transform>
    <effect id="com.alightcreative.effects.flash"/>
  </shape>
</scene>`;
