import React, { useMemo, useRef } from 'react';
import {
  ClientStatus,
  DateFieldTarget,
  DateFilterState,
  DateRangePreset,
  SearchScope,
  SortField
} from '../types';
import {
  describeDateFilter,
  isDateFilterActive,
  SEARCH_SCOPE_OPTIONS
} from '../utils/clientSearch';
import { Search, X, ChevronDown, ChevronUp, Calendar, UserCheck } from 'lucide-react';

interface SearchFilterDockProps {
  filteredCount: number;
  totalCount: number;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  searchScope: SearchScope;
  onSearchScopeChange: (scope: SearchScope) => void;
  dateFilter: DateFilterState;
  onDateFilterChange: (next: DateFilterState) => void;
  availableYears: string[];
  statusFilter: 'All' | ClientStatus;
  onStatusFilterChange: (status: 'All' | ClientStatus) => void;
  statusCounts?: Record<'All' | ClientStatus, number>;
  sessionTypeFilter: string;
  onSessionTypeFilterChange: (type: string) => void;
  availableSessionTypes: string[];
  tagFilter?: string;
  onTagFilterChange?: (tag: string) => void;
  availableTags?: string[];
  possibleReferralOnly?: boolean;
  onPossibleReferralOnlyChange?: (value: boolean) => void;
  possibleReferralCount?: number;
  sortField: SortField;
  onSortFieldChange: (sort: SortField) => void;
  filtersExpanded: boolean;
  onToggleFiltersExpanded: () => void;
  onExpandFilters: () => void;
  onResetAllFilters: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  dockRef?: React.RefObject<HTMLDivElement | null>;
  showLocationSort?: boolean;
}

const STATUS_TABS: Array<'All' | ClientStatus> = ['All', 'Inquiry', 'Booked', 'Completed', 'Archived'];

