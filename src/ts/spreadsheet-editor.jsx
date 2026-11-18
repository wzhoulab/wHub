/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @author Moustapha <Deltablot>
 * @copyright 2025 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

/**
 * Code related to the excel tables present on the view/edit pages of an entity
 * Jspreadsheet-CE integration
 */

import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Spreadsheet, Worksheet } from "@jspreadsheet-ce/react";
import "jsuites/dist/jsuites.css";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import i18next from './i18n';
import { fileToWorkbook } from './spreadsheet-utils';
import { assignKey } from './keymaster';
import { notify } from './notify';

function SpreadsheetEditor() {
  // disable keyboard shortcuts completely
  assignKey.filter = () => false;
  const workingPersistence = new URLSearchParams(window.location.search).get('working') === '1';
  if (workingPersistence) {
    document.documentElement.classList.add('experiment-working-spreadsheet');
    document.body.classList.add('experiment-working-spreadsheet');
  }

  const [workbook, setWorkbook] = useState([{ name: 'Sheet1', data: [[]] }]);
  const [spreadsheetRevision, setSpreadsheetRevision] = useState(0);
  const [minColumns, setMinColumns] = useState(() => Math.max(12, Math.ceil(window.innerWidth / 100)));
  const isDirtyRef = useRef(false);
  const portRef = useRef(null);
  const workbookRef = useRef(workbook);
  const workbookReaderRef = useRef(null);

  // Replace the native toolbar save glyph with the wHub Lucide floppy icon.
  useEffect(() => {
    if (!workingPersistence) return;
    const svg = '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg>';
    const apply = () => {
      const saveItem = [...document.querySelectorAll('.jss_toolbar .jtoolbar-item')]
        .find(item => item.textContent.trim() === 'save' && item.title);
      if (saveItem && !saveItem.querySelector('svg')) saveItem.innerHTML = svg;
      // The first picker is the font family; the remaining pickers are icon
      // controls (size/alignment/borders) and need a different chrome.
      const pickers = [...document.querySelectorAll('.jss_toolbar .jpicker')];
      pickers[0]?.classList.add('wzh-font-picker');
      const iconPickers = pickers.slice(1).filter(picker => picker.querySelector('.jpicker-header'));
      const iconClasses = ['fa-font', 'fa-align-left', 'fa-table-cells'];
      iconPickers.forEach((picker, index) => {
        picker.classList.add('wzh-icon-picker');
        const icon = picker.querySelector('.jpicker-header i');
        if (icon && (!icon.classList.contains('fas') || icon.classList.contains('material-icons'))) {
          icon.className = `fas ${iconClasses[index] ?? 'fa-sliders'}`;
          icon.textContent = '';
        }
      });
    };
    apply();
    const toolbar = document.querySelector('.jss_toolbar');
    const observer = toolbar ? new MutationObserver(apply) : null;
    observer?.observe(toolbar, { attributes: true, childList: true, subtree: true });
    const interval = window.setInterval(apply, 100);
    window.setTimeout(() => window.clearInterval(interval), 2000);
    return () => {
      observer?.disconnect();
      window.clearInterval(interval);
    };
  }, [workingPersistence]);

  // Keep enough empty columns to fill a wide viewport; narrower screens
  // retain the 12-column baseline and scroll horizontally.
  useEffect(() => {
    const updateMinimums = () => {
      setMinColumns(Math.max(12, Math.ceil(window.innerWidth / 100)));
    };
    updateMinimums();
    window.addEventListener('resize', updateMinimums);
    return () => window.removeEventListener('resize', updateMinimums);
  }, []);

  const renameWorksheet = (index, name) => {
    setWorkbook(previous => previous.map((worksheet, i) => i === index ? { ...worksheet, name } : worksheet));
    markUnsaved();
  };

  const closeWorksheet = (index) => {
    const current = workbookReaderRef.current?.() ?? workbook;
    if (current.length <= 1) return;
    setWorkbook(current.filter((_, i) => i !== index));
    setSpreadsheetRevision(revision => revision + 1);
    markUnsaved();
  };

  // on changes in the spreadsheet, notify that there's unsaved changes
  const setUnsavedWarning = (visible) => {
    isDirtyRef.current = visible;
    portRef.current?.postMessage({ type: 'jss-dirty', dirty: visible });
  };

  const markUnsaved = () => setUnsavedWarning(true);

  // if Dirty state, ask user if he wants to save before leaving the page
  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (!isDirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Establish a private channel before accepting spreadsheet data.
  useEffect(() => {
    const onPortMessage = (event) => {
      if (event.data?.type === 'jss-load-workbook') {
        const { workbook: nextWorkbook } = event.data.detail || {};
        if (!isWorkbook(nextWorkbook)) return;
        workbookRef.current = nextWorkbook;
        setWorkbook(nextWorkbook);
        setSpreadsheetRevision(revision => revision + 1);
        setUnsavedWarning(false);
      } else if (event.data?.type === 'jss-saved') {
        setUnsavedWarning(false);
      } else if (event.data?.type === 'jss-workbook-request' && typeof event.data.requestId === 'string') {
        portRef.current?.postMessage({
          type: 'jss-workbook-response',
          requestId: event.data.requestId,
          workbook: workbookReaderRef.current?.() ?? workbookRef.current,
        });
      }
    };
    const onMessage = (event) => {
      if (event.source !== window.parent) return;
      if (event.data?.type === 'jss-ping') {
        window.parent.postMessage({ type: 'jss-ready' }, '*');
      } else if (event.data?.type === 'jss-connect' && !portRef.current) {
        const port = event.ports?.[0];
        if (!port) return;
        portRef.current = port;
        port.addEventListener('message', onPortMessage);
        port.start();
        port.postMessage({ type: 'jss-connected' });
      }
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'jss-ready' }, '*');
    return () => {
      window.removeEventListener('message', onMessage);
      portRef.current?.removeEventListener('message', onPortMessage);
      portRef.current?.close();
      portRef.current = null;
    };
  }, []);

  /* local import/export actions included in the toolbar */
  // import a new file from computer
  const handleImportFile = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const nextWorkbook = await fileToWorkbook(file);
      workbookRef.current = nextWorkbook;
      setWorkbook(nextWorkbook);
      setSpreadsheetRevision(revision => revision + 1);
      setUnsavedWarning(true);
      portRef.current?.postMessage({ type: 'jss-new-document' });
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Unexpected error while importing spreadsheet.');
    } finally {
      input.value = '';
    }
  };

  const clearSpreadsheet = () => {
    if (!window.confirm(i18next.t('confirm-clear-spreadsheet'))) return;
    const empty = [{ name: 'Sheet1', data: [[]] }];
    workbookRef.current = empty;
    setWorkbook(empty);
    setSpreadsheetRevision(revision => revision + 1);
    setUnsavedWarning(true);
    portRef.current?.postMessage({ type: 'jss-new-document' });
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(err => notify.error(err));
    } else {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(err => notify.error(err));
      }
    }
  };
  // CUSTOM TOOLBAR ICONS (they are placed at the end)
  const buildToolbar = (tb) => {
    // Keep the built-in save button as a local export only.
    const saveBtn = tb.items.find(it => it.content === 'save');
    const unsupportedControls = new Set(['format_bold', 'format_color_text', 'format_color_fill', 'fullscreen']);
    const verticalAlignmentOptions = ['vertical_align_top', 'vertical_align_center', 'vertical_align_bottom'];
    tb.items = tb.items.filter(item => {
      const isVerticalAlignment = item.type === 'select'
        && Array.isArray(item.options)
        && verticalAlignmentOptions.every(option => item.options.includes(option));
      return !unsupportedControls.has(item.content) && !isVerticalAlignment;
    });

    if (saveBtn) {
        saveBtn.content = 'file_download';
        saveBtn.tooltip = i18next.t('export');
    }
    if (workingPersistence) {
      const workingSaveBtn = {
        type: 'icon',
        content: 'save',
        tooltip: i18next.t('save'),
        onclick: () => portRef.current?.postMessage({ type: 'jss-save-request' }),
      };
      const redoIndex = tb.items.findIndex(item => item.content === 'redo');
      if (redoIndex >= 0) tb.items.splice(redoIndex + 1, 0, workingSaveBtn);
    }
    // we render the spreadsheet in an iframe, so we'll also use a custom fullscreen button
    const fullscreenBtn = { type: 'icon', class: 'mx-2 fas fa-expand', tooltip: i18next.t('fullscreen'), onclick: () => toggleFullscreen()};
    const clearBtn = { type: 'icon', class: 'fas fa-trash', tooltip: i18next.t('clear'), onclick: clearSpreadsheet };
    const importBtn = { type: 'icon', class: 'fas fa-upload', tooltip: i18next.t('import'), onclick: () => document.getElementById('importFileInput').click() };
    tb.items.splice(tb.items.indexOf(saveBtn), 0, importBtn);
    tb.items.push(fullscreenBtn, clearBtn);
    return tb;
  };
  return (
    <>
      <input hidden type='file' accept='.xlsx,.csv,.ods' onChange={handleImportFile} id='importFileInput' name='file' />
      {/* move Spreadsheet into a child component to safely re-init on file uploads */}
      <SpreadsheetInner
        key={spreadsheetRevision}
        workbook={workbook}
        workbookReaderRef={workbookReaderRef}
        buildToolbar={buildToolbar}
        onSpreadsheetChange={markUnsaved}
        onRenameWorksheet={renameWorksheet}
        onCloseWorksheet={closeWorksheet}
        minColumns={minColumns}
      />
    </>
  );
}
const isWorkbook = (value) => Array.isArray(value)
  && value.length > 0
  && value.every(worksheet => typeof worksheet?.name === 'string' && Array.isArray(worksheet.data));

