export interface GalleryPreviewResult {
  title: string;
  coverImageUrl: string;
  iconUrl: string;
  resolvedUrl: string;
  previewImages?: string[];
}

const GALLERY_CACHE_KEY = 'AtelierLedger_GalleryCache_v1';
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

function cleanPreviewList(list?: unknown): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const filtered = list
    .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u))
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
      const cover = isSafeHttpUrl(data.coverImageUrl)
        ? data.coverImageUrl!
        : previewImages?.[0] || '';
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
      { headers: { Accept: 'application/json' } }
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
      const cover = isSafeHttpUrl(d?.image?.url) ? d!.image!.url! : '';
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
  if (!isSafeHttpUrl(rawUrl)) return '';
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

const IG_CACHE_KEY = 'AtelierLedger_IgCache_v1';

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
    if (cached.avatarUrl || cached.previewImages.length > 0 || cached.bio) {
      return {
        handle: cached.handle,
        profileUrl: cached.profileUrl,
        title: cached.title,
        bio: cached.bio,
        avatarUrl: cached.avatarUrl,
        previewImages: cached.previewImages
      };
    }
  }

  // 1. Primary: First-party server Instagram metadata endpoint
  try {
    const apiRes = await fetch(
      `./api/instagram-preview?handle=${encodeURIComponent(handle)}`,
      { headers: { Accept: 'application/json' } }
    );
    const contentType = (apiRes.headers.get('content-type') || '').toLowerCase();
    if (apiRes.ok && contentType.includes('application/json')) {
      const data = (await apiRes.json()) as Partial<InstagramPreviewResult>;
      const result: InstagramPreviewResult = {
        handle,
        profileUrl,
        title: (data.title || `@${handle}`).trim(),
        bio: (data.bio || '').trim(),
        avatarUrl: isSafeHttpUrl(data.avatarUrl) ? data.avatarUrl! : '',
        previewImages: cleanPreviewList(data.previewImages) || []
      };
      if (result.avatarUrl || result.previewImages.length > 0 || result.bio) {
        cache[cacheKey] = { ...result, cachedAt: Date.now() };
        saveIgCache(cache);
        return result;
      }
    }
  } catch {
    // Fall through to static host fallback
  }

  // 2. Fallback for static hosting (e.g. GitHub Pages): Microlink OpenGraph / screenshot
  let mlTitle = `@${handle}`;
  let mlBio = '';
  let mlAvatar = '';
  const mlImages: string[] = [];

  try {
    const mlRes = await fetch(
      `https://api.microlink.io/?url=${encodeURIComponent(profileUrl)}`,
      { headers: { Accept: 'application/json' } }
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
      if (rawTitle && !/^login\s*[•·]/i.test(rawTitle)) {
        mlTitle = rawTitle.replace(/\s*[•·]\s*Instagram photos and videos.*$/i, '').trim();
      }
      if (d?.description && !/welcome back to instagram/i.test(d.description)) {
        mlBio = d.description.trim();
      }
      if (isSafeHttpUrl(d?.image?.url)) {
        mlAvatar = d!.image!.url!;
      }
    }
  } catch {
    // Try screenshot fallback below
  }

  if (!mlAvatar && mlImages.length === 0) {
    try {
      const mlShotRes = await fetch(
        `https://api.microlink.io/?url=${encodeURIComponent(profileUrl)}&screenshot=true&viewport.width=1280&viewport.height=900`,
        { headers: { Accept: 'application/json' } }
      );
      if (mlShotRes.ok) {
        const mlJson = (await mlShotRes.json()) as {
          data?: {
            title?: string;
            description?: string;
            image?: { url?: string };
            screenshot?: { url?: string };
          };
        };
        const d = mlJson?.data;
        const shotUrl = isSafeHttpUrl(d?.screenshot?.url) ? d!.screenshot!.url! : '';
        if (shotUrl) {
          mlImages.push(shotUrl);
        }
        if (!mlAvatar && isSafeHttpUrl(d?.image?.url)) {
          mlAvatar = d!.image!.url!;
        }
      }
    } catch {
      // Ignore screenshot failure
    }
  }

  const finalResult: InstagramPreviewResult = {
    handle,
    profileUrl,
    title: mlTitle,
    bio: mlBio,
    avatarUrl: mlAvatar,
    previewImages: mlImages
  };

  if (finalResult.avatarUrl || finalResult.previewImages.length > 0 || finalResult.bio) {
    cache[cacheKey] = { ...finalResult, cachedAt: Date.now() };
    saveIgCache(cache);
  }

  return finalResult;
}

