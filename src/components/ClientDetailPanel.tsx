import React, { useEffect, useMemo, useState } from 'react';
import { ClientRecord, ClientStatus } from '../types';
import { formatDisplayDate, isPotentialModelCouple, MODEL_COUPLE_TAG } from '../utils/clientSearch';
import { copyToClipboard } from '../utils/clipboard';
import {
  cleanInstagramHandle,
  fetchGalleryPreview,
  fetchInstagramPreview,
  fetchPinterestPreview,
  isInstagramCdnUrlExpired,
  isPinterestNoiseImage,
  isSafeHttpUrl,
  normalizeExternalUrl,
  resolveInstagramImageSrc,
  resolvePinterestImageSrc
} from '../utils/galleryPreview';
import GalleryCoverImg from './GalleryCoverImg';
import { detectReferralPerson } from '../utils/referralDetector';
import { downloadClientShareCardJpeg } from '../utils/shareClientCard';
import {
  MapPin,
  Phone,
  Mail,
  Edit3,
  Trash2,
  ExternalLink,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  Check,
  Copy,
  ChevronLeft,
  ChevronRight,
  ImageDown,
  Maximize2,
  X
} from 'lucide-react';

const STATUS_OPTIONS: ClientStatus[] = ['Inquiry', 'Booked', 'Completed', 'Archived'];

interface ClientDetailPanelProps {
  client: ClientRecord | null;
  onEdit: (client: ClientRecord) => void;
  onDelete: (id: string) => void;
  onViewOnMap: (client: ClientRecord) => void;
  onUpdateClientFields?: (id: string, updates: Partial<ClientRecord>) => void;
  onNotify?: (message: string) => void;
  onFilterByTag?: (tag: string) => void;
  onSelectPrev?: () => void;
  onSelectNext?: () => void;
  positionLabel?: string;
  isModelingView?: boolean;
  heightPx?: number;
}

const attemptedPinterestSessions = new Set<string>();
const attemptedInstagramSessions = new Set<string>();
const attemptedInstagramErrorHeals = new Set<string>();
const attemptedGallerySessions = new Set<string>();

interface StagedImgProps {
  src: string;
  alt: string;
  className?: string;
  resolver: (rawUrl: string, stage: number) => string;
  onPermanentFail?: () => void;
}

