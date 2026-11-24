/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */
import $ from 'jquery';
import { Action as MalleAction, Malle } from '@deltablot/malle';
import '@fancyapps/fancybox/dist/jquery.fancybox.js';
import { Action, Model } from './interfaces';
import {
  commitSpreadsheetEdit,
  listenForSpreadsheetMessages,
  loadInSpreadsheetEditor,
  replaceAttachment,
  requestSpreadsheetWorkbook,
  saveAsAttachment,
  sendSpreadsheetMessage,
  sendSpreadsheetMessageAndWait,
} from './spreadsheet-utils';
import type { SpreadsheetWorkbook } from './spreadsheet-utils';
import { ensureTogglableSectionIsOpen, relativeMoment, reloadElements } from './misc';
import DOMPurify from 'dompurify';
import { displayPlasmidViewer } from './ove';
import { displayMoleculeViewer, get3dmol } from './3dmol';
import i18next from './i18n';
import { ApiC } from './api';
import { updateExperimentMetadata } from './experiment-metadata';
import { marked } from 'marked';
import Prism from 'prismjs';
import { Uploader } from './uploader';
import { entity } from './getEntity';
import { notify } from './notify';
import { read as readXlsx, utils as xlsxUtils } from '@e965/xlsx';
import { on } from './handlers';
type Cell = string | number | boolean | null;
let spreadsheetUpload: { id: number; name: string } | null = null;
let spreadsheetDirty = false;
let spreadsheetRevision = 0;
let spreadsheetDocumentRevision = 0;
let spreadsheetSaving = false;
let spreadsheetSavePromise: Promise<void> | null = null;
let spreadsheetConnected = false;
let spreadsheetLoadError = false;
type SpreadsheetPhase = 'connecting' | 'loading' | 'ready' | 'error';
let spreadsheetPhase: SpreadsheetPhase = 'connecting';
const spreadsheetIframe = document.getElementById('spreadsheetIframe') as HTMLIFrameElement;
const replaceSpreadsheetButton = document.getElementById('spreadsheetReplaceAttachment') as HTMLButtonElement;
const saveSpreadsheetButton = document.getElementById('spreadsheetSaveAsAttachment') as HTMLButtonElement;
const spreadsheetSaveState = document.getElementById('spreadsheetSaveState');
const isExperimentSpreadsheet = spreadsheetSaveState !== null;

const setSpreadsheetSaveState = (state: 'saved' | 'saving' | 'unsaved'): void => {
  if (!spreadsheetSaveState) return;
  spreadsheetSaveState.dataset.state = state;
  const label = spreadsheetSaveState.querySelector<HTMLElement>('.experiment-doc-save-label');
  if (label) {
    label.textContent = state === 'saving'
      ? spreadsheetSaveState.dataset.saving
      : state === 'saved' ? spreadsheetSaveState.dataset.saved : spreadsheetSaveState.dataset.unsaved;
  }
};

function processNewFilename(event, original: HTMLElement, parent: HTMLElement): void {
  if (event.key === 'Enter' || event.type === 'blur') {
    const newFilename = (event.target as HTMLInputElement).value;
    ApiC.patch(`${entity.type}/${entity.id}/${Model.Upload}/${event.target.dataset.id}`, {real_name: newFilename}).then(() => {
      event.target.remove();
      // change the link text with the new one
      original.textContent = newFilename;
      parent.prepend(original);
    });
  }
}

