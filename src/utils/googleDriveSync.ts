import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { ClientRecord } from '../types';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];
export const DRIVE_CATALOG_FILENAME = 'Client Ledger Catalog.json';

export interface DriveCatalogFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface DriveCatalogPayload {
  schemaVersion: 1;
  appName: 'Client Ledger';
  updatedAt: string;
  clients: ClientRecord[];
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Strictly keep access token in memory only (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthSignedOut?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) {
        cachedAccessToken = null;
      }
      onAuthSignedOut?.(user);
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in succeeded, but Drive permission token was not returned.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `Domain "${host}" is not authorized for Google Sign-In yet. Add "${host}" under Firebase Authentication > Settings > Authorized domains.`
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before finishing.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Sign-in popup was blocked by the browser. Allow popups and try again.');
    }
    throw err instanceof Error ? err : new Error('Failed to sign in with Google.');
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const getCurrentAuthUser = (): User | null => auth.currentUser;

export const logoutGoogle = async (): Promise<void> => {
  cachedAccessToken = null;
  await signOut(auth);
};

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers || {}),
      Authorization: `Bearer ${accessToken}`
    }
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please sign in with Google again.');
  }
  return res;
}

export async function findDriveCatalogFile(
  accessToken: string
): Promise<DriveCatalogFileMeta | null> {
  const query = `name = '${DRIVE_CATALOG_FILENAME}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '5'
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Could not search Google Drive (${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveCatalogFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function downloadDriveCatalog(
  accessToken: string,
  fileId: string
): Promise<DriveCatalogPayload> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Could not download catalog from Google Drive (${res.status}).`);
  }
  const raw = await res.json();
  return parseCatalogPayload(raw);
}

export async function uploadDriveCatalog(
  accessToken: string,
  clients: ClientRecord[],
  existingFileId?: string
): Promise<DriveCatalogFileMeta> {
  const payload: DriveCatalogPayload = {
    schemaVersion: 1,
    appName: 'Client Ledger',
    updatedAt: new Date().toISOString(),
    clients
  };

  const metadata: Record<string, string> = {
    name: DRIVE_CATALOG_FILENAME,
    mimeType: 'application/json'
  };

  const boundary = `client_ledger_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime';

  const res = await driveFetch(uploadUrl, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Failed to save catalog to Google Drive (${res.status}).`);
  }

  return (await res.json()) as DriveCatalogFileMeta;
}

export function parseCatalogPayload(raw: unknown): DriveCatalogPayload {
  if (Array.isArray(raw)) {
    return {
      schemaVersion: 1,
      appName: 'Client Ledger',
      updatedAt: new Date().toISOString(),
      clients: sanitizeClientArray(raw)
    };
  }
  if (raw && typeof raw === 'object' && Array.isArray((raw as { clients?: unknown }).clients)) {
    const obj = raw as { updatedAt?: string; clients: unknown[] };
    return {
      schemaVersion: 1,
      appName: 'Client Ledger',
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
      clients: sanitizeClientArray(obj.clients)
    };
  }
  throw new Error('Catalog file format is invalid.');
}

