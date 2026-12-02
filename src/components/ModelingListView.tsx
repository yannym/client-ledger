import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClientRecord,
  ClientStatus,
  DateFilterState,
  SearchScope,
  SortField
} from '../types';
import {
  DEFAULT_DATE_FILTER,
  formatDisplayDate,
  getAvailableYears,
  isPotentialModelCouple,
  matchesClientQuery,
  matchesDateFilter,
  MODEL_COUPLE_TAG,
  sortClients
} from '../utils/clientSearch';
import { exportClientsToCSV } from '../utils/honeybookParser';
import { isSafeHttpUrl } from '../utils/galleryPreview';
import ClientDetailPanel from './ClientDetailPanel';
import ResizeHandle from './ResizeHandle';
import BulkActionsBar from './BulkActionsBar';
import SearchFilterDock from './SearchFilterDock';
import {
  X,
  Download,
  MapPin,
  Plus,
  ArrowLeft,
  Sparkles,
  ExternalLink
} from 'lucide-react';

interface ModelingListViewProps {
  clients: ClientRecord[];
  selectedClientId: string;
  isModalOpen?: boolean;
  onSelectClient: (id: string) => void;
  onEditClient: (client: ClientRecord) => void;
  onDeleteClient: (id: string) => void;
  onBulkUpdateStatus: (ids: string[], status: ClientStatus) => void;
  onBulkAddTag: (ids: string[], tag: string) => void;
  onBulkRemoveTag: (ids: string[], tag: string) => void;
  onBulkDeleteClients: (ids: string[]) => void;
  onUpdateClientFields: (id: string, updates: Partial<ClientRecord>) => void;
  onViewOnMap: (client: ClientRecord) => void;
  onNotify?: (message: string) => void;
  onOpenAddModelModal: () => void;
}

const MODEL_DETAIL_HEIGHT_KEY = 'AtelierLedger_ModelDetailHeight_v1';
const MODEL_FILTERS_EXPANDED_KEY = 'AtelierLedger_ModelFiltersExpanded_v1';
const DEFAULT_DETAIL_HEIGHT = 360;

