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

const endpointFor = (kind: ManagerKind): string => kind === 'status' ? 'experiments-status.php' : 'experiments-categories.php';
const apiEndpointFor = (kind: ManagerKind): string => `teams/current/${kind === 'status' ? 'experiments_status' : 'experiments_categories'}`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
};

const randomColor = (): string => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;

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
  const apiEndpoint = apiEndpointFor(kind);
  const rowsBody = root.querySelector<HTMLElement>('#classificationRows');
  const newButton = root.querySelector<HTMLButtonElement>('#classificationNew');
  const tableWrap = root.querySelector<HTMLElement>('#classificationTableWrap');
  const empty = root.querySelector<HTMLElement>('#classificationEmpty');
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

  const refresh = async (): Promise<void> => {
    try {
      const fresh = await fetchManager(kind);
      if (!fresh) throw new Error('The classification manager did not return data.');
      root.replaceWith(fresh);
      initManager(fresh, kind, modalMode);
      clearCloseWarning();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Could not refresh classifications.');
    }
  };

  const setDeleting = (active: boolean): void => {
    modal?.classList.toggle('classification-manager-deleting', active);
  };

  const openDelete = (row: ManagerRow): void => {
    if (!deletePanel || !deleteConfirm) return;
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
    deleteConfirm.focus();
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
    const colorInput = el('input', 'form-control form-control-sm color-input') as HTMLInputElement;
    colorInput.type = 'color';
    colorInput.value = randomColor();
    colorInput.setAttribute('aria-label', i18next.t('Color'));
    const visControl = admin ? visibilityChoice(0, kind, true) : fixedVisibility(1);
    const visSelect = visControl instanceof HTMLSelectElement ? visControl : visControl.querySelector<HTMLSelectElement>('select');
    const save = el('button', 'btn btn-primary btn-sm wzh-classification-save', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'btn btn-ghost btn-sm wzh-classification-cancel', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    const refreshPreview = (): void => updatePreview(previewCell, kind, nameInput.value.trim(), colorInput.value);
    nameInput.addEventListener('input', refreshPreview);
    colorInput.addEventListener('input', refreshPreview);
    cancel.addEventListener('click', () => {
      if (busy) return;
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
      busy = true;
      save.disabled = true;
      cancel.disabled = true;
      try {
        await ApiC.post(apiEndpoint, {
          name,
          color: colorInput.value.replace('#', ''),
          visibility: visibilityText(visSelect, 1),
        });
        managerChanged = true;
        busy = false;
        await refresh();
      } catch {
        busy = false;
        save.disabled = false;
        cancel.disabled = false;
      }
    });
    nameCell.append(nameInput);
    colorCell.append(colorInput);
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
    const colorInput = el('input', 'form-control form-control-sm color-input') as HTMLInputElement;
    colorInput.type = 'color';
    colorInput.value = color;
    colorInput.setAttribute('aria-label', i18next.t('Color'));
    colorCell.replaceChildren(colorInput);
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
    const refreshPreview = (): void => updatePreview(previewCell, kind, nameInput.value.trim(), colorInput.value);
    nameInput.addEventListener('input', refreshPreview);
    colorInput.addEventListener('input', refreshPreview);
    cancel.addEventListener('click', () => {
      if (busy) return;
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
      busy = true;
      save.disabled = true;
      cancel.disabled = true;
      const visSelect = visControl.querySelector<HTMLSelectElement>('select');
      const payload: Record<string, string> = {
        title: name,
        color: colorInput.value.replace('#', ''),
      };
      if (visSelect && !visSelect.disabled) payload.visibility = visSelect.value;
      try {
        await ApiC.patch(`${apiEndpoint}/${row.dataset.id}`, payload);
        managerChanged = true;
        busy = false;
        await refresh();
      } catch {
        busy = false;
        save.disabled = false;
        cancel.disabled = false;
      }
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
    deleteConfirm.disabled = true;
    deleteConfirm.textContent = i18next.t('Deleting...');
    const deletedId = Number(deleteRow.dataset.id);
    try {
      await ApiC.delete(`${apiEndpoint}/${deletedId}`);
      managerDeletedIds.add(deletedId);
      managerChanged = true;
      busy = false;
      deleteRow = null;
      setDeleting(false);
      if (deletePanel) deletePanel.hidden = true;
      await refresh();
    } catch (error) {
      if (deleteError) {
        deleteError.hidden = false;
        deleteError.textContent = error instanceof Error ? error.message : i18next.t('Could not delete this classification.');
      }
      busy = false;
      deleteConfirm.disabled = false;
      deleteConfirm.textContent = i18next.t('Delete');
    }
  });

  if (modalMode) {
    if (newButton && modalActions) {
      newButton.classList.add('hub-classification-modal-new');
      modalActions.replaceChildren(newButton);
    }
    $(root).on('classification-unsaved', () => warnClose(i18next.t('Finish Save or Cancel before closing this manager.')));
  }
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
    // The header X may discard an inline edit; Delete confirmation still
    // requires an explicit cancel/delete decision.
    if (root?.querySelector('#classificationDeletePanel:not([hidden])')) {
      event.preventDefault();
      warnClose(i18next.t('Finish Delete or Cancel before closing this manager.'));
    }
  });
  $(modal).on('hidden.bs.modal', () => {
    managerTrigger?.focus();
    managerTrigger = null;
    clearCloseWarning();
  });

  doneButton?.addEventListener('click', () => {
    const root = modalBody.querySelector<HTMLElement>('#classificationManager');
    if (root?.querySelector('.is-editing') || root?.querySelector('#classificationDeletePanel:not([hidden])')) {
      warnClose(i18next.t('Finish Save or Cancel before closing this manager.'));
      return;
    }
    if (!managerChanged) {
      closeModal();
      return;
    }
    const editableRecord = document.getElementById('experimentDocument')?.dataset.editable === '1';
    if (editableRecord) {
      closeModal();
      return;
    }
    const url = new URL(window.location.href);
    for (const id of managerDeletedIds) {
      if (url.searchParams.get('category') === String(id) || url.searchParams.get('status') === String(id)) {
        url.searchParams.delete('category');
        url.searchParams.delete('status');
      }
    }
    window.location.href = url.toString();
  });
}
