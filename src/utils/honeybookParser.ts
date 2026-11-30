import * as XLSX from 'xlsx';
import { ClientRecord, ClientStatus, ParsedClientDraft } from '../types';

export type FieldKey =
  | 'messageId'
  | 'name'
  | 'firstName'
  | 'lastName'
  | 'partnerName'
  | 'email'
  | 'phone'
  | 'instagram'
  | 'location'
  | 'dateInquired'
  | 'sessionDate'
  | 'sessionType'
  | 'status'
  | 'tags'
  | 'referralSource'
  | 'budget'
  | 'planner'
  | 'pinterest'
  | 'whatStoodOut'
  | 'honeybookUrl'
  | 'notes';

export type ColumnMapping = Partial<Record<FieldKey, number>>;

export const FIELD_LABELS: Record<FieldKey, string> = {
  messageId: 'Message / Record ID',
  name: 'Client Name',
  firstName: 'First Name',
  lastName: 'Last Name',
  partnerName: 'Partner Name',
  email: 'Email Address',
  phone: 'Phone Number',
  instagram: 'Instagram Handle',
  location: 'Location / Venue',
  dateInquired: 'Date Inquired',
  sessionDate: 'Desired / Event Date',
  sessionType: 'Session Type',
  status: 'Stage / Status',
  tags: 'Tags',
  referralSource: 'Referral Source',
  budget: 'Budget / Value',
  planner: 'Planner / Coordinator',
  pinterest: 'Pinterest Board',
  whatStoodOut: 'What Stood Out',
  honeybookUrl: 'HoneyBook URL',
  notes: 'Inquiry Message / Notes'
};

export const SAMPLE_HONEYBOOK_CSV = `Project Name,Client Name,Email,Phone Number,Instagram Handle,Project Location,Inquiry Date,Project Date,Project Type,Pipeline Stage,Total Value,Tags,Notes
"Vega & Cruz Coastal Vows","Camila Vega & Mateo Cruz","camila@vegacostal.com","(831) 402-9914","@camilavega","Carmel-by-the-Sea, CA","2026-11-18","2027-08-14","Elopement","Inquiry","$4,500","coastal, film, referral","Looking for documentary 35mm film coverage along Highway 1."
"Nadia Vance Studio Portraits","Nadia Vance","nadia@nadiavance.co","(312) 558-1029","@nadiavance","West Loop, Chicago, IL","2026-11-21","2026-12-12","Editorial Portrait","Booked","$1,800","studio, lookbook","Needs monochrome and warm tungsten portraits for winter exhibition."`;

export function cleanSentinel(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const low = trimmed.toLowerCase();
  if (
    low === 'n/a' ||
    low === 'na' ||
    low === 'none' ||
    low === '-' ||
    low === '--' ||
    low === '#error!' ||
    low === 'idk' ||
    low === 'no' ||
    low === 'not yet!' ||
    low === 'not yet' ||
    low === 'not at the moment'
  ) {
    return '';
  }
  return trimmed;
}

export function formatPhoneNumber(raw: string): string {
  const cleaned = cleanSentinel(raw);
  if (!cleaned) return '';
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return cleaned;
}

