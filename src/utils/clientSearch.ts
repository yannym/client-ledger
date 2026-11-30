import { ClientRecord, SortField } from '../types';

export const MODEL_COUPLE_TAG = 'Potential Model Couple';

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

export function matchesClientQuery(client: ClientRecord, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  const formattedDate = formatDisplayDate(client.dateInquired).toLowerCase();
  const formattedSession = client.sessionDate ? formatDisplayDate(client.sessionDate).toLowerCase() : '';
  const phoneDigits = client.phone.replace(/\D/g, '');
  const igNoAt = client.instagram.replace(/^@/, '').toLowerCase();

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
    const cleanToken = token.startsWith('@') ? token.slice(1) : token;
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
