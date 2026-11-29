import $ from 'jquery';
import { ApiC } from './api';
import { notify } from './notify';
import i18next from './i18n';
import { on } from './handlers';

type ManagerKind = 'category' | 'status';
type ManagerRow = HTMLTableRowElement;

const directManager = document.getElementById('classificationManager') as HTMLElement | null;
const modal = document.getElementById('classificationManagerModal');
const modalBody = document.getElementById('classificationManagerModalBody');
const modalTitle = document.getElementById('classificationManagerModalTitle');
const modalIntro = document.getElementById('classificationManagerModalIntro');
const modalActions = document.getElementById('classificationManagerModalActions');
const closeWarning = document.getElementById('classificationCloseWarning');
const doneButton = document.getElementById('classificationManagerDone');
let managerTrigger: HTMLElement | null = null;
let managerChanged = false;
let managerDeletedIds = new Set<number>();
let managerPending = false;

const endpointFor = (kind: ManagerKind): string => kind === 'status' ? 'experiments-status.php' : 'experiments-categories.php';
const apiEndpointFor = (kind: ManagerKind): string => `teams/current/${kind === 'status' ? 'experiments_status' : 'experiments_categories'}`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
};

const colorColumns = ['Gray', 'Red', 'Orange', 'Gold', 'Green', 'Mint', 'Teal', 'Blue', 'Purple', 'Pink'];
const colorTones = ['Soft', 'Medium', 'Strong', 'Deep'];
let closeActiveColorPopover: (() => void) | null = null;

const readableOn = (hex: string): string => {
  const linear = (channel: number): number => channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
  const r = linear(parseInt(hex.slice(0, 2), 16) / 255);
  const g = linear(parseInt(hex.slice(2, 4), 16) / 255);
  const b = linear(parseInt(hex.slice(4, 6), 16) / 255);
  return (0.2126 * r) + (0.7152 * g) + (0.0722 * b) > 0.179 ? '#1e1e1e' : '#ffffff';
};

const parsePalette = (root: HTMLElement): string[] => {
  try {
    const parsed = JSON.parse(root.dataset.palette ?? '[]') as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string' && /^[0-9a-f]{6}$/i.test(entry))
        .map(entry => entry.toLowerCase())
      : [];
  } catch {
    return [];
  }
};