export function normalizeDate(raw: string): string {
  const trimmed = cleanSentinel(raw);
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // Handle Excel serial date numbers if passed as string
  if (/^\d{5}$/.test(trimmed)) {
    const serial = Number(trimmed);
    const utcDays = Math.floor(serial - 25569);
    const date = new Date(utcDays * 86400 * 1000);
    if (!isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

export function normalizeStatus(raw: string): ClientStatus {
  const low = (raw || '').toLowerCase().trim();
  if (!low) return 'Inquiry';
  if (low.includes('book') || low.includes('retainer') || low.includes('deposit') || low.includes('contract') || low.includes('active') || low.includes('schedule')) {
    return 'Booked';
  }
  if (low.includes('complet') || low.includes('deliver') || low.includes('done') || low.includes('paid')) {
    return 'Completed';
  }
  if (low.includes('archiv') || low.includes('lost') || low.includes('declin') || low.includes('cancel')) {
    return 'Archived';
  }
  return 'Inquiry';
}

export function normalizeInstagram(raw: string): string {
  const cleaned = cleanSentinel(raw);
  if (!cleaned) return '';
  const low = cleaned.toLowerCase();
  if (
    low.includes("don't have") ||
    low.includes('don’t have') ||
    low.includes('no instagram') ||
    low.includes('do not have') ||
    low === 'but'
  ) {
    return '';
  }
  const urlMatch = cleaned.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (urlMatch && urlMatch[1]) {
    return `@${urlMatch[1].replace(/^@/, '')}`;
  }
  // Ignore handles containing spaces if they are whole sentences
  if (/\s/.test(cleaned.replace(/^@/, ''))) {
    return '';
  }
  const handle = cleaned.replace(/^@+/, '').trim();
  return handle ? `@${handle}` : '';
}

export function normalizeUrl(raw: string): string {
  const cleaned = cleanSentinel(raw);
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return '';
}

export function parseBudgetNumeric(raw: string | number | undefined): number | undefined {
  if (typeof raw === 'number' && !isNaN(raw)) return raw;
  const str = cleanSentinel(raw ? String(raw) : '');
  if (!str) return undefined;
  // Match values like "$4k+", "$3.5K", "6.5k-7k", "5k", "$4,500", "500-600"
  const kMatch = str.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    return Math.round(parseFloat(kMatch[1]) * 1000);
  }
  const numMatch = str.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const val = parseFloat(numMatch[1]);
    return isNaN(val) ? undefined : val;
  }
  return undefined;
}

export function parseTags(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  return raw
    .split(/[,;|]/)
    .map((t) => t.trim().replace(/^#/, ''))
    .filter(Boolean);
}

function deriveAutoTags(
  explicitTags: string[],
  referralSource: string,
  notes: string,
  whatStoodOut: string,
  location: string
): string[] {
  const tagSet = new Set<string>(explicitTags);
  if (referralSource) {
    tagSet.add(referralSource.toLowerCase().replace(/\s+/g, '-'));
  }
  const combined = `${notes} ${whatStoodOut} ${location}`.toLowerCase();
  if (combined.includes('super 8') || combined.includes('super8')) tagSet.add('super-8');
  if (/\bfilm\b|35mm/.test(combined)) tagSet.add('film');
  if (combined.includes('courthouse')) tagSet.add('courthouse');
  if (combined.includes('proposal')) tagSet.add('proposal');
  if (combined.includes('beach')) tagSet.add('beach');
  return Array.from(tagSet);
}

/**
 * RFC-4180 compliant CSV / TSV parser supporting quoted multiline values.
 */
export function parseDelimitedText(input: string): { headers: string[]; rows: string[][] } {
  const text = input.replace(/^\uFEFF/, '').trim();
  if (!text) return { headers: [], rows: [] };

  const firstLine = text.split(/\r?\n/)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"' && currentCell === '') {
        inQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c !== '')) rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c !== '')) rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
  }

  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== '')) rows.push(currentRow);
  }

  if (rows.length === 0) return { headers: [], rows: [] };
  const [headers, ...dataRows] = rows;
  return { headers, rows: dataRows };
}

export interface WorkbookSheetData {
  sheetNames: string[];
  selectedSheet: string;
  sheets: Record<string, { headers: string[]; rows: string[][] }>;
}

/**
 * Parses .xlsx / .xls / .ods workbooks and prioritizes any sheet tab named "Inquiries".
 */