async function blob2table(blob: Blob, container: HTMLDivElement, sheetName: string | null = null) {
  let wb;
  if (blob.type.includes('text/csv') || blob.type === '') {
    const csv = await blob.text();
    // type string will read it as UTF-8
    wb = readXlsx(csv, { type: 'string' });
  } else {
    const ab = await blob.arrayBuffer();
    wb = readXlsx(ab, { type: 'array' });
  }
  const ws = wb.Sheets[sheetName || wb.SheetNames[0]];

  // 2D array: rows of values (strings, numbers, booleans, null)
  const rows: Cell[][] = xlsxUtils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });

  const table = document.createElement('table');
  table.classList.add('table');
  const tbody = document.createElement('tbody');

  for (const row of rows) {
    const tr = document.createElement('tr');
    for (const cell of row) {
      const td = document.createElement('td');
      td.textContent = cell == null ? '' : String(cell); // SAFE: no HTML parsing
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  container.replaceChildren(table);
}

on('rename-upload', (el: HTMLElement) => {
  // find the corresponding filename element
  // we replace the parent span to also remove the link for download
  const filenameLink = document.getElementById('upload-filename_' + el.dataset.uploadid);
  const filenameInput = document.createElement('input');
  filenameInput.dataset.id = el.dataset.uploadid;
  filenameInput.classList.add('form-control');
  filenameInput.value = filenameLink.textContent;
  const parentSpan = filenameLink.parentElement;
  parentSpan.classList.add('form-inline');
  filenameInput.addEventListener('blur', event => {
    processNewFilename(event, filenameLink, parentSpan);
  });
  filenameInput.addEventListener('keypress', event => {
    processNewFilename(event, filenameLink, parentSpan);
  });
  filenameLink.replaceWith(filenameInput);
  filenameInput.focus();
});

on('duplicate-upload', (el: HTMLElement) => {
  const uploadId = parseInt(el.dataset.uploadid, 10);
  ApiC.post(`${entity.type}/${entity.id}/${Model.Upload}/${uploadId}`, { action: Action.Duplicate })
    .then(() => reloadElements(['uploadsDiv']));
});

on('toggle-uploads-layout', (el: HTMLElement) => {
  ApiC.patch(`${Model.User}/me`, { notifOnSaved: 0, uploads_layout: el.dataset.targetLayout })
    // toggler needs to be reloaded too so the target value will be updated
    .then(() => reloadElements(['uploadsDiv', 'uploadsViewToggler']));
});

on('toggle-uploads-show-archived', () => {
  const url = new URL(window.location.href);
  const queryParams = new URLSearchParams(url.search);
  // set the state query param to include normal and archived
  if (queryParams.has('state')) {
    queryParams.delete('state');
  } else {
    queryParams.set('state', '1,2');
  }
  // Update the query parameters in the URL
  url.search = queryParams.toString();
  url.hash = 'filesDiv';
  const modifiedUrl = url.toString();
  window.location.replace(modifiedUrl);
});

on('replace-upload', (el: HTMLElement) => {
  document.getElementById('replaceUploadForm_' + el.dataset.uploadid).hidden = false;
});

on('more-info-upload', (el: HTMLElement) => {
  document.getElementById('moreInfo_' + el.dataset.uploadid).classList.remove('d-none');
});

on('open-in-nmrium', (el: HTMLElement) => {
  ApiC.get(`${entity.type}/${entity.id}/${Model.Upload}/${el.dataset.uploadid}?format=binary`).then(response => {
    response.text().then(content => {
      window.open(`https://www.nmrium.org/nmrium#?rawJcamp=${encodeURIComponent(content)}`, '_blank');
    });
  });
});

// SAVE MOL AS PNG
on('save-mol-as-png', (el: HTMLElement) => {
  const params = {
    'action': Action.CreateFromString,
    'file_type': 'png',
    'real_name': el.dataset.name + '.png',
    'content': (document.getElementById(el.dataset.canvasid) as HTMLCanvasElement).toDataURL(),
  };
  ApiC.post(`${entity.type}/${entity.id}/${Model.Upload}`, params)
    .then(() => reloadElements(['uploadsDiv']));
});

// CHANGE 3DMOL FILES VISUALIZATION STYLE
on('set-3dmol-style', (el: HTMLElement) => {
  const targetStyle = el.dataset.style;
  let options = {};
  const style = {};
  if (targetStyle === 'cartoon') {
    options = { color: 'spectrum' };
  }
  style[targetStyle] = options;
  get3dmol().then(($3Dmol) => $3Dmol.viewers[el.dataset.divid].setStyle(style).render());
});

// LOAD SPREADSHEET FILE
on('xls-load-file', async (el: HTMLElement) => {
  const loaded = await loadInSpreadsheetEditor(
    el.dataset.storage,
    el.dataset.path,
    el.dataset.name,
    Number(el.dataset.uploadid),
  );
  if (!loaded) return;
  spreadsheetRevision += 1;
  spreadsheetDocumentRevision += 1;
  spreadsheetUpload = { id: Number(el.dataset.uploadid), name: el.dataset.name };
  replaceSpreadsheetButton.disabled = spreadsheetSaving;
  spreadsheetDirty = false;
  ensureTogglableSectionIsOpen('sheetEditorIcon', 'spreadsheetEditorDiv');
});

// ARCHIVE UPLOAD
on('archive-upload', (el: HTMLElement) => {
  const uploadid = parseInt(el.dataset.uploadid, 10);
  ApiC.patch(`${entity.type}/${entity.id}/${Model.Upload}/${uploadid}`, {action: Action.Archive})
    .then(() => reloadElements(['uploadsDiv']));
});

// DESTROY UPLOAD
on('destroy-upload', (el: HTMLElement) => {
  const uploadid = parseInt(el.dataset.uploadid, 10);
  if (confirm(i18next.t('generic-delete-warning'))) {
    ApiC.delete(`${entity.type}/${entity.id}/${Model.Upload}/${uploadid}`)
      .then(() => document.getElementById(`uploadDiv_${uploadid}`).remove());
  }
});

on('toggle-modal', async (el: HTMLElement) => {
  if (el.dataset.target !== 'plainTextModal') return;
  // set the title for modal window
  document.getElementById('plainTextModalLabel').textContent = el.dataset.name;
  // get the file content
  const params = new URLSearchParams({
    storage: el.dataset.storage,
    f: el.dataset.path,
  });
  const accessKey = new URLSearchParams(
    window.location.search,
  ).get('access_key');

  if (accessKey) {
    params.set('access_key', accessKey);
  }

  const response = await fetch(
    `app/download.php?${params.toString()}`,
  );
  const plainTextContentDiv = document.getElementById('plainTextContentDiv');
  if (el.dataset.ext === 'md') {
    plainTextContentDiv.innerHTML = DOMPurify.sanitize(await marked(await response.text()), { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'script', 'iframe', 'form'] });
  } else if (el.dataset.ext === 'json') {
    const preBlock = document.createElement('pre');
    preBlock.classList.add('language-json');
    const codeBlock = document.createElement('code');
    codeBlock.classList.add('language-json');
    preBlock.appendChild(codeBlock);
    response.json().then(content => {
      // use prismjs to display highlighted pretty-printed json content
      codeBlock.innerHTML = `${Prism.highlight(JSON.stringify(content, null, 2), Prism.languages.json, 'json')}`;
      // make sure to blank any previous content before appending
      plainTextContentDiv.innerHTML = '';
      plainTextContentDiv.appendChild(preBlock);
    });
  } else if (el.dataset.ext === 'table') {
    const blob = await response.blob();
    blob2table(blob, plainTextContentDiv as HTMLDivElement);
  } else { // TXT
    response.text().then(content => plainTextContentDiv.innerText = content);
  }
});

