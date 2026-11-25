/**
 * @author Nicolas CARPi @ Deltablot
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */
import $ from 'jquery';
import { ApiC } from './api';
import { updateExperimentMetadata } from './experiment-metadata';
import { Malle, InputType } from '@deltablot/malle';
import type { SelectOptions } from '@deltablot/malle';
import 'bootstrap/js/src/modal.js';
import FavTag from './FavTag.class';
import Heartbeat from './Heartbeat.class';
import ScrollButtons from './ScrollButtons.class';
import { clearLocalStorage, rememberLastSelected, selectLastSelected } from './localStorage';
import {
  adjustHiddenState,
  clearForm,
  collectForm,
  escapeExtendedQuery,
  generateMetadataLink,
  handleReloads,
  getInput,
  getSafeElementById,
  getRandomColor,
  listenTrigger,
  makeSortableGreatAgain,
  mkSpin,
  mkSpinStop,
  permissionsToJson,
  relativeMoment,
  reloadElements,
  replaceWithTitle,
  toggleEditCompound,
  toggleGrayClasses,
  toggleIcon,
  TomSelect,
  updateEntityBody,
  updateCatStat,
  makeMalleableColumnsGreatAgain, rebuildTomSelectOptions,
  mountRors,
  delayConfirmation,
  initPermissionsTomSelects,
  PERMISSION_SELECT_IDS,
  reloadEntitiesShow,
} from './misc';
import i18next from './i18n';
import { Metadata } from './Metadata.class';
import { DateTime } from 'luxon';
import { Action, EntityType, Model, LinkSubModel, SingularEntityType } from './interfaces';
import type { MathJaxObject } from '@mathjax/src/js/components/startup.js';
declare const MathJax: MathJaxObject;
import 'bootstrap-markdown-fa5/js/bootstrap-markdown';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.de.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.es.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.fr.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.it.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.ja.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.kr.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.nl.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.pl.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.ptBR.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.ru.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.sl.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.sv.js';
import 'bootstrap-markdown-fa5/locale/bootstrap-markdown.zh.js';
import { notify } from './notify';
import TableSorting from './TableSorting.class';
import { KeyboardShortcuts } from './KeyboardShortcuts.class';
import JsonEditorHelper from './JsonEditorHelper.class';
import { Counter } from './Counter.class';
import { getEditor } from './Editor.class';
import Todolist from './Todolist.class';
import { entity } from './getEntity';
import { get, on } from './handlers';
import Tab from './Tab.class';
import { core } from './core';
import { get as getFromSvelte } from 'svelte/store';
import { writable } from 'svelte/store';
import { applyTheme, isThemeVariant, normalizeThemeVariant, updateThemeControls } from './theme';
import './sidebar';
import { mount } from 'svelte';
import PrimaryColorPicker from './components/PrimaryColorPicker.svelte';
import TrainingMode from './components/TrainingMode.svelte';

// we need to extend the interface from malle to add more properties
interface Status extends SelectOptions {
  id: number;
  color: string;
  title: string;
  is_current_team: number;
}

export const selectedEntities = writable<string[]>([]);

const pageParams = new URLSearchParams(document.location.search);
const pageMode = pageParams.get('mode');
// check if we're on view/edit mode
const isSingleEntityPage = pageParams.has('id');

const getSingularEntryTypeFromEntityType = (entity: EntityType): SingularEntityType => {
  switch (entity) {
  case EntityType.Experiment:
    return SingularEntityType.Experiment;
    break;
  case EntityType.Item:
    return SingularEntityType.Item;
    break;
  case EntityType.ItemType:
    return SingularEntityType.ItemType;
    break;
  case EntityType.Template:
    return SingularEntityType.Template;
    break;
  default:
    return SingularEntityType.Other;
  }
};

// Listen for this event to populate the modal text dynamically.
// On view/edit pages, use the current entity id,
// on the show page, get the item id of all checked boxes.
on('toggle-modal', async (el: HTMLElement) => {
  if (el.matches('[data-target="deleteSelectedEntitiesModal"]')) {
    let checked = [];
    if (isSingleEntityPage) {
      checked.push(entity.id);
    } else {
      checked = getFromSvelte(selectedEntities);
      if (checked.length === 0) {
        notify.error('nothing-selected');
        return;
      }
    }
    const count = checked.length;
    const modalSelector = `#${el.dataset.target}`;
    const modal = document.querySelector<HTMLElement>(modalSelector);
    if (!modal) return;
    const deleteMsg = modal.querySelector<HTMLElement>('#deleteEntityMessage');
    const deleteButton = modal.querySelector<HTMLButtonElement>('#deleteSelectedEntitiesButton');
    // displays total count for ALL selected entries in show mode
    const deleteContainersCount = modal.querySelector<HTMLElement>('[data-output="delete-containers-count"]');
    if (!deleteMsg || !deleteButton || !deleteContainersCount) {
      return;
    }
    const entityName = document.getElementById('pageTitle')?.textContent?.trim().toLowerCase() ?? '';
    const entryName = getSingularEntryTypeFromEntityType(entity.type);
    const translatedEntryName = i18next.t(entryName.replace('_', '-')).toLowerCase();

    if (count == 1) {
      deleteMsg.textContent = i18next.t('info-deleted-entry', {entry: (translatedEntryName)});
    } else {
      deleteMsg.textContent = i18next.t('info-deleted-entries', {count: count, entity: entityName});
    }

    delayConfirmation(deleteButton);
    // reset the checkbox whenever the deletion modal is opened, and disable it until containers count is loaded
    const deleteContainersDiv = document.getElementById('deleteContainersDiv');
    deleteContainersCount.textContent = '0';
    showModalAndFocusFirstInput(modalSelector);

    const entitiesContainers = await Promise.all(checked.map(id =>
      ApiC.getJson<{containers_count: number}>(`${entity.type}/${id}/containers?has_any=1`),
    ));
    let containersCount = 0;
    for (const result of entitiesContainers) {
      containersCount += result.containers_count;
    }
    deleteContainersCount.textContent = containersCount.toString();
    if (deleteContainersDiv && containersCount > 0) {
      deleteContainersDiv.removeAttribute('hidden');
    }
  }
});

on('delete-selected-entities', async () => {
  const deleteContainersParam = '?delete_containers=1';
  if (isSingleEntityPage) {
    await ApiC.delete(`${entity.type}/${entity.id}${deleteContainersParam}`, { notifOnSaved:0 });
    sessionStorage.setItem('flash_deleted', i18next.t('delete-success'));
    window.location.href = window.location.pathname;
    return;
  }
  const checked = getFromSvelte(selectedEntities);
  if (checked.length === 0) {
    notify.error('nothing-selected');
    return;
  }
  // perform deletes
  const deletes = checked.map(id =>
    ApiC.delete(`${entity.type}/${id}${deleteContainersParam}`, { notifOnSaved:0 }),
  );
  Promise.all(deletes).then(() => {
    notify.success(i18next.t('delete-success'));
    reloadEntitiesShow();
  });
});


// PROJECTS

on('create-project', (el: HTMLElement, event: Event) => {
  // The form carries data-action so Enter/submit works; only submit button
  // clicks should validate. Clicks in Description/blank form areas must not
  // steal focus by running creation validation.
  if (event.type === 'click' && !(event.target as HTMLElement).closest('button[type="submit"]')) {
    return;
  }
  event.preventDefault();
  const form = el.closest('form') as HTMLFormElement | null;
  if (!form) return;
  const nameInput = form.querySelector<HTMLInputElement>('#createProjectName');
  if (!nameInput || nameInput.value.trim() === '') {
    nameInput?.classList.add('is-invalid');
    nameInput?.focus();
    return;
  }
  nameInput.classList.remove('is-invalid');
  const params = collectForm(form);
  params['notifOnSaved'] = 0;
  ApiC.post(`${Model.User}/me/projects`, params).then(async (response) => {
    const location = response.headers.get('Location') ?? '';
    const projectId = location.split('/').filter(Boolean).pop();
    window.location.href = projectId
      ? `experiments.php?mode=project&id=${projectId}`
      : 'experiments.php?mode=projects';
  });
});

function projectOverviewUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('edit');
  url.searchParams.delete('add');
  return url.toString();
}

function projectEditDirty(): boolean {
  const form = document.getElementById('projectEditForm') as HTMLFormElement | null;
  if (!form) return false;
  const name = form.querySelector<HTMLInputElement>('#projectName');
  const description = form.querySelector<HTMLTextAreaElement>('#projectDescription');
  return (name?.value ?? '') !== (form.dataset.initialName ?? '')
    || (description?.value ?? '') !== (form.dataset.initialDescription ?? '');
}

function confirmProjectDiscard(): boolean {
  if (!projectEditDirty()) return true;
  const form = document.getElementById('projectEditForm');
  return window.confirm(form?.dataset.confirmDiscard ?? 'Discard unsaved changes?');
}

// Any directory navigation in Edit Project can leave the edit form. Confirm
// before search/filter/sort/pagination/Experiment links discard it.
const projectDirectory = document.querySelector<HTMLElement>('[data-project-edit-guard="1"]');
let directorySubmitConfirmed = false;
if (projectDirectory) {
  projectDirectory.addEventListener('submit', (event) => {
    if (directorySubmitConfirmed) {
      directorySubmitConfirmed = false;
      return;
    }
    if (!confirmProjectDiscard()) event.preventDefault();
  }, true);
  projectDirectory.addEventListener('click', (event) => {
    if (!(event.target as HTMLElement).closest('a[href]')) return;
    if (!confirmProjectDiscard()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

// Type/Owner auto-filtering is available on both Overview and Edit. Only the
// Edit form has unsaved state to protect; Overview submits immediately.
document.querySelectorAll<HTMLSelectElement>('.hub-project-directory select[data-auto-submit]').forEach((select) => {
  select.dataset.lastValue = select.value;
  select.addEventListener('change', () => {
    const isEditMode = select.closest('[data-project-edit-guard="1"]') !== null;
    const previousValue = select.dataset.lastValue ?? '';
    if (isEditMode && !confirmProjectDiscard()) {
      const tomSelect = (select as HTMLSelectElement & { tomselect?: TomSelect }).tomselect;
      if (tomSelect) {
        tomSelect.setValue(previousValue, true);
      } else {
        select.value = previousValue;
      }
      return;
    }
    select.dataset.lastValue = select.value;
    if (isEditMode) {
      directorySubmitConfirmed = true;
    }
    select.form?.requestSubmit();
    // If validation prevents submission, do not leave the bypass armed.
    window.setTimeout(() => { directorySubmitConfirmed = false; }, 0);
  });
});

document.querySelector<HTMLAnchorElement>('.hub-project-edit-back')?.addEventListener('click', (event) => {
  if (!confirmProjectDiscard()) event.preventDefault();
});

// Top-level workspace tabs can also leave an unsaved Project edit.
document.querySelectorAll<HTMLAnchorElement>('.hub-workspace-tabs a[href]').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (!document.getElementById('projectEditForm')) return;
    if (!confirmProjectDiscard()) event.preventDefault();
  });
});

on('update-project', (el: HTMLElement, event: Event) => {
  if (event.type === 'click' && !(event.target as HTMLElement).closest('button[type="submit"]')) {
    return;
  }
  event.preventDefault();
  const form = el.closest('form') as HTMLFormElement | null;
  if (!form) return;
  const params = collectForm(form);
  params['notifOnSaved'] = 0;
  ApiC.patch(`${Model.User}/me/projects/${el.dataset.id}`, params)
    .then(() => window.location.href = projectOverviewUrl());
});

on('archive-project', (el: HTMLElement) => {
  if (!confirmProjectDiscard()) return;
  ApiC.patch(`${Model.User}/me/projects/${el.dataset.id}`, { state: Number(el.dataset.state), notifOnSaved: 0 })
    .then(() => window.location.href = projectOverviewUrl());
});

on('save-project-members', async (el: HTMLElement, event: Event) => {
  // The form carries data-action; only its submit button should save.
  if (event.type === 'click' && !(event.target as HTMLElement).closest('button[type="submit"]')) {
    return;
  }
  event.preventDefault();
  if (!confirmProjectDiscard()) return;
  const form = el.closest('form') as HTMLFormElement | null;
  if (!form) return;
  const include = new Set<string>();
  form.querySelectorAll<HTMLInputElement>('.project-include-checkbox:checked').forEach(input => include.add(input.value));
  const members = Array.from(form.querySelectorAll<HTMLInputElement>('.project-member-checkbox:checked')).map(input => ({
    userid: Number(input.value),
    include_all: include.has(input.value) ? 1 : 0,
  }));
  await ApiC.patch(`${Model.User}/me/projects/${form.dataset.id}`, { members: JSON.stringify(members), notifOnSaved: 0 });
  window.location.href = projectOverviewUrl();
});

on('transfer-project-owner', async (el: HTMLElement, event: Event) => {
  event.preventDefault();
  if (!confirmProjectDiscard()) return;
  const form = el.closest('form') as HTMLFormElement | null;
  const select = form?.querySelector<HTMLSelectElement>('#transferProjectOwner');
  if (!form || !select?.value) return;
  await ApiC.patch(`${Model.User}/me/projects/${form.dataset.id}`, {
    action: 'transferowner',
    userid: Number(select.value),
    notifOnSaved: 0,
  });
  window.location.href = 'experiments.php?mode=projects';
});

on('toggle-project-favorite', async (el: HTMLElement) => {
  if (el.hasAttribute('disabled')) return;
  el.setAttribute('disabled', 'disabled');
  try {
    const response = await ApiC.patch(`${Model.User}/me/projects/${el.dataset.id}`, { action: 'favorite', notifOnSaved: 0 });
    const data = await response.json() as { is_favorite?: boolean };
    const active = data.is_favorite === true;
    el.classList.toggle('is-active', active);
    el.dataset.favorite = active ? '1' : '0';
    el.querySelector('use')?.setAttribute('href', active ? '#hub-icon-bookmark-filled' : '#hub-icon-bookmark');
    const label = active ? i18next.t('Remove from favorites') : i18next.t('Add to favorites');
    el.setAttribute('aria-label', label);
    const tooltip = el.parentElement?.querySelector('.hub-project-favorite-tooltip');
    if (tooltip) tooltip.textContent = label;
  } finally {
    el.removeAttribute('disabled');
  }
});

// One compact destructive-action dialog for Project, Experiment, Method and Leave.
const destructiveModal = document.getElementById('wzhubDestructiveModal');
const destructiveTitleText = document.getElementById('wzhubDestructiveTitleText');
const destructiveQuestion = document.getElementById('wzhubDestructiveQuestion');
const destructiveRecordTitle = document.getElementById('wzhubDestructiveRecordTitle');
const destructiveInput = document.getElementById('wzhubDestructiveConfirmInput') as HTMLInputElement | null;
const destructiveConfirm = document.getElementById('wzhubDestructiveConfirm') as HTMLButtonElement | null;
const destructiveCancel = document.getElementById('wzhubDestructiveCancel') as HTMLButtonElement | null;
const destructiveConfirmGroup = document.getElementById('wzhubDestructiveConfirmGroup');
const destructiveMatch = document.getElementById('wzhubDestructiveMatch');
const destructiveError = document.getElementById('wzhubDestructiveError');
const destructiveIconUse = document.querySelector<SVGUseElement>('#wzhubDestructiveIcon use');
let destructiveTrigger: HTMLElement | null = null;
let destructiveKind = '';
let destructiveExpectedTitle = '';
let destructiveConfirmLabel = 'Delete';
let destructivePendingLabel = 'Deleting...';
let destructiveBusy = false;
let destructiveOpening = false;
let destructiveCloseRequested = false;


const readDestructiveRecord = async (kind: string, id: string): Promise<{title: string; count?: number}> => {
  const path = kind === 'project' || kind === 'leave-project'
    ? `${Model.User}/me/projects/${id}`
    : kind === 'method' ? `experiments_templates/${id}` : `experiments/${id}`;
  const data = await ApiC.getJson<Record<string, unknown>>(path);
  const title = kind === 'project' || kind === 'leave-project'
    ? String(data.name ?? '')
    : String(data.title ?? '');
  if (title === '') throw new Error('Could not read the current record title.');
  return {title, count: Number(data.experiment_count ?? NaN)};
};

const setDestructiveControlsBusy = (busy: boolean): void => {
  destructiveBusy = busy;
  if (destructiveCancel) destructiveCancel.disabled = busy;
  destructiveModal?.querySelectorAll<HTMLButtonElement>('[data-dismiss="modal"]').forEach((button) => {
    button.disabled = busy;
  });
};

const destructiveConfig = {
  project: {title: 'Delete project', question: 'Are you sure you want to delete this project?'},
  experiment: {title: 'Delete experiment', question: 'Are you sure you want to delete this experiment?'},
  method: {title: 'Delete method', question: 'Are you sure you want to delete this method?'},
  'leave-project': {title: 'Leave project', question: 'Are you sure you want to leave this project?'},
};

const updateDestructiveConfirm = (): void => {
  if (!destructiveConfirm) return;
  const matches = destructiveInput !== null
    && destructiveInput.value === destructiveExpectedTitle;
  if (destructiveMatch) destructiveMatch.hidden = !matches;
  if (destructiveKind !== 'leave-project') {
    destructiveConfirm.disabled = destructiveBusy || !matches;
  }
};

const resetDestructiveDialog = (): void => {
  if (destructiveInput) destructiveInput.value = '';
  destructiveExpectedTitle = '';
  destructiveBusy = false;
  if (destructiveError) {
    destructiveError.hidden = true;
    destructiveError.textContent = '';
  }
  if (destructiveMatch) destructiveMatch.hidden = true;
  if (destructiveConfirm) {
    destructiveConfirm.disabled = true;
    destructiveConfirm.textContent = 'Delete';
  }
  if (destructiveConfirmGroup) destructiveConfirmGroup.hidden = false;
};

