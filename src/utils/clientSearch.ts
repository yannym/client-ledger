import {
  ClientRecord,
  DateFieldTarget,
  DateFilterState,
  SearchScope,
  SortField
} from '../types';

export const MODEL_COUPLE_TAG = 'Potential Model Couple';

export const DEFAULT_DATE_FILTER: DateFilterState = {
  field: 'dateInquired',
  preset: 'all',
  startDate: '',
  endDate: ''
};

export const SEARCH_SCOPE_OPTIONS: Array<{
  value: SearchScope;
  label: string;
  placeholder: string;
}> = [
  {
    value: 'all',
    label: 'All Fields',
    placeholder: 'Search name, email, phone, venue, notes, @ig, tags...'
  },
  {
    value: 'email',
    label: 'Email Only',
    placeholder: 'Search email addresses only (e.g. gmail.com)...'
  },
  {
    value: 'phone',
    label: 'Phone Only',
    placeholder: 'Search phone numbers only (e.g. 415 or 555-0192)...'
  },
  {
    value: 'location',
    label: 'Venue / Location',
    placeholder: 'Search venue, city, or location names only...'
  },
  {
    value: 'notes',
    label: 'Inquiry Notes',
    placeholder: 'Search inside inquiry messages & shoot notes only...'
  },
  {
    value: 'name',
    label: 'Name / Partner',
    placeholder: 'Search client or partner names only...'
  },
  {
    value: 'tags',
    label: 'Tags Only',
    placeholder: 'Search client tags only (e.g. super-8, film)...'
  },
  {
    value: 'instagram',
    label: 'Instagram Only',
    placeholder: 'Search Instagram handles only...'
  }
];

export function isPotentialModelCouple(client: ClientRecord): boolean {
  return client.tags.some((t) => t.trim().toLowerCase() === MODEL_COUPLE_TAG.toLowerCase());
}

export function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
  }
  const d = new Date(isoDate);
  if (!isNaN(d.getTime())) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  return isoDate;
}

export function toIsoDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeIsoDate(value?: string): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const isoPrefix = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoPrefix) {
    return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;
  }
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    return `${slashMatch[3]}-${slashMatch[1].padStart(2, '0')}-${slashMatch[2].padStart(2, '0')}`;
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return toIsoDateString(parsed);
  }
  return '';
}