function sanitizeClientArray(items: unknown[]): ClientRecord[] {
  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `cl-sync-${Date.now()}-${idx}`,
      messageId: typeof item.messageId === 'string' ? item.messageId : undefined,
      honeybookUrl: typeof item.honeybookUrl === 'string' ? item.honeybookUrl : undefined,
      name: typeof item.name === 'string' && item.name.trim() ? item.name : 'Unnamed Client',
      partnerName: typeof item.partnerName === 'string' ? item.partnerName : undefined,
      email: typeof item.email === 'string' ? item.email : '',
      phone: typeof item.phone === 'string' ? item.phone : '',
      instagram: typeof item.instagram === 'string' ? item.instagram : '',
      location: typeof item.location === 'string' ? item.location : '',
      coordinates:
        item.coordinates &&
        typeof (item.coordinates as { lat?: unknown }).lat === 'number' &&
        typeof (item.coordinates as { lng?: unknown }).lng === 'number'
          ? {
              lat: (item.coordinates as { lat: number }).lat,
              lng: (item.coordinates as { lng: number }).lng
            }
          : undefined,
      placeId: typeof item.placeId === 'string' ? item.placeId : undefined,
      geocodedAt: typeof item.geocodedAt === 'string' ? item.geocodedAt : undefined,
      dateInquired:
        typeof item.dateInquired === 'string' && item.dateInquired
          ? item.dateInquired
          : new Date().toISOString().slice(0, 10),
      sessionDate: typeof item.sessionDate === 'string' ? item.sessionDate : '',
      sessionType: typeof item.sessionType === 'string' && item.sessionType ? item.sessionType : 'Inquiry',
      status:
        item.status === 'Inquiry' ||
        item.status === 'Booked' ||
        item.status === 'Completed' ||
        item.status === 'Archived'
          ? item.status
          : 'Inquiry',
      tags: Array.isArray(item.tags) ? item.tags.map((t) => String(t)).filter(Boolean) : [],
      budget: typeof item.budget === 'string' ? item.budget : undefined,
      packageValue: typeof item.packageValue === 'number' ? item.packageValue : undefined,
      referralSource: typeof item.referralSource === 'string' ? item.referralSource : undefined,
      planner: typeof item.planner === 'string' ? item.planner : undefined,
      pinterest: typeof item.pinterest === 'string' ? item.pinterest : undefined,
      whatStoodOut: typeof item.whatStoodOut === 'string' ? item.whatStoodOut : undefined,
      source: item.source === 'HoneyBook' ? 'HoneyBook' : 'Manual',
      notes: typeof item.notes === 'string' ? item.notes : '',
      pastShootUrl: typeof item.pastShootUrl === 'string' ? item.pastShootUrl : undefined,
      pastShootCoverUrl: typeof item.pastShootCoverUrl === 'string' ? item.pastShootCoverUrl : undefined,
      pastShootIconUrl: typeof item.pastShootIconUrl === 'string' ? item.pastShootIconUrl : undefined,
      pastShootTitle: typeof item.pastShootTitle === 'string' ? item.pastShootTitle : undefined,
      pinterestCoverUrl: typeof item.pinterestCoverUrl === 'string' ? item.pinterestCoverUrl : undefined,
      pinterestTitle: typeof item.pinterestTitle === 'string' ? item.pinterestTitle : undefined,
      pinterestPreviewImages: Array.isArray(item.pinterestPreviewImages)
        ? item.pinterestPreviewImages
            .filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
            .slice(0, 6)
        : undefined,
      pinterestFetchedUrl:
        typeof item.pinterestFetchedUrl === 'string' ? item.pinterestFetchedUrl : undefined,
      instagramAvatarUrl:
        typeof item.instagramAvatarUrl === 'string' ? item.instagramAvatarUrl : undefined,
      instagramTitle: typeof item.instagramTitle === 'string' ? item.instagramTitle : undefined,
      instagramBio: typeof item.instagramBio === 'string' ? item.instagramBio : undefined,
      instagramPreviewImages: Array.isArray(item.instagramPreviewImages)
        ? item.instagramPreviewImages
            .filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
            .slice(0, 6)
        : undefined,
      instagramFetchedHandle:
        typeof item.instagramFetchedHandle === 'string' ? item.instagramFetchedHandle : undefined,
      modelingConcept: typeof item.modelingConcept === 'string' ? item.modelingConcept : undefined,
      modelingLocation: typeof item.modelingLocation === 'string' ? item.modelingLocation : undefined,
      modelingPricing: typeof item.modelingPricing === 'string' ? item.modelingPricing : undefined,
      modelingNotes: typeof item.modelingNotes === 'string' ? item.modelingNotes : undefined,
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt
          ? item.createdAt
          : new Date().toISOString()
    }));
}

export function mergeCatalogClients(
  localClients: ClientRecord[],
  driveClients: ClientRecord[]
): ClientRecord[] {
  const merged = new Map<string, ClientRecord>();
  const keyFor = (c: ClientRecord): string => {
    if (c.id) return `id:${c.id}`;
    if (c.messageId) return `msg:${c.messageId}`;
    return `sig:${c.name.toLowerCase()}|${c.email.toLowerCase()}|${c.dateInquired}`;
  };

  for (const c of driveClients) {
    merged.set(keyFor(c), c);
  }
  for (const c of localClients) {
    const k = keyFor(c);
    const existing = merged.get(k);
    if (!existing) {
      merged.set(k, c);
    } else {
      // Keep richer record with merged tags & coordinates/gallery/pinterest/instagram if present on either side
      merged.set(k, {
        ...existing,
        ...c,
        tags: Array.from(new Set([...(existing.tags || []), ...(c.tags || [])])),
        coordinates: c.coordinates || existing.coordinates,
        pastShootCoverUrl: c.pastShootCoverUrl || existing.pastShootCoverUrl,
        pastShootUrl: c.pastShootUrl || existing.pastShootUrl,
        pinterestCoverUrl: c.pinterestCoverUrl || existing.pinterestCoverUrl,
        pinterestTitle: c.pinterestTitle || existing.pinterestTitle,
        pinterestPreviewImages:
          c.pinterestPreviewImages && c.pinterestPreviewImages.length > 0
            ? c.pinterestPreviewImages
            : existing.pinterestPreviewImages,
        pinterestFetchedUrl: c.pinterestFetchedUrl || existing.pinterestFetchedUrl,
        instagramAvatarUrl: c.instagramAvatarUrl || existing.instagramAvatarUrl,
        instagramTitle: c.instagramTitle || existing.instagramTitle,
        instagramBio: c.instagramBio || existing.instagramBio,
        instagramPreviewImages:
          c.instagramPreviewImages && c.instagramPreviewImages.length > 0
            ? c.instagramPreviewImages
            : existing.instagramPreviewImages,
        instagramFetchedHandle: c.instagramFetchedHandle || existing.instagramFetchedHandle
      });
    }
  }

  return Array.from(merged.values());
}