on('open-destructive-dialog', async (el: HTMLElement) => {
  if (!destructiveModal || destructiveBusy || destructiveOpening) return;
  destructiveOpening = true;
  const kind = el.dataset.kind ?? 'experiment';
  const id = el.dataset.id ?? '';
  let title = el.dataset.title ?? '';
  let count = Number(el.dataset.count ?? 0);
  try {
    if (kind !== 'leave-project') {
      const current = await readDestructiveRecord(kind, id);
      title = current.title;
      if (Number.isFinite(current.count)) count = Number(current.count);
      el.dataset.title = title;
      if (kind === 'project') el.dataset.count = String(count);
    }
    const config = destructiveConfig[kind as keyof typeof destructiveConfig] ?? destructiveConfig.experiment;
    destructiveKind = kind;
    destructiveExpectedTitle = title;
    destructiveTrigger = el;
    destructiveBusy = false;
    destructiveCloseRequested = false;
    destructiveConfirmLabel = kind === 'leave-project' ? 'Leave' : 'Delete';
    destructivePendingLabel = kind === 'leave-project' ? 'Leaving...' : 'Deleting...';
    if (destructiveTitleText) destructiveTitleText.textContent = config.title;
    if (destructiveQuestion) destructiveQuestion.textContent = config.question;
    if (destructiveRecordTitle) destructiveRecordTitle.textContent = title;
    if (destructiveIconUse) destructiveIconUse.setAttribute('href', kind === 'leave-project' ? '#hub-icon-log-out' : '#hub-icon-trash-2');
    destructiveModal.querySelectorAll<HTMLElement>('[data-destructive-kind]').forEach((section) => {
      section.hidden = section.dataset.destructiveKind !== kind;
    });
    const countOutput = destructiveModal.querySelector<HTMLElement>('[data-destructive-count]');
    const countLabel = destructiveModal.querySelector<HTMLElement>('[data-destructive-count-label]');
    if (countOutput) countOutput.textContent = String(count);
    if (countLabel) countLabel.textContent = count === 1 ? 'associated experiment' : 'associated experiments';
    const preserve = destructiveModal.querySelector<HTMLElement>('[data-destructive-preserve]');
    if (preserve) preserve.hidden = count === 0;
    const methodKind = destructiveModal.querySelector<HTMLElement>('[data-destructive-method-kind]');
    if (methodKind) methodKind.textContent = el.dataset.methodKind ?? '';
    if (destructiveConfirmGroup) destructiveConfirmGroup.hidden = kind === 'leave-project';
    if (destructiveInput) destructiveInput.value = '';
    if (destructiveError) {
      destructiveError.hidden = true;
      destructiveError.textContent = '';
    }
    if (destructiveMatch) destructiveMatch.hidden = true;
    if (destructiveConfirm) {
      destructiveConfirm.textContent = destructiveConfirmLabel;
      destructiveConfirm.disabled = kind !== 'leave-project';
    }
    destructiveModal.querySelectorAll<HTMLButtonElement>('[data-dismiss="modal"]').forEach((button) => {
      button.disabled = false;
    });
    showModal('#wzhubDestructiveModal');
    window.setTimeout(() => destructiveCancel?.focus(), 180);
  } catch (error) {
    notify.error(error);
  } finally {
    destructiveOpening = false;
  }
});

destructiveInput?.addEventListener('input', updateDestructiveConfirm);
destructiveInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') event.preventDefault();
});
if (destructiveModal) {
  $(destructiveModal).on('hide.bs.modal', (event) => {
    if (destructiveBusy) event.preventDefault();
  });
  $(destructiveModal).on('shown.bs.modal', () => {
    // A Cancel/×/Esc clicked during the opening transition is queued until
    // Bootstrap owns the shown state. Defer one tick so its backdrop transition
    // has completed; never force-remove backdrops globally.
    if (destructiveCloseRequested && !destructiveBusy) {
      window.setTimeout(() => {
        if (destructiveCloseRequested && !destructiveBusy) {
          $(destructiveModal).data('bs.modal')?.hide();
        }
      }, 0);
    }
  });
  $(destructiveModal).on('hidden.bs.modal', () => {
    destructiveCloseRequested = false;
    resetDestructiveDialog();
    destructiveTrigger?.focus();
    destructiveTrigger = null;
  });
}

const closeDestructiveDialog = (): void => {
  if (!destructiveModal || destructiveBusy) return;
  destructiveCloseRequested = true;
  const instance = $(destructiveModal).data('bs.modal');
  instance?.hide();
};
destructiveModal?.querySelectorAll<HTMLElement>('[data-dismiss="modal"]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();
    closeDestructiveDialog();
  });
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && destructiveModal?.classList.contains('show')) {
    closeDestructiveDialog();
  }
});

on('wzhub-destructive-confirm', async () => {
  if (!destructiveConfirm || destructiveBusy || !destructiveTrigger) return;
  if (destructiveKind !== 'leave-project' && destructiveInput?.value !== destructiveExpectedTitle) return;
  destructiveBusy = true;
  destructiveConfirm.disabled = true;
  destructiveConfirm.textContent = destructivePendingLabel;
  setDestructiveControlsBusy(true);
  if (destructiveError) {
    destructiveError.hidden = true;
    destructiveError.textContent = '';
  }
  const id = destructiveTrigger.dataset.id ?? '';
  const redirect = destructiveTrigger.dataset.redirect ?? '';
  try {
    if (destructiveKind !== 'leave-project') {
      const current = await readDestructiveRecord(destructiveKind, id);
      if (current.title !== destructiveExpectedTitle) {
        destructiveExpectedTitle = current.title;
        destructiveTrigger.dataset.title = current.title;
        if (destructiveRecordTitle) destructiveRecordTitle.textContent = current.title;
        if (destructiveInput) destructiveInput.value = '';
        if (destructiveMatch) destructiveMatch.hidden = true;
        destructiveConfirm.textContent = destructiveConfirmLabel;
        destructiveConfirm.disabled = true;
        setDestructiveControlsBusy(false);
        if (destructiveError) {
          destructiveError.hidden = false;
          destructiveError.textContent = 'The record title changed. Enter the current full title to confirm.';
        }
        return;
      }
      if (destructiveKind === 'project' && Number.isFinite(current.count)) {
        const count = Number(current.count);
        const countOutput = destructiveModal?.querySelector<HTMLElement>('[data-destructive-count]');
        const countLabel = destructiveModal?.querySelector<HTMLElement>('[data-destructive-count-label]');
        if (countOutput) countOutput.textContent = String(count);
        if (countLabel) countLabel.textContent = count === 1 ? 'associated experiment' : 'associated experiments';
        const preserve = destructiveModal?.querySelector<HTMLElement>('[data-destructive-preserve]');
        if (preserve) preserve.hidden = count === 0;
      }
    }
    if (destructiveKind === 'leave-project') {
      await ApiC.patch(`${Model.User}/me/projects/${id}`, { action: 'leave', notifOnSaved: 0 });
      sessionStorage.setItem('flash_leftProject', 'You left the project.');
    } else if (destructiveKind === 'project') {
      await ApiC.delete(`${Model.User}/me/projects/${id}`);
      sessionStorage.setItem('flash_deleted', i18next.t('delete-success'));
    } else if (destructiveKind === 'method') {
      await ApiC.delete(`experiments_templates/${id}`);
      sessionStorage.setItem('flash_deleted', i18next.t('delete-success'));
    } else {
      await ApiC.delete(`experiments/${id}?delete_containers=1`, { notifOnSaved: 0 });
      sessionStorage.setItem('flash_deleted', i18next.t('delete-success'));
    }
    window.location.href = redirect;
  } catch (error) {
    setDestructiveControlsBusy(false);
    destructiveConfirm.textContent = destructiveConfirmLabel;
    destructiveConfirm.disabled = destructiveKind !== 'leave-project' && destructiveInput?.value !== destructiveExpectedTitle;
    if (destructiveError) {
      destructiveError.hidden = false;
      destructiveError.textContent = error instanceof Error ? error.message : String(error);
    }
  }
});

on('set-experiment-project', (el: HTMLElement) => {
  const select = document.getElementById('experimentProject') as HTMLSelectElement | null;
  if (!select) return;
  const projectId = select.value === '' ? null : Number(select.value);
  ApiC.patch(`${EntityType.Experiment}/${el.dataset.id}`, { project_id: projectId, notifOnSaved: 0 })
    .then(() => window.location.reload());
});

on('add-experiment-to-project', (el: HTMLElement, event: Event) => {
  // Opening the experiment select must not submit/move the first option.
  if (event.type === 'click' && !(event.target as HTMLElement).closest('button[type="submit"]')) {
    return;
  }
  event.preventDefault();
  if (!confirmProjectDiscard()) return;
  const form = el.closest('form') as HTMLFormElement | null;
  if (!form) return;
  const experimentId = (form.querySelector('[name="experiment_id"]') as HTMLSelectElement | null)?.value;
  if (!experimentId) return;
  ApiC.patch(`${EntityType.Experiment}/${experimentId}`, { project_id: Number(el.dataset.projectId), notifOnSaved: 0 })
    .then(() => window.location.href = projectOverviewUrl());
});

let addExistingRequest = 0;
async function loadAddExistingExperiments(query = ''): Promise<void> {
  const select = document.getElementById('addExistingExperimentSelect') as HTMLSelectElement | null;
  const empty = document.getElementById('addExistingEmpty');
  const submit = document.getElementById('addExistingSubmit') as HTMLButtonElement | null;
  if (!select) return;
  const request = ++addExistingRequest;
  const params = new URLSearchParams({ scope: '1', project: 'unassigned', limit: '50' });
  if (query.trim() !== '') params.set('q', query.trim());
  const experiments = await ApiC.getJson(`experiments?${params.toString()}`) as Array<{ id: number; title: string; category_title?: string }>;
  if (request !== addExistingRequest) return;
  const results = Array.isArray(experiments) ? experiments : [];
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = select.dataset.placeholder ?? '';
  placeholder.disabled = true;
  placeholder.selected = true;
  select.replaceChildren(placeholder);
  results.forEach(experiment => {
    const option = document.createElement('option');
    option.value = String(experiment.id);
    option.textContent = experiment.category_title ? `${experiment.title} (${experiment.category_title})` : experiment.title;
    select.appendChild(option);
  });
  select.value = '';
  select.disabled = results.length === 0;
  if (submit) submit.disabled = results.length === 0;
  if (empty) empty.hidden = results.length !== 0;
}

on('open-add-existing', async () => {
  const search = document.getElementById('addExistingSearchInput') as HTMLInputElement | null;
  if (search) search.value = '';
  await loadAddExistingExperiments();
  showModalAndFocusFirstInput('#addExistingExperimentsModal');
});

const addExistingSearchInput = document.getElementById('addExistingSearchInput') as HTMLInputElement | null;
if (addExistingSearchInput) {
  let addExistingTimer: number | undefined;
  addExistingSearchInput.addEventListener('input', () => {
    window.clearTimeout(addExistingTimer);
    addExistingTimer = window.setTimeout(() => {
      void loadAddExistingExperiments(addExistingSearchInput.value);
    }, 300);
  });
}

function bindProjectShareMatrix(): void {
  document.querySelectorAll<HTMLInputElement>('.project-member-checkbox').forEach(share => {
    const include = document.querySelector<HTMLInputElement>(`.project-include-checkbox[value="${share.value}"]`);
    if (!include) return;
    const sync = (): void => {
      include.disabled = !share.checked;
      if (!share.checked) include.checked = false;
    };
    share.addEventListener('change', sync);
    sync();
  });
}
bindProjectShareMatrix();

// Closing the sharing dialog without Save must discard checkbox changes.
const shareProjectModal = document.getElementById('shareProjectModal');
if (shareProjectModal) {
  const initialShareState = new Map<HTMLInputElement, boolean>();
  $(shareProjectModal).on('show.bs.modal', () => {
    initialShareState.clear();
    shareProjectModal.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((input) => {
      initialShareState.set(input, input.checked);
    });
  });
  $(shareProjectModal).on('hidden.bs.modal', () => {
    shareProjectModal.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((input) => {
      const initial = initialShareState.get(input);
      if (initial !== undefined) input.checked = initial;
    });
    shareProjectModal.querySelectorAll<HTMLInputElement>('.project-member-checkbox').forEach((input) => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
}


const createProjectName = document.getElementById('createProjectName') as HTMLInputElement | null;
createProjectName?.addEventListener('input', () => {
  if (createProjectName.value.trim() !== '') {
    createProjectName.classList.remove('is-invalid');
  }
});

// PERSONAL PLANS

type PersonalPlan = {
  id: number;
  title: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  completed: number;
};

function clearPlanErrors(): void {
  ['planTitle', 'planDate', 'planTimeError'].forEach(id => document.getElementById(id)?.classList.remove('is-invalid'));
  ['planTitleError', 'planDateError', 'planTimeError'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('d-block');
  });
}

export function openPlanModal(plan: Partial<PersonalPlan> = {}, mode: 'quick' | 'detailed' = 'detailed', date = ''): void {
  const modal = document.getElementById('planModal') as HTMLElement | null;
  if (!modal) return;
  clearPlanErrors();
  const isEdit = Boolean(plan.id);
  const detailed = mode === 'detailed';
  document.getElementById('planTimeFields')?.toggleAttribute('hidden', !detailed);
  document.getElementById('planCompletedField')?.toggleAttribute('hidden', !isEdit);
  const deleteBtn = document.getElementById('deletePlanBtn') as HTMLButtonElement | null;
  if (deleteBtn) deleteBtn.toggleAttribute('hidden', !isEdit);
  const idInput = document.getElementById('planId') as HTMLInputElement;
  idInput.value = plan.id ? String(plan.id) : '';
  (document.getElementById('planTitle') as HTMLInputElement).value = plan.title ?? '';
  (document.getElementById('planDate') as HTMLInputElement).value = plan.date || date || modal.dataset.today || '';
  (document.getElementById('planStart') as HTMLInputElement).value = plan.start_time ? plan.start_time.slice(0, 5) : '';
  (document.getElementById('planEnd') as HTMLInputElement).value = plan.end_time ? plan.end_time.slice(0, 5) : '';
  (document.getElementById('planCompleted') as HTMLInputElement).checked = Number(plan.completed) === 1;
  const label = document.getElementById('planModalLabel');
  if (label) label.textContent = isEdit ? i18next.t('Edit Personal Plan') : i18next.t('New Personal Plan');
  showModalAndFocusFirstInput('#planModal');
}

on('open-plan-modal', (el: HTMLElement) => {
  const mode = (el.dataset.mode === 'quick' ? 'quick' : 'detailed');
  const date = el.dataset.date ?? '';
  const id = Number(el.dataset.id ?? 0);
  if (id > 0) {
    ApiC.getJson<PersonalPlan>(`${Model.User}/me/personal_plans/${id}`).then(plan => openPlanModal(plan, 'detailed'));
    return;
  }
  openPlanModal({}, mode, date);
});

on('save-plan', (el: HTMLElement, event: Event) => {
  if (event.type === 'click' && !(event.target as HTMLElement).closest('button[type="submit"]')) return;
  event.preventDefault();
  const form = el.closest('form') as HTMLFormElement | null;
  if (!form) return;
  clearPlanErrors();
  const title = (document.getElementById('planTitle') as HTMLInputElement);
  const date = (document.getElementById('planDate') as HTMLInputElement);
  let valid = true;
  if (title.value.trim() === '') {
    title.classList.add('is-invalid');
    document.getElementById('planTitleError')?.classList.add('d-block');
    valid = false;
  }
  if (date.value === '') {
    date.classList.add('is-invalid');
    document.getElementById('planDateError')?.classList.add('d-block');
    valid = false;
  }
  if (!valid) {
    (title.value.trim() === '' ? title : date).focus();
    return;
  }
  const start = (document.getElementById('planStart') as HTMLInputElement).value;
  const end = (document.getElementById('planEnd') as HTMLInputElement).value;
  if (end !== '' && start === '') {
    document.getElementById('planTimeError')?.classList.add('d-block');
    (document.getElementById('planStart') as HTMLInputElement).classList.add('is-invalid');
    return;
  }
  if (end !== '' && start !== '' && end < start) {
    document.getElementById('planTimeError')?.classList.add('d-block');
    (document.getElementById('planEnd') as HTMLInputElement).classList.add('is-invalid');
    return;
  }
  const params = {
    title: title.value.trim(),
    date: date.value,
    start_time: start || null,
    end_time: end || null,
    completed: (document.getElementById('planCompleted') as HTMLInputElement).checked ? 1 : 0,
    notifOnSaved: 0,
  };
  const id = Number((document.getElementById('planId') as HTMLInputElement).value);
  const request = id > 0
    ? ApiC.patch(`${Model.User}/me/personal_plans/${id}`, params)
    : ApiC.post(`${Model.User}/me/personal_plans`, params);
  request.then(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('plan');
    window.location.href = url.toString();
  });
});

on('toggle-plan-completion', (el: HTMLElement) => {
  const checkbox = el as HTMLInputElement;
  const id = Number(checkbox.dataset.id);
  if (!id) return;
  ApiC.patch(`${Model.User}/me/personal_plans/${id}`, { completed: checkbox.checked ? 1 : 0, notifOnSaved: 0 })
    .then(() => {
      const card = checkbox.closest('.hub-home-plan');
      card?.classList.toggle('hub-home-plan-completed', checkbox.checked);
      if (window.location.pathname.endsWith('/scheduler.php')) window.location.reload();
    })
    .catch(() => { checkbox.checked = !checkbox.checked; });
});

on('delete-plan', () => {
  const id = Number((document.getElementById('planId') as HTMLInputElement).value);
  if (!id || !window.confirm(i18next.t('Delete this personal plan?'))) return;
  ApiC.delete(`${Model.User}/me/personal_plans/${id}`, { notifOnSaved: 0 }).then(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('plan');
    window.location.href = url.toString();
  });
});