export function parseSpreadsheetWorkbook(buffer: ArrayBuffer): WorkbookSheetData {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetNames = workbook.SheetNames || [];
  const sheets: Record<string, { headers: string[]; rows: string[][] }> = {};

  for (const name of sheetNames) {
    const ws = workbook.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' });
    const nonEmptyRows = aoa
      .map((row) => row.map((cell) => String(cell ?? '').trim()))
      .filter((row) => row.some((c) => c !== ''));

    if (nonEmptyRows.length > 0) {
      const headerIdx = nonEmptyRows.findIndex((row) => row.filter(Boolean).length >= 2);
      const startIdx = headerIdx >= 0 ? headerIdx : 0;
      const headers = nonEmptyRows[startIdx] || [];
      const rows = nonEmptyRows.slice(startIdx + 1);
      sheets[name] = { headers, rows };
    } else {
      sheets[name] = { headers: [], rows: [] };
    }
  }

  const inquiriesTab = sheetNames.find((n) => n.toLowerCase().trim() === 'inquiries') ||
    sheetNames.find((n) => n.toLowerCase().includes('inquir')) ||
    sheetNames[0] ||
    '';

  return {
    sheetNames,
    selectedSheet: inquiriesTab,
    sheets
  };
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());

  const findMatch = (patterns: RegExp[]): number | undefined => {
    for (const pat of patterns) {
      const idx = lowerHeaders.findIndex((h) => pat.test(h));
      if (idx !== -1) return idx;
    }
    return undefined;
  };

  mapping.messageId = findMatch([/^messageid$/, /^message\s*id$/, /^record\s*id$/, /^id$/]);
  mapping.name = findMatch([/^clientname$/, /^client\s*name$/, /^full\s*name$/, /^contact\s*name$/, /^name$/, /^client$/, /^project\s*name$/]);
  mapping.firstName = findMatch([/^first\s*name$/, /^first$/]);
  mapping.lastName = findMatch([/^last\s*name$/, /^last$/]);
  mapping.partnerName = findMatch([/^partnername$/, /^partner\s*name$/, /^partner$/, /^fiance/, /^spouse/]);
  mapping.email = findMatch([/email/, /e-mail/]);
  mapping.phone = findMatch([/phone/, /mobile/, /cell/, /telephone/, /^tel$/]);
  mapping.instagram = findMatch([/instagram/, /^ig$/, /ig\s*handle/, /social/]);
  mapping.location = findMatch([/location/, /venue/, /address/, /city/, /place/]);
  mapping.dateInquired = findMatch([/^receivedat$/, /^received/, /inquir/, /created/, /lead\s*date/, /submitted/]);
  mapping.sessionDate = findMatch([/^desireddate$/, /desired\s*date/, /project\s*date/, /event\s*date/, /session\s*date/, /shoot\s*date/, /^date$/]);
  mapping.sessionType = findMatch([/^sessiontype$/, /session\s*type/, /project\s*type/, /service/, /category/, /^type$/]);
  mapping.status = findMatch([/stage/, /status/]);
  mapping.tags = findMatch([/^tags?$/, /^labels?$/]);
  mapping.referralSource = findMatch([/^referralsource$/, /referral/, /lead\s*source/, /^source$/]);
  mapping.budget = findMatch([/^budget$/, /value/, /amount/, /price/, /total/, /revenue/]);
  mapping.planner = findMatch([/planner/, /coordinator/]);
  mapping.pinterest = findMatch([/pinterest/]);
  mapping.whatStoodOut = findMatch([/stood\s*out/, /whatstoodout/]);
  mapping.honeybookUrl = findMatch([/honeybookurl/, /honeybook\s*url/, /workspace\s*url/, /^url$/]);
  mapping.notes = findMatch([/^message$/, /^notes?$/, /description/, /details/, /comment/]);

  return mapping;
}

export function isDuplicateClient(
  candidate: { messageId?: string; name: string; email: string; phone: string },
  existing: ClientRecord[]
): boolean {
  const cleanMsgId = (candidate.messageId || '').trim();
  const cleanEmail = candidate.email.toLowerCase().trim();
  const cleanPhone = candidate.phone.replace(/\D/g, '');
  const cleanName = candidate.name.toLowerCase().trim();

  return existing.some((c) => {
    if (cleanMsgId && c.messageId && c.messageId === cleanMsgId) return true;
    if (cleanEmail && c.email && c.email.toLowerCase().trim() === cleanEmail) return true;
    if (cleanPhone && cleanPhone.length >= 7 && c.phone.replace(/\D/g, '') === cleanPhone) return true;
    if (cleanName && c.name.toLowerCase().trim() === cleanName) return true;
    return false;
  });
}

