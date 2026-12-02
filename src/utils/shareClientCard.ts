import { ClientRecord } from '../types';
import { formatDisplayDate } from './clientSearch';
import { isSafeHttpUrl } from './galleryPreview';

export interface ShareClientCardResult {
  filename: string;
  includedImagesCount: number;
  omittedImagesCount: number;
}

interface LoadedImageAsset {
  img: HTMLImageElement;
  objectUrl?: string;
}

const STUDIO_LOGO_URL = './assets/aistudio/MPLOGO-BLACKBACK_5becc5c2.png';
const CANVAS_WIDTH = 1200;
const PAD_X = 52;
const CONTENT_WIDTH = CANVAS_WIDTH - PAD_X * 2;

function slugifyFilename(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'client';
}

function loadImageFromObjectUrl(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to decode.'));
    img.src = objectUrl;
  });
}

async function fetchImageAsAsset(
  fetchUrl: string,
  mode: RequestMode = 'cors'
): Promise<LoadedImageAsset | null> {
  try {
    const res = await fetch(fetchUrl, {
      mode,
      signal: AbortSignal.timeout(6500)
    });
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type && !type.startsWith('image/')) return null;
    const blob = await res.blob();
    if (blob.size === 0) return null;
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await loadImageFromObjectUrl(objectUrl);
      return { img, objectUrl };
    } catch {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
  } catch {
    return null;
  }
}