document.getElementById('planTitle')?.addEventListener('input', () => {
  const input = document.getElementById('planTitle');
  if (input && (input as HTMLInputElement).value.trim() !== '') {
    input.classList.remove('is-invalid');
    document.getElementById('planTitleError')?.classList.remove('d-block');
  }
});

// code to hide navbar on scroll down, and show it on scroll up.
// The wzhoulabHUB sidebar is fixed; it must not be hidden or contribute a top offset.
const root = document.documentElement;
const navbar = document.getElementById('main-navbar');

if (navbar && !navbar.classList.contains('hub-sidebar')) {
  const navbarHeight = `${navbar.offsetHeight}px`;
  root.style.setProperty('--navbar-height', navbarHeight);
  let lastScroll = Math.max(0, window.scrollY);
  let ticking = false;
  let isNavbarHidden = false;

  window.addEventListener('scroll', () => {
    if (ticking) {
      return;
    }

    ticking = true;

    window.requestAnimationFrame(() => {
      const currentScroll = Math.max(0, window.scrollY);
      const shouldHide = currentScroll > 0 && currentScroll > lastScroll;

      if (shouldHide !== isNavbarHidden) {
        navbar.classList.toggle('hidden', shouldHide);
        root.style.setProperty('--navbar-height', shouldHide ? '0px' : navbarHeight);
        isNavbarHidden = shouldHide;
      }

      lastScroll = currentScroll;
      ticking = false;
    });
  }, { passive: true });
}

const container = document.getElementById('container')!;

// tomSelect with searchable categories in the dropdown for the main Navbar
const renderNavbarCategory = (
  data: Record<string, unknown>,
  escape: (value: string) => string,
): string => {
  const rawColor = String(data['color'] ?? '');
  const color = /^[a-f0-9]{6}$/i.test(rawColor) ? rawColor : 'bdbdbd';
  return `<div><span class="round-spot mr-1" style="background-color: #${color}"></span>${escape(String(data['text'] ?? ''))}</div>`;
};

// Experiments workspace filters use the same TomSelect dropdown treatment as
// the navigation category picker (white panel, rounded corners, quiet hover).
document.querySelectorAll<HTMLSelectElement>('.hub-exp-filters select, .hub-project-directory-toolbar select, .hub-template-category select').forEach(select => {
  const isTemplateCategory = select.closest('.hub-template-category') !== null;
  new TomSelect(select, {
    allowEmptyOption: true,
    maxOptions: null,
    onChange: (_value: string, isSilent: boolean) => {
      if (isTemplateCategory && !isSilent) {
        select.form?.requestSubmit();
      }
    },
    plugins: ['no_active_items', 'no_backspace_delete'],
  });
});

document.querySelectorAll<HTMLSelectElement>('.navbar-category-select').forEach(select => {
  // keep the Bootstrap navbar dropdown open while using TomSelect
  select.closest('.navbar-category-picker')?.addEventListener('click', event => {
    event.stopPropagation();
  });
  new TomSelect(select, { maxOptions: null, plugins: [
    'no_active_items',
    'no_backspace_delete',
    'remove_button',
  ],
  onChange(value: string | number) {
    if (value) {
      window.location.href = String(value);
    }
  },
  render: { option: renderNavbarCategory, item: renderNavbarCategory },
  });
});

on('set-theme', (el: HTMLElement) => {
  const targetTheme = Number.parseInt(el.dataset.themeVariant ?? '', 10);
  if (!isThemeVariant(targetTheme)) {
    return;
  }
  const normalizedTheme = normalizeThemeVariant(targetTheme);
  ApiC.patch(`${Model.User}/me`, { theme_variant: normalizedTheme }).then(() => {
    applyTheme(normalizedTheme);
    updateThemeControls(normalizedTheme);
    document.cookie = [`theme_variant=${normalizedTheme}`, 'Path=/', 'Max-Age=31536000', 'SameSite=Lax', 'Secure'].join('; ');
    const styles = getComputedStyle(document.documentElement);
    const primaryBg = styles.getPropertyValue('--primary');
    const primaryFg = styles.getPropertyValue('--primary-fg');

    // also set the value of inputs in appearance when theme changes page
    getInput('primaryBgInput').value = primaryBg;
    getInput('primaryFgInput').value = primaryFg;
  });
});

const primaryColorPickerTarget = document.getElementById('primary-color-picker');

if (primaryColorPickerTarget) {
  mount(PrimaryColorPicker, {
    target: primaryColorPickerTarget,
  });
}

mount(TrainingMode, {target: document.body});

// HEARTBEAT
if (core.isAuth) {
  new Heartbeat();
}
// END HEARTBEAT


const FavTagC = new FavTag();
const TodolistC = new Todolist();

const TableSortingC = new TableSorting();
// for searching inputs, allow specific triggers for East & South East Asian characters
const hasEastSEAsian = (s: string): boolean => (
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\p{Script=Thai}|\p{Script=Lao}|\p{Script=Khmer}|\p{Script=Myanmar}|\p{Script=Bopomofo}/u.test(s)
);

const countGraphemes = (text: string): number => {
  // use Intl.Segmenter to handle locale-sensitive text segmentation (graphemes, sentences, etc.,)
  const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(graphemeSegmenter.segment(text)).length;
};

TableSortingC.init();
(new Tab()).init(document.querySelector('.tabbed-menu'));

makeSortableGreatAgain();
bindMoreFiltersOutsideClick();
mountRors();

const userPrefs = document.getElementById('user-prefs').dataset;
if (userPrefs.scDisabled === '0') {
  const kbd = new KeyboardShortcuts(
    userPrefs.scCreate,
    userPrefs.scEdit,
    userPrefs.scTodolist,
    userPrefs.scFavorite,
    userPrefs.scSearch,
  );
  kbd.init();
}

// SIDE PANEL STATE
const openedSidePanel = localStorage.getItem('opened-sidepanel');
if (openedSidePanel === Model.FavTag) {
  FavTagC.toggle();
}
if (openedSidePanel === Model.Todolist) {
  TodolistC.toggle();
}

// ACTIVATE REACTIVE COUNT OF .COUNTABLE ITEMS
document.querySelectorAll('[data-count-for]').forEach((container: HTMLElement) => new Counter(container));

// BACK TO TOP BUTTON
new ScrollButtons().init();

listenTrigger();
adjustHiddenState();
relativeMoment();
replaceWithTitle();

// set a random color to all the "create new" catstat modals
document.querySelectorAll('.randomColor').forEach((input: HTMLInputElement) => {
  input.value = getRandomColor();
});

// look for elements that should have focus
const needFocus = (document.querySelector('[data-focus="1"]') as HTMLInputElement);
if (needFocus) {
  needFocus.focus();
}

// START SAFARI DETECTION
// iOS browsers often look like Safari UA; exclude by tokens:
// https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/User-Agent
const FORBIDDEN_UA_TOKENS = [
  'Chrome',
  'CriOS',
  'Edg',
  'EdgiOS',
  'OPT',
  'OPiOS',
  'Firefox',
  'FxiOS',
  'SamsungBrowser',
];

const isSafari = (): boolean => {
  const ua = navigator.userAgent ?? '';
  const vendor = navigator.vendor ?? '';

  if (vendor !== 'Apple Computer, Inc.') return false;
  if (!ua.includes('Safari/')) return false;
  if (!ua.includes('Version/')) return false;

  for (const token of FORBIDDEN_UA_TOKENS) {
    if (ua.includes(token)) return false;
  }
  return true;
};

const isDismissedSafari = localStorage.getItem('dismiss_safari_warning_v1') === '1';
if (isSafari() && !isDismissedSafari) {
  document.getElementById('safariWarning').removeAttribute('hidden');
}
// END SAFARI DETECTION

// generic announcement/admin announcement messages
document.querySelectorAll('[data-dismiss-key]').forEach((msg: HTMLElement) => {
  if (localStorage.getItem(`dismiss_${msg.dataset.dismissKey}`) !== '1') {
    msg.parentElement.removeAttribute('hidden');
  }
});

makeMalleableColumnsGreatAgain();

initPermissionsTomSelects();

on('team-scope-change', async (el: HTMLElement) => {
  const scope = Number(el.dataset.value);
  const identifier = el.dataset.identifier;
  if (!identifier) return;
  // custom scope button for team select
  const menu = el.parentElement;
  if (menu) {
    menu.querySelectorAll('.dropdown-item').forEach((item) => {
      item.classList.remove('active');
    });
  }
  el.classList.add('active');

  const btn = el.closest('.btn-group')?.querySelector('button.dropdown-toggle');
  if (btn) {
    // clear existing content
    btn.replaceChildren();
    const icon = document.createElement('i');
    icon.classList.add('fas', 'fa-fw', scope === 1 ? 'fa-user' : 'fa-globe', 'mx-1');
    const text = document.createTextNode(scope === 1 ? i18next.t('my-teams') : i18next.t('all-teams'));
    btn.append(text, icon);
  }
  let teams;

  if (scope === 1) {
    const user = await ApiC.getJson(`${Model.User}/me`);
    teams = user.teams;
  } else {
    const allTeams = await ApiC.getJson('teams');
    teams = allTeams.filter((t) => t.visible !== 0);
  }
  const select = document.querySelector(`#${identifier}_select_teams`) as HTMLSelectElement;
  if (!select) return;
  rebuildTomSelectOptions(select, {
    options: teams.map(team => ({
      value: `team:${team.id}`,
      text: team.name,
    })),
  });
});

document.addEventListener('scope-changed', () => {
  const permissionSelects = document.querySelectorAll<HTMLSelectElement>(PERMISSION_SELECT_IDS);
  permissionSelects.forEach(select => rebuildTomSelectOptions(select));
});

// tom-select for team selection on login and register page, and idp selection
['init_team_select', 'team', 'team_selection_select', 'idp_login_select'].forEach(id =>{
  if (document.getElementById(id)) {
    new TomSelect(`#${id}`, {
      plugins: [
        'dropdown_input',
        'no_active_items',
      ],
      // we also remember the last selected one in localStorage
      onChange: rememberLastSelected(id),
      onInitialize: selectLastSelected(id),
      // users get confused when their team doesn't show up (default is 50)
      // so make it huge because otherwise one needs to explain that user needs to type to start filtering team names
      // but users don't know how to type, only click and scroll, so it doesn't come to their mind.
      maxOptions: 2222,
    });
  }
});

notify.flashSuccess();

if (entity.type !== EntityType.Other && (pageMode === 'view' || pageMode === 'edit')) {
  // MALLEABLE ENTITY TITLE
  new Malle({
    after: (original, _, value) => {
      // special case for title: update the page title on update
      if (original.id === 'documentTitle') {
        document.title = value;
      }
      return true;
    },
    onEdit: (original, _, input) => {
      if (original.innerText === 'unset') {
        input.value = '';
        original.classList.remove('font-italic');
      }
      return true;
    },
    inputClasses: ['form-control'],
    fun: (value, original) => {
      const params = {};
      params[original.dataset.target] = value;
      return ApiC.patch(`${original.dataset.endpoint}/${original.dataset.id}`, params)
        .then(res => res.json())
        .then(json => json[original.dataset.target]);
    },
    listenOn: '.malleable-title',
    returnedValueIsTrustedHtml: false,
    tooltip: i18next.t('click-to-edit'),
  }).listen();

  // CATEGORY AND STATUS
  const notsetOpts = {id: null, title: i18next.t('not-set'), color: 'bdbdbd', is_current_team: 1};
  let statusEndpoint = `${Model.Team}/current/items_status`;
  let categoryEndpoint = `${Model.Team}/current/resources_categories`;
  if (entity.type === EntityType.Experiment || entity.type === EntityType.Template) {
    categoryEndpoint = `${Model.Team}/current/experiments_categories`;
    statusEndpoint = `${Model.Team}/current/experiments_status`;
  }

  // this is a cache for category or status for malle
  const optionsCache = [];
  // this promise will fetch the categories or status on click
  const getCatStatArr = (endpoint: string): Promise<Status[]> => {
    if (!optionsCache[endpoint]) {
      optionsCache[endpoint] = ApiC.getJson(`${endpoint}?limit=9000`)
        .then(json => {
          const arr = Array.from(json) as Status[];
          arr.unshift(notsetOpts);
          return arr as SelectOptions[];
        });
    }
    return optionsCache[endpoint];
  };

  // Ensure the select opens with the currently displayed category/status selected
  // for both category & status malleables
  const selectCurrentCatStatOption = (original: HTMLElement, _: Event, input: HTMLInputElement | HTMLSelectElement): boolean => {
    const select = input as HTMLSelectElement;
    const currentId = original.dataset.id?.trim();
    if (currentId && Array.from(select.options).some(option => option.value === currentId)) {
      select.value = currentId;
      return true;
    }
    const currentText = original.textContent?.trim() ?? '';
    for (let i = 0; i < select.options.length; i++) {
      const option = select.options.item(i);
      if ((option?.textContent?.trim() ?? '') === currentText) {
        option.selected = true;
        select.value = option.value;
        return true;
      }
    }
    // An attached Private definition may belong to another user. Keep it
    // visible/current without offering it as a newly assignable choice.
    if (currentId && currentText) {
      const attached = new Option(`${currentText} (${i18next.t('Private')})`, currentId, true, true);
      attached.disabled = true;
      select.add(attached);
      select.value = currentId;
    }
    return true;
  };

  const getCurrentTeamCatStatOptions = async (endpoint: string): Promise<Status[]> =>
    ((await getCatStatArr(endpoint)) as Status[])
      .filter((catStat: Status) => catStat.is_current_team === 1);

  // MALLEABLE STATUS
  new Malle({
    after: (elem: HTMLElement, _: Event, value: string) => {
      elem.querySelectorAll('.hub-status-dot, i.fa-circle').forEach((node) => node.remove());
      const dot = document.createElement('span');
      dot.classList.add('hub-status-dot');
      dot.setAttribute('aria-hidden', 'true');
      const splitValue = value.split('|');
      dot.style.setProperty('--bg', `#${splitValue[1]}`);
      elem.insertBefore(dot, elem.firstChild);
      return true;
    },
    onEdit: selectCurrentCatStatOption,
    inputClasses: ['form-control', 'ml-2'],
    formClasses: ['form-inline'],
    fun: (value: string, original: HTMLElement) => updateCatStat(original.dataset.target, entity, value).then(color => {
      original.style.setProperty('--bg', `#${color}`);
      return color;
    }),
    inputType: InputType.Select,
    selectOptionsValueKey: 'id',
    selectOptionsTextKey: 'title',
    selectOptions: () => getCurrentTeamCatStatOptions(statusEndpoint),
    listenOn: '.malleableStatus',
    returnedValueIsTrustedHtml: false,
    tooltip: i18next.t('click-to-edit'),
  }).listen();

  // MALLEABLE CATEGORY
  new Malle({
    after: (elem: HTMLElement, _: Event, value: string) => {
      const splitValue = value.split('|');
      elem.dataset.id = splitValue[0];
      elem.style.setProperty('--bg', `#${splitValue[1]}`);
      return true;
    },
    onEdit: selectCurrentCatStatOption,
    inputClasses: ['form-control'],
    formClasses: ['form-inline'],
    fun: (value: string, original: HTMLElement) => updateCatStat(original.dataset.target, entity, value),
    inputType: InputType.Select,
    selectOptionsValueKey: 'id',
    selectOptionsTextKey: 'title',
    selectOptions: () => getCurrentTeamCatStatOptions(categoryEndpoint),
    listenOn: '.malleableCategory',
    returnedValueIsTrustedHtml: false,
    tooltip: i18next.t('click-to-edit'),
  }).listen();
}

/**
 * Add listeners for filter bar on top of a table
 * The "filter" data attribute value is the id of the tbody element with rows to filter
 */
document.querySelectorAll('input[data-filter-target]').forEach((input: HTMLInputElement) => {
  const target = document.getElementById(input.dataset.filterTarget);
  const targetType = input.dataset.targetType;
  // FIRST LISTENER is to filter the rows
  input.addEventListener('keyup', () => {
    target.querySelectorAll(`#${input.dataset.filterTarget} ${targetType}`).forEach((row: HTMLTableRowElement|HTMLUListElement) => {
      // show or hide the row if it matches the query
      if (row.innerText.toLowerCase().includes(input.value.toLowerCase())) {
        row.removeAttribute('hidden');
      } else {
        row.hidden = true;
      }
    });
  });
  // SECOND LISTENER on the clear input button
  input.nextElementSibling.addEventListener('click', () => {
    input.value = '';
    input.focus();
    target.querySelectorAll(`#${input.dataset.filterTarget} ${targetType}`).forEach((row: HTMLTableRowElement) => {
      row.removeAttribute('hidden');
    });
  });
});

function getAncestorDetails(el: Element): HTMLDetailsElement[] {
  const detailsEls: HTMLDetailsElement[] = [];
  let parent = el.parentElement;
  while (parent) {
    if (parent.tagName.toLowerCase() === 'details') {
      detailsEls.push(parent as HTMLDetailsElement);
    }
    parent = parent.parentElement;
  }
  return detailsEls;
}

/**
* Add an event listener on wheel event to prevent scrolling down with a number input selected.
* Without this, the number will change to the next integer and information entered is lost.
* Use the "passive" option to avoid impact on performance.
*/
document.addEventListener('wheel', () => {
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLInputElement && activeElement.type === 'number') {
    activeElement.blur();
  }
}, { passive: true });

/**
 * make 'toggle next' elements accessible by keyboard
 * redirect to click event
 */
document.getElementById('container').addEventListener('keydown', event => {
  const el = event.target as HTMLElement;
  if (el.matches('[data-action="toggle-next"]')
      && (event.key === ' ' || event.key === 'Enter' || event.key === 'Spacebar')) {
    el.dispatchEvent(new Event('click', { bubbles: true, cancelable: false }));
    event.preventDefault();
  }
});

