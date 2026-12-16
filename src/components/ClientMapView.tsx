import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary
} from '@vis.gl/react-google-maps';
import { ClientCoordinates, ClientRecord, ClientStatus } from '../types';
import { checkQuotaError } from '../hooks/usePlaceAutocomplete';
import { formatDisplayDate, matchesClientQuery } from '../utils/clientSearch';
import ResizeHandle from './ResizeHandle';
import {
  LocateFixed,
  MapPin,
  Search,
  RefreshCw,
  Edit3,
  ChevronLeft,
  ChevronRight,
  X,
  List,
  Map as MapIcon
} from 'lucide-react';

interface CoordinateUpdate {
  id: string;
  coords: ClientCoordinates;
  placeId?: string;
}

interface ClientMapViewProps {
  clients: ClientRecord[];
  focusedClientId: string | null;
  isModalOpen?: boolean;
  isDark?: boolean;
  onFocusClient: (id: string | null) => void;
  onOpenClientInDirectory: (clientId: string) => void;
  onBatchUpdateCoordinates: (updates: CoordinateUpdate[]) => void;
  onEditClient: (client: ClientRecord) => void;
  onDeleteClient: (id: string) => void;
}

interface MarkerWithRefProps {
  key?: React.Key;
  position: google.maps.LatLngLiteral;
  zIndex?: number;
  title?: string;
  children?: React.ReactNode;
  onMarkerClick: (marker: google.maps.marker.AdvancedMarkerElement) => void;
  onMarkerDoubleClick?: () => void;
}

const AdvancedMarkerWithRef = ({
  children,
  onMarkerClick,
  onMarkerDoubleClick,
  position,
  zIndex,
  title
}: MarkerWithRefProps) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const lastClickTsRef = useRef<number>(0);

  useEffect(() => {
    const el = marker?.element;
    if (!el || !onMarkerDoubleClick) return;
    const handleNativeDblClick = (e: MouseEvent) => {
      e.stopPropagation();
      onMarkerDoubleClick();
    };
    el.addEventListener('dblclick', handleNativeDblClick);
    return () => el.removeEventListener('dblclick', handleNativeDblClick);
  }, [marker, onMarkerDoubleClick]);

  return (
    <AdvancedMarker
      ref={markerRef}
      position={position}
      zIndex={zIndex}
      title={title}
      onClick={() => {
        const now = Date.now();
        if (onMarkerDoubleClick && now - lastClickTsRef.current < 420) {
          lastClickTsRef.current = 0;
          onMarkerDoubleClick();
          return;
        }
        lastClickTsRef.current = now;
        if (marker) {
          onMarkerClick(marker);
        }
      }}
    >
      {children}
    </AdvancedMarker>
  );
};

interface CachedGeoEntry {
  lat: number;
  lng: number;
  placeId?: string;
  cachedAt: number;
}

const GEO_CACHE_KEY = 'AtelierLedger_GeoCache_v1';
const MAP_SIDEBAR_WIDTH_KEY = 'AtelierLedger_MapSidebarWidth_v1';
const MAP_HEIGHT_KEY = 'AtelierLedger_MapHeight_v1';
const GEO_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_CENTER = { lat: 39.8283, lng: -98.5795 };
const STATUS_FILTER_OPTIONS = ['All', 'Inquiry', 'Booked', 'Completed'] as const;