displayPlasmidViewer(entity);
displayMoleculeViewer();

// MAKE FILE COMMENTS EDITABLE
const malleableFilecomment = new Malle({
  formClasses: ['d-inline-flex'],
  fun: async (value, original) => {
    const uploadid = parseInt(original.dataset.id, 10);
    return ApiC.patch(`${entity.type}/${entity.id}/${Model.Upload}/${uploadid}`, {'comment': value})
      .then(resp => resp.json()).then(json => json.comment);
  },
  inputClasses: ['form-control'],
  listenOn: '.file-comment.editable',
  onBlur: MalleAction.Submit,
  onEdit: (original, event, input) => {
    // remove the default text
    // we use a data-isempty attribute so "Click to add comment" can be translated
    if (original.dataset.isempty === '1') {
      input.value = '';
      original.dataset.isempty = '0';
      return true;
    }
  },
  returnedValueIsTrustedHtml: false,
  tooltip: i18next.t('upload-file-comment'),
});
malleableFilecomment.listen();

const markSpreadsheetSaved = (revision: number): void => {
  reloadElements(['uploadsDiv']);
  if (revision !== spreadsheetRevision) return;
  if (isExperimentSpreadsheet) {
    // Attachment export is a snapshot, not the working spreadsheet store.
    // Keep the sheet dirty/Unsaved until the explicit working Save succeeds.
    return;
  }
  spreadsheetDirty = false;
  const banner = document.getElementById('spreadsheetEditorUnsavedChanges');
  if (banner) banner.hidden = true;
  void sendSpreadsheetMessage({ type: 'jss-saved' });
};

const withSpreadsheetData = async (callback: (
  workbook: SpreadsheetWorkbook,
  revision: number,
  documentRevision: number,
) => Promise<void>): Promise<void> => {
  if (spreadsheetPhase !== 'ready') {
    notify.error(spreadsheetPhaseError().message);
    return;
  }
  if (spreadsheetSaving) return;
  spreadsheetSaving = true;
  saveSpreadsheetButton.disabled = true;
  replaceSpreadsheetButton.disabled = true;
  const revision = spreadsheetRevision;
  const documentRevision = spreadsheetDocumentRevision;
  try {
    const workbook = await requestSpreadsheetWorkbook();
    if (revision !== spreadsheetRevision) return;
    await callback(workbook, revision, documentRevision);
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Unexpected spreadsheet error.');
  } finally {
    spreadsheetSaving = false;
    saveSpreadsheetButton.disabled = false;
    replaceSpreadsheetButton.disabled = !spreadsheetUpload;
  }
};