export function buildDraftsFromCSV(
  rows: string[][],
  mapping: ColumnMapping,
  existingClients: ClientRecord[]
): ParsedClientDraft[] {
  return rows
    .map((row, idx): ParsedClientDraft | null => {
      const getVal = (key: FieldKey): string => {
        const col = mapping[key];
        if (col === undefined || col < 0 || col >= row.length) return '';
        return (row[col] || '').trim();
      };

      const messageId = cleanSentinel(getVal('messageId'));
      const honeybookUrl = normalizeUrl(getVal('honeybookUrl'));
      const combinedFirstLast = [getVal('firstName'), getVal('lastName')].filter(Boolean).join(' ').trim();
      const name = cleanSentinel(getVal('name')) || combinedFirstLast || '';
      const partnerName = cleanSentinel(getVal('partnerName'));
      const email = cleanSentinel(getVal('email'));
      const phone = formatPhoneNumber(getVal('phone'));
      const instagram = normalizeInstagram(getVal('instagram'));
      const location = cleanSentinel(getVal('location'));
      const dateInquired = normalizeDate(getVal('dateInquired')) || new Date().toISOString().slice(0, 10);
      const sessionDate = normalizeDate(getVal('sessionDate'));
      const sessionType = cleanSentinel(getVal('sessionType')) || 'Inquiry';
      const status = normalizeStatus(getVal('status'));
      const referralSource = cleanSentinel(getVal('referralSource'));
      const budget = cleanSentinel(getVal('budget'));
      const packageValue = parseBudgetNumeric(budget);
      const planner = cleanSentinel(getVal('planner'));
      const pinterest = normalizeUrl(getVal('pinterest'));
      const whatStoodOut = cleanSentinel(getVal('whatStoodOut'));
      const notes = cleanSentinel(getVal('notes'));
      const explicitTags = parseTags(getVal('tags'));
      const tags = deriveAutoTags(explicitTags, referralSource, notes, whatStoodOut, location);

      if (!name && !partnerName && !email && !phone && !instagram) return null;

      const finalName = name || partnerName || instagram || email.split('@')[0] || 'Unnamed Client';
      const dup = isDuplicateClient({ messageId, name: finalName, email, phone }, existingClients);

      return {
        tempId: `hb-csv-${Date.now()}-${idx}`,
        messageId: messageId || undefined,
        honeybookUrl: honeybookUrl || undefined,
        name: finalName,
        partnerName: partnerName || undefined,
        email,
        phone,
        instagram,
        location,
        dateInquired,
        sessionDate,
        sessionType,
        status,
        tags,
        budget: budget || undefined,
        packageValue,
        referralSource: referralSource || undefined,
        planner: planner || undefined,
        pinterest: pinterest || undefined,
        whatStoodOut: whatStoodOut || undefined,
        notes,
        selected: !dup,
        isDuplicate: dup
      };
    })
    .filter((d): d is ParsedClientDraft => d !== null);
}

