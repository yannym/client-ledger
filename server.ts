import express from 'express';
import { createServer as createViteServer } from 'vite';
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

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
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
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

    const chunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as Array<{
      web?: { uri?: string };
      uri?: string;
    }>;
    const foundImages: string[] = [];
    for (const chunk of chunks) {
      const uri = chunk?.web?.uri || chunk?.uri;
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
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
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
const MAX_REDIRECTS = 8;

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

function isPinterestHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'pin.it' || host === 'pinterest.com' || host.endsWith('.pinterest.com') || host.includes('pinterest.');
}

function isPinterestNoiseImage(url: string): boolean {
  if (!url) return true;
  if (/d53b014d86a6b6761bf649a0ed813c2b/i.test(url)) return true;
  if (/default_open_graph|facebook_share_image|logo_transparent|s\.pinimg\.com\/webapp\//i.test(url)) {
    return true;
  }
  if (/\/(30x30|50x50|60x60|75x75|140x140)(?:_RS)?\//i.test(url)) return true;
  return false;
}

function getPinterestUrlRank(url: string): number {
  if (/\/originals\//i.test(url)) return 7;
  if (/\/1200x\//i.test(url)) return 6;
  if (/\/736x\//i.test(url)) return 5;
  if (/\/564x\//i.test(url)) return 4;
  if (/\/474x\//i.test(url)) return 3;
  if (/\/236x\//i.test(url)) return 2;
  if (/\/200x150\//i.test(url)) return 1;
  return 0;
}

function mergeUniquePinterestImages(...lists: Array<string[] | undefined>): string[] {
  const byKey = new Map<string, { url: string; rank: number }>();
  const order: string[] = [];

  for (const list of lists) {
    if (!list) continue;
    for (const rawUrl of list) {
      if (!rawUrl) continue;
      const clean = rawUrl.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').trim();
      if (!/^https:\/\/i\.pinimg\.com\//i.test(clean) || isPinterestNoiseImage(clean)) continue;
      const fileKey = clean.split('/').pop()?.split('?')[0]?.toLowerCase() || clean.toLowerCase();
      const rank = getPinterestUrlRank(clean);
      const existing = byKey.get(fileKey);
      if (!existing) {
        byKey.set(fileKey, { url: clean, rank });
        order.push(fileKey);
      } else if (rank > existing.rank) {
        byKey.set(fileKey, { url: clean, rank });
      }
    }
  }

  return order
    .map((key) => byKey.get(key)!.url)
    .slice(0, 4);
}

function cleanPinterestTitle(rawTitle: string, twitterTitle?: string): string {
  const tw = (twitterTitle || '').trim();
  if (tw && !/^pinterest$/i.test(tw)) {
    return tw;
  }
  const og = (rawTitle || '').trim();
  if (!og || /^pinterest$/i.test(og)) return '';
  const ideasMatch = og.match(/^\d+\+?\s+(.+?)\s+ideas(?:\s+in\s+\d{4})?\s*(?:\|.*)?$/i);
  if (ideasMatch?.[1]) {
    return ideasMatch[1].trim();
  }
  return og.replace(/\s*\|\s*Pinterest.*$/i, '').trim();
}

function extractPinterestPinImages(html: string, primaryCover: string): string[] {
  const matches =
    html.match(
      /https?:\\?\/\\?\/i\.pinimg\.com\\?\/(?:originals|1200x|736x|564x|474x|236x|200x150|custom_covers\\?\/200x150)\\?\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)/gi
    ) || [];
  return mergeUniquePinterestImages(primaryCover ? [primaryCover] : [], matches);
}

async function fetchPinterestOembed(boardUrl: string): Promise<{ title?: string; author?: string } | null> {
  try {
    const parsed = new URL(boardUrl);
    if (!isPinterestHost(parsed.hostname)) return null;
    const cleanUrl = `${parsed.origin}${parsed.pathname}`;
    const res = await fetch(
      `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(cleanUrl)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
          Accept: 'application/json'
        }
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    const title = (data.title || '').trim();
    const author = (data.author_name || '').trim();
    if (!title && !author) return null;
    return {
      title: title && !/^pinterest$/i.test(title) ? title : undefined,
      author: author || undefined
    };
  } catch {
    return null;
  }
}

async function fetchPinterestBoardApiPreview(boardUrl: string): Promise<{
  title?: string;
  previewImages: string[];
} | null> {
  try {
    const parsed = new URL(boardUrl);
    if (!parsed.hostname.toLowerCase().includes('pinterest.')) return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;
    const [username, slug] = segments;
    if (
      !username ||
      ['pin', 'ideas', 'search', 'explore', 'today', '_', 'url_shortener'].includes(
        username.toLowerCase()
      )
    ) {
      return null;
    }

    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'x-pinterest-pws-handler': slug ? 'www/[username]/[slug].js' : 'www/[username].js',
      Accept: 'application/json'
    };

    // User profile URL (/username/ or /username/_saved/): pull top public board covers
    if (!slug || slug.startsWith('_')) {
      const boardsRes = await fetch(
        `https://www.pinterest.com/resource/BoardsResource/get/?source_url=${encodeURIComponent(
          `/${username}/`
        )}&data=${encodeURIComponent(
          JSON.stringify({ options: { username, page_size: 6, field_set_key: 'profile_grid_item' } })
        )}`,
        { method: 'GET', headers, signal: AbortSignal.timeout(5000) }
      );
      if (!boardsRes.ok) return null;
      const boardsJson = (await boardsRes.json()) as {
        resource_response?: {
          data?: Array<{
            image_cover_hd_url?: string;
            image_cover_url?: string;
            cover_images?: Array<{ url?: string }>;
          }>;
        };
      };
      const covers: string[] = [];
      for (const b of boardsJson?.resource_response?.data || []) {
        const u = b.image_cover_hd_url || b.image_cover_url || b.cover_images?.[0]?.url;
        if (u) covers.push(u);
      }
      const previewImages = mergeUniquePinterestImages(covers);
      return previewImages.length > 0 ? { previewImages } : null;
    }

    const sourcePath = `/${username}/${slug}/`;
    const inviteCode = parsed.searchParams.get('invite_code') || undefined;
    const boardOptions: Record<string, string> = {
      username,
      slug,
      field_set_key: 'detailed'
    };
    if (inviteCode) {
      boardOptions.invite_code = inviteCode;
    }

    const boardRes = await fetch(
      `https://www.pinterest.com/resource/BoardResource/get/?source_url=${encodeURIComponent(
        sourcePath
      )}&data=${encodeURIComponent(JSON.stringify({ options: boardOptions }))}`,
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

    const collected: string[] = [];
    const sizes = ['736x', '474x', '564x', '236x'];
    for (const sz of sizes) {
      for (const item of boardData.images?.[sz] || []) {
        if (item?.url) collected.push(item.url);
      }
    }

    if (mergeUniquePinterestImages(collected).length < 3 && boardData.id) {
      try {
        const feedOptions: Record<string, string | number> = {
          board_id: boardData.id,
          page_size: 8
        };
        if (inviteCode) {
          feedOptions.invite_code = inviteCode;
        }
        const feedRes = await fetch(
          `https://www.pinterest.com/resource/BoardFeedResource/get/?source_url=${encodeURIComponent(
            sourcePath
          )}&data=${encodeURIComponent(JSON.stringify({ options: feedOptions }))}`,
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
            if (url) collected.push(url);
          }
        }
      } catch {
        // Keep images already collected from BoardResource
      }
    }

    return {
      title: (boardData.name || '').trim() || undefined,
      previewImages: mergeUniquePinterestImages(collected)
    };
  } catch {
    return null;
  }
}

function isPicTimeLikeUrl(rawUrl: string): boolean {
  const low = rawUrl.toLowerCase();
  return low.includes('pic-time.com') || low.includes('mishchukphoto.com') || low.includes('galleries.');
}

function extractFallbackCoverImage(html: string, finalUrl: string): string {
  const linkImgMatch =
    html.match(/<link[^>]+rel=["']?image_src["']?[^>]+href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']?image_src["']?/i);
  if (linkImgMatch?.[1]) {
    const resolved = toSafeHttpUrl(decodeHtmlEntities(linkImgMatch[1]), finalUrl);
    if (resolved) return resolved;
  }

  const picTimeHomepageMatch = html.match(
    /https?:\/\/[^\s"'<>]+?\/homepage\/(?:highres|mediumres|smallres)\/homepage\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/i
  );
  if (picTimeHomepageMatch?.[0]) {
    const resolved = toSafeHttpUrl(decodeHtmlEntities(picTimeHomepageMatch[0]), finalUrl);
    if (resolved) return resolved;
  }

  const jsonLdScripts = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const scriptTag of jsonLdScripts) {
    const jsonBody = scriptTag.replace(/<\/?script[^>]*>/gi, '').trim();
    if (!jsonBody) continue;
    try {
      const parsed = JSON.parse(jsonBody) as Record<string, unknown>;
      const img = parsed.image;
      const candidate =
        typeof img === 'string'
          ? img
          : Array.isArray(img) && typeof img[0] === 'string'
            ? img[0]
            : typeof img === 'object' && img !== null && typeof (img as { url?: unknown }).url === 'string'
              ? ((img as { url: string }).url)
              : '';
      const resolved = toSafeHttpUrl(candidate, finalUrl);
      if (resolved) return resolved;
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  return '';
}

function extractSeoPreview(html: string, finalUrl: string, startUrl?: string) {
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

  const parsedFinal = new URL(finalUrl);
  const isPinterest = isPinterestHost(parsedFinal.hostname);

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle =
    metaMap['og:title'] ||
    metaMap['twitter:title'] ||
    (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '');
  const title = isPinterest
    ? cleanPinterestTitle(rawTitle, metaMap['twitter:title'])
    : rawTitle;

  const rawCover =
    metaMap['og:image:secure_url'] ||
    metaMap['og:image'] ||
    metaMap['twitter:image:src'] ||
    metaMap['twitter:image'] ||
    metaMap['image'] ||
    '';

  let coverImageUrl = toSafeHttpUrl(rawCover, finalUrl) || extractFallbackCoverImage(html, finalUrl);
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

  const description = metaMap['og:description'] || metaMap['twitter:description'] || metaMap['description'] || '';

  let resolvedUrl = finalUrl;
  if (isPicTimeLikeUrl(resolvedUrl) || (startUrl && isPicTimeLikeUrl(startUrl))) {
    try {
      const pFinal = new URL(resolvedUrl);
      const pStart = startUrl ? new URL(startUrl) : null;
      const startWasShortlink =
        pStart &&
        !pStart.pathname.includes('/login') &&
        !pStart.pathname.startsWith('/client/');
      if (startWasShortlink) {
        // Keep the permanent shareable invite shortlink (e.g. galleries.mishchukphoto.com/M51sk5m6FW4k0)
        resolvedUrl = startUrl!;
      } else if (pFinal.pathname.includes('/login')) {
        // If user pasted a /login URL, preserve invitePToken2 if present and drop /login & redirect_back
        pFinal.pathname = pFinal.pathname.replace(/\/login\/?$/, '');
        const token = pFinal.searchParams.get('invitePToken2');
        pFinal.search = token ? `?invitePToken2=${encodeURIComponent(token)}` : '';
        resolvedUrl = pFinal.toString().replace(/\/+$/, '');
      }
    } catch {
      // Keep finalUrl on parse failure
    }
  }

  return {
    title,
    description,
    coverImageUrl,
    iconUrl,
    resolvedUrl,
    previewImages
  };
}

const LINK_PREVIEW_USER_AGENTS = [
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'WhatsApp/2.23.20.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
];

function extractSoftRedirectUrl(html: string, currentUrl: string): string {
  const refreshMatch = html.match(
    /<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url=([^"'\s>]+)/i
  );
  if (refreshMatch?.[1]) {
    const resolved = toSafeHttpUrl(decodeHtmlEntities(refreshMatch[1]), currentUrl);
    if (resolved && resolved !== currentUrl) return resolved;
  }

  const parsedCurrent = new URL(currentUrl);
  if (parsedCurrent.hostname.toLowerCase() === 'pin.it') {
    const canonicalMatch =
      html.match(/<link[^>]+rel=["']?canonical["']?[^>]+href=["']([^"']+)["']/i) ||
      html.match(/property=["']og:url["'][^>]+content=["']([^"']+)["']/i);
    if (canonicalMatch?.[1]) {
      const resolved = toSafeHttpUrl(decodeHtmlEntities(canonicalMatch[1]), currentUrl);
      if (resolved && !resolved.startsWith('https://pin.it')) {
        return resolved;
      }
    }
  }
  return '';
}

async function fetchExternalHtmlWithUa(
  startUrl: string,
  userAgent: string
): Promise<{ html: string; finalUrl: string }> {
  let currentUrl = (await assertSafeExternalUrl(startUrl)).toString();
  const cookieJar = new Map<string, string>();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const cookieHeader = Array.from(cookieJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        ...(cookieHeader ? { Cookie: cookieHeader } : {})
      }
    });

    const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(response.headers) : [];
    for (const rawCookie of setCookies) {
      const pair = rawCookie.split(';')[0];
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        cookieJar.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
      }
    }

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
    let html: string;
    if (!reader) {
      html = await response.text();
    } else {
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
      html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    }

    const softRedirect = extractSoftRedirectUrl(html, currentUrl);
    if (softRedirect && hop < MAX_REDIRECTS) {
      currentUrl = (await assertSafeExternalUrl(softRedirect)).toString();
      continue;
    }

    return { html, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects while fetching gallery URL.');
}

function getGalleryUrlCandidates(startUrl: string): string[] {
  const candidates = [startUrl];
  try {
    const parsed = new URL(startUrl);
    if (isPicTimeLikeUrl(startUrl)) {
      if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
        const noSlash = new URL(startUrl);
        noSlash.pathname = noSlash.pathname.replace(/\/+$/, '');
        candidates.push(noSlash.toString());
      }
      if (/\/(?:gallery|photos|store|prints)\/?$/i.test(parsed.pathname)) {
        const parent = new URL(startUrl);
        parent.pathname = parent.pathname.replace(/\/(?:gallery|photos|store|prints)\/?$/i, '') || '/';
        candidates.push(parent.toString());
      }
    }
  } catch {
    // Keep original candidate
  }
  return Array.from(new Set(candidates));
}

async function fetchExternalHtml(
  startUrl: string
): Promise<{ html: string; finalUrl: string; sourceUrl: string }> {
  let lastResult: { html: string; finalUrl: string; sourceUrl: string } | null = null;
  let lastError: unknown = null;
  const urlCandidates = getGalleryUrlCandidates(startUrl);

  for (const candidateUrl of urlCandidates) {
    for (const ua of LINK_PREVIEW_USER_AGENTS) {
      try {
        const result = await fetchExternalHtmlWithUa(candidateUrl, ua);
        const enriched = { ...result, sourceUrl: candidateUrl };
        lastResult = enriched;
        const seo = extractSeoPreview(result.html, result.finalUrl, candidateUrl);
        const hasRealCover =
          Boolean(seo.coverImageUrl) && !isInstagramStaticIcon(seo.coverImageUrl);
        if (hasRealCover || seo.previewImages.length > 0) {
          return enriched;
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  if (lastResult) return lastResult;
  throw lastError instanceof Error ? lastError : new Error('Unable to fetch gallery metadata.');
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
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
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

function applyInstagramHtmlPreview(
  html: string,
  finalUrl: string,
  state: { title: string; bio: string; avatarUrl: string }
): void {
  if (/\/accounts\/login/i.test(finalUrl)) return;
  const seo = extractSeoPreview(html, finalUrl);
  if (!state.title && seo.title && !/^login\s*[•·]/i.test(seo.title)) {
    state.title = seo.title.replace(/\s*[•·]\s*Instagram photos and videos.*$/i, '').trim();
  }
  if (!state.bio && seo.description && !/welcome back to instagram/i.test(seo.description)) {
    state.bio = seo.description;
  }
  if (seo.coverImageUrl && !isInstagramStaticIcon(seo.coverImageUrl)) {
    state.avatarUrl = seo.coverImageUrl;
  }
}

const STORYNAV_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
let storyNavSession: { csrf: string; cookieHeader: string; fetchedAt: number } | null = null;
const STORYNAV_SESSION_TTL_MS = 4 * 60 * 1000;

async function getStoryNavSession(forceRefresh = false) {
  if (
    !forceRefresh &&
    storyNavSession &&
    Date.now() - storyNavSession.fetchedAt < STORYNAV_SESSION_TTL_MS &&
    storyNavSession.csrf &&
    storyNavSession.cookieHeader
  ) {
    return storyNavSession;
  }

  const pageRes = await fetch('https://storynavigation.com/', {
    method: 'GET',
    signal: AbortSignal.timeout(6000),
    headers: {
      'User-Agent': STORYNAV_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml'
    }
  });
  if (!pageRes.ok) {
    throw new Error(`StoryNavigation returned HTTP ${pageRes.status}`);
  }
  const getSetCookie = (pageRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(pageRes.headers) : [];
  const cookieHeader = setCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
  const html = await pageRes.text();
  const csrf = html.match(/name=["']csrf-token["']\s+content=["']([^"']+)["']/i)?.[1] || '';
  if (!csrf || !cookieHeader) {
    throw new Error('StoryNavigation session tokens unavailable');
  }
  storyNavSession = { csrf, cookieHeader, fetchedAt: Date.now() };
  return storyNavSession;
}

async function fetchStoryNavigationProfile(username: string): Promise<{
  title?: string;
  bio?: string;
  avatarUrl?: string;
} | null> {
  const profileUrl = `https://www.instagram.com/${username}/`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const session = await getStoryNavSession(attempt > 0);
    const res = await fetch('https://storynavigation.com/get-user-profile', {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent': STORYNAV_USER_AGENT,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-TOKEN': session.csrf,
        Cookie: session.cookieHeader,
        Origin: 'https://storynavigation.com',
        Referer: `https://storynavigation.com/user/${encodeURIComponent(username)}`
      },
      body: JSON.stringify({ userName: username })
    });

    if ((res.status === 403 || res.status === 419) && attempt === 0) {
      storyNavSession = null;
      continue;
    }

    if (!res.ok) return null;

    const json = (await res.json()) as {
      found?: boolean;
      accountInfo?: {
        username?: string;
        fullName?: string;
        biography?: string;
        profilePicUrl?: string;
      };
    };

    const info = json?.accountInfo;
    if (!json?.found || !info || Array.isArray(info)) return null;

    let decodedAvatar = '';
    if (typeof info.profilePicUrl === 'string' && info.profilePicUrl.trim()) {
      const rawB64 = info.profilePicUrl.trim();
      if (/^https?:\/\//i.test(rawB64)) {
        decodedAvatar = toSafeHttpUrl(rawB64, profileUrl);
      } else {
        try {
          const decoded = Buffer.from(rawB64, 'base64').toString('utf8').trim();
          decodedAvatar = toSafeHttpUrl(decoded, profileUrl);
        } catch {
          decodedAvatar = '';
        }
      }
      if (isInstagramStaticIcon(decodedAvatar)) {
        decodedAvatar = '';
      }
    }

    const fullName = typeof info.fullName === 'string' ? info.fullName.trim() : '';
    const title = fullName ? `${fullName} (@${username})` : '';
    const bio = typeof info.biography === 'string' ? info.biography.trim() : '';

    if (!decodedAvatar && !bio && !title) return null;
    return {
      title: title || undefined,
      bio: bio || undefined,
      avatarUrl: decodedAvatar || undefined
    };
  }

  return null;
}

async function fetchInstagramProfilePreview(username: string) {
  const profileUrl = `https://www.instagram.com/${username}/`;
  const state = { title: '', bio: '', avatarUrl: '' };

  // 1. Try Instagram web_profile_info public JSON endpoint (returns HD avatar & bio when not rate-limited)
  try {
    const apiRes = await fetch(
      `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(3000),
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
        state.title = fullName ? `${fullName} (@${username})` : `@${username}`;
        state.bio = (u.biography || '').trim();
        const rawAvatar = u.profile_pic_url_hd || u.profile_pic_url || '';
        const safeAvatar = toSafeHttpUrl(rawAvatar, profileUrl);
        if (!isInstagramStaticIcon(safeAvatar)) {
          state.avatarUrl = safeAvatar;
        }
      }
    }
  } catch {
    // Fall through
  }

  // 2. Fallback: Fetch Instagram OpenGraph HTML directly
  if (!state.avatarUrl) {
    try {
      const { html, finalUrl } = await fetchExternalHtml(profileUrl);
      applyInstagramHtmlPreview(html, finalUrl, state);
    } catch {
      // Fall through to Meta Threads
    }
  }

  // 3. Meta Threads mirror (shares identical Instagram username, HD profile pic, full name, and bio without IG login wall)
  if (!state.avatarUrl || !state.bio) {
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
          const cleanedTitle = cleanThreadsTitle(seo.title);
          if (!state.title && cleanedTitle) {
            state.title = cleanedTitle;
          }
          if (!state.bio && seo.description) {
            state.bio = cleanThreadsBio(seo.description);
          }
          if (!state.avatarUrl && seo.coverImageUrl && !isInstagramStaticIcon(seo.coverImageUrl)) {
            state.avatarUrl = seo.coverImageUrl;
          }
        }
      }
    } catch {
      // Fall through
    }
  }

  // 4. Public Instagram profile mirror fallback (works for public IG accounts without a Threads profile)
  if (!state.avatarUrl || !state.bio) {
    try {
      const snRes = await fetchStoryNavigationProfile(username);
      if (snRes) {
        if (!state.title && snRes.title) state.title = snRes.title;
        if (!state.bio && snRes.bio) state.bio = snRes.bio;
        if (!state.avatarUrl && snRes.avatarUrl) state.avatarUrl = snRes.avatarUrl;
      }
    } catch {
      // Fall through to Wayback
    }
  }

  // 5. Fallback for IG accounts without Threads: Internet Archive Wayback Machine snapshot
  if (!state.avatarUrl && !state.bio) {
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
          applyInstagramHtmlPreview(html, finalUrl, state);
        }
      }
    } catch {
      // Ignore Wayback error
    }
  }

  // 6. Google Search Grounding via Gemini API fallback
  if (!state.avatarUrl || !state.bio) {
    try {
      const geminiRes = await fetchSocialViaGeminiSearch('instagram', username);
      if (geminiRes) {
        if (!state.title && geminiRes.title) state.title = geminiRes.title;
        if (!state.bio && geminiRes.bio) state.bio = geminiRes.bio;
        if (!state.avatarUrl && geminiRes.avatarUrl && !isInstagramStaticIcon(geminiRes.avatarUrl)) {
          state.avatarUrl = toSafeHttpUrl(geminiRes.avatarUrl, profileUrl);
        }
      }
    } catch {
      // Ignore Gemini fallback error
    }
  }

  return {
    handle: username,
    profileUrl,
    title: state.title || `@${username}`,
    bio: state.bio,
    avatarUrl: state.avatarUrl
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
      const { html, finalUrl, sourceUrl } = await fetchExternalHtml(rawUrl);
      const preview = extractSeoPreview(html, finalUrl, sourceUrl);
      const parsedFinal = new URL(finalUrl);

      if (isPinterestHost(parsedFinal.hostname)) {
        const cleanPath = parsedFinal.pathname.replace(/\/+$/, '');
        const isGenericHomepage = cleanPath === '' || /^\/login/i.test(cleanPath);

        if (isGenericHomepage) {
          preview.title = '';
          preview.coverImageUrl = '';
          preview.previewImages = [];
        } else {
          const [boardApi, oembed] = await Promise.all([
            fetchPinterestBoardApiPreview(finalUrl),
            !preview.title ? fetchPinterestOembed(finalUrl) : Promise.resolve(null)
          ]);

          if (oembed?.title && (!preview.title || /^pinterest$/i.test(preview.title.trim()))) {
            preview.title = oembed.title;
          }

          if (boardApi) {
            if (boardApi.title && (!preview.title || /^pinterest$/i.test(preview.title.trim()))) {
              preview.title = boardApi.title;
            }
            if (boardApi.previewImages.length > 0) {
              const merged = mergeUniquePinterestImages(
                boardApi.previewImages,
                preview.previewImages
              );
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
                const geminiCover =
                  geminiPin.coverImageUrl && !isPinterestNoiseImage(geminiPin.coverImageUrl)
                    ? toSafeHttpUrl(geminiPin.coverImageUrl, finalUrl)
                    : '';
                const merged = mergeUniquePinterestImages(
                  geminiPin.previewImages,
                  geminiCover ? [geminiCover] : [],
                  preview.previewImages
                );
                if (merged.length > 0) {
                  preview.previewImages = merged;
                  preview.coverImageUrl = merged[0];
                } else if (geminiCover) {
                  preview.coverImageUrl = geminiCover;
                }
              }
            } catch {
              // Ignore Gemini pin fallback error
            }
          }
        }
      }

      const { description: _description, ...galleryPreview } = preview;
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(galleryPreview);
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
      const bypass = Boolean(req.query.refresh || req.query._t);
      res.setHeader(
        'Cache-Control',
        preview.avatarUrl && !bypass ? 'public, max-age=1800' : 'no-store'
      );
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

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { ws: false } : { hmr: { server: httpServer } })
      },
      ...(hmrDisabled
        ? {
            plugins: [
              {
                name: 'disable-hmr-client-ws',
                enforce: 'post' as const,
                transform(code: string, id: string) {
                  if (
                    id.endsWith('/vite/dist/client/client.mjs') ||
                    id.endsWith('\\vite\\dist\\client\\client.mjs')
                  ) {
                    return code
                      .replace('console.debug("[vite] connecting...");', '/* HMR disabled */')
                      .replace(
                        'transport.connect(createHMRHandler(handleMessage));',
                        '/* HMR WebSocket disabled */'
                      )
                      .replace('ws.send(JSON.stringify(data));', 'ws?.send(JSON.stringify(data));');
                  }
                  return null;
                }
              }
            ]
          }
        : {}),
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

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${PORT} is already in use. Stop the existing server first (Ctrl+C in its Terminal window, or run: lsof -ti :${PORT} | xargs kill).`
      );
      process.exit(1);
    }
    throw err;
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Client Ledger server running at http://localhost:${PORT} (listening on 0.0.0.0:${PORT})`);
  });
}

void startServer();
