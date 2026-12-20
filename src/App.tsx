import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { User } from 'firebase/auth';
import { ClientCoordinates, ClientRecord, ClientStatus } from './types';
import { INITIAL_CLIENTS } from './data';
import QuotaBanner from './components/QuotaBanner';
import ClientDirectory from './components/ClientDirectory';
import ModelingListView from './components/ModelingListView';
import ClientMapView from './components/ClientMapView';
import HoneyBookImportView from './components/HoneyBookImportView';
import ClientModal from './components/ClientModal';
import DriveSyncModal from './components/DriveSyncModal';
import VersionHistoryModal from './components/VersionHistoryModal';
import ScaleControlPopover from './components/ScaleControlPopover';
import { APP_VERSION } from './changelog';
import {
  applyUiScaleToDocument,
  clampUiScale,
  loadSavedUiScale
} from './utils/uiScale';
import {
  downloadDriveCatalog,
  DriveCatalogFileMeta,
  DriveCatalogPayload,
  findDriveCatalogFile,
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
  uploadDriveCatalog
} from './utils/googleDriveSync';
import {
  cleanInstagramHandle,
  fetchGalleryPreview,
  fetchInstagramPreview,
  fetchPinterestPreview,
  isInstagramCdnUrlExpired,
  isPinterestNoiseImage,
  isSafeHttpUrl,
  normalizeExternalUrl
} from './utils/galleryPreview';
import { Plus, Sun, Moon, Cloud, Info, CheckCircle2 } from 'lucide-react';

const STORAGE_KEY = 'AtelierLedger_Clients_v1';
const THEME_KEY = 'AtelierLedger_Theme_v1';
const LOCAL_EDITS_KEY = 'AtelierLedger_HasLocalEdits_v1';
const LAST_SYNCED_KEY = 'AtelierLedger_LastSyncedAt_v1';
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

type ActiveView = 'directory' | 'modeling' | 'map' | 'honeybook';
type ThemeMode = 'light' | 'dark';

