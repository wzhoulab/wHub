/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @author Mouss <Deltablot>
 * @copyright 2025 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

import { read, utils, write } from '@e965/xlsx';
import type { WorkBook, WorkSheet } from '@e965/xlsx';
import { Action, FileType, Model } from './interfaces';
import { askFileName, getNewIdFromPostRequest } from './misc';
import { notify } from './notify';
import { getBookType, getMime, inferFileTypeFromName } from './spreadsheet-formats';

type Cell = string | number | boolean | null;
export type SpreadsheetWorksheet = {
  name: string;
  data: Cell[][];
  styles?: Record<string, string>;
  merges?: Record<string, [number, number]>;
};
export type SpreadsheetWorkbook = SpreadsheetWorksheet[];
const MAX_SPREADSHEET_CELLS = 1_000_000;
const MAX_SPREADSHEET_ROWS = 100_000;
const MAX_WORKSHEETS = 1_000;
const MAX_CELL_LENGTH = 1_000_000;
const RESPONSE_TIMEOUT_MS = 10_000;
let spreadsheetPortPromise: Promise<MessagePort> | null = null;

export const isSpreadsheetIframeMessage = (event: MessageEvent, iframeWindow: Window | null): boolean => {
  // The iframe may be sandboxed with or without allow-same-origin depending on
  // fullscreen support, so accept both its opaque origin and the app origin.
  return event.source === iframeWindow
    && (event.origin === 'null' || event.origin === window.location.origin);
};

// save current spreadsheet as a new attachment
export async function saveAsAttachment(workbook: SpreadsheetWorkbook, entityType: string, entityId: number, fileName?: string): Promise<{ id:number; name:string } | void> {
  const raw = fileName?.trim() || askFileName(FileType.Xlsx);
  if (!raw) return;
  return uploadWorkbook(workbook, ensureExtensionExists(raw), entityType, entityId);
}

// replace an existing attachment with current spreadsheet
export async function replaceAttachment(workbook: SpreadsheetWorkbook, entityType: string, entityId: number, uploadId: number, currentName: string): Promise<{id:number; name:string} | void> {
  if (!uploadId || !currentName) return;
  return uploadWorkbook(workbook, currentName, entityType, entityId, uploadId);
}

// import file from computer: convert to spreadsheet
export async function fileToWorkbook(file: File): Promise<SpreadsheetWorkbook> {
  const buffer = await file.arrayBuffer();
  return parseFileToWorkbook(buffer, inferFileTypeFromName(file.name));
}

// CSV has no cell type information. Parsing it as a raw string grid preserves
// scientific identifiers such as "0094" instead of inferring the number 94.
const parseCsvGrid = (text: string): Cell[][] => {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let field = '';
  let quoted = false;
  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      pushField();
    } else if (char === '\n') {
      pushRow();
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) pushRow();
  if (rows.length === 0) return [];
  const width = Math.max(...rows.map(cells => cells.length));
  const normalized = rows.map(cells => cells.length === width ? cells : [...cells, ...Array(width - cells.length).fill('')]);
  if (normalized.length > MAX_SPREADSHEET_ROWS
    || normalized.length * width > MAX_SPREADSHEET_CELLS
    || normalized.some(cells => cells.some(cell => typeof cell === 'string' && cell.length > MAX_CELL_LENGTH))) {
    throw new Error('Uploaded worksheet exceeds spreadsheet limits.');
  }
  return normalized;
};

