import express from 'express';
import { createServer as createViteServer } from 'vite';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_HTML_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 7000;
const MAX_REDIRECTS = 3;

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
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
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

  const coverImageUrl = toSafeHttpUrl(rawCover, finalUrl);
  const parsedFinal = new URL(finalUrl);
  const iconUrl =
    toSafeHttpUrl(rawIcon, finalUrl) ||
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsedFinal.hostname)}&sz=128`;

  return {
    title,
    coverImageUrl,
    iconUrl,
    resolvedUrl: finalUrl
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
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(preview);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch gallery metadata.';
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