export default function ModelingListView({
  clients,
  selectedClientId,
  isModalOpen = false,
  onSelectClient,
  onEditClient,
  onDeleteClient,
  onBulkUpdateStatus,
  onBulkAddTag,
  onBulkRemoveTag,
  onBulkDeleteClients,
  onUpdateClientFields,
  onViewOnMap,
  onNotify,
  onOpenAddModelModal
}: ModelingListViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [dateFilter, setDateFilter] = useState<DateFilterState>(DEFAULT_DATE_FILTER);
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [sessionTypeFilter, setSessionTypeFilter] = useState<string>('All');
  const [tagFilter, setTagFilter] = useState<string>('All');
  const [sortField, setSortField] = useState<SortField>('dateInquiredDesc');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());

  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(MODEL_FILTERS_EXPANDED_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // Ignore storage error
    }
    return true;
  });

  const [detailHeight, setDetailHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(MODEL_DETAIL_HEIGHT_KEY));
      if (!isNaN(saved) && saved >= 260 && saved <= 640) return saved;
    } catch {
      // Ignore storage error
    }
    return DEFAULT_DETAIL_HEIGHT;
  });

  const [tableHeight, setTableHeight] = useState<number>(400);

  useEffect(() => {
    try {
      localStorage.setItem(MODEL_DETAIL_HEIGHT_KEY, String(detailHeight));
    } catch {
      // Ignore
    }
  }, [detailHeight]);

  useEffect(() => {
    try {
      localStorage.setItem(MODEL_FILTERS_EXPANDED_KEY, String(filtersExpanded));
    } catch {
      // Ignore
    }
  }, [filtersExpanded]);

  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const lastCheckedIdxRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const modelClients = useMemo(
    () => clients.filter((c) => isPotentialModelCouple(c)),
    [clients]
  );

  const nonModelClients = useMemo(
    () =>
      clients
        .filter((c) => !isPotentialModelCouple(c))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [clients]
  );

  const availableSessionTypes = useMemo(() => {
    const set = new Set<string>();
    modelClients.forEach((c) => {
      if (c.sessionType) set.add(c.sessionType);
    });
    return Array.from(set).sort();
  }, [modelClients]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    modelClients.forEach((c) => {
      c.tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [modelClients]);

  const availableYears = useMemo(
    () => getAvailableYears(modelClients, dateFilter.field),
    [modelClients, dateFilter.field]
  );

  const filteredClients = useMemo(() => {
    const filtered = modelClients.filter((client) => {
      if (statusFilter !== 'All' && client.status !== statusFilter) return false;
      if (sessionTypeFilter !== 'All' && client.sessionType !== sessionTypeFilter) return false;
      if (tagFilter !== 'All' && !client.tags.includes(tagFilter)) return false;
      if (!matchesDateFilter(client, dateFilter)) return false;
      return matchesClientQuery(client, searchQuery, searchScope);
    });
    return sortClients(filtered, sortField);
  }, [modelClients, statusFilter, sessionTypeFilter, tagFilter, dateFilter, searchQuery, searchScope, sortField]);

  useEffect(() => {
    const validIds = new Set(modelClients.map((c) => c.id));
    setCheckedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [modelClients]);

  const checkedClients = useMemo(
    () => modelClients.filter((c) => checkedIds.has(c.id)),
    [modelClients, checkedIds]
  );

  const visibleCheckedCount = useMemo(
    () => filteredClients.filter((c) => checkedIds.has(c.id)).length,
    [filteredClients, checkedIds]
  );

  const allVisibleChecked =
    filteredClients.length > 0 && visibleCheckedCount === filteredClients.length;
  const someVisibleChecked =
    visibleCheckedCount > 0 && visibleCheckedCount < filteredClients.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleChecked;
    }
  }, [someVisibleChecked]);

  const selectedClient = useMemo(
    () =>
      filteredClients.find((c) => c.id === selectedClientId) ||
      modelClients.find((c) => c.id === selectedClientId) ||
      filteredClients[0] ||
      null,
    [modelClients, selectedClientId, filteredClients]
  );

  useEffect(() => {
    if (mobileDetailOpen && (!selectedClient || modelClients.length === 0)) {
      setMobileDetailOpen(false);
    }
  }, [mobileDetailOpen, selectedClient, modelClients.length]);

  useEffect(() => {
    if (!selectedClient) return;
    const rowEl = rowRefs.current.get(selectedClient.id);
    if (rowEl) {
      rowEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedClient]);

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

      if (e.key === 'Escape') {
        if (mobileDetailOpen) {
          e.preventDefault();
          setMobileDetailOpen(false);
          return;
        }
        if (!isEditingField && checkedIds.size > 0) {
          e.preventDefault();
          setCheckedIds(new Set());
          lastCheckedIdxRef.current = null;
          return;
        }
      }

      if (e.key === '/' && !isEditingField) {
        e.preventDefault();
        setFiltersExpanded(true);
        window.setTimeout(() => {
          searchInputRef.current?.focus();
        }, 0);
        return;
      }

      const isSeparator = target?.getAttribute('role') === 'separator';
      if (!isEditingField && !isSeparator && filteredClients.length > 0) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const currentIndex = selectedClient
            ? filteredClients.findIndex((c) => c.id === selectedClient.id)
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
            onSelectClient(nextClient.id);
            const rowEl = rowRefs.current.get(nextClient.id);
            if (rowEl && target?.tagName?.toLowerCase() === 'tr') {
              rowEl.focus();
            }
          }
          return;
        }

        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClient) {
          e.preventDefault();
          onDeleteClient(selectedClient.id);
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, mobileDetailOpen, checkedIds.size, filteredClients, selectedClient, onSelectClient, onDeleteClient]);

  const handleToggleCheck = (clientId: string, index: number, shiftKey: boolean) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastCheckedIdxRef.current !== null && filteredClients.length > 0) {
        const start = Math.min(lastCheckedIdxRef.current, index);
        const end = Math.max(lastCheckedIdxRef.current, index);
        const shouldCheck = !prev.has(clientId);
        for (let i = start; i <= end; i += 1) {
          const id = filteredClients[i]?.id;
          if (!id) continue;
          if (shouldCheck) next.add(id);
          else next.delete(id);
        }
      } else {
        if (next.has(clientId)) next.delete(clientId);
        else next.add(clientId);
      }
      return next;
    });
    lastCheckedIdxRef.current = index;
  };

  const handleToggleSelectAllVisible = () => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) {
        filteredClients.forEach((c) => next.delete(c.id));
      } else {
        filteredClients.forEach((c) => next.add(c.id));
      }
      return next;
    });
  };

  const handleTagExistingClient = (clientId: string) => {
    if (!clientId) return;
    const target = clients.find((c) => c.id === clientId);
    if (!target) return;
    if (!isPotentialModelCouple(target)) {
      onUpdateClientFields(target.id, { tags: [...target.tags, MODEL_COUPLE_TAG] });
    }
    onSelectClient(target.id);
  };

  const handleRemoveFromModelingList = (client: ClientRecord) => {
    onUpdateClientFields(client.id, {
      tags: client.tags.filter((t) => t.trim().toLowerCase() !== MODEL_COUPLE_TAG.toLowerCase())
    });
  };

  const handleExportClientsCSV = (listToExport: ClientRecord[]) => {
    const csv = exportClientsToCSV(listToExport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `client-ledger-modeling-list-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setSearchScope('all');
    setDateFilter(DEFAULT_DATE_FILTER);
    setStatusFilter('All');
    setSessionTypeFilter('All');
    setTagFilter('All');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-2 space-y-3 sm:space-y-4">
      {/* Slim Summary & Quick-Tag Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
          <span className="font-display text-sm sm:text-base font-semibold text-[#141416] dark:text-white inline-flex items-center gap-1.5">
            <Sparkles size={14} className="text-[#2563EB] dark:text-[#60A5FA]" />
            Modeling List
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#141416] dark:text-[#E4E4E7]">
            {modelClients.length} Potential Model Couple{modelClients.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {nonModelClients.length > 0 && (
            <select
              aria-label="Tag existing client as Potential Model Couple"
              value=""
              onChange={(e) => handleTagExistingClient(e.target.value)}
              className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-xs text-xs font-medium text-[#141416] dark:text-white cursor-pointer max-w-[210px]"
            >
              <option value="">+ Add Existing Client...</option>
              {nonModelClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.partnerName ? ` & ${c.partnerName}` : ''}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onOpenAddModelModal}
            className="rounded-md px-2.5 py-1.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-xs"
          >
            <Plus size={13} />
            New Couple
          </button>
          <button
            type="button"
            onClick={() => handleExportClientsCSV(filteredClients)}
            className="rounded-md px-2.5 py-1.5 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:bg-[#F3F4F6] dark:hover:bg-[#1E1E24] text-xs font-medium text-[#374151] dark:text-[#E4E4E7] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
          >
            <Download size={13} />
            Export
          </button>
        </div>
      </div>

      {/* Desktop Top Details & Future Shoot Planner Card (>= md) */}
      {modelClients.length > 0 && (
        <div className="hidden md:block">
          <ClientDetailPanel
            client={selectedClient}
            onEdit={onEditClient}
            onDelete={onDeleteClient}
            onViewOnMap={onViewOnMap}
            onUpdateClientFields={onUpdateClientFields}
            onNotify={onNotify}
            isModelingView={true}
            heightPx={detailHeight}
          />
          <ResizeHandle
            direction="horizontal"
            value={detailHeight}
            min={260}
            max={680}
            onChange={setDetailHeight}
            onReset={() => setDetailHeight(DEFAULT_DETAIL_HEIGHT)}
            label="Resize modeling couple card height"
          />
        </div>
      )}

      {/* Bulk Selection Action Toolbar */}
      <BulkActionsBar
        selectedClients={checkedClients}
        visibleCount={filteredClients.length}
        isModelingView={true}
        onSelectAllVisible={() => {
          setCheckedIds((prev) => {
            const next = new Set(prev);
            filteredClients.forEach((c) => next.add(c.id));
            return next;
          });
        }}
        onClearSelection={() => {
          setCheckedIds(new Set());
          lastCheckedIdxRef.current = null;
        }}
        onBulkUpdateStatus={onBulkUpdateStatus}
        onBulkAddTag={onBulkAddTag}
        onBulkRemoveTag={onBulkRemoveTag}
        onBulkExport={handleExportClientsCSV}
        onBulkDelete={onBulkDeleteClients}
      />

      {/* Modeling Couple List */}
      {modelClients.length === 0 ? (
        <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.07)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] py-14 px-6 text-center space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#141416] dark:text-white">
            No Couples Tagged &ldquo;Potential Model Couple&rdquo; Yet
          </h3>
          <p className="text-sm text-[#6B7280] dark:text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
            Tag any client in your Directory with <span className="font-semibold text-[#141416] dark:text-white">Potential Model Couple</span> (or pick an existing client above) to plan future editorial shoots, locations, and pricing here.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenAddModelModal}
              className="w-full sm:w-auto rounded-md px-5 py-2.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              Add Model Couple
            </button>
          </div>
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.07)] p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-[#141416] dark:text-white">
            No matching model couples
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-2 rounded-md px-4 py-2 border border-[#CBD5E1] dark:border-[#32323B] hover:border-[#2563EB] text-xs font-medium text-[#141416] dark:text-white transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          {/* Mobile List-First Cards (< md) */}
          <div className="md:hidden space-y-2.5 pb-2">
            {filteredClients.length > 1 && (
              <div className="flex items-center justify-between px-1 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allVisibleChecked}
                    onChange={handleToggleSelectAllVisible}
                    className="w-4 h-4 rounded border-[#CBD5E1] dark:border-[#3F3F46] accent-[#2563EB] cursor-pointer"
                  />
                  <span>Select all visible ({filteredClients.length})</span>
                </label>
              </div>
            )}
            {filteredClients.map((client, idx) => {
              const isSelected = selectedClient?.id === client.id;
              const isChecked = checkedIds.has(client.id);
              const hasCover = isSafeHttpUrl(client.pastShootCoverUrl);
              return (
                <div
                  key={client.id}
                  onClick={() => {
                    onSelectClient(client.id);
                    setMobileDetailOpen(true);
                  }}
                  className={`rounded-lg border p-3.5 transition-colors cursor-pointer shadow-[0_2px_10px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.4)] ${
                    isChecked
                      ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#EFF6FF]/85 dark:bg-[#1C2336]'
                      : isSelected
                        ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#EFF6FF]/60 dark:bg-[#1A1D28]'
                        : 'border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className="pt-0.5 pr-0.5 flex items-center cursor-pointer shrink-0"
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${client.name}`}
                          checked={isChecked}
                          onChange={(e) =>
                            handleToggleCheck(
                              client.id,
                              idx,
                              (e.nativeEvent as MouseEvent).shiftKey
                            )
                          }
                          className="w-4 h-4 rounded border-[#CBD5E1] dark:border-[#3F3F46] accent-[#2563EB] cursor-pointer"
                        />
                      </label>
                      {hasCover && (
                        <img
                          src={client.pastShootCoverUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="w-11 h-11 rounded-md object-cover border border-[#CBD5E1] dark:border-[#32323B] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-display text-[15px] font-semibold text-[#141416] dark:text-white leading-snug">
                          {client.name}
                          {client.partnerName && (
                            <span className="font-normal text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                              {' '}
                              &amp; {client.partnerName}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#2563EB] dark:text-[#60A5FA] font-medium mt-0.5 truncate">
                          {client.modelingConcept || 'Tap to add future shoot concept'}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 font-mono">
                          <span>{client.modelingPricing || 'Pricing TBD'}</span>
                          {(client.modelingLocation || client.location) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{client.modelingLocation || client.location}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${client.name} from Modeling List`}
                      title="Remove Potential Model Couple tag"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveFromModelingList(client);
                      }}
                      className="w-8 h-8 -mr-1 -mt-1 inline-flex items-center justify-center rounded-md text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] dark:hover:bg-[#DC2626]/15 transition-colors cursor-pointer shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop & Tablet Table View (>= md) */}
          <div className="hidden md:block pb-2">
            <div
              style={{ '--table-h': `${tableHeight}px` } as React.CSSProperties}
              className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)] overflow-hidden flex flex-col lg:h-[var(--table-h)]"
            >
              <div className="overflow-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-[#CBD5E1] dark:border-[#32323B] bg-[#FAFAFB] dark:bg-[#191920] text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                      <th className="py-3 pl-3.5 pr-1 w-9">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          aria-label="Select all visible model couples"
                          checked={allVisibleChecked}
                          onChange={handleToggleSelectAllVisible}
                          className="w-4 h-4 rounded border-[#CBD5E1] dark:border-[#3F3F46] accent-[#2563EB] cursor-pointer align-middle"
                        />
                      </th>
                      <th className="py-3 px-4">Couple &amp; Contact</th>
                      <th className="py-3 px-4">Future Shoot Concept</th>
                      <th className="py-3 px-4">Planned Location</th>
                      <th className="py-3 px-4">Pricing / Terms</th>
                      <th className="py-3 px-4 text-right">Past Shoot &amp; Dates</th>
                      <th className="py-3 px-3 text-right w-12" aria-label="Untag" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26262E]">
                    {filteredClients.map((client, idx) => {
                      const isSelected = selectedClient?.id === client.id;
                      const isChecked = checkedIds.has(client.id);
                      const hasCover = isSafeHttpUrl(client.pastShootCoverUrl);

                      return (
                        <tr
                          key={client.id}
                          ref={(el) => {
                            if (el) rowRefs.current.set(client.id, el);
                            else rowRefs.current.delete(client.id);
                          }}
                          tabIndex={0}
                          aria-selected={isSelected}
                          onClick={() => onSelectClient(client.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              onSelectClient(client.id);
                              onEditClient(client);
                            } else if (e.key === ' ') {
                              e.preventDefault();
                              onSelectClient(client.id);
                            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                              e.preventDefault();
                              e.stopPropagation();
                              onDeleteClient(client.id);
                            }
                          }}
                          className={`cursor-pointer transition-colors ${
                            isChecked
                              ? 'bg-[#DBEAFE]/70 dark:bg-[#1E2942]'
                              : isSelected
                                ? 'bg-[#EFF6FF] dark:bg-[#1E2232]'
                                : 'hover:bg-[#F9FAFB] dark:hover:bg-[#1B1B22]'
                          }`}
                        >
                          <td
                            className="py-3 pl-3.5 pr-1 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Select ${client.name}`}
                              checked={isChecked}
                              onChange={(e) =>
                                handleToggleCheck(
                                  client.id,
                                  idx,
                                  (e.nativeEvent as MouseEvent).shiftKey
                                )
                              }
                              className="w-4 h-4 mt-0.5 rounded border-[#CBD5E1] dark:border-[#3F3F46] accent-[#2563EB] cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-4 align-top">
                            <div className="flex items-center gap-2.5">
                              {hasCover && (
                                <img
                                  src={client.pastShootCoverUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                  className="w-9 h-9 rounded-md object-cover border border-[#CBD5E1] dark:border-[#32323B] shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="font-display text-sm font-semibold text-[#141416] dark:text-white leading-snug">
                                  {client.name}
                                  {client.partnerName && (
                                    <span className="font-normal text-[#6B7280] dark:text-[#A1A1AA]">
                                      {' '}
                                      &amp; {client.partnerName}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-mono text-[#2563EB] dark:text-[#60A5FA] mt-0.5">
                                  {client.instagram || client.phone || client.email || '—'}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top max-w-[230px]">
                            <div className="text-xs font-medium text-[#141416] dark:text-[#F4F4F5] truncate">
                              {client.modelingConcept || (
                                <span className="text-[#9CA3AF] dark:text-[#52525B] italic">No concept set</span>
                              )}
                            </div>
                            {client.modelingNotes && (
                              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate mt-0.5">
                                {client.modelingNotes}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="text-xs text-[#374151] dark:text-[#E4E4E7] flex items-center gap-1.5 max-w-[190px]">
                              <MapPin size={11} className="text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                              <span className="truncate">
                                {client.modelingLocation || client.location || 'TBD'}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top">
                            <span className="text-xs font-mono tabular-nums text-[#141416] dark:text-[#F4F4F5]">
                              {client.modelingPricing || (
                                <span className="text-[#9CA3AF] dark:text-[#52525B]">TBD</span>
                              )}
                            </span>
                          </td>

                          <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                            <div className="text-xs">
                              {client.pastShootUrl && isSafeHttpUrl(client.pastShootUrl) ? (
                                <a
                                  href={client.pastShootUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 font-medium"
                                >
                                  Past Gallery
                                  <ExternalLink size={10} />
                                </a>
                              ) : (
                                <span className="text-[#9CA3AF] dark:text-[#52525B]">No link</span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                              {formatDisplayDate(client.dateInquired)}
                            </div>
                          </td>

                          <td className="py-3 px-3 align-middle text-right">
                            <button
                              type="button"
                              aria-label={`Remove ${client.name} from Modeling List`}
                              title="Remove from Modeling List"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFromModelingList(client);
                              }}
                              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] dark:hover:text-[#F87171] dark:hover:bg-[#DC2626]/15 transition-colors cursor-pointer"
                            >
                              <X size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <ResizeHandle
              direction="horizontal"
              value={tableHeight}
              min={240}
              max={860}
              onChange={setTableHeight}
              onReset={() => setTableHeight(400)}
              label="Resize modeling table height"
            />
          </div>
        </>
      )}

      {/* Sticky Bottom Search & Filter Dock with Hide/Show Arrow */}
      <SearchFilterDock
        filteredCount={filteredClients.length}
        totalCount={modelClients.length}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        searchScope={searchScope}
        onSearchScopeChange={setSearchScope}
        dateFilter={dateFilter}
        onDateFilterChange={setDateFilter}
        availableYears={availableYears}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        sessionTypeFilter={sessionTypeFilter}
        onSessionTypeFilterChange={setSessionTypeFilter}
        availableSessionTypes={availableSessionTypes}
        tagFilter={tagFilter}
        onTagFilterChange={setTagFilter}
        availableTags={availableTags}
        sortField={sortField}
        onSortFieldChange={setSortField}
        filtersExpanded={filtersExpanded}
        onToggleFiltersExpanded={() => setFiltersExpanded((prev) => !prev)}
        onExpandFilters={() => setFiltersExpanded(true)}
        onResetAllFilters={resetAllFilters}
        searchInputRef={searchInputRef}
      />

      {/* Mobile Full Modeling Detail Sheet Overlay (< md) */}
      {mobileDetailOpen && selectedClient && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modeling couple details"
          className="fixed inset-0 z-40 md:hidden bg-[#EFF1F4] dark:bg-[#09090C] flex flex-col overflow-y-auto"
        >
          <div className="sticky top-0 z-10 px-4 py-3 bg-white dark:bg-[#15151A] border-b border-[#CBD5E1] dark:border-[#32323B] shadow-xs flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141416] dark:text-white cursor-pointer"
            >
              <ArrowLeft size={15} />
              Back to Modeling List
            </button>
            <button
              type="button"
              aria-label="Close modeling details"
              onClick={() => setMobileDetailOpen(false)}
              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#141416] dark:hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
          <div className="p-3 pb-8">
            <ClientDetailPanel
              client={selectedClient}
              onEdit={onEditClient}
              onDelete={onDeleteClient}
              onViewOnMap={(c) => {
                setMobileDetailOpen(false);
                onViewOnMap(c);
              }}
              onUpdateClientFields={onUpdateClientFields}
              onNotify={onNotify}
              isModelingView={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}