on('show-policy', (el: HTMLElement) => {
  fetch('app/controllers/UnauthRequestHandler.php').then(resp => resp.json()).then(json => {
    const policy = json[el.dataset.policy];
    let title: string;
    // TODO i18n
    switch (el.dataset.policy) {
    case 'tos':
      title = json.tos_name;
      break;
    case 'a11y':
      title = json.a11y_name;
      break;
    case 'legal':
      title = json.legal_name;
      break;
    default:
      title = json.privacy_name;
    }
    (document.getElementById('policiesModalLabel') as HTMLHeadElement).innerText = title;
    (document.getElementById('policiesModalBody') as HTMLDivElement).innerHTML = policy;
    // modal plugin requires jquery
    $('#policiesModal').modal('toggle');
  });
});

on('reload-on-click', (el: HTMLElement) => reloadElements([el.dataset.target]));
on('switch-editor', () => getEditor().switch(entity).then(() => window.location.reload()));
on('destroy-favtags', (el: HTMLElement) => {
  if (confirm(i18next.t('generic-delete-warning'))) {
    ApiC.delete(`${Model.FavTag}/${el.dataset.id}`).then(() => reloadElements(['favtagsTagsDiv']));
  }
});

on('insert-param-and-reload', async (el: HTMLElement) => {
  const params = new URLSearchParams(document.location.search.slice(1));
  const target = el.dataset.target;
  const value = (el as HTMLInputElement).value;
  if (!target) return;
  if (value) {
    params.set(target, value);
  } else {
    params.delete(target);
  }
  window.history.replaceState({}, '', `?${params.toString()}`);
  await handleReloads(el.dataset.reload);
});

// used on displayMessage divs: we save the fact that it was closed
on('save-dismiss', (el: HTMLElement) => {
  if (el.dataset.dismissKey) {
    localStorage.setItem(`dismiss_${el.dataset.dismissKey}`, '1');
  }
});

on('add-query-filter', (el: HTMLElement) => {
  const params = new URLSearchParams(document.location.search.substring(1));
  params.set(el.dataset.key, el.dataset.value);
  // make sure to set the offset to 0, see #4826
  params.set('offset', '0');
  window.location.href = `?${params.toString()}`;
});

on('scroll-top', () => {
  document.documentElement.scrollTo({
    top: 0,
    behavior: 'smooth',
  });
});

on('toggle-sidepanel', (el: HTMLElement, event: Event) => {
  // this action might exist on a link: prevent jump to top
  event.preventDefault();
  const SidePanelC = el.dataset.target === Model.FavTag ? FavTagC : TodolistC;
  if (el.dataset.purpose === 'hide') {
    return SidePanelC.hide();
  }
  SidePanelC.toggle();
});

on('toggle-pin', (el: HTMLElement) => {
  let id = entity.id;
  if (isNaN(id) || id === null) {
    id = parseInt(el.dataset.id, 10);
  }
  ApiC.patch(`${entity.type}/${id}`, {action: Action.Pin}).then(() => {
    // toggle appearance of button and icon
    toggleGrayClasses(el.classList);
    el.querySelector('i').classList.toggle('color-weak');
  });
});

on('experiment-readonly-sheet', (el: HTMLElement) => {
  const section = el.closest<HTMLElement>('.experiment-doc-section--spreadsheet-view');
  if (!section) return;
  const index = el.dataset.sheetIndex ?? '0';
  section.querySelectorAll<HTMLElement>('.experiment-spreadsheet-tab').forEach((tab) => {
    const active = tab.dataset.sheetIndex === index;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  section.querySelectorAll<HTMLElement>('[data-sheet-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.sheetPanel !== index;
  });
});

on('toggle-experiment-favorite', (el: HTMLElement) => {
  const id = entity.id ?? parseInt(el.dataset.id ?? '', 10);
  if (isNaN(id)) return;
  const wasFavorite = el.dataset.pinned === '1';
  el.setAttribute('aria-busy', 'true');
  (el as HTMLButtonElement).disabled = true;
  ApiC.patch(`${entity.type}/${id}`, {action: Action.Pin})
    .then(() => {
      const isFavorite = !wasFavorite;
      const label = isFavorite ? el.dataset.removeLabel : el.dataset.addLabel;
      el.dataset.pinned = isFavorite ? '1' : '0';
      el.classList.toggle('is-active', isFavorite);
      el.setAttribute('aria-pressed', String(isFavorite));
      el.setAttribute('aria-label', label ?? '');
      el.querySelector<SVGUseElement>('use')?.setAttribute('href', isFavorite ? '#hub-icon-bookmark-filled' : '#hub-icon-bookmark');
      const tooltip = el.querySelector<HTMLElement>('.experiment-doc-favorite-tooltip');
      if (tooltip) tooltip.textContent = label ?? '';
    })
    .catch((error) => notify.error(error))
    .finally(() => {
      el.removeAttribute('aria-busy');
      (el as HTMLButtonElement).disabled = false;
    });
});

/*
 * Enable/disable dependent container based on its toggle
 * example usage:
 * <input type='checkbox' data-action='toggle-dependent' data-target-toggle='divToDisable' />
 * <div id='divToDisable'><input type='text' value='abcd'></div>
 */
on('toggle-dependent', (el: HTMLInputElement) => {
  const targetId = el.dataset.targetToggle;
  if (!targetId) return;
  const container = document.getElementById(targetId);
  if (!container) return;
  const disabled = !el.checked;
  container.style.opacity = disabled ? '0.5' : '';
  container
    .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')
    .forEach(input => {
      input.disabled = disabled;
    });
});

on('save-booking-settings', async (_, e:Event): Promise<void | Response> => {
  e.preventDefault();
  const form = document.getElementById('editBookingParamsForm') as HTMLFormElement;
  const params = collectForm(form);
  await ApiC.patch(`items/${form.dataset.itemId}`, params);
  reloadElements(['topToolbar', 'permissionsDiv']);
  $('#bookingParamsModal').modal('hide');
});

on('transfer-ownership', async (_, e:Event) => {
  e.preventDefault();
  const params = collectForm(document.getElementById('ownershipTransferForm'));
  if (!params['targetUserId'] || !params['targetTeamId']) {
    return;
  }
  const userid = Number.parseInt(String(params['targetUserId']).split(' ')[0], 10);
  const team = Number.parseInt(String(params['targetTeamId']), 10);
  await ApiC.patch(`${entity.type}/${entity.id}`, { notifOnSaved: 0, action: Action.UpdateOwner, userid, team });
  sessionStorage.setItem('flash_ownershipTransfer', i18next.t('ownership-transfer'));
  const path = window.location.pathname.toLowerCase();
  if (path.includes('experiment')) {
    window.location.href = 'experiments.php';
  } else if (path.includes('database') || path.includes('resource')) {
    window.location.href = 'database.php';
  } else {
    window.location.href = 'dashboard.php';
  }
});

on(Action.Restore, () => {
  ApiC.patch(`${entity.type}/${entity.id}`, { action: Action.Restore })
    .then(() => window.location.href = `?mode=view&id=${entity.id}`);
});

on('reload-page', () => location.reload());
on('remove-parent', (el: HTMLElement) => el.parentElement.remove());

on('clear-form', (el: HTMLElement) => {
  const target = document.getElementById(el.dataset.target);
  const inputs = target.querySelectorAll('input');
  inputs.forEach(input => input.value = '');
});

on('save-permissions', (el: HTMLElement) => {
  const params = {};
  params[el.dataset.rw] = collectPermissionsFromModal(el.dataset.identifier);
  const baseSelect = getSafeElementById(`${el.dataset.identifier}_select_base`) as HTMLSelectElement;
  params[baseSelect.name] = baseSelect.value;

  if (el.dataset.withSelected) {
    const checked = getFromSvelte(selectedEntities);
    if (checked.length === 0) {
      notify.error('nothing-selected');
      return;
    }
    if (!confirm(i18next.t('multi-changes-confirm', { num: checked.length }))) {
      return;
    }
    const requests = checked.map(id => ApiC.patch(`${entity.type}/${id}`, {...params, notifOnSaved: 0}));
    Promise.allSettled(requests).then(() => {
      notify.success();
      reloadEntitiesShow();
    });
    return;
  }

  const divId = el.dataset.identifier + 'Div';
  // if we're editing the default read/write permissions for experiments, this data attribute will be set
  if (el.dataset.isUserDefault) {
    // we need to replace canread/canwrite with default_read/default_write for user attribute
    let paramKey = 'default_read';
    if (el.dataset.rw === 'canwrite') {
      paramKey = 'default_write';
    }
    // create a new key and delete the old one
    params[paramKey] = params[el.dataset.rw];
    delete params[el.dataset.rw];
    ApiC.patch(`${Model.User}/me`, params).then(() => reloadElements([divId]));
  } else {
    ApiC.patch(`${entity.type}/${entity.id}`, params).then(() => reloadElements([divId]));
  }
});

function collectPermissionsFromModal(identifier: string): string {
  const teams = ($('#' + identifier + '_select_teams').val() as string[] | null) ?? [];
  const teamgroups = ($('#' + identifier + '_select_teamgroups').val() as string[] | null) ?? [];
  const users = ($('#' + identifier + '_select_users').val() as string[] | null) ?? [];
  return permissionsToJson(
    teams.concat(teamgroups).concat(users),
  );
}

// change both read & write permissions in one go
on('save-permissions-both', (el: HTMLElement) => {
  if (!confirm(i18next.t('entity-apply-both-permissions-warning'))) {
    return;
  }
  const permissions = collectPermissionsFromModal(el.dataset.identifier);
  const baseSelect = getSafeElementById(`${el.dataset.identifier}_select_base`) as HTMLSelectElement;
  const params = {canread: permissions, canread_base: baseSelect.value, canwrite: permissions, canwrite_base: baseSelect.value};
  ApiC.patch(`${entity.type}/${entity.id}`, params).then(() => reloadElements(['canreadDiv', 'canwriteDiv']));
});

on('select-lang', () => {
  const select = (document.getElementById('langSelect') as HTMLSelectElement);
  fetch(`app/controllers/UnauthRequestHandler.php?lang=${select.value}`).then(() => window.location.reload());
});

/* TOGGLE NEXT ACTION
 * An element with "toggle-next" as data-action value will appear clickable.
 * Clicking on it will toggle the "hidden" attribute of the next sibling element by default.
 */
on('toggle-next', (el: HTMLElement) => {
  let targetEl = el.nextElementSibling as HTMLElement;
  if (el.dataset.toggleTarget) {
    targetEl = document.getElementById(el.dataset.toggleTarget);
  }
  const isHidden = targetEl.toggleAttribute('hidden');
  el.setAttribute('aria-expanded', String(!isHidden));

  // might want to toggle another element with toggle-extra
  if (el.dataset.toggleTargetExtra) {
    document.getElementById(el.dataset.toggleTargetExtra).toggleAttribute('hidden');
  }

  // save the hidden state of the target element in localStorage
  if (targetEl.dataset.saveHidden) {
    localStorage.setItem(`${targetEl.dataset.saveHidden}-isHidden`, isHidden ? '1' : '0');
  }

  // now deal with icon of executor element
  toggleIcon(el, isHidden);
});

// START STORAGE

/**
 * Ids of the storage trees currently on the page. Several coexist (inventory page + modals)
 * and they render different action controls, so each has its own id and all of them must be
 * reloaded together to stay in sync.
 */
const storageTreeIds = (): string[] =>
  Array.from(document.querySelectorAll('[data-storage-tree]')).map(el => el.id);

const reloadStorageTrees = (): Promise<void> => reloadElements(storageTreeIds());

/** Refresh the trees along with the entity's own container list: both show occupancy. */
const reloadStorageAndContainers = (): Promise<void> =>
  reloadElements(['storageDivContent', ...storageTreeIds()]);

/** Re-open a unit and its ancestors, in every tree that renders it. */
function revealStorageUnit(storageId: string): void {
  document.querySelectorAll(`details[data-id="${storageId}"]`).forEach((details: HTMLDetailsElement) => {
    details.open = true;
    getAncestorDetails(details).forEach(ancestor => ancestor.open = true);
  });
}

on('toggle-all-storage', (el: HTMLElement) => {
  // expand or collapse all storage nodes of the tree these buttons belong to
  const root = el.closest('[data-storage-tree]');
  const state = el.dataset.expand === '1';
  if (root) {
    const detailsElements = root.querySelectorAll('details');
    detailsElements.forEach((details: HTMLDetailsElement) => {
      details.open = state;
    });
  }
});

on('rename-storage', (el: HTMLElement) => {
  const name = prompt('Name')?.trim();
  if (!name) return;
  ApiC.patch(`storage_units/${el.dataset.id}`, {name: name}).then(() => {
    reloadStorageTrees().then(() => revealStorageUnit(el.dataset.id));
  });
});
on('add-storage-children', (el: HTMLElement) => {
  const unitName = prompt(i18next.t('location-name'));
  if (!unitName || !unitName.trim()) {
    return;
  }
  const params = {
    parent_id: el.dataset.parentId,
    name: unitName.trim(),
  };
  ApiC.post('storage_units', params).then(() => {
    reloadStorageTrees().then(() => revealStorageUnit(params.parent_id));
  });
});
// CONTAINER DISTRIBUTION across multiple storage locations
// Each storage location in the "Add container" modal has a -/number/+ stepper.
// The user distributes a target number of containers (#containerMultiplierInput) across
// the locations; the steppers can never sum above the target, and the "Store containers"
// button is only enabled once they sum exactly to it.

/**
 * Read a non-negative integer from a number input. Blank, negative or non-integer
 * values (e.g. a manually typed 1.9) collapse to 0 so a fractional entry can never
 * feed the distribution math or submit a different count than what is shown.
 */
const intFromInput = (el: HTMLInputElement | null): number => {
  const value = el?.valueAsNumber ?? NaN;
  return Number.isInteger(value) && value >= 0 ? value : 0;
};

/** All the per-location quantity inputs currently rendered in the modal. */
const containerStepperInputs = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll('input[data-action="container-qty-input"]'));

/** The target total number of containers to distribute. */
const containerTarget = (): number =>
  intFromInput(document.getElementById('containerMultiplierInput') as HTMLInputElement | null);

/** The number of containers currently assigned across all locations. */
const containerAssigned = (): number =>
  containerStepperInputs().reduce((sum, input) => sum + intFromInput(input), 0);

/**
 * Room left in a location, read from the max the server rendered for it. An unlimited
 * location has no max, hence Infinity. Full locations render no stepper at all, so they
 * never reach here.
 */
const slotsLeft = (input: HTMLInputElement): number =>
  input.max === '' ? Infinity : Math.max(0, Number(input.max));

/** Room left across every location that can still take containers. */
const totalSlotsLeft = (): number =>
  containerStepperInputs().reduce((sum, input) => sum + slotsLeft(input), 0);

/** Update the assigned/target counter and enable submit only at an exact match. */
function refreshContainerDistribution(): void {
  const target = containerTarget();
  const assigned = containerAssigned();
  const assignedEl = document.getElementById('containerAssignedCount');
  const targetEl = document.getElementById('containerTargetCount');
  if (assignedEl) assignedEl.textContent = String(assigned);
  if (targetEl) targetEl.textContent = String(target);
  // the steppers cannot be pushed to an unreachable target, so say why rather than leaving
  // the submit button disabled with no explanation
  const notice = document.getElementById('containerCapacityNotice');
  if (notice) notice.toggleAttribute('hidden', target <= totalSlotsLeft());
  const submitBtn = document.getElementById('storeContainersBtn') as HTMLButtonElement | null;
  if (submitBtn) submitBtn.disabled = target === 0 || assigned !== target;
}

/**
 * Sum of every stepper except the one passed in (identity match, robust whether or
 * not the input's own value has already been updated by the browser).
 */
const otherSteppersTotal = (except: HTMLInputElement): number =>
  containerStepperInputs()
    .filter(input => input !== except)
    .reduce((sum, input) => sum + intFromInput(input), 0);

/**
 * Set a stepper to a value under two ceilings: what is left of the target to distribute,
 * and what this particular location can still hold.
 */
function setStepperValue(input: HTMLInputElement, value: number): void {
  const max = Math.min(containerTarget() - otherSteppersTotal(input), slotsLeft(input));
  input.value = String(Math.min(Math.max(0, value), Math.max(0, max)));
  refreshContainerDistribution();
}

/** Clamp every stepper down when the target total is reduced below what is already assigned. */
function reclampAllSteppers(): void {
  const target = containerTarget();
  let running = 0;
  containerStepperInputs().forEach(input => {
    const value = Math.min(intFromInput(input), Math.max(0, target - running), slotsLeft(input));
    input.value = String(value);
    running += value;
  });
  refreshContainerDistribution();
}

/** Resolve the quantity input that belongs to a clicked +/- button. */
const stepperFor = (el: HTMLElement): HTMLInputElement | null =>
  document.querySelector(`input[data-action="container-qty-input"][data-storage-id="${el.dataset.storageId}"]`);

on('container-qty-plus', (el: HTMLElement) => {
  const input = stepperFor(el);
  if (input) setStepperValue(input, intFromInput(input) + 1);
});
on('container-qty-minus', (el: HTMLElement) => {
  const input = stepperFor(el);
  if (input) setStepperValue(input, intFromInput(input) - 1);
});

on('store-containers-distributed', () => {
  const submitBtn = document.getElementById('storeContainersBtn') as HTMLButtonElement | null;
  // guard against double submit: a disabled button means a batch is already in flight
  if (submitBtn?.disabled) {
    return;
  }
  const qty_stored = (document.getElementById('containerQtyStoredInput') as HTMLInputElement).value;
  const qty_unit = (document.getElementById('containerQtyUnitSelect') as HTMLSelectElement).value;
  const postCalls = containerStepperInputs().flatMap(input => {
    const count = intFromInput(input);
    return Array.from({ length: count }, () =>
      ApiC.post(`${entity.type}/${entity.id}/containers/${input.dataset.storageId}`, {
        qty_stored: qty_stored,
        qty_unit: qty_unit,
      }),
    );
  });
  if (postCalls.length === 0) {
    return;
  }
  // lock the button while the batch runs so a second click cannot create a duplicate distribution
  if (submitBtn) submitBtn.disabled = true;
  // allSettled, not all: one location refusing on capacity must not hide the containers that
  // did land elsewhere. Each request reports its own error, so nothing is notified here.
  Promise.allSettled(postCalls)
    .then(results => {
      // the tree lives inside this modal, so reloading it resets the steppers to fresh counts
      reloadStorageAndContainers().then(() => refreshContainerDistribution());
      // stay open on a partial failure, so what was refused can be redistributed
      if (!results.some(result => result.status === 'rejected')) {
        $('#storageModal').modal('hide');
      }
    })
    .finally(() => {
      if (submitBtn) submitBtn.disabled = false;
    });
});

