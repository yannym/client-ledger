import React, { useEffect, useState } from 'react';
import { X, History, Terminal, Container, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';
import { APP_VERSION, CHANGELOG_ENTRIES } from '../changelog';
import { formatDisplayDate } from '../utils/clientSearch';

const UPDATE_REBUILD_CMD = `git pull origin main && npm install && npm run build
npm run dev`;

const DOCKER_COMPOSE_YAML = `services:
  client-ledger:
    build:
      context: https://github.com/yannym/client-ledger.git#main
      dockerfile: Dockerfile
      args:
        VITE_GOOGLE_MAPS_API_KEY: "\${VITE_GOOGLE_MAPS_API_KEY:-}"
    container_name: client-ledger
    restart: unless-stopped
    ports:
      - "6464:6464"
    environment:
      NODE_ENV: production
      PORT: "6464"
      GEMINI_API_KEY: "\${GEMINI_API_KEY:-}"`;

const DOCKER_UPDATE_CMD = `docker compose build --no-cache && docker compose up -d`;

interface VersionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function VersionHistoryModal({
  isOpen,
  onClose
}: VersionHistoryModalProps) {
  const [showUpdateGuide, setShowUpdateGuide] = useState(false);
  const [copiedUpdateCmd, setCopiedUpdateCmd] = useState(false);
  const [showDockerGuide, setShowDockerGuide] = useState(false);
  const [copiedDockerYaml, setCopiedDockerYaml] = useState(false);
  const [copiedDockerCmd, setCopiedDockerCmd] = useState(false);

  const copyText = async (text: string, onSuccess: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      // Clipboard blocked in current context
    }
  };

  const handleCopyUpdateCmd = () => {
    void copyText(UPDATE_REBUILD_CMD, () => {
      setCopiedUpdateCmd(true);
      window.setTimeout(() => setCopiedUpdateCmd(false), 2000);
    });
  };

  const handleCopyDockerYaml = () => {
    void copyText(DOCKER_COMPOSE_YAML, () => {
      setCopiedDockerYaml(true);
      window.setTimeout(() => setCopiedDockerYaml(false), 2000);
    });
  };

  const handleCopyDockerCmd = () => {
    void copyText(DOCKER_UPDATE_CMD, () => {
      setCopiedDockerCmd(true);
      window.setTimeout(() => setCopiedDockerCmd(false), 2000);
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="version-history-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="rounded-lg bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] w-full max-w-xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB] dark:bg-[#191920] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <History size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="version-history-title"
                  className="font-display text-base sm:text-lg font-semibold text-[#141416] dark:text-white"
                >
                  Version History
                </h2>
                <span className="font-mono tabular-nums text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                  v{APP_VERSION}
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                Client Ledger release notes &amp; revision log
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="text-[#6B7280] hover:text-[#141416] dark:text-[#A1A1AA] dark:hover:text-white p-1.5 rounded-md transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {CHANGELOG_ENTRIES.map((entry, idx) => {
            const isLatest = idx === 0;
            return (
              <section
                key={entry.version}
                className={`rounded-lg border p-4 space-y-2 ${
                  isLatest
                    ? 'border-[#BFDBFE] dark:border-[#2563EB]/45 bg-[#EFF6FF]/50 dark:bg-[#1B2132]/70'
                    : 'border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB]/70 dark:bg-[#191920]/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono tabular-nums text-xs font-bold text-[#141416] dark:text-white">
                      v{entry.version}
                    </span>
                    <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
                      {entry.title}
                    </h3>
                    {isLatest && (
                      <span className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                        · Current release
                      </span>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    {formatDisplayDate(entry.date)}
                  </span>
                </div>

                <ul className="space-y-1.5 pl-4 list-disc text-xs text-[#374151] dark:text-[#D4D4D8] leading-relaxed">
                  {entry.changes.map((item, cIdx) => (
                    <li key={cIdx}>{item}</li>
                  ))}
                </ul>
              </section>
            );
          })}

          <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-[#FAFAFB] dark:bg-[#191920] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDockerGuide((prev) => !prev)}
              aria-expanded={showDockerGuide}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#141416] dark:text-white cursor-pointer hover:bg-[#F3F4F6]/70 dark:hover:bg-[#1E1E24] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Container size={13} className="text-[#2563EB] dark:text-[#60A5FA]" />
                Host on NAS with Docker Compose (Port 6464)
              </span>
              {showDockerGuide ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showDockerGuide && (
              <div className="px-4 pb-4 pt-2.5 border-t border-[#E2E8F0] dark:border-[#2C2C35] space-y-3 text-xs text-[#4B5563] dark:text-[#A1A1AA] leading-relaxed">
                <p>
                  Paste this into Portainer, Dockge, Synology Container Manager, Unraid, TrueNAS, or a local <span className="font-mono text-[#141416] dark:text-white">compose.yaml</span> file. It pulls directly from <span className="font-mono text-[#141416] dark:text-white">github.com/yannym/client-ledger</span> (<span className="font-mono">main</span>), builds the production image, and exposes port <span className="font-mono text-[#141416] dark:text-white">6464</span>—no manual <span className="font-mono">git clone</span> required.
                </p>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#141416] dark:text-white font-mono text-[11px]">
                      docker-compose.yml
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyDockerYaml}
                      className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-[11px] font-medium text-[#141416] dark:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedDockerYaml ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                      {copiedDockerYaml ? 'Copied' : 'Copy YAML'}
                    </button>
                  </div>
                  <pre className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-white dark:bg-[#111115] p-2.5 text-[11px] font-mono text-[#374151] dark:text-[#D4D4D8] overflow-x-auto select-all">
                    {DOCKER_COMPOSE_YAML}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#141416] dark:text-white">
                      Rebuild later when new code is pushed to GitHub:
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyDockerCmd}
                      className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-[11px] font-medium text-[#141416] dark:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedDockerCmd ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                      {copiedDockerCmd ? 'Copied' : 'Copy Command'}
                    </button>
                  </div>
                  <pre className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-white dark:bg-[#111115] p-2.5 text-[11px] font-mono text-[#374151] dark:text-[#D4D4D8] overflow-x-auto select-all">
                    {DOCKER_UPDATE_CMD}
                  </pre>
                </div>

                <p>
                  Open <span className="font-mono font-semibold text-[#141416] dark:text-white">http://&lt;your-nas-ip&gt;:6464</span>. Optional: create a <span className="font-mono">.env</span> file beside the YAML to pass <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> (Client Map) or <span className="font-mono">GEMINI_API_KEY</span> (fallback search). For Google Drive Sync, add your NAS hostname/domain under <strong>Firebase Console → Authentication → Settings → Authorized domains</strong> (use HTTPS via a reverse proxy or Tailscale if your browser blocks OAuth popups on plain HTTP).
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-[#FAFAFB] dark:bg-[#191920] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowUpdateGuide((prev) => !prev)}
              aria-expanded={showUpdateGuide}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#141416] dark:text-white cursor-pointer hover:bg-[#F3F4F6]/70 dark:hover:bg-[#1E1E24] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Terminal size={13} className="text-[#2563EB] dark:text-[#60A5FA]" />
                Pull Latest from GitHub &amp; Rebuild Locally (Mac / npm)
              </span>
              {showUpdateGuide ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showUpdateGuide && (
              <div className="px-4 pb-4 pt-2.5 border-t border-[#E2E8F0] dark:border-[#2C2C35] space-y-2.5 text-xs text-[#4B5563] dark:text-[#A1A1AA] leading-relaxed">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#141416] dark:text-white">
                    Run inside your <span className="font-mono">client-ledger</span> folder:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpdateCmd}
                    className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-[11px] font-medium text-[#141416] dark:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedUpdateCmd ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    {copiedUpdateCmd ? 'Copied' : 'Copy Commands'}
                  </button>
                </div>
                <pre className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-white dark:bg-[#111115] p-2.5 text-[11px] font-mono text-[#374151] dark:text-[#D4D4D8] overflow-x-auto select-all">
                  {UPDATE_REBUILD_CMD}
                </pre>
                <p>
                  Then open <span className="font-mono font-semibold text-[#141416] dark:text-white">http://localhost:3000</span> (use <span className="font-mono">localhost</span>, not <span className="font-mono">0.0.0.0</span>, so Google Drive Sync works). If <span className="font-mono">npm install</span> warns about <span className="font-mono">esbuild</span> scripts, run <span className="font-mono">npm install-scripts approve esbuild &amp;&amp; npm rebuild esbuild</span>. To run the compiled production server directly, use <span className="font-mono">NODE_ENV=production npx tsx --env-file=.env server.ts</span>.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB] dark:bg-[#191920] flex items-center justify-between gap-3">
          <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#A1A1AA]">
            Client Ledger v{APP_VERSION} · Esc Close
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-1.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
