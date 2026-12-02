import React, { useMemo, useState } from 'react';
import { ClientRecord, ClientStatus } from '../types';
import { MODEL_COUPLE_TAG } from '../utils/clientSearch';
import { parseTags } from '../utils/honeybookParser';
import {
  CheckSquare,
  CheckCircle2,
  Tag,
  Trash2,
  Download,
  Sparkles,
  X
} from 'lucide-react';

interface BulkActionsBarProps {
  selectedClients: ClientRecord[];
  visibleCount: number;
  isModelingView?: boolean;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  onBulkUpdateStatus: (ids: string[], status: ClientStatus) => void;
  onBulkAddTag: (ids: string[], tag: string) => void;
  onBulkRemoveTag: (ids: string[], tag: string) => void;
  onBulkExport: (clientsToExport: ClientRecord[]) => void;
  onBulkDelete: (ids: string[]) => void;
}

export default function BulkActionsBar({
  selectedClients,
  visibleCount,
  isModelingView = false,
  onSelectAllVisible,
  onClearSelection,
  onBulkUpdateStatus,
  onBulkAddTag,
  onBulkRemoveTag,
  onBulkExport,
  onBulkDelete
}: BulkActionsBarProps) {
  const [tagInput, setTagInput] = useState('');

  const selectedIds = useMemo(() => selectedClients.map((c) => c.id), [selectedClients]);

  const existingTagsOnSelected = useMemo(() => {
    const set = new Set<string>();
    selectedClients.forEach((c) => {
      c.tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selectedClients]);

  if (selectedClients.length === 0) return null;

  const handleApplyTag = (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = parseTags(tagInput);
    if (parsed.length === 0) return;
    parsed.forEach((t) => onBulkAddTag(selectedIds, t));
    setTagInput('');
  };

  return (
    <div
      role="region"
      aria-label="Bulk actions for selected clients"
      className="rounded-lg border border-[#2563EB]/45 dark:border-[#60A5FA]/45 bg-[#EFF6FF] dark:bg-[#171C2A] shadow-[0_6px_20px_rgba(37,99,235,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] px-3.5 py-2.5 space-y-2.5"
    >
      {/* Top row: selection count + quick status & delete actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E40AF] dark:text-[#93C5FD]">
            <CheckSquare size={14} />
            <span className="font-mono tabular-nums">{selectedClients.length}</span> selected
          </span>
          {selectedClients.length < visibleCount && (
            <button
              type="button"
              onClick={onSelectAllVisible}
              className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              Select all {visibleCount} visible
            </button>
          )}
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
          >
            <X size={11} />
            Clear
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onBulkUpdateStatus(selectedIds, 'Booked')}
            className="rounded-md px-2.5 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <CheckCircle2 size={13} />
            Mark Booked
          </button>

          <select
            aria-label="Set status for selected clients"
            value=""
            onChange={(e) => {
              const nextStatus = e.target.value as ClientStatus | '';
              if (nextStatus) {
                onBulkUpdateStatus(selectedIds, nextStatus);
              }
            }}
            className="rounded-md px-2.5 py-1.5 border border-[#BFDBFE] dark:border-[#323A4F] bg-white dark:bg-[#15151A] text-xs font-medium text-[#141416] dark:text-white cursor-pointer"
          >
            <option value="">Set Status...</option>
            <option value="Inquiry">Inquiry</option>
            <option value="Booked">Booked</option>
            <option value="Completed">Completed</option>
            <option value="Archived">Archived</option>
          </select>

          <button
            type="button"
            onClick={() => onBulkExport(selectedClients)}
            className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:bg-[#F3F4F6] dark:hover:bg-[#1E1E24] text-xs font-medium text-[#374151] dark:text-[#E4E4E7] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download size={12} />
            <span className="hidden sm:inline">Export Selected</span>
            <span className="sm:hidden">CSV</span>
          </button>

          <button
            type="button"
            onClick={() => onBulkDelete(selectedIds)}
            className="rounded-md px-2.5 py-1.5 border border-[#FECACA] dark:border-[#7F1D1D] bg-white dark:bg-[#15151A] hover:bg-[#FEF2F2] dark:hover:bg-[#DC2626]/20 text-xs font-semibold text-[#DC2626] dark:text-[#F87171] inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 size={12} />
            Delete ({selectedClients.length})
          </button>
        </div>
      </div>

      {/* Bottom row: Bulk tagging tools */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#BFDBFE]/80 dark:border-[#2C3448]">
        <form onSubmit={handleApplyTag} className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-sm">
          <div className="relative flex-1">
            <Tag
              size={12}
              className="absolute left-2.5 top-2.5 text-[#6B7280] dark:text-[#A1A1AA] pointer-events-none"
            />
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Add tag to selected (e.g. film, VIP)..."
              aria-label="Add tag to selected clients"
              className="w-full rounded-md bg-white dark:bg-[#15151A] border border-[#CBD5E1] dark:border-[#32323B] focus:border-[#2563EB] dark:focus:border-[#60A5FA] pl-7 pr-2.5 py-1.5 text-xs text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] dark:placeholder-[#71717A] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!tagInput.trim()}
            className="rounded-md px-2.5 py-1.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] disabled:opacity-40 text-white dark:text-[#141416] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Apply Tag
          </button>
        </form>

        {!isModelingView ? (
          <button
            type="button"
            onClick={() => onBulkAddTag(selectedIds, MODEL_COUPLE_TAG)}
            className="rounded-md px-2.5 py-1.5 border border-[#BFDBFE] dark:border-[#323A4F] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Sparkles size={12} />
            + Potential Model Couple
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onBulkRemoveTag(selectedIds, MODEL_COUPLE_TAG);
              onClearSelection();
            }}
            className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#DC2626] text-xs font-medium text-[#4B5563] dark:text-[#D4D4D8] hover:text-[#DC2626] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <X size={12} />
            Untag from Modeling List
          </button>
        )}

        {existingTagsOnSelected.length > 0 && (
          <select
            aria-label="Remove existing tag from selected clients"
            value=""
            onChange={(e) => {
              if (e.target.value) {
                onBulkRemoveTag(selectedIds, e.target.value);
              }
            }}
            className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] text-xs text-[#4B5563] dark:text-[#D4D4D8] cursor-pointer max-w-[180px]"
          >
            <option value="">Remove tag...</option>
            {existingTagsOnSelected.map((tag) => (
              <option key={tag} value={tag}>
                − #{tag}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
