import type { ImportSummary } from '../types/template';
import { parseAlightMotionXml, parseInternalJsonTemplate, parseTemplateInput } from './amXmlParser';

export type DetectedLinkType =
  | 'alight-motion'
  | 'tiktok'
  | 'youtube'
  | 'capcut'
  | 'direct-xml-json'
  | 'unknown';

export const SERVER_INACTIVE_MESSAGE =
  'Server perantara (/api/fetch-template) belum aktif. Deploy project ini ke Vercel beserta backend function agar fitur tempel link berjalan.';

export const CAPCUT_UNSUPPORTED_MESSAGE =
  'Link CapCut tidak didukung langsung tanpa parser server khusus.';

export function normalizeUrlInput(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function detectLinkType(rawUrl: string): DetectedLinkType {
  const normalized = normalizeUrlInput(rawUrl);
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return 'unknown';
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();

  if (
    host.includes('alight.link') ||
    host.includes('alightcreative.com') ||
    host === 'am.link' ||
    host.includes('alightmotion')
  ) {
    return 'alight-motion';
  }

  if (host.includes('tiktok.com')) {
    return 'tiktok';
  }

  if (host.includes('youtube.com') || host === 'youtu.be' || host.endsWith('.youtu.be')) {
    return 'youtube';
  }

  if (host.includes('capcut.com') || host.includes('capcut.onelink.me')) {
    return 'capcut';
  }

  if (path.endsWith('.xml') || path.endsWith('.json')) {
    return 'direct-xml-json';
  }

  return 'unknown';
}

function isHtmlPayload(contentType: string, bodyText: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  const head = bodyText.trim().slice(0, 120).toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

export async function processTemplateServerResponse(
  response: {
    ok: boolean;
    status: number;
    headers: { get(name: string): string | null };
    text(): Promise<string>;
  },
  linkType: DetectedLinkType,
  customParser?: DOMParser
): Promise<ImportSummary> {
  const contentType = response.headers.get('content-type') || '';
  const bodyText = await response.text();

  // Preview / static SPA fallback (404, 405, or index.html served instead of API JSON/XML)
  if (response.status === 404 || response.status === 405 || isHtmlPayload(contentType, bodyText)) {
    throw new Error(SERVER_INACTIVE_MESSAGE);
  }

  if (!response.ok) {
    let serverMsg = '';
    let isCapcutUnsupported = false;
    try {
      const errJson = JSON.parse(bodyText) as Record<string, unknown>;
      serverMsg = String(errJson.error || errJson.message || '').trim();
      const code = String(errJson.code || '').toLowerCase();
      if (code.includes('capcut') || Boolean(errJson.unsupported)) {
        isCapcutUnsupported = true;
      }
    } catch {
      // Non-JSON error body
    }

    if (linkType === 'capcut' && (isCapcutUnsupported || response.status === 422 || response.status === 501 || !serverMsg)) {
      throw new Error(CAPCUT_UNSUPPORTED_MESSAGE);
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error(serverMsg || 'Link bersifat privat, terkunci, atau memerlukan login.');
    }

    throw new Error(serverMsg || 'Gagal mengambil atau mengurai template dari link tersebut.');
  }

  const trimmed = bodyText.trim();
  if (!trimmed) {
    throw new Error('Server mengembalikan respons kosong. Pastikan link memuat template.');
  }

  // XML direct payload
  if (contentType.toLowerCase().includes('xml') || trimmed.startsWith('<')) {
    return parseAlightMotionXml(trimmed, customParser);
  }

  // JSON payload (either wrapped { xml }, { template }, { content }, or direct template JSON)
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    throw new Error('Respons server bukan format XML atau JSON template yang valid.');
  }

  if (parsedJson && typeof parsedJson === 'object') {
    const obj = parsedJson as Record<string, unknown>;

    if (typeof obj.error === 'string' && obj.error.trim()) {
      if (linkType === 'capcut') {
        throw new Error(CAPCUT_UNSUPPORTED_MESSAGE);
      }
      throw new Error(obj.error.trim());
    }

    if (typeof obj.xml === 'string' && obj.xml.trim()) {
      return parseAlightMotionXml(obj.xml, customParser);
    }

    if (typeof obj.content === 'string' && obj.content.trim()) {
      return parseTemplateInput(obj.content, customParser);
    }

    if (obj.template && typeof obj.template === 'object') {
      return parseInternalJsonTemplate(JSON.stringify(obj.template));
    }

    if (Array.isArray(obj.clips)) {
      return parseInternalJsonTemplate(trimmed);
    }
  }

  if (linkType === 'capcut') {
    throw new Error(CAPCUT_UNSUPPORTED_MESSAGE);
  }

  throw new Error('Link berhasil dibuka, tetapi tidak ditemukan data template XML/JSON di dalamnya.');
}

export async function importTemplateFromLink(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
  customParser?: DOMParser
): Promise<{ summary: ImportSummary; linkType: DetectedLinkType }> {
  const normalizedUrl = normalizeUrlInput(rawUrl);
  if (!normalizedUrl) {
    throw new Error('Tempel link video atau template terlebih dahulu.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(normalizedUrl);
  } catch {
    throw new Error('Format link tidak valid. Pastikan diawali https:// atau domain yang benar.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Hanya link http:// atau https:// yang didukung.');
  }

  const linkType = detectLinkType(normalizedUrl);

  let response: Response;
  try {
    response = await fetchImpl('/api/fetch-template', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: normalizedUrl, linkType }),
    });
  } catch {
    throw new Error('Tidak dapat terhubung ke server perantara (/api/fetch-template). Periksa koneksi internetmu.');
  }

  const summary = await processTemplateServerResponse(response, linkType, customParser);
  return { summary, linkType };
}
