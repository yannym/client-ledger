import React, { useMemo, useRef, useState } from 'react';
import { ClientRecord, ParsedClientDraft } from '../types';
import {
  autoDetectColumnMapping,
  buildDraftsFromCSV,
  ColumnMapping,
  FIELD_LABELS,
  FieldKey,
  parseDelimitedText,
  parseHoneyBookJSON,
  parseHoneyBookRawText,
  parseSpreadsheetWorkbook,
  WorkbookSheetData
} from '../utils/honeybookParser';
import ResizeHandle from './ResizeHandle';
import {
  Upload,
  CheckSquare,
  Square,
  FileSpreadsheet,
  Code2,
  FileText,
  Table,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Copy,
  Check
} from 'lucide-react';

interface HoneyBookImportViewProps {
  existingClients: ClientRecord[];
  onImportClients: (clients: Omit<ClientRecord, 'id' | 'createdAt'>[]) => void;
  onCancel: () => void;
}

type ParserMode = 'csv' | 'json' | 'text';

const PARSER_MODES: Array<{ key: ParserMode; label: string; icon: React.ReactNode }> = [
  { key: 'csv', label: 'Sheets / CSV', icon: <FileSpreadsheet size={13} /> },
  { key: 'json', label: 'JSON / Zapier', icon: <Code2 size={13} /> },
  { key: 'text', label: 'Raw Text', icon: <FileText size={13} /> }
];

const MAPPABLE_FIELDS: FieldKey[] = [
  'name',
  'partnerName',
  'email',
  'phone',
  'instagram',
  'location',
  'dateInquired',
  'sessionDate',
  'sessionType',
  'budget',
  'referralSource',
  'planner',
  'pinterest',
  'whatStoodOut',
  'honeybookUrl',
  'messageId',
  'status',
  'tags',
  'notes'
];

const ATTACHED_INQUIRIES_URL = './assets/aistudio/Honeybook-Client-List_dcca398c';

const EXPECTED_HEADERS_CSV =
  'messageId,receivedAt,honeybookUrl,clientName,partnerName,instagram,email,phone,sessionType,whatStoodOut,referralSource,desiredDate,location,budget,planner,pinterest,message';

const STARTER_APPS_SCRIPT = `// Google Apps Script: Gmail HoneyBook Inquiries -> Google Sheets ("Inquiries" tab in Drive)
const SHEET_TAB_NAME = 'Inquiries';
const GMAIL_QUERY = '(from:honeybook.com OR "honeybook.com/app/event") newer_than:90d';
const HEADERS = [
  'messageId', 'receivedAt', 'honeybookUrl', 'clientName', 'partnerName',
  'instagram', 'email', 'phone', 'sessionType', 'whatStoodOut',
  'referralSource', 'desiredDate', 'location', 'budget', 'planner', 'pinterest', 'message'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Client Ledger')
    .addItem('Refresh Inquiries from Gmail', 'syncHoneyBookGmailToSheet')
    .addToUi();
}

function syncHoneyBookGmailToSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_TAB_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_TAB_NAME);
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);

  const lastRow = sheet.getLastRow();
  const seenIds = new Set(
    lastRow > 1
      ? sheet.getRange(2, 1, lastRow - 1, 1).getValues().flat().map(String)
      : []
  );

  const pick = (text, labels) => {
    for (const label of labels) {
      const m = text.match(new RegExp(label + '\\\\s*[:\\\\-]?\\\\s*(.+)', 'i'));
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };

  const threads = GmailApp.search(GMAIL_QUERY, 0, 100);
  const rowsToAdd = [];

  for (const thread of threads) {
    for (const msg of thread.getMessages()) {
      const id = msg.getId();
      if (seenIds.has(id)) continue;

      const body = msg.getPlainBody() || '';
      const hbMatch = body.match(/https?:\\/\\/app\\.honeybook\\.com\\/app\\/event\\/[^\\s)"'>]+/i);
      const pinMatch = body.match(/https?:\\/\\/(?:www\\.)?(?:pin\\.it|pinterest\\.com)\\/[^\\s)"'>]+/i);
      const igMatch = body.match(/@[A-Za-z0-9_.]{2,30}/);

      rowsToAdd.push([
        id,
        msg.getDate().toISOString(),
        hbMatch ? hbMatch[0] : '',
        pick(body, ['Client Name', 'Full Name', 'Name']),
        pick(body, ['Partner Name', 'Partner', 'Fiancé', 'Fiance']),
        pick(body, ['Instagram', 'IG']) || (igMatch ? igMatch[0] : ''),
        pick(body, ['Email']) || msg.getReplyTo() || '',
        pick(body, ['Phone', 'Phone Number']),
        pick(body, ['Session Type', 'Project Type', 'Event Type']),
        pick(body, ['What stood out', 'What drew you']),
        pick(body, ['Referral Source', 'How did you hear', 'Referred by']),
        pick(body, ['Desired Date', 'Event Date', 'Wedding Date', 'Date']),
        pick(body, ['Location', 'Venue']),
        pick(body, ['Budget', 'Estimated Budget']),
        pick(body, ['Planner', 'Coordinator']),
        pick(body, ['Pinterest']) || (pinMatch ? pinMatch[0] : ''),
        pick(body, ['Message', 'Tell us more', 'Notes']) || body.slice(0, 1200)
      ]);
      seenIds.add(id);
    }
  }

  if (rowsToAdd.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAdd.length, HEADERS.length).setValues(rowsToAdd);
  }
}`;