async function loadCorsSafeImage(rawUrl?: string): Promise<LoadedImageAsset | null> {
  if (!rawUrl) return null;

  // Same-origin local asset (e.g. MP studio logo)
  if (rawUrl.startsWith('./') || rawUrl.startsWith('/')) {
    return fetchImageAsAsset(rawUrl, 'same-origin');
  }

  if (!isSafeHttpUrl(rawUrl)) return null;

  // 1. Try first-party proxy when Express backend is running
  const proxied = await fetchImageAsAsset(
    `./api/image-proxy?url=${encodeURIComponent(rawUrl)}`,
    'same-origin'
  );
  if (proxied) return proxied;

  // 2. Try direct CORS fetch (works on CDNs that allow Access-Control-Allow-Origin)
  const direct = await fetchImageAsAsset(rawUrl, 'cors');
  if (direct) return direct;

  // 3. Static host fallback (GitHub Pages): wsrv.nl CORS image relay
  const relay = await fetchImageAsAsset(
    `https://wsrv.nl/?url=${encodeURIComponent(rawUrl)}&w=1200&output=jpg`,
    'cors'
  );
  if (relay) return relay;

  return null;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 10
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  const targetRatio = w / h;
  const imgRatio = iw / ih;
  let drawW = w;
  let drawH = h;
  let drawX = x;
  let drawY = y;

  if (imgRatio > targetRatio) {
    drawH = h;
    drawW = h * imgRatio;
    drawX = x - (drawW - w) / 2;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    drawY = y - (drawH - h) / 2;
  }

  ctx.fillStyle = '#E5E7EB';
  ctx.fillRect(x, y, w, h);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();

  // Subtle hairline frame
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  if (!text.trim()) return [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = word;
        } else {
          // Break single oversized token
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  if (maxLines && lines.length > maxLines) {
    const truncated = lines.slice(0, maxLines);
    let last = truncated[maxLines - 1] || '';
    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    truncated[maxLines - 1] = `${last}…`;
    return truncated;
  }

  return lines;
}

function drawPinterestCollage(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (images.length === 1) {
    drawCoverImage(ctx, images[0], x, y, w, h, 12);
    return;
  }

  const gap = 8;
  if (images.length === 2) {
    const halfW = (w - gap) / 2;
    drawCoverImage(ctx, images[0], x, y, halfW, h, 10);
    drawCoverImage(ctx, images[1], x + halfW + gap, y, halfW, h, 10);
    return;
  }

  // 3 or 4 images: primary featured pin left + stacked grid right
  const leftW = Math.round(w * 0.56);
  const rightW = w - leftW - gap;
  drawCoverImage(ctx, images[0], x, y, leftW, h, 10);

  if (images.length === 3) {
    const tileH = (h - gap) / 2;
    drawCoverImage(ctx, images[1], x + leftW + gap, y, rightW, tileH, 10);
    drawCoverImage(ctx, images[2], x + leftW + gap, y + tileH + gap, rightW, tileH, 10);
    return;
  }

  // 4 images: top right wide + bottom right 2 squares
  const topH = Math.round((h - gap) * 0.5);
  const bottomH = h - gap - topH;
  const miniW = (rightW - gap) / 2;
  drawCoverImage(ctx, images[1], x + leftW + gap, y, rightW, topH, 10);
  drawCoverImage(ctx, images[2], x + leftW + gap, y + topH + gap, miniW, bottomH, 10);
  drawCoverImage(ctx, images[3], x + leftW + gap + miniW + gap, y + topH + gap, miniW, bottomH, 10);
}

function getStatusColors(status: ClientRecord['status']): { bg: string; text: string } {
  switch (status) {
    case 'Booked':
      return { bg: '#2563EB', text: '#FFFFFF' };
    case 'Inquiry':
      return { bg: '#DC2626', text: '#FFFFFF' };
    case 'Completed':
      return { bg: '#059669', text: '#FFFFFF' };
    default:
      return { bg: '#52525B', text: '#FFFFFF' };
  }
}

export async function downloadClientShareCardJpeg(
  client: ClientRecord
): Promise<ShareClientCardResult> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const cleanPinUrls = Array.from(
    new Set(
      [
        ...(client.pinterestPreviewImages || []),
        ...(client.pinterestCoverUrl ? [client.pinterestCoverUrl] : [])
      ].filter((u) => isSafeHttpUrl(u))
    )
  ).slice(0, 4);

  const cleanIgFeedUrls = Array.from(
    new Set((client.instagramPreviewImages || []).filter((u) => isSafeHttpUrl(u)))
  ).slice(0, 3);
  const hasIgAvatar = Boolean(client.instagramAvatarUrl && isSafeHttpUrl(client.instagramAvatarUrl));
  const hasGallerySource = Boolean(client.pastShootCoverUrl && isSafeHttpUrl(client.pastShootCoverUrl));
  const attemptedExternalCount =
    (hasGallerySource ? 1 : 0) +
    cleanPinUrls.length +
    (hasIgAvatar ? 1 : 0) +
    cleanIgFeedUrls.length;

  const objectUrlsToRevoke: string[] = [];

  try {
    const [logoAsset, galleryAsset, igAvatarAsset, pinAssets, igFeedAssets] = await Promise.all([
      loadCorsSafeImage(STUDIO_LOGO_URL),
      hasGallerySource ? loadCorsSafeImage(client.pastShootCoverUrl) : Promise.resolve(null),
      hasIgAvatar ? loadCorsSafeImage(client.instagramAvatarUrl) : Promise.resolve(null),
      Promise.all(cleanPinUrls.map((u) => loadCorsSafeImage(u))),
      Promise.all(cleanIgFeedUrls.map((u) => loadCorsSafeImage(u)))
    ]);

    if (logoAsset?.objectUrl) objectUrlsToRevoke.push(logoAsset.objectUrl);
    if (galleryAsset?.objectUrl) objectUrlsToRevoke.push(galleryAsset.objectUrl);
    if (igAvatarAsset?.objectUrl) objectUrlsToRevoke.push(igAvatarAsset.objectUrl);
    pinAssets.forEach((a) => {
      if (a?.objectUrl) objectUrlsToRevoke.push(a.objectUrl);
    });
    igFeedAssets.forEach((a) => {
      if (a?.objectUrl) objectUrlsToRevoke.push(a.objectUrl);
    });

    const loadedPinImages = pinAssets
      .filter((a): a is LoadedImageAsset => Boolean(a))
      .map((a) => a.img);
    const loadedIgImages = igFeedAssets
      .filter((a): a is LoadedImageAsset => Boolean(a))
      .map((a) => a.img);

    const loadedGalleryImg = galleryAsset?.img || null;
    const loadedIgAvatarImg = igAvatarAsset?.img || null;
    const includedImagesCount =
      (loadedGalleryImg ? 1 : 0) +
      (loadedIgAvatarImg ? 1 : 0) +
      loadedPinImages.length +
      loadedIgImages.length;
    const omittedImagesCount = Math.max(0, attemptedExternalCount - includedImagesCount);

    // Measure text blocks with an offscreen canvas first so total height fits snugly
    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = CANVAS_WIDTH;
    measureCanvas.height = 100;
    const mctx = measureCanvas.getContext('2d');
    if (!mctx) {
      throw new Error('Could not initialize image canvas.');
    }

    const displayFont = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    const bodyFont = '"DM Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    const monoFont = '"JetBrains Mono", ui-monospace, monospace';

    const fullTitle = client.partnerName
      ? `${client.name} & ${client.partnerName}`
      : client.name;

    mctx.font = `700 38px ${displayFont}`;
    const titleLines = wrapLines(mctx, fullTitle, CONTENT_WIDTH - 280, 2);
    const headerHeight = Math.max(176, 108 + titleLines.length * 46 + 38);

    const hasGallery = Boolean(loadedGalleryImg);
    const hasPinterest = loadedPinImages.length > 0;
    const showVisualStrip = hasGallery || hasPinterest;
    const visualImageHeight = hasGallery && hasPinterest ? 310 : 350;
    const visualSectionHeight = showVisualStrip ? visualImageHeight + 48 : 0;

    const showIgSection = Boolean(loadedIgImages.length > 0 || (loadedIgAvatarImg && client.instagramBio));
    const igRowHeight =
      loadedIgImages.length > 0
        ? (loadedIgAvatarImg || client.instagramBio ? 286 : 230)
        : showIgSection
          ? 104
          : 0;

    const cleanIg = client.instagram ? `@${client.instagram.replace(/^@/, '')}` : '—';
    const displayBudget =
      client.budget ||
      (client.packageValue !== undefined ? `$${client.packageValue.toLocaleString()}` : '—');

    const leftRows: Array<[string, string]> = [
      ['PHONE', client.phone || '—'],
      ['EMAIL', client.email || '—'],
      ['INSTAGRAM', cleanIg],
      ['LOCATION', client.location || 'Not specified']
    ];

    const rightRows: Array<[string, string]> = [
      ['SESSION DATE', client.sessionDate ? formatDisplayDate(client.sessionDate) : 'TBD'],
      ['INQUIRED', formatDisplayDate(client.dateInquired)],
      ['BUDGET', displayBudget],
      ['PLANNER', client.planner || '—'],
      ['LEAD SOURCE', client.referralSource || '—']
    ];

    const colW = (CONTENT_WIDTH - 24) / 2;
    const rowValueMaxW = colW - 168;

    mctx.font = `500 17px ${bodyFont}`;
    const measurePanelHeight = (rows: Array<[string, string]>) => {
      let h = 64; // card header + top/bottom padding
      for (const [, val] of rows) {
        const lines = wrapLines(mctx, val, rowValueMaxW, 2);
        h += Math.max(1, lines.length) * 24 + 12;
      }
      return h;
    };

    const detailsPanelHeight = Math.max(
      measurePanelHeight(leftRows),
      measurePanelHeight(rightRows)
    );

    const tagsText = client.tags.length > 0 ? client.tags.map((t) => `#${t}`).join('   ') : '';
    mctx.font = `500 15px ${monoFont}`;
    const tagLines = tagsText ? wrapLines(mctx, tagsText, CONTENT_WIDTH - 36, 3) : [];
    const tagsBlockHeight = tagLines.length > 0 ? 44 + tagLines.length * 24 : 0;

    const modelingSummaryParts = [
      client.modelingConcept ? `Concept: ${client.modelingConcept}` : '',
      client.modelingLocation ? `Planned Location: ${client.modelingLocation}` : '',
      client.modelingPricing ? `Terms: ${client.modelingPricing}` : ''
    ].filter(Boolean);
    const modelingText = modelingSummaryParts.join('  ·  ');
    mctx.font = `500 16px ${bodyFont}`;
    const modelingLines = modelingText ? wrapLines(mctx, modelingText, CONTENT_WIDTH - 48, 3) : [];
    const modelingBlockHeight =
      modelingLines.length > 0 ? 54 + modelingLines.length * 24 : 0;

    mctx.font = `400 17px ${bodyFont}`;
    const stoodOutLines = client.whatStoodOut
      ? wrapLines(mctx, client.whatStoodOut, CONTENT_WIDTH - 48, 4)
      : [];
    const stoodOutHeight = stoodOutLines.length > 0 ? 54 + stoodOutLines.length * 25 : 0;

    mctx.font = `400 17px ${bodyFont}`;
    const noteLines = client.notes
      ? wrapLines(mctx, client.notes, CONTENT_WIDTH - 48, 16)
      : [];
    const notesBlockHeight =
      noteLines.length > 0 ? 64 + noteLines.length * 26 : 0;

    // Assemble vertical layout positions
    let cursorY = headerHeight + 32;
    const visualY = cursorY;
    if (showVisualStrip) cursorY += visualSectionHeight + 28;

    const igSectionY = cursorY;
    if (showIgSection) cursorY += igRowHeight + 24;

    const detailsY = cursorY;
    cursorY += detailsPanelHeight + 24;

    const tagsY = cursorY;
    if (tagsBlockHeight > 0) cursorY += tagsBlockHeight + 20;

    const modelingY = cursorY;
    if (modelingBlockHeight > 0) cursorY += modelingBlockHeight + 20;

    const stoodOutY = cursorY;
    if (stoodOutHeight > 0) cursorY += stoodOutHeight + 20;

    const notesY = cursorY;
    if (notesBlockHeight > 0) cursorY += notesBlockHeight + 24;

    const footerY = cursorY + 4;
    const totalHeight = footerY + 64;

    // Render final canvas
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = totalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create drawing context.');
    }

    // Card Background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_WIDTH, totalHeight);

    // Header Band
    const headerGrad = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, headerHeight);
    headerGrad.addColorStop(0, '#141416');
    headerGrad.addColorStop(0.65, '#1F1B18');
    headerGrad.addColorStop(1, '#2B211A');
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, headerHeight);

    // Subtle accent divider under header
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(0, headerHeight - 3, CANVAS_WIDTH, 3);

    // Monogram Logo Box
    const logoSize = 74;
    const logoX = PAD_X;
    const logoY = Math.round((headerHeight - logoSize) / 2);
    if (logoAsset?.img) {
      drawCoverImage(ctx, logoAsset.img, logoX, logoY, logoSize, logoSize, 14);
    } else {
      ctx.save();
      drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, 14);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 28px ${displayFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MP', logoX + logoSize / 2, logoY + logoSize / 2 + 1);
      ctx.restore();
    }

    const textStartX = logoX + logoSize + 24;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Kicker
    ctx.fillStyle = '#93C5FD';
    ctx.font = `600 12px ${monoFont}`;
    ctx.fillText(
      `CLIENT LEDGER   ·   ${(client.sessionType || 'CLIENT').toUpperCase()} BRIEF`,
      textStartX,
      46
    );

    // Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 38px ${displayFont}`;
    let titleY = 92;
    for (const line of titleLines) {
      ctx.fillText(line, textStartX, titleY);
      titleY += 46;
    }

    // Header Subtitle
    const headerMetaParts = [
      client.sessionType,
      client.sessionDate ? formatDisplayDate(client.sessionDate) : '',
      client.location || '',
      displayBudget !== '—' ? displayBudget : ''
    ].filter(Boolean);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
    ctx.font = `400 16px ${bodyFont}`;
    const subLines = wrapLines(ctx, headerMetaParts.join('   ·   '), CONTENT_WIDTH - 280, 1);
    if (subLines[0]) {
      ctx.fillText(subLines[0], textStartX, titleY - 6);
    }

    // Status Chip on top right
    const statusColors = getStatusColors(client.status);
    ctx.font = `600 14px ${monoFont}`;
    const statusText = client.status.toUpperCase();
    const statusW = Math.max(104, ctx.measureText(statusText).width + 32);
    const statusX = CANVAS_WIDTH - PAD_X - statusW;
    const statusY = 38;
    drawRoundedRectPath(ctx, statusX, statusY, statusW, 34, 8);
    ctx.fillStyle = statusColors.bg;
    ctx.fill();
    ctx.fillStyle = statusColors.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(statusText, statusX + statusW / 2, statusY + 18);

    if (displayBudget !== '—') {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#FDE68A';
      ctx.font = `600 20px ${monoFont}`;
      ctx.fillText(displayBudget, CANVAS_WIDTH - PAD_X, statusY + 68);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Visual Previews Strip (Past Shoot Gallery + Pinterest Moodboard)
    if (showVisualStrip) {
      if (hasGallery && hasPinterest && loadedGalleryImg) {
        const halfW = (CONTENT_WIDTH - 24) / 2;
        drawCoverImage(ctx, loadedGalleryImg, PAD_X, visualY, halfW, visualImageHeight, 12);
        drawPinterestCollage(
          ctx,
          loadedPinImages,
          PAD_X + halfW + 24,
          visualY,
          halfW,
          visualImageHeight
        );

        ctx.fillStyle = '#4B5563';
        ctx.font = `600 12px ${monoFont}`;
        const galCaption = wrapLines(
          ctx,
          `PAST SHOOT GALLERY${client.pastShootTitle ? `  ·  ${client.pastShootTitle}` : ''}`,
          halfW,
          1
        )[0];
        if (galCaption) {
          ctx.fillText(galCaption, PAD_X, visualY + visualImageHeight + 24);
        }

        const pinCaption = wrapLines(
          ctx,
          `PINTEREST AESTHETIC${client.pinterestTitle ? `  ·  ${client.pinterestTitle}` : ''}`,
          halfW,
          1
        )[0];
        if (pinCaption) {
          ctx.fillText(pinCaption, PAD_X + halfW + 24, visualY + visualImageHeight + 24);
        }
      } else if (hasGallery && loadedGalleryImg) {
        drawCoverImage(ctx, loadedGalleryImg, PAD_X, visualY, CONTENT_WIDTH, visualImageHeight, 12);
        ctx.fillStyle = '#4B5563';
        ctx.font = `600 12px ${monoFont}`;
        const galCaption = wrapLines(
          ctx,
          `PAST SHOOT GALLERY${client.pastShootTitle ? `  ·  ${client.pastShootTitle}` : ''}`,
          CONTENT_WIDTH,
          1
        )[0];
        if (galCaption) {
          ctx.fillText(galCaption, PAD_X, visualY + visualImageHeight + 24);
        }
      } else if (hasPinterest) {
        drawPinterestCollage(ctx, loadedPinImages, PAD_X, visualY, CONTENT_WIDTH, visualImageHeight);
        ctx.fillStyle = '#4B5563';
        ctx.font = `600 12px ${monoFont}`;
        const pinCaption = wrapLines(
          ctx,
          `PINTEREST AESTHETIC BOARD${client.pinterestTitle ? `  ·  ${client.pinterestTitle}` : ''}`,
          CONTENT_WIDTH,
          1
        )[0];
        if (pinCaption) {
          ctx.fillText(pinCaption, PAD_X, visualY + visualImageHeight + 24);
        }
      }
    }

    // Instagram Profile & Feed Preview Section
    if (showIgSection) {
      drawRoundedRectPath(ctx, PAD_X, igSectionY, CONTENT_WIDTH, igRowHeight, 12);
      ctx.fillStyle = '#FAFAFB';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      let innerY = igSectionY + 20;
      if (loadedIgAvatarImg || client.instagramBio || client.instagramTitle) {
        const avSize = 54;
        const avX = PAD_X + 20;
        if (loadedIgAvatarImg) {
          drawCoverImage(ctx, loadedIgAvatarImg, avX, innerY, avSize, avSize, 27);
        }
        const txtX = loadedIgAvatarImg ? avX + avSize + 16 : PAD_X + 20;
        ctx.fillStyle = '#141416';
        ctx.font = `700 17px ${displayFont}`;
        const igHeading = wrapLines(
          ctx,
          client.instagramTitle || cleanIg,
          CONTENT_WIDTH - (txtX - PAD_X) - 180,
          1
        )[0];
        if (igHeading) ctx.fillText(igHeading, txtX, innerY + 22);

        ctx.fillStyle = '#6B7280';
        ctx.font = `400 14px ${bodyFont}`;
        const igSub = wrapLines(
          ctx,
          client.instagramBio || `Instagram ${cleanIg}`,
          CONTENT_WIDTH - (txtX - PAD_X) - 24,
          1
        )[0];
        if (igSub) ctx.fillText(igSub, txtX, innerY + 45);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#2563EB';
        ctx.font = `600 12px ${monoFont}`;
        ctx.fillText('INSTAGRAM PREVIEW', CANVAS_WIDTH - PAD_X - 20, innerY + 22);
        ctx.textAlign = 'left';

        innerY += 72;
      }

      if (loadedIgImages.length > 0) {
        const feedW = CONTENT_WIDTH - 40;
        const gap = 12;
        const count = loadedIgImages.length;
        const tileW = (feedW - gap * (count - 1)) / count;
        const tileH = igSectionY + igRowHeight - innerY - 18;
        loadedIgImages.forEach((img, idx) => {
          drawCoverImage(ctx, img, PAD_X + 20 + idx * (tileW + gap), innerY, tileW, tileH, 10);
        });
      }
    }

    // Two-Column Structured Details
    const drawDetailPanel = (
      x: number,
      y: number,
      w: number,
      h: number,
      heading: string,
      rows: Array<[string, string]>
    ) => {
      drawRoundedRectPath(ctx, x, y, w, h, 12);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#6B7280';
      ctx.font = `600 12px ${monoFont}`;
      ctx.fillText(heading, x + 22, y + 30);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 22, y + 44);
      ctx.lineTo(x + w - 22, y + 44);
      ctx.stroke();

      let rowY = y + 72;
      for (const [label, value] of rows) {
        ctx.fillStyle = '#6B7280';
        ctx.font = `600 12px ${monoFont}`;
        ctx.fillText(label, x + 22, rowY);

        if (label === 'INSTAGRAM' && loadedIgAvatarImg && !showIgSection) {
          drawCoverImage(ctx, loadedIgAvatarImg, x + 146, rowY - 18, 24, 24, 12);
          ctx.fillStyle = '#141416';
          ctx.font = `500 17px ${bodyFont}`;
          const wrappedIg = wrapLines(ctx, value, rowValueMaxW - 32, 1);
          if (wrappedIg[0]) ctx.fillText(wrappedIg[0], x + 178, rowY);
          rowY += 24 + 12;
          continue;
        }

        ctx.fillStyle = value === '—' ? '#9CA3AF' : '#141416';
        ctx.font = `500 17px ${bodyFont}`;
        const wrapped = wrapLines(ctx, value, rowValueMaxW, 2);
        let lineY = rowY;
        for (const wl of wrapped) {
          ctx.fillText(wl, x + 146, lineY);
          lineY += 24;
        }
        rowY += Math.max(1, wrapped.length) * 24 + 12;
      }
    };

    drawDetailPanel(PAD_X, detailsY, colW, detailsPanelHeight, 'CONTACT & LOCATION', leftRows);
    drawDetailPanel(
      PAD_X + colW + 24,
      detailsY,
      colW,
      detailsPanelHeight,
      'PROJECT DETAILS',
      rightRows
    );

    // Tags Row
    if (tagsBlockHeight > 0) {
      drawRoundedRectPath(ctx, PAD_X, tagsY, CONTENT_WIDTH, tagsBlockHeight, 10);
      ctx.fillStyle = '#FAFAFB';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = '#2563EB';
      ctx.font = `600 12px ${monoFont}`;
      ctx.fillText('TAGS', PAD_X + 20, tagsY + 26);

      ctx.fillStyle = '#374151';
      ctx.font = `500 15px ${monoFont}`;
      let ly = tagsY + 52;
      for (const line of tagLines) {
        ctx.fillText(line, PAD_X + 20, ly);
        ly += 24;
      }
    }

    // Modeling Concept Block (if populated)
    if (modelingBlockHeight > 0) {
      drawRoundedRectPath(ctx, PAD_X, modelingY, CONTENT_WIDTH, modelingBlockHeight, 10);
      ctx.fillStyle = '#EFF6FF';
      ctx.fill();
      ctx.strokeStyle = '#BFDBFE';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = '#1D4ED8';
      ctx.font = `600 12px ${monoFont}`;
      ctx.fillText('MODELING SHOOT PLAN', PAD_X + 22, modelingY + 28);

      ctx.fillStyle = '#141416';
      ctx.font = `500 16px ${bodyFont}`;
      let ly = modelingY + 56;
      for (const line of modelingLines) {
        ctx.fillText(line, PAD_X + 22, ly);
        ly += 24;
      }
    }

    // What Stood Out Block
    if (stoodOutHeight > 0) {
      drawRoundedRectPath(ctx, PAD_X, stoodOutY, CONTENT_WIDTH, stoodOutHeight, 10);
      ctx.fillStyle = '#FFFBEB';
      ctx.fill();
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = '#B45309';
      ctx.font = `600 12px ${monoFont}`;
      ctx.fillText('WHAT STOOD OUT TO CLIENT', PAD_X + 22, stoodOutY + 28);

      ctx.fillStyle = '#1F2937';
      ctx.font = `400 17px ${bodyFont}`;
      let ly = stoodOutY + 56;
      for (const line of stoodOutLines) {
        ctx.fillText(line, PAD_X + 22, ly);
        ly += 25;
      }
    }

    // Inquiry Notes Block
    if (notesBlockHeight > 0) {
      drawRoundedRectPath(ctx, PAD_X, notesY, CONTENT_WIDTH, notesBlockHeight, 12);
      ctx.fillStyle = '#FAFAFB';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = '#6B7280';
      ctx.font = `600 12px ${monoFont}`;
      ctx.fillText('INQUIRY MESSAGE & NOTES', PAD_X + 24, notesY + 30);

      ctx.fillStyle = '#1F2937';
      ctx.font = `400 17px ${bodyFont}`;
      let ly = notesY + 62;
      for (const line of noteLines) {
        if (line) ctx.fillText(line, PAD_X + 24, ly);
        ly += 26;
      }
    }

    // Footer Strip
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(PAD_X, footerY);
    ctx.lineTo(CANVAS_WIDTH - PAD_X, footerY);
    ctx.stroke();

    const todayStr = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    ctx.fillStyle = '#6B7280';
    ctx.font = `500 13px ${monoFont}`;
    ctx.fillText(`Client Ledger  ·  Shared ${todayStr}`, PAD_X, footerY + 34);

    const footerLinks = [
      client.pastShootUrl && isSafeHttpUrl(client.pastShootUrl) ? `Gallery: ${client.pastShootUrl}` : '',
      client.pinterest && isSafeHttpUrl(client.pinterest) ? `Pinterest: ${client.pinterest}` : ''
    ]
      .filter(Boolean)
      .join('   ·   ');

    if (footerLinks) {
      ctx.textAlign = 'right';
      const clipped = wrapLines(ctx, footerLinks, 620, 1)[0] || '';
      ctx.fillText(clipped, CANVAS_WIDTH - PAD_X, footerY + 34);
      ctx.textAlign = 'left';
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Browser could not encode JPEG graphic.'));
        },
        'image/jpeg',
        0.92
      );
    });

    const filename = `${slugifyFilename(fullTitle)}-client-card.jpg`;
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);

    return {
      filename,
      includedImagesCount,
      omittedImagesCount
    };
  } finally {
    objectUrlsToRevoke.forEach((url) => URL.revokeObjectURL(url));
  }
}
