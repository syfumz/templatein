import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPCUT_UNSUPPORTED_MESSAGE,
  SERVER_INACTIVE_MESSAGE,
  detectLinkType,
  importTemplateFromLink,
  normalizeUrlInput,
  processTemplateServerResponse,
} from './linkImporter';

test('detectLinkType identifies Alight Motion, TikTok, YouTube, CapCut, and direct XML/JSON URLs', () => {
  assert.equal(detectLinkType('https://alight.link/abc123'), 'alight-motion');
  assert.equal(detectLinkType('https://alightcreative.com/am/share/xyz'), 'alight-motion');
  assert.equal(detectLinkType('https://vt.tiktok.com/ZSY123/'), 'tiktok');
  assert.equal(detectLinkType('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube');
  assert.equal(detectLinkType('https://youtu.be/dQw4w9WgXcQ'), 'youtube');
  assert.equal(detectLinkType('https://www.capcut.com/t/Zs8xyz/'), 'capcut');
  assert.equal(detectLinkType('https://example.com/presets/velocity.xml'), 'direct-xml-json');
  assert.equal(detectLinkType('https://example.com/presets/template.json'), 'direct-xml-json');
  assert.equal(detectLinkType('https://example.com/other'), 'unknown');
  assert.equal(normalizeUrlInput('vt.tiktok.com/abc'), 'https://vt.tiktok.com/abc');
});

test('processTemplateServerResponse reports inactive /api/fetch-template on 404 or HTML fallback', async () => {
  const htmlRes = {
    ok: false,
    status: 404,
    headers: { get: () => 'text/html; charset=utf-8' },
    text: async () => '<!doctype html><html><body>Not found</body></html>',
  };
  await assert.rejects(
    () => processTemplateServerResponse(htmlRes, 'alight-motion'),
    (err: Error) => err.message === SERVER_INACTIVE_MESSAGE
  );

  const spaFallback200 = {
    ok: true,
    status: 200,
    headers: { get: () => 'text/html' },
    text: async () => '<!doctype html><html lang="id"><head></head></html>',
  };
  await assert.rejects(
    () => processTemplateServerResponse(spaFallback200, 'tiktok'),
    (err: Error) => err.message === SERVER_INACTIVE_MESSAGE
  );
});

test('processTemplateServerResponse reports honest CapCut error when backend does not support CapCut', async () => {
  const capcutUnsupportedRes = {
    ok: false,
    status: 422,
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify({ unsupported: true, code: 'CAPCUT_UNSUPPORTED' }),
  };

  await assert.rejects(
    () => processTemplateServerResponse(capcutUnsupportedRes, 'capcut'),
    (err: Error) => err.message === CAPCUT_UNSUPPORTED_MESSAGE
  );
});

test('importTemplateFromLink sends POST /api/fetch-template and parses JSON template response', async () => {
  let capturedUrl = '';
  let capturedBody = '';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedBody = String(init?.body || '');
    return new Response(
      JSON.stringify({
        template: {
          title: 'Link Import Velocity',
          duration: 10,
          bpm: 128,
          width: 1080,
          height: 1920,
          backgroundMode: 'cover',
          clips: [
            { slotIndex: 0, startTime: 0, endTime: 5, transitionIn: 'cut', keyframes: [] },
            { slotIndex: 1, startTime: 5, endTime: 10, transitionIn: 'flash', keyframes: [] },
          ],
        },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  const { summary, linkType } = await importTemplateFromLink('https://alight.link/demo123', mockFetch);
  assert.equal(capturedUrl, '/api/fetch-template');
  assert.ok(capturedBody.includes('https://alight.link/demo123'));
  assert.equal(linkType, 'alight-motion');
  assert.equal(summary.template.title, 'Link Import Velocity');
  assert.equal(summary.detectedSlots, 2);
});

test('importTemplateFromLink validates empty or malformed URLs before fetching', async () => {
  await assert.rejects(() => importTemplateFromLink('   '), /Tempel link video atau template/);
  await assert.rejects(() => importTemplateFromLink('not a url'), /Format link tidak valid/);
});
