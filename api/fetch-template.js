const ALLOWED_HOSTS = [
  'tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'youtube.com',
  'youtu.be',
  'alight.link',
  'alightcreative.com',
  'drive.google.com',
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
];

function isAllowedHost(hostname) {
  const host = hostname.toLowerCase();
  return ALLOWED_HOSTS.some((d) => host === d || host.endsWith('.' + d));
}

function parseUrlSafe(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!isAllowedHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function resolveRedirectOnly(startUrl, maxHops = 5) {
  let current = startUrl;
  for (let i = 0; i <= maxHops; i++) {
    const parsed = parseUrlSafe(current);
    if (!parsed) throw new Error('Domain redirect tidak diizinkan.');
    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      },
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

async function fetchWithCheckedRedirects(startUrl, maxHops = 5, maxBytes = 2 * 1024 * 1024) {
  let current = startUrl;
  for (let i = 0; i <= maxHops; i++) {
    const parsed = parseUrlSafe(current);
    if (!parsed) throw new Error('Domain tidak diizinkan oleh server perantara.');

    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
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
    if (text.length > maxBytes) {
      throw new Error('Ukuran file template terlalu besar (maks. 2 MB).');
    }
    return { res, finalUrl: parsed.toString(), text };
  }
  throw new Error('Terlalu banyak redirect pada link.');
}

function normalizeDriveUrl(urlObj) {
  if (!urlObj.hostname.includes('drive.google.com')) return urlObj.toString();
  const match = urlObj.pathname.match(/\/file\/d\/([^/]+)/);
  const id = match ? match[1] : urlObj.searchParams.get('id');
  if (id) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
  return urlObj.toString();
}

function extractUrls(text) {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
  return [...new Set(matches)];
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

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawUrl = String(body.url || '').trim();
    const parsed = parseUrlSafe(rawUrl);

    if (!parsed) {
      return res.status(400).json({
        ok: false,
        error: 'URL tidak valid atau domain belum didukung.',
      });
    }

    const host = parsed.hostname.toLowerCase();

    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      const finalUrl =
        host === 'vt.tiktok.com' || host === 'vm.tiktok.com'
          ? await resolveRedirectOnly(parsed.toString())
          : parsed.toString();

      const oembedRes = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(finalUrl)}`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (!oembedRes.ok) {
        return res.status(422).json({
          ok: false,
          error: 'Video TikTok tidak bisa dibaca (mungkin privat, dihapus, atau dibatasi TikTok).',
        });
      }

      const oembed = await oembedRes.json();
      const caption = oembed.title || '';
      const links = extractUrls(caption);
      const hasCapcut = links.some((u) => u.includes('capcut.com')) || /capcut/i.test(caption);
      const templateLink = links.find((u) =>
        /alight\.link|alightcreative\.com|drive\.google\.com|\.xml(\?|$)|\.json(\?|$)/i.test(u)
      );

      if (!templateLink) {
        return res.status(422).json({
          ok: false,
          sourceUrl: finalUrl,
          error: hasCapcut
            ? 'Video ini mengarah ke template CapCut, dan link CapCut belum bisa diurai otomatis.'
            : 'Tidak ditemukan link template XML/Alight Motion di caption video TikTok ini.',
        });
      }

      return res.status(200).json({
        ok: false,
        sourceUrl: finalUrl,
        error: `Ditemukan link template di caption: ${templateLink} — tempel link tersebut langsung di kolom input.`,
      });
    }

    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return res.status(422).json({
        ok: false,
        error: 'Ekstraksi link dari deskripsi YouTube belum aktif. Tempel langsung link template XML/Alight Motion dari deskripsinya.',
      });
    }

    const targetUrl = normalizeDriveUrl(parsed);
    const { res: upstream, finalUrl, text } = await fetchWithCheckedRedirects(targetUrl);
    if (!upstream.ok) {
      return res.status(422).json({
        ok: false,
        error: `Gagal mengambil link (status ${upstream.status}). Pastikan file bersifat publik.`,
      });
    }

    const trimmed = text.trim();
    if (/^<\?xml|<(scene|am-preset|layer|project)/i.test(trimmed)) {
      return res.status(200).json({
        ok: true,
        format: 'xml',
        sourceUrl: finalUrl,
        xml: trimmed,
      });
    }

    if (trimmed.startsWith('{')) {
      try {
        const json = JSON.parse(trimmed);
        return res.status(200).json({
          ok: true,
          format: 'json',
          sourceUrl: finalUrl,
          template: json,
        });
      } catch {
        // lanjut ke pesan error di bawah
      }
    }

    return res.status(422).json({
      ok: false,
      sourceUrl: finalUrl,
      error: 'Link berhasil dibuka, tetapi isinya bukan file XML Alight Motion atau JSON template mentah.',
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Terjadi error di server perantara.',
    });
  }
}
