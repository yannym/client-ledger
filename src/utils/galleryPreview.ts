export interface GalleryPreviewResult {
  title: string;
  coverImageUrl: string;
  iconUrl: string;
  resolvedUrl: string;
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
    if (cached.coverImageUrl || cached.iconUrl) {
      return {
        title: cached.title,
        coverImageUrl: cached.coverImageUrl,
        iconUrl: cached.iconUrl,
        resolvedUrl: cached.resolvedUrl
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
    if (apiRes.ok) {
      const data = (await apiRes.json()) as Partial<GalleryPreviewResult>;
      const result: GalleryPreviewResult = {
        title: data.title || '',
        coverImageUrl: isSafeHttpUrl(data.coverImageUrl) ? data.coverImageUrl! : '',
        iconUrl: isSafeHttpUrl(data.iconUrl) ? data.iconUrl! : fallbackFavicon,
        resolvedUrl: isSafeHttpUrl(data.resolvedUrl) ? data.resolvedUrl! : normalizedUrl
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
      const result: GalleryPreviewResult = {
        title: d?.title || '',
        coverImageUrl: isSafeHttpUrl(d?.image?.url) ? d!.image!.url! : '',
        iconUrl: isSafeHttpUrl(d?.logo?.url) ? d!.logo!.url! : fallbackFavicon,
        resolvedUrl: isSafeHttpUrl(d?.url) ? d!.url! : normalizedUrl
      };
      cache[normalizedUrl] = { ...result, cachedAt: Date.now() };
      saveGalleryCache(cache);
      return result;
    }
  } catch {
    // Fall back to domain favicon only (never generate or use fake stock placeholders)
  }

  return {
    title: '',
    coverImageUrl: '',
    iconUrl: fallbackFavicon,
    resolvedUrl: normalizedUrl
  };
}
