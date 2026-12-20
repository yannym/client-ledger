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
    placeholder: 'Search name, email, venue, notes, @ig, pulled bio, tags...'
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
    placeholder: 'Search venue, city, state, or profile location (e.g. NY, Big Sur)...'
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
    placeholder: 'Search Instagram handle, name, or pulled bio (e.g. NY, CA)...'
  },
  {
    value: 'profile',
    label: 'Profile / IG Bio',
    placeholder: 'Search pulled IG bios, display names, board & gallery titles...'
  }
];

interface AliasRule {
  pattern: RegExp;
  expansion: string;
}

const WORD_BOUNDARY_PREFIX = '(?<![A-Za-z0-9])';
const WORD_BOUNDARY_SUFFIX = '(?![A-Za-z0-9])';

function makeWordRegex(phrase: string, caseSensitive = false): RegExp {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(
    `${WORD_BOUNDARY_PREFIX}${escaped}${WORD_BOUNDARY_SUFFIX}`,
    caseSensitive ? '' : 'i'
  );
}

const LOCATION_ALIAS_RULES: Array<AliasRule & { code?: string }> = [
  // Unambiguous abbreviations (safe case-insensitive) & full state/region pairs
  { pattern: makeWordRegex('alabama'), expansion: 'AL', code: 'al' },
  { pattern: makeWordRegex('AL', true), expansion: 'Alabama', code: 'al' },
  { pattern: makeWordRegex('alaska'), expansion: 'AK', code: 'ak' },
  { pattern: makeWordRegex('ak'), expansion: 'Alaska', code: 'ak' },
  { pattern: makeWordRegex('arizona'), expansion: 'AZ', code: 'az' },
  { pattern: makeWordRegex('az'), expansion: 'Arizona', code: 'az' },
  { pattern: makeWordRegex('arkansas'), expansion: 'AR', code: 'ar' },
  { pattern: makeWordRegex('AR', true), expansion: 'Arkansas', code: 'ar' },
  { pattern: makeWordRegex('california'), expansion: 'CA', code: 'ca' },
  { pattern: makeWordRegex('ca'), expansion: 'California', code: 'ca' },
  { pattern: makeWordRegex('calif'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('socal'), expansion: 'CA California Southern California Los Angeles San Diego', code: 'ca' },
  { pattern: makeWordRegex('norcal'), expansion: 'CA California Northern California San Francisco', code: 'ca' },
  { pattern: makeWordRegex('los angeles'), expansion: 'LA CA California', code: 'la' },
  { pattern: makeWordRegex('los angeles'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('LA', true), expansion: 'Los Angeles CA California', code: 'la' },
  { pattern: makeWordRegex('LA', true), expansion: 'California', code: 'ca' },
  { pattern: makeWordRegex('san francisco'), expansion: 'SF CA California', code: 'sf' },
  { pattern: makeWordRegex('san francisco'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('sf'), expansion: 'San Francisco CA California', code: 'sf' },
  { pattern: makeWordRegex('sf'), expansion: 'California', code: 'ca' },
  { pattern: makeWordRegex('san diego'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('big sur'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('santa barbara'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('carmel'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('napa'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('sonoma'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('palm springs'), expansion: 'CA California', code: 'ca' },
  { pattern: makeWordRegex('malibu'), expansion: 'LA CA California', code: 'ca' },
  { pattern: makeWordRegex('colorado'), expansion: 'CO', code: 'co' },
  { pattern: makeWordRegex('CO', true), expansion: 'Colorado', code: 'co' },
  { pattern: makeWordRegex('denver'), expansion: 'CO Colorado', code: 'co' },
  { pattern: makeWordRegex('aspen'), expansion: 'CO Colorado', code: 'co' },
  { pattern: makeWordRegex('connecticut'), expansion: 'CT', code: 'ct' },
  { pattern: makeWordRegex('ct'), expansion: 'Connecticut', code: 'ct' },
  { pattern: makeWordRegex('delaware'), expansion: 'DE', code: 'de' },
  { pattern: makeWordRegex('DE', true), expansion: 'Delaware', code: 'de' },
  { pattern: makeWordRegex('district of columbia'), expansion: 'DC Washington', code: 'dc' },
  { pattern: makeWordRegex('washington dc'), expansion: 'DC', code: 'dc' },
  { pattern: makeWordRegex('DC', true), expansion: 'Washington DC', code: 'dc' },
  { pattern: makeWordRegex('florida'), expansion: 'FL', code: 'fl' },
  { pattern: makeWordRegex('fl'), expansion: 'Florida', code: 'fl' },
  { pattern: makeWordRegex('miami'), expansion: 'FL Florida', code: 'fl' },
  { pattern: makeWordRegex('tampa'), expansion: 'FL Florida', code: 'fl' },
  { pattern: makeWordRegex('orlando'), expansion: 'FL Florida', code: 'fl' },
  { pattern: makeWordRegex('sarasota'), expansion: 'FL Florida', code: 'fl' },
  { pattern: makeWordRegex('palm beach'), expansion: 'FL Florida', code: 'fl' },
  { pattern: makeWordRegex('georgia'), expansion: 'GA', code: 'ga' },
  { pattern: makeWordRegex('ga'), expansion: 'Georgia', code: 'ga' },
  { pattern: makeWordRegex('atlanta'), expansion: 'GA Georgia', code: 'ga' },
  { pattern: makeWordRegex('savannah'), expansion: 'GA Georgia', code: 'ga' },
  { pattern: makeWordRegex('hawaii'), expansion: 'HI', code: 'hi' },
  { pattern: makeWordRegex('HI', true), expansion: 'Hawaii', code: 'hi' },
  { pattern: makeWordRegex('maui'), expansion: 'HI Hawaii', code: 'hi' },
  { pattern: makeWordRegex('oahu'), expansion: 'HI Hawaii', code: 'hi' },
  { pattern: makeWordRegex('kauai'), expansion: 'HI Hawaii', code: 'hi' },
  { pattern: makeWordRegex('honolulu'), expansion: 'HI Hawaii', code: 'hi' },
  { pattern: makeWordRegex('idaho'), expansion: 'ID', code: 'id' },
  { pattern: makeWordRegex('ID', true), expansion: 'Idaho', code: 'id' },
  { pattern: makeWordRegex('illinois'), expansion: 'IL', code: 'il' },
  { pattern: makeWordRegex('il'), expansion: 'Illinois', code: 'il' },
  { pattern: makeWordRegex('chicago'), expansion: 'IL Illinois', code: 'il' },
  { pattern: makeWordRegex('indiana'), expansion: 'IN', code: 'in' },
  { pattern: makeWordRegex('IN', true), expansion: 'Indiana', code: 'in' },
  { pattern: makeWordRegex('iowa'), expansion: 'IA', code: 'ia' },
  { pattern: makeWordRegex('ia'), expansion: 'Iowa', code: 'ia' },
  { pattern: makeWordRegex('kansas'), expansion: 'KS', code: 'ks' },
  { pattern: makeWordRegex('ks'), expansion: 'Kansas', code: 'ks' },
  { pattern: makeWordRegex('kentucky'), expansion: 'KY', code: 'ky' },
  { pattern: makeWordRegex('ky'), expansion: 'Kentucky', code: 'ky' },
  { pattern: makeWordRegex('louisiana'), expansion: 'LA', code: 'la' },
  { pattern: makeWordRegex('new orleans'), expansion: 'LA Louisiana', code: 'la' },
  { pattern: makeWordRegex('maine'), expansion: 'ME', code: 'me' },
  { pattern: makeWordRegex('ME', true), expansion: 'Maine', code: 'me' },
  { pattern: makeWordRegex('maryland'), expansion: 'MD', code: 'md' },
  { pattern: makeWordRegex('MD', true), expansion: 'Maryland', code: 'md' },
  { pattern: makeWordRegex('massachusetts'), expansion: 'MA', code: 'ma' },
  { pattern: makeWordRegex('MA', true), expansion: 'Massachusetts', code: 'ma' },
  { pattern: makeWordRegex('boston'), expansion: 'MA Massachusetts', code: 'ma' },
  { pattern: makeWordRegex('michigan'), expansion: 'MI', code: 'mi' },
  { pattern: makeWordRegex('mi'), expansion: 'Michigan', code: 'mi' },
  { pattern: makeWordRegex('minnesota'), expansion: 'MN', code: 'mn' },
  { pattern: makeWordRegex('mn'), expansion: 'Minnesota', code: 'mn' },
  { pattern: makeWordRegex('mississippi'), expansion: 'MS', code: 'ms' },
  { pattern: makeWordRegex('MS', true), expansion: 'Mississippi', code: 'ms' },
  { pattern: makeWordRegex('missouri'), expansion: 'MO', code: 'mo' },
  { pattern: makeWordRegex('MO', true), expansion: 'Missouri', code: 'mo' },
  { pattern: makeWordRegex('montana'), expansion: 'MT', code: 'mt' },
  { pattern: makeWordRegex('MT', true), expansion: 'Montana', code: 'mt' },
  { pattern: makeWordRegex('nebraska'), expansion: 'NE', code: 'ne' },
  { pattern: makeWordRegex('NE', true), expansion: 'Nebraska', code: 'ne' },
  { pattern: makeWordRegex('nevada'), expansion: 'NV', code: 'nv' },
  { pattern: makeWordRegex('nv'), expansion: 'Nevada', code: 'nv' },
  { pattern: makeWordRegex('las vegas'), expansion: 'NV Nevada', code: 'nv' },
  { pattern: makeWordRegex('new hampshire'), expansion: 'NH', code: 'nh' },
  { pattern: makeWordRegex('nh'), expansion: 'New Hampshire', code: 'nh' },
  { pattern: makeWordRegex('new jersey'), expansion: 'NJ', code: 'nj' },
  { pattern: makeWordRegex('nj'), expansion: 'New Jersey', code: 'nj' },
  { pattern: makeWordRegex('new mexico'), expansion: 'NM', code: 'nm' },
  { pattern: makeWordRegex('nm'), expansion: 'New Mexico', code: 'nm' },
  { pattern: makeWordRegex('new york'), expansion: 'NY NYC New York City', code: 'ny' },
  { pattern: makeWordRegex('new york city'), expansion: 'NY NYC New York', code: 'ny' },
  { pattern: makeWordRegex('ny'), expansion: 'New York NYC New York City', code: 'ny' },
  { pattern: makeWordRegex('nyc'), expansion: 'NY New York New York City', code: 'nyc' },
  { pattern: makeWordRegex('nyc'), expansion: 'NY New York', code: 'ny' },
  { pattern: makeWordRegex('brooklyn'), expansion: 'NY NYC New York', code: 'ny' },
  { pattern: makeWordRegex('manhattan'), expansion: 'NY NYC New York', code: 'ny' },
  { pattern: makeWordRegex('bklyn'), expansion: 'Brooklyn NY NYC New York', code: 'ny' },
  { pattern: makeWordRegex('hudson valley'), expansion: 'NY New York', code: 'ny' },
  { pattern: makeWordRegex('hamptons'), expansion: 'NY New York', code: 'ny' },
  { pattern: makeWordRegex('north carolina'), expansion: 'NC', code: 'nc' },
  { pattern: makeWordRegex('nc'), expansion: 'North Carolina', code: 'nc' },
  { pattern: makeWordRegex('north dakota'), expansion: 'ND', code: 'nd' },
  { pattern: makeWordRegex('nd'), expansion: 'North Dakota', code: 'nd' },
  { pattern: makeWordRegex('ohio'), expansion: 'OH', code: 'oh' },
  { pattern: makeWordRegex('OH', true), expansion: 'Ohio', code: 'oh' },
  { pattern: makeWordRegex('oklahoma'), expansion: 'OK', code: 'ok' },
  { pattern: makeWordRegex('OK', true), expansion: 'Oklahoma', code: 'ok' },
  { pattern: makeWordRegex('oregon'), expansion: 'OR', code: 'or' },
  { pattern: makeWordRegex('OR', true), expansion: 'Oregon', code: 'or' },
  { pattern: makeWordRegex('portland'), expansion: 'OR Oregon', code: 'or' },
  { pattern: makeWordRegex('pennsylvania'), expansion: 'PA', code: 'pa' },
  { pattern: makeWordRegex('PA', true), expansion: 'Pennsylvania', code: 'pa' },
  { pattern: makeWordRegex('philadelphia'), expansion: 'PA Pennsylvania', code: 'pa' },
  { pattern: makeWordRegex('rhode island'), expansion: 'RI', code: 'ri' },
  { pattern: makeWordRegex('ri'), expansion: 'Rhode Island', code: 'ri' },
  { pattern: makeWordRegex('south carolina'), expansion: 'SC', code: 'sc' },
  { pattern: makeWordRegex('sc'), expansion: 'South Carolina', code: 'sc' },
  { pattern: makeWordRegex('charleston'), expansion: 'SC South Carolina', code: 'sc' },
  { pattern: makeWordRegex('south dakota'), expansion: 'SD', code: 'sd' },
  { pattern: makeWordRegex('sd'), expansion: 'South Dakota', code: 'sd' },
  { pattern: makeWordRegex('tennessee'), expansion: 'TN', code: 'tn' },
  { pattern: makeWordRegex('tn'), expansion: 'Tennessee', code: 'tn' },
  { pattern: makeWordRegex('nashville'), expansion: 'TN Tennessee', code: 'tn' },
  { pattern: makeWordRegex('texas'), expansion: 'TX', code: 'tx' },
  { pattern: makeWordRegex('tx'), expansion: 'Texas', code: 'tx' },
  { pattern: makeWordRegex('austin'), expansion: 'TX Texas', code: 'tx' },
  { pattern: makeWordRegex('dallas'), expansion: 'TX Texas', code: 'tx' },
  { pattern: makeWordRegex('houston'), expansion: 'TX Texas', code: 'tx' },
  { pattern: makeWordRegex('utah'), expansion: 'UT', code: 'ut' },
  { pattern: makeWordRegex('ut'), expansion: 'Utah', code: 'ut' },
  { pattern: makeWordRegex('vermont'), expansion: 'VT', code: 'vt' },
  { pattern: makeWordRegex('vt'), expansion: 'Vermont', code: 'vt' },
  { pattern: makeWordRegex('virginia'), expansion: 'VA', code: 'va' },
  { pattern: makeWordRegex('VA', true), expansion: 'Virginia', code: 'va' },
  { pattern: makeWordRegex('washington'), expansion: 'WA', code: 'wa' },
  { pattern: makeWordRegex('wa'), expansion: 'Washington', code: 'wa' },
  { pattern: makeWordRegex('seattle'), expansion: 'WA Washington', code: 'wa' },
  { pattern: makeWordRegex('west virginia'), expansion: 'WV', code: 'wv' },
  { pattern: makeWordRegex('wv'), expansion: 'West Virginia', code: 'wv' },
  { pattern: makeWordRegex('wisconsin'), expansion: 'WI', code: 'wi' },
  { pattern: makeWordRegex('wi'), expansion: 'Wisconsin', code: 'wi' },
  { pattern: makeWordRegex('wyoming'), expansion: 'WY', code: 'wy' },
  { pattern: makeWordRegex('wy'), expansion: 'Wyoming', code: 'wy' },
  { pattern: makeWordRegex('united kingdom'), expansion: 'UK London England', code: 'uk' },
  { pattern: makeWordRegex('uk'), expansion: 'United Kingdom London England', code: 'uk' },
  { pattern: makeWordRegex('london'), expansion: 'UK United Kingdom England', code: 'uk' },
  { pattern: makeWordRegex('italy'), expansion: 'IT Tuscany Como', code: 'it' },
  { pattern: makeWordRegex('IT', true), expansion: 'Italy', code: 'it' },
  { pattern: makeWordRegex('france'), expansion: 'FR Paris', code: 'fr' },
  { pattern: makeWordRegex('FR', true), expansion: 'France Paris', code: 'fr' },
  { pattern: makeWordRegex('US', true), expansion: 'United States USA', code: 'us' },
  { pattern: makeWordRegex('USA', true), expansion: 'United States US', code: 'usa' }
];

const STRICT_ABBR_SET = new Set([
  'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'dc', 'fl', 'ga', 'hi', 'id',
  'il', 'in', 'ia', 'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo',
  'mt', 'ne', 'nv', 'nh', 'nj', 'nm', 'ny', 'nyc', 'nc', 'nd', 'oh', 'ok', 'or',
  'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa', 'wv', 'wi', 'wy',
  'uk', 'us', 'usa', 'sf', 'it', 'fr'
]);

function expandLocationAliases(rawFields: Array<string | undefined>): string {
  const joined = rawFields.filter(Boolean).join(' ');
  if (!joined) return '';
  const extras: string[] = [];
  for (const rule of LOCATION_ALIAS_RULES) {
    if (rule.pattern.test(joined)) {
      extras.push(rule.expansion);
      if (rule.code) {
        extras.push(`__loc_${rule.code}`);
      }
    }
  }
  return extras.length > 0 ? `${joined} ${extras.join(' ')}`.toLowerCase() : joined.toLowerCase();
}

function matchesSearchToken(
  rawToken: string,
  searchableLower: string,
  phoneDigits?: string
): boolean {
  const lowerToken = rawToken.toLowerCase();
  const cleanToken =
    lowerToken.startsWith('@') || lowerToken.startsWith('#') ? lowerToken.slice(1) : lowerToken;

  if (phoneDigits) {
    const tokenDigits = lowerToken.replace(/\D/g, '');
    if (tokenDigits.length >= 3 && phoneDigits.includes(tokenDigits)) {
      return true;
    }
  }

  // Require verified __loc_<code> tag (or exact word boundary) for uppercase state/region codes
  // (e.g. CA, NY, LA, OR, IN, HI) and "ny"/"nyc" so "NY" never false-matches "Yanny" and "LA" never matches "La Valencia".
  const strippedRaw = rawToken.replace(/^[@#.,;:!?()[\]]+|[.,;:!?()[\]]+$/g, '');
  const strippedClean = strippedRaw.toLowerCase();
  const isUppercaseAbbr = /^[A-Z]{2,3}$/.test(strippedRaw) && STRICT_ABBR_SET.has(strippedClean);
  const isNyCode = strippedClean === 'ny' || strippedClean === 'nyc';

  if (isUppercaseAbbr || isNyCode) {
    return searchableLower.includes(`__loc_${strippedClean}`);
  }

  return searchableLower.includes(lowerToken) || (cleanToken ? searchableLower.includes(cleanToken) : false);
}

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
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const rawTokens = trimmed.split(/\s+/).filter(Boolean);
  const phoneDigits = client.phone.replace(/\D/g, '');
  const igNoAt = client.instagram.replace(/^@/, '').toLowerCase();

  if (scope === 'email') {
    const target = client.email.toLowerCase();
    return rawTokens.every((token) => target.includes(token.toLowerCase()));
  }

  if (scope === 'phone') {
    const rawPhone = client.phone.toLowerCase();
    return rawTokens.every((token) => {
      const lower = token.toLowerCase();
      const tokenDigits = lower.replace(/\D/g, '');
      if (tokenDigits.length >= 2) {
        return phoneDigits.includes(tokenDigits) || rawPhone.includes(lower);
      }
      return rawPhone.includes(lower);
    });
  }

  if (scope === 'location') {
    const target = expandLocationAliases([
      client.location,
      client.modelingLocation,
      client.instagramBio,
      client.instagramTitle
    ]);
    return rawTokens.every((token) => matchesSearchToken(token, target));
  }

  if (scope === 'notes') {
    const target = expandLocationAliases([
      client.notes,
      client.whatStoodOut,
      client.modelingNotes
    ]);
    return rawTokens.every((token) => matchesSearchToken(token, target));
  }

  if (scope === 'name') {
    const target = [client.name, client.partnerName || '', client.instagramTitle || '']
      .join(' ')
      .toLowerCase();
    return rawTokens.every((token) => target.includes(token.toLowerCase()));
  }

  if (scope === 'tags') {
    const target = client.tags.join(' ').toLowerCase();
    return rawTokens.every((token) => {
      const lower = token.toLowerCase();
      const cleanToken = lower.startsWith('#') ? lower.slice(1) : lower;
      return cleanToken ? target.includes(cleanToken) : true;
    });
  }

  if (scope === 'instagram') {
    const target = expandLocationAliases([
      client.instagram,
      igNoAt,
      client.instagramTitle,
      client.instagramBio
    ]);
    return rawTokens.every((token) => matchesSearchToken(token, target));
  }

  if (scope === 'profile') {
    const target = expandLocationAliases([
      client.instagramTitle,
      client.instagramBio,
      client.pinterestTitle,
      client.pastShootTitle,
      client.instagram,
      igNoAt
    ]);
    return rawTokens.every((token) => matchesSearchToken(token, target));
  }

  const formattedDate = formatDisplayDate(client.dateInquired).toLowerCase();
  const formattedSession = client.sessionDate
    ? formatDisplayDate(client.sessionDate).toLowerCase()
    : '';

  const searchableBlob = expandLocationAliases([
    client.name,
    client.partnerName,
    client.email,
    client.phone,
    phoneDigits,
    client.location,
    client.instagram,
    igNoAt,
    client.instagramTitle,
    client.instagramBio,
    client.dateInquired,
    formattedDate,
    client.sessionDate,
    formattedSession,
    client.sessionType,
    client.status,
    client.source,
    client.referralSource,
    client.budget,
    client.planner,
    client.pinterest,
    client.pinterestTitle,
    client.whatStoodOut,
    client.tags.join(' '),
    client.notes,
    client.pastShootTitle,
    client.pastShootUrl,
    client.modelingConcept,
    client.modelingLocation,
    client.modelingPricing,
    client.modelingNotes
  ]);

  return rawTokens.every((token) => matchesSearchToken(token, searchableBlob, phoneDigits));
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