const sheetToSpreadsheetData = (worksheet: WorkSheet): Cell[][] => {
  const ref = worksheet['!ref'];
  if (!ref) return [];
  const range = utils.decode_range(ref);
  // Keep the original coordinates so formula references retain their meaning.
  const rowCount = range.e.r + 1;
  const columnCount = range.e.c + 1;
  if (rowCount > MAX_SPREADSHEET_ROWS || rowCount * columnCount > MAX_SPREADSHEET_CELLS) {
    throw new Error('Uploaded worksheet exceeds spreadsheet limits.');
  }
  const data = utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: true,
    range: { s: { r: 0, c: 0 }, e: range.e },
  }) as Cell[][];
  for (const address of Object.keys(worksheet)) {
    if (address.startsWith('!')) continue;
    const formula = worksheet[address]?.f;
    if (typeof formula !== 'string') continue;
    const { r, c } = utils.decode_cell(address);
    if (r < 0 || c < 0 || r >= rowCount || c >= columnCount) continue;
    while (data.length <= r) data.push([]);
    while (data[r].length <= c) data[r].push('');
    data[r][c] = `=${formula}`;
  }
  return data;
};

function parseFileToWorkbook(buffer: ArrayBuffer, fileType: FileType): SpreadsheetWorkbook {
  if (fileType === FileType.Csv) {
    return [{ name: 'Sheet1', data: parseCsvGrid(new TextDecoder().decode(buffer)) }];
  }
  const wb = read(buffer, { type: 'array' });
  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('No sheets found in uploaded file.');
  }
  const workbook = wb.SheetNames.map(name => {
    const ws = wb.Sheets[name];
    if (!ws) throw new Error(`Failed to load worksheet ${name}.`);
    const worksheet: SpreadsheetWorksheet = {
      name,
      data: sheetToSpreadsheetData(ws),
    };
    if (Array.isArray(ws['!merges']) && ws['!merges'].length > 0) {
      worksheet.merges = {};
      for (const merge of ws['!merges']) {
        const address = utils.encode_cell({ r: merge.s.r, c: merge.s.c });
        worksheet.merges[address] = [merge.e.c - merge.s.c + 1, merge.e.r - merge.s.r + 1];
      }
    }
    return worksheet;
  });
  if (!isValidWorkbook(workbook)) {
    throw new Error('Uploaded workbook exceeds spreadsheet limits.');
  }
  return workbook;
}

export async function loadInSpreadsheetEditor(storage: string, path: string, name: string, uploadId: number): Promise<boolean> {
  try {
    const res = await fetch(`app/download.php?f=${encodeURIComponent(path)}&storage=${storage}`, {
      headers: new Headers({ 'cache-control': 'no-cache' }),
    });
    if (!res.ok) throw new Error('Failed to fetch uploaded file.');
    const buffer = await res.arrayBuffer();
    const workbook = parseFileToWorkbook(buffer, inferFileTypeFromName(name));
    const port = await getSpreadsheetEditorPort();
    port.postMessage({ type: 'jss-load-workbook', detail: { workbook, name, uploadId } });
    return true;
  } catch (e) {
    notify.error(e.message || 'Unexpected error while loading spreadsheet.');
    return false;
  }
}

// helpers
const getSpreadsheetEditorPort = (): Promise<MessagePort> => {
  if (spreadsheetPortPromise) return spreadsheetPortPromise;
  const iframe = document.getElementById('spreadsheetIframe') as HTMLIFrameElement;
  const iframeWindow = iframe?.contentWindow;
  if (!iframeWindow) return Promise.reject(new Error('Spreadsheet editor is not available.'));

  const connection = new Promise<MessagePort>((resolve, reject) => {
    let channel: MessageChannel | null = null;
    let portMessageHandler: ((event: MessageEvent) => void) | null = null;
    const cleanup = () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
      iframe.removeEventListener('load', ping);
      window.removeEventListener('message', onMessage);
      if (channel && portMessageHandler) {
        channel.port1.removeEventListener('message', portMessageHandler);
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (!isSpreadsheetIframeMessage(event, iframeWindow)) return;
      if (event.data?.type !== 'jss-ready') return;
      window.clearInterval(interval);
      iframe.removeEventListener('load', ping);
      window.removeEventListener('message', onMessage);
      channel = new MessageChannel();
      portMessageHandler = (portEvent: MessageEvent) => {
        if (portEvent.data?.type !== 'jss-connected') return;
        cleanup();
        channel.port1.start();
        resolve(channel.port1);
      };
      channel.port1.addEventListener('message', portMessageHandler);
      channel.port1.start();
      iframeWindow.postMessage({ type: 'jss-connect' }, '*', [channel.port2]);
    };
    const ping = () => iframeWindow.postMessage({ type: 'jss-ping' }, '*');
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Spreadsheet editor did not become ready.'));
    }, RESPONSE_TIMEOUT_MS);
    const interval = window.setInterval(ping, 250);

    window.addEventListener('message', onMessage);
    iframe.addEventListener('load', ping, { once: true });
    ping();
  });
  spreadsheetPortPromise = connection.catch(error => {
    spreadsheetPortPromise = null;
    throw error;
  });
  return spreadsheetPortPromise;
};

