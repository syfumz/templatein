const ALLOWED_HOSTS = [
  'tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'youtube.com',
  'youtu.be',
  'alight.link',
  'alightcreative.com',
  'drive.google.com',
  'drive.usercontent.google.com',
  'pastebin.com',
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
];

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';

function isAllowedHost(hostname) {
  const host = hostname.toLowerCase();
  return ALLOWED_HOSTS.some((d) => host === d || host.endsWith('.' + d));
}

function isCapcutHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'capcut.com' || host.endsWith('.capcut.com');
}

function normalizeRawUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function parseUrlAny(raw) {
  try {
    const parsed = new URL(normalizeRawUrl(raw));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseUrlSafe(raw) {
  const parsed = parseUrlAny(raw);
  if (!parsed) return null;
  if (!isAllowedHost(parsed.hostname)) return null;
  return parsed;
}

function cleanExtractedUrl(url) {
  return url.replace(/[.,;!?)'"<>\]}]+$/g, '');
}

function extractUrls(text) {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
  return [...new Set(matches.map(cleanExtractedUrl).filter(Boolean))];
}

function normalizeTemplateUrl(urlObj) {
  const host = urlObj.hostname.toLowerCase();

  // Google Drive -> direct download link
  if (host === 'drive.google.com' || host.endsWith('.drive.google.com')) {
    const match = urlObj.pathname.match(/\/file\/d\/([^/]+)/);
    const id = match ? match[1] : urlObj.searchParams.get('id');
    if (id) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
    }
  }

  // Pastebin -> raw text link
  if (host === 'pastebin.com' || host.endsWith('.pastebin.com')) {
    const match = urlObj.pathname.match(/^\/([A-Za-z0-9]+)$/);
    if (match) {
      return `https://pastebin.com/raw/${match[1]}`;
    }
  }

  return urlObj.toString();
}

async function resolveRedirectOnly(startUrl, maxHops = 5) {
  let current = startUrl;
  for (let i = 0; i <= maxHops; i++) {
    const parsed = parseUrlSafe(current);
    if (!parsed) throw new Error('Domain redirect tidak diizinkan.');

    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': USER_AGENT },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      res.body?.cancel();
      if (!loc) return parsed.toString();
      current = new URL(loc, parsed).toString();
      continue;
    }

    res.body?.cancel();
    return parsed.toString();
  }
  return current;
}

async function fetchWithCheckedRedirects(
  startUrl,
  maxHops = 5,
  maxBytes = 2 * 1024 * 1024
) {
  let current = startUrl;
  for (let i = 0; i <= maxHops; i++) {
    const parsed = parseUrlSafe(current);
    if (!parsed) {
      throw new Error('Domain tidak diizinkan oleh server perantara.');
    }

    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/xml, application/xml, application/json, text/plain, text/html, */*',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      res.body?.cancel();
      if (!loc) throw new Error('Redirect link tidak valid.');
      current = new URL(loc, parsed).toString();
      continue;
    }

    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      res.body?.cancel();
      throw new Error('Ukuran file template terlalu besar (maks. 2 MB).');
    }

    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('Ukuran file template terlalu besar (maks. 2 MB).');
    }

    return { res, finalUrl: parsed.toString(), text };
  }
  throw new Error('Terlalu banyak redirect pada link.');
}

async function fetchAndParseTemplate(parsedUrl) {
  const targetUrl = normalizeTemplateUrl(parsedUrl);
  const { res: upstream, finalUrl, text } = await fetchWithCheckedRedirects(targetUrl);

  if (!upstream.ok) {
    return {
      ok: false,
      status: 422,
      sourceUrl: finalUrl,
      error: `Gagal mengambil link (status ${upstream.status}). Pastikan file bersifat publik.`,
    };
  }

  const trimmed = text.replace(/^\uFEFF/, '').trim();

  // XML preset Alight Motion atau file XML umum
  if (/^<\?xml|<(scene|am-preset|layer|project)(\s|>)/i.test(trimmed)) {
    return {
      ok: true,
      status: 200,
      format: 'xml',
      sourceUrl: finalUrl,
      xml: trimmed,
    };
  }

  // JSON template
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      return {
        ok: true,
        status: 200,
        format: 'json',
        sourceUrl: finalUrl,
        template: json,
      };
    } catch {
      // Lanjut ke pesan error jika bukan JSON valid
    }
  }

  return {
    ok: false,
    status: 422,
    sourceUrl: finalUrl,
    error:
      'Link berhasil dibuka, tetapi isinya bukan file XML Alight Motion atau JSON template mentah.',
  };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      status: 'active',
      message: 'Endpoint /api/fetch-template aktif.',
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Gunakan method POST.' });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    return res.status(400).json({
      ok: false,
      error: 'Format request JSON tidak valid.',
    });
  }

  try {
    const anyUrl = parseUrlAny(body.url);

    if (!anyUrl) {
      return res.status(400).json({
        ok: false,
        error: 'URL tidak valid. Pastikan diawali https://',
      });
    }

    if (isCapcutHost(anyUrl.hostname)) {
      return res.status(422).json({
        ok: false,
        sourceUrl: anyUrl.toString(),
        error: 'Link template CapCut tidak didukung langsung tanpa parser server khusus.',
      });
    }

    const parsed = parseUrlSafe(anyUrl.toString());
    if (!parsed) {
      return res.status(400).json({
        ok: false,
        error: `Domain ${anyUrl.hostname} belum didukung oleh server perantara.`,
      });
    }

    const host = parsed.hostname.toLowerCase();

    // 1. Handle link TikTok
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      const finalUrl =
        host === 'vt.tiktok.com' || host === 'vm.tiktok.com'
          ? await resolveRedirectOnly(parsed.toString())
          : parsed.toString();

      const oembedRes = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(finalUrl)}`,
        {
          signal: AbortSignal.timeout(10000),
          headers: { 'User-Agent': USER_AGENT },
        }
      );

      if (!oembedRes.ok) {
        return res.status(422).json({
          ok: false,
          sourceUrl: finalUrl,
          error:
            'Video TikTok tidak bisa dibaca (mungkin privat, dihapus, atau dibatasi TikTok).',
        });
      }

      const oembed = await oembedRes.json();
      const caption = (oembed.title || '').trim();
      const links = extractUrls(caption);
      const hasCapcut =
        links.some((u) => /capcut\.com/i.test(u)) || /capcut/i.test(caption);
      const templateLink = links.find((u) =>
        /alight\.link|alightcreative\.com|drive\.google\.com|pastebin\.com|raw\.githubusercontent\.com|gist\.githubusercontent\.com|\.xml(\?|$)|\.json(\?|$)/i.test(
          u
        )
      );
      const mediafireLink = links.find((u) => /mediafire\.com/i.test(u));
      const shortLink = links.find((u) =>
        /bit\.ly|s\.id|tinyurl\.com|linktr\.ee|heylink\.me|shorturl\.at/i.test(u)
      );

      if (!templateLink) {
        const snippet = caption ? caption.slice(0, 140) : '(caption kosong)';
        return res.status(422).json({
          ok: false,
          sourceUrl: finalUrl,
          caption,
          detectedLinks: links,
          error: hasCapcut
            ? `Video ini mengarah ke CapCut (belum didukung). Caption terbaca: "${snippet}"`
            : mediafireLink
            ? `Ditemukan link MediaFire (${mediafireLink}) — unduh file XML-nya lalu upload manual.`
            : shortLink
            ? `Ditemukan shortlink di caption (${shortLink}) — buka dulu lalu tempel link tujuan XML/AM-nya.`
            : `Tidak ada link template di caption. Caption terbaca: "${snippet}"`,
        });
      }

      const templateParsed = parseUrlSafe(templateLink);
      if (templateParsed) {
        const result = await fetchAndParseTemplate(templateParsed);
        if (result.ok) {
          return res.status(200).json({
            ok: true,
            format: result.format,
            sourceUrl: result.sourceUrl,
            tiktokUrl: finalUrl,
            ...(result.xml ? { xml: result.xml } : {}),
            ...(result.template ? { template: result.template } : {}),
          });
        }
        return res.status(422).json({
          ok: false,
          sourceUrl: result.sourceUrl,
          tiktokUrl: finalUrl,
          caption,
          detectedLinks: links,
          error: `Ditemukan link template di caption (${templateLink}), tapi gagal diurai otomatis: ${result.error}`,
        });
      }

      return res.status(422).json({
        ok: false,
        sourceUrl: finalUrl,
        caption,
        detectedLinks: links,
        error: `Ditemukan link template di caption: ${templateLink} — buka atau unduh file-nya secara manual.`,
      });
    }

    // 2. Handle link YouTube
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return res.status(422).json({
        ok: false,
        error:
          'Ekstraksi link dari deskripsi YouTube belum aktif. Tempel langsung link template XML/Alight Motion dari deskripsinya.',
      });
    }

    // 3. Handle link langsung (Alight Motion, Google Drive, Pastebin, GitHub Raw, XML/JSON)
    const result = await fetchAndParseTemplate(parsed);
    if (!result.ok) {
      return res.status(result.status).json({
        ok: false,
        sourceUrl: result.sourceUrl,
        error: result.error,
      });
    }

    return res.status(200).json({
      ok: true,
      format: result.format,
      sourceUrl: result.sourceUrl,
      ...(result.xml ? { xml: result.xml } : {}),
      ...(result.template ? { template: result.template } : {}),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Terjadi error di server perantara.',
    });
  }
  }
          const ALLOWED_HOSTS = [
  'tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'youtube.com',
  'youtu.be',
  'alight.link',
  'alightcreative.com',
  'drive.google.com',
  'drive.usercontent.google.com',
  'pastebin.com',
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
];

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';

function isAllowedHost(hostname) {
  const host = hostname.toLowerCase();
  return ALLOWED_HOSTS.some((d) => host === d || host.endsWith('.' + d));
}

function isCapcutHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'capcut.com' || host.endsWith('.capcut.com');
}

function normalizeRawUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function parseUrlAny(raw) {
  try {
    const parsed = new URL(normalizeRawUrl(raw));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseUrlSafe(raw) {
  const parsed = parseUrlAny(raw);
  if (!parsed) return null;
  if (!isAllowedHost(parsed.hostname)) return null;
  return parsed;
}

function cleanExtractedUrl(url) {
  return url.replace(/[.,;!?)'"<>\]}]+$/g, '');
}

function extractUrls(text) {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
  return [...new Set(matches.map(cleanExtractedUrl).filter(Boolean))];
}

function normalizeTemplateUrl(urlObj) {
  const host = urlObj.hostname.toLowerCase();

  // Google Drive -> direct download link
  if (host === 'drive.google.com' || host.endsWith('.drive.google.com')) {
    const match = urlObj.pathname.match(/\/file\/d\/([^/]+)/);
    const id = match ? match[1] : urlObj.searchParams.get('id');
    if (id) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
    }
  }

  // Pastebin -> raw text link
  if (host === 'pastebin.com' || host.endsWith('.pastebin.com')) {
    const match = urlObj.pathname.match(/^\/([A-Za-z0-9]+)$/);
    if (match) {
      return `https://pastebin.com/raw/${match[1]}`;
    }
  }

  return urlObj.toString();
}

async function resolveRedirectOnly(startUrl, maxHops = 5) {
  let current = startUrl;
  for (let i = 0; i <= maxHops; i++) {
    const parsed = parseUrlSafe(current);
    if (!parsed) throw new Error('Domain redirect tidak diizinkan.');

    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': USER_AGENT },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      res.body?.cancel();
      if (!loc) return parsed.toString();
      current = new URL(loc, parsed).toString();
      continue;
    }

    res.body?.cancel();
    return parsed.toString();
  }
  return current;
}

async function fetchWithCheckedRedirects(
  startUrl,
  maxHops = 5,
  maxBytes = 2 * 1024 * 1024
) {
  let current = startUrl;
  for (let i = 0; i <= maxHops; i++) {
    const parsed = parseUrlSafe(current);
    if (!parsed) {
      throw new Error('Domain tidak diizinkan oleh server perantara.');
    }

    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/xml, application/xml, application/json, text/plain, text/html, */*',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      res.body?.cancel();
      if (!loc) throw new Error('Redirect link tidak valid.');
      current = new URL(loc, parsed).toString();
      continue;
    }

    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      res.body?.cancel();
      throw new Error('Ukuran file template terlalu besar (maks. 2 MB).');
    }

    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('Ukuran file template terlalu besar (maks. 2 MB).');
    }

    return { res, finalUrl: parsed.toString(), text };
  }
  throw new Error('Terlalu banyak redirect pada link.');
}