export function parseHoneyBookJSON(rawJson: string, existingClients: ClientRecord[]): ParsedClientDraft[] {
  const parsed = JSON.parse(rawJson);
  let items: Record<string, unknown>[] = [];

  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.projects)) items = obj.projects as Record<string, unknown>[];
    else if (Array.isArray(obj.clients)) items = obj.clients as Record<string, unknown>[];
    else if (Array.isArray(obj.contacts)) items = obj.contacts as Record<string, unknown>[];
    else if (Array.isArray(obj.data)) items = obj.data as Record<string, unknown>[];
    else items = [obj];
  }

  return items.map((item, idx) => {
    const pick = (...keys: string[]): string => {
      for (const k of keys) {
        const parts = k.split('.');
        let cur: unknown = item;
        for (const p of parts) {
          if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
            cur = (cur as Record<string, unknown>)[p];
          } else {
            cur = undefined;
            break;
          }
        }
        if (cur !== undefined && cur !== null && String(cur).trim() !== '') {
          return String(cur).trim();
        }
      }
      return '';
    };

    const messageId = cleanSentinel(pick('messageId', 'message_id', 'id'));
    const honeybookUrl = normalizeUrl(pick('honeybookUrl', 'honeybook_url', 'url'));
    const name =
      cleanSentinel(pick('clientName', 'client_name', 'client.name', 'fullName', 'full_name', 'name', 'projectName', 'project_name', 'title')) ||
      [pick('firstName', 'first_name'), pick('lastName', 'last_name')].filter(Boolean).join(' ') ||
      'Unnamed HoneyBook Client';
    const partnerName = cleanSentinel(pick('partnerName', 'partner_name', 'partner'));
    const email = cleanSentinel(pick('email', 'clientEmail', 'client_email', 'client.email'));
    const phone = formatPhoneNumber(pick('phone', 'phoneNumber', 'phone_number', 'client.phone'));
    const instagram = normalizeInstagram(pick('instagram', 'instagramHandle', 'instagram_handle', 'ig', 'custom_fields.instagram'));
    const location = cleanSentinel(pick('location', 'venue', 'city', 'projectLocation', 'project_location', 'event_location'));
    const dateInquired = normalizeDate(pick('receivedAt', 'received_at', 'dateInquired', 'inquiryDate', 'inquiry_date', 'createdAt', 'created_at', 'created_date')) || new Date().toISOString().slice(0, 10);
    const sessionDate = normalizeDate(pick('desiredDate', 'desired_date', 'sessionDate', 'projectDate', 'project_date', 'eventDate', 'event_date'));
    const sessionType = cleanSentinel(pick('sessionType', 'projectType', 'project_type', 'type', 'category')) || 'Portrait';
    const status = normalizeStatus(pick('status', 'stage', 'pipelineStage', 'pipeline_stage'));
    const referralSource = cleanSentinel(pick('referralSource', 'referral_source', 'leadSource', 'lead_source'));
    const budget = cleanSentinel(pick('budget', 'totalValue', 'total_value', 'amount', 'price'));
    const packageValue = parseBudgetNumeric(budget);
    const planner = cleanSentinel(pick('planner', 'coordinator'));
    const pinterest = normalizeUrl(pick('pinterest'));
    const whatStoodOut = cleanSentinel(pick('whatStoodOut', 'what_stood_out'));
    const notes = cleanSentinel(pick('message', 'notes', 'description', 'details'));
    const rawTags = item.tags || item.labels;
    const explicitTags = parseTags(rawTags as string | string[] | undefined);
    const tags = deriveAutoTags(explicitTags, referralSource, notes, whatStoodOut, location);

    const dup = isDuplicateClient({ messageId, name, email, phone }, existingClients);

    return {
      tempId: `hb-json-${Date.now()}-${idx}`,
      messageId: messageId || undefined,
      honeybookUrl: honeybookUrl || undefined,
      name,
      partnerName: partnerName || undefined,
      email,
      phone,
      instagram,
      location,
      dateInquired,
      sessionDate,
      sessionType,
      status,
      tags,
      budget: budget || undefined,
      packageValue,
      referralSource: referralSource || undefined,
      planner: planner || undefined,
      pinterest: pinterest || undefined,
      whatStoodOut: whatStoodOut || undefined,
      notes,
      selected: !dup,
      isDuplicate: dup
    };
  });
}