function loadGeoCache(): Record<string, CachedGeoEntry> {
  try {
    const raw = localStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedGeoEntry>;
    const now = Date.now();
    const valid: Record<string, CachedGeoEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.lat === 'number' && typeof v.lng === 'number' && now - (v.cachedAt || 0) < GEO_CACHE_TTL_MS) {
        valid[k] = v;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function saveGeoCache(cache: Record<string, CachedGeoEntry>) {
  try {
    localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeLocationKey(loc: string): string {
  return loc.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isNonGeographicLocation(loc: string): boolean {
  const low = normalizeLocationKey(loc);
  if (!low || low.length < 3) return true;
  const nonGeoPatterns = [
    /^any$/,
    /open to suggest/,
    /our house/,
    /don'?t have/,
    /don’t have/,
    /not sure/,
    /^tbd$/,
    /^idk$/,
    /somewhere/,
    /^unsure$/,
    /flexible/,
    /undecided/,
    /^n\/a$/,
    /^none$/
  ];
  return nonGeoPatterns.some((pat) => pat.test(low));
}

interface PinGroup {
  coordKey: string;
  coordinates: ClientCoordinates;
  clients: Array<ClientRecord & { coordinates: ClientCoordinates }>;
}

export default function ClientMapView({
  clients,
  focusedClientId,
  isModalOpen = false,
  isDark = false,
  onFocusClient,
  onOpenClientInDirectory,
  onBatchUpdateCoordinates,
  onEditClient,
  onDeleteClient
}: ClientMapViewProps) {
  const map = useMap();
  const isLoaded = useApiIsLoaded();
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(focusedClientId);
  const [selectedMarker, setSelectedMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodeProgress, setGeocodeProgress] = useState('');
  const [mobilePane, setMobilePane] = useState<'map' | 'list'>('map');
  const autoGeocodedSignatureRef = useRef('');

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(MAP_SIDEBAR_WIDTH_KEY));
      if (!isNaN(saved) && saved >= 260 && saved <= 620) return saved;
    } catch {
      // Ignore storage error
    }
    return 380;
  });

  const [mapHeight, setMapHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(MAP_HEIGHT_KEY));
      if (!isNaN(saved) && saved >= 420 && saved <= 960) return saved;
    } catch {
      // Ignore storage error
    }
    return 660;
  });

  useEffect(() => {
    try {
      localStorage.setItem(MAP_SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    } catch {
      // Ignore
    }
  }, [sidebarWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(MAP_HEIGHT_KEY, String(mapHeight));
    } catch {
      // Ignore
    }
  }, [mapHeight]);

  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const statusTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      return matchesClientQuery(c, searchQuery);
    });
  }, [clients, statusFilter, searchQuery]);

  const mappedClients = useMemo(() => {
    return filteredClients
      .filter((c): c is ClientRecord & { coordinates: ClientCoordinates } => Boolean(c.coordinates))
      .sort((a, b) => b.coordinates.lat - a.coordinates.lat);
  }, [filteredClients]);

  const pinGroups = useMemo<PinGroup[]>(() => {
    const groups = new globalThis.Map<string, PinGroup>();
    for (const c of mappedClients) {
      const coordKey = `${c.coordinates.lat.toFixed(5)},${c.coordinates.lng.toFixed(5)}`;
      const existing = groups.get(coordKey);
      if (existing) {
        existing.clients.push(c);
      } else {
        groups.set(coordKey, {
          coordKey,
          coordinates: c.coordinates,
          clients: [c]
        });
      }
    }
    return Array.from(groups.values());
  }, [mappedClients]);

  const unmappedClients = useMemo(() => {
    return filteredClients.filter(
      (c) => c.location && !c.coordinates && !isNonGeographicLocation(c.location)
    );
  }, [filteredClients]);

  const uniqueUnmappedLocationCount = useMemo(() => {
    const set = new Set<string>();
    unmappedClients.forEach((c) => set.add(normalizeLocationKey(c.location)));
    return set.size;
  }, [unmappedClients]);

  const activeClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const activePinGroup = useMemo(() => {
    if (!activeClient?.coordinates) return null;
    const key = `${activeClient.coordinates.lat.toFixed(5)},${activeClient.coordinates.lng.toFixed(5)}`;
    return pinGroups.find((g) => g.coordKey === key) || null;
  }, [activeClient, pinGroups]);

  const geocodeMissingClients = useCallback(
    async (targets: ClientRecord[]) => {
      if (!placesLib?.Place || targets.length === 0) return;
      setIsGeocoding(true);

      const cache = loadGeoCache();
      const byLocationKey = new globalThis.Map<string, { rawLocation: string; clients: ClientRecord[] }>();

      for (const client of targets) {
        if (!client.location.trim() || isNonGeographicLocation(client.location)) continue;
        const key = normalizeLocationKey(client.location);
        const bucket = byLocationKey.get(key);
        if (bucket) {
          bucket.clients.push(client);
        } else {
          byLocationKey.set(key, { rawLocation: client.location.trim(), clients: [client] });
        }
      }

      const uniqueBuckets = Array.from(byLocationKey.entries());
      const updates: CoordinateUpdate[] = [];
      let apiCallsMade = 0;

      for (let i = 0; i < uniqueBuckets.length; i++) {
        const [locKey, bucket] = uniqueBuckets[i];
        const cached = cache[locKey];

        if (cached) {
          for (const client of bucket.clients) {
            updates.push({
              id: client.id,
              coords: { lat: cached.lat, lng: cached.lng },
              placeId: cached.placeId
            });
          }
          continue;
        }

        setGeocodeProgress(`Pinning venue ${i + 1} of ${uniqueBuckets.length}...`);

        try {
          apiCallsMade++;
          const { places } = await placesLib.Place.searchByText({
            textQuery: bucket.rawLocation,
            fields: ['location', 'id'],
            maxResultCount: 1
          });
          const match = places?.[0];
          if (match?.location) {
            const coords = {
              lat: match.location.lat(),
              lng: match.location.lng()
            };
            const placeId = match.id || undefined;
            cache[locKey] = {
              lat: coords.lat,
              lng: coords.lng,
              placeId,
              cachedAt: Date.now()
            };
            for (const client of bucket.clients) {
              updates.push({ id: client.id, coords, placeId });
            }
          }
        } catch (err) {
          if (checkQuotaError(err)) {
            break;
          }
        }
      }

      if (apiCallsMade > 0) {
        saveGeoCache(cache);
      }
      if (updates.length > 0) {
        onBatchUpdateCoordinates(updates);
        if (map && !focusedClientId && typeof google !== 'undefined' && google.maps?.LatLngBounds) {
          const bounds = new google.maps.LatLngBounds();
          mappedClients.forEach((c) => bounds.extend(c.coordinates));
          updates.forEach((u) => bounds.extend(u.coords));
          map.fitBounds(bounds, 56);
        }
      }

      setGeocodeProgress(
        updates.length > 0
          ? `Pinned ${updates.length} client${updates.length === 1 ? '' : 's'}`
          : ''
      );
      setIsGeocoding(false);
    },
    [placesLib, onBatchUpdateCoordinates, map, focusedClientId, mappedClients]
  );

  useEffect(() => {
    if (!placesLib) return;
    const missing = clients.filter(
      (c) => c.location && !c.coordinates && !isNonGeographicLocation(c.location)
    );
    if (missing.length === 0) return;

    const signature = missing.map((c) => c.id).join(',');
    if (autoGeocodedSignatureRef.current === signature) return;
    autoGeocodedSignatureRef.current = signature;

    void geocodeMissingClients(missing);
  }, [placesLib, clients, geocodeMissingClients]);

  useEffect(() => {
    if (focusedClientId) {
      setSelectedClientId(focusedClientId);
      setMobilePane('map');
      const target = clients.find((c) => c.id === focusedClientId);
      if (target?.coordinates && map) {
        map.panTo(target.coordinates);
        map.setZoom(11);
      }
    }
  }, [focusedClientId, clients, map]);

  const handleFitAllPins = useCallback(() => {
    if (!map || mappedClients.length === 0) return;
    if (mappedClients.length === 1) {
      map.panTo(mappedClients[0].coordinates);
      map.setZoom(11);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    mappedClients.forEach((c) => bounds.extend(c.coordinates));
    map.fitBounds(bounds, 56);
  }, [map, mappedClients]);

  const fittedInitialRef = useRef(false);
  useEffect(() => {
    if (map && mappedClients.length > 0 && !focusedClientId && !fittedInitialRef.current) {
      fittedInitialRef.current = true;
      handleFitAllPins();
    }
  }, [map, mappedClients, focusedClientId, handleFitAllPins]);

  // Ensure mobile map re-centers cleanly when switching from Clients list back to Map view
  useEffect(() => {
    if (!map || mobilePane !== 'map') return;
    const raf = window.requestAnimationFrame(() => {
      if (typeof google !== 'undefined' && google.maps?.event) {
        google.maps.event.trigger(map, 'resize');
      }
      if (activeClient?.coordinates) {
        map.panTo(activeClient.coordinates);
        map.setZoom(11);
      } else {
        handleFitAllPins();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [map, mobilePane, activeClient, handleFitAllPins]);

  const handleSelectSidebarClient = useCallback(
    (client: ClientRecord) => {
      setSelectedClientId(client.id);
      onFocusClient(client.id);
      setMobilePane('map');
      if (client.coordinates && map) {
        map.panTo(client.coordinates);
        map.setZoom(11);
      } else if (client.location && !isNonGeographicLocation(client.location) && placesLib) {
        void geocodeMissingClients([client]);
      }
    },
    [onFocusClient, map, placesLib, geocodeMissingClients]
  );

  useEffect(() => {
    if (isModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditingField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);
      const isSeparator = target?.getAttribute('role') === 'separator';

      if (isEditingField || isSeparator || filteredClients.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const currentIndex = selectedClientId
          ? filteredClients.findIndex((c) => c.id === selectedClientId)
          : -1;
        const nextIndex =
          e.key === 'ArrowDown'
            ? currentIndex < filteredClients.length - 1
              ? currentIndex + 1
              : 0
            : currentIndex > 0
              ? currentIndex - 1
              : filteredClients.length - 1;
        const nextClient = filteredClients[nextIndex];
        if (nextClient) {
          handleSelectSidebarClient(nextClient);
          itemRefs.current.get(nextClient.id)?.scrollIntoView({ block: 'nearest' });
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClientId) {
        e.preventDefault();
        onDeleteClient(selectedClientId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, filteredClients, selectedClientId, handleSelectSidebarClient, onDeleteClient]);

  const handleStatusTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % STATUS_FILTER_OPTIONS.length;
      setStatusFilter(STATUS_FILTER_OPTIONS[next]);
      statusTabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (idx - 1 + STATUS_FILTER_OPTIONS.length) % STATUS_FILTER_OPTIONS.length;
      setStatusFilter(STATUS_FILTER_OPTIONS[prev]);
      statusTabRefs.current[prev]?.focus();
    }
  };

  const getPinStyle = (group: PinGroup, isSelected: boolean) => {
    const hasBooked = group.clients.some((c) => c.status === 'Booked');
    const hasInquiry = group.clients.some((c) => c.status === 'Inquiry');

    if (isSelected) {
      return {
        background: '#141416',
        borderColor: '#FFFFFF',
        glyphColor: '#FFFFFF',
        scale: 1.25
      };
    }
    if (hasInquiry) {
      return {
        background: '#DC2626',
        borderColor: '#7F1D1D',
        glyphColor: '#FFFFFF',
        scale: group.clients.length > 1 ? 1.1 : 1.0
      };
    }
    if (hasBooked) {
      return {
        background: '#2563EB',
        borderColor: '#1E40AF',
        glyphColor: '#FFFFFF',
        scale: group.clients.length > 1 ? 1.12 : 1.05
      };
    }
    return {
      background: '#F4F4F5',
      borderColor: '#52525B',
      glyphColor: '#141416',
      scale: group.clients.length > 1 ? 1.05 : 0.95
    };
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-3 lg:space-y-0">
      {/* Mobile-Only Quick Switcher & Map Action Strip (< lg) */}
      <div className="lg:hidden rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_4px_14px_rgba(15,23,42,0.06)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.45)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-[#F3F4F6] dark:bg-[#1E1E24] p-1 rounded-md">
            <button
              type="button"
              onClick={() => setMobilePane('map')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                mobilePane === 'map'
                  ? 'bg-white dark:bg-[#15151A] text-[#141416] dark:text-white shadow-xs'
                  : 'text-[#6B7280] dark:text-[#A1A1AA]'
              }`}
            >
              <MapIcon size={13} />
              Map ({mappedClients.length})
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                mobilePane === 'list'
                  ? 'bg-white dark:bg-[#15151A] text-[#141416] dark:text-white shadow-xs'
                  : 'text-[#6B7280] dark:text-[#A1A1AA]'
              }`}
            >
              <List size={13} />
              Clients ({filteredClients.length})
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {unmappedClients.length > 0 && (
              <button
                type="button"
                disabled={isGeocoding || !placesLib}
                onClick={() => void geocodeMissingClients(unmappedClients)}
                className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={11} className={isGeocoding ? 'animate-spin' : ''} />
                {isGeocoding ? 'Pinning...' : `Pin (${uniqueUnmappedLocationCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={handleFitAllPins}
              className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] inline-flex items-center gap-1 cursor-pointer"
            >
              <LocateFixed size={11} />
              Fit
            </button>
          </div>
        </div>

        {(isGeocoding || geocodeProgress) && (
          <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] px-1">
            {geocodeProgress}
          </div>
        )}
      </div>

      <div
        style={{ '--map-h': `${mapHeight}px` } as React.CSSProperties}
        className="flex flex-col lg:flex-row rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_22px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.55)] overflow-hidden lg:h-[calc(var(--map-h)*var(--ui-scale,1))]"
      >
        {/* Client Atlas Rail (Hidden on mobile when Map tab active, Resizable Width on Desktop) */}
        <aside
          style={{ '--sidebar-w': `${sidebarWidth}px` } as React.CSSProperties}
          className={`${
            mobilePane === 'list' ? 'flex h-[520px]' : 'hidden'
          } lg:flex w-full lg:w-[calc(var(--sidebar-w)*var(--ui-scale,1))] shrink-0 border-b lg:border-b-0 border-[#CBD5E1] dark:border-[#32323B] flex-col lg:h-full`}
        >
          <div className="p-4 border-b border-[#CBD5E1] dark:border-[#32323B] space-y-3 bg-[#FAFAFB] dark:bg-[#191920]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#141416] dark:text-white">
                Client Atlas
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#A1A1AA]">
                {mappedClients.length} pinned · {pinGroups.length} venues
              </span>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-[#9CA3AF] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter map by name, city, tag..."
                className="w-full rounded-md bg-white dark:bg-[#111115] border border-[#E5E7EB] dark:border-[#26262B] focus:border-[#2563EB] pl-8 pr-3 py-2 text-xs text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div role="tablist" aria-label="Map status filter" className="flex items-center gap-1 text-[11px] overflow-x-auto">
                {STATUS_FILTER_OPTIONS.map((st, idx) => (
                  <button
                    key={st}
                    ref={(el) => {
                      statusTabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === st}
                    onClick={() => setStatusFilter(st)}
                    onKeyDown={(e) => handleStatusTabKeyDown(e, idx)}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-[#141416] dark:bg-white text-white dark:text-[#141416] font-medium'
                        : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleFitAllPins}
                title="Fit all pinned clients"
                className="rounded-md px-2.5 py-1 border border-[#E5E7EB] dark:border-[#26262B] bg-white dark:bg-[#141418] hover:border-[#2563EB] text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] hover:text-[#2563EB] transition-colors flex items-center gap-1 cursor-pointer shrink-0"
              >
                <LocateFixed size={11} />
                Fit All
              </button>
            </div>

            {(unmappedClients.length > 0 || geocodeProgress) && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#26262B] text-[11px]">
                <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                  {geocodeProgress ||
                    `${uniqueUnmappedLocationCount} unique location${uniqueUnmappedLocationCount === 1 ? '' : 's'} (${unmappedClients.length} clients)`}
                </span>
                {unmappedClients.length > 0 && (
                  <button
                    type="button"
                    disabled={isGeocoding || !placesLib}
                    onClick={() => void geocodeMissingClients(unmappedClients)}
                    className="text-[#2563EB] dark:text-[#60A5FA] font-medium hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw size={11} className={isGeocoding ? 'animate-spin' : ''} />
                    {isGeocoding ? 'Pinning...' : 'Pin Locations'}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#F3F4F6] dark:divide-[#222228]">
            {filteredClients.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                No clients match the current map filter.
              </div>
            ) : (
              filteredClients.map((client) => {
                const isSelected = selectedClientId === client.id;
                const statusColor =
                  client.status === 'Inquiry'
                    ? 'text-[#DC2626] dark:text-[#F87171]'
                    : client.status === 'Booked'
                      ? 'text-[#2563EB] dark:text-[#60A5FA]'
                      : 'text-[#6B7280] dark:text-[#A1A1AA]';

                return (
                  <div
                    key={client.id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(client.id, el);
                      else itemRefs.current.delete(client.id);
                    }}
                    className={`flex items-center justify-between gap-2 pr-2 transition-colors ${
                      isSelected
                        ? 'bg-[#EFF6FF] dark:bg-[#1E2230]'
                        : 'hover:bg-[#F9FAFB] dark:hover:bg-[#1A1A20]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSidebarClient(client)}
                      onDoubleClick={() => onOpenClientInDirectory(client.id)}
                      title="Click to locate · Double-click to open in Directory"
                      onKeyDown={(e) => {
                        if (e.key === 'Delete' || e.key === 'Backspace') {
                          e.preventDefault();
                          e.stopPropagation();
                          onDeleteClient(client.id);
                        }
                      }}
                      className="flex-1 min-w-0 text-left p-3.5 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB] dark:focus-visible:outline-[#60A5FA]"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-display text-sm font-semibold text-[#141416] dark:text-white truncate">
                          {client.name}
                          {client.partnerName ? ` & ${client.partnerName}` : ''}
                        </span>
                        <span className={`text-[11px] font-medium shrink-0 ${statusColor}`}>
                          {client.status}
                        </span>
                      </div>
                      <div className="text-xs text-[#6B7280] dark:text-[#A1A1AA] flex items-center justify-between gap-2">
                        <span className="truncate flex items-center gap-1">
                          <MapPin
                            size={11}
                            className={client.coordinates ? 'text-[#2563EB] dark:text-[#60A5FA] shrink-0' : 'text-[#D1D5DB] dark:text-[#52525B] shrink-0'}
                          />
                          {client.location || 'No location entered'}
                        </span>
                        <span className="text-[11px] text-[#9CA3AF] dark:text-[#71717A] shrink-0">
                          {client.sessionType}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${client.name}`}
                      title={`Delete ${client.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClient(client.id);
                      }}
                      className="w-7 h-7 rounded-md shrink-0 inline-flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] dark:hover:text-[#F87171] dark:hover:bg-[#DC2626]/15 transition-colors cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Map Legend */}
          <div className="px-4 py-2.5 border-t border-[#CBD5E1] dark:border-[#32323B] bg-[#FAFAFB] dark:bg-[#191920] flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#DC2626] inline-block" aria-hidden="true" />
              Inquiry
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#2563EB] inline-block" aria-hidden="true" />
              Booked
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#D4D4D8] border border-[#71717A] inline-block" aria-hidden="true" />
              Completed
            </span>
          </div>
        </aside>

        <ResizeHandle
          direction="vertical"
          value={sidebarWidth}
          min={260}
          max={620}
          onChange={setSidebarWidth}
          onReset={() => setSidebarWidth(380)}
          label="Resize map sidebar width"
        />

        {/* Interactive Google Map Viewport (Explicit height on mobile so flex-col never collapses to 0px) */}
        <div
          className={`${
            mobilePane === 'map' ? 'block' : 'hidden'
          } lg:block w-full h-[460px] min-h-[460px] sm:h-[520px] lg:flex-1 lg:h-full relative bg-[#EFF1F4] dark:bg-[#09090C]`}
        >
          {(apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE || !(import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)) && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-[#15151A]">
              <p className="font-display text-xl font-semibold text-[#141416] dark:text-white mb-2">
                Map Unavailable
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] max-w-md leading-relaxed">
                {!(import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)
                  ? 'Add VITE_GOOGLE_MAPS_API_KEY to your GitHub Actions repository secrets (or .env) to enable interactive Google Maps.'
                  : 'Google Maps failed to initialize. Verify your API key configuration or quota status.'}
              </p>
            </div>
          )}

          {!isLoaded && Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY) && apiStatus !== APILoadingStatus.FAILED && apiStatus !== APILoadingStatus.AUTH_FAILURE && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#EFF1F4] dark:bg-[#15151A] text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              Loading Google Maps Atlas...
            </div>
          )}

          <GoogleMap
            mapId="DEMO_MAP_ID"
            colorScheme={isDark ? 'DARK' : 'LIGHT'}
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={4}
            gestureHandling="greedy"
            disableDefaultUI={false}
            mapTypeControl={false}
            streetViewControl={false}
            fullscreenControl={true}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={() => {
              setSelectedClientId(null);
              setSelectedMarker(null);
              onFocusClient(null);
            }}
            style={{ width: '100%', height: '100%' }}
          >
            {pinGroups.map((group, idx) => {
              const isSelected = group.clients.some((c) => c.id === selectedClientId);
              const pinStyle = getPinStyle(group, isSelected);
              const zIndex = isSelected ? 1000 : idx + 1;
              const primary = group.clients[0];

              return (
                <AdvancedMarkerWithRef
                  key={group.coordKey}
                  position={group.coordinates}
                  zIndex={zIndex}
                  title={
                    group.clients.length > 1
                      ? `${primary.location} (${group.clients.length} clients) · Double-click to open in Directory`
                      : `${primary.name} — ${primary.location} · Double-click to open in Directory`
                  }
                  onMarkerClick={(marker) => {
                    const targetClient =
                      group.clients.find((c) => c.id === selectedClientId) || primary;
                    setSelectedClientId(targetClient.id);
                    setSelectedMarker(marker);
                    onFocusClient(targetClient.id);
                  }}
                  onMarkerDoubleClick={() => {
                    const targetClient =
                      group.clients.find((c) => c.id === selectedClientId) || primary;
                    onOpenClientInDirectory(targetClient.id);
                  }}
                >
                  <Pin
                    background={pinStyle.background}
                    borderColor={pinStyle.borderColor}
                    glyphColor={pinStyle.glyphColor}
                    glyph={group.clients.length > 1 ? String(group.clients.length) : undefined}
                    scale={pinStyle.scale}
                  />
                </AdvancedMarkerWithRef>
              );
            })}

            {activeClient && activeClient.coordinates && selectedMarker && (
              <InfoWindow
                anchor={selectedMarker}
                maxWidth={300}
                onCloseClick={() => {
                  setSelectedClientId(null);
                  setSelectedMarker(null);
                  onFocusClient(null);
                }}
              >
                <div
                  onDoubleClick={() => onOpenClientInDirectory(activeClient.id)}
                  title="Double-click to open in Directory"
                  className="p-3.5 bg-white dark:bg-[#16161A] text-[#141416] dark:text-[#F4F4F5] space-y-2.5 min-w-[230px] max-w-[280px] cursor-pointer"
                >
                  {activePinGroup && activePinGroup.clients.length > 1 && (
                    <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#26262B] pb-2 text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      <span>
                        {activePinGroup.clients.findIndex((c) => c.id === activeClient.id) + 1} of{' '}
                        {activePinGroup.clients.length} at this venue
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Previous client at venue"
                          onDoubleClick={(e) => e.stopPropagation()}
                          onClick={() => {
                            const curIdx = activePinGroup.clients.findIndex(
                              (c) => c.id === activeClient.id
                            );
                            const prevIdx =
                              (curIdx - 1 + activePinGroup.clients.length) %
                              activePinGroup.clients.length;
                            const nextClient = activePinGroup.clients[prevIdx];
                            setSelectedClientId(nextClient.id);
                            onFocusClient(nextClient.id);
                          }}
                          className="p-0.5 hover:text-[#141416] dark:hover:text-white cursor-pointer"
                        >
                          <ChevronLeft size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label="Next client at venue"
                          onDoubleClick={(e) => e.stopPropagation()}
                          onClick={() => {
                            const curIdx = activePinGroup.clients.findIndex(
                              (c) => c.id === activeClient.id
                            );
                            const nextIdx = (curIdx + 1) % activePinGroup.clients.length;
                            const nextClient = activePinGroup.clients[nextIdx];
                            setSelectedClientId(nextClient.id);
                            onFocusClient(nextClient.id);
                          }}
                          className="p-0.5 hover:text-[#141416] dark:hover:text-white cursor-pointer"
                        >
                          <ChevronRight size={13} />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={
                        activeClient.status === 'Inquiry'
                          ? 'text-[#DC2626] dark:text-[#F87171] font-semibold'
                          : activeClient.status === 'Booked'
                            ? 'text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                            : 'text-[#6B7280] dark:text-[#A1A1AA]'
                      }
                    >
                      {activeClient.status}
                    </span>
                    <span className="text-[#6B7280] dark:text-[#A1A1AA] font-mono">
                      {activeClient.sessionType}
                    </span>
                  </div>

                  <div className="font-display text-base font-semibold text-[#141416] dark:text-white leading-snug">
                    {activeClient.name}
                    {activeClient.partnerName && (
                      <span className="font-normal text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                        {' '}
                        &amp; {activeClient.partnerName}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-[#374151] dark:text-[#D4D4D8] space-y-0.5">
                    <div>{activeClient.location}</div>
                    {activeClient.instagram && (
                      <div className="font-mono text-[#2563EB] dark:text-[#60A5FA]">
                        {activeClient.instagram}
                      </div>
                    )}
                    {activeClient.phone && (
                      <div className="font-mono tabular-nums text-[#6B7280] dark:text-[#A1A1AA]">
                        {activeClient.phone}
                      </div>
                    )}
                    <div className="text-[11px] font-mono tabular-nums text-[#9CA3AF] dark:text-[#71717A]">
                      Inquired {formatDisplayDate(activeClient.dateInquired)}
                      {activeClient.budget ? ` · ${activeClient.budget}` : ''}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#26262B] flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onDoubleClick={(e) => e.stopPropagation()}
                      onClick={() => onOpenClientInDirectory(activeClient.id)}
                      className="text-xs font-medium text-[#141416] dark:text-white hover:underline cursor-pointer"
                    >
                      Open in Directory
                    </button>
                    <button
                      type="button"
                      onDoubleClick={(e) => e.stopPropagation()}
                      onClick={() => onEditClient(activeClient)}
                      className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 size={11} />
                      Edit Client
                    </button>
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </div>
      </div>

      <ResizeHandle
        direction="horizontal"
        value={mapHeight}
        min={420}
        max={960}
        onChange={setMapHeight}
        onReset={() => setMapHeight(660)}
        label="Resize map workspace height"
      />
    </div>
  );
}