const createColorControl = (
  palette: string[],
  initialColor: string,
  onChange: (color: string) => void,
): { element: HTMLElement; value: () => string; close: () => void; setDisabled: (disabled: boolean) => void } => {
  const normalizedInitial = initialColor.replace('#', '').toLowerCase();
  let current = palette.includes(normalizedInitial) ? normalizedInitial : palette[0];
  const wrap = el('div', 'hub-classification-color-picker');
  const trigger = el('button', 'hub-classification-color-trigger') as HTMLButtonElement;
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'grid');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', i18next.t('Select color'));
  const swatch = el('span', 'hub-classification-color-trigger-swatch');
  trigger.append(swatch);
  wrap.append(trigger);

  let popover: HTMLElement | null = null;
  let onPointerDown: ((event: PointerEvent) => void) | null = null;
  let onKeyDown: ((event: KeyboardEvent) => void) | null = null;
  let onReposition: (() => void) | null = null;

  const paint = (): void => {
    wrap.style.setProperty('--bg', `#${current}`);
    swatch.style.setProperty('--bg', `#${current}`);
    popover?.querySelectorAll<HTMLButtonElement>('[data-palette-color]').forEach((button) => {
      const selected = button.dataset.paletteColor === current;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      const check = button.querySelector<HTMLElement>('.hub-classification-color-check');
      if (check) {
        check.textContent = selected ? '✓' : '';
        check.style.color = readableOn(button.dataset.paletteColor ?? 'ffffff');
      }
    });
  };

  const reposition = (): void => {
    if (!popover || popover.hidden) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      close();
      return;
    }
    const width = Math.min(300, window.innerWidth - 16);
    popover.style.width = `${width}px`;
    const height = popover.offsetHeight;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    let top = rect.bottom + 7;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 7);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  };

  const close = (): void => {
    if (!popover) return;
    popover.remove();
    popover = null;
    trigger.setAttribute('aria-expanded', 'false');
    if (onPointerDown) document.removeEventListener('pointerdown', onPointerDown, true);
    if (onKeyDown) document.removeEventListener('keydown', onKeyDown, true);
    if (onReposition) {
      window.removeEventListener('scroll', onReposition, true);
      window.removeEventListener('resize', onReposition);
    }
    onPointerDown = null;
    onKeyDown = null;
    onReposition = null;
    if (closeActiveColorPopover === close) closeActiveColorPopover = null;
  };

  const open = (): void => {
    if (popover) {
      close();
      return;
    }
    closeActiveColorPopover?.();
    closeActiveColorPopover = close;
    popover = el('div', 'hub-classification-color-popover');
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', i18next.t('Select color'));
    popover.append(el('p', 'hub-classification-color-popover-title', i18next.t('Select color')));
    const grid = el('div', 'hub-classification-color-grid');
    grid.setAttribute('role', 'grid');
    palette.forEach((hex, index) => {
      const button = el('button', 'hub-classification-color-choice') as HTMLButtonElement;
      button.type = 'button';
      button.setAttribute('role', 'gridcell');
      button.dataset.paletteColor = hex;
      button.style.setProperty('--bg', `#${hex}`);
      const tone = colorTones[Math.floor(index / 10)] ?? '';
      const column = colorColumns[index % 10] ?? '';
      button.setAttribute('aria-label', `${tone} ${column}`);
      button.append(el('span', 'hub-classification-color-check'));
      button.addEventListener('click', () => {
        current = hex;
        paint();
        onChange(current);
        close();
        trigger.focus();
      });
      button.addEventListener('keydown', (event) => {
        const buttons = Array.from(grid.querySelectorAll<HTMLButtonElement>('button'));
        const at = buttons.indexOf(button);
        let next: number;
        if (event.key === 'ArrowRight') next = Math.min(buttons.length - 1, at + 1);
        else if (event.key === 'ArrowLeft') next = Math.max(0, at - 1);
        else if (event.key === 'ArrowDown') next = Math.min(buttons.length - 1, at + 10);
        else if (event.key === 'ArrowUp') next = Math.max(0, at - 10);
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else return;
        event.preventDefault();
        buttons[next]?.focus();
      });
      grid.append(button);
    });
    popover.append(grid);
    const host = document.getElementById('classificationManagerModal')?.querySelector('.modal-content') ?? document.body;
    host.append(popover);
    trigger.setAttribute('aria-expanded', 'true');
    paint();
    reposition();
    const selected = popover.querySelector<HTMLButtonElement>('.is-selected') ?? popover.querySelector('button');
    selected?.focus();

    onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      if (target && (trigger.contains(target) || popover?.contains(target))) return;
      close();
    };
    onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !popover) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      trigger.focus();
    };
    onReposition = (): void => reposition();
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('resize', onReposition);
  };

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    open();
  });
  paint();
  return {
    element: wrap,
    value: (): string => current,
    close,
    setDisabled: (disabled: boolean): void => {
      trigger.disabled = disabled;
      if (disabled) close();
    },
  };
};

const warnClose = (message: string): void => {
  if (!closeWarning) return;
  closeWarning.textContent = message;
  closeWarning.hidden = false;
};

const clearCloseWarning = (): void => {
  if (!closeWarning) return;
  closeWarning.hidden = true;
  closeWarning.textContent = '';
};

const parseManager = (html: string): HTMLElement | null => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.getElementById('classificationManager');
};