export default function SearchFilterDock({
  filteredCount,
  totalCount,
  searchQuery,
  onSearchQueryChange,
  searchScope,
  onSearchScopeChange,
  dateFilter,
  onDateFilterChange,
  availableYears,
  statusFilter,
  onStatusFilterChange,
  statusCounts,
  sessionTypeFilter,
  onSessionTypeFilterChange,
  availableSessionTypes,
  tagFilter = 'All',
  onTagFilterChange,
  availableTags = [],
  possibleReferralOnly = false,
  onPossibleReferralOnlyChange,
  possibleReferralCount = 0,
  sortField,
  onSortFieldChange,
  filtersExpanded,
  onToggleFiltersExpanded,
  onExpandFilters,
  onResetAllFilters,
  searchInputRef,
  dockRef,
  showLocationSort = true
}: SearchFilterDockProps) {
  const statusTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const scopeOption = useMemo(
    () => SEARCH_SCOPE_OPTIONS.find((opt) => opt.value === searchScope) || SEARCH_SCOPE_OPTIONS[0],
    [searchScope]
  );

  const dateYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const defaults = [String(currentYear), String(currentYear - 1), String(currentYear - 2)];
    const merged = new Set<string>([...availableYears, ...defaults]);
    return Array.from(merged).sort((a, b) => b.localeCompare(a));
  }, [availableYears]);

  const dateActive = isDateFilterActive(dateFilter);
  const dateLabel = describeDateFilter(dateFilter);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    searchScope !== 'all' ||
    dateFilter.preset !== 'all' ||
    statusFilter !== 'All' ||
    sessionTypeFilter !== 'All' ||
    tagFilter !== 'All' ||
    possibleReferralOnly;

  const needsCustomDateInputs =
    dateFilter.preset === 'older_than' ||
    dateFilter.preset === 'newer_than' ||
    dateFilter.preset === 'custom_range';

  const handleStatusTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % STATUS_TABS.length;
      onStatusFilterChange(STATUS_TABS[next]);
      statusTabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (idx - 1 + STATUS_TABS.length) % STATUS_TABS.length;
      onStatusFilterChange(STATUS_TABS[prev]);
      statusTabRefs.current[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      onStatusFilterChange(STATUS_TABS[0]);
      statusTabRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = STATUS_TABS.length - 1;
      onStatusFilterChange(STATUS_TABS[last]);
      statusTabRefs.current[last]?.focus();
    }
  };

  const controlClass =
    'rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] dark:focus:border-[#60A5FA] px-2.5 py-2 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none cursor-pointer truncate';

  return (
    <div ref={dockRef} className="mt-auto sticky bottom-0 z-30 shrink-0 -mx-3 sm:mx-0">
      <div className="sm:rounded-t-lg border-t sm:border border-b-0 border-[#CBD5E1] dark:border-[#32323B] bg-white/95 dark:bg-[#15151A]/95 backdrop-blur-md shadow-[0_-6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.5)]">
        {/* Always-visible slim handle bar */}
        <div className="px-3.5 sm:px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 text-xs overflow-x-auto">
            <span className="font-mono tabular-nums font-medium text-[#141416] dark:text-white shrink-0">
              {filteredCount} of {totalCount}
            </span>
            {statusFilter !== 'All' && (
              <span className="text-[#2563EB] dark:text-[#60A5FA] font-medium shrink-0">
                · {statusFilter}
              </span>
            )}
            {dateActive && dateLabel && (
              <span className="text-[#2563EB] dark:text-[#60A5FA] font-medium shrink-0">
                · {dateLabel}
              </span>
            )}
            {possibleReferralOnly && (
              <span className="text-[#2563EB] dark:text-[#60A5FA] font-medium shrink-0">
                · Possible Referral
              </span>
            )}
            {searchQuery && (
              <span className="text-[#6B7280] dark:text-[#A1A1AA] truncate max-w-[160px] sm:max-w-[260px]">
                · {searchScope !== 'all' ? `${scopeOption.label}: ` : ''}&ldquo;{searchQuery}&rdquo;
              </span>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetAllFilters}
                className="text-[11px] font-medium text-[#DC2626] dark:text-[#F87171] hover:underline cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!filtersExpanded && (
              <button
                type="button"
                onClick={() => {
                  onExpandFilters();
                  window.setTimeout(() => searchInputRef.current?.focus(), 0);
                }}
                className="rounded-md px-2.5 py-1 bg-[#F3F4F6] dark:bg-[#1E1E24] hover:bg-[#E5E7EB]/80 dark:hover:bg-[#27272A] border border-[#D1D5DB] dark:border-[#32323B] text-xs font-medium text-[#141416] dark:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Search size={12} />
                Search &amp; Filter
              </button>
            )}
            <button
              type="button"
              aria-expanded={filtersExpanded}
              aria-label={filtersExpanded ? 'Hide search and filters' : 'Show search and filters'}
              title={filtersExpanded ? 'Hide search and filters' : 'Show search and filters'}
              onClick={onToggleFiltersExpanded}
              className="w-8 h-7 rounded-md border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:bg-[#F3F4F6] dark:hover:bg-[#27272A] text-[#374151] dark:text-[#D4D4D8] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {filtersExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            </button>
          </div>
        </div>

        {/* Expandable Search & Filters Body */}
        {filtersExpanded && (
          <div className="px-3.5 sm:px-4 pb-3 pt-1.5 border-t border-[#E2E8F0] dark:border-[#2C2C35] space-y-2">
            {/* Row 1: Search Field Scope + Search Query + Session/Tag/Sort */}
            <div className="flex flex-col lg:flex-row gap-2 items-stretch lg:items-center">
              <div className="flex flex-1 min-w-0 rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#F3F4F6] dark:bg-[#1E1E24] focus-within:border-[#2563EB] dark:focus-within:border-[#60A5FA] focus-within:bg-white dark:focus-within:bg-[#141418] transition-colors overflow-hidden">
                <select
                  aria-label="Choose field to search"
                  value={searchScope}
                  onChange={(e) => onSearchScopeChange(e.target.value as SearchScope)}
                  className="bg-[#E5E7EB]/60 dark:bg-[#27272F] border-r border-[#E2E8F0] dark:border-[#32323B] px-2.5 py-2 text-xs font-medium text-[#141416] dark:text-white focus:outline-none cursor-pointer shrink-0 max-w-[130px] sm:max-w-[155px]"
                >
                  {SEARCH_SCOPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1 min-w-0">
                  <Search
                    size={14}
                    className="absolute left-2.5 top-2.5 text-[#6B7280] dark:text-[#A1A1AA] pointer-events-none"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    placeholder={scopeOption.placeholder}
                    className="w-full bg-transparent pl-8 pr-8 py-2 text-xs sm:text-sm text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] dark:placeholder-[#71717A] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchQueryChange('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-2 text-[#6B7280] hover:text-[#141416] dark:hover:text-white cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <select
                  aria-label="Filter by session type"
                  value={sessionTypeFilter}
                  onChange={(e) => onSessionTypeFilterChange(e.target.value)}
                  className={`${controlClass} flex-1 sm:flex-initial min-w-[96px]`}
                >
                  <option value="All">All Types</option>
                  {availableSessionTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>

                {onTagFilterChange && (
                  <select
                    aria-label="Filter by tag"
                    value={tagFilter}
                    onChange={(e) => onTagFilterChange(e.target.value)}
                    className={`${controlClass} flex-1 sm:flex-initial min-w-[96px]`}
                  >
                    <option value="All">All Tags</option>
                    {availableTags.map((tag) => (
                      <option key={tag} value={tag}>
                        #{tag}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Sort clients"
                  value={sortField}
                  onChange={(e) => onSortFieldChange(e.target.value as SortField)}
                  className={`${controlClass} flex-1 sm:flex-initial min-w-[96px]`}
                >
                  <option value="dateInquiredDesc">Newest</option>
                  <option value="dateInquiredAsc">Oldest</option>
                  <option value="nameAsc">Name (A–Z)</option>
                  <option value="sessionTypeAsc">Type</option>
                  {showLocationSort && <option value="locationAsc">Location</option>}
                </select>
              </div>
            </div>

            {/* Row 2: Date Range Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] mr-0.5">
                <Calendar size={12} className="text-[#2563EB] dark:text-[#60A5FA]" />
                <span className="hidden sm:inline">Date:</span>
              </div>

              <select
                aria-label="Date field to filter"
                value={dateFilter.field}
                onChange={(e) =>
                  onDateFilterChange({
                    ...dateFilter,
                    field: e.target.value as DateFieldTarget
                  })
                }
                className="rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] px-2 py-1.5 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none cursor-pointer"
              >
                <option value="dateInquired">Inquired Date</option>
                <option value="sessionDate">Session Date</option>
              </select>

              <select
                aria-label="Date range preset"
                value={dateFilter.preset}
                onChange={(e) => {
                  const preset = e.target.value as DateRangePreset;
                  onDateFilterChange({
                    ...dateFilter,
                    preset
                  });
                }}
                className="rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] px-2.5 py-1.5 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none cursor-pointer"
              >
                <option value="all">Any Date</option>
                <option value="past_week">Past 7 Days</option>
                <option value="past_month">Past 30 Days</option>
                <option value="past_3_months">Past 3 Months</option>
                <option value="past_6_months">Past 6 Months</option>
                <option value="past_year">Past 12 Months</option>
                <optgroup label="Specific Year">
                  {dateYears.map((yr) => (
                    <option key={yr} value={`year:${yr}`}>
                      {yr} Only
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Custom">
                  <option value="older_than">Older Than Date...</option>
                  <option value="newer_than">After Date...</option>
                  <option value="custom_range">Custom Date Range...</option>
                </optgroup>
              </select>

              {needsCustomDateInputs && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(dateFilter.preset === 'newer_than' || dateFilter.preset === 'custom_range') && (
                    <label className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                      <span>{dateFilter.preset === 'newer_than' ? 'On/After' : 'From'}</span>
                      <input
                        type="date"
                        aria-label="Start date filter"
                        value={dateFilter.startDate}
                        onChange={(e) =>
                          onDateFilterChange({ ...dateFilter, startDate: e.target.value })
                        }
                        className="rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] px-2 py-1 text-xs font-mono text-[#141416] dark:text-[#F4F4F5] focus:outline-none"
                      />
                    </label>
                  )}

                  {(dateFilter.preset === 'older_than' || dateFilter.preset === 'custom_range') && (
                    <label className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                      <span>{dateFilter.preset === 'older_than' ? 'Before' : 'To'}</span>
                      <input
                        type="date"
                        aria-label="End date filter"
                        value={dateFilter.endDate}
                        onChange={(e) =>
                          onDateFilterChange({ ...dateFilter, endDate: e.target.value })
                        }
                        className="rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] px-2 py-1 text-xs font-mono text-[#141416] dark:text-[#F4F4F5] focus:outline-none"
                      />
                    </label>
                  )}
                </div>
              )}

              {dateFilter.preset !== 'all' && (
                <button
                  type="button"
                  onClick={() =>
                    onDateFilterChange({
                      ...dateFilter,
                      preset: 'all',
                      startDate: '',
                      endDate: ''
                    })
                  }
                  className="text-[11px] text-[#6B7280] hover:text-[#DC2626] dark:text-[#A1A1AA] dark:hover:text-[#F87171] px-1.5 py-1 cursor-pointer"
                  title="Reset date filter"
                >
                  Reset Date
                </button>
              )}

              {onPossibleReferralOnlyChange && (
                <button
                  type="button"
                  aria-pressed={possibleReferralOnly}
                  onClick={() => onPossibleReferralOnlyChange(!possibleReferralOnly)}
                  title="Filter inquiries where a possible referral name is mentioned"
                  className={`sm:ml-auto rounded-md px-2.5 py-1.5 border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    possibleReferralOnly
                      ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA]'
                      : 'border-[#E2E8F0] dark:border-[#2C2C35] bg-[#F3F4F6] dark:bg-[#1E1E24] text-[#374151] dark:text-[#D4D4D8] hover:border-[#2563EB] dark:hover:border-[#60A5FA]'
                  }`}
                >
                  <UserCheck
                    size={12}
                    className={
                      possibleReferralOnly
                        ? 'text-[#2563EB] dark:text-[#60A5FA]'
                        : 'text-[#6B7280] dark:text-[#A1A1AA]'
                    }
                  />
                  <span>Possible Referral</span>
                  {possibleReferralCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] opacity-80">
                      ({possibleReferralCount})
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Row 3: Status Tabs + Keyboard Shortcut Hint */}
            <div className="flex items-center justify-between gap-3 pt-0.5">
              <div
                role="tablist"
                aria-label="Client status filter"
                className="flex items-center gap-4 sm:gap-5 overflow-x-auto"
              >
                {STATUS_TABS.map((tab, idx) => {
                  const active = statusFilter === tab;
                  const count = statusCounts?.[tab];
                  return (
                    <button
                      key={tab}
                      ref={(el) => {
                        statusTabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onStatusFilterChange(tab)}
                      onKeyDown={(e) => handleStatusTabKeyDown(e, idx)}
                      className={`pb-1 pt-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 inline-flex items-center gap-1.5 ${
                        active
                          ? 'text-[#141416] dark:text-white border-[#2563EB] dark:border-[#60A5FA]'
                          : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white border-transparent'
                      }`}
                    >
                      <span>{tab}</span>
                      {typeof count === 'number' && (
                        <span
                          className={`font-mono tabular-nums text-[10px] ${
                            active
                              ? 'text-[#2563EB] dark:text-[#60A5FA]'
                              : 'text-[#9CA3AF] dark:text-[#71717A]'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <span className="hidden lg:inline text-[11px] font-mono text-[#9CA3AF] dark:text-[#71717A] shrink-0">
                / Search · Shift+Click Range · ↑/↓ Select · Enter Edit · Del Remove
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