function SpreadsheetInner({ workbook, workbookReaderRef, buildToolbar, onSpreadsheetChange, onRenameWorksheet, onCloseWorksheet, minColumns }) {
  const spreadsheetRef = useRef(null);
  const getMinRows = () => Math.max(12, Math.ceil((window.innerHeight - 110) / 25));
  const ensureWorksheetSize = (worksheet) => {
    const columns = worksheet?.headers?.length ?? 0;
    if (columns > 0 && columns < minColumns && typeof worksheet.insertColumn === 'function') {
      worksheet.insertColumn(minColumns - columns);
      worksheet.updateTable?.();
    }
    const minRows = getMinRows();
    const rows = worksheet?.rows?.length
      || worksheet?.element?.querySelectorAll?.('tbody tr').length
      || 0;
    if (rows > 0 && rows < minRows && typeof worksheet.insertRow === 'function') {
      worksheet.insertRow(minRows - rows);
      worksheet.updateTable?.();
    }
  };
  useEffect(() => {
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (Array.isArray(spreadsheetRef.current) && spreadsheetRef.current.length > 0) {
        spreadsheetRef.current.forEach(ensureWorksheetSize);
        window.clearInterval(timer);
      } else if (attempts >= 40) {
        window.clearInterval(timer);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [minColumns, workbook]);

  useEffect(() => {
    workbookReaderRef.current = () => {
      const worksheets = spreadsheetRef.current;
      return Array.isArray(worksheets) && worksheets.length > 0
        ? worksheets.map((worksheet, index) => ({
          name: worksheet.options?.worksheetName || workbook[index]?.name || `Sheet${index + 1}`,
          data: worksheet.getData?.() ?? workbook[index]?.data ?? [[]],
        }))
        : workbook;
    };
    return () => {
      workbookReaderRef.current = null;
    };
  }, [workbook, workbookReaderRef]);
  // Single-click an already-selected tab (second click) or right-click it to
  // rename, like renaming a file in Explorer. This is click-twice, not dblclick.
  useEffect(() => {
    let armed = null;
    const startRename = (tab) => {
      if (tab.querySelector('input')) return;
      const current = (tab.dataset.experimentSheetName || tab.textContent || '').trim();
      const sheets = spreadsheetRef.current;
      const index = Array.isArray(sheets)
        ? sheets.findIndex(worksheet => worksheet.options?.worksheetName === current)
        : -1;
      if (index < 0) return;
      const input = document.createElement('input');
      input.className = 'experiment-sheet-rename';
      input.value = current;
      input.setAttribute('aria-label', 'Worksheet name');
      tab.textContent = '';
      tab.classList.add('is-renaming');
      tab.append(input);
      input.focus();
      input.select();
      let finished = false;
      const finish = (save) => {
        if (finished) return;
        finished = true;
        const next = input.value.trim();
        tab.classList.remove('is-renaming');
        if (!save || !next || next === current || next.length > 31) {
          tab.textContent = current;
          return;
        }
        const duplicate = sheets.some((worksheet, i) => i !== index && worksheet.options?.worksheetName?.toLowerCase() === next.toLowerCase());
        if (duplicate) {
          notify.error('Worksheet names must be unique.');
          tab.textContent = current;
          return;
        }
        tab.textContent = next;
        tab.title = next;
        tab.dataset.experimentSheetName = next;
        if (sheets[index]) {
          sheets[index].options.worksheetName = next;
          if (typeof sheets[index].setOptions === 'function') sheets[index].setOptions({ worksheetName: next });
        }
        onRenameWorksheet(index, next);
      };
      input.addEventListener('click', event => event.stopPropagation());
      input.addEventListener('dblclick', event => event.stopPropagation());
      input.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.key === 'Enter') finish(true);
        if (event.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
    };
    const click = (event) => {
      const tab = event.target.closest?.('.jtabs-headers .jtabs-selected');
      if (!tab) { armed = null; return; }
      if (armed === tab) {
        armed = null;
        startRename(tab);
      } else {
        armed = tab;
      }
    };
    const context = (event) => {
      const tab = event.target.closest?.('.jtabs-headers .jtabs-selected');
      if (!tab) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      startRename(tab);
    };
    document.addEventListener('click', click);
    document.addEventListener('contextmenu', context, true);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('contextmenu', context, true);
    };
  }, [onRenameWorksheet]);

  useEffect(() => {
    const decorate = () => {
      [...document.querySelectorAll('.jtabs-headers')].forEach((header) => {
        [...header.children].forEach((tab) => {
          if (tab.classList.contains('jtabs-border')) return;
          const name = (tab.dataset.experimentSheetName || tab.textContent || '').trim();
          tab.dataset.experimentSheetName = name;
          let close = tab.querySelector('.experiment-sheet-close');
          const liveCount = Array.isArray(spreadsheetRef.current) ? spreadsheetRef.current.length : workbook.length;
          if (liveCount <= 1) {
            close?.remove();
            return;
          }
          if (!close) {
            close = document.createElement('button');
            close.type = 'button';
            close.className = 'experiment-sheet-close';
            close.setAttribute('aria-label', 'Close worksheet');
            close.title = 'Close worksheet';
            close.textContent = '×';
            close.addEventListener('click', (event) => {
              event.preventDefault();
              event.stopPropagation();
              const label = (tab.dataset.experimentSheetName || '').trim();
              const sheets = spreadsheetRef.current;
              const index = Array.isArray(sheets)
                ? sheets.findIndex(worksheet => worksheet.options?.worksheetName === label)
                : -1;
              if (index >= 0) onCloseWorksheet(index);
            });
            close.addEventListener('dblclick', event => event.stopPropagation());
            tab.append(close);
          }
        });
      });
    };
    decorate();
    const observer = new MutationObserver(decorate);
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = window.setInterval(decorate, 200);
    window.setTimeout(() => window.clearInterval(timer), 2000);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, [workbook, onCloseWorksheet]);

  return (
    <Spreadsheet
      ref={spreadsheetRef}
      tabs={true}
      toolbar={buildToolbar}
      onchange={onSpreadsheetChange}
      oncreateworksheet={(worksheet) => {
        ensureWorksheetSize(worksheet);
        onSpreadsheetChange();
      }}
      ondeleteworksheet={onSpreadsheetChange}
    >
      {workbook.map((worksheet, index) => (
        <Worksheet
          key={index}
          worksheetName={worksheet.name}
          data={worksheet.data}
          minDimensions={[
            Math.max(minColumns, worksheet.data[0]?.length || 0),
            Math.max(getMinRows(), worksheet.data.length)
          ]}
        />
      ))}
    </Spreadsheet>
  );
}

const el = document.getElementById('spreadsheetEditorRoot');
if (el) {
  const root = createRoot(el);
  root.render(<SpreadsheetEditor />);
}
