import express from 'express';
import { createServer as createViteServer } from 'vite';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build'
    }
  }
});

async function fetchSocialViaGeminiSearch(
  queryType: 'instagram' | 'pinterest',
  query: string
): Promise<{
  title?: string;
  bio?: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  previewImages?: string[];
} | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey.startsWith('your_') || apiKey.includes('placeholder')) {
    return null;
  }
  try {
    const prompt =
      queryType === 'instagram'
        ? `Search Google for Instagram profile @${query} or full name ${query}. Find their exact public Instagram profile URL, display name, biography, and high-resolution profile picture URL (cdninstagram.com). Return JSON with keys: title, bio, avatarUrl.`
        : `Search Google for Pinterest board or aesthetic pins for ${query}. Find Pinterest board title, cover image URL (i.pinimg.com), and pin thumbnail image URLs. Return JSON with keys: title, coverImageUrl, previewImages (array of at least 2-4 https://i.pinimg.com/... URLs).`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: 'application/json'
      }
    });

    const text = response.text || '{}';
    const data = JSON.parse(text) as {
      title?: string;
      bio?: string;
      avatarUrl?: string;
      coverImageUrl?: string;
      previewImages?: string[];
    };

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const foundImages: string[] = [];
    for (const chunk of chunks) {
      const uri = (chunk as any)?.web?.uri || (chunk as any)?.uri;
      if (uri && queryType === 'pinterest' && /^https:\/\/i\.pinimg\.com\//i.test(uri)) {
        foundImages.push(uri);
      }
    }

    if (
      queryType === 'pinterest' &&
      foundImages.length > 0 &&
      (!data.previewImages || data.previewImages.length === 0)
    ) {
      data.previewImages = foundImages;
    }

    return data;
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (!msg.includes('API_KEY_INVALID') && !msg.includes('API key not valid')) {
      console.error('Gemini search grounding error:', msg);
    }
    return null;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 7000;
const MAX_REDIRECTS = 3;

const ALLOWED_IMAGE_MIME_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/x-icon',
  'image/vnd.microsoft.icon'
];

function isPrivateOrBlockedIp(ip: string): boolean {
  const cleanIp = ip.toLowerCase().trim();
  if (!cleanIp) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (cleanIp.startsWith('::ffff:')) {
    return isPrivateOrBlockedIp(cleanIp.slice(7));
  }

  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(cleanIp)) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    if (cleanIp.startsWith('fe80:') || cleanIp.startsWith('fc') || cleanIp.startsWith('fd')) {
      return true;
    }
    return false;
  }

  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are blocked.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Private or reserved IP addresses are blocked.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve gallery hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error('Resolved destination IP is blocked.');
    }
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

