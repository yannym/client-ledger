export interface GalleryPreviewResult {
  title: string;
  coverImageUrl: string;
  iconUrl: string;
  resolvedUrl: string;
  previewImages?: string[];
}

const GALLERY_CACHE_KEY = 'AtelierLedger_GalleryCache_v2';
const GALLERY_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

interface CachedGalleryEntry extends GalleryPreviewResult {
  cachedAt: number;
}

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function isPinterestUrl(raw?: string): boolean {
  if (!raw) return false;
  const normalized = normalizeExternalUrl(raw);
  if (!normalized) return false;
  try {
    const host = new URL(normalized).hostname.toLowerCase();
    return host.includes('pinterest.') || host === 'pin.it';
  } catch {
    return false;
  }
}

function loadGalleryCache(): Record<string, CachedGalleryEntry> {
  try {
    const raw = localStorage.getItem(GALLERY_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedGalleryEntry>;
    const now = Date.now();
    const valid: Record<string, CachedGalleryEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && now - (v.cachedAt || 0) < GALLERY_CACHE_TTL_MS) {
        valid[k] = v;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function saveGalleryCache(cache: Record<string, CachedGalleryEntry>) {
  try {
    localStorage.setItem(GALLERY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function isPinterestNoiseImage(url?: string): boolean {
  if (!url) return true;
  return /d53b014d86a6b6761bf649a0ed813c2b/i.test(url);
}

function cleanPreviewList(list?: unknown): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const filtered = list
    .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u) && !isPinterestNoiseImage(u))
    .slice(0, 4);
  return filtered.length > 0 ? filtered : undefined;
}

export async function fetchGalleryPreview(
  rawUrl: string,
  options?: { bypassCache?: boolean }
): Promise<GalleryPreviewResult> {
  const normalizedUrl = normalizeExternalUrl(rawUrl);
  if (!normalizedUrl) {
    throw new Error('Please enter a valid http(s) gallery link.');
  }

  const cache = loadGalleryCache();
  if (!options?.bypassCache && cache[normalizedUrl]) {
    const cached = cache[normalizedUrl];
    if (cached.coverImageUrl || cached.iconUrl || (cached.previewImages && cached.previewImages.length > 0)) {
      return {
        title: cached.title,
        coverImageUrl: cached.coverImageUrl,
        iconUrl: cached.iconUrl,
        resolvedUrl: cached.resolvedUrl,
        previewImages: cleanPreviewList(cached.previewImages)
      };
    }
  }

  const hostname = new URL(normalizedUrl).hostname;
  const fallbackFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`;

  // 1. Primary: First-party server metadata proxy (/api/gallery-preview)
  try {
    const apiRes = await fetch(
      `./api/gallery-preview?url=${encodeURIComponent(normalizedUrl)}`,
      { headers: { Accept: 'application/json' } }
    );
    const contentType = (apiRes.headers.get('content-type') || '').toLowerCase();
    if (apiRes.ok && contentType.includes('application/json')) {
      const data = (await apiRes.json()) as Partial<GalleryPreviewResult>;
      const previewImages = cleanPreviewList(data.previewImages);
      const rawCover = isSafeHttpUrl(data.coverImageUrl) ? data.coverImageUrl! : '';
      const cover = !isPinterestNoiseImage(rawCover) ? rawCover : previewImages?.[0] || '';
      const result: GalleryPreviewResult = {
        title: data.title || '',
        coverImageUrl: cover,
        iconUrl: isSafeHttpUrl(data.iconUrl) ? data.iconUrl! : fallbackFavicon,
        resolvedUrl: isSafeHttpUrl(data.resolvedUrl) ? data.resolvedUrl! : normalizedUrl,
        previewImages
      };
      cache[normalizedUrl] = { ...result, cachedAt: Date.now() };
      saveGalleryCache(cache);
      return result;
    }
  } catch {
    // Fall through to static-host fallback
  }

  // 2. Fallback for static hosting (e.g. GitHub Pages): Microlink public OpenGraph API
  try {
    const mlRes = await fetch(
      `https://api.microlink.io/?url=${encodeURIComponent(normalizedUrl)}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }
    );
    if (mlRes.ok) {
      const mlJson = (await mlRes.json()) as {
        status?: string;
        data?: {
          title?: string;
          url?: string;
          image?: { url?: string };
          logo?: { url?: string };
        };
      };
      const d = mlJson?.data;
      const rawCover = isSafeHttpUrl(d?.image?.url) ? d!.image!.url! : '';
      const cover = !isPinterestNoiseImage(rawCover) ? rawCover : '';
      const result: GalleryPreviewResult = {
        title: d?.title || '',
        coverImageUrl: cover,
        iconUrl: isSafeHttpUrl(d?.logo?.url) ? d!.logo!.url! : fallbackFavicon,
        resolvedUrl: isSafeHttpUrl(d?.url) ? d!.url! : normalizedUrl,
        previewImages: cover ? [cover] : undefined
      };
      if (result.coverImageUrl || result.title) {
        cache[normalizedUrl] = { ...result, cachedAt: Date.now() };
        saveGalleryCache(cache);
      }
      return result;
    }
  } catch {
    // Fall back to domain favicon only
  }

  return {
    title: '',
    coverImageUrl: '',
    iconUrl: fallbackFavicon,
    resolvedUrl: normalizedUrl
  };
}

export async function fetchPinterestPreview(
  rawUrl: string,
  options?: { bypassCache?: boolean }
): Promise<GalleryPreviewResult> {
  const normalizedUrl = normalizeExternalUrl(rawUrl);
  if (!normalizedUrl) {
    throw new Error('Please enter a valid Pinterest link.');
  }

  const cacheKey = `pinterest:${normalizedUrl}`;
  const cache = loadGalleryCache();
  if (!options?.bypassCache && cache[cacheKey]) {
    const cached = cache[cacheKey];
    if (cached.coverImageUrl || (cached.previewImages && cached.previewImages.length > 0)) {
      return {
        title: cached.title,
        coverImageUrl: cached.coverImageUrl,
        iconUrl: cached.iconUrl,
        resolvedUrl: cached.resolvedUrl,
        previewImages: cleanPreviewList(cached.previewImages)
      };
    }
  }

  const baseResult = await fetchGalleryPreview(normalizedUrl, options);

  // If OG metadata did not return a cover image (common on static hosts with pin.it shortlinks),
  // request a desktop board screenshot via Microlink so the board aesthetic is still visible.
  if (!baseResult.coverImageUrl && (!baseResult.previewImages || baseResult.previewImages.length === 0)) {
    try {
      const mlShotRes = await fetch(
        `https://api.microlink.io/?url=${encodeURIComponent(normalizedUrl)}&screenshot=true&viewport.width=1280&viewport.height=900`,
        { headers: { Accept: 'application/json' } }
      );
      if (mlShotRes.ok) {
        const mlJson = (await mlShotRes.json()) as {
          data?: {
            title?: string;
            url?: string;
            image?: { url?: string };
            screenshot?: { url?: string };
            logo?: { url?: string };
          };
        };
        const d = mlJson?.data;
        const shotCover = isSafeHttpUrl(d?.image?.url)
          ? d!.image!.url!
          : isSafeHttpUrl(d?.screenshot?.url)
            ? d!.screenshot!.url!
            : '';
        if (shotCover) {
          const enriched: GalleryPreviewResult = {
            title: baseResult.title || d?.title || '',
            coverImageUrl: shotCover,
            iconUrl: baseResult.iconUrl || (isSafeHttpUrl(d?.logo?.url) ? d!.logo!.url! : ''),
            resolvedUrl: isSafeHttpUrl(d?.url) ? d!.url! : baseResult.resolvedUrl,
            previewImages: [shotCover]
          };
          cache[cacheKey] = { ...enriched, cachedAt: Date.now() };
          saveGalleryCache(cache);
          return enriched;
        }
      }
    } catch {
      // Ignore fallback screenshot error
    }
  }

  if (baseResult.coverImageUrl || (baseResult.previewImages && baseResult.previewImages.length > 0)) {
    cache[cacheKey] = { ...baseResult, cachedAt: Date.now() };
    saveGalleryCache(cache);
  }

  return baseResult;
}

export interface InstagramPreviewResult {
  handle: string;
  profileUrl: string;
  title: string;
  bio: string;
  avatarUrl: string;
  previewImages: string[];
}

export function cleanInstagramHandle(raw?: string): string {
  if (!raw) return '';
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

export function isInstagramStaticIcon(rawUrl?: string): boolean {
  return !rawUrl || /static\.cdninstagram\.com\/rsrc\.php/i.test(rawUrl);
}

export function isInstagramCdnUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host.includes('cdninstagram.com') || host.includes('fbcdn.net');
  } catch {
    return false;
  }
}