export default function HoneyBookImportView({
  existingClients,
  onImportClients,
  onCancel
}: HoneyBookImportViewProps) {
  const [mode, setMode] = useState<ParserMode>('csv');
  const [rawInput, setRawInput] = useState('');
  const [workbookData, setWorkbookData] = useState<WorkbookSheetData | null>(null);
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({});
  const [drafts, setDrafts] = useState<ParsedClientDraft[]>([]);
  const [parseError, setParseError] = useState('');
  const [isLoadingAttached, setIsLoadingAttached] = useState(false);

  const [leftPaneWidth, setLeftPaneWidth] = useState<number>(460);
  const [previewHeight, setPreviewHeight] = useState<number>(460);
  const [showAppsScriptGuide, setShowAppsScriptGuide] = useState<boolean>(false);
  const [copiedTarget, setCopiedTarget] = useState<'headers' | 'script' | null>(null);

  const handleCopyText = async (text: string, target: 'headers' | 'script') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 2000);
    } catch {
      // Clipboard blocked in current context
    }
  };

  const modeTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previewRowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  const applyTabularSheet = (headers: string[], rows: string[][], label?: string) => {
    if (headers.length === 0 || rows.length === 0) {
      setParseError('No data rows detected. Ensure your sheet includes a header row and at least one client row.');
      setCsvHeaders(headers);
      setCsvRows([]);
      setDrafts([]);
      return;
    }
    const detected = autoDetectColumnMapping(headers);
    setCsvHeaders(headers);
    setCsvRows(rows);
    setColumnMapping(detected);
    const built = buildDraftsFromCSV(rows, detected, existingClients);
    setDrafts(built);
    if (label) setSourceLabel(label);
  };

  const handleParseInput = (inputOverride?: string, modeOverride?: ParserMode, labelOverride?: string) => {
    const text = inputOverride !== undefined ? inputOverride : rawInput;
    const activeMode = modeOverride || mode;
    setParseError('');
    setWorkbookData(null);
    setActiveSheetName('');

    if (!text.trim()) {
      setDrafts([]);
      setCsvHeaders([]);
      setCsvRows([]);
      setSourceLabel('');
      return;
    }

    try {
      if (activeMode === 'csv') {
        const { headers, rows } = parseDelimitedText(text);
        applyTabularSheet(headers, rows, labelOverride || 'CSV / Delimited Data');
      } else if (activeMode === 'json') {
        setCsvHeaders([]);
        setCsvRows([]);
        const parsed = parseHoneyBookJSON(text, existingClients);
        if (parsed.length === 0) {
          setParseError('JSON parsed, but no client records were found.');
        }
        setDrafts(parsed);
        setSourceLabel(labelOverride || 'JSON / Webhook Payload');
      } else {
        setCsvHeaders([]);
        setCsvRows([]);
        const parsed = parseHoneyBookRawText(text, existingClients);
        if (parsed.length === 0) {
          setParseError('Could not extract client details from the pasted text.');
        }
        setDrafts(parsed);
        setSourceLabel(labelOverride || 'Raw Inquiry Text');
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse HoneyBook data.');
      setDrafts([]);
    }
  };

  const handleSelectWorkbookSheet = (sheetName: string, wb: WorkbookSheetData) => {
    const sheet = wb.sheets[sheetName];
    if (!sheet) return;
    setActiveSheetName(sheetName);
    setParseError('');
    applyTabularSheet(sheet.headers, sheet.rows, `Workbook Tab: ${sheetName}`);
  };

  const handleMappingChange = (field: FieldKey, colIdxStr: string) => {
    const nextMapping: ColumnMapping = { ...columnMapping };
    if (colIdxStr === '') {
      delete nextMapping[field];
    } else {
      nextMapping[field] = Number(colIdxStr);
    }
    setColumnMapping(nextMapping);
    const rebuilt = buildDraftsFromCSV(csvRows, nextMapping, existingClients);
    setDrafts(rebuilt);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setParseError('');

    const lowerName = file.name.toLowerCase();

    try {
      if (
        lowerName.endsWith('.xlsx') ||
        lowerName.endsWith('.xls') ||
        lowerName.endsWith('.xlsm') ||
        lowerName.endsWith('.ods')
      ) {
        const buffer = await file.arrayBuffer();
        const wb = parseSpreadsheetWorkbook(buffer);
        if (wb.sheetNames.length === 0) {
          setParseError('No worksheets were found inside this workbook.');
          return;
        }
        setMode('csv');
        setRawInput('');
        setWorkbookData(wb);
        handleSelectWorkbookSheet(wb.selectedSheet, wb);
      } else {
        const content = await file.text();
        const inferredMode: ParserMode = lowerName.endsWith('.json') ? 'json' : 'csv';
        setMode(inferredMode);
        setRawInput(content);
        handleParseInput(content, inferredMode, file.name);
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to read uploaded file.');
    }
  };

  const handleLoadAttachedSheet = async () => {
    setIsLoadingAttached(true);
    setParseError('');
    try {
      const response = await fetch(ATTACHED_INQUIRIES_URL);
      if (!response.ok) {
        throw new Error(`Could not load attached Inquiries sheet (${response.status})`);
      }
      const csvText = await response.text();
      setMode('csv');
      setRawInput(csvText);
      handleParseInput(csvText, 'csv', 'Sample Inquiries Sheet (50 rows in attached file)');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to fetch attached Inquiries sheet.');
    } finally {
      setIsLoadingAttached(false);
    }
  };

  const toggleDraftSelection = (tempId: string) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, selected: !d.selected } : d))
    );
  };

  const toggleSelectAll = (checked: boolean) => {
    setDrafts((prev) => prev.map((d) => ({ ...d, selected: checked })));
  };

  const selectedCount = useMemo(
    () => drafts.filter((d) => d.selected).length,
    [drafts]
  );

  const duplicateCount = useMemo(
    () => drafts.filter((d) => d.isDuplicate).length,
    [drafts]
  );

  const handleCommitImport = () => {
    const chosen = drafts.filter((d) => d.selected);
    if (chosen.length === 0) return;

    const payload: Omit<ClientRecord, 'id' | 'createdAt'>[] = chosen.map((d) => ({
      messageId: d.messageId,
      honeybookUrl: d.honeybookUrl,
      name: d.name,
      partnerName: d.partnerName,
      email: d.email,
      phone: d.phone,
      instagram: d.instagram,
      location: d.location,
      dateInquired: d.dateInquired,
      sessionDate: d.sessionDate,
      sessionType: d.sessionType,
      status: d.status,
      tags: d.tags,
      budget: d.budget,
      packageValue: d.packageValue,
      referralSource: d.referralSource,
      planner: d.planner,
      pinterest: d.pinterest,
      whatStoodOut: d.whatStoodOut,
      source: 'HoneyBook',
      notes: d.notes
    }));

    onImportClients(payload);
  };

  const handleModeTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % PARSER_MODES.length;
      setMode(PARSER_MODES[next].key);
      setParseError('');
      modeTabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (idx - 1 + PARSER_MODES.length) % PARSER_MODES.length;
      setMode(PARSER_MODES[prev].key);
      setParseError('');
      modeTabRefs.current[prev]?.focus();
    }
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header & Extraction Playbook */}
      <div className="border-b border-[#CBD5E1] dark:border-[#32323B] pb-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#141416] dark:text-white tracking-tight">
              HoneyBook CRM &amp; Sheet Loader
            </h1>
            <p className="text-sm text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
              Upload your full <span className="font-medium text-[#141416] dark:text-white">Inquiries</span> spreadsheet (.xlsx, .xls, or .csv — unlimited rows), paste HoneyBook rows, or load the attached 50-row sample sheet.
            </p>
          </div>
          <button
            type="button"
            disabled={isLoadingAttached}
            onClick={() => void handleLoadAttachedSheet()}
            className="w-full sm:w-auto rounded-md px-4 py-2.5 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] disabled:opacity-60 text-xs font-semibold text-white dark:text-[#141416] transition-colors cursor-pointer self-start md:self-auto whitespace-nowrap shadow-xs"
          >
            {isLoadingAttached ? 'Loading Sample Sheet...' : 'Load Sample Sheet (50 Rows)'}
          </button>
        </div>

        {/* 3 Practical Ways to Pull Data from HoneyBook */}
        <div className="grid grid-cols-1 md:grid-cols-3 rounded-lg border border-[#CBD5E1] dark:border-[#32323B] divide-y md:divide-y-0 md:divide-x divide-[#CBD5E1] dark:divide-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)]">
          <div className="p-5 space-y-1.5">
            <div className="text-xs font-mono text-[#2563EB] dark:text-[#60A5FA]">01. Workbook &amp; CSV</div>
            <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
              Inquiries Tab Auto-Detect
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
              Upload your Excel workbook (.xlsx / .xls) or .csv export with no row limit. Any tab named Inquiries is selected automatically across all 17 fields.
            </p>
          </div>
          <div className="p-5 space-y-1.5">
            <div className="text-xs font-mono text-[#2563EB] dark:text-[#60A5FA]">02. Live Pipeline</div>
            <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
              Zapier / Make → Sheets or JSON
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
              Connect HoneyBook lead triggers into Google Sheets or JSON webhooks to continuously capture partner names, Instagram handles, referral sources, budgets, and venues.
            </p>
          </div>
          <div className="p-5 space-y-1.5">
            <div className="text-xs font-mono text-[#DC2626] dark:text-[#F87171]">03. Single Lead</div>
            <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
              Paste Inquiry Notification
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
              Copy text from a HoneyBook inquiry email or lead card and switch to Raw Text below to extract contacts, @handles, dates, budgets, and venues.
            </p>
          </div>
        </div>

        {/* Refreshing Source Data from Gmail -> Google Action -> Drive */}
        <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#2C2C35] bg-[#FAFAFB] dark:bg-[#191920] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <RefreshCw size={14} className="text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
              <h2 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
                Refreshing Source Data (Gmail → Google Action → Drive)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowAppsScriptGuide((prev) => !prev)}
              className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] hover:border-[#2563EB] text-[11px] font-medium text-[#374151] dark:text-[#D4D4D8] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>{showAppsScriptGuide ? 'Hide Headers & Apps Script' : 'Show Headers & Apps Script'}</span>
              {showAppsScriptGuide ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-[#141416] dark:text-white">
                1. Run the Gmail → Sheets Action
              </div>
              <p className="text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
                Open your Inquiries Google Sheet in Drive (or <span className="font-mono text-[#141416] dark:text-[#E4E4E7]">script.google.com</span>) and run the Gmail sync action. It reads new HoneyBook inquiry emails by <span className="font-mono">messageId</span>, skips existing rows, and appends fresh leads to the <span className="font-semibold text-[#141416] dark:text-white">Inquiries</span> tab.
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-[#141416] dark:text-white">
                2. Export &amp; Upload Updated Sheet
              </div>
              <p className="text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
                In Google Sheets click <span className="font-medium text-[#141416] dark:text-white">File → Download → .xlsx</span> (or <span className="font-medium text-[#141416] dark:text-white">.csv</span>) and drop it below. Existing rows show <span className="font-medium text-[#141416] dark:text-white">Already in ledger</span> and stay unchecked so your edits, map pins, and gallery covers are never overwritten.
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-[#141416] dark:text-white">
                3. Push Updated Catalog to Drive
              </div>
              <p className="text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
                Once your new clients are imported, open <span className="font-semibold text-[#141416] dark:text-white">Drive Sync</span> in the top bar and click <span className="font-semibold text-[#141416] dark:text-white">Save to Drive</span> so <span className="font-mono">Client Ledger Catalog.json</span> updates across all devices.
              </p>
            </div>
          </div>

          {showAppsScriptGuide && (
            <div className="px-5 pb-5 pt-3 border-t border-[#E2E8F0] dark:border-[#2C2C35] space-y-4 bg-[#FAFAFB]/60 dark:bg-[#141418]/70">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#374151] dark:text-[#D4D4D8]">
                    Expected 17-Column Google Sheet Headers (<span className="font-mono">Inquiries</span> tab)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(EXPECTED_HEADERS_CSV, 'headers')}
                    className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:border-[#2563EB] text-[11px] font-medium text-[#141416] dark:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedTarget === 'headers' ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    {copiedTarget === 'headers' ? 'Copied Headers' : 'Copy Headers'}
                  </button>
                </div>
                <pre className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-white dark:bg-[#111115] p-2.5 text-[11px] font-mono text-[#374151] dark:text-[#D4D4D8] overflow-x-auto select-all">
                  {EXPECTED_HEADERS_CSV}
                </pre>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#374151] dark:text-[#D4D4D8]">
                    Starter Google Apps Script Action (<span className="font-mono">Extensions → Apps Script</span> inside your Sheet)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(STARTER_APPS_SCRIPT, 'script')}
                    className="rounded-md px-2.5 py-1 border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:border-[#2563EB] text-[11px] font-medium text-[#141416] dark:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedTarget === 'script' ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    {copiedTarget === 'script' ? 'Copied Apps Script' : 'Copy Apps Script'}
                  </button>
                </div>
                <pre className="rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-white dark:bg-[#111115] p-3 text-[11px] font-mono text-[#374151] dark:text-[#D4D4D8] overflow-x-auto max-h-56">
                  {STARTER_APPS_SCRIPT}
                </pre>
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Tip: In Apps Script, open <span className="font-semibold">Triggers</span> (clock icon) and add a time-driven trigger for <span className="font-mono">syncHoneyBookGmailToSheet</span> (e.g., hourly or daily) so your Drive spreadsheet refreshes automatically in the background.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input & Resizable Preview Workspace */}
      <div className="flex flex-col lg:flex-row gap-5 lg:gap-0 items-stretch">
        <div
          style={{ '--left-pane-w': `${leftPaneWidth}px` } as React.CSSProperties}
          className="w-full lg:w-[calc(var(--left-pane-w)*var(--ui-scale,1))] shrink-0 space-y-4 rounded-lg lg:rounded-r-none border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)] p-5"
        >
          <div role="tablist" aria-label="Import format" className="flex items-center gap-1 bg-[#F3F4F6] dark:bg-[#1E1E24] p-1 rounded-md">
            {PARSER_MODES.map((m, idx) => (
              <button
                key={m.key}
                ref={(el) => {
                  modeTabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={mode === m.key}
                onClick={() => {
                  setMode(m.key);
                  setParseError('');
                }}
                onKeyDown={(e) => handleModeTabKeyDown(e, idx)}
                className={`flex-1 py-2 px-2 rounded-md text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  mode === m.key
                    ? 'bg-white dark:bg-[#141418] text-[#141416] dark:text-white font-semibold shadow-xs'
                    : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white'
                }`}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>

          {/* File drop / upload button */}
          <label className="block rounded-md border border-dashed border-[#D1D5DB] dark:border-[#3F3F46] hover:border-[#2563EB] dark:hover:border-[#60A5FA] focus-within:border-[#2563EB] dark:focus-within:border-[#60A5FA] bg-[#FAFAFB] dark:bg-[#18181D] p-4 text-center cursor-pointer transition-colors">
            <input
              type="file"
              accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt,.json"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#141416] dark:text-white">
              <Upload size={14} className="text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Upload .XLSX, .XLS, .CSV, .TSV, or .JSON</span>
            </div>
          </label>

          {/* Workbook Sheet Tabs Switcher when an Excel file with tabs is loaded */}
          {workbookData && workbookData.sheetNames.length > 0 && (
            <div className="rounded-md border border-[#E5E7EB] dark:border-[#26262B] bg-[#FAFAFB] dark:bg-[#18181D] p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Table size={12} className="text-[#2563EB] dark:text-[#60A5FA]" />
                  Workbook Sheets
                </span>
                <span className="font-mono">
                  {workbookData.sheetNames.length} tab{workbookData.sheetNames.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {workbookData.sheetNames.map((sheetName) => {
                  const isActive = activeSheetName === sheetName;
                  return (
                    <button
                      key={sheetName}
                      type="button"
                      onClick={() => handleSelectWorkbookSheet(sheetName, workbookData)}
                      className={`px-2.5 py-1 rounded-md text-xs border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#141416] dark:bg-white border-[#141416] dark:border-white text-white dark:text-[#141416] font-medium'
                          : 'bg-white dark:bg-[#141418] border-[#E5E7EB] dark:border-[#26262B] text-[#374151] dark:text-[#D4D4D8] hover:border-[#2563EB]'
                      }`}
                    >
                      {sheetName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#D4D4D8] mb-1.5">
              {mode === 'csv'
                ? 'Or paste CSV / spreadsheet rows'
                : mode === 'json'
                  ? 'Or paste JSON array / webhook payload'
                  : 'Paste HoneyBook inquiry email or lead notes'}
            </label>
            <textarea
              rows={8}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder={
                mode === 'csv'
                  ? 'messageId,receivedAt,honeybookUrl,clientName,partnerName,instagram,email,phone,sessionType,whatStoodOut,referralSource,desiredDate,location,budget,planner,pinterest,message'
                  : mode === 'json'
                    ? '[{"clientName": "Clara Vance", "phone": "415-890-3412", "instagram": "@claravance", "location": "Big Sur, CA"}]'
                    : 'Name: Clara Vance\nPartner: Julian Vance\nPhone: (415) 890-3412\nInstagram: @claravance\nLocation: Big Sur, CA\nSession Type: Wedding\nBudget: $5,500'
              }
              className="w-full rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-transparent focus:border-[#2563EB] focus:bg-white dark:focus:bg-[#141418] p-3 text-xs font-mono text-[#141416] dark:text-[#F4F4F5] placeholder-[#9CA3AF] focus:outline-none resize-y transition-colors"
            />
          </div>

          {parseError && (
            <div className="rounded-md border border-[#FECACA] dark:border-[#DC2626]/40 bg-[#FEF2F2] dark:bg-[#DC2626]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-[#F87171]">
              {parseError}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md px-4 py-2 border border-[#E5E7EB] dark:border-[#26262B] text-xs font-medium text-[#374151] dark:text-[#D4D4D8] hover:bg-[#F3F4F6] dark:hover:bg-[#1E1E24] cursor-pointer"
            >
              Back to Directory
            </button>
            <button
              type="button"
              onClick={() => handleParseInput()}
              className="rounded-md px-5 py-2 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] text-white dark:text-[#141416] text-xs font-semibold transition-colors cursor-pointer"
            >
              Parse Records
            </button>
          </div>
        </div>

        <ResizeHandle
          direction="vertical"
          value={leftPaneWidth}
          min={340}
          max={720}
          onChange={setLeftPaneWidth}
          onReset={() => setLeftPaneWidth(460)}
          label="Resize import source panel width"
        />

        {/* Right Side: Column Mapper (for CSV/Sheets) & Preview Table */}
        <div className="flex-1 min-w-0 space-y-5 lg:pl-4">
          {mode === 'csv' && csvHeaders.length > 0 && (
            <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
                  Column Mapping
                </h3>
                <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA]">
                  {csvHeaders.length} columns detected · {csvRows.length} rows read
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {MAPPABLE_FIELDS.map((field) => (
                  <div key={field}>
                    <label className="block text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mb-1 truncate">
                      {FIELD_LABELS[field]}
                    </label>
                    <select
                      value={columnMapping[field] !== undefined ? String(columnMapping[field]) : ''}
                      onChange={(e) => handleMappingChange(field, e.target.value)}
                      className="w-full rounded-md bg-[#F3F4F6] dark:bg-[#1E1E24] border border-[#E2E8F0] dark:border-[#2C2C35] focus:border-[#2563EB] px-2.5 py-1.5 text-xs text-[#141416] dark:text-[#F4F4F5] focus:outline-none"
                    >
                      <option value="">— Ignore —</option>
                      {csvHeaders.map((header, idx) => (
                        <option key={`${header}-${idx}`} value={String(idx)}>
                          {header || `Column ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Parsed Records Preview */}
          <div>
            <div className="rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#CBD5E1] dark:border-[#32323B] flex flex-wrap items-center justify-between gap-4 bg-[#FAFAFB] dark:bg-[#191920]">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-display text-sm font-semibold text-[#141416] dark:text-white">
                    Parsed Preview
                  </h3>
                  {sourceLabel && (
                    <span className="text-xs text-[#2563EB] dark:text-[#60A5FA] font-mono">
                      {sourceLabel}
                    </span>
                  )}
                  <span className="text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#A1A1AA]">
                    {selectedCount} of {drafts.length} selected
                    {duplicateCount > 0 ? ` · ${duplicateCount} already in ledger` : ''}
                  </span>
                </div>
                {drafts.length > 0 && (
                  <div className="flex items-center gap-3 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSelectAll(true)}
                      className="text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSelectAll(false)}
                      className="text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#141416] dark:hover:text-white cursor-pointer"
                    >
                      None
                    </button>
                  </div>
                )}
              </div>

              {drafts.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Upload your full HoneyBook .xlsx / .csv sheet or click{' '}
                  <span className="font-semibold text-[#141416] dark:text-white">
                    Load Sample Sheet (50 Rows)
                  </span>{' '}
                  to preview and import your client rows.
                </div>
              ) : (
                <div style={{ maxHeight: `calc(${previewHeight}px * var(--ui-scale, 1))` }} className="overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-[#E5E7EB] dark:border-[#26262B] bg-[#FAFAFB] dark:bg-[#18181D] text-[#6B7280] dark:text-[#A1A1AA]">
                        <th className="py-2.5 px-3 w-8"></th>
                        <th className="py-2.5 px-3 font-semibold">Client &amp; Partner</th>
                        <th className="py-2.5 px-3 font-semibold">Contact &amp; IG</th>
                        <th className="py-2.5 px-3 font-semibold">Location</th>
                        <th className="py-2.5 px-3 font-semibold">Session &amp; Dates</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Budget / Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#222228]">
                      {drafts.map((draft, idx) => (
                        <tr
                          key={draft.tempId}
                          ref={(el) => {
                            previewRowRefs.current[idx] = el;
                          }}
                          tabIndex={0}
                          onClick={() => toggleDraftSelection(draft.tempId)}
                          onKeyDown={(e) => {
                            if (e.key === ' ' || e.key === 'Enter') {
                              e.preventDefault();
                              toggleDraftSelection(draft.tempId);
                            } else if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              const next = Math.min(drafts.length - 1, idx + 1);
                              previewRowRefs.current[next]?.focus();
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              const prev = Math.max(0, idx - 1);
                              previewRowRefs.current[prev]?.focus();
                            }
                          }}
                          className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A1A20] cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB] dark:focus-visible:outline-[#60A5FA]"
                        >
                          <td className="py-3 px-3 align-top text-[#2563EB] dark:text-[#60A5FA]">
                            {draft.selected ? (
                              <CheckSquare size={15} />
                            ) : (
                              <Square size={15} className="text-[#D1D5DB] dark:text-[#52525B]" />
                            )}
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-display text-sm font-semibold text-[#141416] dark:text-white">
                              {draft.name}
                              {draft.partnerName && (
                                <span className="text-[#6B7280] dark:text-[#A1A1AA] font-normal text-xs">
                                  {' '}
                                  &amp; {draft.partnerName}
                                </span>
                              )}
                            </div>
                            {draft.isDuplicate && (
                              <span className="text-[11px] text-[#DC2626] dark:text-[#F87171]">
                                Matches existing client
                              </span>
                            )}
                            {draft.tags.length > 0 && (
                              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                                {draft.tags.map((t) => `#${t}`).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top font-mono text-[11px] space-y-0.5">
                            <div className="text-[#141416] dark:text-white">{draft.phone || '—'}</div>
                            <div className="text-[#6B7280] dark:text-[#A1A1AA] truncate max-w-[170px]">
                              {draft.instagram || draft.email || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top text-[#374151] dark:text-[#D4D4D8] max-w-[170px]">
                            <div className="truncate" title={draft.location}>
                              {draft.location || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-medium text-[#141416] dark:text-white">{draft.sessionType}</div>
                            <div className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#A1A1AA]">
                              Inq {draft.dateInquired}
                              {draft.sessionDate ? ` · Shoot ${draft.sessionDate}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top text-right">
                            <div className="font-mono text-[#141416] dark:text-white">
                              {draft.budget || (draft.packageValue !== undefined ? `$${draft.packageValue.toLocaleString()}` : '—')}
                            </div>
                            <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                              {draft.referralSource || draft.status}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {drafts.length > 0 && (
                <div className="px-5 py-4 border-t border-[#E5E7EB] dark:border-[#26262B] bg-[#FAFAFB] dark:bg-[#18181D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Unique venues will be pinned automatically when you open Client Map.
                  </span>
                  <button
                    type="button"
                    disabled={selectedCount === 0}
                    onClick={handleCommitImport}
                    className="rounded-md px-5 py-2 bg-[#141416] dark:bg-white hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] disabled:opacity-40 text-white dark:text-[#141416] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Import {selectedCount} Client{selectedCount === 1 ? '' : 's'}
                  </button>
                </div>
              )}
            </div>
            {drafts.length > 0 && (
              <ResizeHandle
                direction="horizontal"
                value={previewHeight}
                min={220}
                max={820}
                onChange={setPreviewHeight}
                onReset={() => setPreviewHeight(460)}
                label="Resize preview table height"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