export async function listenForSpreadsheetMessages(listener: (event: MessageEvent) => void): Promise<void> {
  const port = await getSpreadsheetEditorPort();
  port.addEventListener('message', listener);
  port.start();
}

export async function sendSpreadsheetMessage(message: object): Promise<void> {
  const port = await getSpreadsheetEditorPort();
  port.postMessage(message);
}

/**
 * Post a spreadsheet command and wait for its narrow application acknowledgement.
 * Used for loading a persisted workbook: receipt is not proof that the iframe
 * actually mounted the intended data.
 */
export async function sendSpreadsheetMessageAndWait(message: object, responseType: string): Promise<void> {
  const port = await getSpreadsheetEditorPort();
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout);
      port.removeEventListener('message', onMessage);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== responseType || event.data.requestId !== requestId) return;
      cleanup();
      resolve();
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('The Spreadsheet editor did not apply the saved workbook. Reload this page before saving; the persisted workbook is unchanged.'));
    }, RESPONSE_TIMEOUT_MS);
    port.addEventListener('message', onMessage);
    port.start();
    port.postMessage({ ...message, requestId });
  });
}

const isCell = (value: unknown): value is Cell => {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
};

const isValidWorkbook = (value: unknown): value is SpreadsheetWorkbook => {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_WORKSHEETS) return false;
  let cellCount = 0;
  const worksheetNames = new Set<string>();
  for (const worksheet of value) {
    if (!worksheet || typeof worksheet !== 'object') return false;
    if (typeof worksheet.name !== 'string' || !worksheet.name || worksheet.name.length > 31) return false;
    /* eslint-disable quotes */
    const hasInvalidName = /[:\\/?*[\]]/.test(worksheet.name)
      || worksheet.name.startsWith("'")
      || worksheet.name.endsWith("'");
    /* eslint-enable quotes */
    if (hasInvalidName) return false;
    const normalizedName = worksheet.name.toLowerCase();
    if (normalizedName === 'history' || worksheetNames.has(normalizedName)) return false;
    worksheetNames.add(normalizedName);
    if (worksheet.styles !== undefined && (typeof worksheet.styles !== 'object' || Array.isArray(worksheet.styles) || worksheet.styles === null)) return false;
    if (worksheet.merges !== undefined && (typeof worksheet.merges !== 'object' || Array.isArray(worksheet.merges) || worksheet.merges === null)) return false;
    if (!Array.isArray(worksheet.data) || worksheet.data.length > MAX_SPREADSHEET_ROWS) return false;
    for (const row of worksheet.data) {
      if (!Array.isArray(row)) return false;
      cellCount += row.length;
      if (cellCount > MAX_SPREADSHEET_CELLS) return false;
      for (const cell of row) {
        if (!isCell(cell)) return false;
        if (typeof cell === 'string' && cell.length > MAX_CELL_LENGTH) return false;
        if (typeof cell === 'number' && !Number.isFinite(cell)) return false;
      }
    }
  }
  return true;
};