// the steppers' number inputs and the target total fire 'input', not 'click', so they are
// handled with a delegated listener rather than via on()
const storageModalEl = document.getElementById('storageModal');
if (storageModalEl) {
  document.getElementById('container')?.addEventListener('input', (event: Event) => {
    const target = event.target as HTMLElement | null;
    const stepper = target?.closest('input[data-action="container-qty-input"]') as HTMLInputElement | null;
    if (stepper) {
      setStepperValue(stepper, intFromInput(stepper));
      return;
    }
    if (target?.id === 'containerMultiplierInput') {
      reclampAllSteppers();
    }
  });
  // reset all steppers each time the modal opens so a reopened modal starts clean
  $('#storageModal').on('show.bs.modal', () => {
    containerStepperInputs().forEach(input => { input.value = '0'; });
    refreshContainerDistribution();
  });
}

on('delete-storage-root', (el: HTMLElement) => ApiC.delete(`storage_units/${el.dataset.id}`).then(() => reloadStorageTrees()));

const destroyContainer = (id: string) =>
  ApiC.delete(`${entity.type}/${entity.id}/containers/${id}`).then(() => reloadStorageAndContainers());

// DELETE carries no body, so a deletion reason goes through a PATCH instead
const destroyContainerWithReason = (id: string, params: Record<string, string | number>) =>
  ApiC.patch(`${entity.type}/${entity.id}/containers/${id}`, Object.assign({ action: 'destroy' }, params))
    .then(() => reloadStorageAndContainers());

// the modal is only rendered when the team requires a deletion reason
const containerDeletionModal = document.getElementById('containerDeletionReasonModal');

on('destroy-container', (el: HTMLElement) => {
  if (!containerDeletionModal) {
    if (confirm(i18next.t('generic-delete-warning'))) {
      destroyContainer(el.dataset.id);
    }
    return;
  }
  containerDeletionModal.dataset.containerId = el.dataset.id;
  $('#containerDeletionReasonModal').modal('show');
});

if (containerDeletionModal) {
  const reasonSelect = document.getElementById('containerDeletionReasonSelect') as HTMLSelectElement;
  const commentInput = document.getElementById('containerDeletionCommentInput') as HTMLInputElement;
  const confirmBtn = document.getElementById('containerDeletionConfirmBtn') as HTMLButtonElement;
  // which reasons need a comment is decided server-side, and tagged on the option
  const refreshConfirmBtn = () => {
    const needsComment = reasonSelect.selectedOptions[0]?.dataset.requiresComment !== undefined;
    confirmBtn.disabled = reasonSelect.value === ''
      || (needsComment && commentInput.value.trim() === '');
  };
  reasonSelect.addEventListener('change', refreshConfirmBtn);
  commentInput.addEventListener('input', refreshConfirmBtn);
  $('#containerDeletionReasonModal').on('show.bs.modal', () => {
    reasonSelect.value = '';
    commentInput.value = '';
    refreshConfirmBtn();
  });

  on('destroy-container-confirm', () => {
    destroyContainerWithReason(containerDeletionModal.dataset.containerId, {
      deletion_reason: Number(reasonSelect.value),
      deletion_comment: commentInput.value,
    }).then(() => $('#containerDeletionReasonModal').modal('hide'));
  });
}

on('move-container', (el: HTMLElement) => {
  const modal = document.getElementById('moveStorageModal');
  if (!modal) return;
  modal.dataset.containerId = el.dataset.id;
  // a full destination would be refused by the server. The container's own location is exempt:
  // moving it where it already sits is a no-op, and it is itself one of the occupants
  modal.querySelectorAll('button[data-action="move-container-target"]').forEach((btn: HTMLButtonElement) => {
    btn.disabled = btn.dataset.storageFull === '1' && btn.dataset.id !== el.dataset.currentStorageId;
  });
  $('#moveStorageModal').modal('show');
});

on('move-storage', (el: HTMLElement) => {
  const modal = document.getElementById('moveStorageUnitModal');
  if (!modal) return;
  const storageId = el.dataset.id;
  modal.dataset.storageId = storageId;
  // disable self + descendants as valid targets
  modal.querySelectorAll('button[data-action="move-storage-target"]').forEach((btn: HTMLButtonElement) => {
    btn.disabled = false;
  });
  const selfDetails = modal.querySelector(`details[data-id="${storageId}"]`) as HTMLDetailsElement | null;
  const selfRoot = modal.querySelector(`.box[data-root-id="${storageId}"]`);
  const scope = selfDetails ?? selfRoot;
  if (scope) {
    scope.querySelectorAll('button[data-action="move-storage-target"]').forEach((btn: HTMLButtonElement) => {
      btn.disabled = true;
    });
    // also disable the root-level "Move here" if this unit is itself a root
    if (selfRoot) {
      const rootBtn = selfRoot.querySelector(':scope > div > div > button[data-action="move-storage-target"]') as HTMLButtonElement | null;
      if (rootBtn) rootBtn.disabled = true;
    }
  }
  $('#moveStorageUnitModal').modal('show');
});

on('move-storage-target', (el: HTMLElement) => {
  const modal = document.getElementById('moveStorageUnitModal');
  const storageId = modal?.dataset.storageId;
  const newParentId = el.dataset.id;
  if (!storageId || !newParentId) return;
  ApiC.patch(`storage_units/${storageId}`, { parent_id: parseInt(newParentId, 10) })
    .then(() => reloadStorageTrees())
    .catch((error) => notify.error(error));
});

on('move-storage-to-root', () => {
  const modal = document.getElementById('moveStorageUnitModal');
  const storageId = modal?.dataset.storageId;
  if (!storageId) return;
  ApiC.patch(`storage_units/${storageId}`, { parent_id: null })
    .then(() => reloadStorageTrees())
    .catch((error) => notify.error(error));
});

on('move-container-target', (el: HTMLElement) => {
  const modal = document.getElementById('moveStorageModal');
  const containerId = modal?.dataset.containerId;
  const newStorageId = el.dataset.id;
  if (!containerId || !newStorageId) return;
  ApiC.patch(`${entity.type}/${entity.id}/containers/${containerId}`, { storage_id: parseInt(newStorageId, 10) })
    .then(() => reloadStorageAndContainers())
    .catch((error) => notify.error(error));
});

on('destroy-storage', (el: HTMLElement) => {
  if (confirm(i18next.t('generic-delete-warning'))) {
    ApiC.delete(`storage_units/${el.dataset.id}`).then(() => reloadStorageTrees());
  }
});

on('replace-with-next', (el: HTMLElement) => {
  const targetEl = el.nextElementSibling as HTMLElement;
  // show the target
  targetEl.toggleAttribute('hidden');
  // hide clicked element
  el.toggleAttribute('hidden');
});
// TODO this requires jquery for now. Not in BS5.
on('toggle-modal', (el: HTMLElement) => {
  const modalSelector = `#${el.dataset.target}`;
  // Project creation deliberately does not autofocus Name: users may fill
  // Description first. Name is validated only when Create is clicked.
  if (modalSelector === '#createProjectModal') {
    document.getElementById('createProjectName')?.classList.remove('is-invalid');
    showModal(modalSelector);
    return;
  }
  showModalAndFocusFirstInput(modalSelector);
});

// autofocus the first input of a modal
function focusFirstTextInputOnShown(modalSelector: string) {
  const modal = document.querySelector<HTMLElement>(modalSelector);
  if (!modal) return;
  $(modal).one('shown.bs.modal', () => {
    modal.querySelector<HTMLElement>(
      'input:is([type="text"], [type="search"], [type="email"], [type="url"], [type="tel"], [type="password"], [type="number"]):not([disabled]):not([readonly]):not(.ts-wrapper input), ' +
      'input:not([type]):not([disabled]):not([readonly]):not(.ts-wrapper input), ' +
      'textarea:not([disabled]):not([readonly])',
    )?.focus();
  });
}

function ensureModalIsContainerChild(modal: HTMLElement): void {
  // we do that to avoid issues with sticky navbar/z-index
  if (modal.parentElement !== container) {
    container.appendChild(modal);
  }
}

export function showModal(modalSelector: string) {
  const modal = document.querySelector<HTMLElement>(modalSelector);
  if (!modal) return;

  ensureModalIsContainerChild(modal);
  $(modal).modal('show');
}

export function showModalAndFocusFirstInput(modalSelector: string) {
  focusFirstTextInputOnShown(modalSelector);
  showModal(modalSelector);
}

on('update-entity-body', async (el: HTMLElement) => {
  const redirect = el.dataset.redirect === 'view';
  await updateEntityBody(redirect, true);
  // SAVE AND GO BACK BUTTON
  if (redirect) {
    sessionStorage.setItem('flash_saved', i18next.t('saved'));
    window.location.replace('?mode=view&id=' + entity.id);
  }
});

