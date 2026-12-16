import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  Download,
  Upload,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  X,
  HardDrive,
  ChevronDown,
  ChevronUp,
  BookOpen
} from 'lucide-react';
import { ClientRecord } from '../types';
import {
  DRIVE_CATALOG_FILENAME,
  DriveCatalogFileMeta,
  DriveCatalogPayload,
  mergeCatalogClients,
  parseCatalogPayload
} from '../utils/googleDriveSync';
import { downloadBlobFile } from '../utils/fileDownload';

interface DriveSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  hasToken: boolean;
  isSigningIn: boolean;
  isSyncing: boolean;
  hasUnsavedLocalChanges: boolean;
  localClients: ClientRecord[];
  driveFileMeta: DriveCatalogFileMeta | null;
  driveCatalog: DriveCatalogPayload | null;
  lastSyncedAt: string;
  syncError: string;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshDriveStatus: () => Promise<void>;
  onPullFromDrive: (clients: ClientRecord[], syncedAt: string) => void;
  onSaveToDrive: (clients: ClientRecord[]) => Promise<void>;
  onRestoreJsonClients: (clients: ClientRecord[]) => void;
}

function formatSyncTimestamp(iso?: string): string {
  if (!iso) return 'Not yet synced';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export default function DriveSyncModal({
  isOpen,
  onClose,
  user,
  hasToken,
  isSigningIn,
  isSyncing,
  hasUnsavedLocalChanges,
  localClients,
  driveFileMeta,
  driveCatalog,
  lastSyncedAt,
  syncError,
  onSignIn,
  onSignOut,
  onRefreshDriveStatus,
  onPullFromDrive,
  onSaveToDrive,
  onRestoreJsonClients
}: DriveSyncModalProps) {
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [confirmPullOpen, setConfirmPullOpen] = useState(false);
  const [localMsg, setLocalMsg] = useState('');
  const [localError, setLocalError] = useState('');
  const [showRefreshHelp, setShowRefreshHelp] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmSaveOpen(false);
      setConfirmPullOpen(false);
      setLocalMsg('');
      setLocalError('');
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmSaveOpen) {
          setConfirmSaveOpen(false);
        } else if (confirmPullOpen) {
          setConfirmPullOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, confirmSaveOpen, confirmPullOpen, onClose]);

  if (!isOpen) return null;

  const isConnected = Boolean(user && hasToken);

  const handleDownloadJsonBackup = () => {
    const payload: DriveCatalogPayload = {
      schemaVersion: 1,
      appName: 'Client Ledger',
      updatedAt: new Date().toISOString(),
      clients: localClients
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;'
    });
    downloadBlobFile(
      blob,
      `client-ledger-catalog-${new Date().toISOString().slice(0, 10)}.json`
    );
    setLocalError('');
    setLocalMsg(`Downloaded full JSON backup (${localClients.length} clients).`);
  };

  const handleUploadJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError('');
    setLocalMsg('');
    try {
      const text = await file.text();
      const parsed = parseCatalogPayload(JSON.parse(text));
      onRestoreJsonClients(parsed.clients);
      setLocalMsg(`Loaded ${parsed.clients.length} client${parsed.clients.length === 1 ? '' : 's'} from ${file.name}.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not read JSON backup file.');
    }
  };

  const handleMergeAndApply = () => {
    if (!driveCatalog) return;
    const merged = mergeCatalogClients(localClients, driveCatalog.clients);
    onPullFromDrive(merged, driveCatalog.updatedAt || driveFileMeta?.modifiedTime || new Date().toISOString());
    setConfirmPullOpen(false);
    setLocalError('');
    setLocalMsg(`Merged local & Drive catalogs (${merged.length} total clients).`);
  };

  const handlePullReplace = () => {
    if (!driveCatalog) return;
    onPullFromDrive(
      driveCatalog.clients,
      driveCatalog.updatedAt || driveFileMeta?.modifiedTime || new Date().toISOString()
    );
    setConfirmPullOpen(false);
    setLocalError('');
    setLocalMsg(`Loaded ${driveCatalog.clients.length} client${driveCatalog.clients.length === 1 ? '' : 's'} from Google Drive.`);
  };

  const handleConfirmSaveToDrive = async () => {
    setLocalError('');
    setLocalMsg('');
    await onSaveToDrive(localClients);
    setConfirmSaveOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Google Drive Catalog Sync"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="rounded-lg bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#2C2C35] flex items-center justify-between bg-[#FAFAFB] dark:bg-[#191920]">
          <div className="flex items-center gap-2">
            <Cloud size={17} className="text-[#2563EB] dark:text-[#60A5FA]" />
            <h2 className="text-base sm:text-lg font-display font-semibold text-[#141416] dark:text-white">
              Sync Catalog Across Devices
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync dialog"
            className="text-[#6B7280] hover:text-[#141416] dark:text-[#A1A1AA] dark:hover:text-white p-1.5 rounded-md transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Google Sign-In & Drive Status Card */}
          <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-[#FAFAFB] dark:bg-[#191920] p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#141416] dark:text-white">
                  Google Drive Auto-Pull &amp; Sync
                </div>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 leading-relaxed">
                  Stores <span className="font-mono text-[#141416] dark:text-[#E4E4E7]">{DRIVE_CATALOG_FILENAME}</span> in your Google Drive so any device can pull your latest clients.
                </p>
              </div>

              {isConnected && user && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="self-start sm:self-auto rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#DC2626] text-[11px] font-medium text-[#4B5563] dark:text-[#D4D4D8] hover:text-[#DC2626] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <LogOut size={12} />
                  Sign out
                </button>
              )}
            </div>

            {!isConnected ? (
              <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#E2E8F0] dark:border-[#2C2C35]">
                <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  {user ? 'Session refreshed — sign in to reconnect Drive.' : 'Sign in with Google to pull or save your catalog.'}
                </span>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void onSignIn()}
                  className="gsi-material-button inline-flex items-center justify-center gap-2.5 rounded-md border border-[#CBD5E1] dark:border-[#3F3F46] bg-white hover:bg-[#F8FAFC] text-[#1F1F1F] px-4 py-2 text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-60 shrink-0"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 pt-2 border-t border-[#E2E8F0] dark:border-[#2C2C35]">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-medium text-[#141416] dark:text-white truncate">
                      {user?.email || user?.displayName || 'Google account connected'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onRefreshDriveStatus()}
                    className="text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw size={11} className={isSyncing ? 'animate-spin' : ''} />
                    {isSyncing ? 'Checking...' : 'Check Drive'}
                  </button>
                </div>

                {/* Comparison Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-md border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                      This Device
                    </div>
                    <div className="font-mono text-sm font-semibold text-[#141416] dark:text-white">
                      {localClients.length} client{localClients.length === 1 ? '' : 's'}
                    </div>
                    <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                      {hasUnsavedLocalChanges ? 'Local edits not yet pushed' : `Synced ${formatSyncTimestamp(lastSyncedAt)}`}
                    </div>
                  </div>

                  <div className="rounded-md border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                      Google Drive File
                    </div>
                    {driveCatalog ? (
                      <>
                        <div className="font-mono text-sm font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                          {driveCatalog.clients.length} client{driveCatalog.clients.length === 1 ? '' : 's'}
                        </div>
                        <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate">
                          Updated {formatSyncTimestamp(driveCatalog.updatedAt || driveFileMeta?.modifiedTime)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                          No Drive file yet
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] dark:text-[#71717A]">
                          Save your catalog below to create it
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Explicit Confirmation Prompt Before Saving/Overwriting Drive File */}
                {confirmSaveOpen && (
                  <div className="rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2.5 text-xs">
                    <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                      <div className="leading-relaxed">
                        {driveFileMeta
                          ? `Overwrite "${DRIVE_CATALOG_FILENAME}" in Google Drive (${driveCatalog?.clients.length ?? 0} clients) with the ${localClients.length} client${localClients.length === 1 ? '' : 's'} currently on this device?`
                          : `Create "${DRIVE_CATALOG_FILENAME}" in your Google Drive with ${localClients.length} client${localClients.length === 1 ? '' : 's'}?`}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmSaveOpen(false)}
                        className="rounded-md px-3 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] text-xs font-medium text-[#374151] dark:text-[#D4D4D8] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handleConfirmSaveToDrive()}
                        className="rounded-md px-3.5 py-1.5 bg-[#141416] dark:bg-white text-white dark:text-[#141416] text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isSyncing ? 'Saving...' : driveFileMeta ? 'Confirm Overwrite' : 'Confirm & Create'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Confirmation Before Replacing Local Clients from Drive */}
                {confirmPullOpen && driveCatalog && (
                  <div className="rounded-md border border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-950/30 p-3 space-y-2.5 text-xs">
                    <div className="text-blue-950 dark:text-blue-100 leading-relaxed">
                      Load <span className="font-semibold">{driveCatalog.clients.length} clients</span> from Google Drive onto this device, or merge both lists together?
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmPullOpen(false)}
                        className="rounded-md px-3 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] text-xs font-medium text-[#374151] dark:text-[#D4D4D8] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleMergeAndApply}
                        className="rounded-md px-3 py-1.5 border border-[#2563EB] dark:border-[#60A5FA] bg-white dark:bg-[#15151A] text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
                      >
                        Merge Both
                      </button>
                      <button
                        type="button"
                        onClick={handlePullReplace}
                        className="rounded-md px-3.5 py-1.5 bg-[#2563EB] text-white text-xs font-semibold cursor-pointer"
                      >
                        Replace Local List
                      </button>
                    </div>
                  </div>
                )}

                {/* Drive Action Buttons */}
                {!confirmSaveOpen && !confirmPullOpen && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isSyncing || !driveCatalog}
                      onClick={() => setConfirmPullOpen(true)}
                      className="flex-1 min-w-[140px] rounded-md px-3.5 py-2 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-xs font-medium text-[#141416] dark:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                    >
                      <Download size={13} />
                      Pull from Drive
                    </button>
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => setConfirmSaveOpen(true)}
                      className="flex-1 min-w-[140px] rounded-md px-3.5 py-2 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Upload size={13} />
                      {driveFileMeta ? 'Save to Drive' : 'Create Drive File'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {(syncError || localError) && (
            <div className="rounded-md border border-[#FECACA] dark:border-[#DC2626]/40 bg-[#FEF2F2] dark:bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#DC2626] dark:text-[#F87171]">
              {localError || syncError}
            </div>
          )}

          {localMsg && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              {localMsg}
            </div>
          )}

          {/* Portable Full-Fidelity JSON Backup (Works offline or in GitHub repo) */}
          <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141416] dark:text-white">
              <HardDrive size={13} className="text-[#6B7280] dark:text-[#A1A1AA]" />
              Portable Catalog Backup (.JSON)
            </div>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
              Export or restore your entire catalog (including gallery covers, map pins, and modeling shoot plans) as a single JSON file.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleDownloadJsonBackup}
                className="rounded-md px-3.5 py-2 border border-[#CBD5E1] dark:border-[#32323B] hover:border-[#2563EB] text-xs font-medium text-[#141416] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={13} />
                Download JSON
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="rounded-md px-3.5 py-2 border border-[#CBD5E1] dark:border-[#32323B] hover:border-[#2563EB] text-xs font-medium text-[#141416] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload size={13} />
                Restore JSON File
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleUploadJsonBackup(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* Gmail -> Google Action -> Drive Refresh Guide */}
          <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-[#FAFAFB] dark:bg-[#191920] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRefreshHelp((prev) => !prev)}
              aria-expanded={showRefreshHelp}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#141416] dark:text-white cursor-pointer hover:bg-[#F3F4F6]/70 dark:hover:bg-[#1E1E24] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <BookOpen size={13} className="text-[#2563EB] dark:text-[#60A5FA]" />
                How to Refresh Source Data (Gmail → Google Action → Drive)
              </span>
              {showRefreshHelp ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showRefreshHelp && (
              <div className="px-4 pb-4 pt-2 border-t border-[#E2E8F0] dark:border-[#2C2C35] space-y-2 text-xs text-[#4B5563] dark:text-[#A1A1AA] leading-relaxed">
                <p>
                  <span className="font-semibold text-[#141416] dark:text-white">1. Pull new inquiries from Gmail:</span> Open your Inquiries Google Sheet in Drive (or <span className="font-mono text-[#141416] dark:text-[#E4E4E7]">script.google.com</span>) and run the Gmail parser Google Action / Apps Script to append new HoneyBook emails by <span className="font-mono">messageId</span>.
                </p>
                <p>
                  <span className="font-semibold text-[#141416] dark:text-white">2. Load the refreshed sheet:</span> Export <span className="font-medium text-[#141416] dark:text-white">File → Download → .xlsx or .csv</span> and upload it under <span className="font-semibold text-[#141416] dark:text-white">HoneyBook Import</span> (existing clients are automatically skipped). You can also copy the expected headers and starter Apps Script there.
                </p>
                <p>
                  <span className="font-semibold text-[#141416] dark:text-white">3. Save back to Drive:</span> Click <span className="font-semibold text-[#141416] dark:text-white">Save to Drive</span> above so <span className="font-mono text-[#141416] dark:text-[#E4E4E7]">{DRIVE_CATALOG_FILENAME}</span> carries your updated clients to every device.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