function parseAttributes(tagStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(tagStr)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

function toSafeHttpUrl(candidate: string | undefined, baseUrl: string): string {
  if (!candidate) return '';
  try {
    const resolved = new URL(candidate, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function isPinterestNoiseImage(url: string): boolean {
  if (!url) return true;
  if (/d53b014d86a6b6761bf649a0ed813c2b/i.test(url)) return true;
  if (/\/(30x30|50x50|60x60|75x75|140x140)(?:_RS)?\//i.test(url)) return true;
  return false;
}

function extractPinterestPinImages(html: string, primaryCover: string): string[] {
  const seenKeys = new Set<string>();
  const results: string[] = [];

  const addCandidate = (rawUrl: string) => {
    if (!rawUrl || results.length >= 4) return;
    const clean = rawUrl.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').trim();
    if (!/^https:\/\/i\.pinimg\.com\//i.test(clean)) return;
    if (isPinterestNoiseImage(clean)) return;
    const fileKey = clean.split('/').pop()?.split('?')[0]?.toLowerCase() || clean.toLowerCase();
    if (seenKeys.has(fileKey)) return;
    seenKeys.add(fileKey);
    results.push(clean);
  };

  if (primaryCover && /^https:\/\/i\.pinimg\.com\//i.test(primaryCover)) {
    addCandidate(primaryCover);
  }

  const pinMatches =
    html.match(
      /https?:\/\/i\.pinimg\.com\/(?:originals|1200x|736x|564x|474x|236x)\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)/gi
    ) || [];
  for (const match of pinMatches) {
    addCandidate(match);
    if (results.length >= 4) break;
  }

  return results;
}

async function fetchPinterestBoardApiPreview(boardUrl: string): Promise<{
  title?: string;
  previewImages: string[];
} | null> {
  try {
    const parsed = new URL(boardUrl);
    if (!parsed.hostname.toLowerCase().includes('pinterest.')) return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const [username, slug] = segments;
    if (
      ['pin', 'ideas', 'search', 'explore', 'today', '_'].includes(username.toLowerCase()) ||
      !username ||
      !slug
    ) {
      return null;
    }

    const sourcePath = `/${username}/${slug}/`;
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'x-pinterest-pws-handler': 'www/[username]/[slug].js',
      Accept: 'application/json'
    };

    const boardRes = await fetch(
      `https://www.pinterest.com/resource/BoardResource/get/?source_url=${encodeURIComponent(
        sourcePath
      )}&data=${encodeURIComponent(
        JSON.stringify({ options: { username, slug, field_set_key: 'detailed' } })
      )}`,
      { method: 'GET', headers, signal: AbortSignal.timeout(5500) }
    );

    if (!boardRes.ok) return null;
    const boardJson = (await boardRes.json()) as {
      resource_response?: {
        data?: {
          id?: string;
          name?: string;
          images?: Record<string, Array<{ url?: string }>>;
        };
      };
    };

    const boardData = boardJson?.resource_response?.data;
    if (!boardData) return null;

    const previewImages: string[] = [];
    const seenKeys = new Set<string>();
    const addUrl = (u?: string) => {
      if (!u || !/^https:\/\/i\.pinimg\.com\//i.test(u) || isPinterestNoiseImage(u)) return;
      const fileKey = u.split('/').pop()?.split('?')[0]?.toLowerCase() || u;
      if (!seenKeys.has(fileKey)) {
        seenKeys.add(fileKey);
        previewImages.push(u);
      }
    };

    const sizes = ['736x', '474x', '564x', '236x'];
    for (const sz of sizes) {
      for (const item of boardData.images?.[sz] || []) {
        addUrl(item?.url);
        if (previewImages.length >= 4) break;
      }
      if (previewImages.length >= 4) break;
    }

    if (previewImages.length < 3 && boardData.id) {
      try {
        const feedRes = await fetch(
          `https://www.pinterest.com/resource/BoardFeedResource/get/?source_url=${encodeURIComponent(
            sourcePath
          )}&data=${encodeURIComponent(
            JSON.stringify({ options: { board_id: boardData.id, page_size: 8 } })
          )}`,
          { method: 'GET', headers, signal: AbortSignal.timeout(5000) }
        );
        if (feedRes.ok) {
          const feedJson = (await feedRes.json()) as {
            resource_response?: {
              data?: Array<{
                images?: Record<string, { url?: string }>;
              }>;
            };
          };
          for (const pin of feedJson?.resource_response?.data || []) {
            const url =
              pin?.images?.['736x']?.url ||
              pin?.images?.['474x']?.url ||
              pin?.images?.['564x']?.url ||
              pin?.images?.['236x']?.url ||
              pin?.images?.orig?.url;
            addUrl(url);
            if (previewImages.length >= 4) break;
          }
        }
      } catch {
        // Keep images already collected from BoardResource
      }
    }

    return {
      title: (boardData.name || '').trim() || undefined,
      previewImages
    };
  } catch {
    return null;
  }
}

function extractSeoPreview(html: string, finalUrl: string) {
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  const metaMap: Record<string, string> = {};

  for (const tag of metaTags) {
    const attrs = parseAttributes(tag);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase().trim();
    const content = attrs.content || '';
    if (key && content && !metaMap[key]) {
      metaMap[key] = content;
    }
  }

  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  let rawIcon = '';
  for (const tag of linkTags) {
    const attrs = parseAttributes(tag);
    const rel = (attrs.rel || '').toLowerCase();
    if (rel.includes('apple-touch-icon') || rel.includes('icon')) {
      if (attrs.href) {
        rawIcon = attrs.href;
        if (rel.includes('apple-touch-icon')) break;
      }
    }
  }

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title =
    metaMap['og:title'] ||
    metaMap['twitter:title'] ||
    (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '');

  const rawCover =
    metaMap['og:image:secure_url'] ||
    metaMap['og:image'] ||
    metaMap['twitter:image:src'] ||
    metaMap['twitter:image'] ||
    metaMap['image'] ||
    '';

  let coverImageUrl = toSafeHttpUrl(rawCover, finalUrl);
  const parsedFinal = new URL(finalUrl);
  const isPinterest =
    parsedFinal.hostname.toLowerCase().includes('pinterest.') ||
    parsedFinal.hostname.toLowerCase() === 'pin.it';

  if (isPinterest && coverImageUrl && isPinterestNoiseImage(coverImageUrl)) {
    coverImageUrl = '';
  }

  const previewImages = isPinterest
    ? extractPinterestPinImages(html, coverImageUrl)
    : coverImageUrl
      ? [coverImageUrl]
      : [];

  if (!coverImageUrl && previewImages.length > 0) {
    coverImageUrl = previewImages[0];
  }

  const iconUrl =
    toSafeHttpUrl(rawIcon, finalUrl) ||
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsedFinal.hostname)}&sz=128`;

  return {
    title,
    coverImageUrl,
    iconUrl,
    resolvedUrl: finalUrl,
    previewImages
  };
}

async function fetchExternalHtml(startUrl: string): Promise<{ html: string; finalUrl: string }> {
  let currentUrl = (await assertSafeExternalUrl(startUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Redirect missing Location header.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeExternalUrl(nextUrl)).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Gallery returned HTTP ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return { html: await response.text(), finalUrl: currentUrl };
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_HTML_BYTES) {
          const slice = value.subarray(0, value.byteLength - (total - MAX_HTML_BYTES));
          if (slice.byteLength > 0) chunks.push(slice);
          await reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    }

    const html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    return { html, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects while fetching gallery URL.');
}

async function fetchExternalImage(startUrl: string): Promise<{ buffer: Buffer; contentType: string }> {
  let currentUrl = (await assertSafeExternalUrl(startUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; ClientLedger/1.7; +https://yannym.github.io/client-ledger/)',
        Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/*;q=0.8'
      }
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Image redirect missing Location header.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeExternalUrl(nextUrl)).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Image host returned HTTP ${response.status}`);
    }

    const rawType = (response.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    if (!ALLOWED_IMAGE_MIME_PREFIXES.includes(rawType)) {
      throw new Error('URL did not return a supported raster image.');
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const ab = await response.arrayBuffer();
      if (ab.byteLength > MAX_IMAGE_BYTES) {
        throw new Error('Image exceeds maximum allowed size.');
      }
      return { buffer: Buffer.from(ab), contentType: rawType };
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error('Image exceeds maximum allowed size.');
        }
        chunks.push(value);
      }
    }

    return {
      buffer: Buffer.concat(chunks.map((c) => Buffer.from(c))),
      contentType: rawType
    };
  }

  throw new Error('Too many redirects while fetching image.');
}