async function fetchAndParseTemplate(parsedUrl) {
  const targetUrl = normalizeTemplateUrl(parsedUrl);
  const { res: upstream, finalUrl, text } = await fetchWithCheckedRedirects(targetUrl);

  if (!upstream.ok) {
    return {
      ok: false,
      status: 422,
      sourceUrl: finalUrl,
      error: `Gagal mengambil link (status ${upstream.status}). Pastikan file bersifat publik.`,
    };
  }

  const trimmed = text.replace(/^\uFEFF/, '').trim();

  // XML preset Alight Motion atau file XML umum
  if (/^<\?xml|<(scene|am-preset|layer|project)(\s|>)/i.test(trimmed)) {
    return {
      ok: true,
      status: 200,
      format: 'xml',
      sourceUrl: finalUrl,
      xml: trimmed,
    };
  }

  // JSON template
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      return {
        ok: true,
        status: 200,
        format: 'json',
        sourceUrl: finalUrl,
        template: json,
      };
    } catch {
      // Lanjut ke pesan error jika bukan JSON valid
    }
  }

  return {
    ok: false,
    status: 422,
    sourceUrl: finalUrl,
    error:
      'Link berhasil dibuka, tetapi isinya bukan file XML Alight Motion atau JSON template mentah.',
  };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      status: 'active',
      message: 'Endpoint /api/fetch-template aktif.',
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Gunakan method POST.' });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    return res.status(400).json({
      ok: false,
      error: 'Format request JSON tidak valid.',
    });
  }

  try {
    const anyUrl = parseUrlAny(body.url);

    if (!anyUrl) {
      return res.status(400).json({
        ok: false,
        error: 'URL tidak valid. Pastikan diawali https://',
      });
    }

    if (isCapcutHost(anyUrl.hostname)) {
      return res.status(422).json({
        ok: false,
        sourceUrl: anyUrl.toString(),
        error: 'Link template CapCut tidak didukung langsung tanpa parser server khusus.',
      });
    }

    const parsed = parseUrlSafe(anyUrl.toString());
    if (!parsed) {
      return res.status(400).json({
        ok: false,
        error: `Domain ${anyUrl.hostname} belum didukung oleh server perantara.`,
      });
    }

    const host = parsed.hostname.toLowerCase();

    // 1. Handle link TikTok
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      const finalUrl =
        host === 'vt.tiktok.com' || host === 'vm.tiktok.com'
          ? await resolveRedirectOnly(parsed.toString())
          : parsed.toString();

      const oembedRes = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(finalUrl)}`,
        {
          signal: AbortSignal.timeout(10000),
          headers: { 'User-Agent': USER_AGENT },
        }
      );

      if (!oembedRes.ok) {
        return res.status(422).json({
          ok: false,
          sourceUrl: finalUrl,
          error:
            'Video TikTok tidak bisa dibaca (mungkin privat, dihapus, atau dibatasi TikTok).',
        });
      }

      const oembed = await oembedRes.json();
      const caption = (oembed.title || '').trim();
      const links = extractUrls(caption);
      const hasCapcut =
        links.some((u) => /capcut\.com/i.test(u)) || /capcut/i.test(caption);
      const templateLink = links.find((u) =>
        /alight\.link|alightcreative\.com|drive\.google\.com|pastebin\.com|raw\.githubusercontent\.com|gist\.githubusercontent\.com|\.xml(\?|$)|\.json(\?|$)/i.test(
          u
        )
      );
      const mediafireLink = links.find((u) => /mediafire\.com/i.test(u));
      const shortLink = links.find((u) =>
        /bit\.ly|s\.id|tinyurl\.com|linktr\.ee|heylink\.me|shorturl\.at/i.test(u)
      );

      if (!templateLink) {
        const snippet = caption ? caption.slice(0, 140) : '(caption kosong)';
        return res.status(422).json({
          ok: false,
          sourceUrl: finalUrl,
          caption,
          detectedLinks: links,
          error: hasCapcut
            ? `Video ini mengarah ke CapCut (belum didukung). Caption terbaca: "${snippet}"`
            : mediafireLink
            ? `Ditemukan link MediaFire (${mediafireLink}) — unduh file XML-nya lalu upload manual.`
            : shortLink
            ? `Ditemukan shortlink di caption (${shortLink}) — buka dulu lalu tempel link tujuan XML/AM-nya.`
            : `Tidak ada link template di caption. Caption terbaca: "${snippet}"`,
        });
      }

      const templateParsed = parseUrlSafe(templateLink);
      if (templateParsed) {
        const result = await fetchAndParseTemplate(templateParsed);
        if (result.ok) {
          return res.status(200).json({
            ok: true,
            format: result.format,
            sourceUrl: result.sourceUrl,
            tiktokUrl: finalUrl,
            ...(result.xml ? { xml: result.xml } : {}),
            ...(result.template ? { template: result.template } : {}),
          });
        }
        return res.status(422).json({
          ok: false,
          sourceUrl: result.sourceUrl,
          tiktokUrl: finalUrl,
          caption,
          detectedLinks: links,
          error: `Ditemukan link template di caption (${templateLink}), tapi gagal diurai otomatis: ${result.error}`,
        });
      }

      return res.status(422).json({
        ok: false,
        sourceUrl: finalUrl,
        caption,
        detectedLinks: links,
        error: `Ditemukan link template di caption: ${templateLink} — buka atau unduh file-nya secara manual.`,
      });
    }

    // 2. Handle link YouTube
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return res.status(422).json({
        ok: false,
        error:
          'Ekstraksi link dari deskripsi YouTube belum aktif. Tempel langsung link template XML/Alight Motion dari deskripsinya.',
      });
    }

    // 3. Handle link langsung (Alight Motion, Google Drive, Pastebin, GitHub Raw, XML/JSON)
    const result = await fetchAndParseTemplate(parsed);
    if (!result.ok) {
      return res.status(result.status).json({
        ok: false,
        sourceUrl: result.sourceUrl,
        error: result.error,
      });
    }

    return res.status(200).json({
      ok: true,
      format: result.format,
      sourceUrl: result.sourceUrl,
      ...(result.xml ? { xml: result.xml } : {}),
      ...(result.template ? { template: result.template } : {}),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Terjadi error di server perantara.',
    });
  }
        }