export function parseHoneyBookRawText(rawText: string, existingClients: ClientRecord[]): ParsedClientDraft[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  const blocks = cleaned.includes('---')
    ? cleaned.split(/\n\s*---+\s*\n/).map((b) => b.trim()).filter(Boolean)
    : [cleaned];

  return blocks
    .map((block, idx): ParsedClientDraft | null => {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const kv: Record<string, string> = {};

      for (const line of lines) {
        const match = line.match(/^([A-Za-z0-9\s/_-]+):\s*(.+)$/);
        if (match) {
          kv[match[1].toLowerCase().trim()] = match[2].trim();
        }
      }

      const pickKV = (...keys: string[]): string => {
        for (const k of keys) {
          for (const [foundKey, val] of Object.entries(kv)) {
            if (foundKey.includes(k)) return val;
          }
        }
        return '';
      };

      const emailMatch = block.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      const phoneMatch = block.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
      const igMatch = block.match(/(?:^|\s)@([A-Za-z0-9._]{2,30})\b/);
      const dateMatch = block.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i);

      const name =
        cleanSentinel(pickKV('client name', 'full name', 'name', 'client', 'couple')) ||
        lines[0]?.replace(/^inquiry\s*(?:from)?:?\s*/i, '').slice(0, 60) ||
        'HoneyBook Lead';
      const partnerName = cleanSentinel(pickKV('partner'));
      const email = cleanSentinel(pickKV('email')) || (emailMatch ? emailMatch[0] : '');
      const phone = formatPhoneNumber(pickKV('phone', 'mobile', 'cell') || (phoneMatch ? phoneMatch[0] : ''));
      const igRaw = pickKV('instagram', 'ig', 'social') || (igMatch ? `@${igMatch[1]}` : '');
      const instagram = normalizeInstagram(igRaw);
      const location = cleanSentinel(pickKV('location', 'venue', 'city', 'where', 'address'));
      const dateInquired = normalizeDate(pickKV('inquir', 'received', 'created') || (dateMatch ? dateMatch[0] : '')) || new Date().toISOString().slice(0, 10);
      const sessionDate = normalizeDate(pickKV('desired', 'event date', 'project date', 'session date', 'shoot date'));
      const sessionType = cleanSentinel(pickKV('project type', 'session type', 'service', 'type')) || 'Inquiry';
      const status = normalizeStatus(pickKV('status', 'stage'));
      const referralSource = cleanSentinel(pickKV('referral', 'source'));
      const budget = cleanSentinel(pickKV('budget', 'value', 'price', 'amount'));
      const packageValue = parseBudgetNumeric(budget);
      const planner = cleanSentinel(pickKV('planner', 'coordinator'));
      const pinterest = normalizeUrl(pickKV('pinterest'));
      const whatStoodOut = cleanSentinel(pickKV('stood out'));
      const notes = cleanSentinel(pickKV('notes', 'message', 'details', 'vision')) || (Object.keys(kv).length === 0 ? block : '');
      const tags = deriveAutoTags(parseTags(pickKV('tags')), referralSource, notes, whatStoodOut, location);

      if (!name && !email && !phone) return null;

      const dup = isDuplicateClient({ name, email, phone }, existingClients);

      return {
        tempId: `hb-txt-${Date.now()}-${idx}`,
        name,
        partnerName: partnerName || undefined,
        email,
        phone,
        instagram,
        location,
        dateInquired,
        sessionDate,
        sessionType,
        status,
        tags,
        budget: budget || undefined,
        packageValue,
        referralSource: referralSource || undefined,
        planner: planner || undefined,
        pinterest: pinterest || undefined,
        whatStoodOut: whatStoodOut || undefined,
        notes,
        selected: !dup,
        isDuplicate: dup
      };
    })
    .filter((d): d is ParsedClientDraft => d !== null);
}

export function exportClientsToCSV(clients: ClientRecord[]): string {
  const headers = [
    'Name',
    'Partner',
    'Email',
    'Phone',
    'Instagram',
    'Location',
    'Date Inquired',
    'Session Date',
    'Session Type',
    'Status',
    'Budget',
    'Referral Source',
    'Planner',
    'Pinterest',
    'HoneyBook URL',
    'Tags',
    'What Stood Out',
    'Notes'
  ];

  const escapeCell = (val: string | number | undefined) => {
    const str = val === undefined || val === null ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = clients.map((c) =>
    [
      c.name,
      c.partnerName || '',
      c.email,
      c.phone,
      c.instagram,
      c.location,
      c.dateInquired,
      c.sessionDate || '',
      c.sessionType,
      c.status,
      c.budget || (c.packageValue !== undefined ? c.packageValue : ''),
      c.referralSource || '',
      c.planner || '',
      c.pinterest || '',
      c.honeybookUrl || '',
      c.tags.join(', '),
      c.whatStoodOut || '',
      c.notes
    ]
      .map(escapeCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
