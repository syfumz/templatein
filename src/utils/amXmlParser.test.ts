import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAMPLE_ALIGHT_MOTION_XML,
  parseAlightMotionXml,
  parseInternalJsonTemplate,
  parseTemplateInput,
} from './amXmlParser';

/**
 * Minimal XML DOM shim for Node unit tests so parseAlightMotionXml can be verified without a browser.
 */
class MiniElement {
  tagName: string;
  attrs: Record<string, string>;
  children: MiniElement[] = [];

  constructor(tagName: string, attrs: Record<string, string> = {}) {
    this.tagName = tagName;
    this.attrs = attrs;
  }

  getAttribute(name: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }

  private collectAll(acc: MiniElement[] = []): MiniElement[] {
    for (const child of this.children) {
      acc.push(child);
      child.collectAll(acc);
    }
    return acc;
  }

  private matchesSelector(el: MiniElement, sel: string): boolean {
    const trimmed = sel.trim();
    if (trimmed.includes('>')) {
      const [, right] = trimmed.split('>').map((s) => s.trim());
      return el.tagName === right;
    }
    const propMatch = trimmed.match(/^([a-zA-Z0-9_-]+)\[name="([^"]+)"\]$/);
    if (propMatch) {
      return el.tagName === propMatch[1] && el.getAttribute('name') === propMatch[2];
    }
    return el.tagName === trimmed;
  }

  querySelectorAll(selector: string): MiniElement[] {
    const all = this.collectAll();
    if (selector.trim() === '*') return all;
    const selectors = selector.split(',').map((s) => s.trim());
    return all.filter((el) => selectors.some((sel) => this.matchesSelector(el, sel)));
  }

  querySelector(selector: string): MiniElement | null {
    if (this.matchesSelector(this, selector)) return this;
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function createMiniDomParser(): DOMParser {
  return {
    parseFromString(xml: string): Document {
      const stack: MiniElement[] = [];
      let root: MiniElement | null = null;
      const tagRegex = /<\/?([a-zA-Z0-9_-]+)([^>]*?)(\/?)>/g;
      let match: RegExpExecArray | null;

      while ((match = tagRegex.exec(xml)) !== null) {
        const full = match[0];
        const tag = match[1];
        const attrStr = match[2];
        const selfClosing = match[3] === '/';
        const isClosing = full.startsWith('</');

        if (isClosing) {
          stack.pop();
          continue;
        }

        const attrs: Record<string, string> = {};
        const attrRegex = /([a-zA-Z0-9_:-]+)="([^"]*)"/g;
        let am: RegExpExecArray | null;
        while ((am = attrRegex.exec(attrStr)) !== null) {
          attrs[am[1]] = am[2];
        }

        const el = new MiniElement(tag, attrs);
        if (!root) {
          root = el;
        } else if (stack.length > 0) {
          stack[stack.length - 1].children.push(el);
        }

        if (!selfClosing) {
          stack.push(el);
        }
      }

      const docEl = root ?? new MiniElement('scene');
      return {
        documentElement: docEl as unknown as HTMLElement,
        querySelector(sel: string) {
          if (sel === 'parsererror') return null;
          return docEl.querySelector(sel) as unknown as Element | null;
        },
      } as unknown as Document;
    },
  };
}

test('parseInternalJsonTemplate parses valid JSON template metadata', () => {
  const json = JSON.stringify({
    title: 'Template Test JSON',
    duration: 8,
    bpm: 125,
    width: 1080,
    height: 1920,
    backgroundMode: 'blur-fill',
    clips: [
      {
        slotIndex: 0,
        startTime: 0,
        endTime: 4,
        transitionIn: 'cut',
        keyframes: [],
      },
      {
        slotIndex: 1,
        startTime: 4,
        endTime: 8,
        transitionIn: 'flash',
        keyframes: [],
      },
    ],
  });

  const result = parseInternalJsonTemplate(json);
  assert.equal(result.template.title, 'Template Test JSON');
  assert.equal(result.detectedSlots, 2);
  assert.equal(result.duration, 8);
  assert.equal(result.template.category, 'Import Saya');
  assert.equal(result.template.backgroundMode, 'blur-fill');
});

test('parseAlightMotionXml extracts slots, duration, keyframes, and gracefully skips unsupported effects', () => {
  const parser = createMiniDomParser();
  const result = parseAlightMotionXml(SAMPLE_ALIGHT_MOTION_XML, parser);

  assert.equal(result.template.title, 'AM Beat Velocity');
  assert.equal(result.detectedSlots, 3);
  assert.equal(result.duration, 9);
  assert.equal(result.dimensions, '1080 × 1920');
  assert.equal(result.template.clips.length, 3);
  assert.ok(result.template.clips[0].keyframes.length >= 2);
  assert.ok(result.skippedEffects.some((e) => e.toLowerCase().includes('rgbsplit')));
  assert.ok(result.skippedEffects.some((e) => e.toLowerCase().includes('tiles')));
});

test('parseTemplateInput rejects empty or unrecognized input with clear Indonesian error', () => {
  assert.throws(() => parseTemplateInput('   '), /Tempel teks XML\/JSON/);
  assert.throws(() => parseTemplateInput('not xml or json'), /Format tidak dikenali/);
  assert.throws(() => parseInternalJsonTemplate('{"title":"NoClips"}'), /properti "clips"/);
});