export async function commitSpreadsheetEdit(): Promise<void> {
  const port = await getSpreadsheetEditorPort();
  const requestId = crypto.randomUUID();
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout);
      port.removeEventListener('message', onMessage);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'jss-commit-done' || event.data.requestId !== requestId) return;
      cleanup();
      resolve();
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Spreadsheet editor did not acknowledge the active cell.'));
    }, RESPONSE_TIMEOUT_MS);
    port.addEventListener('message', onMessage);
    port.postMessage({ type: 'jss-commit', requestId });
  });
}

export async function requestSpreadsheetWorkbook(): Promise<SpreadsheetWorkbook> {
  const port = await getSpreadsheetEditorPort();
  const requestId = crypto.randomUUID();
  return new Promise<SpreadsheetWorkbook>((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout);
      port.removeEventListener('message', onMessage);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'jss-workbook-response' || event.data.requestId !== requestId) return;
      cleanup();
      if (!isValidWorkbook(event.data.workbook)) {
        reject(new Error('Spreadsheet editor returned invalid data.'));
        return;
      }
      resolve(event.data.workbook);
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Spreadsheet editor did not respond.'));
    }, RESPONSE_TIMEOUT_MS);

    port.addEventListener('message', onMessage);
    port.postMessage({ type: 'jss-workbook-request', requestId });
  });
}

async function postAndReturnId(file: File, url: string, action?: Action): Promise<number> {
  const fd = new FormData();
  fd.append('file', file);
  if (action) fd.append('action', action);
  const res = await fetch(url, { method: 'POST', body: fd });
  if (!res.ok) {
    const msg = `Upload failed (${res.status})`;
    notify.error(msg);
    throw new Error(msg);
  }
  notify.success();
  return getNewIdFromPostRequest(res);
}

// default to xlsx if extension missing
const ensureExtensionExists = (name: string): string => {
  return /\.[^./\\]+$/.test(name) ? name : `${name}.xlsx`;
};

const uploadUrl = (entityType: string, entityId: number, uploadId?: number): string => {
  const base = `api/v2/${entityType}/${entityId}/${Model.Upload}`;
  return uploadId ? `${base}/${uploadId}` : base;
};

const wbFromSpreadsheet = (workbook: SpreadsheetWorkbook): WorkBook => {
  const wb = utils.book_new();
  workbook.forEach(worksheet => {
    const data = worksheet.data.map(row => row.map(cell => {
      return typeof cell === 'string' && cell.length > 1 && cell.startsWith('=')
        ? { t: 'n' as const, f: cell.slice(1) }
        : cell;
    }));
    const sheet = utils.aoa_to_sheet(data);
    if (worksheet.merges) {
      sheet['!merges'] = Object.entries(worksheet.merges).map(([address, [colspan, rowspan]]) => {
        const { r, c } = utils.decode_cell(address);
        return { s: { r, c }, e: { r: r + rowspan - 1, c: c + colspan - 1 } };
      });
    }
    utils.book_append_sheet(wb, sheet, worksheet.name);
  });
  return wb;
};

const fileFromWB = (wb: WorkBook, name: string) => {
  const fileType = inferFileTypeFromName(name);
  const bookType = getBookType(fileType);
  const mime = getMime(fileType);
  const bin = write(wb, { bookType, type: 'array' });
  return new File([bin], name, { type: mime });
};

// upload to eLab as attachment (save/replace)
async function uploadWorkbook(workbook: SpreadsheetWorkbook, name: string, entityType: string, entityId: number, uploadId?: number): Promise<{ id: number; name: string } | void> {
  if (!workbook?.length) return;
  if (!isValidWorkbook(workbook)) {
    throw new Error('Spreadsheet contains invalid data or worksheet names.');
  }
  if (inferFileTypeFromName(name) === FileType.Csv && workbook.length > 1) {
    throw new Error('CSV files can contain only one worksheet. Save the spreadsheet as XLSX to preserve all worksheets.');
  }
  const wb = wbFromSpreadsheet(workbook);
  const file = fileFromWB(wb, name);
  const url = uploadUrl(entityType, entityId, uploadId);
  const id = await postAndReturnId(file, url, uploadId ? Action.Replace : undefined);
  return { id, name };
}
