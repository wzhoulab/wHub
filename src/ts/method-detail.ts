/**
 * Stage 4I Method Overview / Edit Template interactions.
 * Reuses the Stage 4C create-experiment modal and existing API client.
 */
import './template-detail';
import $ from 'jquery';
import { ApiC } from './api';
import { getEditor } from './Editor.class';
import { on } from './handlers';
import { showModal, showModalAndFocusFirstInput } from './common';
import i18next from './i18n';
import { notify } from './notify';

const root = document.getElementById('methodDetail');
if (root) {
  const methodId = Number(root.dataset.methodId);
  const isEdit = root.dataset.edit === '1';

  // Open PDF always creates a separate browsing context; keep the anchor's
  // href/target for middle-click and accessibility, but make the primary click
  // explicit so no browser treats the inline PDF as a same-tab navigation.
  on('open-method-pdf', async (el: HTMLElement, event: Event) => {
    event.preventDefault();
    const url = el.getAttribute('href');
    if (!url) return;
    // Open the tab synchronously inside the user gesture, then place a Blob URL
    // in it. A direct download.php link can be intercepted as a download by
    // browser download managers; the Blob keeps the native inline PDF viewer.
    const viewer = window.open('', '_blank');
    if (!viewer || viewer === window) return;
    viewer.document.write('<p style="font: 16px sans-serif; padding: 24px;">Opening PDF…</p>');
    viewer.document.close();
    try {
      const response = await fetch(url, { credentials: 'same-origin' });
      if (!response.ok) throw new Error('Could not load PDF');
      const blob = new Blob([await response.blob()], { type: 'application/pdf' });
      viewer.location.href = URL.createObjectURL(blob);
    } catch {
      viewer.document.body.textContent = 'Could not open the PDF.';
    }
  });

  // SOP version switcher: selecting a historical PDF reloads the read-only view.
  const sopVersion = document.getElementById('methodSopVersion') as HTMLSelectElement | null;
  sopVersion?.addEventListener('change', () => {
    if (!sopVersion.value) return;
    const url = new URL(window.location.href);
    url.searchParams.set('sop', sopVersion.value);
    window.location.href = url.toString();
  });

  const sopModal = document.getElementById('methodSopModal');
  const sopForm = document.getElementById('methodSopForm') as HTMLFormElement | null;
  const sopFile = document.getElementById('methodSopFile') as HTMLInputElement | null;
  const sopSave = document.getElementById('methodSopSave') as HTMLButtonElement | null;
  const sopName = document.getElementById('methodSopFileName');
  const sopError = document.getElementById('methodSopError');

  const setSopError = (message: string): void => {
    if (!sopError) return;
    sopError.hidden = message === '';
    sopError.textContent = message;
  };
  const syncSopFile = (): void => {
    const file = sopFile?.files?.[0];
    const valid = file !== undefined && file.name.toLowerCase().endsWith('.pdf');
    if (sopSave) sopSave.disabled = !valid;
    if (sopName) sopName.textContent = file ? file.name : '';
    setSopError(file && !valid ? 'Only PDF files can be used as a Laboratory SOP.' : '');
  };

  on('open-method-sop', () => {
    if (!sopModal) return;
    if (sopFile) sopFile.value = '';
    syncSopFile();
    showModalAndFocusFirstInput('#methodSopModal');
  });
  sopFile?.addEventListener('change', syncSopFile);
  const sopDrop = document.getElementById('methodSopDrop');
  ['dragenter', 'dragover'].forEach((type) => {
    sopDrop?.addEventListener(type, (event) => {
      event.preventDefault();
      sopDrop.classList.add('is-dragover');
    });
  });
  ['dragleave', 'drop'].forEach((type) => {
    sopDrop?.addEventListener(type, (event) => {
      event.preventDefault();
      sopDrop.classList.remove('is-dragover');
    });
  });
  sopDrop?.addEventListener('drop', (event) => {
    const file = (event as DragEvent).dataTransfer?.files?.[0];
    if (!file || !sopFile) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    sopFile.files = transfer.files;
    syncSopFile();
  });
  on('remove-method-sop-file', () => {
    if (sopFile) sopFile.value = '';
    syncSopFile();
  });
  sopForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = sopFile?.files?.[0];
    if (!file) return;
    const data = new FormData();
    data.append('file', file);
    if (sopSave) sopSave.disabled = true;
    try {
      await ApiC.post(`experiments_templates/${methodId}/sop`, data);
      window.location.reload();
    } catch (error) {
      setSopError(error instanceof Error ? error.message : 'Could not upload the SOP.');
      if (sopSave) sopSave.disabled = false;
    }
  });

  on('set-method-sop', async (el: HTMLElement) => {
    await ApiC.patch(`experiments_templates/${methodId}/sop`, { upload_id: Number(el.dataset.uploadId) });
    window.location.reload();
  });

  // Comment posting is server-bound to the current SOP version.
  on('add-method-comment', async () => {
    const area = document.getElementById('methodCommentArea') as HTMLTextAreaElement | null;
    const comment = area?.value.trim() ?? '';
    if (!comment) return;
    await ApiC.post(`experiments_templates/${methodId}/comments`, { comment });
    window.location.reload();
  });
  on('copy-method', async (el: HTMLElement) => {
    if (el.hasAttribute('disabled')) return;
    el.setAttribute('disabled', 'disabled');
    try {
      const newId = await ApiC.post2location(`experiments_templates/${methodId}`, { action: 'copy' });
      el.dataset.copiedId = String(newId);
      notify.success(i18next.t('Copied to My Methods'));
    } finally {
      // Keep the source page and the Copy action in place after success.
      el.removeAttribute('disabled');
    }
  });

  on('edit-method-comment', async (el: HTMLElement) => {
    const next = window.prompt('Edit comment', el.dataset.comment ?? '');
    if (next !== null && next.trim() !== '') {
      await ApiC.patch(`experiments_templates/${methodId}/comments/${el.dataset.id}`, { comment: next });
      window.location.reload();
    }
  });
  on('destroy-method-comment', async (el: HTMLElement) => {
    if (window.confirm('Delete this comment?')) {
      await ApiC.delete(`experiments_templates/${methodId}/comments/${el.dataset.id}`);
      window.location.reload();
    }
  });

  // Hierarchical grants: Update SOP requires and enables its parent.
  const grantModal = document.getElementById('methodGrantsModal');
  const grantForm = document.getElementById('methodGrantsForm') as HTMLFormElement | null;
  const syncGrantRow = (sop: HTMLInputElement): void => {
    const edit = grantForm?.querySelector<HTMLInputElement>(`.method-grant-edit[value="${sop.value}"]`);
    if (!edit) return;
    sop.disabled = !edit.checked;
    if (!edit.checked) sop.checked = false;
  };
  grantForm?.querySelectorAll<HTMLInputElement>('.method-grant-edit').forEach((edit) => {
    edit.addEventListener('change', () => {
      const sop = grantForm.querySelector<HTMLInputElement>(`.method-grant-sop[value="${edit.value}"]`);
      if (sop) {
        sop.checked = edit.checked && sop.checked;
        syncGrantRow(sop);
      }
    });
  });
  grantForm?.querySelectorAll<HTMLInputElement>('.method-grant-sop').forEach(syncGrantRow);
  const resetGrantForm = (): void => {
    grantForm?.querySelectorAll<HTMLInputElement>('.method-grant-edit').forEach((edit) => {
      edit.checked = edit.dataset.initialChecked === '1';
      const sop = grantForm.querySelector<HTMLInputElement>(`.method-grant-sop[value="${edit.value}"]`);
      if (sop) {
        sop.checked = sop.dataset.initialChecked === '1';
        sop.disabled = !edit.checked;
      }
    });
  };
  const closeGrantModal = (): void => {
    resetGrantForm();
    if (!grantModal) return;
    grantModal.classList.remove('show');
    grantModal.style.display = 'none';
    grantModal.setAttribute('aria-hidden', 'true');
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => backdrop.remove());
    document.body.classList.remove('modal-open');
    $(grantModal).modal('dispose');
  };
  grantModal?.addEventListener('hidden.bs.modal', resetGrantForm);
  grantModal?.querySelectorAll<HTMLElement>('[data-dismiss="modal"]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeGrantModal();
    });
  });
  grantModal?.addEventListener('click', (event) => {
    if (event.target === grantModal) closeGrantModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && grantModal?.classList.contains('show')) closeGrantModal();
  });
  on('open-method-grants', () => {
    if (grantModal) showModal('#methodGrantsModal');
  });
  grantForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const members: Array<{ userid: number; can_edit_body: number; can_update_sop: number }> = [];
    grantForm.querySelectorAll<HTMLInputElement>('.method-grant-edit:checked').forEach((edit) => {
      const sop = grantForm.querySelector<HTMLInputElement>(`.method-grant-sop[value="${edit.value}"]`);
      members.push({ userid: Number(edit.value), can_edit_body: 1, can_update_sop: sop?.checked ? 1 : 0 });
    });
    await ApiC.patch(`experiments_templates/${methodId}/grants`, { members: JSON.stringify(members) });
    window.location.reload();
  });

  // Minimal editor save/cancel with dirty confirmation. Manager metadata is
  // part of the same form and must participate in the guard.
  let baselineBody = root.dataset.initialBody ?? '';
  const titleInput = document.getElementById('methodTitle') as HTMLInputElement | null;
  const categoryInput = document.getElementById('methodCategory') as HTMLSelectElement | null;
  let baselineTitle = titleInput?.value ?? null;
  let baselineCategory = categoryInput?.value ?? null;
  let bodyTouched = false;
  const markBodyTouched = (): void => { bodyTouched = true; };
  (document.getElementById('body_area') as HTMLTextAreaElement | null)?.addEventListener('input', markBodyTouched);
  const bindEditorTouch = (): void => {
    const frame = document.querySelector<HTMLIFrameElement>('.tox-edit-area iframe');
    try {
      frame?.contentDocument?.addEventListener('input', markBodyTouched);
    } catch {
      // The editor iframe may not be same-origin during teardown; the next
      // interval tick or the textarea listener still covers the normal case.
    }
  };
  const editorTouchTimer = window.setInterval(bindEditorTouch, 150);
  window.setTimeout(() => window.clearInterval(editorTouchTimer), 3000);
  const currentBody = (): string => {
    try {
      return getEditor().getContent();
    } catch {
      return (document.getElementById('body_area') as HTMLTextAreaElement | null)?.value ?? '';
    }
  };
  const isDirty = (): boolean => isEdit && (
    currentBody() !== baselineBody
    || (titleInput !== null && titleInput.value !== baselineTitle)
    || (categoryInput !== null && categoryInput.value !== baselineCategory)
  );
  const markFormClean = (): void => {
    baselineBody = currentBody();
    if (titleInput) baselineTitle = titleInput.value;
    if (categoryInput) baselineCategory = categoryInput.value;
    // The shared editor guard also inspects TinyMCE's dirty flag; clear it so
    // an accepted discard/successful save does not produce a second prompt.
    const editor = (window as unknown as { tinymce?: { activeEditor?: { setDirty?: (dirty: boolean) => void } } })
      .tinymce?.activeEditor;
    editor?.setDirty?.(false);
  };
  const confirmDiscardAndClean = (): boolean => {
    if (isDirty() && !window.confirm('Discard unsaved changes?')) return false;
    markFormClean();
    return true;
  };
  const markBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', markBeforeUnload);
  // TinyMCE may normalize the server HTML on initialization; capture the
  // editor's normalized baseline so an untouched editor is not dirty.
  window.setTimeout(() => {
    if (isEdit && !bodyTouched && document.querySelector('.tox-tinymce')) baselineBody = currentBody();
  }, 800);

  document.querySelector<HTMLAnchorElement>('.method-back')?.addEventListener('click', (event) => {
    if (!confirmDiscardAndClean()) event.preventDefault();
  });
  document.querySelector<HTMLAnchorElement>('[data-action="cancel-method-edit"]')?.addEventListener('click', (event) => {
    if (!confirmDiscardAndClean()) event.preventDefault();
  });
  document.querySelectorAll<HTMLAnchorElement>('.hub-workspace-tabs a[href]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (isEdit && !confirmDiscardAndClean()) event.preventDefault();
    });
  });

  on('save-method-template', async () => {
    const form = document.getElementById('methodEditForm') as HTMLFormElement | null;
    if (!form) return;
    const params: Record<string, string | number | null> = { body: currentBody() };
    const title = form.querySelector<HTMLInputElement>('#methodTitle');
    const category = form.querySelector<HTMLSelectElement>('#methodCategory');
    if (title) params.title = title.value;
    if (category) params.category = category.value === '' ? null : Number(category.value);
    await ApiC.patch(`experiments_templates/${methodId}`, params);
    markFormClean();
    window.location.href = `templates.php?mode=view&id=${methodId}`;
  });
}