on('search-pubchem', (el: HTMLElement) => {
  const inputEl = el.parentElement.parentElement.querySelector('input') as HTMLInputElement;
  if (!inputEl.checkValidity()) {
    inputEl.reportValidity();
    return;
  }
  const elOldHTML = mkSpin(el);
  const resultTableDiv = document.getElementById('pubChemSearchResultTableDiv');
  // we will handle errors differently here
  ApiC.getJson(`compounds?search_pubchem_${el.dataset.from}=${inputEl.value}`, { notifOnError: 0 }).then(json => {
    const compounds = Array.isArray(json) ? json : [json];
    const table = document.createElement('table');
    table.classList.add('table');

    // a good cas to try this code: 56392-17-7 (has 10 cids)
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    ['CID', 'CAS', i18next.t('name'), i18next.t('import')].forEach(text => {
      const th = document.createElement('th');
      th.textContent = text;
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    table.appendChild(tbody);
    compounds.forEach(compound => {
      const row = document.createElement('tr');
      // CID column
      const cidCell = document.createElement('td');
      const cidLink = document.createElement('a');
      cidLink.href = `https://pubchem.ncbi.nlm.nih.gov/compound/${compound.cid}`;
      cidLink.classList.add('external-link');
      cidLink.target = '_blank';
      cidLink.rel = 'noopener';
      cidLink.textContent = compound.cid;
      cidCell.appendChild(cidLink);
      row.appendChild(cidCell);

      // CAS column
      const casCell = document.createElement('td');
      casCell.textContent = compound.cas;
      row.appendChild(casCell);

      // Name column
      const nameCell = document.createElement('td');
      nameCell.textContent = compound.name;
      row.appendChild(nameCell);

      // Import column
      const importCell = document.createElement('td');
      const importBtn = document.createElement('button');
      importBtn.classList.add('btn', 'btn-primary');
      importBtn.innerText = i18next.t('import');
      importBtn.dataset.cid = String(compound.cid);
      importBtn.dataset.action = 'import-compound';
      importCell.appendChild(importBtn);
      row.appendChild(importCell);

      tbody.appendChild(row);
    });
    // clear any previous result
    resultTableDiv.innerHTML = '';
    resultTableDiv.appendChild(table);
  }).catch(err => {
    console.error(err);
    resultTableDiv.innerText = err;
  }).finally(() => {
    mkSpinStop(el, elOldHTML);
  });
});

on('search-entity-from-compound', (el: HTMLElement) => {
  // try and grab the CAS for the search
  let query = (document.getElementById('compoundInput-cas_number') as HTMLInputElement).value;
  // if no cas, use the name
  if (!query) {
    query = (document.getElementById('compoundInput-name') as HTMLInputElement).value;
  }
  window.location.href = `${el.dataset.page}.php?q="${encodeURIComponent(query)}"`;
});

on('import-compound', (el: HTMLElement) => {
  const elOldHTML = mkSpin(el);
  const params = {cid: parseInt(el.dataset.cid, 10), action: Action.Duplicate};
  ApiC.post2location('compounds', params).then(() => {
    document.dispatchEvent(new CustomEvent('dataReload'));
  }).catch(err => {
    console.error(err);
  }).finally(() => {
    mkSpinStop(el, elOldHTML);
    el.setAttribute('disabled', 'disabled');
  });
});

on('create-resource-from-compound', (el: HTMLElement) => {
  const compoundId = (document.getElementById('compoundInput-id') as HTMLInputElement).value;
  // create either from template or category
  let payload = {};
  if (el.dataset.tplid) {
    payload = { template: el.dataset.tplid };
  } else if (el.dataset.catid) {
    payload = { category: parseInt(el.dataset.catid, 10) };
  }
  ApiC.post2location('items', payload).then(id => {
    // now create a link with that compound
    ApiC.post(`items/${id}/${LinkSubModel.CompoundsLinks}/${compoundId}`).then(() => {
      // also change the title
      const compoundName = (document.getElementById('compoundInput-name') as HTMLInputElement).value;
      ApiC.patch(`items/${id}`, {title: compoundName}).then(() => {
        window.location.href = `/database.php?mode=edit&id=${id}`;
      });
    });
  });
});

on('save-compound', (el: HTMLElement, event: Event) => {
  event.preventDefault();
  try {
    if (el.dataset.compoundId) { // edit
      const form = document.getElementById('editCompoundForm') as HTMLFormElement;
      const params = collectForm(form);
      ApiC.patch(`compounds/${el.dataset.compoundId}`, params).then(() => {
        document.dispatchEvent(new CustomEvent('dataReload'));
        $('#editCompoundModal').modal('hide');
        form.reset();
      });
    } else { // create
      const form = document.getElementById('createCompoundForm') as HTMLFormElement;
      const params = collectForm(form);
      ApiC.post2location('compounds', params).then(id => {
        ApiC.getJson(`compounds/${id}`).then((json) => {
          setTimeout(() => {
            toggleEditCompound(json);
          }, 500);
          document.dispatchEvent(new CustomEvent('dataReload'));
          $('#createCompoundModal').modal('hide');
          form.reset();
        });
      });
    }
  } catch (err) {
    notify.error(err);
    return;
  }
});
on('delete-compound', () => {
  const btn = document.getElementById('deleteCompoundsBtn');
  const idList = btn.dataset.target.split(',');
  if (!confirm(`Delete ${idList.length} compound(s)?`)) {
    return;
  }
  idList.forEach(id => ApiC.delete(`compounds/${id}`));
  document.dispatchEvent(new CustomEvent('dataReload'));
});
on('restore-compounds', () => {
  const btn = document.getElementById('restoreCompoundsBtn');
  const idList = btn.dataset.target.split(',');
  idList.forEach(id => ApiC.patch(`compounds/${id}`, {state: 1}));
  document.dispatchEvent(new CustomEvent('dataReload'));
});

// PASSWORD VISIBILITY TOGGLE
on('toggle-password', (el: HTMLElement) => {
  // toggle eye icon
  const icon = el.firstChild as HTMLElement;
  icon.classList.toggle('fa-eye');
  icon.classList.toggle('fa-eye-slash');

  // toggle input type
  const input = el.parentElement.parentElement.querySelector('input');

  let attribute = 'password';
  if (input.getAttribute('type') === 'password') {
    attribute = 'text';
  }
  input.type = attribute;
});

on('logout', () => {
  localStorage.setItem('logout_msg', '1');
  window.location.href = 'app/logout.php';
});

const logoutMessageDiv = document.getElementById('logoutMessage');
if (logoutMessageDiv  && localStorage.getItem('logout_msg')) {
  logoutMessageDiv.removeAttribute('hidden');
  clearLocalStorage();
}

on('ack-notif', (el: HTMLElement) => {
  if (el.parentElement.dataset.ack === '0') {
    // Acknowledging one message is not a settings save; do not show the
    // generic Saved toast.
    ApiC.patch(`${Model.User}/me/${Model.Notification}/${el.dataset.id}`, { is_ack: 1, notifOnSaved: 0 }).then(() => {
      if (el.dataset.href) {
        window.location.href = el.dataset.href;
      } else {
        reloadElements(['navbarNotifDiv']);
      }
    });
  } else {
    if (el.dataset.href) {
      window.location.href = el.dataset.href;
    }
  }
});

on('destroy-notif', () => ApiC.delete(`${Model.User}/me/${Model.Notification}`, { notifOnSaved: 0 }).then(() => reloadElements(['navbarNotifDiv'], true)));

// Mark all currently unread notifications as read; records are preserved.
on('mark-all-notif-read', () => {
  ApiC.patch(`${Model.User}/me/${Model.Notification}`, { is_ack: 1, notifOnSaved: 0 })
    .then(() => reloadElements(['navbarNotifDiv'], true))
    .catch(() => reloadElements(['navbarNotifDiv'], true));
});

// A persisted warning/error was created by the toast layer: refresh the
// server-rendered notification fragment so the dot/header/list update without
// navigating. Debounce bursts into one fragment request.
let notificationRefreshTimer: number | undefined;
window.addEventListener('hub-notification-stored', () => {
  if (!document.getElementById('navbarNotifDiv')) {
    return;
  }
  if (notificationRefreshTimer !== undefined) {
    window.clearTimeout(notificationRefreshTimer);
  }
  notificationRefreshTimer = window.setTimeout(() => {
    notificationRefreshTimer = undefined;
    void reloadElements(['navbarNotifDiv'], true);
  }, 150);
});

// CREATE EXPERIMENT, TEMPLATE or DATABASE item: main create button in top right
on('create-entity', async (el: HTMLElement, event: Event) => {
  event.preventDefault();
  const form = document.getElementById('createNewForm') as HTMLFormElement;
  const params = collectForm(form);
  if (el.dataset.tplid) {
    params['template'] = parseInt(el.dataset.tplid, 10);
  } else if (el.dataset.entityid) {
    params['entity'] = parseInt(el.dataset.entityid, 10);
  }
  // look for any tag present in the url, we will create the entry with these tags
  const urlParams = new URLSearchParams(document.location.search);
  const tags = urlParams.getAll('tags[]');
  if (tags) {
    params['tags'] = tags;
  }
  let page = 'experiments.php';
  if (el.dataset.type === 'experiments_templates') {
    page = 'templates.php';
  }
  if (el.dataset.type === 'items_types') {
    page = 'resources-templates.php';
  }
  if (el.dataset.type === 'database' || el.dataset.type === 'items') {
    el.dataset.type = 'items';
    page = 'database.php';
  }
  const id = await ApiC.post2location(`${el.dataset.type}`, params);
  if (params['compound']) {
    await ApiC.post(`${el.dataset.type}/${id}/compounds_links/${params['compound']}`, {});
  }
  const mode = el.dataset.type === 'experiments' ? 'view' : 'edit';
  window.location.href = `${page}?mode=${mode}&id=${id}`;
});

on('report-bug', (el: HTMLElement, event: Event) => {
  event.preventDefault();
  el.querySelector('i').classList.add('moving-bug');
  setTimeout(() => window.location.assign('https://github.com/elabftw/elabftw/issues/new/choose'), 3000);
});

// TOGGLE ANONYMOUS READ ACCESS
on('toggle-anonymous-access', () => {
  ApiC.patch(`${entity.type}/${entity.id}`, {action: Action.AccessKey}).then(response => response.json()).then(json => {
    document.getElementById('anonymousAccessUrlDiv').toggleAttribute('hidden');
    (document.getElementById('anonymousAccessUrlInput') as HTMLInputElement).value = json.sharelink;
  });
});

on('reload-color', (el: HTMLElement) => {
  (el.nextElementSibling as HTMLInputElement).value = getRandomColor();
});

// CREATE CATEGORY OR STATUS
on('create-catstat', (el: HTMLElement, e: Event) => {
  e.preventDefault();
  const modalId = 'createCatStatModal';
  const form = document.getElementById(modalId);
  try {
    const params = collectForm(form);
    ApiC.post(`${Model.Team}/current/${el.dataset.endpoint}`, params).then(() => {
      $(`#${modalId}`).modal('toggle');
      reloadElements(['catStatDiv']);
      clearForm(form);
      // assign a new random color after clearing the form
      const colorInput = (form.querySelector('input[type="color"]') as HTMLInputElement);
      colorInput.value = getRandomColor();
    });
  } catch (e) {
    console.error(e);
  }
});
// DESTROY CATEGORY/STATUS
on('destroy-catstat', (el: HTMLElement) => {
  if (confirm(i18next.t('generic-delete-warning'))) {
    ApiC.delete(`${Model.Team}/current/${el.dataset.endpoint}/${el.dataset.id}`)
      .then(() => el.parentElement.parentElement.parentElement.remove());
  }
});
on('copy-to-clipboard', (el: HTMLElement) => {
  navigator.clipboard.writeText((document.getElementById(el.dataset.target) as HTMLInputElement).value);
  // indicate that the data was copied by changing the icon into text and back into the icon
  const previousHTML = el.innerHTML;
  window.setTimeout(function() {
    el.innerHTML = previousHTML;
  }, 1337);
  el.innerText = i18next.t('copied');
});

// REMOVE COMPOUND LINK
on('delete-compound-link', (el: HTMLElement) => ApiC.delete(`${entity.type}/${entity.id}/${LinkSubModel.CompoundsLinks}/${el.dataset.id}`)
  .then(() => reloadElements(['compoundDiv'])));

// CLICK the NOW button of a time or date extra field
on('update-to-now', (el: HTMLElement) => {
  const input = el.closest('.input-group').querySelector('input');
  // use Luxon lib here
  const now = DateTime.local();
  // date format
  let format = 'yyyy-MM-dd';
  if (input.type === 'time') {
    format = 'HH:mm';
  }
  if (input.type === 'datetime-local') {
    /* eslint-disable-next-line quotes */
    format = "yyyy-MM-dd'T'HH:mm";
  }
  input.value = now.toFormat(format);
  // trigger change event so it is saved
  input.dispatchEvent(new Event('change'));
});

// TOGGLE BODY
on('toggle-body', (el: HTMLElement) => {
  const randId = el.dataset.randid;
  const bodyDiv = document.getElementById(randId);
  let action = 'hide';
  // transform the + in - and vice versa
  if (bodyDiv.hasAttribute('hidden')) {
    action = 'show';
  }
  toggleIcon(el, !bodyDiv.hasAttribute('hidden'));
  // don't reload body if it is already loaded for show action
  // and the hide action is just toggle hidden attribute and do nothing else
  if ((action === 'show' && bodyDiv.dataset.bodyLoaded) || action === 'hide') {
    bodyDiv.toggleAttribute('hidden');
    return;
  }

  const contentDiv = bodyDiv.querySelector('div');

  // prepare the get request
  const entityId = parseInt(el.dataset.id, 10);
  let queryUrl = `${el.dataset.type}/${entityId}`;
  // special case for revisions
  if (el.dataset.revid) {
    queryUrl += `/revisions/${el.dataset.revid}`;
  }
  ApiC.getJson(queryUrl).then(async json => {
    // skip extra fields on the revisions page (focus remains on body). See #6053
    if (window.location.pathname !== '/revisions.php') {
      // add extra fields elements from metadata json
      const entity = {type: el.dataset.type as EntityType, id: entityId};
      const MetadataC = new Metadata(entity, new JsonEditorHelper(entity));
      MetadataC.metadataDiv = contentDiv;
      MetadataC.display('view').then(() => {
        // go over all the type: url elements and create a link dynamically
        generateMetadataLink();
      });
    }
    // add html content
    contentDiv.innerHTML = json.body_html;

    // adjust the width of the children
    // get the width of the parent. The -30 is to make it smaller than parent even with the margins
    const width = document.getElementById('parent_' + randId).clientWidth - 30;
    bodyDiv.style.width = String(width);

    // ask mathjax to parse the freshly loaded body
    await MathJax.typesetPromise([bodyDiv]);

    TableSortingC.init();

    bodyDiv.toggleAttribute('hidden');
    bodyDiv.dataset.bodyLoaded = '1';
  });
});

on('autocomplete', (el: HTMLElement) => {
  // depending on the type of results, we will want different attributes and formatting
  let transformer = entity => {
    const cat = entity.category_title ? `${entity.category_title} - ` : '';
    const stat = entity.status_title ? `${entity.status_title} - ` : '';
    return `${entity.id} - ${cat}${stat}${entity.title}`;
  };
  // useid data attribute is used in admin panel to grab the userid from input
  if (el.dataset.target === 'users') {
    transformer = user => `${user.userid} - ${user.fullname} (${user.email})`;
  }
  if (el.dataset.target === 'compounds') {
    transformer = compound => `${compound.id} - ${compound.name} ${compound.cas_number ? ` (CAS: ${compound.cas_number})` : ''}`;
  }

  // use autocomplete jquery-ui plugin
  $(el).autocomplete({
    // this option is necessary or the autocomplete box will get lost under the permissions modal
    appendTo: el.dataset.identifier ? `#autocompleteAnchorDiv_${el.dataset.identifier}` : '',
    source: function(request: Record<string, string>, response: (data: Array<string>) => void): void {
      const term = (request.term || '').trim();
      // for East/Southeast Asian terms, we allow search with 1 grapheme
      const isShortScript = hasEastSEAsian(term);
      const minChars = isShortScript ? 1 : 3;
      if (countGraphemes(term) < minChars) {
        const msg = isShortScript ? [] : [i18next.t('type-3-chars')];
        response(msg);
        return;
        // TODO make it unselectable/grayed out or something, maybe once we use homegrown autocomplete
      }
      const queryTerm = ['experiments', 'items'].includes(el.dataset.target)
        ? escapeExtendedQuery(term)
        : term;

      const params = new URLSearchParams();
      params.set('q', queryTerm);

      // allow filtering users within a specific team
      if (el.dataset.team) {
        const teamId = document.getElementById(el.dataset.team) as HTMLInputElement | HTMLSelectElement;
        if (teamId?.value) {
          params.set('team', teamId.value);
        }
      }
      ApiC.getJson(`${el.dataset.target}/?${params.toString()}`).then(json => {
        if (!Array.isArray(json) || json.length === 0) {
          response([i18next.t('not-found')]);
          return;
        }
        response(json.map(entry => transformer(entry)));
      });
    },
  });
});

on('query', (el: HTMLElement) => {
  const url = new URL(window.location.href);
  // query format: order-sort
  const query = el.dataset.target.split('-');
  url.searchParams.set('order', query[0]);
  url.searchParams.set('sort', query[1]);
  window.location.href = url.href;
});

on(Action.EmailBookers, (el: HTMLElement, event: Event) => {
  event.preventDefault();
  const form = document.getElementById('notifySurroundingBookersForm') as HTMLFormElement;
  const params = collectForm(form);
  params['action'] = Action.EmailBookers;
  params['entity_id'] = entity.id;
  const button = (el as HTMLButtonElement);
  const buttonText = button.innerText;
  button.disabled = true;
  button.innerText = i18next.t('please-wait');
  ApiC.post('instance', params).then(() => {
    form.reset();
    $('#sendBookingsEmailModal').modal('hide');
    button.innerText = buttonText;
  }).catch(() => {
    button.innerText = i18next.t('error');
    // TODO don't hardcode colors
    button.style.backgroundColor = '#e6614c';
  }).finally(() => button.disabled = false);
});

on('delete-compounds', (el: HTMLElement) => {
  const idList = el.dataset.target.split(',');
  if (!confirm(i18next.t('multi-changes-confirm', { num: idList.length }))) {
    return;
  }
  idList.forEach(id => ApiC.delete(`compounds/${id}`));
  document.dispatchEvent(new CustomEvent('dataReload'));
});

on('scope-change', async (el: HTMLElement) => {
  // only set it in query if we want to, which prevents an issue on dashboard where value was taken from query param "scope"
  if (el.dataset.setQueryParam === '1') {
    const params = new URLSearchParams(document.location.search);
    params.set('scope', el.dataset.value);
    history.pushState(null, '', `?${params.toString()}`);
  }
  const userParams = {};
  userParams[el.dataset.target] = el.dataset.value;
  await ApiC.patch('users/me', userParams);
  await handleReloads(el.dataset.reload);
  document.dispatchEvent(new Event('scope-changed'));
});

/**
 * MAIN click listener on container
 */
container.addEventListener('click', (event: Event) => {
  const rawTarget = event.target as HTMLElement | null;
  const el = rawTarget?.closest('[data-action]') as HTMLElement | null;
  if (!el || ! container.contains(el)) return;
  const set =  get(el.dataset.action);
  if (!set) return;
  // do not use for..of here!
  set.forEach(fn => {
    try {
      fn(el, event);
    } catch (err) {
      console.error('Handler error for action:', el.dataset.action, err);
      notify.error(err);
    }
  });
});

/**
 * Forms with data-action submit through the same handler registry as clicks.
 * This keeps Enter/requestSubmit working for project forms and existing
 * form-based actions (e.g. replace uploaded file).
 */
container.addEventListener('submit', (event: Event) => {
  const form = event.target as HTMLFormElement | null;
  if (!form) return;
  const action = form.dataset.action;
  if (!action) return;
  const set = get(action);
  if (!set) return;
  event.preventDefault();
  set.forEach(fn => {
    try {
      fn(form, event);
    } catch (err) {
      console.error('Handler error for action:', action, err);
      notify.error(err);
    }
  });
});

function bindMoreFiltersOutsideClick(): void {
  document.querySelectorAll<HTMLElement>('[class*="-popover"]').forEach(popover => {
    const details = popover.closest('details');
    if (!details) return;

    document.addEventListener('click', event => {
      const target = event.target;
      if (details.open && target instanceof Node && !details.contains(target)) {
        details.open = false;
      }
    });
  });
}

on('open-experiment-share-pdf', async (el: HTMLElement): Promise<void> => {
  // Open the tab synchronously from the click, then deliver the PDF as a local
  // Blob URL so download managers (IDM) never intercept the API request.
  const viewer = window.open('', '_blank');
  if (!viewer || viewer === window) return;
  viewer.document.write('<p style="font-family:sans-serif;padding:2rem">Opening PDF…</p>');
  viewer.document.close();
  try {
    const response = await fetch(el.dataset.url ?? '', { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`PDF request failed (${response.status}).`);
    const payload = await response.json() as { content?: string };
    if (!payload.content) throw new Error('PDF response was empty.');
    const binary = atob(payload.content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const pdfUrl = URL.createObjectURL(blob);
    viewer.location.href = pdfUrl;
    // Attach after the blank tab has navigated to the PDF, otherwise the
    // blank document's own pagehide would revoke the URL too early.
    window.setTimeout(() => {
      try {
        viewer.addEventListener('pagehide', () => URL.revokeObjectURL(pdfUrl), { once: true });
      } catch {
        // The tab was already closed; the browser can reclaim the blob.
      }
    }, 1500);
  } catch (error) {
    viewer.document.body.textContent = error instanceof Error ? error.message : 'Could not open PDF.';
  }
});

on('edit-experiment-comment', async (el: HTMLElement): Promise<void> => {
  const next = window.prompt('Edit comment', el.dataset.comment ?? '');
  if (next !== null && next.trim() !== '') {
    await ApiC.patch(`${entity.type}/${entity.id}/${Model.Comment}/${el.dataset.id}`, { comment: next });
    window.location.reload();
  }
});

on('unlock-experiment-document', async (el: HTMLButtonElement): Promise<void> => {
  if (el.hasAttribute('disabled')) return;
  el.setAttribute('disabled', 'disabled');
  try {
    await ApiC.patch(`experiments/${entity.id}`, {action: Action.Lock, notifOnSaved: 0});
    window.location.href = `?mode=view&id=${entity.id}`;
  } catch (error) {
    el.removeAttribute('disabled');
    notify.error(error instanceof Error ? error.message : 'Could not unlock the Experiment.');
  }
});

on('destroy-experiment-comment', async (el: HTMLElement): Promise<void> => {
  if (!window.confirm(i18next.t('generic-delete-warning'))) return;
  const comment = el.closest<HTMLElement>('.method-comment');
  if (!comment) return;
  await ApiC.delete(`${entity.type}/${entity.id}/${Model.Comment}/${el.dataset.id}`);
  comment.remove();
  const commentsDiv = document.getElementById('commentsDiv');
  if (commentsDiv && !commentsDiv.querySelector('.method-comment')) {
    const empty = document.createElement('p');
    empty.className = 'hub-project-empty';
    empty.textContent = i18next.t('No comments in this discussion yet.');
    commentsDiv.querySelector('.method-comment-compose')?.before(empty);
  }
});



/**
 * Stage 4B unified Experiment document save state and individual sharing.
 */
function setupExperimentDocument(): void {
  const marker = document.getElementById('experimentDocument');
  if (!marker) return;
  document.body.classList.add('experiment-document-page');
  if (marker.dataset.editable !== '1') return;
  const stateEl = document.getElementById('documentSaveState');
  const retryEl = document.getElementById('documentRetry') as HTMLButtonElement | null;
  const dirtyFields = new Set<string>();
  let failedRetries: Array<{ field: string; retry: () => Promise<Response> }> = [];
  const pending = new Set<number>();

  const setState = (state: 'saving' | 'saved' | 'failed'): void => {
    if (!stateEl) return;
    stateEl.dataset.state = state;
    stateEl.textContent = state === 'saving'
      ? stateEl.dataset.saving
      : state === 'saved' ? stateEl.dataset.saved : stateEl.dataset.failed;
    if (retryEl) retryEl.hidden = state !== 'failed';
  };

  const markDirty = (field: string): void => {
    dirtyFields.add(field);
    // A newer edit of the same field makes its old failed payload stale.
    failedRetries = failedRetries.filter(entry => entry.field !== field);
    setState(failedRetries.length > 0 ? 'failed' : 'saving');
  };
  document.addEventListener('input', (event: Event) => {
    const target = event.target as HTMLElement | null;
    const field = target?.closest('#date_input') ? 'date'
      : target?.closest('#experimentProject') ? 'project_id'
        : target?.closest('#documentTitle') ? 'title'
          : target?.closest('#main_section') ? 'body' : null;
    if (field) markDirty(field);
  }, true);
  document.addEventListener('elabftw:document-dirty', ((event: CustomEvent) => {
    markDirty((event.detail as { field?: string } | undefined)?.field ?? 'body');
  }) as EventListener);

  const acknowledgeBody = (savedBody: string): void => {
    let currentBody: string;
    try {
      currentBody = getEditor().getContent();
    } catch {
      return;
    }
    // Never clear a dirty editor or recovery draft when newer content exists.
    if (currentBody !== savedBody) return;
    const tiny = (window as unknown as { tinymce?: { activeEditor?: { setDirty?: (dirty: boolean) => void } } }).tinymce;
    tiny?.activeEditor?.setDirty?.(false);
    if (localStorage.getItem('id') === String(entity.id) && localStorage.getItem('type') === entity.type) {
      ['body', 'id', 'type', 'date'].forEach(key => localStorage.removeItem(key));
    }
  };

  document.addEventListener('elabftw:save-state', ((event: CustomEvent) => {
    const detail = event.detail as { state: string; id: number; retry?: () => Promise<Response>; field?: string; body?: string };
    const field = detail.field ?? '';
    if (detail.state === 'saving') {
      pending.add(detail.id);
      if (field) dirtyFields.delete(field);
      if (failedRetries.length === 0) setState('saving');
    } else if (detail.state === 'saved') {
      pending.delete(detail.id);
      if (field) failedRetries = failedRetries.filter(entry => entry.field !== field);
      if (field === 'body' && typeof detail.body === 'string') acknowledgeBody(detail.body);
      if (failedRetries.length > 0) {
        setState('failed');
      } else if (pending.size > 0 || dirtyFields.size > 0) {
        setState('saving');
      } else {
        setState('saved');
      }
    } else if (detail.state === 'failed') {
      pending.delete(detail.id);
      if (field) dirtyFields.add(field);
      if (detail.retry) {
        failedRetries = failedRetries.filter(entry => entry.field !== field);
        failedRetries.push({ field, retry: detail.retry });
      }
      setState('failed');
    }
  }) as EventListener);

  retryEl?.addEventListener('click', () => {
    if (failedRetries.length === 0) return;
    const retries = failedRetries;
    failedRetries = [];
    setState('saving');
    void (async (): Promise<void> => {
      for (const entry of retries) {
        await entry.retry().catch(() => undefined);
      }
    })();
  });

  window.addEventListener('beforeunload', (event: BeforeUnloadEvent) => {
    const editorDirty = (window as unknown as { tinymce?: { activeEditor?: { isDirty?: () => boolean } } })
      .tinymce?.activeEditor?.isDirty?.() === true;
    if (dirtyFields.size > 0 || pending.size > 0 || failedRetries.length > 0 || editorDirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });





  let lockBusy = false;
  const flushSpreadsheet = (): Promise<void> => {
    if (!document.getElementById('spreadsheetSaveState')) return Promise.resolve();
    if (document.documentElement.dataset.spreadsheetListener !== '1') {
      return document.getElementById('spreadsheetIframe')
        ? Promise.reject(new Error('The Spreadsheet is still initializing. Wait for it to finish, then lock again.'))
        : Promise.resolve();
    }
    const sheetState = document.documentElement.dataset.spreadsheetState;
    if (sheetState === 'connecting' || sheetState === 'loading') {
      return Promise.reject(new Error('The Spreadsheet is still initializing. Wait for it to finish, then lock again.'));
    }
    return new Promise<void>((resolve, reject) => {
      document.dispatchEvent(new CustomEvent('elabftw:spreadsheet-flush', {
        detail: { resolve, reject },
      }));
    });
  };

  let lockTransitionActive = false;
  let lockTransitionSnapshot: {
    titleClass: string;
    titleTabindex: string | null;
    titleAriaDisabled: string | null;
    controls: Array<{ element: HTMLInputElement | HTMLSelectElement; disabled: boolean }>;
    bodyReadOnly: boolean;
    editorMode: string;
    iframeInert: boolean;
    iframeTabindex: number;
    iframePointerEvents: string;
  } | null = null;

  const freezeLockTransition = (): void => {
    if (lockTransitionActive) return;
    lockTransitionActive = true;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const title = document.getElementById('documentTitle');
    const controls = Array.from(document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      '#experimentProject, #experimentCategory, #experimentStatus, #date_input',
    ));
    const bodyArea = document.getElementById('body_area') as HTMLTextAreaElement | null;
    const tiny = (window as unknown as {
      tinymce?: {activeEditor?: {mode?: {get?: () => string; set?: (mode: string) => void}}};
    }).tinymce?.activeEditor;
    const iframe = document.getElementById('spreadsheetIframe') as HTMLIFrameElement | null;
    lockTransitionSnapshot = {
      titleClass: title?.className ?? '',
      titleTabindex: title?.getAttribute('tabindex') ?? null,
      titleAriaDisabled: title?.getAttribute('aria-disabled') ?? null,
      controls: controls.map(control => ({element: control, disabled: control.disabled})),
      bodyReadOnly: bodyArea?.readOnly ?? false,
      editorMode: tiny?.mode?.get?.() ?? 'design',
      iframeInert: iframe?.inert ?? false,
      iframeTabindex: iframe?.tabIndex ?? 0,
      iframePointerEvents: iframe?.style.pointerEvents ?? '',
    };
    title?.classList.remove('malleable-title', 'malleable');
    title?.setAttribute('aria-disabled', 'true');
    title?.removeAttribute('tabindex');
    controls.forEach(control => { control.disabled = true; });
    if (bodyArea) bodyArea.readOnly = true;
    tiny?.mode?.set?.('readonly');
    if (iframe) {
      iframe.inert = true;
      iframe.tabIndex = -1;
      iframe.style.pointerEvents = 'none';
    }
    // Prevent new conflicting content/attachment actions while the saves and
    // Lock request are in flight. Comments stay outside this freeze.
    for (const id of ['main_section', 'spreadsheetEditor', 'experimentResultsSection']) {
      const section = document.getElementById(id);
      if (section instanceof HTMLElement) section.inert = true;
    }
    const actions = document.querySelector<HTMLElement>('#experimentDocumentToolbar .experiment-doc-actions');
    if (actions) actions.inert = true;
  };

  const restoreLockTransition = (): void => {
    if (!lockTransitionActive) return;
    lockTransitionActive = false;
    const snapshot = lockTransitionSnapshot;
    lockTransitionSnapshot = null;
    const title = document.getElementById('documentTitle');
    const bodyArea = document.getElementById('body_area') as HTMLTextAreaElement | null;
    const tiny = (window as unknown as {
      tinymce?: {activeEditor?: {mode?: {set?: (mode: string) => void}}};
    }).tinymce?.activeEditor;
    const iframe = document.getElementById('spreadsheetIframe') as HTMLIFrameElement | null;
    if (title && snapshot) {
      title.className = snapshot.titleClass;
      if (snapshot.titleTabindex === null) title.removeAttribute('tabindex');
      else title.setAttribute('tabindex', snapshot.titleTabindex);
      if (snapshot.titleAriaDisabled === null) title.removeAttribute('aria-disabled');
      else title.setAttribute('aria-disabled', snapshot.titleAriaDisabled);
    }
    snapshot?.controls.forEach(({element, disabled}) => { element.disabled = disabled; });
    if (bodyArea && snapshot) bodyArea.readOnly = snapshot.bodyReadOnly;
    tiny?.mode?.set?.(snapshot?.editorMode ?? 'design');
    if (iframe && snapshot) {
      iframe.inert = snapshot.iframeInert;
      iframe.tabIndex = snapshot.iframeTabindex;
      iframe.style.pointerEvents = snapshot.iframePointerEvents;
    }
    for (const id of ['main_section', 'spreadsheetEditor', 'experimentResultsSection']) {
      const section = document.getElementById(id);
      if (section instanceof HTMLElement) section.inert = false;
    }
    const actions = document.querySelector<HTMLElement>('#experimentDocumentToolbar .experiment-doc-actions');
    if (actions) actions.inert = false;
  };

  on('lock-experiment-document', async (el: HTMLElement): Promise<void> => {
    if (lockBusy || failedRetries.length > 0) {
      if (failedRetries.length > 0) notify.error('Retry the unsaved changes before locking.');
      return;
    }
    lockBusy = true;
    const original = el.innerHTML;
    el.setAttribute('disabled', 'disabled');
    el.textContent = 'Locking...';
    freezeLockTransition();
    try {
      // Let the active inline editor commit on blur, then await the actual
      // queued PATCHes rather than using a timeout.
      await new Promise(resolve => window.setTimeout(resolve, 0));
      await ApiC.flushWrites();
      const dropzone = (document.getElementById('elabftw-dropzone') as HTMLElement & {
        dropzone?: {getQueuedFiles?: () => File[]; getUploadingFiles?: () => File[]};
      } | null)?.dropzone;
      const pendingUploads = (dropzone?.getQueuedFiles?.().length ?? 0) + (dropzone?.getUploadingFiles?.().length ?? 0);
      if (pendingUploads > 0) {
        throw new Error('Wait for pending file uploads to finish before locking.');
      }
      const editorDirty = (window as unknown as {tinymce?: {activeEditor?: {isDirty?: () => boolean}}}).tinymce?.activeEditor?.isDirty?.() === true;
      if (editorDirty || dirtyFields.has('body')) {
        await updateEntityBody(false, false, true);
      }
      await ApiC.flushWrites();
      await flushSpreadsheet();
      await ApiC.flushWrites();
      if (failedRetries.length > 0 || dirtyFields.size > 0) {
        throw new Error('Some changes could not be saved. Retry before locking.');
      }
      await ApiC.patch(`experiments/${entity.id}`, {action: Action.Lock, notifOnSaved: 0});
      window.location.href = `?mode=view&id=${entity.id}`;
    } catch (error) {
      restoreLockTransition();
      el.innerHTML = original;
      el.removeAttribute('disabled');
      notify.error(error instanceof Error ? error.message : 'Could not lock the Experiment.');
    } finally {
      lockBusy = false;
    }
  });
  on('save-experiment-share', async (el: HTMLElement, event: Event): Promise<void> => {
    event.preventDefault();
    const form = el.closest('form') as HTMLFormElement;
    if (!form) return;
    const currentRead = JSON.parse(form.dataset.canread || '{}') as { teams?: number[]; teamgroups?: number[] };
    const readUsers: number[] = [];
    const writeUsers: number[] = [];
    form.querySelectorAll<HTMLInputElement>('input[type=radio]:checked').forEach(input => {
      const userId = Number(input.name.replace('share_', ''));
      if (input.value === 'view') readUsers.push(userId);
      if (input.value === 'edit') {
        readUsers.push(userId);
        writeUsers.push(userId);
      }
    });
    const canread = JSON.stringify({ teams: currentRead.teams ?? [], teamgroups: currentRead.teamgroups ?? [], users: readUsers });
    const canwrite = JSON.stringify({ teams: [], teamgroups: [], users: writeUsers });
    await ApiC.patch(`experiments/${form.dataset.id}`, { canread, canwrite, notifOnSaved: 0 });
    const modal = document.getElementById('experimentShareModal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = 'none';
      modal.setAttribute('aria-hidden', 'true');
      document.querySelectorAll('.modal-backdrop').forEach(backdrop => backdrop.remove());
      document.body.classList.remove('modal-open');
    }
  });

  on('clear-experiment-share', () => {
    document.querySelectorAll<HTMLInputElement>('#experimentShareForm input[type=radio]').forEach(input => { input.checked = false; });
  });
}



// Stage 4J-02D: Upload files opens the native picker immediately; drag/drop
// uses the existing Dropzone on the whole Results section. Local file/folder
// links keep only a browser handle + display metadata, never file bytes.
type LocalHandle = {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  queryPermission?: (descriptor: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'read' }) => Promise<PermissionState>;
  size?: number;
  values?: (() => AsyncIterable<LocalHandle>) | AsyncIterable<LocalHandle>;
};

type LocalFsWindow = Window & {
  showOpenFilePicker?: (options?: { multiple?: boolean; startIn?: LocalHandle }) => Promise<LocalHandle[]>;
  showDirectoryPicker?: () => Promise<LocalHandle>;
};

type LocalRef = {
  id?: string;
  name?: string;
  path?: string;
  kind?: 'file' | 'folder';
  handleKey?: string;
};

const localRefDbName = 'wzhoulab-local-refs';
const localRefStore = 'handles';

function openLocalRefDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(localRefDbName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(localRefStore)) {
        request.result.createObjectStore(localRefStore);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function putLocalHandle(key: string, handle: LocalHandle): Promise<void> {
  const db = await openLocalRefDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(localRefStore, 'readwrite');
    tx.objectStore(localRefStore).put(handle, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function getLocalHandle(key: string): Promise<LocalHandle | null> {
  try {
    const db = await openLocalRefDb();
    const handle = await new Promise<LocalHandle | null>((resolve, reject) => {
      const tx = db.transaction(localRefStore, 'readonly');
      const req = tx.objectStore(localRefStore).get(key);
      req.onsuccess = () => resolve((req.result as LocalHandle | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

async function deleteLocalHandle(key: string): Promise<void> {
  try {
    const db = await openLocalRefDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(localRefStore, 'readwrite');
      tx.objectStore(localRefStore).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Metadata removal still proceeds if IndexedDB is unavailable.
  }
}

async function pickLocalHandle(kind: 'file' | 'folder'): Promise<LocalHandle | null> {
  const fsWindow = window as LocalFsWindow;
  if (kind === 'file') {
    if (!fsWindow.showOpenFilePicker) throw new Error('unsupported');
    const [handle] = await fsWindow.showOpenFilePicker({ multiple: false });
    return handle ?? null;
  }
  if (!fsWindow.showDirectoryPicker) throw new Error('unsupported');
  return fsWindow.showDirectoryPicker();
}

on('toggle-experiment-upload', () => {
  const dropzoneEl = document.getElementById('elabftw-dropzone') as (HTMLElement & { dropzone?: { hiddenFileInput?: HTMLInputElement } }) | null;
  const input = dropzoneEl?.dropzone?.hiddenFileInput ?? dropzoneEl?.querySelector<HTMLInputElement>('input[type=file]');
  input?.click();
});

function hideExperimentDropzone(): void {
  const dropzone = document.querySelector<HTMLElement>('#uploadsDiv .dropzone');
  if (!dropzone) return;
  dropzone.hidden = true;
  const column = dropzone.closest<HTMLElement>('.col-md-4, .col-sm-6');
  if (column) column.hidden = true;
}

function setupExperimentUploadSurface(): void {
  const section = document.getElementById('experimentResultsSection');
  if (!section || document.getElementById('experimentLocalRefs')?.dataset.editable !== '1') return;
  hideExperimentDropzone();
  const getDropzone = (): (HTMLElement & { dropzone?: { addFile?: (file: File) => void; processQueue?: () => void } }) | null =>
    document.getElementById('elabftw-dropzone') as (HTMLElement & { dropzone?: { addFile?: (file: File) => void; processQueue?: () => void } }) | null;
  const hasFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  section.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    section.classList.add('is-drop-target');
  });
  section.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    section.classList.add('is-drop-target');
  });
  section.addEventListener('dragleave', (event) => {
    const related = event.relatedTarget;
    if (related instanceof Node && section.contains(related)) return;
    section.classList.remove('is-drop-target');
  });
  section.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    section.classList.remove('is-drop-target');
    const dropzone = getDropzone()?.dropzone;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!dropzone?.addFile || files.length === 0) return;
    files.forEach(file => dropzone.addFile?.(file));
    dropzone.processQueue?.();
  });
}

function setupAttachmentPreview(): void {
  const modal = document.getElementById('experimentAttachmentPreviewModal');
  const title = document.getElementById('experimentAttachmentPreviewLabel');
  const meta = document.getElementById('experimentAttachmentPreviewMeta');
  const image = document.getElementById('experimentPreviewImage') as HTMLImageElement | null;
  const frame = document.getElementById('experimentPreviewFrame') as HTMLIFrameElement | null;
  const section = document.getElementById('experimentResultsSection');
  if (!modal || !image || !frame || !section) return;
  section.addEventListener('click', (event: Event) => {
    const link = (event.target as HTMLElement | null)?.closest('a[href*="download.php"]') as HTMLAnchorElement | null;
    if (!link) return;
    const name = new URL(link.href, window.location.href).searchParams.get('name') || '';
    const card = link.closest<HTMLElement>('[data-filename]');
    const displayName = card?.dataset.filename || name;
    const filesize = Number(card?.dataset.filesize || 0);
    const ext = name.split('.').pop()?.toLowerCase() || '';
    const isImage = /^(bmp|jpg|jpeg|png|gif|webp|svg)$/.test(ext);
    const isPdf = ext === 'pdf';
    if (!isImage && !isPdf) return;
    event.preventDefault();
    if (title) title.textContent = displayName;
    if (meta) {
      const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
      const factor = filesize > 0 ? Math.min(units.length - 1, Math.floor(Math.log(filesize) / Math.log(1024))) : 0;
      const formatted = filesize > 0 ? `${(filesize / 1024 ** factor).toFixed(2)} ${units[factor]}` : '';
      meta.textContent = [i18next.t('Uploaded'), formatted].filter(Boolean).join(' · ');
    }
    image.classList.toggle('d-none', !isImage);
    frame.classList.toggle('d-none', !isPdf);
    if (isImage) {
      image.src = link.href;
      frame.src = 'about:blank';
    } else {
      frame.src = link.href;
      image.src = '';
    }
    ($('#experimentAttachmentPreviewModal') as JQuery).modal('show');
  });
  modal.addEventListener('hidden.bs.modal', () => {
    image.src = '';
    frame.src = 'about:blank';
    if (title) title.textContent = i18next.t('Preview');
    if (meta) meta.textContent = '';
  });
}

function setupLocalReferences(): void {
  const root = document.getElementById('experimentLocalRefs');
  const section = document.getElementById('experimentResultsSection');
  if (!root || !section) return;
  const metadata = (): Record<string, unknown> => {
    try { return JSON.parse(root.dataset.metadata || '{}') as Record<string, unknown>; } catch { return {}; }
  };
  const refs = (): LocalRef[] => {
    const value = metadata().wzhoulab_local_refs;
    return Array.isArray(value) ? value as LocalRef[] : [];
  };
  const updateEmpty = (): void => {
    const empty = document.getElementById('experimentAttachmentsEmpty');
    if (!empty) return;
    const hasUploads = document.querySelectorAll('#uploadsDiv .countable').length > 0;
    empty.hidden = hasUploads || refs().length > 0;
  };
  const saveRefs = async (next: LocalRef[]): Promise<void> => {
    const meta = await updateExperimentMetadata(entity.type, entity.id, (current) => {
      current.wzhoulab_local_refs = next;
    });
    root.dataset.metadata = JSON.stringify(meta);
  };
  const refKey = (ref: LocalRef): string => ref.handleKey || `${entity.id}:${ref.id ?? ''}`;
  const findRef = (index: number): LocalRef | undefined => refs()[index];
  const fitFolderLabel = (label: HTMLElement): void => {
    label.style.fontSize = '16px';
    let size = 16;
    // Wrapping is allowed; only shrink when the current line count still
    // exceeds the folder body in either direction.
    while (size > 6 && (label.scrollWidth > label.clientWidth || label.scrollHeight > label.clientHeight)) {
      size -= 1;
      label.style.fontSize = `${size}px`;
    }
  };
  const formatLocalBytes = (bytes: number): string => {
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    const factor = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024))));
    return `${(bytes / 1024 ** factor).toFixed(2)} ${units[factor]}`;
  };
  const folderStats = async (handle: LocalHandle): Promise<{ files: number; size: number }> => {
    let files = 0;
    let size = 0;
    const walk = async (dir: LocalHandle): Promise<void> => {
      if (!dir.values) return;
      const entries = typeof dir.values === 'function' ? dir.values() : dir.values;
      for await (const entry of entries) {
        if (entry.kind === 'file') {
          files += 1;
          try {
            const file = await entry.getFile?.();
            size += entry.size ?? file?.size ?? 0;
          } catch {
            size += entry.size ?? 0;
          }
        } else {
          await walk(entry);
        }
      }
    };
    await walk(handle);
    return { files, size };
  };
  const folderStatsCache = new Map<string, { files: number; size: number }>();
  let pickerActive = false;
  const pickOnce = async (kind: 'file' | 'folder'): Promise<LocalHandle | null> => {
    // A second click while the native picker is open makes the browser reject
    // the second showDirectoryPicker() call; ignore it instead of showing an
    // error while the first picker is still visible.
    if (pickerActive) return null;
    pickerActive = true;
    try {
      return await pickLocalHandle(kind);
    } finally {
      pickerActive = false;
    }
  };
  const folderModal = document.getElementById('experimentLocalFolderModal');
  const folderTitle = document.getElementById('experimentLocalFolderTitle');
  const folderMeta = document.getElementById('experimentLocalFolderMeta');
  const folderBack = document.getElementById('experimentFolderBack') as HTMLButtonElement | null;
  const folderBreadcrumb = document.getElementById('experimentFolderBreadcrumb');
  const folderList = document.getElementById('experimentFolderList');
  const previewEmpty = document.getElementById('experimentFolderPreviewEmpty');
  const previewImage = document.getElementById('experimentFolderPreviewImage') as HTMLImageElement | null;
  const previewFrame = document.getElementById('experimentFolderPreviewFrame') as HTMLIFrameElement | null;
  const previewUnsupported = document.getElementById('experimentFolderPreviewUnsupported');
  let folderStack: Array<{ name: string; handle: LocalHandle }> = [];
  let previewUrl: string | null = null;

  const clearFolderPreview = (): void => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    previewImage?.classList.add('d-none');
    if (previewImage) previewImage.src = '';
    previewFrame?.classList.add('d-none');
    if (previewFrame) previewFrame.src = 'about:blank';
    previewUnsupported?.classList.add('d-none');
    previewEmpty?.classList.remove('d-none');
  };

  const previewFile = async (entry: LocalHandle): Promise<void> => {
    clearFolderPreview();
    if (!entry.getFile) {
      previewEmpty?.classList.add('d-none');
      previewUnsupported?.classList.remove('d-none');
      return;
    }
    const file = await entry.getFile();
    const ext = (entry.name || file.name).split('.').pop()?.toLowerCase() ?? '';
    const isImage = /^(png|jpe?g|webp|gif)$/.test(ext);
    const isPdf = ext === 'pdf';
    if (!isImage && !isPdf) {
      previewEmpty?.classList.add('d-none');
      previewUnsupported?.classList.remove('d-none');
      return;
    }
    previewUrl = URL.createObjectURL(file);
    previewEmpty?.classList.add('d-none');
    if (isImage && previewImage) {
      previewImage.src = previewUrl;
      previewImage.classList.remove('d-none');
    } else if (isPdf && previewFrame) {
      previewFrame.src = previewUrl;
      previewFrame.classList.remove('d-none');
    }
  };

  const renderFolder = async (): Promise<void> => {
    if (!folderList || !folderBreadcrumb || folderStack.length === 0) return;
    const current = folderStack[folderStack.length - 1];
    if (folderBack) folderBack.hidden = folderStack.length <= 1;
    if (folderTitle) {
      folderTitle.textContent = folderStack.map(level => level.name).filter(Boolean).join(' / ') || i18next.t('Local folder');
    }
    if (folderBreadcrumb) {
      folderBreadcrumb.replaceChildren();
      folderBreadcrumb.hidden = true;
    }

    folderList.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'smallgray';
    loading.textContent = i18next.t('Loading…');
    folderList.append(loading);
    try {
      if (!current.handle.values) throw new Error('unsupported');
      const iterator = typeof current.handle.values === 'function' ? current.handle.values() : current.handle.values;
      const entries: LocalHandle[] = [];
      for await (const entry of iterator) entries.push(entry);
      entries.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
        return (a.name || '').localeCompare(b.name || '');
      });
      folderList.replaceChildren();
      if (entries.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'smallgray';
        empty.textContent = i18next.t('This folder is empty.');
        folderList.append(empty);
        return;
      }
      for (const entry of entries) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'experiment-folder-entry';
        const icon = document.createElement('span');
        icon.className = 'experiment-folder-entry-icon';
        icon.innerHTML = entry.kind === 'directory'
          ? '<svg aria-hidden="true" focusable="false"><use href="#hub-icon-folder-open"></use></svg>'
          : '<svg aria-hidden="true" focusable="false"><use href="#hub-icon-file"></use></svg>';
        const text = document.createElement('span');
        text.className = 'experiment-folder-entry-text';
        const name = document.createElement('strong');
        name.textContent = entry.name;
        const meta = document.createElement('span');
        meta.className = 'experiment-folder-entry-meta';
        text.append(name, meta);
        row.append(icon, text);
        if (entry.kind === 'directory') {
          meta.textContent = i18next.t('Folder');
          row.addEventListener('click', () => {
            folderStack.push({ name: entry.name, handle: entry });
            clearFolderPreview();
            void renderFolder();
          });
        } else {
          const ext = (entry.name.split('.').pop() ?? '').toUpperCase();
          meta.textContent = ext || i18next.t('File');
          try {
            const file = entry.getFile ? await entry.getFile() : null;
            if (file) meta.textContent = `${ext || i18next.t('File')} · ${formatLocalBytes(file.size)}`;
          } catch {
            // Keep the type label if metadata cannot be read.
          }
          row.addEventListener('click', () => {
            folderList.querySelectorAll('.is-selected').forEach(node => node.classList.remove('is-selected'));
            row.classList.add('is-selected');
            void previewFile(entry).catch(() => {
              clearFolderPreview();
              previewEmpty?.classList.add('d-none');
              previewUnsupported?.classList.remove('d-none');
            });
          });
        }
        folderList.append(row);
      }
    } catch {
      folderList.replaceChildren();
      const error = document.createElement('p');
      error.className = 'smallgray';
      error.textContent = i18next.t('This folder is unavailable. Use Reconnect to choose it again.');
      folderList.append(error);
    }
  };

  const browseFolder = async (ref: LocalRef): Promise<void> => {
    if (ref.kind !== 'folder' || !ref.handleKey) return;
    if (!folderModal || !folderList) return;
    const handle = await getLocalHandle(refKey(ref));
    if (!handle) {
      notify.error('This folder is unavailable on this device. Use Reconnect to choose it again.');
      return;
    }
    let permission: PermissionState;
    try {
      permission = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
      if (permission === 'prompt' && handle.requestPermission) {
        permission = await handle.requestPermission({ mode: 'read' });
      }
    } catch {
      permission = 'denied';
    }
    if (permission !== 'granted') {
      notify.error('Folder access needs permission. Use Reconnect to choose this folder again.');
      return;
    }
    if (folderTitle) folderTitle.textContent = handle.name || i18next.t('Local folder');
    if (folderMeta) {
      folderMeta.textContent = i18next.t('Calculating…');
      const cacheKey = refKey(ref);
      const known = folderStatsCache.get(cacheKey);
      const statsPromise = known ? Promise.resolve(known) : folderStats(handle);
      void statsPromise.then((stats) => {
        folderStatsCache.set(cacheKey, stats);
        if (folderMeta) {
          folderMeta.textContent = `${stats.files} ${stats.files === 1 ? i18next.t('file') : i18next.t('files')} · ${formatLocalBytes(stats.size)}`;
        }
      }).catch(() => {
        if (folderMeta) folderMeta.textContent = i18next.t('Folder size unavailable');
      });
    }
    folderStack = [{ name: handle.name, handle }];
    clearFolderPreview();
    ($('#experimentLocalFolderModal') as JQuery).modal('show');
    void renderFolder();
  };

  folderBack?.addEventListener('click', () => {
    if (folderStack.length <= 1) return;
    folderStack.pop();
    clearFolderPreview();
    void renderFolder();
  });

  folderModal?.addEventListener('hidden.bs.modal', () => {
    clearFolderPreview();
    folderStack = [];
  });

  const createLink = async (kind: 'file' | 'folder'): Promise<void> => {
    try {
      const handle = await pickOnce(kind);
      if (!handle) return;
      const id = (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const key = `${entity.id}:${id}`;
      try {
        await putLocalHandle(key, handle);
        await saveRefs([...refs(), { id, name: handle.name, kind, handleKey: key }]);
        render();
      } catch {
        await deleteLocalHandle(key);
        notify.error('Could not save the local link on this device.');
      }
    } catch (err) {
      if ((err as { name?: string }).name === 'AbortError') return;
      notify.error((err as Error).message === 'unsupported'
        ? 'Linking local files requires a Chromium/Edge browser with File System Access support.'
        : 'Could not open the local picker.');
    }
  };

  const render = (): void => {
    const uploads = document.getElementById('uploadsDiv');
    if (!uploads) return;
    hideExperimentDropzone();
    uploads.querySelectorAll('.experiment-local-ref-item').forEach((node) => node.remove());
    refs().forEach((ref, index) => {
      const item = document.createElement('div');
      item.className = 'col-md-4 col-sm-6 experiment-local-ref-item';
      const card = document.createElement('div');
      card.className = 'thumbnail box experiment-local-ref-card';
      const icon = document.createElement(ref.kind === 'folder' ? 'span' : 'i');
      icon.className = ref.kind === 'folder' ? 'experiment-local-folder-thumb' : 'fas fa-file fa-fw experiment-local-ref-icon';
      icon.setAttribute('aria-hidden', 'true');
      const folderLabel = document.createElement('span');
      if (ref.kind === 'folder') {
        folderLabel.className = 'experiment-local-folder-label';
        // File System Access exposes only the selected folder name, not an
        // absolute Windows path; legacy references may still have a path.
        folderLabel.textContent = ref.path || ref.name || '';
        folderLabel.title = folderLabel.textContent;
        icon.append(folderLabel);
      }
      const body = document.createElement('div');
      body.className = 'experiment-local-ref-body';
      const name = document.createElement('strong');
      name.textContent = ref.kind === 'folder' ? 'Local folder' : (ref.name || (ref.path || '').split(/[\\/]/).pop() || 'Local reference');
      name.title = ref.kind === 'folder' ? 'Local folder' : (ref.name || '');
      const status = document.createElement('span');
      status.className = 'experiment-local-ref-status';
      status.textContent = ref.path && !ref.handleKey ? 'Legacy local reference' : 'Checking availability…';
      body.append(name, status);
      card.append(icon, body);

      if (root.dataset.editable === '1') {
        const actions = document.createElement('div');
        actions.className = 'dropdown experiment-local-ref-actions';
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'btn btn-ghost btn-sm';
        toggle.dataset.toggle = 'dropdown';
        toggle.setAttribute('aria-haspopup', 'true');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Actions');
        toggle.innerHTML = '<i class="fas fa-ellipsis-v fa-fw"></i>';
        const menu = document.createElement('div');
        menu.className = 'dropdown-menu dropdown-menu-right';
        const addAction = (label: string, action: string): void => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'dropdown-item';
          button.dataset.action = action;
          button.dataset.refIndex = String(index);
          button.textContent = label;
          menu.append(button);
        };
        if (ref.kind === 'file' && ref.handleKey) addAction('Open', 'open-local-ref');
        if (ref.handleKey) addAction('Reconnect', 'reconnect-local-ref');
        addAction('Remove link', 'remove-local-ref');
        actions.append(toggle, menu);
        card.append(actions);
      }
      item.append(card);
      uploads.append(item);
      if (ref.kind === 'folder') {
        card.classList.add('is-local-folder');
        icon.setAttribute('role', 'button');
        icon.setAttribute('tabindex', '0');
        icon.setAttribute('aria-label', i18next.t('Browse folder'));
        icon.title = i18next.t('Browse folder');
        const browse = (event: Event): void => {
          if ((event.target as HTMLElement | null)?.closest('.experiment-local-ref-actions, .dropdown-menu')) return;
          event.preventDefault();
          void browseFolder(ref);
        };
        card.addEventListener('click', browse);
        icon.addEventListener('keydown', (event: KeyboardEvent) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            void browseFolder(ref);
          }
        });
      }
      if (ref.kind === 'folder') {
        window.requestAnimationFrame(() => fitFolderLabel(folderLabel));
        if ('ResizeObserver' in window) {
          new ResizeObserver(() => fitFolderLabel(folderLabel)).observe(icon);
        }
        const markUnavailable = (): void => {
          folderLabel.textContent = 'Linked address unavailable';
          folderLabel.classList.add('is-unavailable');
          folderLabel.title = folderLabel.textContent;
          fitFolderLabel(folderLabel);
        };
        if (!ref.handleKey) {
          status.textContent = 'Unavailable on this device';
          return;
        }
        status.textContent = 'Calculating…';
        void getLocalHandle(refKey(ref)).then(async (handle) => {
          if (!handle) {
            markUnavailable();
            status.textContent = 'Unavailable on this device';
            return;
          }
          let permission: PermissionState;
          try {
            permission = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
          } catch {
            permission = 'denied';
          }
          if (permission === 'denied') {
            markUnavailable();
            status.textContent = 'Unavailable on this device';
            return;
          }
          if (permission === 'prompt') {
            status.textContent = 'Permission needed';
            return;
          }
          const cacheKey = refKey(ref);
          let stats = folderStatsCache.get(cacheKey);
          if (!stats) {
            try {
              stats = await folderStats(handle);
              folderStatsCache.set(cacheKey, stats);
            } catch {
              status.textContent = 'Folder size unavailable';
              return;
            }
          }
          status.textContent = `${stats.files} ${stats.files === 1 ? 'file' : 'files'} · ${formatLocalBytes(stats.size)}`;
        }).catch(() => {
          status.textContent = 'Folder size unavailable';
        });
        return;
      }

      const suffix = 'file';
      if (ref.path && !ref.handleKey) {
        status.textContent = 'Legacy local reference';
        return;
      }
      if (!ref.handleKey) {
        status.textContent = `Local ${suffix} · Unavailable on this device`;
        return;
      }
      void getLocalHandle(refKey(ref)).then(async (handle) => {
        if (!handle) {
          status.textContent = `Local ${suffix} · Unavailable on this device`;
          return;
        }
        let permission: PermissionState;
        try {
          permission = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
        } catch {
          permission = 'denied';
        }
        if (permission === 'granted') {
          status.textContent = `Local ${suffix} · Linked on this device`;
        } else if (permission === 'prompt') {
          status.textContent = `Local ${suffix} · Permission needed`;
        } else {
          status.textContent = `Local ${suffix} · Unavailable · Reconnect`;
        }
      });
    });
    updateEmpty();
  };

  if (root.dataset.editable === '1') {
    on('link-local-folder', () => { void createLink('folder'); });
  }

  on('open-local-ref', async (el: HTMLElement) => {
    const ref = findRef(Number(el.dataset.refIndex));
    if (!ref || ref.kind === 'folder' || !ref.handleKey) return;
    const handle = await getLocalHandle(refKey(ref));
    if (!handle?.getFile) {
      notify.error('This local file is unavailable. Reconnect it from this device.');
      return;
    }
    try {
      const permission = handle.requestPermission ? await handle.requestPermission({ mode: 'read' }) : 'granted';
      if (permission !== 'granted') {
        notify.error('Permission to open this local file was not granted.');
        return;
      }
      const file = await handle.getFile();
      const url = URL.createObjectURL(file);
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      notify.error('Could not open this local file.');
    }
  });

  on('reconnect-local-ref', async (el: HTMLElement) => {
    const index = Number(el.dataset.refIndex);
    const ref = findRef(index);
    if (!ref) return;
    try {
      const handle = await pickOnce(ref.kind === 'folder' ? 'folder' : 'file');
      if (!handle) return;
      const key = ref.handleKey || `${entity.id}:${ref.id ?? Date.now()}`;
      await putLocalHandle(key, handle);
      const next = refs();
      next[index] = { ...ref, name: handle.name, handleKey: key, kind: ref.kind === 'folder' ? 'folder' : 'file' };
      await saveRefs(next);
      render();
    } catch (err) {
      if ((err as { name?: string }).name !== 'AbortError') {
        notify.error((err as Error).message === 'unsupported'
          ? 'Linking local files requires a Chromium/Edge browser with File System Access support.'
          : 'Could not reconnect this local reference.');
      }
    }
  });

  on('remove-local-ref', async (el: HTMLElement) => {
    const index = Number(el.dataset.refIndex);
    const ref = findRef(index);
    if (!ref || !window.confirm(i18next.t('generic-delete-warning'))) return;
    if (ref.handleKey) await deleteLocalHandle(ref.handleKey);
    const next = refs();
    next.splice(index, 1);
    await saveRefs(next);
    render();
  });

  document.addEventListener('experiment-attachments-changed', () => {
    hideExperimentDropzone();
    render();
  });
  const uploads = document.getElementById('uploadsDiv');
  if (uploads) {
    new MutationObserver(() => {
      if (uploads.querySelectorAll('.experiment-local-ref-item').length !== refs().length) render();
      else updateEmpty();
    }).observe(uploads, { childList: true });
  }
  render();
}

if (document.getElementById('experimentDocument')) {
  setupExperimentDocument();
  setupLocalReferences();
  setupAttachmentPreview();
  setupExperimentUploadSurface();
}
