import React, { useEffect, useState } from 'react';
import { ClientRecord } from '../types';
import { formatDisplayDate, isPotentialModelCouple, MODEL_COUPLE_TAG } from '../utils/clientSearch';
import { fetchGalleryPreview, isSafeHttpUrl, normalizeExternalUrl } from '../utils/galleryPreview';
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
  Check
} from 'lucide-react';

interface ClientDetailPanelProps {
  client: ClientRecord | null;
  onEdit: (client: ClientRecord) => void;
  onDelete: (id: string) => void;
  onViewOnMap: (client: ClientRecord) => void;
  onUpdateClientFields?: (id: string, updates: Partial<ClientRecord>) => void;
  isModelingView?: boolean;
  heightPx?: number;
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
  isModelingView = false,
  heightPx
}: ClientDetailPanelProps) {
  const [shootUrlInput, setShootUrlInput] = useState('');
  const [isPullingCover, setIsPullingCover] = useState(false);
  const [coverErrorMsg, setCoverErrorMsg] = useState('');
  const [coverLoadError, setCoverLoadError] = useState(false);
  const [iconLoadError, setIconLoadError] = useState(false);

  const [modelingConcept, setModelingConcept] = useState('');
  const [modelingLocation, setModelingLocation] = useState('');
  const [modelingPricing, setModelingPricing] = useState('');
  const [modelingNotes, setModelingNotes] = useState('');
  const [planSavedFlash, setPlanSavedFlash] = useState(false);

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
  }, [client?.id, client?.pastShootUrl, client?.pastShootCoverUrl, client?.modelingConcept, client?.modelingLocation, client?.modelingPricing, client?.modelingNotes]);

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

  return (
    <section
      aria-label="Selected client details"
      style={heightPx ? ({ '--detail-h': `${heightPx}px` } as React.CSSProperties) : undefined}
      className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden lg:h-[var(--detail-h)]"
    >
      {/* Hero Banner Header: Uses Unique Past-Shoot Cover Photo When Available */}
      <div className="relative px-5 py-4 bg-gradient-to-r from-[#3D2417] via-[#5A3522] to-[#2B1A12] text-white shrink-0 overflow-hidden">
        {hasCoverPhoto && (
          <>
            <img
              src={client.pastShootCoverUrl}
              alt={client.pastShootTitle ? `${client.name} gallery cover` : ''}
              referrerPolicy="no-referrer"
              onError={() => setCoverLoadError(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#140E0B]/88 via-[#1E140E]/70 to-[#110C0A]/82"
            />
          </>
        )}

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] text-white/80 truncate flex items-center gap-1.5">
              <span>{isModelingView ? 'Modeling List' : 'Clients'} &rsaquo; {client.name}</span>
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
                  <span className="font-mono tabular-nums">{formatDisplayDate(client.sessionDate)}</span>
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
            {client.location && (
              <button
                type="button"
                onClick={() => onViewOnMap(client)}
                className="px-3 py-1.5 rounded-md bg-black/30 hover:bg-black/45 border border-white/15 text-xs font-medium text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap backdrop-blur-xs"
              >
                <MapPin size={13} />
                Locate
              </button>
            )}
            <button
              type="button"
              onClick={() => onEdit(client)}
              className="px-3.5 py-1.5 rounded-md bg-white text-[#141416] hover:bg-[#F3F4F6] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Edit3 size={13} />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(client.id)}
              aria-label={`Delete ${client.name}`}
              className="px-3 py-1.5 rounded-md bg-black/30 hover:bg-[#DC2626] border border-white/15 text-xs font-medium text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap backdrop-blur-xs"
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
            {hasCoverPhoto ? (
              <img
                src={client.pastShootCoverUrl}
                alt={client.name}
                referrerPolicy="no-referrer"
                onError={() => setCoverLoadError(true)}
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
            <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
            <span className={`font-semibold ${statusTextClass}`}>{client.status}</span>
            <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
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
          {client.pinterest && isSafeHttpUrl(client.pinterest) && (
            <a
              href={client.pinterest}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#374151] dark:text-[#D4D4D8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Pinterest
              <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>

      {/* 3-Column Body on Desktop / Vertically Stacked on Mobile */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0] dark:divide-[#2C2C35] lg:overflow-hidden">
        {/* Column 1: Contact, Venue & Past Shoot Gallery Link */}
        <div className="lg:col-span-4 p-4 space-y-3 text-xs lg:overflow-y-auto">
          <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
            Contact &amp; Location
          </div>
          <dl className="space-y-2">
            <div className="grid grid-cols-[74px_1fr] gap-2 items-center">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Phone</dt>
              <dd className="font-mono tabular-nums text-[#141416] dark:text-[#F4F4F5] truncate">
                {client.phone ? (
                  <a
                    href={`tel:${client.phone}`}
                    className="hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors inline-flex items-center gap-1.5"
                  >
                    <Phone size={11} className="text-[#6B7280] shrink-0" />
                    {client.phone}
                  </a>
                ) : (
                  <span className="text-[#9CA3AF] dark:text-[#52525B]">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[74px_1fr] gap-2 items-center">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Email</dt>
              <dd className="text-[#141416] dark:text-[#F4F4F5] break-all">
                {client.email ? (
                  <a
                    href={`mailto:${client.email}`}
                    className="hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors inline-flex items-center gap-1.5"
                  >
                    <Mail size={11} className="text-[#6B7280] shrink-0" />
                    {client.email}
                  </a>
                ) : (
                  <span className="text-[#9CA3AF] dark:text-[#52525B]">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[74px_1fr] gap-2 items-center">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Instagram</dt>
              <dd className="font-mono text-[#141416] dark:text-[#F4F4F5] truncate">
                {cleanIgHandle ? (
                  <a
                    href={`https://instagram.com/${cleanIgHandle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                  >
                    @{cleanIgHandle}
                    <ExternalLink size={10} />
                  </a>
                ) : (
                  <span className="text-[#9CA3AF] dark:text-[#52525B]">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[74px_1fr] gap-2 items-start">
              <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Location</dt>
              <dd className="text-[#141416] dark:text-[#F4F4F5] leading-snug">
                <div>{client.location || <span className="text-[#9CA3AF] dark:text-[#52525B]">Not specified</span>}</div>
              </dd>
            </div>
          </dl>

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
                  placeholder="https://...pic-time.com/..."
                  className="flex-1 min-w-0 rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#D1D5DB] dark:border-[#32323B] focus:border-[#2563EB] px-2.5 py-1.5 text-[11px] font-mono text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isPullingCover}
                  onClick={() => void handlePullCover()}
                  className="rounded-md px-2.5 py-1.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 shrink-0"
                >
                  <RefreshCw size={11} className={isPullingCover ? 'animate-spin' : ''} />
                  {isPullingCover ? 'Pulling...' : 'Pull Cover'}
                </button>
              </div>
              {coverErrorMsg && (
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">{coverErrorMsg}</div>
              )}
            </div>
          )}
        </div>

        {/* Column 2: About This Project */}
        <div className="lg:col-span-4 p-4 space-y-2 text-xs lg:overflow-y-auto">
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
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">Lead Source</div>
              <div className="bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E5E7EB] dark:border-[#2C2C35] rounded-md px-2.5 py-1.5 text-[#141416] dark:text-[#F4F4F5] truncate">
                {client.referralSource || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-0.5">Desired Date</div>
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
            <div>
              <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Tags: </span>
              <span className="text-[#374151] dark:text-[#D4D4D8]">
                {client.tags.length > 0 ? client.tags.map((t) => `#${t}`).join(' · ') : 'None'}
              </span>
            </div>
            {client.whatStoodOut && (
              <div>
                <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">What stood out: </span>
                <span className="text-[#141416] dark:text-[#F4F4F5]">{client.whatStoodOut}</span>
              </div>
            )}
            {!isModelingView && (client.modelingConcept || client.modelingLocation || client.modelingPricing) && (
              <div className="pt-1.5 border-t border-[#E5E7EB] dark:border-[#2C2C35] text-[11px] text-[#374151] dark:text-[#D4D4D8]">
                <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">Future Model Plan: </span>
                {[client.modelingConcept, client.modelingLocation, client.modelingPricing].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Future Shoot Plan (in Modeling List) OR Bounded Scrollable Notes (in Directory) */}
        {isModelingView && onUpdateClientFields ? (
          <div className="lg:col-span-4 p-4 flex flex-col lg:h-full lg:min-h-0 overflow-y-auto bg-[#FAFAFB] dark:bg-[#111116] space-y-2 text-xs">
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
          <div className="lg:col-span-4 p-4 flex flex-col lg:h-full lg:min-h-0 overflow-hidden bg-[#FAFAFB] dark:bg-[#111116]">
            <div className="flex items-center justify-between mb-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                Inquiry Message &amp; Notes
              </span>
              {client.notes && (
                <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] dark:text-[#71717A]">
                  {client.notes.length} chars
                </span>
              )}
            </div>
            <div
              tabIndex={0}
              aria-label="Scrollable client inquiry notes"
              className="max-h-52 lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto pr-2 text-xs md:text-[13px] text-[#1F2937] dark:text-[#E4E4E7] leading-relaxed whitespace-pre-wrap border-t border-[#E2E8F0] dark:border-[#2C2C35] pt-2.5"
            >
              {client.notes || (
                <span className="text-[#9CA3AF] dark:text-[#71717A] italic">No notes recorded.</span>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
