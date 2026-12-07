import $ from 'jquery';
import i18next from './i18n';
import { notify } from './notify';
import { relativeMoment } from './misc';

type ResourceTab = {
  id: number;
  name_en: string | null;
  name_zh: string | null;
  icon: string;
  description: string | null;
  display_name?: string;
  system_key?: string | null;
  is_system?: boolean;
  is_inventory?: boolean;
};

type ResourceCategory = {
  id: number;
  resource_tab_id: number;
  title: string;
  color: string;
  item_count?: number;
};

type InventoryStatusRow = {
  id: number;
  title: string;
  display_title: string;
  color: string;
  status_key: string;
  is_system: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

type ResourceData = {
  tabs: ResourceTab[];
  categories: ResourceCategory[];
  palette: string[];
  icons: string[];
  activeTabId: number | null;
  isInventory: boolean;
  statuses: Record<string, { label: string; color: string }>;
  locale: string;
  canManageTabs: boolean;
  canManageCategories: boolean;
  canCreateItems: boolean;
  canDeleteItems: boolean;
};

const root = document.getElementById('resourcesWorkspace');
if (root) {
  const dataNode = document.getElementById('resourcesData');
  const data = JSON.parse(dataNode?.textContent ?? '{}') as ResourceData;
  const directoryRefreshFailureNotice = window.sessionStorage.getItem('resourcesDirectoryRefreshFailureNotice');
  if (directoryRefreshFailureNotice) {
    window.sessionStorage.removeItem('resourcesDirectoryRefreshFailureNotice');
    notify.warning(directoryRefreshFailureNotice);
  }
  const api = root.dataset.api ?? 'resources-api.php';
  const csrf = (document.querySelector('meta[name=csrf-token]') as HTMLMetaElement | null)?.content ?? '';
  const tabManager = document.getElementById('resourcesTabManagerModal');
  const tabManagerBody = document.getElementById('resourcesTabManagerBody');
  const categoryManager = document.getElementById('resourcesCategoryManagerModal');
  const categoryManagerBody = document.getElementById('resourcesCategoryManagerBody');
  const statusManager = document.getElementById('resourcesStatusManagerModal');
  const statusManagerBody = document.getElementById('resourcesStatusManagerBody');
  const statusManagerError = document.getElementById('resourcesStatusManagerError');
  const statusTableWrap = document.getElementById('resourcesStatusTableWrap');
  const statusDeletePanel = document.getElementById('resourcesStatusDeletePanel');
  const statusDeleteQuestion = document.getElementById('resourcesStatusDeleteQuestion');
  const statusDeleteError = document.getElementById('resourcesStatusDeleteError');
  const statusDeleteCancel = document.getElementById('resourcesStatusDeleteCancel');
  const statusDeleteConfirm = document.getElementById('resourcesStatusDeleteConfirm') as HTMLButtonElement | null;
  const newStatusButton = document.getElementById('resourcesNewStatus');
  const itemModal = document.getElementById('resourcesItemModal');
  const itemTitle = document.getElementById('resourcesItemModalTitle');
  const itemId = document.getElementById('resourcesItemId') as HTMLInputElement | null;
  const itemTitleInput = document.getElementById('resourcesItemTitle') as HTMLInputElement | null;
  const itemCategory = document.getElementById('resourcesItemCategory') as HTMLSelectElement | null;
  const inventoryFields = document.getElementById('resourcesInventoryFields');
  const itemBrand = document.getElementById('resourcesItemBrand') as HTMLInputElement | null;
  const itemCatalog = document.getElementById('resourcesItemCatalog') as HTMLInputElement | null;
  const itemStatus = document.getElementById('resourcesItemStatus') as HTMLSelectElement | null;
  const itemNote = document.getElementById('resourcesItemNote') as HTMLTextAreaElement | null;
  const itemError = document.getElementById('resourcesItemError');
  const deleteModal = document.getElementById('resourcesItemDeleteModal');
  const deleteQuestion = document.getElementById('resourcesItemDeleteQuestion');
  const deleteError = document.getElementById('resourcesItemDeleteError');
  const deleteConfirm = document.getElementById('resourcesItemDeleteConfirm') as HTMLButtonElement | null;
  let itemToDelete: { id: number; title: string } | null = null;
  let pending = false;
  let tabEdit: { id: number | null; name_en: string; name_zh: string; icon: string; description: string } | null = null;
  let categoryEdit: { id: number | null; title: string; color: string } | null = null;
  let categoryDelete: ResourceCategory | null = null;
  let activeColorPickerClose: (() => void) | null = null;
  let activeIconPickerClose: (() => void) | null = null;
  let tabDelete: ResourceTab | null = null;
  let statusPending = false;
  let statusEditingRow: HTMLTableRowElement | null = null;
  let statusDeleteRow: HTMLTableRowElement | null = null;
  let statusUnavailable = false;

  const displayName = (tab: ResourceTab): string => {
    if (tab.display_name) return tab.display_name;
    if (data.locale.startsWith('zh') && tab.name_zh) return tab.name_zh;
    return tab.name_en || tab.name_zh || '';
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const request = async (action: string, payload: Record<string, unknown> = {}): Promise<any> => {
    const response = await fetch(api, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ action, ...payload }),
    });
    const result = await response.json().catch(() => ({ ok: false, error: 'Unexpected server response.' }));
    if (!response.ok || result.ok === false) {
      throw new Error(result.error || 'The Resources request failed.');
    }
    return result.data;
  };

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };

  const readableOn = (hex: string): string => {
    const linear = (channel: number): number => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    const r = linear(parseInt(hex.slice(0, 2), 16) / 255);
    const g = linear(parseInt(hex.slice(2, 4), 16) / 255);
    const b = linear(parseInt(hex.slice(4, 6), 16) / 255);
    return (0.2126 * r) + (0.7152 * g) + (0.0722 * b) > 0.179 ? '#1e1e1e' : '#ffffff';
  };

  const closeColorPicker = (): void => {
    activeColorPickerClose?.();
    activeColorPickerClose = null;
  };

  const colorPicker = (
    initial: string,
    onChange: (color: string) => void,
  ): { element: HTMLElement; value: () => string; close: () => void } => {
    let current = initial.replace('#', '').toLowerCase();
    const wrap = el('div', 'hub-resource-color-picker');
    const trigger = el('button', 'hub-classification-color-trigger') as HTMLButtonElement;
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'grid');
    trigger.setAttribute('aria-label', i18next.t('Color'));
    const swatch = el('span', 'hub-classification-color-trigger-swatch');
    trigger.append(swatch);
    wrap.append(trigger);
    let popover: HTMLElement | null = null;

    const paint = (): void => {
      wrap.style.setProperty('--bg', `#${current}`);
      swatch.style.setProperty('--bg', `#${current}`);
      popover?.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((button) => {
        const selected = button.dataset.color === current;
        button.classList.toggle('is-selected', selected);
        const check = button.querySelector<HTMLElement>('.hub-classification-color-check');
        if (check) {
          check.textContent = selected ? '✓' : '';
          check.style.color = readableOn(button.dataset.color ?? 'ffffff');
        }
      });
    };
    const close = (): void => {
      popover?.remove();
      popover = null;
      if (activeColorPickerClose === close) activeColorPickerClose = null;
    };
    const open = (): void => {
      closeColorPicker();
      popover = el('div', 'hub-classification-color-popover hub-resource-color-popover');
      const grid = el('div', 'hub-classification-color-grid');
      data.palette.forEach((color, index) => {
        const button = el('button', 'hub-classification-color-choice') as HTMLButtonElement;
        button.type = 'button';
        button.dataset.color = color;
        button.style.setProperty('--bg', `#${color}`);
        button.setAttribute('aria-label', `${Math.floor(index / 10) + 1}-${(index % 10) + 1}`);
        if (color === current) button.classList.add('is-selected');
        const check = el('span', 'hub-classification-color-check');
        check.textContent = color === current ? '✓' : '';
        check.style.color = readableOn(color);
        button.append(check);
        button.addEventListener('click', () => {
          current = color;
          paint();
          onChange(color);
          close();
          trigger.focus();
        });
        grid.append(button);
      });
      popover.append(grid);
      popover.style.position = 'fixed';
      popover.style.zIndex = '1080';
      const container = trigger.closest('.modal-content') ?? document.body;
      container.append(popover);
      popover.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
          trigger.focus();
          return;
        }
        const buttons = Array.from(popover!.querySelectorAll<HTMLButtonElement>('[data-color]'));
        const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
        let next: number;
        if (event.key === 'ArrowRight') next = Math.min(buttons.length - 1, currentIndex + 1);
        else if (event.key === 'ArrowLeft') next = Math.max(0, currentIndex - 1);
        else if (event.key === 'ArrowDown') next = Math.min(buttons.length - 1, currentIndex + 10);
        else if (event.key === 'ArrowUp') next = Math.max(0, currentIndex - 10);
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else return;
        event.preventDefault();
        buttons[next]?.focus();
      });
      const selected = popover.querySelector<HTMLButtonElement>('.is-selected') ?? popover.querySelector('button');
      window.setTimeout(() => selected?.focus(), 50);
      const rect = trigger.getBoundingClientRect();
      popover.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 308))}px`;
      const top = rect.bottom + 6;
      popover.style.top = `${top + popover.offsetHeight > window.innerHeight ? Math.max(8, rect.top - popover.offsetHeight - 6) : top}px`;
      activeColorPickerClose = close;
      paint();
    };
    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      if (popover) close(); else open();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!popover) return;
      const target = event.target as Node;
      if (!trigger.contains(target) && !popover.contains(target)) close();
    }, true);
    paint();
    return { element: wrap, value: () => current, close };
  };

  const closeIconPicker = (): void => {
    activeIconPickerClose?.();
    activeIconPickerClose = null;
  };

  const iconPicker = (
    initial: string,
    onChange: (icon: string) => void,
  ): { element: HTMLElement; value: () => string; close: () => void } => {
    let current = initial || 'boxes';
    const wrap = el('div', 'hub-resource-icon-picker');
    const trigger = el('button', 'hub-resource-icon-picker-trigger') as HTMLButtonElement;
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'grid');
    trigger.setAttribute('aria-label', i18next.t('Icon'));
    const triggerIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    triggerIcon.setAttribute('aria-hidden', 'true');
    triggerIcon.setAttribute('focusable', 'false');
    const triggerUse = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    triggerUse.setAttribute('href', `#hub-icon-${current}`);
    triggerIcon.append(triggerUse);
    const triggerChevron = el('span', 'hub-resource-icon-picker-chevron', '⌄');
    trigger.append(triggerIcon, triggerChevron);
    wrap.append(trigger);
    let popover: HTMLElement | null = null;

    const paint = (): void => {
      triggerUse.setAttribute('href', `#hub-icon-${current}`);
      trigger.title = current.replace(/-/g, ' ');
      popover?.querySelectorAll<HTMLButtonElement>('[data-icon]').forEach((button) => {
        button.classList.toggle('is-selected', button.dataset.icon === current);
        button.setAttribute('aria-selected', button.dataset.icon === current ? 'true' : 'false');
      });
    };
    const close = (): void => {
      popover?.remove();
      popover = null;
      trigger.setAttribute('aria-expanded', 'false');
      if (activeIconPickerClose === close) activeIconPickerClose = null;
    };
    const open = (): void => {
      closeColorPicker();
      closeIconPicker();
      popover = el('div', 'hub-resource-icon-popover');
      popover.setAttribute('role', 'grid');
      popover.setAttribute('aria-label', i18next.t('Choose an icon'));
      data.icons.forEach((icon) => {
        const button = el('button', 'hub-resource-icon-choice') as HTMLButtonElement;
        button.type = 'button';
        button.dataset.icon = icon;
        button.setAttribute('role', 'gridcell');
        button.setAttribute('aria-label', icon.replace(/-/g, ' '));
        button.title = icon.replace(/-/g, ' ');
        button.setAttribute('aria-selected', icon === current ? 'true' : 'false');
        if (icon === current) button.classList.add('is-selected');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', `#hub-icon-${icon}`);
        svg.append(use);
        button.append(svg);
        button.addEventListener('click', () => {
          current = icon;
          paint();
          onChange(icon);
          close();
          trigger.focus();
        });
        popover!.append(button);
      });
      popover.style.position = 'fixed';
      popover.style.zIndex = '1080';
      const container = trigger.closest('.modal-content') ?? document.body;
      container.append(popover);
      popover.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
          trigger.focus();
          return;
        }
        const buttons = Array.from(popover!.querySelectorAll<HTMLButtonElement>('[data-icon]'));
        const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
        let next: number;
        if (event.key === 'ArrowRight') next = Math.min(buttons.length - 1, currentIndex + 1);
        else if (event.key === 'ArrowLeft') next = Math.max(0, currentIndex - 1);
        else if (event.key === 'ArrowDown') next = Math.min(buttons.length - 1, currentIndex + 8);
        else if (event.key === 'ArrowUp') next = Math.max(0, currentIndex - 8);
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else return;
        event.preventDefault();
        buttons[next]?.focus();
      });
      const selected = popover.querySelector<HTMLButtonElement>('.is-selected') ?? popover.querySelector('button');
      window.setTimeout(() => selected?.focus(), 50);
      const rect = trigger.getBoundingClientRect();
      popover.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 372))}px`;
      const top = rect.bottom + 6;
      popover.style.top = `${top + popover.offsetHeight > window.innerHeight ? Math.max(8, rect.top - popover.offsetHeight - 6) : top}px`;
      trigger.setAttribute('aria-expanded', 'true');
      activeIconPickerClose = close;
      paint();
    };
    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      if (popover) close(); else open();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!popover) return;
      const target = event.target as Node;
      if (!trigger.contains(target) && !popover.contains(target)) close();
    }, true);
    paint();
    return { element: wrap, value: () => current, close };
  };

  const updateTabNav = (): void => {
    const nav = document.querySelector<HTMLElement>('.hub-resource-tabs');
    if (!nav) return;
    const byId = new Map(data.tabs.map(tab => [String(tab.id), tab]));
    data.tabs.forEach((tab) => {
      const link = nav.querySelector<HTMLAnchorElement>(`[data-tab-id="${tab.id}"]`);
      if (link) {
        const label = link.querySelector('.hub-workspace-tab-label');
        if (label) label.textContent = displayName(tab);
        const use = link.querySelector('use');
        use?.setAttribute('href', `#hub-icon-${tab.icon}`);
        nav.append(link);
      }
    });
    byId.forEach((tab) => {
      if (!nav.querySelector(`[data-tab-id="${tab.id}"]`)) {
        const link = document.createElement('a');
        link.href = `?tab=${tab.id}`;
        link.dataset.tabId = String(tab.id);
        link.className = 'hub-workspace-tab';
        link.innerHTML = `<svg class='hub-workspace-tab-icon' aria-hidden='true' focusable='false'><use href='#hub-icon-${tab.icon}'></use></svg><span class='hub-workspace-tab-label'></span>`;
        link.querySelector('span')!.textContent = displayName(tab);
        nav.append(link);
      }
    });
  };

  const renderTabManager = (): void => {
    if (!tabManagerBody) return;
    closeIconPicker();
    tabManagerBody.replaceChildren();
    if (tabDelete) {
      const panel = el('div', 'hub-resource-confirm');
      panel.append(el('p', 'hub-resource-confirm-question', `${i18next.t('Delete')} “${displayName(tabDelete)}”?`));
      panel.append(el('p', 'hub-resource-muted', i18next.t('This deletes the Tab definition from the workspace. It is rejected if any Items or Categories remain.')));
      const label = el('label', '', i18next.t('Type the exact Tab name to confirm deletion.'));
      label.setAttribute('for', 'resourceTabDeleteConfirmation');
      const input = el('input', 'form-control') as HTMLInputElement;
      input.id = 'resourceTabDeleteConfirmation';
      input.type = 'text';
      input.autocomplete = 'off';
      input.placeholder = displayName(tabDelete);
      input.setAttribute('aria-label', i18next.t('Type the exact Tab name to confirm deletion.'));
      const error = el('p', 'text-danger mt-2', '');
      error.hidden = true;
      error.dataset.resourceError = 'true';
      const actions = el('div', 'hub-resource-manager-actions hub-classification-delete-actions');
      const cancel = el('button', 'btn btn-ghost', i18next.t('Cancel')) as HTMLButtonElement;
      cancel.type = 'button'; cancel.dataset.resourceAction = 'tab-delete-cancel';
      const confirm = el('button', 'btn wzh-classification-delete-submit', i18next.t('Delete')) as HTMLButtonElement;
      confirm.type = 'button'; confirm.dataset.resourceAction = 'tab-delete-confirm'; confirm.disabled = true;
      input.addEventListener('input', () => { confirm.disabled = input.value !== displayName(tabDelete!); });
      actions.append(cancel, confirm);
      panel.append(label, input, error, actions);
      tabManagerBody.append(panel);
      requestAnimationFrame(() => input.focus());
      return;
    }
    if (tabEdit) {
      const form = el('div', 'hub-resource-manager-form');
      form.innerHTML = `
        <label for='resourceTabNameEn'>${i18next.t('English name')}</label>
        <input id='resourceTabNameEn' class='form-control' type='text' value='${escapeAttr(tabEdit.name_en)}'>
        <label for='resourceTabNameZh' class='mt-2'>${i18next.t('中文名称')}</label>
        <input id='resourceTabNameZh' class='form-control' type='text' value='${escapeAttr(tabEdit.name_zh)}'>
        <label class='mt-2'>${i18next.t('Icon')}</label>
        <div data-resource-icon-slot></div>
        <label for='resourceTabDescription' class='mt-2'>${i18next.t('Description')}</label>
        <textarea id='resourceTabDescription' class='form-control' rows='2'>${escapeHtml(tabEdit.description)}</textarea>
        <p class='text-danger mt-2' data-resource-error hidden></p>
        <div class='hub-resource-manager-actions'>
          <button type='button' class='btn btn-ghost' data-resource-action='tab-cancel'>${i18next.t('Cancel')}</button>
          <button type='button' class='btn btn-primary hub-primary-action' data-resource-action='tab-save'>${i18next.t('Save')}</button>
        </div>`;
      const iconControl = iconPicker(tabEdit.icon, (icon) => { if (tabEdit) tabEdit.icon = icon; });
      form.querySelector('[data-resource-icon-slot]')?.append(iconControl.element);
      tabManagerBody.append(form);
      return;
    }
    if (data.canManageTabs) {
      const create = el('button', 'btn btn-primary btn-sm mb-3 hub-primary-action', i18next.t('New Tab'));
      create.type = 'button';
      create.dataset.resourceAction = 'tab-create';
      tabManagerBody.append(create);
    }
    const list = el('div', 'hub-resource-manager-list');
    data.tabs.forEach((tab, index) => {
      const isSystem = Boolean(tab.is_system || tab.system_key);
      const previousIsSystem = index > 0 && Boolean(data.tabs[index - 1].is_system || data.tabs[index - 1].system_key);
      const row = el('div', `hub-resource-manager-row${isSystem ? ' is-system' : ''}`);
      const icon = el('span', 'hub-resource-manager-icon');
      icon.innerHTML = `<svg aria-hidden='true' focusable='false'><use href='#hub-icon-${tab.icon}'></use></svg>`;
      const label = el('div', 'hub-resource-manager-label');
      label.append(el('strong', '', displayName(tab)));
      if (isSystem) label.append(el('span', 'hub-resource-system-label', i18next.t('System')));
      if (isSystem && tab.is_inventory) {
        label.append(el('span', 'hub-resource-muted', i18next.t('Laboratory supplies and availability')));
      } else if (tab.description) {
        label.append(el('span', 'hub-resource-muted', tab.description));
      }
      const actions = el('div', 'hub-resource-manager-actions');
      const up = el('button', 'btn btn-ghost btn-sm', '') as HTMLButtonElement;
      up.type = 'button';
      up.innerHTML = '<svg class="hub-classification-action-icon" aria-hidden="true" focusable="false"><use href="#hub-icon-arrow-up"></use></svg>';
      up.setAttribute('aria-label', i18next.t('Move up'));
      up.disabled = index === 0 || isSystem || previousIsSystem || pending;
      up.dataset.resourceAction = 'tab-up';
      up.dataset.tabId = String(tab.id);
      const down = el('button', 'btn btn-ghost btn-sm', '') as HTMLButtonElement;
      down.type = 'button';
      down.innerHTML = '<svg class="hub-classification-action-icon" aria-hidden="true" focusable="false"><use href="#hub-icon-arrow-down"></use></svg>';
      down.setAttribute('aria-label', i18next.t('Move down'));
      down.disabled = index === data.tabs.length - 1 || isSystem || pending;
      down.dataset.resourceAction = 'tab-down';
      down.dataset.tabId = String(tab.id);
      if (!isSystem) actions.append(up, down);
      if (data.canManageTabs && !isSystem) {
        const edit = el('button', 'btn btn-ghost btn-sm', i18next.t('Edit')) as HTMLButtonElement;
        edit.type = 'button';
        edit.dataset.resourceAction = 'tab-edit';
        edit.dataset.tabId = String(tab.id);
        const remove = el('button', 'btn btn-ghost btn-sm', i18next.t('Delete')) as HTMLButtonElement;
        remove.type = 'button';
        remove.dataset.resourceAction = 'tab-delete';
        remove.dataset.tabId = String(tab.id);
        remove.dataset.tabName = displayName(tab);
        actions.append(edit, remove);
      }
      row.append(icon, label, actions);
      list.append(row);
    });
    tabManagerBody.append(list);
    const reset = el('button', 'btn btn-ghost btn-sm mt-3', i18next.t('Reset order')) as HTMLButtonElement;
    reset.type = 'button';
    reset.dataset.resourceAction = 'tab-reset';
    tabManagerBody.append(reset);
    if (!data.canManageTabs) {
      tabManagerBody.append(el('p', 'hub-resource-muted mt-3', i18next.t('Only a Team Admin can create or edit Tab definitions.')));
    }
  };

  const updateActiveTabChrome = (): void => {
    const button = document.getElementById('resourcesManageCategories');
    const active = data.tabs.find(tab => tab.id === data.activeTabId);
    if (!button || !active) return;
    const separator = data.locale.startsWith('zh') ? '' : ' ';
    button.textContent = `${i18next.t('Manage')}${separator}${displayName(active)}${separator}${i18next.t('Categories')}`;
  };

  const saveTab = async (): Promise<void> => {
    if (!tabEdit || pending) return;
    const en = (document.getElementById('resourceTabNameEn') as HTMLInputElement).value.trim();
    const zh = (document.getElementById('resourceTabNameZh') as HTMLInputElement).value.trim();
    const icon = tabEdit.icon;
    const description = (document.getElementById('resourceTabDescription') as HTMLTextAreaElement).value.trim();
    const error = tabManagerBody?.querySelector<HTMLElement>('[data-resource-error]');
    if (!en && !zh) {
      if (error) { error.textContent = i18next.t('A Tab name is required.'); error.hidden = false; }
      return;
    }
    closeIconPicker();
    pending = true;
    let committed = false;
    try {
      if (tabEdit.id === null) {
        const created = await request('tab_create', { name_en: en || null, name_zh: zh || null, icon, description: description || null });
        data.tabs.push(created);
        if (!document.querySelector('.hub-resource-tabs')) {
          window.location.reload();
          return;
        }
      } else {
        const updated = await request('tab_update', { id: tabEdit.id, name_en: en || null, name_zh: zh || null, icon, description: description || null });
        data.tabs = data.tabs.map(tab => tab.id === updated.id ? updated : tab);
      }
      committed = true;
      tabEdit = null;
      pending = false;
      updateTabNav();
      updateActiveTabChrome();
      renderTabManager();
    } catch (errorObject) {
      pending = false;
      if (committed) {
        window.location.reload();
        return;
      }
      if (error) { error.textContent = errorObject instanceof Error ? errorObject.message : String(errorObject); error.hidden = false; }
    }
  };

  const categoryDisplayRow = (category: ResourceCategory): HTMLTableRowElement => {
    const row = el('tr');
    row.dataset.categoryId = String(category.id);
    const name = el('td', '', category.title);
    const color = el('td');
    const swatch = el('span', 'hub-classification-swatch');
    swatch.style.setProperty('--bg', `#${category.color}`);
    color.append(swatch);
    const preview = el('td', 'hub-classification-preview');
    const chip = el('span', 'hub-category-chip', category.title);
    chip.style.setProperty('--bg', `#${category.color}`);
    preview.append(chip);
    const actions = el('td', 'text-right hub-classification-actions');
    if (data.canManageCategories) {
      const edit = el('button', 'btn hub-classification-edit', '') as HTMLButtonElement;
      edit.type = 'button'; edit.dataset.resourceAction = 'category-edit'; edit.dataset.categoryId = String(category.id);
      edit.setAttribute('aria-label', i18next.t('Edit'));
      edit.innerHTML = '<svg class="hub-classification-action-icon" aria-hidden="true" focusable="false"><use href="#hub-icon-pencil"></use></svg>';
      const remove = el('button', 'btn hub-classification-delete', '') as HTMLButtonElement;
      remove.type = 'button'; remove.dataset.resourceAction = 'category-delete'; remove.dataset.categoryId = String(category.id);
      remove.setAttribute('aria-label', i18next.t('Delete'));
      remove.innerHTML = '<svg class="hub-classification-action-icon is-danger" aria-hidden="true" focusable="false"><use href="#hub-icon-trash-2"></use></svg>';
      actions.append(edit, remove);
    }
    row.append(name, color, preview, actions);
    return row;
  };

  const categoryEditorRow = (category: ResourceCategory | null): HTMLTableRowElement => {
    const row = el('tr', 'is-editing');
    if (category) row.dataset.categoryId = String(category.id);
    else row.dataset.draft = '1';
    const name = el('td', 'hub-classification-name');
    const input = el('input', 'form-control form-control-sm') as HTMLInputElement;
    input.id = 'resourceCategoryTitle';
    input.type = 'text';
    input.required = true;
    input.value = category?.title ?? '';
    input.placeholder = i18next.t('Category name');
    input.setAttribute('aria-label', i18next.t('Category name'));
    name.append(input);
    const color = el('td');
    const preview = el('td', 'hub-classification-preview');
    const chip = el('span', 'hub-category-chip');
    preview.append(chip);
    const paint = (): void => {
      if (!categoryEdit) return;
      chip.textContent = input.value.trim() || i18next.t('Preview');
      chip.style.setProperty('--bg', `#${categoryEdit.color}`);
    };
    const picker = colorPicker(category?.color ?? (data.palette.includes('5689c3') ? '5689c3' : data.palette[0]), (value) => {
      if (categoryEdit) categoryEdit.color = value;
      paint();
    });
    color.append(picker.element);
    input.addEventListener('input', () => {
      if (categoryEdit) categoryEdit.title = input.value;
      paint();
    });
    const actions = el('td', 'text-right hub-classification-actions');
    const save = el('button', 'btn btn-primary btn-sm wzh-classification-save hub-primary-action', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    save.dataset.resourceAction = 'category-save';
    const cancel = el('button', 'btn btn-ghost btn-sm wzh-classification-cancel', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    cancel.dataset.resourceAction = 'category-cancel';
    actions.append(save, cancel);
    row.append(name, color, preview, actions);
    paint();
    requestAnimationFrame(() => input.focus());
    return row;
  };

  const renderCategoryManager = (): void => {
    if (!categoryManagerBody) return;
    closeColorPicker();
    categoryManagerBody.replaceChildren();
    if (categoryDelete) {
      const panel = el('div', 'hub-resource-confirm');
      panel.append(el('p', 'hub-resource-confirm-question', `${i18next.t('Delete')} “${categoryDelete.title}”?`));
      panel.append(el('p', 'hub-resource-muted', i18next.t('Items using this Category become Uncategorized. The Items, content and files are preserved.')));
      const error = el('p', 'text-danger mt-2', '');
      error.hidden = true;
      error.dataset.resourceError = 'true';
      panel.append(error);
      const actions = el('div', 'hub-resource-manager-actions hub-classification-delete-actions');
      const cancel = el('button', 'btn btn-ghost', i18next.t('Cancel')) as HTMLButtonElement;
      cancel.type = 'button'; cancel.dataset.resourceAction = 'category-delete-cancel';
      const confirm = el('button', 'btn wzh-classification-delete-submit', i18next.t('Delete')) as HTMLButtonElement;
      confirm.type = 'button'; confirm.dataset.resourceAction = 'category-delete-confirm'; confirm.disabled = pending;
      actions.append(cancel, confirm);
      panel.append(actions);
      categoryManagerBody.append(panel);
      return;
    }
    if (data.canManageCategories && !categoryEdit) {
      const create = el('button', 'btn btn-primary btn-sm mb-3 hub-primary-action', i18next.t('New Category')) as HTMLButtonElement;
      create.type = 'button'; create.dataset.resourceAction = 'category-create';
      categoryManagerBody.append(create);
    }
    const table = el('table', 'table hub-classification-table hub-resource-category-table');
    table.innerHTML = `<thead><tr><th>${i18next.t('Name')}</th><th>${i18next.t('Color')}</th><th>${i18next.t('Preview')}</th><th class='text-right'>${i18next.t('Actions')}</th></tr></thead><tbody></tbody>`;
    const body = table.querySelector('tbody')!;
    data.categories.forEach((category) => {
      if (categoryEdit && categoryEdit.id === category.id) body.append(categoryEditorRow(category));
      else body.append(categoryDisplayRow(category));
    });
    if (categoryEdit && categoryEdit.id === null) body.append(categoryEditorRow(null));
    if (body.children.length === 0) {
      const empty = el('tr');
      const cell = el('td', 'hub-resource-empty-table', i18next.t('No Categories in this Tab yet.'));
      cell.colSpan = 4;
      empty.append(cell);
      body.append(empty);
    }
    categoryManagerBody.append(table);
    const error = el('p', 'text-danger mt-2', '');
    error.hidden = true;
    error.dataset.resourceError = 'true';
    categoryManagerBody.append(error);
  };

  const syncItemCategorySelect = (): void => {
    const select = document.getElementById('resourcesItemCategory') as HTMLSelectElement | null;
    if (!select) return;
    const current = select.value;
    select.replaceChildren(new Option(i18next.t('Uncategorized'), ''));
    data.categories.forEach(category => select.append(new Option(category.title, String(category.id))));
    select.value = data.categories.some(category => String(category.id) === current) ? current : '';
  };

  const directoryRefreshFailureKey = 'resourcesDirectoryRefreshFailureNotice';

  const recoverCommittedDirectoryFailure = (target: URL): void => {
    window.sessionStorage.setItem(
      directoryRefreshFailureKey,
      i18next.t('The Category was saved, but the directory could not refresh. The page will reload to reconcile it.'),
    );
    window.location.replace(target.href);
  };

  // Replace the server-rendered directory fragment under the resulting query.
  // This keeps search/sort/filter results authoritative without rebuilding the
  // table in TypeScript or closing the Category Manager.
  const refreshDirectory = async (target: URL): Promise<void> => {
    const response = await fetch(target.href, {
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!response.ok) throw new Error(`Could not refresh the directory (${response.status}).`);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const freshDirectory = doc.getElementById('resourcesDirectory');
    const freshDataNode = doc.getElementById('resourcesData');
    if (!freshDirectory || !freshDataNode) throw new Error('The directory refresh did not return the expected content.');
    const freshData = JSON.parse(freshDataNode.textContent ?? '{}') as ResourceData;
    data.categories = freshData.categories;
    const currentDirectory = document.getElementById('resourcesDirectory');
    if (!currentDirectory) throw new Error('The current directory is unavailable.');
    currentDirectory.replaceWith(freshDirectory);
    window.history.replaceState(null, '', target.href);
    syncItemCategorySelect();
    relativeMoment();
  };

  const saveCategory = async (): Promise<void> => {
    if (!categoryEdit || data.activeTabId === null || pending) return;
    const title = (document.getElementById('resourceCategoryTitle') as HTMLInputElement).value.trim();
    const error = categoryManagerBody?.querySelector<HTMLElement>('[data-resource-error]');
    if (!title) {
      if (error) { error.textContent = i18next.t('A Category name is required.'); error.hidden = false; }
      return;
    }
    closeColorPicker();
    pending = true;
    let committed = false;
    try {
      if (categoryEdit.id === null) {
        const created = await request('category_create', { tab_id: data.activeTabId, title, color: categoryEdit.color });
        data.categories.push(created);
      } else {
        const updated = await request('category_update', { id: categoryEdit.id, title, color: categoryEdit.color });
        data.categories = data.categories.map(category => category.id === updated.id ? updated : category);
      }
      committed = true;
      await refreshDirectory(new URL(window.location.href));
      categoryEdit = null;
      pending = false;
      renderCategoryManager();
    } catch (errorObject) {
      pending = false;
      if (committed) {
        recoverCommittedDirectoryFailure(new URL(window.location.href));
        return;
      }
      if (error) { error.textContent = errorObject instanceof Error ? errorObject.message : String(errorObject); error.hidden = false; }
    }
  };

  const showStatusError = (message: string): void => {
    if (!statusManagerError) return;
    statusManagerError.textContent = message;
    statusManagerError.hidden = false;
  };

  const reconcileStatusList = (): void => {
    statusUnavailable = false;
    if (statusTableWrap) statusTableWrap.hidden = false;
    if (newStatusButton) newStatusButton.hidden = false;
    if (statusDeletePanel) statusDeletePanel.hidden = true;
    if (statusManagerError) {
      statusManagerError.hidden = true;
      statusManagerError.textContent = '';
    }
  };

  const invalidateStatusList = (message: string): void => {
    statusUnavailable = true;
    statusEditingRow = null;
    statusDeleteRow = null;
    if (statusTableWrap) statusTableWrap.hidden = true;
    if (newStatusButton) newStatusButton.hidden = true;
    if (statusDeletePanel) statusDeletePanel.hidden = true;
    showStatusError(message);
  };

  const statusPreview = (title: string, color: string): HTMLElement => {
    const wrap = el('span', 'hub-status-indicator');
    wrap.style.setProperty('--bg', `#${color}`);
    wrap.append(el('span', 'hub-status-dot'), document.createTextNode(title));
    return wrap;
  };

  const statusActionButton = (action: string, row: InventoryStatusRow, icon: string): HTMLButtonElement => {
    const button = el('button', 'btn btn-ghost btn-sm hub-classification-' + (action === 'status-delete' ? 'delete' : 'edit')) as HTMLButtonElement;
    button.type = 'button';
    button.dataset.resourceAction = action;
    button.setAttribute('aria-label', `${i18next.t(action === 'status-delete' ? 'Delete' : 'Edit')} ${row.display_title}`);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('hub-classification-action-icon');
    if (action === 'status-delete') svg.classList.add('is-danger');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#hub-icon-${icon}`);
    svg.append(use);
    button.append(svg);
    return button;
  };

  const syncStatusOptions = (rows: InventoryStatusRow[]): void => {
    data.statuses = Object.fromEntries(rows.map(row => [row.status_key, { label: row.display_title, color: row.color }]));
    const selects: Array<HTMLSelectElement | null> = [
      document.getElementById('resourcesItemStatus') as HTMLSelectElement | null,
      document.querySelector<HTMLSelectElement>('select[name="status"]'),
    ];
    selects.forEach((select) => {
      if (!select) return;
      const current = select.value;
      const first = select.options.length > 0 ? select.options[0].value : '';
      select.replaceChildren();
      if (first === '') select.append(new Option(i18next.t('All statuses'), ''));
      rows.forEach((row) => select.append(new Option(row.display_title, row.status_key)));
      select.value = current;
    });
  };

  const syncStatusDirectory = (): void => {
    document.querySelectorAll<HTMLElement>('tr[data-item-id]').forEach((row) => {
      const key = row.dataset.itemStatus ?? '';
      const status = data.statuses[key];
      const indicator = row.querySelector<HTMLElement>('td .hub-status-indicator');
      if (!status || !indicator) return;
      indicator.replaceWith(statusPreview(status.label, status.color));
    });
  };

  const refreshStatusRows = async (): Promise<void> => {
    const rows = await request('status_list') as InventoryStatusRow[];
    if (!statusManagerBody) return;
    statusManagerBody.replaceChildren();
    rows.forEach((status) => {
      const row = el('tr') as HTMLTableRowElement;
      row.dataset.statusId = String(status.id);
      row.dataset.title = status.display_title;
      row.dataset.color = status.color;
      row.dataset.system = status.is_system ? '1' : '0';
      row.dataset.canEdit = status.can_edit ? '1' : '0';
      row.dataset.canDelete = status.can_delete ? '1' : '0';
      const nameCell = el('td', 'hub-classification-name');
      nameCell.append(el('span', 'hub-classification-name-text', status.display_title));
      if (status.is_system) nameCell.append(el('span', 'hub-classification-system', i18next.t('System')));
      const colorCell = el('td');
      const swatch = el('span', 'hub-classification-swatch');
      swatch.style.setProperty('--bg', `#${status.color}`);
      swatch.setAttribute('aria-hidden', 'true');
      colorCell.append(swatch);
      const previewCell = el('td', 'hub-classification-preview');
      previewCell.append(statusPreview(status.display_title, status.color));
      const visibilityCell = el('td', 'hub-classification-visibility', i18next.t('Lab'));
      const actionsCell = el('td', 'text-right hub-classification-actions');
      if (status.can_edit) actionsCell.append(statusActionButton('status-edit', status, 'pencil'));
      if (status.can_delete) actionsCell.append(statusActionButton('status-delete', status, 'trash-2'));
      row.append(nameCell, colorCell, previewCell, visibilityCell, actionsCell);
      statusManagerBody.append(row);
    });
    syncStatusOptions(rows);
    syncStatusDirectory();
    reconcileStatusList();
  };

  const setStatusDeleting = (active: boolean): void => {
    if (statusTableWrap) statusTableWrap.hidden = active;
    if (newStatusButton) newStatusButton.hidden = active;
    if (statusDeletePanel) statusDeletePanel.hidden = !active;
  };

  const closeStatusDelete = (): void => {
    if (statusPending) return;
    statusDeleteRow = null;
    setStatusDeleting(false);
    if (statusDeleteError) statusDeleteError.hidden = true;
  };

  const openStatusDelete = (row: HTMLTableRowElement): void => {
    if (statusPending || statusUnavailable || statusEditingRow || row.dataset.canDelete !== '1') return;
    statusDeleteRow = row;
    if (statusDeleteQuestion) statusDeleteQuestion.textContent = `${i18next.t('Delete')} “${row.dataset.title ?? ''}”?`;
    if (statusDeleteError) statusDeleteError.hidden = true;
    setStatusDeleting(true);
    statusDeleteCancel?.focus();
  };

  const editStatusRow = (row: HTMLTableRowElement): void => {
    if (statusPending || statusUnavailable || statusEditingRow || statusDeleteRow) return;
    const id = Number(row.dataset.statusId ?? 0);
    const isDraft = !id;
    const original = isDraft ? '' : row.innerHTML;
    const originalTitle = row.dataset.title ?? '';
    const initialColor = (row.dataset.color ?? (data.palette.includes('5689c3') ? '5689c3' : data.palette[0])).replace('#', '');
    const system = row.dataset.system === '1';
    const cells = Array.from(row.children) as HTMLElement[];
    if (cells.length < 5) return;
    const nameCell = cells[0];
    const colorCell = cells[1];
    const previewCell = cells[2];
    const visibilityCell = cells[3];
    const actionsCell = cells[4];
    const nameInput = el('input', 'form-control form-control-sm') as HTMLInputElement;
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.value = isDraft ? '' : originalTitle;
    nameInput.disabled = system;
    nameInput.setAttribute('aria-label', i18next.t('Status name'));
    nameCell.replaceChildren(nameInput);
    visibilityCell.textContent = i18next.t('Lab');
    const colorControl = colorPicker(initialColor, () => {
      previewCell.replaceChildren(statusPreview(nameInput.value.trim() || i18next.t('Status'), colorControl.value()));
    });
    colorCell.replaceChildren(colorControl.element);
    previewCell.replaceChildren(statusPreview(nameInput.value.trim() || i18next.t('Status'), colorControl.value()));
    actionsCell.replaceChildren();
    const save = el('button', 'btn btn-primary btn-sm wzh-classification-save', i18next.t('Save')) as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'btn btn-ghost btn-sm wzh-classification-cancel', i18next.t('Cancel')) as HTMLButtonElement;
    cancel.type = 'button';
    nameInput.addEventListener('input', () => {
      previewCell.replaceChildren(statusPreview(nameInput.value.trim() || i18next.t('Status'), colorControl.value()));
    });
    const reset = (): void => {
      closeColorPicker();
      if (isDraft) row.remove(); else row.innerHTML = original;
      if (statusEditingRow === row) statusEditingRow = null;
    };
    cancel.addEventListener('click', () => {
      if (statusPending) return;
      reset();
    });
    save.addEventListener('click', async () => {
      if (statusPending) return;
      const title = nameInput.value.trim();
      if (!title) {
        showStatusError(i18next.t('A status name is required.'));
        nameInput.focus();
        return;
      }
      statusPending = true;
      let committed = false;
      save.disabled = true;
      cancel.disabled = true;
      nameInput.disabled = true;
      colorControl.close();
      if (statusManagerError) statusManagerError.hidden = true;
      try {
        if (isDraft) {
          await request('status_create', { title, color: colorControl.value() });
        } else {
          await request('status_update', { id, title, color: colorControl.value() });
        }
        committed = true;
        await refreshStatusRows();
        statusPending = false;
        statusEditingRow = null;
        if (statusManagerError) statusManagerError.hidden = true;
      } catch (error) {
        statusPending = false;
        if (committed) {
          // The mutation is already committed. Do not allow the same Save to
          // submit it again; hide every stale mutation entry until reopen.
          save.disabled = true;
          cancel.disabled = true;
          nameInput.disabled = true;
          invalidateStatusList(i18next.t('The change was saved, but the Status list could not refresh. Close and reopen the manager to reload it.'));
        } else {
          save.disabled = false;
          cancel.disabled = false;
          nameInput.disabled = system;
          showStatusError(error instanceof Error ? error.message : String(error));
        }
      }
    });
    actionsCell.append(save, cancel);
    statusEditingRow = row;
    nameInput.focus();
  };

  const createStatusDraft = (): void => {
    if (statusPending || statusUnavailable || statusEditingRow || statusDeleteRow || !statusManagerBody) return;
    const row = el('tr') as HTMLTableRowElement;
    row.dataset.canEdit = '1';
    row.dataset.canDelete = '0';
    row.dataset.color = data.palette.includes('5689c3') ? '5689c3' : data.palette[0];
    row.append(
      el('td', 'hub-classification-name'),
      el('td'),
      el('td', 'hub-classification-preview'),
      el('td', 'hub-classification-visibility', i18next.t('Lab')),
      el('td', 'text-right hub-classification-actions'),
    );
    statusManagerBody.append(row);
    editStatusRow(row);
  };

  const handleResourceClick = async (event: Event): Promise<void> => {
    const target = event.target as HTMLElement;
    const actionElement = target.closest<HTMLElement>('[data-action], [data-resource-action]');
    if (!actionElement) return;
    const action = actionElement.dataset.action ?? actionElement.dataset.resourceAction ?? '';
    if (action === 'status-edit') {
      const row = actionElement.closest<HTMLTableRowElement>('tr[data-status-id]');
      if (row && row.dataset.canEdit === '1') editStatusRow(row);
      return;
    }
    if (action === 'status-delete') {
      const row = actionElement.closest<HTMLTableRowElement>('tr[data-status-id]');
      if (row) openStatusDelete(row);
      return;
    }
    if (action === 'status-delete-cancel') {
      closeStatusDelete();
      return;
    }
    if (action === 'status-delete-confirm') {
      if (!statusDeleteRow || statusPending || statusUnavailable || !statusDeleteConfirm) return;
      statusPending = true;
      statusDeleteConfirm.disabled = true;
      if (statusDeleteError) statusDeleteError.hidden = true;
      let committed = false;
      try {
        await request('status_delete', { id: Number(statusDeleteRow.dataset.statusId) });
        committed = true;
        statusDeleteRow = null;
        setStatusDeleting(false);
        await refreshStatusRows();
        statusPending = false;
        statusDeleteConfirm.disabled = false;
      } catch (error) {
        statusPending = false;
        statusDeleteConfirm.disabled = false;
        if (committed) {
          invalidateStatusList(i18next.t('The change was saved, but the Status list could not refresh. Close and reopen the manager to reload it.'));
        } else if (statusDeleteError) {
          statusDeleteError.textContent = error instanceof Error ? error.message : String(error);
          statusDeleteError.hidden = false;
        }
      }
      return;
    }
    if (action === 'resources-open-item' || action === 'resources-edit-item') {
      if (!data.canCreateItems) return;
      const row = actionElement.closest<HTMLElement>('tr[data-item-id]');
      if (!row) return;
      if (itemId) itemId.value = row.dataset.itemId ?? '';
      if (itemTitleInput) itemTitleInput.value = row.dataset.itemTitle ?? '';
      if (itemCategory) itemCategory.value = row.dataset.itemCategory ?? '';
      if (inventoryFields) inventoryFields.hidden = !data.isInventory;
      if (itemBrand) itemBrand.value = row.dataset.itemBrand ?? '';
      if (itemCatalog) itemCatalog.value = row.dataset.itemCatalog ?? '';
      if (itemStatus) itemStatus.value = row.dataset.itemStatus || Object.keys(data.statuses)[0] || 'available';
      if (itemNote) itemNote.value = row.dataset.itemNote ?? '';
      if (itemTitle) itemTitle.textContent = i18next.t('Edit Item');
      if (itemError) itemError.hidden = true;
      $(itemModal!).modal('show');
      return;
    }
    if (action === 'resources-restore-item') {
      if (!data.canDeleteItems) return;
      const row = actionElement.closest<HTMLElement>('tr[data-item-id]');
      if (!row) return;
      try {
        await request('item_restore', { id: Number(row.dataset.itemId) });
        window.location.reload();
      } catch (error) {
        notify.error(error instanceof Error ? error.message : String(error));
      }
      return;
    }
    if (action === 'resources-delete-item') {
      if (!data.canDeleteItems) return;
      const row = actionElement.closest<HTMLElement>('tr[data-item-id]');
      if (!row) return;
      itemToDelete = { id: Number(row.dataset.itemId), title: row.dataset.itemTitle ?? '' };
      if (deleteQuestion) deleteQuestion.textContent = `${i18next.t('Delete')} “${itemToDelete.title}”?`;
      if (deleteError) deleteError.hidden = true;
      $(deleteModal!).modal('show');
      return;
    }
    if (action === 'resources-open-tab-manager') {
      tabEdit = null;
      tabDelete = null;
      renderTabManager();
      $(tabManager!).modal('show');
      return;
    }
    if (action === 'tab-create' && data.canManageTabs) {
      if (tabEdit || tabDelete || pending) return;
      tabDelete = null;
      tabEdit = { id: null, name_en: '', name_zh: '', icon: 'boxes', description: '' };
      renderTabManager();
      return;
    }
    if (action === 'tab-edit' && data.canManageTabs) {
      if (tabEdit || tabDelete || pending) return;
      const tab = data.tabs.find(item => String(item.id) === actionElement.dataset.tabId);
      if (!tab || tab.is_system || tab.system_key) return;
      tabDelete = null;
      tabEdit = { id: tab.id, name_en: tab.name_en ?? '', name_zh: tab.name_zh ?? '', icon: tab.icon, description: tab.description ?? '' };
      renderTabManager();
      return;
    }
    if (action === 'tab-cancel') { closeIconPicker(); tabEdit = null; renderTabManager(); return; }
    if (action === 'tab-save') { await saveTab(); return; }
    if (action === 'tab-delete' && data.canManageTabs) {
      if (tabEdit || tabDelete || pending) return;
      const tab = data.tabs.find(item => String(item.id) === actionElement.dataset.tabId);
      if (!tab || tab.is_system || tab.system_key) return;
      tabEdit = null;
      tabDelete = tab;
      renderTabManager();
      return;
    }
    if (action === 'tab-delete-cancel') { tabDelete = null; renderTabManager(); return; }
    if (action === 'tab-delete-confirm') {
      if (!tabDelete || pending || tabEdit) return;
      const input = document.getElementById('resourceTabDeleteConfirmation') as HTMLInputElement | null;
      const error = tabManagerBody?.querySelector<HTMLElement>('[data-resource-error]');
      const confirmation = input?.value ?? '';
      if (confirmation !== displayName(tabDelete)) {
        if (error) { error.textContent = i18next.t('Type the exact Tab name to confirm deletion.'); error.hidden = false; }
        return;
      }
      pending = true;
      const button = tabManagerBody?.querySelector<HTMLButtonElement>('[data-resource-action="tab-delete-confirm"]');
      if (button) button.disabled = true;
      try {
        await request('tab_delete', { id: tabDelete.id, confirmation });
        window.location.href = 'resources.php';
      } catch (errorObject) {
        pending = false;
        if (button) button.disabled = false;
        if (error) { error.textContent = errorObject instanceof Error ? errorObject.message : String(errorObject); error.hidden = false; }
      }
      return;
    }
    if ((action === 'tab-up' || action === 'tab-down') && data.activeTabId !== null) {
      if (pending || tabEdit || tabDelete) return;
      const currentIndex = data.tabs.findIndex(tab => String(tab.id) === actionElement.dataset.tabId);
      const direction = action === 'tab-up' ? -1 : 1;
      const swapIndex = currentIndex + direction;
      if (currentIndex < 0 || swapIndex < 0 || swapIndex >= data.tabs.length) return;
      const ids = data.tabs.map(tab => tab.id);
      [ids[currentIndex], ids[swapIndex]] = [ids[swapIndex], ids[currentIndex]];
      pending = true;
      try {
        const result = await request('tab_order', { ids });
        data.tabs = result.tabs;
        pending = false;
        renderTabManager();
        updateTabNav();
      } catch (error) {
        pending = false;
        notify.error(error instanceof Error ? error.message : String(error));
      }
      return;
    }
    if (action === 'tab-reset') {
      if (pending || tabEdit || tabDelete) return;
      pending = true;
      try {
        const result = await request('tab_reset', {});
        data.tabs = result.tabs;
        pending = false;
        renderTabManager();
        updateTabNav();
      } catch (error) { pending = false; notify.error(error instanceof Error ? error.message : String(error)); }
      return;
    }
    if (action === 'category-create' && data.canManageCategories) {
      if (categoryEdit || categoryDelete || pending) return;
      categoryEdit = { id: null, title: '', color: data.palette.includes('5689c3') ? '5689c3' : data.palette[0] };
      categoryDelete = null;
      renderCategoryManager();
      return;
    }
    if (action === 'category-edit' && data.canManageCategories) {
      if (categoryEdit || categoryDelete || pending) return;
      const category = data.categories.find(item => String(item.id) === actionElement.dataset.categoryId);
      if (!category) return;
      categoryEdit = { id: category.id, title: category.title, color: category.color };
      categoryDelete = null;
      renderCategoryManager();
      return;
    }
    if (action === 'category-cancel') { categoryEdit = null; closeColorPicker(); renderCategoryManager(); return; }
    if (action === 'category-save') { await saveCategory(); return; }
    if (action === 'category-delete' && data.canManageCategories) {
      if (categoryEdit || categoryDelete || pending) return;
      const category = data.categories.find(item => String(item.id) === actionElement.dataset.categoryId);
      if (!category) return;
      categoryDelete = category;
      categoryEdit = null;
      renderCategoryManager();
      return;
    }
    if (action === 'category-delete-cancel') { categoryDelete = null; renderCategoryManager(); return; }
    if (action === 'category-delete-confirm') {
      if (!categoryDelete || pending || categoryEdit) return;
      const deletedId = categoryDelete.id;
      const target = new URL(window.location.href);
      if (target.searchParams.get('category') === String(deletedId)) {
        target.searchParams.delete('category');
      }
      pending = true;
      let committed = false;
      try {
        await request('category_delete', { id: deletedId });
        committed = true;
        await refreshDirectory(target);
        data.categories = data.categories.filter(category => category.id !== deletedId);
        categoryDelete = null;
        pending = false;
        renderCategoryManager();
      } catch (error) {
        pending = false;
        if (committed) {
          recoverCommittedDirectoryFailure(target);
          return;
        }
        const errorNode = categoryManagerBody?.querySelector<HTMLElement>('[data-resource-error]');
        if (errorNode) { errorNode.textContent = error instanceof Error ? error.message : String(error); errorNode.hidden = false; }
      }
    }
  };

  document.addEventListener('click', (event) => { void handleResourceClick(event); });
  document.getElementById('resourcesManageStatuses')?.addEventListener('click', () => {
    if (statusPending) return;
    statusEditingRow = null;
    statusDeleteRow = null;
    setStatusDeleting(false);
    statusUnavailable = true;
    if (statusTableWrap) statusTableWrap.hidden = true;
    if (newStatusButton) newStatusButton.hidden = true;
    if (statusManagerError) statusManagerError.hidden = true;
    statusPending = true;
    $(statusManager!).modal('show');
    void refreshStatusRows()
      .catch((error) => {
        invalidateStatusList(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        statusPending = false;
      });
  });
  statusDeleteCancel?.addEventListener('click', closeStatusDelete);
  newStatusButton?.addEventListener('click', createStatusDraft);
  document.getElementById('resourcesManageTabs')?.addEventListener('click', () => {
    tabEdit = null;
    tabDelete = null;
    renderTabManager();
    $(tabManager!).modal('show');
  });
  document.getElementById('resourcesManageCategories')?.addEventListener('click', () => {
    categoryEdit = null;
    categoryDelete = null;
    const title = categoryManager?.querySelector('.modal-title');
    const separator = data.locale.startsWith('zh') ? '' : ' ';
    if (title) title.textContent = `${i18next.t('Manage')}${separator}${displayName(data.tabs.find(tab => tab.id === data.activeTabId) ?? { id: 0, name_en: '', name_zh: '', icon: 'boxes', description: null })}${separator}${i18next.t('Categories')}`;
    renderCategoryManager();
    $(categoryManager!).modal('show');
  });
  document.getElementById('resourcesNewItem')?.addEventListener('click', () => {
    if (!data.canCreateItems || data.activeTabId === null) return;
    if (itemId) itemId.value = '';
    if (itemTitleInput) itemTitleInput.value = '';
    if (itemCategory) itemCategory.value = '';
    if (inventoryFields) inventoryFields.hidden = !data.isInventory;
    if (itemBrand) itemBrand.value = '';
    if (itemCatalog) itemCatalog.value = '';
    if (itemStatus) itemStatus.value = Object.keys(data.statuses)[0] || 'available';
    if (itemNote) itemNote.value = '';
    if (itemTitle) itemTitle.textContent = i18next.t('New Item');
    if (itemError) itemError.hidden = true;
    $(itemModal!).modal('show');
  });
  document.getElementById('resourcesItemSave')?.addEventListener('click', async () => {
    if (!data.canCreateItems || !itemTitleInput) return;
    const id = itemId?.value ? Number(itemId.value) : null;
    const title = itemTitleInput.value.trim();
    const category = data.isInventory ? null : (itemCategory?.value ? Number(itemCategory.value) : null);
    if (!title) {
      if (itemError) { itemError.textContent = i18next.t('A Resource title is required.'); itemError.hidden = false; }
      return;
    }
    const payload: Record<string, unknown> = { title, category };
    if (data.isInventory) {
      payload.brand = itemBrand?.value.trim() || null;
      payload.catalog_number = itemCatalog?.value.trim() || null;
      payload.status = itemStatus?.value || 'available';
      payload.note = itemNote?.value.trim() || null;
    }
    const button = document.getElementById('resourcesItemSave') as HTMLButtonElement;
    button.disabled = true;
    try {
      if (id === null) await request('item_create', { tab_id: data.activeTabId, ...payload });
      else await request('item_update', { id, ...payload });
      window.location.reload();
    } catch (error) {
      button.disabled = false;
      if (itemError) { itemError.textContent = error instanceof Error ? error.message : String(error); itemError.hidden = false; }
    }
  });
  deleteConfirm?.addEventListener('click', async () => {
    if (!itemToDelete || pending) return;
    pending = true;
    deleteConfirm.disabled = true;
    try {
      await request('item_delete', { id: itemToDelete.id });
      window.location.reload();
    } catch (error) {
      pending = false;
      deleteConfirm.disabled = false;
      if (deleteError) { deleteError.textContent = error instanceof Error ? error.message : String(error); deleteError.hidden = false; }
    }
  });
  $(tabManager!).on('hide.bs.modal', (event) => {
    closeColorPicker();
    closeIconPicker();
    if (pending) {
      event.preventDefault();
      notify.warning(i18next.t('Wait for the current change to finish.'));
    } else if (tabEdit || tabDelete) {
      event.preventDefault();
      notify.warning(i18next.t('Finish Save or Cancel before closing this manager.'));
    }
  });
  $(categoryManager!).on('hide.bs.modal', (event) => {
    closeColorPicker();
    closeIconPicker();
    if (pending) {
      event.preventDefault();
      notify.warning(i18next.t('Wait for the current change to finish.'));
    } else if (categoryEdit || categoryDelete) {
      event.preventDefault();
      notify.warning(i18next.t('Finish Save or Cancel before closing this manager.'));
    }
  });
  $(statusManager!).on('hide.bs.modal', (event) => {
    closeColorPicker();
    if (statusPending) {
      event.preventDefault();
      notify.warning(i18next.t('Wait for the current change to finish.'));
    } else if (statusEditingRow || statusDeleteRow) {
      event.preventDefault();
      notify.warning(i18next.t('Finish Save or Cancel before closing this manager.'));
    }
  });
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;');
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