export function resolveInstagramImageSrc(rawUrl: string, stage: number): string {
  if (!isSafeHttpUrl(rawUrl) || isInstagramStaticIcon(rawUrl)) return '';
  if (isInstagramCdnUrl(rawUrl)) {
    if (stage === 0) return `./api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
    if (stage === 1) return `https://wsrv.nl/?url=${encodeURIComponent(rawUrl)}&w=900&output=jpg`;
    return '';
  }
  if (stage === 0) return rawUrl;
  if (stage === 1) return `./api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
  return '';
}

interface CachedInstagramEntry extends InstagramPreviewResult {
  cachedAt: number;
}

const IG_CACHE_KEY = 'AtelierLedger_IgCache_v3';

function loadIgCache(): Record<string, CachedInstagramEntry> {
  try {
    const raw = localStorage.getItem(IG_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedInstagramEntry>;
    const now = Date.now();
    const valid: Record<string, CachedInstagramEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && now - (v.cachedAt || 0) < GALLERY_CACHE_TTL_MS) {
        valid[k] = v;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function saveIgCache(cache: Record<string, CachedInstagramEntry>) {
  try {
    localStorage.setItem(IG_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore quota errors
  }
}

function cleanThreadsTitleClient(rawTitle: string): string {
  return rawTitle
    .replace(/\s*[•·]\s*Threads,\s*Say more.*$/i, '')
    .replace(/\s*[•·]\s*Threads.*$/i, '')
    .trim();
}

function cleanThreadsBioClient(rawBio: string): string {
  return rawBio
    .replace(/\s*See the latest conversations with\s*@[^\s.]+\.?$/i, '')
    .trim();
}

function parseJinaThreadsProfileOnly(md: string, handle: string) {
  let title = '';
  let bio = '';
  let avatarUrl = '';

  if (!md || /Threads\s*[•·]\s*Log\s*in/i.test(md.slice(0, 300))) {
    return { title, bio, avatarUrl };
  }

  const titleMatch = md.match(/^Title:\s*(.+)$/m);
  if (titleMatch?.[1]) {
    const cleaned = cleanThreadsTitleClient(titleMatch[1]);
    if (cleaned && !/^threads\b/i.test(cleaned)) {
      title = cleaned;
    }
  }

  const imgMatches = [...md.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
  for (const rawUrl of imgMatches) {
    if (!isSafeHttpUrl(rawUrl) || !/(?:cdninstagram\.com|fbcdn\.net)/i.test(rawUrl)) continue;
    if (isInstagramStaticIcon(rawUrl)) continue;
    if (/\/t\d+\.\d+-19\/|profile_pic/i.test(rawUrl)) {
      if (!avatarUrl || (/s150x150/i.test(avatarUrl) && !/s150x150/i.test(rawUrl))) {
        avatarUrl = rawUrl;
      }
    }
  }

  const avatarLineIdx = md.indexOf('profile picture)');
  if (avatarLineIdx !== -1) {
    const afterAvatar = md.slice(avatarLineIdx + 'profile picture)'.length, avatarLineIdx + 700);
    const bioLines = afterAvatar
      .split('\n')
      .map((line) => line.trim())
      .filter(
        (line) =>
          line &&
          !line.startsWith('[') &&
          !line.startsWith('#') &&
          !line.startsWith('!') &&
          !/^(Follow|Mention|Threads|Replies|Media)$/i.test(line) &&
          line.toLowerCase() !== handle.toLowerCase()
      );
    if (bioLines.length > 0) {
      bio = bioLines.slice(0, 2).join(' · ').slice(0, 280);
    }
  }

  return { title, bio, avatarUrl };
}

export async function fetchInstagramPreview(
  rawHandleOrUrl: string,
  options?: { bypassCache?: boolean }
): Promise<InstagramPreviewResult> {
  const handle = cleanInstagramHandle(rawHandleOrUrl);
  if (!handle) {
    throw new Error('Please enter a valid Instagram handle.');
  }

  const profileUrl = `https://www.instagram.com/${handle}/`;
  const cacheKey = handle.toLowerCase();
  const cache = loadIgCache();

  if (!options?.bypassCache && cache[cacheKey]) {
    const cached = cache[cacheKey];
    const cleanAvatar =
      isSafeHttpUrl(cached.avatarUrl) && !isInstagramStaticIcon(cached.avatarUrl)
        ? cached.avatarUrl
        : '';
    if (cleanAvatar || cached.bio) {
      return {
        handle: cached.handle,
        profileUrl: cached.profileUrl,
        title: cached.title,
        bio: cached.bio,
        avatarUrl: cleanAvatar,
        previewImages: []
      };
    }
  }

  // 1. Primary: First-party server Instagram + Threads + Wayback metadata endpoint
  try {
    const apiRes = await fetch(
      `./api/instagram-preview?handle=${encodeURIComponent(handle)}`,
      { headers: { Accept: 'application/json' } }
    );
    const contentType = (apiRes.headers.get('content-type') || '').toLowerCase();
    if (apiRes.ok && contentType.includes('application/json')) {
      const data = (await apiRes.json()) as Partial<InstagramPreviewResult>;
      const safeAvatar =
        isSafeHttpUrl(data.avatarUrl) && !isInstagramStaticIcon(data.avatarUrl)
          ? data.avatarUrl!
          : '';
      const result: InstagramPreviewResult = {
        handle,
        profileUrl,
        title: (data.title || `@${handle}`).trim(),
        bio: (data.bio || '').trim(),
        avatarUrl: safeAvatar,
        previewImages: []
      };
      if (result.avatarUrl || result.bio) {
        cache[cacheKey] = { ...result, cachedAt: Date.now() };
        saveIgCache(cache);
        return result;
      }
    }
  } catch {
    // Fall through to static host fallback (GitHub Pages)
  }

  // 2. Fallback for static hosting (e.g. GitHub Pages):
  // 2a. Microlink on Meta Threads OpenGraph (returns HD profile pic, name, and bio without IG login wall)
  let resolvedTitle = '';
  let resolvedBio = '';
  let resolvedAvatar = '';

  try {
    const mlRes = await fetch(
      `https://api.microlink.io/?url=${encodeURIComponent(`https://www.threads.com/@${handle}`)}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6500) }
    );
    if (mlRes.ok) {
      const mlJson = (await mlRes.json()) as {
        data?: {
          title?: string;
          description?: string;
          image?: { url?: string };
        };
      };
      const d = mlJson?.data;
      const rawTitle = (d?.title || '').trim();
      const isGenericThreads =
        !rawTitle ||
        /^threads\s*[•·]?\s*(log\s*in|say more)?$/i.test(rawTitle) ||
        isInstagramStaticIcon(d?.image?.url);

      if (!isGenericThreads) {
        const cleaned = cleanThreadsTitleClient(rawTitle);
        if (cleaned) resolvedTitle = cleaned;
        if (d?.description) {
          resolvedBio = cleanThreadsBioClient(d.description);
        }
        if (isSafeHttpUrl(d?.image?.url) && !isInstagramStaticIcon(d?.image?.url)) {
          resolvedAvatar = d!.image!.url!;
        }
      }
    }
  } catch {
    // Fall through
  }

  // 2b. Jina Reader fallback for Threads profile pic + bio if Microlink missed or rate-limited
  if (!resolvedAvatar) {
    try {
      const jinaRes = await fetch(
        `https://r.jina.ai/https://www.threads.com/@${encodeURIComponent(handle)}`,
        { headers: { Accept: 'text/plain' }, signal: AbortSignal.timeout(6500) }
      );
      if (jinaRes.ok) {
        const md = await jinaRes.text();
        const parsed = parseJinaThreadsProfileOnly(md, handle);
        if (!resolvedTitle && parsed.title) resolvedTitle = parsed.title;
        if (!resolvedBio && parsed.bio) resolvedBio = parsed.bio;
        if (parsed.avatarUrl) resolvedAvatar = parsed.avatarUrl;
      }
    } catch {
      // Fall through
    }
  }

  // 2c. Wayback Machine archived Instagram snapshot for accounts without Threads
  if (!resolvedAvatar && !resolvedBio) {
    try {
      const wbRes = await fetch(
        `https://archive.org/wayback/available?url=${encodeURIComponent(profileUrl)}`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500) }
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
          const mlSnapRes = await fetch(
            `https://api.microlink.io/?url=${encodeURIComponent(snapUrl)}`,
            { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6500) }
          );
          if (mlSnapRes.ok) {
            const mlJson = (await mlSnapRes.json()) as {
              data?: {
                title?: string;
                description?: string;
                image?: { url?: string };
              };
            };
            const d = mlJson?.data;
            const rawTitle = (d?.title || '').trim();
            if (rawTitle && !/^login\s*[•·]/i.test(rawTitle)) {
              resolvedTitle = rawTitle
                .replace(/\s*[•·]\s*Instagram photos and videos.*$/i, '')
                .trim();
            }
            if (d?.description && !/welcome back to instagram/i.test(d.description)) {
              resolvedBio = d.description.trim();
            }
            if (isSafeHttpUrl(d?.image?.url) && !isInstagramStaticIcon(d?.image?.url)) {
              resolvedAvatar = d!.image!.url!;
            }
          }
        }
      }
    } catch {
      // Ignore archive fallback error
    }
  }

  const finalResult: InstagramPreviewResult = {
    handle,
    profileUrl,
    title: resolvedTitle || `@${handle}`,
    bio: resolvedBio,
    avatarUrl: resolvedAvatar,
    previewImages: []
  };

  if (finalResult.avatarUrl || finalResult.bio) {
    cache[cacheKey] = { ...finalResult, cachedAt: Date.now() };
    saveIgCache(cache);
  }

  return finalResult;
}