function cleanInstagramUsername(raw: string): string {
  let trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || /instagram\.com\//i.test(trimmed)) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
      const segments = parsed.pathname.split('/').filter(Boolean);
      const first = segments[0] || '';
      if (['p', 'reel', 'reels', 'stories', 'explore', 'accounts'].includes(first.toLowerCase())) {
        return '';
      }
      trimmed = first;
    } catch {
      return '';
    }
  }
  const clean = trimmed.replace(/^@+/, '').split(/[/?#\s]/)[0] || '';
  return /^[a-zA-Z0-9._]{1,30}$/.test(clean) ? clean : '';
}

function isInstagramStaticIcon(url: string): boolean {
  return !url || /static\.cdninstagram\.com\/rsrc\.php/i.test(url);
}

function cleanThreadsTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\s*[•·]\s*Threads,\s*Say more.*$/i, '')
    .replace(/\s*[•·]\s*Threads.*$/i, '')
    .trim();
}

function cleanThreadsBio(rawBio: string): string {
  return rawBio
    .replace(/\s*See the latest conversations with\s*@[^\s.]+\.?$/i, '')
    .trim();
}

async function fetchInstagramProfilePreview(username: string) {
  const profileUrl = `https://www.instagram.com/${username}/`;
  let title = '';
  let bio = '';
  let avatarUrl = '';

  // 1. Try Instagram web_profile_info public JSON endpoint (returns HD avatar & bio when not rate-limited)
  try {
    const apiRes = await fetch(
      `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'x-ig-app-id': '936619743392459',
          Accept: 'application/json'
        }
      }
    );
    if (apiRes.ok) {
      const json = (await apiRes.json()) as {
        data?: {
          user?: {
            full_name?: string;
            biography?: string;
            profile_pic_url_hd?: string;
            profile_pic_url?: string;
          };
        };
      };
      const u = json?.data?.user;
      if (u) {
        const fullName = (u.full_name || '').trim();
        title = fullName ? `${fullName} (@${username})` : `@${username}`;
        bio = (u.biography || '').trim();
        const rawAvatar = u.profile_pic_url_hd || u.profile_pic_url || '';
        const safeAvatar = toSafeHttpUrl(rawAvatar, profileUrl);
        if (!isInstagramStaticIcon(safeAvatar)) {
          avatarUrl = safeAvatar;
        }
      }
    }
  } catch {
    // Fall through
  }

  // 2. Fallback: Fetch Instagram OpenGraph HTML directly
  if (!avatarUrl) {
    try {
      const { html, finalUrl } = await fetchExternalHtml(profileUrl);
      const isLoginWall = /\/accounts\/login/i.test(finalUrl);
      if (!isLoginWall) {
        const seo = extractSeoPreview(html, finalUrl);
        const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
        let ogDesc = '';
        for (const tag of metaTags) {
          const attrs = parseAttributes(tag);
          const key = (attrs.property || attrs.name || '').toLowerCase().trim();
          if ((key === 'og:description' || key === 'description') && attrs.content && !ogDesc) {
            ogDesc = attrs.content;
          }
        }
        if (!title && seo.title && !/^login\s*[•·]/i.test(seo.title)) {
          title = seo.title.replace(/\s*[•·]\s*Instagram photos and videos.*$/i, '').trim();
        }
        if (!bio && ogDesc && !/welcome back to instagram/i.test(ogDesc)) {
          bio = ogDesc;
        }
        if (seo.coverImageUrl && !isInstagramStaticIcon(seo.coverImageUrl)) {
          avatarUrl = seo.coverImageUrl;
        }
      }
    } catch {
      // Fall through to Meta Threads
    }
  }

  // 3. Meta Threads mirror (shares identical Instagram username, HD profile pic, full name, and bio without IG login wall)
  if (!avatarUrl || !bio) {
    try {
      const threadsUrl = `https://www.threads.com/@${username}`;
      const { html, finalUrl } = await fetchExternalHtml(threadsUrl);
      if (!/\/login/i.test(finalUrl)) {
        const seo = extractSeoPreview(html, finalUrl);
        const isThreadsGeneric =
          !seo.title ||
          /^threads\s*[•·]?\s*(log\s*in|say more)?$/i.test(seo.title.trim()) ||
          isInstagramStaticIcon(seo.coverImageUrl);

        if (!isThreadsGeneric) {
          const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
          let ogDesc = '';
          for (const tag of metaTags) {
            const attrs = parseAttributes(tag);
            const key = (attrs.property || attrs.name || '').toLowerCase().trim();
            if ((key === 'og:description' || key === 'description') && attrs.content && !ogDesc) {
              ogDesc = attrs.content;
            }
          }
          const cleanedTitle = cleanThreadsTitle(seo.title);
          if (!title && cleanedTitle) {
            title = cleanedTitle;
          }
          if (!bio && ogDesc) {
            bio = cleanThreadsBio(ogDesc);
          }
          if (!avatarUrl && seo.coverImageUrl && !isInstagramStaticIcon(seo.coverImageUrl)) {
            avatarUrl = seo.coverImageUrl;
          }
        }
      }
    } catch {
      // Fall through
    }
  }

  // 4. Fallback for IG accounts without Threads: Internet Archive Wayback Machine snapshot
  if (!avatarUrl && !bio) {
    try {
      const wbRes = await fetch(
        `https://archive.org/wayback/available?url=${encodeURIComponent(profileUrl)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(4000),
          headers: { Accept: 'application/json' }
        }
      );
      if (wbRes.ok) {
        const wbJson = (await wbRes.json()) as {
          archived_snapshots?: { closest?: { available?: boolean; url?: string } };
        };
        const rawSnapUrl = wbJson?.archived_snapshots?.closest?.available
          ? wbJson?.archived_snapshots?.closest?.url || ''
          : '';
        const snapUrl = rawSnapUrl.replace(/^http:\/\//i, 'https://');
        if (snapUrl) {
          const { html, finalUrl } = await fetchExternalHtml(snapUrl);
          if (!/\/accounts\/login/i.test(finalUrl)) {
            const seo = extractSeoPreview(html, finalUrl);
            const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
            let ogDesc = '';
            for (const tag of metaTags) {
              const attrs = parseAttributes(tag);
              const key = (attrs.property || attrs.name || '').toLowerCase().trim();
              if ((key === 'og:description' || key === 'description') && attrs.content && !ogDesc) {
                ogDesc = attrs.content;
              }
            }
            if (!title && seo.title && !/^login\s*[•·]/i.test(seo.title)) {
              title = seo.title.replace(/\s*[•·]\s*Instagram photos and videos.*$/i, '').trim();
            }
            if (!bio && ogDesc && !/welcome back to instagram/i.test(ogDesc)) {
              bio = ogDesc;
            }
            if (seo.coverImageUrl && !isInstagramStaticIcon(seo.coverImageUrl)) {
              avatarUrl = seo.coverImageUrl;
            }
          }
        }
      }
    } catch {
      // Ignore Wayback error
    }
  }

  // 5. Google Search Grounding via Gemini API fallback
  if (!avatarUrl || !bio) {
    try {
      const geminiRes = await fetchSocialViaGeminiSearch('instagram', username);
      if (geminiRes) {
        if (!title && geminiRes.title) title = geminiRes.title;
        if (!bio && geminiRes.bio) bio = geminiRes.bio;
        if (!avatarUrl && geminiRes.avatarUrl && !isInstagramStaticIcon(geminiRes.avatarUrl)) {
          avatarUrl = toSafeHttpUrl(geminiRes.avatarUrl, profileUrl);
        }
      }
    } catch {
      // Ignore Gemini fallback error
    }
  }

  return {
    handle: username,
    profileUrl,
    title: title || `@${username}`,
    bio,
    avatarUrl,
    previewImages: [] as string[]
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/gallery-preview', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1024) {
      res.status(400).json({ error: 'A valid gallery URL is required.' });
      return;
    }

    try {
      const { html, finalUrl } = await fetchExternalHtml(rawUrl);
      const preview = extractSeoPreview(html, finalUrl);

      if (finalUrl.toLowerCase().includes('pinterest.')) {
        const boardApi = await fetchPinterestBoardApiPreview(finalUrl);
        if (boardApi) {
          if (boardApi.title && (!preview.title || /^pinterest$/i.test(preview.title.trim()))) {
            preview.title = boardApi.title;
          }
          if (boardApi.previewImages.length > 0) {
            const merged = Array.from(
              new Set([...boardApi.previewImages, ...(preview.previewImages || [])])
            ).slice(0, 4);
            preview.previewImages = merged;
            preview.coverImageUrl = merged[0] || preview.coverImageUrl;
          }
        }
        if (!preview.coverImageUrl || preview.previewImages.length === 0) {
          try {
            const geminiPin = await fetchSocialViaGeminiSearch('pinterest', rawUrl);
            if (geminiPin) {
              if (geminiPin.title && (!preview.title || /^pinterest$/i.test(preview.title.trim()))) {
                preview.title = geminiPin.title;
              }
              if (geminiPin.coverImageUrl && !isPinterestNoiseImage(geminiPin.coverImageUrl)) {
                preview.coverImageUrl = toSafeHttpUrl(geminiPin.coverImageUrl, finalUrl);
              }
              if (geminiPin.previewImages && geminiPin.previewImages.length > 0) {
                const cleanPins = geminiPin.previewImages.filter((u) => !isPinterestNoiseImage(u));
                const merged = Array.from(
                  new Set([...cleanPins, ...(preview.previewImages || [])])
                ).slice(0, 4);
                preview.previewImages = merged;
                if (!preview.coverImageUrl && merged[0]) preview.coverImageUrl = merged[0];
              }
            }
          } catch {
            // Ignore Gemini pin fallback error
          }
        }
      }

      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(preview);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch gallery metadata.';
      res.status(422).json({ error: message });
    }
  });

  app.get('/api/instagram-preview', async (req, res) => {
    const rawHandle = typeof req.query.handle === 'string' ? req.query.handle : '';
    const username = cleanInstagramUsername(rawHandle);
    if (!username) {
      res.status(400).json({ error: 'A valid Instagram handle is required.' });
      return;
    }

    try {
      const preview = await fetchInstagramProfilePreview(username);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(preview);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch Instagram profile preview.';
      res.status(422).json({ error: message });
    }
  });

  app.get('/api/image-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'A valid image URL is required.' });
      return;
    }

    try {
      const { buffer, contentType } = await fetchExternalImage(rawUrl);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to proxy image.';
      res.status(422).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Client Ledger server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