const isWorkbookLike = (value: unknown): value is SpreadsheetWorkbook => Array.isArray(value)
  && value.length > 0
  && value.every(worksheet => Boolean(worksheet)
    && typeof (worksheet as { name?: unknown }).name === 'string'
    && Array.isArray((worksheet as { data?: unknown }).data));

const setSpreadsheetPhase = (phase: SpreadsheetPhase): void => {
  spreadsheetPhase = phase;
  document.documentElement.dataset.spreadsheetState = phase;
  if (phase === 'ready') {
    spreadsheetIframe.inert = false;
    spreadsheetIframe.removeAttribute('aria-busy');
    saveSpreadsheetButton.disabled = false;
  } else {
    spreadsheetIframe.inert = true;
    spreadsheetIframe.setAttribute('aria-busy', 'true');
    saveSpreadsheetButton.disabled = true;
    replaceSpreadsheetButton.disabled = true;
  }
};

const spreadsheetPhaseError = (): Error => new Error(
  spreadsheetPhase === 'loading'
    ? 'The Spreadsheet is still loading. Wait for it to finish before saving.'
    : 'The saved Spreadsheet could not be loaded. Reload this page before saving; the persisted workbook is unchanged.',
);

const loadWorkingSpreadsheet = async (): Promise<void> => {
  if (!isExperimentSpreadsheet) return;
  let current: { metadata?: string | null };
  try {
    current = await ApiC.getJson(`${entity.type}/${entity.id}`, { notifOnError: 0 }) as { metadata?: string | null };
  } catch {
    throw new Error('The saved Spreadsheet could not be loaded. Reload this page before saving; the persisted workbook is unchanged.');
  }
  const metadata = JSON.parse(current.metadata || '{}') as { wzhoulab_working_spreadsheet?: unknown };
  const savedWorkbook = metadata.wzhoulab_working_spreadsheet;
  if (savedWorkbook === undefined) return;
  if (!isWorkbookLike(savedWorkbook)) {
    throw new Error('The saved spreadsheet is unreadable.');
  }
  await sendSpreadsheetMessageAndWait({
    type: 'jss-load-workbook',
    detail: { workbook: savedWorkbook, name: 'Spreadsheet' },
  }, 'jss-load-applied');
  spreadsheetDirty = false;
  setSpreadsheetSaveState('saved');
};

const saveWorkingSpreadsheet = async (): Promise<void> => {
  if (!isExperimentSpreadsheet) return;
  if (spreadsheetPhase !== 'ready') {
    notify.error(spreadsheetPhaseError().message);
    return;
  }
  if (spreadsheetSavePromise) return spreadsheetSavePromise;
  if (spreadsheetSaving) return;
  spreadsheetSavePromise = (async (): Promise<void> => {
    spreadsheetSaving = true;
    saveSpreadsheetButton.disabled = true;
    replaceSpreadsheetButton.disabled = true;
    setSpreadsheetSaveState('saving');
    const revision = spreadsheetRevision;
    try {
      const workbook = await requestSpreadsheetWorkbook();
      if (revision !== spreadsheetRevision) {
        setSpreadsheetSaveState('unsaved');
        return;
      }
      await updateExperimentMetadata(entity.type, entity.id, (metadata) => {
        metadata.wzhoulab_working_spreadsheet = workbook;
      });
      if (revision !== spreadsheetRevision) {
        setSpreadsheetSaveState('unsaved');
        return;
      }
      spreadsheetDirty = false;
      setSpreadsheetSaveState('saved');
      await sendSpreadsheetMessage({ type: 'jss-saved' });
    } catch (error) {
      setSpreadsheetSaveState('unsaved');
      notify.error(error instanceof Error ? error.message : 'Could not save the spreadsheet.');
    } finally {
      spreadsheetSaving = false;
      saveSpreadsheetButton.disabled = false;
      replaceSpreadsheetButton.disabled = !spreadsheetUpload;
    }
  })();
  try {
    await spreadsheetSavePromise;
  } finally {
    spreadsheetSavePromise = null;
  }
};