export function getAvailableYears(
  clients: ClientRecord[],
  field: DateFieldTarget
): string[] {
  const years = new Set<string>();
  for (const client of clients) {
    const raw = field === 'sessionDate' ? client.sessionDate : client.dateInquired;
    const normalized = normalizeIsoDate(raw);
    if (normalized && /^\d{4}-/.test(normalized)) {
      years.add(normalized.slice(0, 4));
    }
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function isDateFilterActive(filter: DateFilterState): boolean {
  if (filter.preset === 'all') return false;
  if (filter.preset === 'older_than') return Boolean(filter.endDate);
  if (filter.preset === 'newer_than') return Boolean(filter.startDate);
  if (filter.preset === 'custom_range') return Boolean(filter.startDate || filter.endDate);
  return true;
}

export function describeDateFilter(filter: DateFilterState): string {
  const prefix = filter.field === 'sessionDate' ? 'Session' : 'Inquired';
  if (filter.preset === 'all') return '';
  if (filter.preset === 'past_week') return `${prefix}: Past 7d`;
  if (filter.preset === 'past_month') return `${prefix}: Past 30d`;
  if (filter.preset === 'past_3_months') return `${prefix}: Past 3mo`;
  if (filter.preset === 'past_6_months') return `${prefix}: Past 6mo`;
  if (filter.preset === 'past_year') return `${prefix}: Past 12mo`;
  if (filter.preset.startsWith('year:')) {
    return `${prefix}: ${filter.preset.slice(5)}`;
  }
  if (filter.preset === 'older_than') {
    return filter.endDate ? `${prefix} < ${formatDisplayDate(filter.endDate)}` : `${prefix}: Older than...`;
  }
  if (filter.preset === 'newer_than') {
    return filter.startDate ? `${prefix} ≥ ${formatDisplayDate(filter.startDate)}` : `${prefix}: After...`;
  }
  if (filter.preset === 'custom_range') {
    if (filter.startDate && filter.endDate) {
      return `${prefix}: ${formatDisplayDate(filter.startDate)} – ${formatDisplayDate(filter.endDate)}`;
    }
    if (filter.startDate) return `${prefix} ≥ ${formatDisplayDate(filter.startDate)}`;
    if (filter.endDate) return `${prefix} ≤ ${formatDisplayDate(filter.endDate)}`;
    return `${prefix}: Custom`;
  }
  return '';
}

export function matchesDateFilter(
  client: ClientRecord,
  filter: DateFilterState,
  referenceDate: Date = new Date()
): boolean {
  if (filter.preset === 'all') return true;

  const rawDate = filter.field === 'sessionDate' ? client.sessionDate : client.dateInquired;
  const dateStr = normalizeIsoDate(rawDate);
  if (!dateStr) return false;

  if (filter.preset.startsWith('year:')) {
    const year = filter.preset.slice(5);
    return dateStr.startsWith(`${year}-`);
  }

  if (filter.preset === 'older_than') {
    if (!filter.endDate) return true;
    return dateStr < filter.endDate;
  }

  if (filter.preset === 'newer_than') {
    if (!filter.startDate) return true;
    return dateStr >= filter.startDate;
  }

  if (filter.preset === 'custom_range') {
    if (filter.startDate && dateStr < filter.startDate) return false;
    if (filter.endDate && dateStr > filter.endDate) return false;
    return true;
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const cutoff = new Date(today);

  switch (filter.preset) {
    case 'past_week':
      cutoff.setDate(cutoff.getDate() - 7);
      break;
    case 'past_month':
      cutoff.setDate(cutoff.getDate() - 30);
      break;
    case 'past_3_months':
      cutoff.setMonth(cutoff.getMonth() - 3);
      break;
    case 'past_6_months':
      cutoff.setMonth(cutoff.getMonth() - 6);
      break;
    case 'past_year':
      cutoff.setFullYear(cutoff.getFullYear() - 1);
      break;
    default:
      return true;
  }

  const cutoffStr = toIsoDateString(cutoff);
  const todayStr = toIsoDateString(today);
  return dateStr >= cutoffStr && dateStr <= todayStr;
}

export function matchesClientQuery(
  client: ClientRecord,
  rawQuery: string,
  scope: SearchScope = 'all'
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  const phoneDigits = client.phone.replace(/\D/g, '');
  const igNoAt = client.instagram.replace(/^@/, '').toLowerCase();

  if (scope === 'email') {
    const target = client.email.toLowerCase();
    return tokens.every((token) => target.includes(token));
  }

  if (scope === 'phone') {
    const rawPhone = client.phone.toLowerCase();
    return tokens.every((token) => {
      const tokenDigits = token.replace(/\D/g, '');
      if (tokenDigits.length >= 2) {
        return phoneDigits.includes(tokenDigits) || rawPhone.includes(token);
      }
      return rawPhone.includes(token);
    });
  }

  if (scope === 'location') {
    const target = [client.location, client.modelingLocation || ''].join(' ').toLowerCase();
    return tokens.every((token) => target.includes(token));
  }

  if (scope === 'notes') {
    const target = [client.notes, client.whatStoodOut || '', client.modelingNotes || '']
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => target.includes(token));
  }

  if (scope === 'name') {
    const target = [client.name, client.partnerName || ''].join(' ').toLowerCase();
    return tokens.every((token) => target.includes(token));
  }

  if (scope === 'tags') {
    const target = client.tags.join(' ').toLowerCase();
    return tokens.every((token) => {
      const cleanToken = token.startsWith('#') ? token.slice(1) : token;
      return cleanToken ? target.includes(cleanToken) : true;
    });
  }

  if (scope === 'instagram') {
    const target = [client.instagram, igNoAt].join(' ').toLowerCase();
    return tokens.every((token) => {
      const cleanToken = token.startsWith('@') ? token.slice(1) : token;
      return cleanToken ? target.includes(cleanToken) : true;
    });
  }

  const formattedDate = formatDisplayDate(client.dateInquired).toLowerCase();
  const formattedSession = client.sessionDate
    ? formatDisplayDate(client.sessionDate).toLowerCase()
    : '';

  const searchableBlob = [
    client.name,
    client.partnerName || '',
    client.email,
    client.phone,
    phoneDigits,
    client.location,
    client.instagram,
    igNoAt,
    client.dateInquired,
    formattedDate,
    client.sessionDate || '',
    formattedSession,
    client.sessionType,
    client.status,
    client.source,
    client.referralSource || '',
    client.budget || '',
    client.planner || '',
    client.whatStoodOut || '',
    client.tags.join(' '),
    client.notes,
    client.pastShootTitle || '',
    client.pastShootUrl || '',
    client.modelingConcept || '',
    client.modelingLocation || '',
    client.modelingPricing || '',
    client.modelingNotes || ''
  ]
    .join(' ')
    .toLowerCase();

  return tokens.every((token) => {
    const tokenDigits = token.replace(/\D/g, '');
    if (tokenDigits.length >= 3 && phoneDigits.includes(tokenDigits)) {
      return true;
    }
    const cleanToken = token.startsWith('@') || token.startsWith('#') ? token.slice(1) : token;
    return searchableBlob.includes(token) || (cleanToken ? searchableBlob.includes(cleanToken) : false);
  });
}

export function sortClients(clients: ClientRecord[], sortField: SortField): ClientRecord[] {
  const copy = [...clients];
  copy.sort((a, b) => {
    switch (sortField) {
      case 'dateInquiredDesc':
        return (b.dateInquired || '').localeCompare(a.dateInquired || '');
      case 'dateInquiredAsc':
        return (a.dateInquired || '').localeCompare(b.dateInquired || '');
      case 'nameAsc':
        return a.name.localeCompare(b.name);
      case 'sessionTypeAsc':
        return a.sessionType.localeCompare(b.sessionType);
      case 'locationAsc':
        return (a.location || 'zzz').localeCompare(b.location || 'zzz');
      default:
        return 0;
    }
  });
  return copy;
}
