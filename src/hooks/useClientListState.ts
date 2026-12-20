import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ClientRecord,
  ClientStatus,
  DateFilterState,
  SearchScope,
  SortField
} from '../types';
import {
  DEFAULT_DATE_FILTER,
  getAvailableYears,
  matchesClientQuery,
  matchesDateFilter,
  sortClients
} from '../utils/clientSearch';
import { getClientPossibleReferral } from '../utils/referralDetector';

interface UseClientListStateOptions {
  clients: ClientRecord[];
  selectedClientId: string;
  isModalOpen: boolean;
  onSelectClient: (id: string) => void;
  onDeleteClient: (id: string) => void;
  detailHeightStorageKey: string;
  filtersExpandedStorageKey: string;
  defaultDetailHeight: number;
  minSavedDetailHeight: number;
  maxSavedDetailHeight: number;
  defaultTableHeight: number;
  initialMobileDetailOpen?: boolean;
}

export function useClientListState({
  clients,
  selectedClientId,
  isModalOpen,
  onSelectClient,
  onDeleteClient,
  detailHeightStorageKey,
  filtersExpandedStorageKey,
  defaultDetailHeight,
  minSavedDetailHeight,
  maxSavedDetailHeight,
  defaultTableHeight,
  initialMobileDetailOpen = false
}: UseClientListStateOptions) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [dateFilter, setDateFilter] = useState<DateFilterState>(DEFAULT_DATE_FILTER);
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [sessionTypeFilter, setSessionTypeFilter] = useState<string>('All');
  const [tagFilter, setTagFilter] = useState<string>('All');
  const [possibleReferralOnly, setPossibleReferralOnly] = useState(false);
  const [sortField, setSortField] = useState<SortField>('dateInquiredDesc');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(initialMobileDetailOpen);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());

  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(filtersExpandedStorageKey);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // Ignore storage error
    }
    return true;
  });

  const [detailHeight, setDetailHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(detailHeightStorageKey));
      if (!isNaN(saved) && saved >= minSavedDetailHeight && saved <= maxSavedDetailHeight) {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return defaultDetailHeight;
  });

  const [tableHeight, setTableHeight] = useState<number>(defaultTableHeight);
  const [hasCustomTableHeight, setHasCustomTableHeight] = useState<boolean>(false);
  const [autoTableHeight, setAutoTableHeight] = useState<number | null>(null);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const dockWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(detailHeightStorageKey, String(detailHeight));
    } catch {
      // Ignore storage error
    }
  }, [detailHeightStorageKey, detailHeight]);

  useEffect(() => {
    try {
      localStorage.setItem(filtersExpandedStorageKey, String(filtersExpanded));
    } catch {
      // Ignore storage error
    }
  }, [filtersExpandedStorageKey, filtersExpanded]);

  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const lastCheckedIdxRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const availableSessionTypes = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      if (c.sessionType) set.add(c.sessionType);
    });
    return Array.from(set).sort();
  }, [clients]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      c.tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [clients]);

  const availableYears = useMemo(
    () => getAvailableYears(clients, dateFilter.field),
    [clients, dateFilter.field]
  );

  const possibleReferralMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const client of clients) {
      const detected = getClientPossibleReferral(client);
      if (detected) map.set(client.id, detected);
    }
    return map;
  }, [clients]);

  const possibleReferralCount = possibleReferralMap.size;

  const baseFilteredClients = useMemo(() => {
    return clients.filter((client) => {
      if (sessionTypeFilter !== 'All' && client.sessionType !== sessionTypeFilter) return false;
      if (tagFilter !== 'All' && !client.tags.includes(tagFilter)) return false;
      if (possibleReferralOnly && !possibleReferralMap.has(client.id)) return false;
      if (!matchesDateFilter(client, dateFilter)) return false;
      return matchesClientQuery(client, searchQuery, searchScope);
    });
  }, [
    clients,
    sessionTypeFilter,
    tagFilter,
    possibleReferralOnly,
    possibleReferralMap,
    dateFilter,
    searchQuery,
    searchScope
  ]);

  const statusCounts = useMemo(() => {
    const counts: Record<'All' | ClientStatus, number> = {
      All: baseFilteredClients.length,
      Inquiry: 0,
      Booked: 0,
      Completed: 0,
      Archived: 0
    };
    for (const client of baseFilteredClients) {
      if (client.status in counts) {
        counts[client.status] += 1;
      }
    }
    return counts;
  }, [baseFilteredClients]);

  const filteredClients = useMemo(() => {
    const filtered =
      statusFilter === 'All'
        ? baseFilteredClients
        : baseFilteredClients.filter((client) => client.status === statusFilter);
    return sortClients(filtered, sortField);
  }, [baseFilteredClients, statusFilter, sortField]);

  const recomputeAutoTableHeight = useCallback(() => {
    if (hasCustomTableHeight || typeof window === 'undefined') return;
    if (window.innerWidth < 768) {
      setAutoTableHeight(null);
      return;
    }
    const tableEl = tableWrapRef.current;
    const dockEl = dockWrapRef.current;
    if (!tableEl || !dockEl) return;

    const tableRect = tableEl.getBoundingClientRect();
    const dockRect = dockEl.getBoundingClientRect();
    if (tableRect.width === 0 || dockRect.height === 0) return;

    const tablePageTop = tableRect.top + window.scrollY;
    const handleHeight = tableEl.nextElementSibling?.getBoundingClientRect().height || 14;
    const bottomChromeReserve = 24;
    const available = Math.floor(
      window.innerHeight - tablePageTop - dockRect.height - handleHeight - bottomChromeReserve
    );
    const nextHeight = Math.max(240, available);
    setAutoTableHeight((prev) => (prev === nextHeight ? prev : nextHeight));
  }, [hasCustomTableHeight]);

  useLayoutEffect(() => {
    recomputeAutoTableHeight();
    if (hasCustomTableHeight) return;

    let rafId = 0;
    const scheduleRecompute = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        recomputeAutoTableHeight();
      });
    };

    window.addEventListener('resize', scheduleRecompute);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleRecompute) : null;
    if (observer && dockWrapRef.current) {
      observer.observe(dockWrapRef.current);
    }

    const styleObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(scheduleRecompute)
        : null;
    if (styleObserver) {
      styleObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style']
      });
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleRecompute);
      observer?.disconnect();
      styleObserver?.disconnect();
    };
  }, [
    recomputeAutoTableHeight,
    hasCustomTableHeight,
    detailHeight,
    filtersExpanded,
    filteredClients.length,
    checkedIds.size,
    selectedClientId
  ]);

  const handleTableResize = useCallback((nextHeight: number) => {
    setHasCustomTableHeight(true);
    setTableHeight(nextHeight);
  }, []);

  const resetTableHeight = useCallback(() => {
    setHasCustomTableHeight(false);
    setTableHeight(defaultTableHeight);
  }, [defaultTableHeight]);

  const activeTableHeight = hasCustomTableHeight
    ? tableHeight
    : (autoTableHeight ?? tableHeight);

  // Prune checked IDs if clients are deleted or untagged externally
  useEffect(() => {
    const validIds = new Set(clients.map((c) => c.id));
    setCheckedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [clients]);

  const checkedClients = useMemo(
    () => clients.filter((c) => checkedIds.has(c.id)),
    [clients, checkedIds]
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
      clients.find((c) => c.id === selectedClientId) ||
      filteredClients[0] ||
      null,
    [clients, selectedClientId, filteredClients]
  );

  const selectedFilteredIndex = useMemo(
    () => (selectedClient ? filteredClients.findIndex((c) => c.id === selectedClient.id) : -1),
    [filteredClients, selectedClient]
  );

  const handleSelectPrevClient = useCallback(() => {
    if (filteredClients.length < 2) return;
    const prevIdx =
      selectedFilteredIndex > 0 ? selectedFilteredIndex - 1 : filteredClients.length - 1;
    const prevClient = filteredClients[prevIdx];
    if (prevClient) onSelectClient(prevClient.id);
  }, [filteredClients, selectedFilteredIndex, onSelectClient]);

  const handleSelectNextClient = useCallback(() => {
    if (filteredClients.length < 2) return;
    const nextIdx =
      selectedFilteredIndex >= 0 && selectedFilteredIndex < filteredClients.length - 1
        ? selectedFilteredIndex + 1
        : 0;
    const nextClient = filteredClients[nextIdx];
    if (nextClient) onSelectClient(nextClient.id);
  }, [filteredClients, selectedFilteredIndex, onSelectClient]);

  useEffect(() => {
    if (mobileDetailOpen && (!selectedClient || clients.length === 0)) {
      setMobileDetailOpen(false);
    }
  }, [mobileDetailOpen, selectedClient, clients.length]);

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
  }, [
    isModalOpen,
    mobileDetailOpen,
    checkedIds.size,
    filteredClients,
    selectedClient,
    onSelectClient,
    onDeleteClient
  ]);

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

  const handleSelectAllVisible = () => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      filteredClients.forEach((c) => next.add(c.id));
      return next;
    });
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

  const handleClearSelection = () => {
    setCheckedIds(new Set());
    lastCheckedIdxRef.current = null;
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setSearchScope('all');
    setDateFilter(DEFAULT_DATE_FILTER);
    setStatusFilter('All');
    setSessionTypeFilter('All');
    setTagFilter('All');
    setPossibleReferralOnly(false);
  };

  return {
    searchQuery,
    setSearchQuery,
    searchScope,
    setSearchScope,
    dateFilter,
    setDateFilter,
    statusFilter,
    setStatusFilter,
    sessionTypeFilter,
    setSessionTypeFilter,
    tagFilter,
    setTagFilter,
    possibleReferralOnly,
    setPossibleReferralOnly,
    possibleReferralCount,
    possibleReferralMap,
    sortField,
    setSortField,
    mobileDetailOpen,
    setMobileDetailOpen,
    checkedIds,
    filtersExpanded,
    setFiltersExpanded,
    detailHeight,
    setDetailHeight,
    tableHeight: activeTableHeight,
    hasCustomTableHeight,
    setTableHeight: handleTableResize,
    resetTableHeight,
    tableWrapRef,
    dockWrapRef,
    rowRefs,
    selectAllRef,
    searchInputRef,
    availableSessionTypes,
    availableTags,
    availableYears,
    statusCounts,
    filteredClients,
    checkedClients,
    allVisibleChecked,
    selectedClient,
    selectedFilteredIndex,
    handleSelectPrevClient,
    handleSelectNextClient,
    handleToggleCheck,
    handleSelectAllVisible,
    handleToggleSelectAllVisible,
    handleClearSelection,
    resetAllFilters
  };
}