const flushWorkingSpreadsheet = async (): Promise<void> => {
  if (!isExperimentSpreadsheet) return;
  if (!spreadsheetConnected) return;
  if (document.documentElement.dataset.spreadsheetState === 'loading') {
    throw new Error('The Spreadsheet is still initializing. Wait for it to finish, then lock again.');
  }
  if (spreadsheetLoadError) {
    // The default editor is still interactive after a load error. Commit an
    // active cell first so an unacknowledged edit cannot be mistaken for an
    // untouched worksheet.
    try {
      await commitSpreadsheetEdit();
    } catch {
      throw new Error('The active Spreadsheet cell could not be confirmed. Retry after the editor is available.');
    }
    if (spreadsheetDirty) {
      throw new Error('The saved Spreadsheet could not be loaded, so unsaved cell changes cannot be safely persisted.');
    }
    return;
  }
  if (spreadsheetSaving && !spreadsheetSavePromise) {
    throw new Error('A spreadsheet operation is still in progress. Wait for it to finish, then lock again.');
  }
  // Commit an active cell editor before snapshotting the workbook.
  await commitSpreadsheetEdit();
  if (spreadsheetSavePromise) {
    await spreadsheetSavePromise;
  } else if (spreadsheetDirty) {
    await saveWorkingSpreadsheet();
  }
  if (spreadsheetDirty) {
    throw new Error('The working spreadsheet could not be saved.');
  }
};

document.addEventListener('elabftw:spreadsheet-flush', (event) => {
  const detail = (event as CustomEvent<{resolve: () => void; reject: (error: unknown) => void}>).detail;
  flushWorkingSpreadsheet().then(detail.resolve, detail.reject);
});

document.getElementById('spreadsheetSaveAsAttachment')?.addEventListener('click', () => {
  void withSpreadsheetData(async (workbook, revision, documentRevision) => {
    const result = await saveAsAttachment(workbook, entity.type, entity.id);
    if (!result) return;
    if (documentRevision === spreadsheetDocumentRevision) spreadsheetUpload = result;
    markSpreadsheetSaved(revision);
  });
});

replaceSpreadsheetButton?.addEventListener('click', () => {
  if (!spreadsheetUpload) return;
  void withSpreadsheetData(async (workbook, revision, documentRevision) => {
    if (!spreadsheetUpload) return;
    const upload = spreadsheetUpload;
    const result = await replaceAttachment(
      workbook,
      entity.type,
      entity.id,
      upload.id,
      upload.name,
    );
    if (!result) return;
    if (documentRevision === spreadsheetDocumentRevision) spreadsheetUpload = result;
    markSpreadsheetSaved(revision);
  });
});

if (spreadsheetIframe) {
  setSpreadsheetPhase('connecting');
  void listenForSpreadsheetMessages(event => {
    if (event.data?.type === 'jss-dirty' && typeof event.data.dirty === 'boolean') {
      if (event.data.dirty) spreadsheetRevision += 1;
      spreadsheetDirty = event.data.dirty;
      const banner = document.getElementById('spreadsheetEditorUnsavedChanges');
      if (banner) banner.hidden = !spreadsheetDirty;
      if (isExperimentSpreadsheet) setSpreadsheetSaveState(spreadsheetDirty ? 'unsaved' : 'saved');
    } else if (event.data?.type === 'jss-new-document') {
      spreadsheetRevision += 1;
      spreadsheetDocumentRevision += 1;
      spreadsheetUpload = null;
      replaceSpreadsheetButton.disabled = true;
      if (isExperimentSpreadsheet) setSpreadsheetSaveState('unsaved');
    } else if (event.data?.type === 'jss-save-request') {
      void saveWorkingSpreadsheet();
    }
  }).then(() => {
    spreadsheetConnected = true;
    document.documentElement.dataset.spreadsheetListener = '1';
    setSpreadsheetPhase('loading');
    return loadWorkingSpreadsheet();
  }).then(() => {
    spreadsheetLoadError = false;
    setSpreadsheetPhase('ready');
  }).catch(error => {
    spreadsheetLoadError = true;
    setSpreadsheetPhase('error');
    setSpreadsheetSaveState('unsaved');
    saveSpreadsheetButton.disabled = true;
    replaceSpreadsheetButton.disabled = true;
    notify.error(error instanceof Error ? error.message : 'Spreadsheet editor is not available.');
  });
}

window.addEventListener('beforeunload', event => {
  if (!spreadsheetDirty) return;
  event.preventDefault();
  event.returnValue = '';
});

// ACTIVATE FANCYBOX
$('[data-fancybox]').fancybox();

const uploadsDiv = document.getElementById('uploadsDiv');
new MutationObserver(() => {
  displayMoleculeViewer();
  displayPlasmidViewer(entity);
  malleableFilecomment.listen();
  (new Uploader()).init();
  relativeMoment();
  // don't use option {subtree: true} or there is an infinite loop that will destroy the world
}).observe(uploadsDiv, {childList: true});
