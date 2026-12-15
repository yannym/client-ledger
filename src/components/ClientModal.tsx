import React, { useEffect, useMemo, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { X, MapPin, Plus, Image as ImageIcon, RefreshCw, Sparkles } from 'lucide-react';
import { ClientCoordinates, ClientRecord, ClientStatus } from '../types';
import { SESSION_TYPE_OPTIONS } from '../data';
import { MODEL_COUPLE_TAG } from '../utils/clientSearch';
import { fetchGalleryPreview, isSafeHttpUrl, normalizeExternalUrl } from '../utils/galleryPreview';
import GalleryCoverImg from './GalleryCoverImg';
import { checkQuotaError, usePlaceAutocomplete } from '../hooks/usePlaceAutocomplete';
import { detectReferralPerson } from '../utils/referralDetector';
import {
  normalizeInstagram,
  normalizeUrl,
  parseBudgetNumeric,
  parseTags
} from '../utils/honeybookParser';

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (clientData: Omit<ClientRecord, 'id' | 'createdAt'>, existingId?: string) => void;
  clientToEdit?: ClientRecord | null;
  defaultModelCouple?: boolean;
}

export default function ClientModal({
  isOpen,
  onClose,
  onSave,
  clientToEdit,
  defaultModelCouple = false
}: ClientModalProps) {
  const placesLib = useMapsLibrary('places');

  const [name, setName] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [location, setLocation] = useState('');
  const [coordinates, setCoordinates] = useState<ClientCoordinates | undefined>(undefined);
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [geocodedAt, setGeocodedAt] = useState<string | undefined>(undefined);
  const [dateInquired, setDateInquired] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionType, setSessionType] = useState<string>('Wedding');
  const [customSessionType, setCustomSessionType] = useState('');
  const [status, setStatus] = useState<ClientStatus>('Inquiry');
  const [budget, setBudget] = useState('');
  const [referralSource, setReferralSource] = useState('');
  const [planner, setPlanner] = useState('');
  const [pinterest, setPinterest] = useState('');
  const [honeybookUrl, setHoneybookUrl] = useState('');
  const [whatStoodOut, setWhatStoodOut] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [notes, setNotes] = useState('');

  // Past shoot gallery fields
  const [pastShootUrl, setPastShootUrl] = useState('');
  const [pastShootCoverUrl, setPastShootCoverUrl] = useState('');
  const [pastShootIconUrl, setPastShootIconUrl] = useState('');
  const [pastShootTitle, setPastShootTitle] = useState('');
  const [isPullingCover, setIsPullingCover] = useState(false);
  const [coverFeedback, setCoverFeedback] = useState('');

  // Modeling List planning fields
  const [modelingConcept, setModelingConcept] = useState('');
  const [modelingLocation, setModelingLocation] = useState('');
  const [modelingPricing, setModelingPricing] = useState('');
  const [modelingNotes, setModelingNotes] = useState('');

  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isResolvingLocation, setIsResolvingLocation] = useState(false);

  const { suggestions, isLoading: isSearchingPlaces, resetSession } = usePlaceAutocomplete(
    showSuggestions ? location : ''
  );

  const detectedReferrer = useMemo(() => {
    return (
      detectReferralPerson(notes, name, partnerName, location) ||
      detectReferralPerson(whatStoodOut, name, partnerName, location)
    );
  }, [notes, whatStoodOut, name, partnerName, location]);

  useEffect(() => {
    if (!isOpen) return;
    if (clientToEdit) {
      setName(clientToEdit.name);
      setPartnerName(clientToEdit.partnerName || '');
      setEmail(clientToEdit.email || '');
      setPhone(clientToEdit.phone || '');
      setInstagram(clientToEdit.instagram || '');
      setLocation(clientToEdit.location || '');
      setCoordinates(clientToEdit.coordinates);
      setPlaceId(clientToEdit.placeId);
      setGeocodedAt(clientToEdit.geocodedAt);
      setDateInquired(
        clientToEdit.dateInquired
          ? clientToEdit.dateInquired.slice(0, 10)
          : new Date().toISOString().slice(0, 10)
      );
      setSessionDate(clientToEdit.sessionDate ? clientToEdit.sessionDate.slice(0, 10) : '');
      const isPreset = SESSION_TYPE_OPTIONS.includes(
        clientToEdit.sessionType as (typeof SESSION_TYPE_OPTIONS)[number]
      );
      if (isPreset) {
        setSessionType(clientToEdit.sessionType);
        setCustomSessionType('');
      } else {
        setSessionType('__custom__');
        setCustomSessionType(clientToEdit.sessionType);
      }
      setStatus(clientToEdit.status);
      setBudget(
        clientToEdit.budget ||
          (clientToEdit.packageValue !== undefined ? `$${clientToEdit.packageValue.toLocaleString()}` : '')
      );
      setReferralSource(clientToEdit.referralSource || '');
      setPlanner(clientToEdit.planner || '');
      setPinterest(clientToEdit.pinterest || '');
      setHoneybookUrl(clientToEdit.honeybookUrl || '');
      setWhatStoodOut(clientToEdit.whatStoodOut || '');
      setTags(clientToEdit.tags || []);
      setTagInput('');
      setNotes(clientToEdit.notes || '');
      setPastShootUrl(clientToEdit.pastShootUrl || '');
      setPastShootCoverUrl(clientToEdit.pastShootCoverUrl || '');
      setPastShootIconUrl(clientToEdit.pastShootIconUrl || '');
      setPastShootTitle(clientToEdit.pastShootTitle || '');
      setModelingConcept(clientToEdit.modelingConcept || '');
      setModelingLocation(clientToEdit.modelingLocation || '');
      setModelingPricing(clientToEdit.modelingPricing || '');
      setModelingNotes(clientToEdit.modelingNotes || '');
    } else {
      setName('');
      setPartnerName('');
      setEmail('');
      setPhone('');
      setInstagram('');
      setLocation('');
      setCoordinates(undefined);
      setPlaceId(undefined);
      setGeocodedAt(undefined);
      setDateInquired(new Date().toISOString().slice(0, 10));
      setSessionDate('');
      setSessionType(defaultModelCouple ? 'Couples' : 'Wedding');
      setCustomSessionType('');
      setStatus('Inquiry');
      setBudget('');
      setReferralSource('');
      setPlanner('');
      setPinterest('');
      setHoneybookUrl('');
      setWhatStoodOut('');
      setTags(defaultModelCouple ? [MODEL_COUPLE_TAG] : []);
      setTagInput('');
      setNotes('');
      setPastShootUrl('');
      setPastShootCoverUrl('');
      setPastShootIconUrl('');
      setPastShootTitle('');
      setModelingConcept('');
      setModelingLocation('');
      setModelingPricing('');
      setModelingNotes('');
    }
    setCoverFeedback('');
    setShowSuggestions(false);
  }, [isOpen, clientToEdit, defaultModelCouple]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showSuggestions) {
          setShowSuggestions(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, showSuggestions, onClose]);

  if (!isOpen) return null;

  const isModelTagged = tags.some(
    (t) => t.trim().toLowerCase() === MODEL_COUPLE_TAG.toLowerCase()
  );

  const handleToggleModelTag = () => {
    if (isModelTagged) {
      setTags((prev) =>
        prev.filter((t) => t.trim().toLowerCase() !== MODEL_COUPLE_TAG.toLowerCase())
      );
    } else {
      setTags((prev) => [...prev, MODEL_COUPLE_TAG]);
    }
  };

  const handlePullPastShootPreview = async (urlToPull?: string) => {
    const normalized = normalizeExternalUrl(urlToPull ?? pastShootUrl);
    if (!normalized) {
      setCoverFeedback('Enter a valid http(s) gallery link.');
      return null;
    }

    setIsPullingCover(true);
    setCoverFeedback('');
    try {
      const preview = await fetchGalleryPreview(normalized);
      setPastShootUrl(preview.resolvedUrl || normalized);
      setPastShootCoverUrl(preview.coverImageUrl || '');
      setPastShootIconUrl(preview.iconUrl || '');
      setPastShootTitle(preview.title || '');
      if (!preview.coverImageUrl) {
        setCoverFeedback('Pulled favicon (no cover image meta tag exposed on link).');
      } else {
        setCoverFeedback(preview.title ? `Pulled cover from "${preview.title}"` : 'Gallery cover photo pulled.');
      }
      return preview;
    } catch (err) {
      setCoverFeedback(err instanceof Error ? err.message : 'Unable to pull cover image.');
      return null;
    } finally {
      setIsPullingCover(false);
    }
  };

  const handleSelectPrediction = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'id']
      });
      const resolvedLabel =
        place.formattedAddress || place.displayName || suggestion.placePrediction.text.text;
      setLocation(resolvedLabel);
      if (place.location) {
        setCoordinates({
          lat: place.location.lat(),
          lng: place.location.lng()
        });
        setPlaceId(place.id || undefined);
        setGeocodedAt(new Date().toISOString());
      }
      setShowSuggestions(false);
      resetSession();
    } catch (err) {
      checkQuotaError(err);
      setLocation(suggestion.placePrediction.text.text);
      setShowSuggestions(false);
      resetSession();
    }
  };

  const handleAddTag = () => {
    const newTags = parseTags(tagInput);
    if (newTags.length > 0) {
      const merged = Array.from(new Set([...tags, ...newTags]));
      setTags(merged);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const cleanLocation = location.trim();
    let finalCoords = coordinates;
    let finalPlaceId = placeId;
    let finalGeocodedAt = geocodedAt;

    const locationChanged = clientToEdit
      ? clientToEdit.location !== cleanLocation
      : Boolean(cleanLocation);
    if (cleanLocation && (!finalCoords || locationChanged) && placesLib?.Place) {
      setIsResolvingLocation(true);
      try {
        const { places } = await placesLib.Place.searchByText({
          textQuery: cleanLocation,
          fields: ['location', 'id'],
          maxResultCount: 1
        });
        const first = places?.[0];
        if (first?.location) {
          finalCoords = {
            lat: first.location.lat(),
            lng: first.location.lng()
          };
          finalPlaceId = first.id || undefined;
          finalGeocodedAt = new Date().toISOString();
        }
      } catch (err) {
        checkQuotaError(err);
      } finally {
        setIsResolvingLocation(false);
      }
    }

    const normalizedShootUrl = normalizeExternalUrl(pastShootUrl);
    let finalCover = pastShootCoverUrl;
    let finalIcon = pastShootIconUrl;
    let finalShootTitle = pastShootTitle;

    const shootUrlChanged = clientToEdit
      ? (clientToEdit.pastShootUrl || '') !== normalizedShootUrl
      : Boolean(normalizedShootUrl);
    if (normalizedShootUrl && (!finalCover || shootUrlChanged)) {
      const pulled = await handlePullPastShootPreview(normalizedShootUrl);
      if (pulled) {
        finalCover = pulled.coverImageUrl;
        finalIcon = pulled.iconUrl;
        finalShootTitle = pulled.title;
      }
    } else if (!normalizedShootUrl) {
      finalCover = '';
      finalIcon = '';
      finalShootTitle = '';
    }

    const pendingTags = parseTags(tagInput);
    const mergedTags = Array.from(new Set([...tags, ...pendingTags]));

    const finalSessionType =
      sessionType === '__custom__'
        ? customSessionType.trim() || 'Portrait'
        : sessionType;

    const cleanBudget = budget.trim();
    const numericValue = parseBudgetNumeric(cleanBudget);
    const normalizedIg = normalizeInstagram(instagram);
    const prevIg = clientToEdit?.instagram ? normalizeInstagram(clientToEdit.instagram) : '';
    const keepCachedIg = Boolean(normalizedIg) && normalizedIg.toLowerCase() === prevIg.toLowerCase();

    const normalizedPinterest = normalizeUrl(pinterest) || pinterest.trim() || undefined;
    const prevPinterest = clientToEdit?.pinterest
      ? normalizeUrl(clientToEdit.pinterest) || clientToEdit.pinterest.trim()
      : undefined;
    const keepCachedPinterest =
      Boolean(normalizedPinterest) && normalizedPinterest === prevPinterest;

    onSave(
      {
        messageId: clientToEdit?.messageId,
        honeybookUrl: normalizeUrl(honeybookUrl) || honeybookUrl.trim() || undefined,
        name: name.trim(),
        partnerName: partnerName.trim() || undefined,
        email: email.trim(),
        phone: phone.trim(),
        instagram: normalizedIg,
        instagramAvatarUrl: keepCachedIg ? clientToEdit?.instagramAvatarUrl : undefined,
        instagramTitle: keepCachedIg ? clientToEdit?.instagramTitle : undefined,
        instagramBio: keepCachedIg ? clientToEdit?.instagramBio : undefined,
        instagramFetchedHandle: keepCachedIg ? clientToEdit?.instagramFetchedHandle : undefined,
        location: cleanLocation,
        coordinates: cleanLocation ? finalCoords : undefined,
        placeId: cleanLocation ? finalPlaceId : undefined,
        geocodedAt: cleanLocation ? finalGeocodedAt : undefined,
        dateInquired: dateInquired || new Date().toISOString().slice(0, 10),
        sessionDate: sessionDate || '',
        sessionType: finalSessionType,
        status,
        tags: mergedTags,
        budget: cleanBudget || undefined,
        packageValue: numericValue,
        referralSource: referralSource.trim() || undefined,
        planner: planner.trim() || undefined,
        pinterest: normalizedPinterest,
        pinterestCoverUrl: keepCachedPinterest ? clientToEdit?.pinterestCoverUrl : undefined,
        pinterestTitle: keepCachedPinterest ? clientToEdit?.pinterestTitle : undefined,
        pinterestPreviewImages: keepCachedPinterest ? clientToEdit?.pinterestPreviewImages : undefined,
        pinterestFetchedUrl: keepCachedPinterest ? clientToEdit?.pinterestFetchedUrl : undefined,
        whatStoodOut: whatStoodOut.trim() || undefined,
        source: clientToEdit?.source || 'Manual',
        notes: notes.trim(),
        pastShootUrl: normalizedShootUrl || undefined,
        pastShootCoverUrl: finalCover || undefined,
        pastShootIconUrl: finalIcon || undefined,
        pastShootTitle: finalShootTitle || undefined,
        modelingConcept: modelingConcept.trim() || undefined,
        modelingLocation: modelingLocation.trim() || undefined,
        modelingPricing: modelingPricing.trim() || undefined,
        modelingNotes: modelingNotes.trim() || undefined
      },
      clientToEdit?.id
    );
    onClose();
  };

  const inputClass =
    'w-full rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] focus:bg-white dark:focus:bg-[#141418] px-3 py-2 text-sm text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] dark:placeholder-[#71717A] focus:outline-none transition-colors';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={clientToEdit ? 'Edit Client Record' : 'New Client Record'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="rounded-lg bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8F0] dark:border-[#2C2C35] flex items-center justify-between bg-[#FAFAFB] dark:bg-[#191920]">
          <h2 className="text-lg font-display font-semibold text-[#141416] dark:text-white">
            {clientToEdit ? 'Edit Client Record' : 'New Client Record'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-[#6B7280] hover:text-[#141416] dark:text-[#A1A1AA] dark:hover:text-white p-1.5 rounded-md transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Client Name <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Emma Pierce"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Partner Name
              </label>
              <input
                type="text"
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder="e.g. Samuel Deacon"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(415) 555-0192"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Instagram Handle
              </label>
              <input
                type="text"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@clienthandle"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Referral Source
              </label>
              <input
                type="text"
                value={referralSource}
                onChange={(e) => setReferralSource(e.target.value)}
                placeholder="Instagram, TikTok, Google, Friend..."
                className={inputClass}
              />
              {detectedReferrer && referralSource.trim().toLowerCase() !== detectedReferrer.toLowerCase() && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] bg-[#EFF6FF] dark:bg-[#2563EB]/15 border border-[#BFDBFE] dark:border-[#2563EB]/40 rounded px-2.5 py-1 text-[#2563EB] dark:text-[#60A5FA]">
                  <span>Suggested referral: <strong>{detectedReferrer}</strong></span>
                  <button
                    type="button"
                    onClick={() => setReferralSource(detectedReferrer)}
                    className="font-semibold underline hover:text-[#1D4ED8] dark:hover:text-white cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Past Shoot Gallery Link & Card Background Preview */}
          <div className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB] dark:bg-[#191920] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#374151] dark:text-[#D4D4D8] inline-flex items-center gap-1.5">
                <ImageIcon size={13} className="text-[#2563EB] dark:text-[#60A5FA]" />
                Past Shoot Gallery Link (Card Background Cover)
              </label>
              {isSafeHttpUrl(pastShootCoverUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    setPastShootCoverUrl('');
                    setPastShootTitle('');
                  }}
                  className="text-[11px] text-[#6B7280] hover:text-[#DC2626] cursor-pointer"
                >
                  Clear Cover
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={pastShootUrl}
                onChange={(e) => {
                  const next = e.target.value;
                  setPastShootUrl(next);
                  setCoverFeedback('');
                  if (clientToEdit && next.trim() !== (clientToEdit.pastShootUrl || '')) {
                    setPastShootCoverUrl('');
                    setPastShootTitle('');
                  }
                }}
                onBlur={() => {
                  const normalized = normalizeExternalUrl(pastShootUrl);
                  if (normalized && !pastShootCoverUrl && !isPullingCover) {
                    void handlePullPastShootPreview(normalized);
                  }
                }}
                placeholder="https://galleries.mishchukphoto.com/..."
                className={`flex-1 min-w-0 ${inputClass} font-mono text-xs`}
              />
              <button
                type="button"
                disabled={isPullingCover || !pastShootUrl.trim()}
                onClick={() => void handlePullPastShootPreview()}
                className="rounded-md px-3.5 py-2 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-xs font-medium text-[#141416] dark:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw size={12} className={isPullingCover ? 'animate-spin' : ''} />
                {isPullingCover ? 'Pulling...' : 'Pull Cover'}
              </button>
            </div>

            {(isSafeHttpUrl(pastShootCoverUrl) || isSafeHttpUrl(pastShootIconUrl) || coverFeedback) && (
              <div className="flex items-center gap-3 pt-1">
                {isSafeHttpUrl(pastShootCoverUrl) ? (
                  <GalleryCoverImg
                    src={pastShootCoverUrl}
                    alt="Gallery cover preview"
                    className="w-20 h-12 rounded-md object-cover border border-[#CBD5E1] dark:border-[#32323B] shrink-0"
                    onPermanentFail={() => setPastShootCoverUrl('')}
                  />
                ) : isSafeHttpUrl(pastShootIconUrl) ? (
                  <img
                    src={pastShootIconUrl}
                    alt="Gallery favicon"
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-md object-contain border border-[#CBD5E1] dark:border-[#32323B] p-1 bg-white shrink-0"
                  />
                ) : null}
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate">
                  {coverFeedback || pastShootTitle || 'Unique shoot cover linked to client card.'}
                </div>
              </div>
            )}
          </div>

          {/* Location with Places Autocomplete */}
          <div className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8]">
                Location / Venue / City
              </label>
              {coordinates && (
                <span className="text-[11px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                  Pinned {coordinates.lat.toFixed(3)}, {coordinates.lng.toFixed(3)}
                </span>
              )}
            </div>
            <div className="relative">
              <MapPin size={14} className="absolute left-3 top-2.5 text-[#9CA3AF] pointer-events-none" />
              <input
                type="text"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setCoordinates(undefined);
                  setPlaceId(undefined);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                placeholder="Search city, neighborhood, or venue..."
                className={`${inputClass} pl-9`}
              />
            </div>

            {showSuggestions && (suggestions.length > 0 || isSearchingPlaces) && (
              <div className="absolute left-0 right-0 mt-1 rounded-md bg-white dark:bg-[#1A1A20] border border-[#CBD5E1] dark:border-[#3F3F46] z-30 max-h-48 overflow-y-auto shadow-xl">
                {isSearchingPlaces && suggestions.length === 0 && (
                  <div className="px-3 py-2 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Searching Google Places...
                  </div>
                )}
                {suggestions.map((suggestion, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleSelectPrediction(suggestion)}
                    className="w-full text-left px-3 py-2 text-xs text-[#141416] dark:text-[#F4F4F5] hover:bg-[#EFF6FF] dark:hover:bg-[#27272A] hover:text-[#2563EB] dark:hover:text-[#60A5FA] border-b border-[#F3F4F6] dark:border-[#26262B] last:border-b-0 transition-colors cursor-pointer"
                  >
                    {suggestion.placePrediction?.text.text}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Date Inquired
              </label>
              <input
                type="date"
                value={dateInquired}
                onChange={(e) => setDateInquired(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Session / Desired Date
              </label>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ClientStatus)}
                className={inputClass}
              >
                <option value="Inquiry">Inquiry</option>
                <option value="Booked">Booked</option>
                <option value="Completed">Completed</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Session Type
              </label>
              <select
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value)}
                className={inputClass}
              >
                {SESSION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                <option value="__custom__">Custom Session Type...</option>
              </select>
              {sessionType === '__custom__' && (
                <input
                  type="text"
                  value={customSessionType}
                  onChange={(e) => setCustomSessionType(e.target.value)}
                  placeholder="Enter custom session type"
                  className={`${inputClass} mt-2`}
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Budget / Value
              </label>
              <input
                type="text"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. $3.5K or 500-600"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Planner / Coordinator
              </label>
              <input
                type="text"
                value={planner}
                onChange={(e) => setPlanner(e.target.value)}
                placeholder="Planner name (optional)"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                Pinterest Board URL
              </label>
              <input
                type="url"
                value={pinterest}
                onChange={(e) => setPinterest(e.target.value)}
                placeholder="https://pin.it/..."
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                HoneyBook Project URL
              </label>
              <input
                type="url"
                value={honeybookUrl}
                onChange={(e) => setHoneybookUrl(e.target.value)}
                placeholder="https://www.honeybook.com/app/..."
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          {/* Tags + One-Click Potential Model Couple Toggle */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8]">
                Tags
              </label>
              <button
                type="button"
                onClick={handleToggleModelTag}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  isModelTagged
                    ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]'
                    : 'border-[#CBD5E1] dark:border-[#32323B] text-[#4B5563] dark:text-[#A1A1AA] hover:border-[#2563EB]'
                }`}
              >
                <Sparkles size={11} />
                {isModelTagged ? 'Tagged: Potential Model Couple' : '+ Tag Potential Model Couple'}
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Type tag and press Enter (e.g. super-8, film, Potential Model Couple)"
                className={`flex-1 ${inputClass}`}
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="rounded-md px-4 py-2 border border-[#CBD5E1] dark:border-[#32323B] hover:border-[#2563EB] text-xs font-medium text-[#141416] dark:text-white transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus size={13} />
                Add Tag
              </button>
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2.5">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="rounded-md text-xs text-[#374151] dark:text-[#D4D4D8] hover:text-[#DC2626] dark:hover:text-[#F87171] border border-[#CBD5E1] dark:border-[#32323B] px-2.5 py-1 transition-colors flex items-center gap-1.5 cursor-pointer"
                    title="Remove tag"
                  >
                    <span>#{tag}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Modeling Shoot Plan Section (Shown whenever tagged as Potential Model Couple or already populated) */}
          {(isModelTagged || modelingConcept || modelingLocation || modelingPricing || modelingNotes) && (
            <div className="rounded-md border border-[#BFDBFE] dark:border-[#2563EB]/40 bg-[#EFF6FF]/50 dark:bg-[#2563EB]/10 p-4 space-y-3">
              <div className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1.5">
                <Sparkles size={13} />
                Modeling List: Future Shoot Details
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                    Future Shoot Concept
                  </label>
                  <input
                    type="text"
                    value={modelingConcept}
                    onChange={(e) => setModelingConcept(e.target.value)}
                    placeholder="Editorial sunset + Super 8"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                    Planned Location
                  </label>
                  <input
                    type="text"
                    value={modelingLocation}
                    onChange={(e) => setModelingLocation(e.target.value)}
                    placeholder="e.g. Big Sur Headlands"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                    Pricing / Trade Terms
                  </label>
                  <input
                    type="text"
                    value={modelingPricing}
                    onChange={(e) => setModelingPricing(e.target.value)}
                    placeholder="e.g. TFP / $300 travel"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
                  Extra Shoot Notes
                </label>
                <textarea
                  rows={2}
                  value={modelingNotes}
                  onChange={(e) => setModelingNotes(e.target.value)}
                  placeholder="Wardrobe ideas, props, season timing..."
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
              What Stood Out to Client
            </label>
            <input
              type="text"
              value={whatStoodOut}
              onChange={(e) => setWhatStoodOut(e.target.value)}
              placeholder="e.g. Super 8 film, documentary storytelling..."
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1">
              Inquiry Message / Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Creative vision, venue details, referral context..."
              className={`${inputClass} resize-none`}
            />
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#2C2C35] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-4 py-2 text-xs font-medium border border-[#CBD5E1] dark:border-[#32323B] text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isResolvingLocation || isPullingCover}
              className="rounded-md px-5 py-2 text-xs font-semibold bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] transition-colors cursor-pointer disabled:opacity-60"
            >
              {isResolvingLocation
                ? 'Pinning Location...'
                : isPullingCover
                  ? 'Pulling Gallery Cover...'
                  : clientToEdit
                    ? 'Save Changes'
                    : 'Add Client'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