const NAV_VIEWS: Array<{ key: ActiveView; label: string }> = [
  { key: 'directory', label: 'Directory' },
  { key: 'modeling', label: 'Modeling List' },
  { key: 'map', label: 'Client Map' },
  { key: 'honeybook', label: 'HoneyBook Import' }
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Default to HoneyBook light UI
    }
    return 'light';
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    const isDark = theme === 'dark';
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage error
    }
    if (root.classList.contains('theme-switching')) {
      void window.getComputedStyle(root).backgroundColor;
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          root.classList.remove('theme-switching');
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    document.documentElement.classList.add('theme-switching');
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [uiScale, setUiScale] = useState<number>(() => loadSavedUiScale());

  useLayoutEffect(() => {
    applyUiScaleToDocument(uiScale);
  }, [uiScale]);

  const handleUiScaleChange = useCallback((nextScale: number) => {
    setUiScale(clampUiScale(nextScale));
  }, []);

  const [clients, setClients] = useState<ClientRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fallback to initial dataset
    }
    return INITIAL_CLIENTS;
  });

  const [activeView, setActiveView] = useState<ActiveView>('directory');
  const [selectedClientId, setSelectedClientId] = useState<string>(() => clients[0]?.id || '');
  const [mapFocusedClientId, setMapFocusedClientId] = useState<string | null>(null);
  const [openDetailSignal, setOpenDetailSignal] = useState<number>(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultModelCouple, setModalDefaultModelCouple] = useState(false);
  const [clientToEdit, setClientToEdit] = useState<ClientRecord | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingBulkDeleteIds, setPendingBulkDeleteIds] = useState<string[] | null>(null);

  // Google Sign-In & Drive Sync state
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [driveFileMeta, setDriveFileMeta] = useState<DriveCatalogFileMeta | null>(null);
  const [driveCatalog, setDriveCatalog] = useState<DriveCatalogPayload | null>(null);
  const [driveSyncError, setDriveSyncError] = useState('');
  const [hasLocalEdits, setHasLocalEdits] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LOCAL_EDITS_KEY) === 'true' || Boolean(localStorage.getItem(STORAGE_KEY));
    } catch {
      return false;
    }
  });
  const [hasUnsavedDriveChanges, setHasUnsavedDriveChanges] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_SYNCED_KEY) || '';
    } catch {
      return '';
    }
  });

  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const navTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBulkDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBulkDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const attemptedBgPinterestRef = useRef<Set<string>>(new Set());
  const attemptedBgIgRef = useRef<Set<string>>(new Set());
  const attemptedBgGalleryRef = useRef<Set<string>>(new Set());

  // Persist clients to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clients));
    } catch {
      // Ignore storage quota errors
    }
  }, [clients]);

  // Automatically pull Pinterest aesthetic previews in the background for clients with a Pinterest URL
  useEffect(() => {
    const candidates = clients
      .map((c) => {
        if (!c.pinterest) return null;
        const normalized = normalizeExternalUrl(c.pinterest);
        if (!isSafeHttpUrl(normalized)) return null;
        const hasValidPinImg =
          (Boolean(c.pinterestCoverUrl) && !isPinterestNoiseImage(c.pinterestCoverUrl)) ||
          Boolean(c.pinterestPreviewImages?.some((u) => !isPinterestNoiseImage(u)));
        if (c.pinterestFetchedUrl === normalized && hasValidPinImg) return null;
        const key = `${c.id}:${normalized}`;
        if (attemptedBgPinterestRef.current.has(key)) return null;
        return { id: c.id, url: normalized, key };
      })
      .filter((item): item is { id: string; url: string; key: string } => Boolean(item));

    if (candidates.length === 0) return;

    // Prioritize currently selected client, otherwise next un-fetched client
    const nextTarget =
      candidates.find((item) => item.id === selectedClientId) || candidates[0];

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      attemptedBgPinterestRef.current.add(nextTarget.key);

      void fetchPinterestPreview(nextTarget.url)
        .then((preview) => {
          if (cancelled) return;
          setClients((prev) =>
            prev.map((c) => {
              if (c.id !== nextTarget.id) return c;
              const currentNormalized = c.pinterest ? normalizeExternalUrl(c.pinterest) : '';
              if (currentNormalized !== nextTarget.url) return c;
              return {
                ...c,
                pinterestCoverUrl: preview.coverImageUrl || undefined,
                pinterestTitle: preview.title || undefined,
                pinterestPreviewImages: preview.previewImages,
                pinterestFetchedUrl: nextTarget.url
              };
            })
          );
        })
        .catch(() => {
          // Leave marked as attempted for this session to avoid retry loops
        });
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [clients, selectedClientId]);

  // Automatically pull Instagram profile previews in the background for clients with an Instagram handle
  useEffect(() => {
    const candidates = clients
      .map((c) => {
        const handle = cleanInstagramHandle(c.instagram);
        if (!handle) return null;
        const avatarExpired = isInstagramCdnUrlExpired(c.instagramAvatarUrl);
        const hasValidAvatar = Boolean(
          c.instagramAvatarUrl && isSafeHttpUrl(c.instagramAvatarUrl) && !avatarExpired
        );
        if (c.instagramFetchedHandle?.toLowerCase() === handle.toLowerCase() && hasValidAvatar) {
          return null;
        }
        const key = `${c.id}:${handle.toLowerCase()}`;
        if (attemptedBgIgRef.current.has(key)) return null;
        return { id: c.id, handle, key, bypassCache: avatarExpired };
      })
      .filter(
        (item): item is { id: string; handle: string; key: string; bypassCache: boolean } =>
          Boolean(item)
      );

    if (candidates.length === 0) return;

    const nextTarget =
      candidates.find((item) => item.id === selectedClientId) || candidates[0];

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      attemptedBgIgRef.current.add(nextTarget.key);

      void fetchInstagramPreview(nextTarget.handle, { bypassCache: nextTarget.bypassCache })
        .then((preview) => {
          if (cancelled) return;
          setClients((prev) =>
            prev.map((c) => {
              if (c.id !== nextTarget.id) return c;
              const currentHandle = cleanInstagramHandle(c.instagram);
              if (currentHandle.toLowerCase() !== nextTarget.handle.toLowerCase()) return c;
              return {
                ...c,
                instagramAvatarUrl: preview.avatarUrl || undefined,
                instagramTitle: preview.title || c.instagramTitle || undefined,
                instagramBio: preview.bio || c.instagramBio || undefined,
                instagramFetchedHandle: nextTarget.handle
              };
            })
          );
        })
        .catch(() => {
          // Leave marked as attempted for this session
        });
    }, 650);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [clients, selectedClientId]);

  // Automatically pull Past Shoot gallery cover photos (e.g. Pic-Time) in the background when missing
  useEffect(() => {
    const candidates = clients
      .map((c) => {
        if (!c.pastShootUrl || isSafeHttpUrl(c.pastShootCoverUrl)) return null;
        const normalized = normalizeExternalUrl(c.pastShootUrl);
        if (!isSafeHttpUrl(normalized)) return null;
        const key = `${c.id}:${normalized}`;
        if (attemptedBgGalleryRef.current.has(key)) return null;
        return { id: c.id, url: normalized, key };
      })
      .filter((item): item is { id: string; url: string; key: string } => Boolean(item));

    if (candidates.length === 0) return;

    const nextTarget =
      candidates.find((item) => item.id === selectedClientId) || candidates[0];

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      attemptedBgGalleryRef.current.add(nextTarget.key);

      void fetchGalleryPreview(nextTarget.url)
        .then((preview) => {
          if (cancelled || !preview.coverImageUrl) return;
          setClients((prev) =>
            prev.map((c) => {
              if (c.id !== nextTarget.id) return c;
              const currentNormalized = c.pastShootUrl ? normalizeExternalUrl(c.pastShootUrl) : '';
              if (currentNormalized !== nextTarget.url) return c;
              return {
                ...c,
                pastShootUrl: preview.resolvedUrl || c.pastShootUrl,
                pastShootCoverUrl: preview.coverImageUrl,
                pastShootIconUrl: preview.iconUrl || c.pastShootIconUrl,
                pastShootTitle: preview.title || c.pastShootTitle
              };
            })
          );
        })
        .catch(() => {
          // Leave marked as attempted for this session
        });
    }, 550);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [clients, selectedClientId]);

  // Listen for Firebase Auth state changes
  useEffect(() => {
    return initAuth(
      (user) => {
        setDriveUser(user);
        setHasDriveToken(Boolean(getAccessToken()));
      },
      (user) => {
        setDriveUser(user);
        setHasDriveToken(false);
        if (!user) {
          setDriveFileMeta(null);
          setDriveCatalog(null);
        }
      }
    );
  }, []);

  // Listen for Google Maps quota exceeded custom events (Tier 1 & Tier 2)
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(''), 3600);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const markLocalCatalogEdited = useCallback(() => {
    setHasLocalEdits(true);
    setHasUnsavedDriveChanges(true);
    try {
      localStorage.setItem(LOCAL_EDITS_KEY, 'true');
    } catch {
      // Ignore storage error
    }
  }, []);

  const markDriveSyncedNow = useCallback((iso: string) => {
    setLastSyncedAt(iso);
    setHasUnsavedDriveChanges(false);
    try {
      localStorage.setItem(LAST_SYNCED_KEY, iso);
    } catch {
      // Ignore storage error
    }
  }, []);

  const refreshDriveCatalogStatus = useCallback(
    async (tokenOverride?: string, allowAutoPull = false) => {
      const token = tokenOverride || getAccessToken();
      if (!token) {
        setHasDriveToken(false);
        return;
      }
      setIsSyncingDrive(true);
      setDriveSyncError('');
      try {
        const meta = await findDriveCatalogFile(token);
        setDriveFileMeta(meta);
        if (!meta) {
          setDriveCatalog(null);
          return;
        }
        const payload = await downloadDriveCatalog(token, meta.id);
        setDriveCatalog(payload);

        if (allowAutoPull && !hasLocalEdits && payload.clients.length > 0) {
          setClients(payload.clients);
          setSelectedClientId(payload.clients[0]?.id || '');
          setHasLocalEdits(true);
          try {
            localStorage.setItem(LOCAL_EDITS_KEY, 'true');
          } catch {
            // Ignore
          }
          markDriveSyncedNow(payload.updatedAt || meta.modifiedTime || new Date().toISOString());
          showToast(`Pulled ${payload.clients.length} client${payload.clients.length === 1 ? '' : 's'} from Google Drive.`);
        }
      } catch (err) {
        setDriveSyncError(err instanceof Error ? err.message : 'Unable to check Google Drive.');
        if (!getAccessToken()) {
          setHasDriveToken(false);
        }
      } finally {
        setIsSyncingDrive(false);
      }
    },
    [hasLocalEdits, markDriveSyncedNow, showToast]
  );

  const handleDriveSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setDriveSyncError('');
    try {
      const { user, accessToken } = await googleSignIn();
      setDriveUser(user);
      setHasDriveToken(true);
      await refreshDriveCatalogStatus(accessToken, true);
    } catch (err) {
      setDriveSyncError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setIsSigningIn(false);
    }
  }, [refreshDriveCatalogStatus]);

  const handleDriveSignOut = useCallback(async () => {
    await logoutGoogle();
    setDriveUser(null);
    setHasDriveToken(false);
    setDriveFileMeta(null);
    setDriveCatalog(null);
    setDriveSyncError('');
    showToast('Signed out of Google.');
  }, [showToast]);

  const handlePullFromDrive = useCallback(
    (nextClients: ClientRecord[], syncedAt: string) => {
      setClients(nextClients);
      setSelectedClientId(nextClients[0]?.id || '');
      setMapFocusedClientId(null);
      setHasLocalEdits(true);
      try {
        localStorage.setItem(LOCAL_EDITS_KEY, 'true');
      } catch {
        // Ignore
      }
      markDriveSyncedNow(syncedAt);
      showToast(`Loaded ${nextClients.length} client${nextClients.length === 1 ? '' : 's'} from Google Drive.`);
    },
    [markDriveSyncedNow, showToast]
  );

  const handleSaveToDrive = useCallback(
    async (clientsToSave: ClientRecord[]) => {
      const token = getAccessToken();
      if (!token) {
        setHasDriveToken(false);
        setDriveSyncError('Please sign in with Google to save to Drive.');
        return;
      }
      setIsSyncingDrive(true);
      setDriveSyncError('');
      try {
        const updatedMeta = await uploadDriveCatalog(token, clientsToSave, driveFileMeta?.id);
        const nowIso = updatedMeta.modifiedTime || new Date().toISOString();
        setDriveFileMeta(updatedMeta);
        setDriveCatalog({
          schemaVersion: 1,
          appName: 'Client Ledger',
          updatedAt: nowIso,
          clients: clientsToSave
        });
        markDriveSyncedNow(nowIso);
        showToast(`Saved ${clientsToSave.length} client${clientsToSave.length === 1 ? '' : 's'} to Google Drive.`);
      } catch (err) {
        setDriveSyncError(err instanceof Error ? err.message : 'Could not save to Google Drive.');
      } finally {
        setIsSyncingDrive(false);
      }
    },
    [driveFileMeta?.id, markDriveSyncedNow, showToast]
  );

  const handleRestoreJsonClients = useCallback(
    (restored: ClientRecord[]) => {
      setClients(restored);
      setSelectedClientId(restored[0]?.id || '');
      setMapFocusedClientId(null);
      markLocalCatalogEdited();
      showToast(`Restored ${restored.length} client${restored.length === 1 ? '' : 's'} from backup.`);
    },
    [markLocalCatalogEdited, showToast]
  );

  const handleSaveClient = (
    data: Omit<ClientRecord, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    if (existingId) {
      setClients((prev) =>
        prev.map((c) => (c.id === existingId ? { ...c, ...data } : c))
      );
      setSelectedClientId(existingId);
      markLocalCatalogEdited();
      showToast(`Updated ${data.name}.`);
    } else {
      const newClient: ClientRecord = {
        ...data,
        id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString()
      };
      setClients((prev) => [newClient, ...prev]);
      setSelectedClientId(newClient.id);
      markLocalCatalogEdited();
      showToast(`Added ${newClient.name} to client database.`);
    }
  };

  const handleConfirmDelete = useCallback(() => {
    if (!pendingDeleteId) return;
    const target = clients.find((c) => c.id === pendingDeleteId);
    setClients((prev) => {
      const next = prev.filter((c) => c.id !== pendingDeleteId);
      if (selectedClientId === pendingDeleteId) {
        setSelectedClientId(next[0]?.id || '');
      }
      if (mapFocusedClientId === pendingDeleteId) {
        setMapFocusedClientId(null);
      }
      return next;
    });
    setPendingDeleteId(null);
    markLocalCatalogEdited();
    if (target) {
      showToast(`Removed ${target.name} from database.`);
    }
  }, [pendingDeleteId, clients, selectedClientId, mapFocusedClientId, markLocalCatalogEdited, showToast]);

  const handleBatchUpdateCoordinates = useCallback(
    (updates: Array<{ id: string; coords: ClientCoordinates; placeId?: string }>) => {
      if (updates.length === 0) return;
      const updateMap = new Map(updates.map((u) => [u.id, u]));
      const nowIso = new Date().toISOString();
      setClients((prev) =>
        prev.map((c) => {
          const hit = updateMap.get(c.id);
          if (!hit) return c;
          return {
            ...c,
            coordinates: hit.coords,
            placeId: hit.placeId || c.placeId,
            geocodedAt: nowIso
          };
        })
      );
      setHasUnsavedDriveChanges(true);
    },
    []
  );

  const handleUpdateClientFields = useCallback(
    (id: string, updates: Partial<ClientRecord>) => {
      setClients((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...updates } : c))
      );
      markLocalCatalogEdited();
    },
    [markLocalCatalogEdited]
  );

  const handleBulkUpdateStatus = useCallback(
    (ids: string[], status: ClientStatus) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      setClients((prev) =>
        prev.map((c) => (idSet.has(c.id) ? { ...c, status } : c))
      );
      markLocalCatalogEdited();
      showToast(`Marked ${ids.length} client${ids.length === 1 ? '' : 's'} as ${status}.`);
    },
    [markLocalCatalogEdited, showToast]
  );

  const handleBulkAddTag = useCallback(
    (ids: string[], tag: string) => {
      const clean = tag.trim();
      if (!clean || ids.length === 0) return;
      const idSet = new Set(ids);
      const lower = clean.toLowerCase();
      setClients((prev) =>
        prev.map((c) => {
          if (!idSet.has(c.id)) return c;
          const alreadyHas = c.tags.some((t) => t.trim().toLowerCase() === lower);
          return alreadyHas ? c : { ...c, tags: [...c.tags, clean] };
        })
      );
      markLocalCatalogEdited();
      showToast(`Tagged ${ids.length} client${ids.length === 1 ? '' : 's'} with #${clean}.`);
    },
    [markLocalCatalogEdited, showToast]
  );

  const handleBulkRemoveTag = useCallback(
    (ids: string[], tag: string) => {
      const clean = tag.trim();
      if (!clean || ids.length === 0) return;
      const idSet = new Set(ids);
      const lower = clean.toLowerCase();
      setClients((prev) =>
        prev.map((c) => {
          if (!idSet.has(c.id)) return c;
          return {
            ...c,
            tags: c.tags.filter((t) => t.trim().toLowerCase() !== lower)
          };
        })
      );
      markLocalCatalogEdited();
      showToast(`Removed #${clean} from ${ids.length} client${ids.length === 1 ? '' : 's'}.`);
    },
    [markLocalCatalogEdited, showToast]
  );

  const handleConfirmBulkDelete = useCallback(() => {
    if (!pendingBulkDeleteIds || pendingBulkDeleteIds.length === 0) return;
    const idSet = new Set(pendingBulkDeleteIds);
    const count = pendingBulkDeleteIds.length;
    setClients((prev) => {
      const next = prev.filter((c) => !idSet.has(c.id));
      if (idSet.has(selectedClientId)) {
        setSelectedClientId(next[0]?.id || '');
      }
      if (mapFocusedClientId && idSet.has(mapFocusedClientId)) {
        setMapFocusedClientId(null);
      }
      return next;
    });
    setPendingBulkDeleteIds(null);
    markLocalCatalogEdited();
    showToast(`Removed ${count} client${count === 1 ? '' : 's'} from database.`);
  }, [pendingBulkDeleteIds, selectedClientId, mapFocusedClientId, markLocalCatalogEdited, showToast]);

  const handleImportClients = (imported: Omit<ClientRecord, 'id' | 'createdAt'>[]) => {
    const now = Date.now();
    const created: ClientRecord[] = imported.map((item, idx) => ({
      ...item,
      id: `cl-hb-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString()
    }));

    setClients((prev) => {
      const knownLocs = new Map<string, { coordinates: ClientCoordinates; placeId?: string; geocodedAt?: string }>();
      for (const existing of prev) {
        if (existing.location && existing.coordinates) {
          knownLocs.set(existing.location.trim().toLowerCase(), {
            coordinates: existing.coordinates,
            placeId: existing.placeId,
            geocodedAt: existing.geocodedAt
          });
        }
      }
      const enriched = created.map((c) => {
        if (!c.coordinates && c.location) {
          const hit = knownLocs.get(c.location.trim().toLowerCase());
          if (hit) {
            return { ...c, ...hit };
          }
        }
        return c;
      });
      return [...enriched, ...prev];
    });
    if (created[0]) {
      setSelectedClientId(created[0].id);
    }
    markLocalCatalogEdited();
    setActiveView('directory');
    showToast(`Imported ${created.length} HoneyBook client${created.length === 1 ? '' : 's'}.`);
  };

  const handleViewOnMap = (client: ClientRecord) => {
    setOpenDetailSignal(0);
    setMapFocusedClientId(client.id);
    setActiveView('map');
  };

  const handleOpenInDirectory = useCallback((clientId: string) => {
    setSelectedClientId(clientId);
    setOpenDetailSignal((n) => n + 1);
    setActiveView('directory');
  }, []);

  const pendingDeleteClient = pendingDeleteId
    ? clients.find((c) => c.id === pendingDeleteId)
    : null;

  const pendingBulkDeleteClients = pendingBulkDeleteIds
    ? clients.filter((c) => pendingBulkDeleteIds.includes(c.id))
    : [];

  const isAnyModalOpen =
    modalOpen ||
    syncModalOpen ||
    versionModalOpen ||
    Boolean(pendingDeleteClient) ||
    pendingBulkDeleteClients.length > 0;

  const hasPendingSingleDelete = Boolean(pendingDeleteClient);
  const hasPendingBulkDelete = pendingBulkDeleteClients.length > 0;

  useEffect(() => {
    if (!hasPendingSingleDelete && !hasPendingBulkDelete) return;
    const confirmBtnRef = hasPendingSingleDelete ? confirmDeleteBtnRef : confirmBulkDeleteBtnRef;
    const cancelBtnRef = hasPendingSingleDelete ? cancelDeleteBtnRef : cancelBulkDeleteBtnRef;
    const onCancel = hasPendingSingleDelete
      ? () => setPendingDeleteId(null)
      : () => setPendingBulkDeleteIds(null);
    const onConfirm = hasPendingSingleDelete ? handleConfirmDelete : handleConfirmBulkDelete;

    const timer = window.setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 0);

    const handleDialogKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (document.activeElement === cancelBtnRef.current) {
          onCancel();
        } else {
          onConfirm();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cancelBtnRef.current?.focus();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        confirmBtnRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleDialogKeyDown);
    };
  }, [hasPendingSingleDelete, hasPendingBulkDelete, handleConfirmDelete, handleConfirmBulkDelete]);

  const handleNavTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % NAV_VIEWS.length;
      setOpenDetailSignal(0);
      setActiveView(NAV_VIEWS[next].key);
      navTabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (idx - 1 + NAV_VIEWS.length) % NAV_VIEWS.length;
      setOpenDetailSignal(0);
      setActiveView(NAV_VIEWS[prev].key);
      navTabRefs.current[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setOpenDetailSignal(0);
      setActiveView(NAV_VIEWS[0].key);
      navTabRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = NAV_VIEWS.length - 1;
      setOpenDetailSignal(0);
      setActiveView(NAV_VIEWS[last].key);
      navTabRefs.current[last]?.focus();
    }
  };

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'marker']}
      language="en"
      region="US"
    >
      <div className="min-h-screen bg-[#EFF1F4] dark:bg-[#09090C] text-[#141416] dark:text-[#F4F4F5] flex flex-col">
        <QuotaBanner visible={quotaExceeded} onDismiss={() => setQuotaExceeded(false)} />

        {/* Top Bar: 3-zone on Desktop, Responsive 2-row on Mobile without exceeding mobile sticky limits */}
        <header className="border-b border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_2px_10px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)] md:sticky md:top-0 z-40">
          <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-8">
            <button
              type="button"
              onClick={() => {
                setOpenDetailSignal(0);
                setActiveView('directory');
              }}
              className="font-display text-base sm:text-lg md:text-xl font-semibold tracking-tight text-[#141416] dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Client Ledger
            </button>

            <nav
              role="tablist"
              aria-label="Primary workspace views"
              className="hidden md:flex items-center gap-8 text-sm"
            >
              {NAV_VIEWS.map((tab, idx) => {
                const isActive = activeView === tab.key;
                return (
                  <button
                    key={tab.key}
                    ref={(el) => {
                      navTabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setOpenDetailSignal(0);
                      setActiveView(tab.key);
                    }}
                    onKeyDown={(e) => handleNavTabKeyDown(e, idx)}
                    className={`py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                      isActive
                        ? 'text-[#141416] dark:text-white border-[#2563EB] dark:border-[#60A5FA]'
                        : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSyncModalOpen(true);
                  if (hasDriveToken) {
                    void refreshDriveCatalogStatus(undefined, false);
                  }
                }}
                aria-label="Google Drive sync and catalog backup"
                title={
                  driveUser && hasDriveToken
                    ? `Google Drive Sync (${driveUser.email || 'Connected'})`
                    : 'Sync catalog across devices with Google Drive'
                }
                className="relative h-9 px-2.5 sm:px-3 rounded-md border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:bg-[#F3F4F6] dark:hover:bg-[#27272A] text-[#374151] dark:text-[#E4E4E7] inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                <Cloud
                  size={14}
                  className={
                    driveUser && hasDriveToken
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#6B7280] dark:text-[#A1A1AA]'
                  }
                />
                <span className="hidden sm:inline">
                  {driveUser && hasDriveToken ? 'Synced' : 'Drive Sync'}
                </span>
                {driveUser && hasDriveToken && hasUnsavedDriveChanges && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                    title="Local changes not yet saved to Google Drive"
                  />
                )}
              </button>

              <ScaleControlPopover
                scale={uiScale}
                onChange={handleUiScaleChange}
              />

              <button
                type="button"
                onClick={() => setVersionModalOpen(true)}
                aria-label={`Version history (v${APP_VERSION})`}
                title={`Version History (v${APP_VERSION})`}
                className="w-9 h-9 rounded-md border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:bg-[#F3F4F6] dark:hover:bg-[#27272A] text-[#374151] dark:text-[#E4E4E7] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                <Info size={15} />
              </button>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="w-9 h-9 rounded-md border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:bg-[#F3F4F6] dark:hover:bg-[#27272A] text-[#374151] dark:text-[#E4E4E7] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setClientToEdit(null);
                  setModalDefaultModelCouple(activeView === 'modeling');
                  setModalOpen(true);
                }}
                className="h-9 rounded-md px-2.5 sm:px-3.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus size={14} />
                <span className="hidden sm:inline">Add Client</span>
                <span className="sm:hidden">Add</span>
              </button>
            </div>
          </div>

          {/* Mobile Navigation Strip (< md) */}
          <nav
            role="tablist"
            aria-label="Mobile workspace views"
            className="flex md:hidden items-center justify-around border-t border-[#E2E8F0] dark:border-[#2C2C35] px-1.5 overflow-x-auto"
          >
            {NAV_VIEWS.map((tab) => {
              const isActive = activeView === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setOpenDetailSignal(0);
                    setActiveView(tab.key);
                  }}
                  className={`flex-1 py-2.5 text-xs font-medium text-center transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-[#2563EB] dark:text-[#60A5FA] border-[#2563EB] dark:border-[#60A5FA]'
                      : 'text-[#6B7280] dark:text-[#A1A1AA] border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </header>

        <main className="flex-1 flex flex-col min-h-0">
          {activeView === 'directory' && (
            <ClientDirectory
              clients={clients}
              selectedClientId={selectedClientId}
              openDetailSignal={openDetailSignal}
              isModalOpen={isAnyModalOpen}
              onSelectClient={setSelectedClientId}
              onEditClient={(client) => {
                setClientToEdit(client);
                setModalDefaultModelCouple(false);
                setModalOpen(true);
              }}
              onDeleteClient={(id) => setPendingDeleteId(id)}
              onBulkUpdateStatus={handleBulkUpdateStatus}
              onBulkAddTag={handleBulkAddTag}
              onBulkRemoveTag={handleBulkRemoveTag}
              onBulkDeleteClients={(ids) => setPendingBulkDeleteIds(ids)}
              onUpdateClientFields={handleUpdateClientFields}
              onViewOnMap={handleViewOnMap}
              onOpenMap={() => setActiveView('map')}
              onNotify={showToast}
              onOpenAddModal={() => {
                setClientToEdit(null);
                setModalDefaultModelCouple(false);
                setModalOpen(true);
              }}
              onOpenImport={() => setActiveView('honeybook')}
            />
          )}

          {activeView === 'modeling' && (
            <ModelingListView
              clients={clients}
              selectedClientId={selectedClientId}
              isModalOpen={isAnyModalOpen}
              onSelectClient={setSelectedClientId}
              onEditClient={(client) => {
                setClientToEdit(client);
                setModalDefaultModelCouple(false);
                setModalOpen(true);
              }}
              onDeleteClient={(id) => setPendingDeleteId(id)}
              onBulkUpdateStatus={handleBulkUpdateStatus}
              onBulkAddTag={handleBulkAddTag}
              onBulkRemoveTag={handleBulkRemoveTag}
              onBulkDeleteClients={(ids) => setPendingBulkDeleteIds(ids)}
              onUpdateClientFields={handleUpdateClientFields}
              onViewOnMap={handleViewOnMap}
              onNotify={showToast}
              onOpenAddModelModal={() => {
                setClientToEdit(null);
                setModalDefaultModelCouple(true);
                setModalOpen(true);
              }}
            />
          )}

          {activeView === 'map' && (
            <ClientMapView
              clients={clients}
              focusedClientId={mapFocusedClientId}
              isModalOpen={isAnyModalOpen}
              isDark={theme === 'dark'}
              onFocusClient={setMapFocusedClientId}
              onOpenClientInDirectory={handleOpenInDirectory}
              onBatchUpdateCoordinates={handleBatchUpdateCoordinates}
              onEditClient={(client) => {
                setClientToEdit(client);
                setModalDefaultModelCouple(false);
                setModalOpen(true);
              }}
              onDeleteClient={(id) => setPendingDeleteId(id)}
            />
          )}

          {activeView === 'honeybook' && (
            <HoneyBookImportView
              existingClients={clients}
              onImportClients={handleImportClients}
              onCancel={() => setActiveView('directory')}
            />
          )}
        </main>

        {/* Manual Add / Edit Client Modal */}
        <ClientModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setClientToEdit(null);
            setModalDefaultModelCouple(false);
          }}
          onSave={handleSaveClient}
          clientToEdit={clientToEdit}
          defaultModelCouple={modalDefaultModelCouple}
        />

        {/* Google Drive Sync & JSON Backup Modal */}
        <DriveSyncModal
          isOpen={syncModalOpen}
          onClose={() => setSyncModalOpen(false)}
          user={driveUser}
          hasToken={hasDriveToken}
          isSigningIn={isSigningIn}
          isSyncing={isSyncingDrive}
          hasUnsavedLocalChanges={hasUnsavedDriveChanges}
          localClients={clients}
          driveFileMeta={driveFileMeta}
          driveCatalog={driveCatalog}
          lastSyncedAt={lastSyncedAt}
          syncError={driveSyncError}
          onSignIn={handleDriveSignIn}
          onSignOut={handleDriveSignOut}
          onRefreshDriveStatus={() => refreshDriveCatalogStatus(undefined, false)}
          onPullFromDrive={handlePullFromDrive}
          onSaveToDrive={handleSaveToDrive}
          onRestoreJsonClients={handleRestoreJsonClients}
        />

        {/* Version History & Changelog Modal */}
        <VersionHistoryModal
          isOpen={versionModalOpen}
          onClose={() => setVersionModalOpen(false)}
        />

        {/* Delete Confirmation Dialog (replaces window.confirm for iframe safety) */}
        {pendingDeleteClient && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            onClick={() => setPendingDeleteId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/75 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-lg bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] max-w-md w-full p-6 space-y-4 shadow-2xl"
            >
              <h3 id="delete-dialog-title" className="font-display text-lg font-semibold text-[#141416] dark:text-white">
                Delete Client Record
              </h3>
              <p className="text-sm text-[#4B5563] dark:text-[#A1A1AA] leading-relaxed">
                Remove <span className="font-semibold text-[#141416] dark:text-white">{pendingDeleteClient.name}</span> from your client database? This action cannot be undone.
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#71717A]">
                  Enter Confirm · Esc Cancel
                </span>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    ref={cancelDeleteBtnRef}
                    type="button"
                    onClick={() => setPendingDeleteId(null)}
                    className="rounded-md px-4 py-2 border border-[#E5E7EB] dark:border-[#26262B] text-xs font-medium text-[#374151] dark:text-[#D4D4D8] hover:bg-[#F3F4F6] dark:hover:bg-[#1E1E24] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    ref={confirmDeleteBtnRef}
                    type="button"
                    onClick={handleConfirmDelete}
                    className="rounded-md px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Delete Client
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bulk Delete Confirmation Dialog */}
        {pendingBulkDeleteClients.length > 0 && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-dialog-title"
            onClick={() => setPendingBulkDeleteIds(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/75 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-lg bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] max-w-md w-full p-6 space-y-4 shadow-2xl"
            >
              <h3 id="bulk-delete-dialog-title" className="font-display text-lg font-semibold text-[#141416] dark:text-white">
                Delete {pendingBulkDeleteClients.length} Selected Client{pendingBulkDeleteClients.length === 1 ? '' : 's'}
              </h3>
              <p className="text-sm text-[#4B5563] dark:text-[#A1A1AA] leading-relaxed">
                Remove{' '}
                <span className="font-semibold text-[#141416] dark:text-white">
                  {pendingBulkDeleteClients
                    .slice(0, 3)
                    .map((c) => c.name)
                    .join(', ')}
                  {pendingBulkDeleteClients.length > 3
                    ? `, and ${pendingBulkDeleteClients.length - 3} more`
                    : ''}
                </span>{' '}
                from your client database? This action cannot be undone.
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#71717A]">
                  Enter Confirm · Esc Cancel
                </span>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    ref={cancelBulkDeleteBtnRef}
                    type="button"
                    onClick={() => setPendingBulkDeleteIds(null)}
                    className="rounded-md px-4 py-2 border border-[#E5E7EB] dark:border-[#26262B] text-xs font-medium text-[#374151] dark:text-[#D4D4D8] hover:bg-[#F3F4F6] dark:hover:bg-[#1E1E24] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    ref={confirmBulkDeleteBtnRef}
                    type="button"
                    onClick={handleConfirmBulkDelete}
                    className="rounded-md px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Delete {pendingBulkDeleteClients.length} Client{pendingBulkDeleteClients.length === 1 ? '' : 's'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Transient Notification Toast */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            onClick={() => setToastMessage('')}
            title="Click to dismiss"
            className="fixed top-16 md:top-[4.5rem] right-4 sm:right-6 z-50 max-w-sm rounded-lg border border-white/15 dark:border-[#CBD5E1] bg-[#141416] dark:bg-white text-white dark:text-[#141416] px-3.5 py-2.5 text-xs font-medium shadow-xl flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 size={14} className="text-emerald-400 dark:text-emerald-600 shrink-0" />
            <span className="leading-snug">{toastMessage}</span>
          </div>
        )}
      </div>
    </APIProvider>
  );
}