const StagedImg: React.FC<StagedImgProps> = ({
  src,
  alt,
  className,
  resolver,
  onPermanentFail
}) => {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    setStage(0);
  }, [src]);

  const resolved = resolver(src, stage);
  if (!resolved) return null;

  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage < 2) {
          setStage((s) => s + 1);
        } else {
          onPermanentFail?.();
        }
      }}
      className={className}
    />
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ClientDetailPanel({
  client,
  onEdit,
  onDelete,
  onViewOnMap,
  onUpdateClientFields,
  onNotify,
  onFilterByTag,
  onSelectPrev,
  onSelectNext,
  positionLabel,
  isModelingView = false,
  heightPx
}: ClientDetailPanelProps) {
  const [shootUrlInput, setShootUrlInput] = useState('');
  const [isPullingCover, setIsPullingCover] = useState(false);
  const [coverErrorMsg, setCoverErrorMsg] = useState('');
  const [coverLoadError, setCoverLoadError] = useState(false);
  const [iconLoadError, setIconLoadError] = useState(false);

  const [isPullingPinterest, setIsPullingPinterest] = useState(false);
  const [pinterestErrorMsg, setPinterestErrorMsg] = useState('');
  const [failedPinUrls, setFailedPinUrls] = useState<Set<string>>(() => new Set());
  const [pinterestLightboxOpen, setPinterestLightboxOpen] = useState(false);

  const [isPullingInstagram, setIsPullingInstagram] = useState(false);
  const [instagramErrorMsg, setInstagramErrorMsg] = useState('');
  const [failedIgUrls, setFailedIgUrls] = useState<Set<string>>(() => new Set());

  const [isExportingCard, setIsExportingCard] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [modelingConcept, setModelingConcept] = useState('');
  const [modelingLocation, setModelingLocation] = useState('');
  const [modelingPricing, setModelingPricing] = useState('');
  const [modelingNotes, setModelingNotes] = useState('');
  const [planSavedFlash, setPlanSavedFlash] = useState(false);

  const handleCopyField = async (value: string, key: string, label: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(key);
      onNotify?.(`Copied ${label}.`);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === key ? null : curr));
      }, 1800);
    }
  };

  useEffect(() => {
    setPinterestErrorMsg('');
    setFailedPinUrls(new Set());
    setPinterestLightboxOpen(false);
    setIsPullingPinterest(false);
  }, [client?.id, client?.pinterest]);

  useEffect(() => {
    setInstagramErrorMsg('');
    setFailedIgUrls(new Set());
    setIsPullingInstagram(false);
  }, [client?.id, client?.instagram]);

  useEffect(() => {
    setShootUrlInput(client?.pastShootUrl || '');
    setCoverErrorMsg('');
    setCoverLoadError(false);
    setIconLoadError(false);
    setModelingConcept(client?.modelingConcept || '');
    setModelingLocation(client?.modelingLocation || '');
    setModelingPricing(client?.modelingPricing || '');
    setModelingNotes(client?.modelingNotes || '');
    setPlanSavedFlash(false);
  }, [
    client?.id,
    client?.pastShootUrl,
    client?.pastShootCoverUrl,
    client?.modelingConcept,
    client?.modelingLocation,
    client?.modelingPricing,
    client?.modelingNotes
  ]);

  const safePinterestHref = useMemo(() => {
    if (!client?.pinterest) return '';
    const normalized = normalizeExternalUrl(client.pinterest);
    return isSafeHttpUrl(normalized) ? normalized : '';
  }, [client?.pinterest]);

  const validIgHandle = useMemo(
    () => cleanInstagramHandle(client?.instagram),
    [client?.instagram]
  );

  const detectedReferrer = useMemo(() => {
    return (
      detectReferralPerson(client?.notes, client?.name, client?.partnerName, client?.location) ||
      detectReferralPerson(client?.whatStoodOut, client?.name, client?.partnerName, client?.location)
    );
  }, [client?.notes, client?.whatStoodOut, client?.name, client?.partnerName, client?.location]);

  // Automatically pull Pinterest board preview whenever a client has a Pinterest URL
  const clientId = client?.id || '';
  const clientPinterestFetchedUrl = client?.pinterestFetchedUrl;
  const clientPinterestHasMedia = Boolean(
    (client?.pinterestCoverUrl && !isPinterestNoiseImage(client.pinterestCoverUrl)) ||
      client?.pinterestPreviewImages?.some((u) => !isPinterestNoiseImage(u))
  );

  useEffect(() => {
    if (!clientId || !safePinterestHref || !onUpdateClientFields) {
      setIsPullingPinterest(false);
      return;
    }
    if (clientPinterestFetchedUrl === safePinterestHref && clientPinterestHasMedia) {
      setIsPullingPinterest(false);
      return;
    }

    const sessionKey = `${clientId}:${safePinterestHref}`;
    if (attemptedPinterestSessions.has(sessionKey)) {
      setIsPullingPinterest(false);
      return;
    }
    attemptedPinterestSessions.add(sessionKey);

    let cancelled = false;
    setIsPullingPinterest(true);
    setPinterestErrorMsg('');

    void fetchPinterestPreview(safePinterestHref)
      .then((preview) => {
        if (cancelled) return;
        onUpdateClientFields(clientId, {
          pinterestCoverUrl: preview.coverImageUrl || undefined,
          pinterestTitle: preview.title || undefined,
          pinterestPreviewImages: preview.previewImages,
          pinterestFetchedUrl: safePinterestHref
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setPinterestErrorMsg(
          err instanceof Error ? err.message : 'Could not pull Pinterest preview.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsPullingPinterest(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    clientId,
    safePinterestHref,
    clientPinterestFetchedUrl,
    clientPinterestHasMedia,
    onUpdateClientFields
  ]);

  // Automatically pull Instagram profile picture & bio whenever a client has an Instagram handle
  const clientIgFetchedHandle = client?.instagramFetchedHandle;
  const clientIgAvatarExpired = isInstagramCdnUrlExpired(client?.instagramAvatarUrl);
  const clientIgHasValidAvatar = Boolean(
    client?.instagramAvatarUrl &&
      isSafeHttpUrl(client.instagramAvatarUrl) &&
      !clientIgAvatarExpired
  );
  const clientIgTitle = client?.instagramTitle;
  const clientIgBio = client?.instagramBio;

  useEffect(() => {
    if (!clientId || !validIgHandle || !onUpdateClientFields) {
      setIsPullingInstagram(false);
      return;
    }
    if (
      clientIgFetchedHandle?.toLowerCase() === validIgHandle.toLowerCase() &&
      clientIgHasValidAvatar
    ) {
      setIsPullingInstagram(false);
      return;
    }

    const sessionKey = `${clientId}:${validIgHandle.toLowerCase()}`;
    if (attemptedInstagramSessions.has(sessionKey)) {
      setIsPullingInstagram(false);
      return;
    }
    attemptedInstagramSessions.add(sessionKey);

    let cancelled = false;
    setIsPullingInstagram(true);
    setInstagramErrorMsg('');

    void fetchInstagramPreview(validIgHandle, { bypassCache: clientIgAvatarExpired })
      .then((preview) => {
        if (cancelled) return;
        onUpdateClientFields(clientId, {
          instagramAvatarUrl: preview.avatarUrl || undefined,
          instagramTitle: preview.title || clientIgTitle || undefined,
          instagramBio: preview.bio || clientIgBio || undefined,
          instagramFetchedHandle: validIgHandle
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setInstagramErrorMsg(
          err instanceof Error ? err.message : 'Could not pull Instagram profile picture.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsPullingInstagram(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    clientId,
    validIgHandle,
    clientIgFetchedHandle,
    clientIgHasValidAvatar,
    clientIgAvatarExpired,
    clientIgTitle,
    clientIgBio,
    onUpdateClientFields
  ]);

  // Automatically pull Past Shoot gallery cover whenever a client has a gallery URL without a cover
  const clientPastShootUrl = client?.pastShootUrl || '';
  const clientHasPastShootCover = Boolean(
    client?.pastShootCoverUrl && isSafeHttpUrl(client.pastShootCoverUrl)
  );

  useEffect(() => {
    if (!clientId || !clientPastShootUrl || clientHasPastShootCover || !onUpdateClientFields) {
      return;
    }
    const normalized = normalizeExternalUrl(clientPastShootUrl);
    if (!isSafeHttpUrl(normalized)) return;

    const sessionKey = `${clientId}:${normalized}`;
    if (attemptedGallerySessions.has(sessionKey)) return;
    attemptedGallerySessions.add(sessionKey);

    let cancelled = false;
    setIsPullingCover(true);
    setCoverErrorMsg('');

    void fetchGalleryPreview(normalized)
      .then((preview) => {
        if (cancelled) return;
        if (preview.coverImageUrl) {
          setCoverLoadError(false);
          onUpdateClientFields(clientId, {
            pastShootUrl: preview.resolvedUrl || normalized,
            pastShootCoverUrl: preview.coverImageUrl,
            pastShootIconUrl: preview.iconUrl || undefined,
            pastShootTitle: preview.title || undefined
          });
        }
      })
      .catch(() => {
        // Ignore auto-pull failure; user can retry manually
      })
      .finally(() => {
        if (!cancelled) setIsPullingCover(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, clientPastShootUrl, clientHasPastShootCover, onUpdateClientFields]);

  useEffect(() => {
    if (!pinterestLightboxOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPinterestLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [pinterestLightboxOpen]);

  const pinterestImages = useMemo(() => {
    if (!client) return [];
    const combined = [
      ...(client.pinterestPreviewImages || []),
      ...(client.pinterestCoverUrl ? [client.pinterestCoverUrl] : [])
    ];
    return Array.from(new Set(combined)).filter(
      (url) => isSafeHttpUrl(url) && !isPinterestNoiseImage(url) && !failedPinUrls.has(url)
    );
  }, [client, failedPinUrls]);

  const hasIgAvatar = Boolean(
    client?.instagramAvatarUrl &&
      isSafeHttpUrl(client.instagramAvatarUrl) &&
      !failedIgUrls.has(client.instagramAvatarUrl)
  );

  if (!client) {
    return (
      <section
        aria-label="Client details"
        className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_4px_16px_rgba(15,23,42,0.07)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] px-6 py-8 flex flex-col items-center justify-center text-center"
      >
        <p className="font-display text-lg font-semibold text-[#141416] dark:text-white mb-1.5">
          {isModelingView ? 'No Model Couple Selected' : 'No Client Selected'}
        </p>
        <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] max-w-md leading-relaxed">
          {isModelingView
            ? 'Select a couple below to view their gallery preview and plan future shoot ideas, locations, and pricing.'
            : 'Select a client below or use the Up and Down arrow keys to inspect their project details, gallery cover, and inquiry notes.'}
        </p>
      </section>
    );
  }

  const statusTextClass =
    client.status === 'Inquiry'
      ? 'text-[#DC2626] dark:text-[#F87171]'
      : client.status === 'Booked'
        ? 'text-[#2563EB] dark:text-[#60A5FA]'
        : 'text-[#374151] dark:text-[#D4D4D8]';

  const cleanIgHandle = client.instagram.replace(/^@/, '');
  const displayBudget =
    client.budget ||
    (client.packageValue !== undefined ? `$${client.packageValue.toLocaleString()}` : '');
  const initials = getInitials(client.name);
  const isModelTagged = isPotentialModelCouple(client);

  const hasCoverPhoto = isSafeHttpUrl(client.pastShootCoverUrl) && !coverLoadError;
  const hasFavicon = isSafeHttpUrl(client.pastShootIconUrl) && !iconLoadError;
  const safePastShootHref = isSafeHttpUrl(client.pastShootUrl) ? client.pastShootUrl : '';
  const hasPinterestSection = Boolean(safePinterestHref);

  const handlePullCover = async (bypassCache = false) => {
    if (!onUpdateClientFields) return;
    const normalized = normalizeExternalUrl(shootUrlInput);
    if (!normalized) {
      if (!shootUrlInput.trim()) {
        onUpdateClientFields(client.id, {
          pastShootUrl: undefined,
          pastShootCoverUrl: undefined,
          pastShootIconUrl: undefined,
          pastShootTitle: undefined
        });
        setCoverErrorMsg('');
        return;
      }
      setCoverErrorMsg('Enter a valid http(s) link.');
      return;
    }

    setIsPullingCover(true);
    setCoverErrorMsg('');
    setCoverLoadError(false);
    setIconLoadError(false);

    try {
      const preview = await fetchGalleryPreview(normalized, { bypassCache });
      onUpdateClientFields(client.id, {
        pastShootUrl: preview.resolvedUrl || normalized,
        pastShootCoverUrl: preview.coverImageUrl || undefined,
        pastShootIconUrl: preview.iconUrl || undefined,
        pastShootTitle: preview.title || undefined
      });
      if (!preview.coverImageUrl) {
        setCoverErrorMsg('Saved link & favicon (no cover meta image exposed by host).');
      }
    } catch (err) {
      setCoverErrorMsg(err instanceof Error ? err.message : 'Unable to pull gallery preview.');
    } finally {
      setIsPullingCover(false);
    }
  };

  const handlePullPinterest = async (bypassCache = false) => {
    if (!safePinterestHref || !onUpdateClientFields) return;
    setIsPullingPinterest(true);
    setPinterestErrorMsg('');
    setFailedPinUrls(new Set());
    try {
      const preview = await fetchPinterestPreview(safePinterestHref, { bypassCache });
      onUpdateClientFields(client.id, {
        pinterestCoverUrl: preview.coverImageUrl || undefined,
        pinterestTitle: preview.title || undefined,
        pinterestPreviewImages: preview.previewImages,
        pinterestFetchedUrl: safePinterestHref
      });
      if (!preview.coverImageUrl && (!preview.previewImages || preview.previewImages.length === 0)) {
        setPinterestErrorMsg('Board link verified, but Pinterest hid preview images from automated fetch.');
      }
    } catch (err) {
      setPinterestErrorMsg(
        err instanceof Error ? err.message : 'Unable to pull Pinterest board preview.'
      );
    } finally {
      setIsPullingPinterest(false);
    }
  };

  const handlePullInstagram = async (bypassCache = false) => {
    if (!validIgHandle || !onUpdateClientFields) return;
    setIsPullingInstagram(true);
    setInstagramErrorMsg('');
    setFailedIgUrls(new Set());
    try {
      const preview = await fetchInstagramPreview(validIgHandle, { bypassCache });
      onUpdateClientFields(client.id, {
        instagramAvatarUrl: preview.avatarUrl || undefined,
        instagramTitle: preview.title || undefined,
        instagramBio: preview.bio || undefined,
        instagramFetchedHandle: validIgHandle
      });
      if (!preview.avatarUrl && !preview.bio) {
        setInstagramErrorMsg('No public profile pic indexed — open Profile or Google lookup.');
      }
    } catch (err) {
      setInstagramErrorMsg(
        err instanceof Error ? err.message : 'Unable to pull Instagram profile picture.'
      );
    } finally {
      setIsPullingInstagram(false);
    }
  };

  const handleShareCard = async () => {
    setIsExportingCard(true);
    try {
      let cardClient = client;

      // Ensure Pinterest / Instagram / Past Shoot previews are populated before rendering JPEG if available
      if (
        safePinterestHref &&
        cardClient.pinterestFetchedUrl !== safePinterestHref &&
        !cardClient.pinterestCoverUrl
      ) {
        try {
          const pinPreview = await fetchPinterestPreview(safePinterestHref);
          const pinUpdates: Partial<ClientRecord> = {
            pinterestCoverUrl: pinPreview.coverImageUrl || undefined,
            pinterestTitle: pinPreview.title || undefined,
            pinterestPreviewImages: pinPreview.previewImages,
            pinterestFetchedUrl: safePinterestHref
          };
          cardClient = { ...cardClient, ...pinUpdates };
          onUpdateClientFields?.(client.id, pinUpdates);
        } catch {
          // Continue exporting card cleanly
        }
      }

      if (
        validIgHandle &&
        (cardClient.instagramFetchedHandle?.toLowerCase() !== validIgHandle.toLowerCase() ||
          !cardClient.instagramAvatarUrl ||
          isInstagramCdnUrlExpired(cardClient.instagramAvatarUrl))
      ) {
        try {
          const igPreview = await fetchInstagramPreview(validIgHandle, {
            bypassCache: isInstagramCdnUrlExpired(cardClient.instagramAvatarUrl)
          });
          const igUpdates: Partial<ClientRecord> = {
            instagramAvatarUrl: igPreview.avatarUrl || undefined,
            instagramTitle: igPreview.title || cardClient.instagramTitle || undefined,
            instagramBio: igPreview.bio || cardClient.instagramBio || undefined,
            instagramFetchedHandle: validIgHandle
          };
          cardClient = { ...cardClient, ...igUpdates };
          onUpdateClientFields?.(client.id, igUpdates);
        } catch {
          // Continue exporting card cleanly
        }
      }

      if (cardClient.pastShootUrl && !cardClient.pastShootCoverUrl) {
        try {
          const galPreview = await fetchGalleryPreview(cardClient.pastShootUrl);
          if (galPreview.coverImageUrl) {
            const galUpdates: Partial<ClientRecord> = {
              pastShootCoverUrl: galPreview.coverImageUrl,
              pastShootIconUrl: galPreview.iconUrl || cardClient.pastShootIconUrl,
              pastShootTitle: galPreview.title || cardClient.pastShootTitle
            };
            cardClient = { ...cardClient, ...galUpdates };
            onUpdateClientFields?.(client.id, galUpdates);
          }
        } catch {
          // Continue exporting card cleanly
        }
      }

      const res = await downloadClientShareCardJpeg(cardClient);
      if (res.omittedImagesCount > 0 && res.includedImagesCount === 0) {
        onNotify?.(
          `Downloaded ${res.filename} (external image host blocked direct export).`
        );
      } else {
        onNotify?.(`Downloaded ${res.filename}.`);
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not export JPEG client card.');
    } finally {
      setIsExportingCard(false);
    }
  };

  const handleToggleModelCouple = () => {
    if (!onUpdateClientFields) return;
    const nextTags = isModelTagged
      ? client.tags.filter((t) => t.trim().toLowerCase() !== MODEL_COUPLE_TAG.toLowerCase())
      : [...client.tags, MODEL_COUPLE_TAG];
    onUpdateClientFields(client.id, { tags: nextTags });
  };

  const handleSaveModelingPlan = () => {
    if (!onUpdateClientFields) return;
    onUpdateClientFields(client.id, {
      modelingConcept: modelingConcept.trim() || undefined,
      modelingLocation: modelingLocation.trim() || undefined,
      modelingPricing: modelingPricing.trim() || undefined,
      modelingNotes: modelingNotes.trim() || undefined
    });
    setPlanSavedFlash(true);
    window.setTimeout(() => setPlanSavedFlash(false), 1800);
  };

  const handlePinImageError = (badUrl: string) => {
    setFailedPinUrls((prev) => {
      if (prev.has(badUrl)) return prev;
      const next = new Set(prev);
      next.add(badUrl);
      return next;
    });
  };

  const handleIgImageError = (badUrl: string) => {
    setFailedIgUrls((prev) => {
      if (prev.has(badUrl)) return prev;
      const next = new Set(prev);
      next.add(badUrl);
      return next;
    });

    if (!validIgHandle || !onUpdateClientFields) return;
    const healKey = `${client.id}:${validIgHandle.toLowerCase()}`;
    if (attemptedInstagramErrorHeals.has(healKey)) return;
    attemptedInstagramErrorHeals.add(healKey);

    setIsPullingInstagram(true);
    void fetchInstagramPreview(validIgHandle, { bypassCache: true })
      .then((preview) => {
        if (preview.avatarUrl && preview.avatarUrl !== badUrl) {
          setFailedIgUrls(new Set());
          onUpdateClientFields(client.id, {
            instagramAvatarUrl: preview.avatarUrl,
            instagramTitle: preview.title || client.instagramTitle || undefined,
            instagramBio: preview.bio || client.instagramBio || undefined,
            instagramFetchedHandle: validIgHandle
          });
        }
      })
      .catch(() => {
        // Keep failed state if refresh also fails
      })
      .finally(() => {
        setIsPullingInstagram(false);
      });
  };

  const colSpanClass = hasPinterestSection ? 'lg:col-span-3' : 'lg:col-span-4';

  return (
    <section
      aria-label="Selected client details"
      style={heightPx ? ({ '--detail-h': `${heightPx}px` } as React.CSSProperties) : undefined}
      className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden md:h-[calc(var(--detail-h)*max(var(--ui-scale,1),1+(1-var(--ui-scale,1))*0.45))]"
    >
      {/* Hero Banner Header: Uses Unique Past-Shoot Cover Photo When Available */}
      <div className="relative px-5 py-4 bg-gradient-to-r from-[#3D2417] via-[#5A3522] to-[#2B1A12] text-white shrink-0 overflow-hidden">
        {hasCoverPhoto && client.pastShootCoverUrl && (
          <>
            <GalleryCoverImg
              src={client.pastShootCoverUrl}
              alt={client.pastShootTitle ? `${client.name} gallery cover` : ''}
              onPermanentFail={() => setCoverLoadError(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#140E0B]/85 via-[#1E140E]/55 to-[#110C0A]/45"
            />
          </>
        )}

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] text-white/80 truncate flex items-center gap-1.5">
              <span>
                {isModelingView ? 'Modeling List' : 'Clients'} &rsaquo; {client.name}
              </span>
              {client.pastShootTitle && (
                <span className="text-[#FDE68A]/90 truncate">· {client.pastShootTitle}</span>
              )}
            </div>
            <h2 className="font-display text-xl md:text-2xl font-semibold text-white leading-tight truncate drop-shadow-xs">
              {client.name}
              {client.partnerName && (
                <span className="font-normal text-white/85"> &amp; {client.partnerName}</span>
              )}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/90">
              <span>{client.sessionType}</span>
              {client.sessionDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatDisplayDate(client.sessionDate)}
                  </span>
                </>
              )}
              {client.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[320px]">{client.location}</span>
                </>
              )}
              {displayBudget && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#FDE68A]">{displayBudget}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pt-1 sm:pt-0">
            {onSelectPrev && onSelectNext && (
              <div className="inline-flex items-center rounded-md bg-black/30 border border-white/15 backdrop-blur-xs overflow-hidden">
                <button
                  type="button"
                  onClick={onSelectPrev}
                  aria-label="Previous client"
                  title="Previous client (↑)"
                  className="px-2 py-1.5 text-white hover:bg-black/40 transition-colors cursor-pointer"
                >
                  <ChevronLeft size={13} />
                </button>
                {positionLabel && (
                  <span className="px-1.5 text-[11px] font-mono tabular-nums text-white/85 select-none">
                    {positionLabel}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onSelectNext}
                  aria-label="Next client"
                  title="Next client (↓)"
                  className="px-2 py-1.5 text-white hover:bg-black/40 transition-colors cursor-pointer"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}
            <button
              type="button"
              disabled={isExportingCard}
              onClick={() => void handleShareCard()}
              title="Download a clean JPEG summary card with client details & previews"
              className="px-3 py-1.5 rounded-md bg-black/30 hover:bg-black/45 border border-white/15 text-xs font-medium text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap backdrop-blur-xs disabled:opacity-60 focus-visible:outline-white"
            >
              <ImageDown size={13} className={isExportingCard ? 'animate-pulse' : ''} />
              {isExportingCard ? 'Creating JPG...' : 'Share Card'}
            </button>
            {client.location && (
              <button
                type="button"
                onClick={() => onViewOnMap(client)}
                className="px-3 py-1.5 rounded-md bg-black/30 hover:bg-black/45 border border-white/15 text-xs font-medium text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap backdrop-blur-xs focus-visible:outline-white"
              >
                <MapPin size={13} />
                Locate
              </button>
            )}
            <button
              type="button"
              onClick={() => onEdit(client)}
              className="px-3.5 py-1.5 rounded-md bg-white text-[#141416] hover:bg-[#F3F4F6] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs focus-visible:outline-white"
            >
              <Edit3 size={13} />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(client.id)}
              aria-label={`Delete ${client.name}`}
              className="px-3 py-1.5 rounded-md bg-black/30 hover:bg-[#DC2626] border border-white/15 text-xs font-medium text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap backdrop-blur-xs focus-visible:outline-white"
            >
              <Trash2 size={13} />
              Delete
            </button>
          </div>
        </div>
      </div>

      {/* Participant, Past Shoot Badge & Quick-Link Strip */}
      <div className="px-5 py-2.5 border-b border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB] dark:bg-[#191920] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[#E5E7EB] dark:bg-[#27272A] border border-[#CBD5E1] dark:border-[#3F3F46] text-[#141416] dark:text-[#F4F4F5] text-[11px] font-semibold flex items-center justify-center shrink-0 overflow-hidden">
            {hasCoverPhoto && client.pastShootCoverUrl ? (
              <GalleryCoverImg
                src={client.pastShootCoverUrl}
                alt={client.name}
                onPermanentFail={() => setCoverLoadError(true)}
                className="w-full h-full object-cover"
              />
            ) : hasIgAvatar && client.instagramAvatarUrl ? (
              <StagedImg
                src={client.instagramAvatarUrl}
                alt={client.name}
                resolver={resolveInstagramImageSrc}
                onPermanentFail={() => handleIgImageError(client.instagramAvatarUrl!)}
                className="w-full h-full object-cover"
              />
            ) : hasFavicon ? (
              <img
                src={client.pastShootIconUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setIconLoadError(true)}
                className="w-4 h-4 object-contain"
              />
            ) : (
              initials
            )}
          </div>
          <div className="text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <span className="font-medium text-[#141416] dark:text-white truncate">
              {client.name}
            </span>
            <span aria-hidden="true" className="text-[#9CA3AF]">
              ·
            </span>
            {onUpdateClientFields ? (
              <select
                aria-label={`Change status for ${client.name}`}
                value={client.status}
                onChange={(e) => {
                  const nextStatus = e.target.value as ClientStatus;
                  if (nextStatus !== client.status) {
                    onUpdateClientFields(client.id, { status: nextStatus });
                    onNotify?.(`Moved ${client.name} to ${nextStatus}.`);
                  }
                }}
                className={`bg-transparent font-semibold cursor-pointer focus:outline-none hover:underline ${statusTextClass}`}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} className="bg-white dark:bg-[#15151A] text-[#141416] dark:text-white font-medium">
                    {opt}
                  </option>
                ))}
              </select>
            ) : (
              <span className={`font-semibold ${statusTextClass}`}>{client.status}</span>
            )}
            <span aria-hidden="true" className="text-[#9CA3AF]">
              ·
            </span>
            <span className="text-[#6B7280] dark:text-[#A1A1AA]">
              Inquired {formatDisplayDate(client.dateInquired)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
          {onUpdateClientFields && (
            <button
              type="button"
              onClick={handleToggleModelCouple}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                isModelTagged
                  ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'border-[#D1D5DB] dark:border-[#32323B] bg-white dark:bg-[#141418] text-[#4B5563] dark:text-[#A1A1AA] hover:border-[#2563EB]'
              }`}
            >
              <Sparkles size={11} />
              {isModelTagged ? 'Potential Model Couple' : 'Mark Model Couple'}
            </button>
          )}
          {safePastShootHref && (
            <a
              href={safePastShootHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#141416] dark:text-white hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:underline font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {hasFavicon && (
                <img
                  src={client.pastShootIconUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setIconLoadError(true)}
                  className="w-3.5 h-3.5 rounded-xs object-contain"
                />
              )}
              Past Shoot Gallery
              <ExternalLink size={11} />
            </a>
          )}
          {client.honeybookUrl && isSafeHttpUrl(client.honeybookUrl) && (
            <a
              href={client.honeybookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] dark:text-[#60A5FA] hover:underline font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              HoneyBook
              <ExternalLink size={11} />
            </a>
          )}
          {safePinterestHref && (
            <a
              href={safePinterestHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#B91C1C] dark:text-[#FCA5A5] hover:underline font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              Pinterest
              <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>

      {/* Multi-Column Body on Desktop / Vertically Stacked on Mobile */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0] dark:divide-[#2C2C35] lg:overflow-hidden">
        {/* Column 1: Contact, Venue & Past Shoot Gallery Link */}
        <div className={`${colSpanClass} p-4 space-y-3 text-xs lg:overflow-y-auto`}>
          <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
            Contact &amp; Location
          </div>
          <dl className="space-y-2">
            <div className="grid grid-cols-[74px_1fr] gap-2 items-center group/copy">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Phone</dt>
              <dd className="font-mono tabular-nums text-[#141416] dark:text-[#F4F4F5] flex items-center gap-1.5 min-w-0">
                {client.phone ? (
                  <>
                    <a
                      href={`tel:${client.phone}`}
                      className="hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors inline-flex items-center gap-1.5 truncate"
                    >
                      <Phone size={11} className="text-[#6B7280] shrink-0" />
                      {client.phone}
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyField(client.phone, 'phone', 'phone number')}
                      aria-label="Copy phone number"
                      title="Copy phone number"
                      className="p-0.5 rounded text-[#9CA3AF] hover:text-[#2563EB] dark:hover:text-[#60A5FA] opacity-70 sm:opacity-0 sm:group-hover/copy:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      {copiedField === 'phone' ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    </button>
                  </>
                ) : (
                  <span className="text-[#9CA3AF] dark:text-[#52525B]">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[74px_1fr] gap-2 items-center group/copy">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Email</dt>
              <dd className="text-[#141416] dark:text-[#F4F4F5] flex items-center gap-1.5 min-w-0">
                {client.email ? (
                  <>
                    <a
                      href={`mailto:${client.email}`}
                      className="hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors inline-flex items-center gap-1.5 break-all min-w-0"
                    >
                      <Mail size={11} className="text-[#6B7280] shrink-0" />
                      <span className="truncate">{client.email}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyField(client.email, 'email', 'email address')}
                      aria-label="Copy email address"
                      title="Copy email address"
                      className="p-0.5 rounded text-[#9CA3AF] hover:text-[#2563EB] dark:hover:text-[#60A5FA] opacity-70 sm:opacity-0 sm:group-hover/copy:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      {copiedField === 'email' ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    </button>
                  </>
                ) : (
                  <span className="text-[#9CA3AF] dark:text-[#52525B]">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[74px_1fr] gap-2 items-center group/copy">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Instagram</dt>
              <dd className="font-mono text-[#141416] dark:text-[#F4F4F5] flex items-center gap-1.5 min-w-0">
                {cleanIgHandle ? (
                  <>
                    <a
                      href={`https://instagram.com/${cleanIgHandle}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 truncate"
                    >
                      @{cleanIgHandle}
                      <ExternalLink size={10} />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyField(`@${cleanIgHandle}`, 'ig', `@${cleanIgHandle}`)}
                      aria-label="Copy Instagram handle"
                      title="Copy Instagram handle"
                      className="p-0.5 rounded text-[#9CA3AF] hover:text-[#2563EB] dark:hover:text-[#60A5FA] opacity-70 sm:opacity-0 sm:group-hover/copy:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      {copiedField === 'ig' ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    </button>
                  </>
                ) : (
                  <span className="text-[#9CA3AF] dark:text-[#52525B]">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[74px_1fr] gap-2 items-start">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Location</dt>
              <dd className="text-[#141416] dark:text-[#F4F4F5] leading-snug">
                <div>
                  {client.location || (
                    <span className="text-[#9CA3AF] dark:text-[#52525B]">Not specified</span>
                  )}
                </div>
              </dd>
            </div>
          </dl>

          {/* Instagram Profile & Feed Preview */}
          {validIgHandle && (
            <div className="pt-2.5 border-t border-[#E5E7EB] dark:border-[#2C2C35] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Instagram Preview
                </span>
                <div className="flex items-center gap-2">
                  {onUpdateClientFields && (
                    <button
                      type="button"
                      disabled={isPullingInstagram}
                      onClick={() => void handlePullInstagram(true)}
                      className="text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw size={10} className={isPullingInstagram ? 'animate-spin' : ''} />
                      {isPullingInstagram ? 'Pulling' : 'Refresh'}
                    </button>
                  )}
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      `site:instagram.com/${validIgHandle} OR "@${validIgHandle}"`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Search Google for @${validIgHandle}`}
                    className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:underline inline-flex items-center gap-0.5"
                  >
                    Google
                    <ExternalLink size={10} />
                  </a>
                  <a
                    href={`https://www.instagram.com/${validIgHandle}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-0.5"
                  >
                    Profile
                    <ExternalLink size={10} />
                  </a>
                </div>
              </div>

              {isPullingInstagram && !hasIgAvatar ? (
                <div className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#F8FAFC] dark:bg-[#191920] px-3 py-2.5 flex items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  <RefreshCw size={12} className="animate-spin text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Pulling @{validIgHandle} profile picture...</span>
                </div>
              ) : (
                <div className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB] dark:bg-[#191920] p-2.5">
                  <div className="flex items-center gap-2.5">
                    {hasIgAvatar && client.instagramAvatarUrl ? (
                      <StagedImg
                        src={client.instagramAvatarUrl}
                        alt={`@${validIgHandle}`}
                        resolver={resolveInstagramImageSrc}
                        onPermanentFail={() => handleIgImageError(client.instagramAvatarUrl!)}
                        className="w-11 h-11 rounded-full object-cover border border-[#CBD5E1] dark:border-[#3F3F46] shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-[#E5E7EB] dark:bg-[#27272A] border border-[#CBD5E1] dark:border-[#3F3F46] flex items-center justify-center text-[11px] font-mono font-semibold text-[#374151] dark:text-[#D4D4D8] shrink-0">
                        IG
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#141416] dark:text-white truncate">
                        {client.instagramTitle || `@${validIgHandle}`}
                      </div>
                      {client.instagramBio ? (
                        <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] line-clamp-2 leading-snug mt-0.5">
                          {client.instagramBio}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                          {instagramErrorMsg ||
                            (hasIgAvatar
                              ? `@${validIgHandle}`
                              : 'Private profile or no public profile pic indexed yet')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Past Shoot Gallery Link to Connect a Face to the Name */}
          {onUpdateClientFields && (
            <div className="pt-2.5 border-t border-[#E5E7EB] dark:border-[#2C2C35] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA] inline-flex items-center gap-1">
                  <ImageIcon size={11} />
                  Past Shoot Link (Card Cover)
                </span>
                {client.pastShootCoverUrl && (
                  <button
                    type="button"
                    disabled={isPullingCover}
                    onClick={() => void handlePullCover(true)}
                    className="text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    Refresh
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={shootUrlInput}
                  onChange={(e) => setShootUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handlePullCover();
                    }
                  }}
                  placeholder="https://galleries.mishchukphoto.com/..."
                  className="flex-1 min-w-0 rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#D1D5DB] dark:border-[#32323B] focus:border-[#2563EB] px-2.5 py-1.5 text-[11px] font-mono text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isPullingCover}
                  onClick={() => void handlePullCover(true)}
                  className="rounded-md px-2.5 py-1.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 shrink-0"
                >
                  <RefreshCw size={11} className={isPullingCover ? 'animate-spin' : ''} />
                  {isPullingCover ? 'Pulling...' : 'Pull Cover'}
                </button>
              </div>
              {hasCoverPhoto && client.pastShootCoverUrl && (
                <div className="flex items-center gap-2.5 pt-1">
                  <GalleryCoverImg
                    src={client.pastShootCoverUrl}
                    alt={client.pastShootTitle || `${client.name} gallery cover`}
                    onPermanentFail={() => setCoverLoadError(true)}
                    className="w-16 h-10 rounded-md object-cover border border-[#CBD5E1] dark:border-[#32323B] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[#141416] dark:text-[#F4F4F5] truncate">
                      {client.pastShootTitle || 'Gallery cover active'}
                    </div>
                    {safePastShootHref && (
                      <a
                        href={safePastShootHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-0.5"
                      >
                        Open Gallery
                        <ExternalLink size={9} />
                      </a>
                    )}
                  </div>
                </div>
              )}
              {coverErrorMsg && (
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  {coverErrorMsg}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Column 2: About This Project */}
        <div className={`${colSpanClass} p-4 space-y-2 text-xs lg:overflow-y-auto`}>
          <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
            About This Project
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">Budget</div>
              <div className="bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E5E7EB] dark:border-[#2C2C35] rounded-md px-2.5 py-1.5 font-mono tabular-nums text-[#141416] dark:text-[#F4F4F5] truncate">
                {displayBudget || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">
                Lead Source
              </div>
              <div className="bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E5E7EB] dark:border-[#2C2C35] rounded-md px-2.5 py-1.5 text-[#141416] dark:text-[#F4F4F5] truncate">
                {client.referralSource || '—'}
              </div>
              {detectedReferrer &&
                (!client.referralSource ||
                  !client.referralSource.toLowerCase().includes(detectedReferrer.toLowerCase())) &&
                onUpdateClientFields && (
                  <div className="mt-1.5 text-[11px] text-[#2563EB] dark:text-[#60A5FA] bg-[#EFF6FF] dark:bg-[#2563EB]/15 border border-[#BFDBFE] dark:border-[#2563EB]/40 px-2.5 py-1 rounded-md flex items-center justify-between gap-2">
                    <span className="truncate">Referral: <strong>{detectedReferrer}</strong></span>
                    <button
                      type="button"
                      onClick={() => onUpdateClientFields(client.id, { referralSource: detectedReferrer })}
                      className="underline font-semibold cursor-pointer shrink-0 hover:text-[#1D4ED8] dark:hover:text-white"
                    >
                      Set
                    </button>
                  </div>
                )}
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">
                Desired Date
              </div>
              <div className="bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E5E7EB] dark:border-[#2C2C35] rounded-md px-2.5 py-1.5 font-mono tabular-nums text-[#141416] dark:text-[#F4F4F5] truncate">
                {client.sessionDate ? formatDisplayDate(client.sessionDate) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">Planner</div>
              <div className="bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E5E7EB] dark:border-[#2C2C35] rounded-md px-2.5 py-1.5 text-[#141416] dark:text-[#F4F4F5] truncate">
                {client.planner || '—'}
              </div>
            </div>
          </div>

          <div className="pt-0.5 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Tags:</span>
              {client.tags.length > 0 ? (
                client.tags.map((t) =>
                  onFilterByTag ? (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onFilterByTag(t)}
                      title={`Filter list by #${t}`}
                      className="text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      #{t}
                    </button>
                  ) : (
                    <span key={t} className="text-[11px] text-[#374151] dark:text-[#D4D4D8]">
                      #{t}
                    </span>
                  )
                )
              ) : (
                <span className="text-[11px] text-[#9CA3AF] dark:text-[#52525B]">None</span>
              )}
            </div>
            {client.whatStoodOut && (
              <div>
                <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  What stood out:{' '}
                </span>
                <span className="text-[#141416] dark:text-[#F4F4F5]">{client.whatStoodOut}</span>
              </div>
            )}
            {!isModelingView &&
              (client.modelingConcept || client.modelingLocation || client.modelingPricing) && (
                <div className="pt-1.5 border-t border-[#E5E7EB] dark:border-[#2C2C35] text-[11px] text-[#374151] dark:text-[#D4D4D8]">
                  <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                    Future Model Plan:{' '}
                  </span>
                  {[client.modelingConcept, client.modelingLocation, client.modelingPricing]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
          </div>
        </div>

        {/* Column 3 (Shown Automatically When Pinterest Link Exists): Large Aesthetic Moodboard Preview */}
        {hasPinterestSection && (
          <div className="lg:col-span-3 p-4 flex flex-col lg:h-full lg:min-h-0 space-y-2 text-xs bg-[#FAFAFB]/70 dark:bg-[#121218]">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA] truncate">
                Pinterest Aesthetic
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {onUpdateClientFields && (
                  <button
                    type="button"
                    disabled={isPullingPinterest}
                    onClick={() => void handlePullPinterest(true)}
                    title="Refresh Pinterest board preview"
                    className="text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={10} className={isPullingPinterest ? 'animate-spin' : ''} />
                    {isPullingPinterest ? 'Pulling' : 'Refresh'}
                  </button>
                )}
                <a
                  href={safePinterestHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-medium text-[#B91C1C] dark:text-[#FCA5A5] hover:underline inline-flex items-center gap-0.5"
                >
                  Board
                  <ExternalLink size={10} />
                </a>
              </div>
            </div>

            {pinterestImages.length > 0 ? (
              <div className="relative flex-1 min-h-[190px] sm:min-h-[210px] lg:min-h-[150px] rounded-md overflow-hidden border border-[#CBD5E1] dark:border-[#32323B] bg-[#F3F4F6] dark:bg-[#1A1A22] group">
                <button
                  type="button"
                  onClick={() => setPinterestLightboxOpen(true)}
                  aria-label="Inspect full Pinterest aesthetic preview"
                  className="block w-full h-full cursor-pointer text-left"
                >
                  {pinterestImages.length === 1 ? (
                    <StagedImg
                      src={pinterestImages[0]}
                      alt={client.pinterestTitle || `${client.name} Pinterest aesthetic`}
                      resolver={resolvePinterestImageSrc}
                      onPermanentFail={() => handlePinImageError(pinterestImages[0])}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : pinterestImages.length === 2 ? (
                    <div className="grid grid-cols-2 gap-0.5 w-full h-full">
                      {pinterestImages.slice(0, 2).map((imgUrl, idx) => (
                        <StagedImg
                          key={imgUrl}
                          src={imgUrl}
                          alt={
                            client.pinterestTitle
                              ? `${client.pinterestTitle} pin ${idx + 1}`
                              : `Pinterest pin ${idx + 1}`
                          }
                          resolver={resolvePinterestImageSrc}
                          onPermanentFail={() => handlePinImageError(imgUrl)}
                          className="w-full h-full object-cover"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 grid-rows-2 gap-0.5 w-full h-full">
                      <StagedImg
                        src={pinterestImages[0]}
                        alt={client.pinterestTitle || 'Pinterest board featured pin'}
                        resolver={resolvePinterestImageSrc}
                        onPermanentFail={() => handlePinImageError(pinterestImages[0])}
                        className="col-span-2 row-span-2 w-full h-full object-cover"
                      />
                      <StagedImg
                        src={pinterestImages[1]}
                        alt="Pinterest board pin 2"
                        resolver={resolvePinterestImageSrc}
                        onPermanentFail={() => handlePinImageError(pinterestImages[1])}
                        className="col-span-1 row-span-1 w-full h-full object-cover"
                      />
                      <StagedImg
                        src={pinterestImages[2]}
                        alt="Pinterest board pin 3"
                        resolver={resolvePinterestImageSrc}
                        onPermanentFail={() => handlePinImageError(pinterestImages[2])}
                        className="col-span-1 row-span-1 w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 px-2.5 py-2 flex items-end justify-between gap-2 text-white">
                    <span className="text-[11px] font-medium truncate drop-shadow-xs">
                      {client.pinterestTitle || 'Pinterest Moodboard'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-white/90 shrink-0">
                      <Maximize2 size={10} />
                      Zoom
                    </span>
                  </div>
                </button>
              </div>
            ) : isPullingPinterest ? (
              <div className="flex-1 min-h-[170px] rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#F3F4F6] dark:bg-[#1A1A22] flex flex-col items-center justify-center p-4 text-center gap-2">
                <RefreshCw
                  size={16}
                  className="animate-spin text-[#B91C1C] dark:text-[#FCA5A5]"
                />
                <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Pulling Pinterest board aesthetic...
                </span>
              </div>
            ) : (
              <div className="flex-1 min-h-[170px] rounded-md border border-dashed border-[#CBD5E1] dark:border-[#32323B] bg-[#F8FAFC] dark:bg-[#17171D] flex flex-col items-center justify-center p-4 text-center gap-2">
                <span className="font-display text-xs font-semibold text-[#141416] dark:text-white line-clamp-2">
                  {client.pinterestTitle || 'Pinterest Moodboard Linked'}
                </span>
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] max-w-[230px]">
                  {pinterestErrorMsg ||
                    'Preview image was not exposed by Pinterest for this link.'}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <a
                    href={safePinterestHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md px-2.5 py-1 bg-[#141416] dark:bg-white text-white dark:text-[#141416] text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    Open Board
                    <ExternalLink size={10} />
                  </a>
                  {onUpdateClientFields && (
                    <button
                      type="button"
                      onClick={() => void handlePullPinterest(true)}
                      className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] hover:border-[#2563EB] cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Final Column: Future Shoot Plan (in Modeling List) OR Bounded Scrollable Notes (in Directory) */}
        {isModelingView && onUpdateClientFields ? (
          <div
            className={`${colSpanClass} p-4 flex flex-col lg:h-full lg:min-h-0 overflow-y-auto bg-[#FAFAFB] dark:bg-[#111116] space-y-2 text-xs`}
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1">
                <Sparkles size={11} />
                Future Shoot Plan &amp; Notes
              </span>
              <button
                type="button"
                onClick={handleSaveModelingPlan}
                className="rounded-md px-2.5 py-1 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {planSavedFlash ? <Check size={11} /> : null}
                {planSavedFlash ? 'Saved' : 'Save Plan'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">
                  Future Shoot Concept
                </label>
                <input
                  type="text"
                  value={modelingConcept}
                  onChange={(e) => setModelingConcept(e.target.value)}
                  onBlur={handleSaveModelingPlan}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="e.g. Editorial cliffside + 35mm"
                  className="w-full rounded-md bg-white dark:bg-[#18181F] border border-[#D1D5DB] dark:border-[#32323B] focus:border-[#2563EB] px-2.5 py-1.5 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">
                  Pricing / Arrangement
                </label>
                <input
                  type="text"
                  value={modelingPricing}
                  onChange={(e) => setModelingPricing(e.target.value)}
                  onBlur={handleSaveModelingPlan}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="e.g. TFP / $350 travel split"
                  className="w-full rounded-md bg-white dark:bg-[#18181F] border border-[#D1D5DB] dark:border-[#32323B] focus:border-[#2563EB] px-2.5 py-1.5 text-xs font-mono text-[#141416] dark:text-[#F4F4F5] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">
                Planned Shoot Location
              </label>
              <input
                type="text"
                value={modelingLocation}
                onChange={(e) => setModelingLocation(e.target.value)}
                onBlur={handleSaveModelingPlan}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                placeholder="e.g. Point Reyes Cypress Tunnel"
                className="w-full rounded-md bg-white dark:bg-[#18181F] border border-[#D1D5DB] dark:border-[#32323B] focus:border-[#2563EB] px-2.5 py-1.5 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none"
              />
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              <label className="block text-[10px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">
                Extra Modeling Notes (Wardrobe, timing, ideas)
              </label>
              <textarea
                rows={3}
                value={modelingNotes}
                onChange={(e) => setModelingNotes(e.target.value)}
                onBlur={handleSaveModelingPlan}
                placeholder="Notes on outfits, lighting, availability, or past shoot context..."
                className="w-full flex-1 min-h-[72px] rounded-md bg-white dark:bg-[#18181F] border border-[#D1D5DB] dark:border-[#32323B] focus:border-[#2563EB] p-2.5 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none resize-y"
              />
            </div>
          </div>
        ) : (
          <div
            className={`${colSpanClass} p-4 flex flex-col lg:h-full lg:min-h-0 overflow-hidden bg-[#FAFAFB] dark:bg-[#111116]`}
          >
            <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                Inquiry Message &amp; Notes
              </span>
              {client.notes && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] dark:text-[#71717A]">
                    {client.notes.length} chars
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyField(client.notes, 'notes', 'inquiry notes')}
                    aria-label="Copy inquiry notes"
                    title="Copy inquiry notes"
                    className="text-[11px] font-medium text-[#6B7280] hover:text-[#2563EB] dark:text-[#A1A1AA] dark:hover:text-[#60A5FA] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === 'notes' ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    {copiedField === 'notes' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
            <div
              tabIndex={0}
              aria-label="Scrollable client inquiry notes"
              className="max-h-52 lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto pr-2 text-xs md:text-[13px] text-[#1F2937] dark:text-[#E4E4E7] leading-relaxed whitespace-pre-wrap border-t border-[#E2E8F0] dark:border-[#2C2C35] pt-2.5 rounded-b-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB] dark:focus-visible:outline-[#60A5FA]"
            >
              {client.notes || (
                <span className="text-[#9CA3AF] dark:text-[#71717A] italic">
                  No notes recorded.
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Large Pinterest Aesthetic Inspection Lightbox */}
      {pinterestLightboxOpen && safePinterestHref && pinterestImages.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pinterest aesthetic preview"
          onClick={() => setPinterestLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="rounded-lg bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#2C2C35] flex items-center justify-between gap-3 bg-[#FAFAFB] dark:bg-[#191920]">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white truncate">
                  {client.pinterestTitle || `${client.name} — Pinterest Aesthetic`}
                </h3>
                <p className="text-[11px] font-mono text-[#6B7280] dark:text-[#A1A1AA] truncate">
                  {safePinterestHref}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={safePinterestHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md px-3 py-1.5 bg-[#141416] dark:bg-white text-white dark:text-[#141416] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  Open on Pinterest
                  <ExternalLink size={12} />
                </a>
                <button
                  type="button"
                  onClick={() => setPinterestLightboxOpen(false)}
                  aria-label="Close Pinterest preview"
                  className="p-1.5 rounded-md text-[#6B7280] hover:text-[#141416] dark:text-[#A1A1AA] dark:hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto bg-[#F3F4F6] dark:bg-[#0D0D11]">
              {pinterestImages.length === 1 ? (
                <StagedImg
                  src={pinterestImages[0]}
                  alt={client.pinterestTitle || 'Pinterest board aesthetic'}
                  resolver={resolvePinterestImageSrc}
                  className="w-full max-h-[72vh] object-contain mx-auto rounded-md"
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {pinterestImages.map((imgUrl, idx) => (
                    <StagedImg
                      key={imgUrl}
                      src={imgUrl}
                      alt={`Pinterest aesthetic preview ${idx + 1}`}
                      resolver={resolvePinterestImageSrc}
                      className="w-full h-72 object-cover rounded-md border border-[#CBD5E1] dark:border-[#2C2C35]"
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
