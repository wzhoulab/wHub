import $ from 'jquery';
import { ApiC } from './api';
import { notify } from './notify';
import i18next from './i18n';

const manager = document.getElementById('classificationManager');
if (manager) {
  const kind = manager.dataset.kind === 'status' ? 'status' : 'category';
  const endpoint = `teams/current/${kind === 'status' ? 'experiments_status' : 'experiments_categories'}`;
  const admin = manager.dataset.admin === '1';
  const rowsBody = document.getElementById('classificationRows') as HTMLElement;
  const newButton = document.getElementById('classificationNew') as HTMLButtonElement;
  const deleteModal = document.getElementById('classificationDeleteModal');
  const deleteQuestion = document.getElementById('classificationDeleteQuestion');
  const deleteConfirm = document.getElementById('classificationDeleteConfirm') as HTMLButtonElement;
  const deleteError = document.getElementById('classificationDeleteError');
  let editingRow: HTMLTableRowElement | null = null;
  let deleteRow: HTMLTableRowElement | null = null;
  let busy = false;

  const randomColor = (): string => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const preview = (name: string, color: string): HTMLElement => {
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
  const updatePreview = (cell: HTMLElement, name: string, color: string): void => {
    cell.replaceChildren(preview(name, color));
  };
  const restore = (row: HTMLTableRowElement, html: string): void => {
    row.innerHTML = html;
    row.classList.remove('is-editing');
  };
  const makeControls = (row: HTMLTableRowElement): void => {
    const original = row.innerHTML;
    const title = row.dataset.title ?? '';
    const color = `#${(row.dataset.color ?? 'bdbdbd').replace(/^#/, '')}`;
    const running = row.dataset.running === '1';
    const visibility = Number(row.dataset.visibility ?? '0');
    const canPublish = row.dataset.canPublish === '1';
    row.classList.add('is-editing');
    const nameCell = row.children[0] as HTMLElement;
    const colorCell = row.children[1] as HTMLElement;
    const previewCell = row.children[2] as HTMLElement;
    const visibilityCell = row.children[3] as HTMLElement;
    const actionsCell = row.children[4] as HTMLElement;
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
    colorCell.replaceChildren(colorInput, el('code', '', color));
    const visSelect = el('select', 'form-control form-control-sm') as HTMLSelectElement;
    if (running || row.dataset.legacy === '1' || (visibility === 0 && !canPublish)) {
      visSelect.append(new Option(i18next.t('Lab'), 'lab', true, true));
      visSelect.disabled = true;
    } else if (visibility === 1 && !canPublish) {
      visSelect.append(new Option(i18next.t('Private'), 'private', true, true));
      visSelect.disabled = true;
    } else {
      visSelect.append(new Option(i18next.t('Private'), 'private', visibility === 1, visibility === 1));
      visSelect.append(new Option(i18next.t('Lab'), 'lab', visibility === 0, visibility === 0));
    }
    visibilityCell.replaceChildren(visSelect);
    actionsCell.replaceChildren();
    const save = el('button', 'btn btn-primary btn-sm', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'btn btn-ghost btn-sm', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      restore(row, original);
      editingRow = null;
    });
    const refresh = (): void => updatePreview(previewCell, nameInput.value.trim(), colorInput.value);
    nameInput.addEventListener('input', refresh);
    colorInput.addEventListener('input', () => {
      (colorCell.querySelector('code') as HTMLElement).textContent = colorInput.value;
      refresh();
    });
    const commit = async (): Promise<void> => {
      if (busy) return;
      const name = nameInput.value.trim();
      if (!name) {
        notify.error(i18next.t('A classification name is required.'));
        nameInput.focus();
        return;
      }
      busy = true;
      save.disabled = true;
      const visibilityValue = visSelect.disabled ? (visibility === 1 ? 'private' : 'lab') : visSelect.value;
      try {
        await ApiC.patch(`${endpoint}/${row.dataset.id}`, {
          title: name,
          color: colorInput.value.replace('#', ''),
          ...(running ? {} : { visibility: visibilityValue }),
        });
        window.location.reload();
      } catch {
        busy = false;
        save.disabled = false;
      }
    };
    save.addEventListener('click', () => void commit());
    cancel.addEventListener('click', () => {
      if (!busy) {
        restore(row, original);
        editingRow = null;
      }
    });
    actionsCell.append(save, cancel);
    nameInput.focus();
  };
  const makeDraft = (): void => {
    if (editingRow) return;
    const row = el('tr', 'is-editing') as HTMLTableRowElement;
    row.dataset.draft = '1';
    row.dataset.canPublish = admin ? '1' : '0';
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
    const code = el('code', '', colorInput.value);
    const visSelect = el('select', 'form-control form-control-sm') as HTMLSelectElement;
    if (admin) {
      visSelect.append(new Option(i18next.t('Lab'), 'lab', true, true));
      visSelect.append(new Option(i18next.t('Private'), 'private'));
    } else {
      visSelect.append(new Option(i18next.t('Private'), 'private', true, true));
      visSelect.disabled = true;
    }
    const save = el('button', 'btn btn-primary btn-sm', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'btn btn-ghost btn-sm', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    const refresh = (): void => updatePreview(previewCell, nameInput.value.trim(), colorInput.value);
    nameInput.addEventListener('input', refresh);
    colorInput.addEventListener('input', () => {
      code.textContent = colorInput.value;
      refresh();
    });
    cancel.addEventListener('click', () => {
      if (busy) return;
      row.remove();
      editingRow = null;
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
      try {
        await ApiC.post(endpoint, {
          name,
          color: colorInput.value.replace('#', ''),
          visibility: visSelect.value,
        });
        window.location.reload();
      } catch {
        busy = false;
        save.disabled = false;
      }
    });
    nameCell.append(nameInput);
    colorCell.append(colorInput, code);
    visibilityCell.append(visSelect);
    actionsCell.append(save, cancel);
    row.append(nameCell, colorCell, previewCell, visibilityCell, actionsCell);
    refresh();
    rowsBody.append(row);
    editingRow = row;
    nameInput.focus();
  };

  newButton?.addEventListener('click', makeDraft);
  rowsBody.querySelectorAll<HTMLTableRowElement>('tr[data-id]').forEach((row) => {
    row.querySelector('[data-action="classification-edit"]')?.addEventListener('click', () => {
      if (editingRow) return;
      editingRow = row;
      makeControls(row);
    });
    row.querySelector('[data-action="classification-delete"]')?.addEventListener('click', () => {
      if (editingRow || busy || !deleteModal) return;
      deleteRow = row;
      if (deleteError) deleteError.hidden = true;
      if (deleteQuestion) deleteQuestion.textContent = `${i18next.t('Delete')} “${row.dataset.title ?? ''}”?`;
      if (deleteConfirm) {
        deleteConfirm.disabled = false;
        deleteConfirm.textContent = i18next.t('Delete');
      }
      $(deleteModal).modal('show');
    });
  });
  deleteConfirm?.addEventListener('click', async () => {
    if (busy || !deleteRow) return;
    busy = true;
    deleteConfirm.disabled = true;
    deleteConfirm.textContent = i18next.t('Deleting...');
    try {
      await ApiC.delete(`${endpoint}/${deleteRow.dataset.id}`);
      window.location.reload();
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
  deleteModal?.addEventListener('hidden.bs.modal', () => {
    deleteRow = null;
    if (deleteConfirm) deleteConfirm.disabled = false;
  });
}
