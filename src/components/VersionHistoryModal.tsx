import React, { useEffect } from 'react';
import { X, History } from 'lucide-react';
import { APP_VERSION, CHANGELOG_ENTRIES } from '../changelog';
import { formatDisplayDate } from '../utils/clientSearch';

interface VersionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function VersionHistoryModal({
  isOpen,
  onClose
}: VersionHistoryModalProps) {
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
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] border border-[#BFDBFE] dark:border-[#2563EB]/40">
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
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#141416] dark:text-white">
                      v{entry.version}
                    </span>
                    {isLatest && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#2563EB] text-white">
                        Current
                      </span>
                    )}
                    <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
                      {entry.title}
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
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