async function fetchManager(kind: ManagerKind): Promise<HTMLElement | null> {
  const response = await fetch(endpointFor(kind), { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  if (!response.ok) throw new Error(`Could not load classifications (${response.status}).`);
  return parseManager(await response.text());
}

const preview = (kind: ManagerKind, name: string, color: string): HTMLElement => {
  if (kind === 'status') {
    const wrap = el('span', 'hub-status-indicator');
    wrap.style.setProperty('--bg', color);
    wrap.append(el('span', 'hub-status-dot'), document.createTextNode(name || i18next.t('No status')));
    return wrap;
  }
  const chip = el('span', 'hub-category-chip', name || i18next.t('Uncategorized'));
  chip.style.setProperty('--bg', color);
  return chip;
};

const updatePreview = (cell: HTMLElement, kind: ManagerKind, name: string, color: string): void => {
  cell.replaceChildren(preview(kind, name, color));
};

const fixedVisibility = (visibility: number): HTMLElement => el('span', 'hub-classification-visibility-readonly', visibility === 1 ? i18next.t('Private') : i18next.t('Lab'));

const visibilityChoice = (visibility: number, kind: ManagerKind, isDraft: boolean): HTMLElement => {
  const wrap = el('div', 'hub-classification-visibility-choice');
  const select = el('select', 'form-control form-control-sm') as HTMLSelectElement;
  select.setAttribute('aria-label', i18next.t('Visibility'));
  if (isDraft) {
    select.append(new Option(i18next.t('Lab'), 'lab', true, true));
    select.append(new Option(i18next.t('Private'), 'private'));
  } else if (visibility === 1) {
    select.append(new Option(i18next.t('Private'), 'private', true, true));
    select.append(new Option(i18next.t('Lab'), 'lab'));
  }
  const consequence = el('p', 'hub-classification-visibility-consequence', i18next.t('Publishing to Lab is permanent and cannot be reversed.'));
  consequence.hidden = true;
  select.addEventListener('change', () => { consequence.hidden = select.value !== 'lab'; });
  wrap.append(select, consequence);
  return wrap;
};

const visibilityText = (select: HTMLSelectElement | null, fallback: number): string => {
  if (select && !select.disabled) return select.value;
  return fallback === 1 ? 'private' : 'lab';
};

function initManager(root: HTMLElement, kind: ManagerKind, modalMode: boolean): void {
  const admin = root.dataset.admin === '1';
  const palette = parsePalette(root);
  const defaultColor = (root.dataset.defaultColor ?? palette[0] ?? '').replace('#', '').toLowerCase();
  const apiEndpoint = apiEndpointFor(kind);
  const rowsBody = root.querySelector<HTMLElement>('#classificationRows');
  const newButton = root.querySelector<HTMLButtonElement>('#classificationNew');
  const tableWrap = root.querySelector<HTMLElement>('#classificationTableWrap');
  const empty = root.querySelector<HTMLElement>('#classificationEmpty');
  const refreshNotice = root.querySelector<HTMLElement>('#classificationRefreshNotice');
  const deletePanel = root.querySelector<HTMLElement>('#classificationDeletePanel');
  const deleteQuestion = root.querySelector<HTMLElement>('#classificationDeleteQuestion');
  const deleteConfirm = root.querySelector<HTMLButtonElement>('#classificationDeleteConfirm');
  const deleteCancel = root.querySelector<HTMLButtonElement>('#classificationDeleteCancel');
  const deleteError = root.querySelector<HTMLElement>('#classificationDeleteError');
  let editingRow: ManagerRow | null = null;
  let deleteRow: ManagerRow | null = null;
  let busy = false;

  const setRowEditing = (row: ManagerRow): void => {
    editingRow = row;
    row.classList.add('is-editing');
  };

  const restore = (row: ManagerRow, html: string): void => {
    row.innerHTML = html;
    row.classList.remove('is-editing');
    if (editingRow === row) editingRow = null;
  };

  const refresh = async (): Promise<boolean> => {
    closeActiveColorPopover?.();
    try {
      const fresh = await fetchManager(kind);
      if (!fresh) throw new Error('The classification manager did not return data.');
      root.replaceWith(fresh);
      initManager(fresh, kind, modalMode);
      clearCloseWarning();
      return true;
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Could not refresh classifications.');
      return false;
    }
  };

  const setDeleting = (active: boolean): void => {
    modal?.classList.toggle('classification-manager-deleting', active);
  };

  const enterCommittedRecovery = (): void => {
    rowsBody.querySelectorAll('.is-editing').forEach((row) => row.classList.remove('is-editing'));
    editingRow = null;
    if (empty) empty.hidden = true;
    if (tableWrap) tableWrap.hidden = true;
    if (newButton) newButton.hidden = true;
    if (deletePanel) deletePanel.hidden = true;
    setDeleting(false);
    if (refreshNotice) {
      refreshNotice.textContent = i18next.t('The change was saved, but the list could not refresh. Close or reopen the manager to reload it.');
      refreshNotice.hidden = false;
    }
  };

  const openDelete = (row: ManagerRow): void => {
    if (!deletePanel || !deleteConfirm) return;
    closeActiveColorPopover?.();
    deleteRow = row;
    busy = false;
    setDeleting(true);
    if (tableWrap) tableWrap.hidden = true;
    if (newButton) newButton.hidden = true;
    if (deleteError) deleteError.hidden = true;
    if (deleteQuestion) deleteQuestion.textContent = `${i18next.t('Delete')} “${row.dataset.title ?? ''}”?`;
    deletePanel.hidden = false;
    deleteConfirm.disabled = false;
    deleteConfirm.textContent = i18next.t('Delete');
    deleteCancel?.focus();
  };

  const closeDelete = (): void => {
    if (busy) return;
    deletePanel!.hidden = true;
    deleteRow = null;
    setDeleting(false);
    if (tableWrap) tableWrap.hidden = false;
    if (newButton) newButton.hidden = false;
    if (deleteError) {
      deleteError.hidden = true;
      deleteError.textContent = '';
    }
  };

  const createInlineRow = (): void => {
    if (editingRow || busy) return;
    const row = el('tr', 'is-editing') as ManagerRow;
    row.dataset.draft = '1';
    const nameCell = el('td', 'hub-classification-name');
    const colorCell = el('td');
    const previewCell = el('td', 'hub-classification-preview');
    const visibilityCell = el('td', 'hub-classification-visibility');
    const actionsCell = el('td', 'text-right hub-classification-actions');
    const nameInput = el('input', 'form-control form-control-sm') as HTMLInputElement;
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = kind === 'status' ? i18next.t('Status name') : i18next.t('Category name');
    nameInput.setAttribute('aria-label', nameInput.placeholder);
    const colorControl = createColorControl(palette, defaultColor, () => {
      refreshPreview();
    });
    const visControl = admin ? visibilityChoice(0, kind, true) : fixedVisibility(1);
    const visSelect = visControl instanceof HTMLSelectElement ? visControl : visControl.querySelector<HTMLSelectElement>('select');
    const save = el('button', 'btn btn-primary btn-sm wzh-classification-save', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'btn btn-ghost btn-sm wzh-classification-cancel', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    const refreshPreview = (): void => updatePreview(previewCell, kind, nameInput.value.trim(), `#${colorControl.value()}`);
    nameInput.addEventListener('input', refreshPreview);
    cancel.addEventListener('click', () => {
      if (busy) return;
      colorControl.close();
      row.remove();
      editingRow = null;
      if (empty) empty.hidden = rowsBody.querySelectorAll('tr').length > 0;
    });
    save.addEventListener('click', async () => {
      if (busy) return;
      const name = nameInput.value.trim();
      if (!name) {
        notify.error(i18next.t('A classification name is required.'));
        nameInput.focus();
        return;
      }
      const payload = {
        name,
        color: colorControl.value(),
        visibility: visibilityText(visSelect, 1),
      };
      busy = true;
      managerPending = true;
      colorControl.close();
      colorControl.setDisabled(true);
      nameInput.disabled = true;
      if (visSelect) visSelect.disabled = true;
      save.disabled = true;
      cancel.disabled = true;
      try {
        await ApiC.post(apiEndpoint, payload);
      } catch {
        busy = false;
        managerPending = false;
        nameInput.disabled = false;
        colorControl.setDisabled(false);
        if (visSelect) visSelect.disabled = false;
        save.disabled = false;
        cancel.disabled = false;
        return;
      }
      managerChanged = true;
      if (!await refresh()) enterCommittedRecovery();
      managerPending = false;
      busy = false;
    });
    nameCell.append(nameInput);
    colorCell.append(colorControl.element);
    visibilityCell.append(visControl);
    actionsCell.append(save, cancel);
    row.append(nameCell, colorCell, previewCell, visibilityCell, actionsCell);
    rowsBody.append(row);
    if (empty) empty.hidden = true;
    setRowEditing(row);
    refreshPreview();
    nameInput.focus();
  };

  const editRow = (row: ManagerRow): void => {
    if (editingRow || busy) return;
    const original = row.innerHTML;
    const title = row.dataset.title ?? '';
    const color = `#${(row.dataset.color ?? 'bdbdbd').replace(/^#/, '')}`;
    const visibility = Number(row.dataset.visibility ?? '0');
    const running = row.dataset.running === '1';
    const canPublish = row.dataset.canPublish === '1';
    const cells = Array.from(row.children) as HTMLElement[];
    const nameCell = cells[0];
    const colorCell = cells[1];
    const previewCell = cells[2];
    const visibilityCell = cells[3];
    const actionsCell = cells[4];
    const nameInput = el('input', 'form-control form-control-sm') as HTMLInputElement;
    nameInput.type = 'text';
    nameInput.value = title;
    nameInput.disabled = running;
    nameInput.required = true;
    nameInput.setAttribute('aria-label', i18next.t('Name'));
    nameCell.replaceChildren(nameInput);
    const colorControl = createColorControl(palette, color, () => {
      refreshPreview();
    });
    colorCell.replaceChildren(colorControl.element);
    let visControl: HTMLElement;
    if (canPublish && !running) {
      visControl = visibilityChoice(visibility, kind, false);
    } else {
      visControl = fixedVisibility(visibility);
    }
    visibilityCell.replaceChildren(visControl);
    actionsCell.replaceChildren();
    const save = el('button', 'btn btn-primary btn-sm wzh-classification-save', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'btn btn-ghost btn-sm wzh-classification-cancel', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    const refreshPreview = (): void => updatePreview(previewCell, kind, nameInput.value.trim(), `#${colorControl.value()}`);
    nameInput.addEventListener('input', refreshPreview);
    cancel.addEventListener('click', () => {
      if (busy) return;
      colorControl.close();
      restore(row, original);
    });
    save.addEventListener('click', async () => {
      if (busy) return;
      const name = nameInput.value.trim();
      if (!name) {
        notify.error(i18next.t('A classification name is required.'));
        nameInput.focus();
        return;
      }
      const visSelect = visControl.querySelector<HTMLSelectElement>('select');
      const payload: Record<string, string> = {
        title: name,
        color: colorControl.value(),
      };
      if (visSelect && !visSelect.disabled) payload.visibility = visSelect.value;
      busy = true;
      managerPending = true;
      colorControl.close();
      colorControl.setDisabled(true);
      nameInput.disabled = true;
      if (visSelect) visSelect.disabled = true;
      save.disabled = true;
      cancel.disabled = true;
      try {
        await ApiC.patch(`${apiEndpoint}/${row.dataset.id}`, payload);
      } catch {
        busy = false;
        managerPending = false;
        nameInput.disabled = running;
        colorControl.setDisabled(false);
        if (visSelect) visSelect.disabled = false;
        save.disabled = false;
        cancel.disabled = false;
        return;
      }
      managerChanged = true;
      if (!await refresh()) enterCommittedRecovery();
      managerPending = false;
      busy = false;
    });
    actionsCell.append(save, cancel);
    setRowEditing(row);
    refreshPreview();
    nameInput.focus();
  };

  newButton?.addEventListener('click', createInlineRow);
  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const action = target?.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action !== 'classification-edit' && action !== 'classification-delete') return;
    const row = target?.closest<ManagerRow>('tr[data-id]');
    if (!row || busy) return;
    if (action === 'classification-edit') editRow(row);
    else openDelete(row);
  });
  deleteCancel?.addEventListener('click', closeDelete);
  deleteConfirm?.addEventListener('click', async () => {
    if (!deleteRow || busy) return;
    busy = true;
    managerPending = true;
    deleteConfirm.disabled = true;
    deleteConfirm.textContent = i18next.t('Deleting...');
    const deletedRow = deleteRow;
    const deletedId = Number(deletedRow.dataset.id);
    try {
      await ApiC.delete(`${apiEndpoint}/${deletedId}`);
    } catch (error) {
      if (deleteError) {
        deleteError.hidden = false;
        deleteError.textContent = error instanceof Error ? error.message : i18next.t('Could not delete this classification.');
      }
      busy = false;
      managerPending = false;
      deleteConfirm.disabled = false;
      deleteConfirm.textContent = i18next.t('Delete');
      return;
    }
    managerDeletedIds.add(deletedId);
    managerChanged = true;
    deletedRow.remove();
    deleteRow = null;
    setDeleting(false);
    if (deletePanel) deletePanel.hidden = true;
    if (empty) empty.hidden = rowsBody.querySelectorAll('tr[data-id]').length > 0;
    if (!await refresh()) enterCommittedRecovery();
    managerPending = false;
    busy = false;
  });

  if (modalMode) {
    if (newButton && modalActions) {
      newButton.classList.add('hub-classification-modal-new');
      modalActions.replaceChildren(newButton);
    }
    $(root).on('classification-unsaved', () => warnClose(i18next.t('Finish Save or Cancel before closing this manager.')));
  }
}

async function synchronizeEditableRecord(kind: ManagerKind, deleted: Set<number>): Promise<void> {
  const selectIds = kind === 'category'
    ? ['experimentCategory', 'methodCategory']
    : ['experimentStatus'];
  const selects = selectIds
    .map(id => document.getElementById(id) as HTMLSelectElement | null)
    .filter((select): select is HTMLSelectElement => select !== null);
  if (selects.length === 0) return;

  const rows = new Map<string, { title: string; visibility: string }>();
  try {
    const fresh = await fetchManager(kind);
    if (!fresh) throw new Error('The classification manager did not return data.');
    fresh.querySelectorAll<HTMLElement>('#classificationRows tr[data-id]').forEach((row) => {
      rows.set(row.dataset.id ?? '', {
        title: row.dataset.title ?? '',
        visibility: row.dataset.visibility ?? '0',
      });
    });
  } catch {
    // Definition may be gone when its deletion already cleared this reference.
  }

  selects.forEach((select) => {
    const selected = select.value;
    for (const option of Array.from(select.options)) {
      if (option.value === '') continue;
      const row = rows.get(option.value);
      if (row) {
        option.textContent = row.title;
      } else if (deleted.has(Number(option.value))) {
        option.remove();
      }
    }
    if (selected && deleted.has(Number(selected))) {
      select.value = '';
      return;
    }
    if (deleted.size === 0 && rows.size === 0) return;
    const existing = new Set(Array.from(select.options, option => option.value));
    rows.forEach((row, id) => {
      if (existing.has(id)) return;
      const groupLabel = kind === 'category'
        ? (row.visibility === '1' ? 'My categories' : 'Lab')
        : (row.visibility === '1' ? 'My statuses' : 'Lab');
      let group = Array.from(select.querySelectorAll<HTMLOptGroupElement>('optgroup'))
        .find(candidate => candidate.label === groupLabel);
      if (!group) {
        group = document.createElement('optgroup');
        group.label = groupLabel;
        select.append(group);
      }
      const option = document.createElement('option');
      option.value = id;
      option.textContent = row.title;
      group.append(option);
    });
  });
}

function synchronizeOrigin(): void {
  if (!managerChanged) return;
  managerChanged = false;
  const deleted = new Set(managerDeletedIds);
  const root = document.getElementById('classificationManager');
  const kind: ManagerKind = root?.dataset.kind === 'status' ? 'status' : 'category';
  const editableRecord = document.getElementById('experimentDocument')?.dataset.editable === '1'
    || document.getElementById('templateDocument')?.dataset.editable === '1';
  if (editableRecord) {
    void synchronizeEditableRecord(kind, deleted);
    return;
  }
  const url = new URL(window.location.href);
  for (const id of deleted) {
    if (url.searchParams.get(kind) === String(id)) {
      url.searchParams.delete(kind);
    }
  }
  window.location.assign(url.toString());
}

const managerKind = (root: HTMLElement): ManagerKind => root.dataset.kind === 'status' ? 'status' : 'category';

if (directManager) {
  initManager(directManager, managerKind(directManager), false);
}

if (modal && modalBody) {
  const showModal = (): void => {
    clearCloseWarning();
    $(modal).modal('show');
  };
  const closeModal = (): void => {
    $(modal).modal('hide');
  };
  const openManager = async (kind: ManagerKind, trigger: HTMLElement): Promise<void> => {
    managerTrigger = trigger;
    managerChanged = false;
    managerDeletedIds = new Set<number>();
    managerPending = false;
    clearCloseWarning();
    try {
      const fresh = await fetchManager(kind);
      if (!fresh) throw new Error('The classification manager did not return data.');
      modalBody.replaceChildren(fresh);
      const title = fresh.dataset.title ?? i18next.t('Manage classifications');
      if (modalTitle) {
        modalTitle.textContent = title;
        modalTitle.dataset.defaultTitle = title;
      }
      if (modalIntro) modalIntro.textContent = fresh.dataset.intro ?? '';
      initManager(fresh, kind, true);
      showModal();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Could not open classifications.');
    }
  };

  on('open-classification-manager', (trigger: HTMLElement) => {
    void openManager(trigger.dataset.kind === 'status' ? 'status' : 'category', trigger);
  });

  let pageScrollY = 0;
  $(modal).on('show.bs.modal', () => {
    pageScrollY = window.scrollY;
    document.documentElement.classList.add('classification-manager-open');
    document.documentElement.style.setProperty('overflow', 'hidden', 'important');
    document.body.style.setProperty('overflow', 'hidden', 'important');
    // Fixed body removes root scrollbars even in Edge's non-overlay mode.
    document.body.style.setProperty('position', 'fixed');
    document.body.style.setProperty('top', `-${pageScrollY}px`);
    document.body.style.setProperty('width', '100%');
  });
  $(modal).on('hidden.bs.modal', () => {
    closeActiveColorPopover?.();
    document.documentElement.classList.remove('classification-manager-open');
    document.documentElement.style.removeProperty('overflow');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('position');
    document.body.style.removeProperty('top');
    document.body.style.removeProperty('width');
    window.scrollTo(0, pageScrollY);
  });
  $(modal).on('hide.bs.modal', (event) => {
    const root = modalBody.querySelector<HTMLElement>('#classificationManager');
    // Idle X may discard an inline draft. Pending writes/refresh and the
    // inline Delete decision must not disappear from under the request.
    if (managerPending || root?.querySelector('#classificationDeletePanel:not([hidden])')) {
      event.preventDefault();
      warnClose(i18next.t('Wait for the current change to finish and finish Delete or Cancel before closing this manager.'));
    }
  });
  $(modal).on('hidden.bs.modal', () => {
    managerPending = false;
    managerTrigger?.focus();
    managerTrigger = null;
    clearCloseWarning();
    synchronizeOrigin();
  });

  doneButton?.addEventListener('click', () => {
    closeActiveColorPopover?.();
    const root = modalBody.querySelector<HTMLElement>('#classificationManager');
    if (managerPending || root?.querySelector('.is-editing') || root?.querySelector('#classificationDeletePanel:not([hidden])')) {
      warnClose(i18next.t('Finish Save or Cancel before closing this manager.'));
      return;
    }
    closeModal();
  });
}
