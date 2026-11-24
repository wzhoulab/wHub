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
  const loadRequestRef = useRef(null);
  const workbookRef = useRef(workbook);
  const workbookReaderRef = useRef(null);
  const commitRef = useRef(null);

  // Replace the jspreadsheet Material/Font Awesome toolbar glyphs with Lucide.
  useEffect(() => {
    const icons = {
      undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/>',
      redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"/>',
      save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
      type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>',
      align: '<line x1="21" x2="3" y1="6" y2="6"/><line x1="15" x2="3" y1="12" y2="12"/><line x1="17" x2="3" y1="18" y2="18"/>',
      grid: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 12h18"/><path d="M12 3v18"/>',
      merge: '<path d="m8 6 4-4 4 4"/><path d="M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22"/><path d="m20 22-5-5"/>',
      maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
      trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    };
    const makeIcon = (name) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('data-lucide-toolbar', name);
      svg.innerHTML = icons[name];
      return svg;
    };
    const apply = () => {
      const pickers = [...document.querySelectorAll('.jss_toolbar .jpicker')];
      pickers[0]?.classList.add('wzh-font-picker');
      const iconPickers = pickers.slice(1).filter(picker => picker.querySelector('.jpicker-header'));
      iconPickers.forEach(picker => picker.classList.add('wzh-icon-picker'));
      const iconNames = ['type', 'align', 'grid'];
      [...document.querySelectorAll('.jss_toolbar .jtoolbar-item')].forEach((item) => {
        let name = item.dataset.lucideIcon;
        if (!name) {
          if (item.title === 'Save') name = 'save';
          else if (item.title === 'Import') name = 'upload';
          else if (item.title === 'Export') name = 'download';
          else if (item.title === 'Merge the selected cells') name = 'merge';
          else if (item.title === 'fullscreen') name = 'maximize';
          else if (item.title === 'Clear') name = 'trash';
          else if (item.textContent.trim() === 'undo') name = 'undo';
          else if (item.textContent.trim() === 'redo') name = 'redo';
          else if (item.classList.contains('wzh-icon-picker')) name = iconNames[iconPickers.indexOf(item)] ?? 'grid';
        }
        if (!name) return;
        item.dataset.lucideIcon = name;
        const header = item.classList.contains('wzh-icon-picker')
          ? [...item.children].find(child => child.classList.contains('jpicker-header'))
          : null;
        const target = header ? header.querySelector('i') : item.querySelector(':scope > i');
        if (target) {
          target.replaceWith(makeIcon(name));
        } else if (header && !header.querySelector('svg[data-lucide-toolbar]')) {
          header.append(makeIcon(name));
        } else if (!header && !item.querySelector(':scope > svg[data-lucide-toolbar]')) {
          item.append(makeIcon(name));
        }
      });
    };
    apply();
    const toolbar = document.querySelector('.jss_toolbar');
    const observer = toolbar ? new MutationObserver(apply) : null;
    observer?.observe(toolbar, { attributes: true, childList: true, subtree: true });
    // Keep repairing icons if jspreadsheet rebuilds a toolbar header later.
    const interval = window.setInterval(apply, 500);
    return () => {
      observer?.disconnect();
      window.clearInterval(interval);
    };
  }, []);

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
        loadRequestRef.current = event.data.requestId || null;
        workbookRef.current = nextWorkbook;
        setWorkbook(nextWorkbook);
        setSpreadsheetRevision(revision => revision + 1);
        setUnsavedWarning(false);
      } else if (event.data?.type === 'jss-saved') {
        setUnsavedWarning(false);
      } else if (event.data?.type === 'jss-commit' && typeof event.data.requestId === 'string') {
        commitRef.current?.();
        portRef.current?.postMessage({
          type: 'jss-commit-done',
          requestId: event.data.requestId,
        });
      } else if (event.data?.type === 'jss-workbook-request' && typeof event.data.requestId === 'string') {
        commitRef.current?.();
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
  // Acknowledge a persisted-workbook load only after the keyed editor has
  // committed the replacement. The ack lives in the parent because loading
  // increments spreadsheetRevision and remounts SpreadsheetInner.
  useEffect(() => {
    const requestId = loadRequestRef.current;
    if (!requestId) return undefined;
    loadRequestRef.current = null;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        portRef.current?.postMessage({ type: 'jss-load-applied', requestId });
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [spreadsheetRevision]);

  return (
    <>
      <input hidden type='file' accept='.xlsx,.csv,.ods' onChange={handleImportFile} id='importFileInput' name='file' />
      {/* move Spreadsheet into a child component to safely re-init on file uploads */}
      <SpreadsheetInner
        key={spreadsheetRevision}
        workbook={workbook}
        workbookReaderRef={workbookReaderRef}
        commitRef={commitRef}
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

function SpreadsheetInner({ workbook, workbookReaderRef, commitRef, buildToolbar, onSpreadsheetChange, onRenameWorksheet, onCloseWorksheet, minColumns }) {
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
    commitRef.current = () => {
      // Closing a cell editor through the public closeEditor() method requires
      // the exact editing cell and can throw while the editor is still being
      // mounted. Blurring the active editor commits its input through the
      // normal jspreadsheet edit lifecycle instead.
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
    };
    return () => {
      commitRef.current = null;
    };
  }, [commitRef, workbook]);

  useEffect(() => {
    workbookReaderRef.current = () => {
      const worksheets = spreadsheetRef.current;
      return Array.isArray(worksheets) && worksheets.length > 0
        ? worksheets.map((worksheet, index) => ({
          name: worksheet.options?.worksheetName || workbook[index]?.name || `Sheet${index + 1}`,
          data: worksheet.getData?.() ?? workbook[index]?.data ?? [[]],
          styles: worksheet.getStyle?.() ?? {},
          merges: worksheet.getMerge?.() ?? {},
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
      const tab = event.target.closest?.('.jss_spreadsheet > .jtabs-headers-container > .jtabs-headers .jtabs-selected');
      if (!tab) { armed = null; return; }
      if (armed === tab) {
        armed = null;
        startRename(tab);
      } else {
        armed = tab;
      }
    };
    const context = (event) => {
      const tab = event.target.closest?.('.jss_spreadsheet > .jtabs-headers-container > .jtabs-headers .jtabs-selected');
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

  // jspreadsheet applies every border menu option as border_all. Apply the
  // requested geometry to the selected range ourselves, honouring the
  // thickness/style pickers embedded in the border menu.
  useEffect(() => {
    let activeBorder = 'border_all';
    let thickness = 1;
    let lineStyle = 'solid';
    let lastBorderRange = null;
    let lastBorderWorksheet = null;
    const applyBorder = (option) => {
      const sheets = spreadsheetRef.current;
      if (!Array.isArray(sheets)) return;
      const worksheet = sheets.find(sheet => sheet?.element && sheet.element.offsetParent !== null) ?? sheets[0];
      if (!worksheet?.getSelection || !worksheet?.setStyle) return;
      const selection = worksheet.getSelection();
      if (!Array.isArray(selection) || selection.length < 4) return;
      const [x1, y1, x2, y2] = selection;
      let minX = Math.min(x1, x2);
      let maxX = Math.max(x1, x2);
      let minY = Math.min(y1, y2);
      let maxY = Math.max(y1, y2);
      if (option === 'border_clear' && lastBorderRange && lastBorderWorksheet === worksheet
        && minX >= lastBorderRange.minX && maxX <= lastBorderRange.maxX
        && minY >= lastBorderRange.minY && maxY <= lastBorderRange.maxY) {
        ({ minX, maxX, minY, maxY } = lastBorderRange);
        lastBorderRange = null;
        lastBorderWorksheet = null;
      } else if (option !== 'border_clear') {
        lastBorderRange = { minX, maxX, minY, maxY };
        lastBorderWorksheet = worksheet;
      }
      const columnName = (index) => {
        let value = index + 1;
        let name = '';
        while (value > 0) {
          const remainder = (value - 1) % 26;
          name = String.fromCharCode(65 + remainder) + name;
          value = Math.floor((value - 1) / 26);
        }
        return name;
      };
      const width = lineStyle === 'double' ? thickness + 2 : thickness;
      const stroke = `${width}px ${lineStyle} #000`;
      const styles = {};
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const top = option === 'border_all'
            || (option === 'border_outer' && y === minY)
            || (option === 'border_inner' || option === 'border_horizontal') && y > minY
            || option === 'border_top' && y === minY;
          const bottom = option === 'border_all'
            || (option === 'border_outer' && y === maxY)
            || (option === 'border_inner' || option === 'border_horizontal') && y < maxY
            || option === 'border_bottom' && y === maxY;
          const left = option === 'border_all'
            || (option === 'border_outer' && x === minX)
            || (option === 'border_inner' || option === 'border_vertical') && x > minX
            || option === 'border_left' && x === minX;
          const right = option === 'border_all'
            || (option === 'border_outer' && x === maxX)
            || (option === 'border_inner' || option === 'border_vertical') && x < maxX
            || option === 'border_right' && x === maxX;
          const name = `${columnName(x)}${y + 1}`;
          if (option === 'border_clear') {
            const element = worksheet.records?.[y]?.[x]?.element;
            if (element) {
              ['border', 'border-top', 'border-right', 'border-bottom', 'border-left',
                'border-width', 'border-style', 'border-color'].forEach(property => {
                element.style.removeProperty(property);
              });
            }
          } else {
            styles[name] = [
              `border-top: ${top ? stroke : '0'}`,
              `border-right: ${right ? stroke : '0'}`,
              `border-bottom: ${bottom ? stroke : '0'}`,
              `border-left: ${left ? stroke : '0'}`,
            ].join(';');
          }
        }
      }
      worksheet.setStyle(styles);
      worksheet.updateTable?.();
      onSpreadsheetChange();
    };
    const onClick = (event) => {
      const item = event.target.closest?.('.jss_toolbar .jpicker-content .jpicker-item');
      if (!item) return;
      const icon = item.querySelector('.material-icons')?.textContent?.trim();
      if (icon && /^border_(all|outer|inner|horizontal|vertical|left|top|right|bottom|clear)$/.test(icon)) {
        activeBorder = icon;
        window.setTimeout(() => applyBorder(activeBorder), 0);
        return;
      }
      // Nested thickness/style pickers inside the border menu.
      const sample = item.querySelector('div[style]');
      const css = sample?.getAttribute('style') || '';
      const height = css.match(/height:\s*(\d+)px/);
      const line = css.match(/border-top:\s*\d+px\s+(\w+)/);
      if (height) {
        thickness = Number(height[1]) || 1;
        window.setTimeout(() => applyBorder(activeBorder), 0);
      } else if (line) {
        lineStyle = line[1];
        window.setTimeout(() => applyBorder(activeBorder), 0);
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // The stock merge toolbar item is a no-op in this embedded build. Implement
  // merge/unmerge for the current range so the exposed control is truthful.
  useEffect(() => {
    const onClick = (event) => {
      const button = event.target.closest?.('.jss_toolbar .jtoolbar-item[title="Merge the selected cells"]');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      const sheets = spreadsheetRef.current;
      if (!Array.isArray(sheets)) return;
      const worksheet = sheets.find(sheet => sheet?.element && sheet.element.offsetParent !== null) ?? sheets[0];
      if (!worksheet?.getSelection) return;
      const selection = worksheet.getSelection();
      if (!Array.isArray(selection) || selection.length < 4) return;
      const [x1, y1, x2, y2] = selection;
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2);
      const maxY = Math.max(y1, y2);
      const columnName = (index) => {
        let value = index + 1;
        let name = '';
        while (value > 0) {
          const remainder = (value - 1) % 26;
          name = String.fromCharCode(65 + remainder) + name;
          value = Math.floor((value - 1) / 26);
        }
        return name;
      };
      const active = worksheet.records?.[minY]?.[minX]?.element;
      if (active?.dataset.merged) {
        worksheet.removeMerge?.(minX, minY);
      } else if (maxX > minX || maxY > minY) {
        worksheet.setMerge?.(`${columnName(minX)}${minY + 1}`, maxX - minX + 1, maxY - minY + 1);
      }
      worksheet.updateTable?.();
      onSpreadsheetChange();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [onSpreadsheetChange]);

  // Formatting controls change inline styles/merges; jspreadsheet does not
  // always emit onchange for them, so mark the working copy dirty explicitly.
  useEffect(() => {
    const onClick = (event) => {
      const target = event.target.closest?.('.jss_toolbar .jpicker-content .jpicker-item, .jss_toolbar .jtoolbar-item[title="Merge the selected cells"]');
      if (!target) return;
      window.setTimeout(() => onSpreadsheetChange(), 0);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [onSpreadsheetChange]);

  useEffect(() => {
    const decorate = () => {
      [...document.querySelectorAll('.jss_spreadsheet > .jtabs-headers-container > .jtabs-headers')].forEach((header) => {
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
          style={worksheet.styles}
          mergeCells={worksheet.merges}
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
