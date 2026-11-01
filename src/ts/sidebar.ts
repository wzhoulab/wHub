/**
 * wzhoulabHUB navigation shell: hover-expandable sidebar and click-only flyouts.
 *
 * The markup and menu contents stay in Twig. This file only manages expansion,
 * flyout visibility/positioning and focus/pointer state, so existing eLabFTW
 * links, forms, permissions and event handlers keep working unchanged.
 */

// Minimal shape of the TomSelect instance used by the category pickers.
type CategoryPicker = {
  activeOption: HTMLElement | null;
  clearActiveOption: () => void;
  close: () => void;
  dropdown?: HTMLElement;
  isOpen: boolean;
  on: (events: string, callback: (dropdown?: HTMLElement) => void) => void;
  selectable: () => ArrayLike<HTMLElement>;
  setActiveOption: (option: HTMLElement, scroll?: boolean) => void;
};

type CategoryPickerSelect = HTMLSelectElement & { tomselect?: CategoryPicker };

const sidebar = document.getElementById('main-navbar');

if (sidebar?.classList.contains('hub-sidebar')) {
  const EXPAND_DELAY = 140;
  const COLLAPSE_DELAY = 280;
  const FLYOUT_CLOSE_DELAY = 240;
  // Only used if --hub-sidebar-expanded cannot be read; keep in sync with _hub-nav.scss.
  const SIDEBAR_EXPANDED_FALLBACK = 240;
  const VIEWPORT_MARGIN = 8;

  let expandTimer: number | undefined;
  let collapseTimer: number | undefined;
  let flyoutCloseTimer: number | undefined;
  let activeTrigger: HTMLElement | null = null;
  let keyboardMode = false;
  let composing = false;
  // A fragment reload can remove the flyout under the pointer. Hold it open
  // until the pointer actually moves, so a shrinking Clear all state does not
  // dismiss the menu on its own.
  let keepFlyoutOpenUntilPointerMove = false;

  const clearExpandTimer = (): void => {
    if (expandTimer !== undefined) {
      window.clearTimeout(expandTimer);
      expandTimer = undefined;
    }
  };

  const clearCollapseTimer = (): void => {
    if (collapseTimer !== undefined) {
      window.clearTimeout(collapseTimer);
      collapseTimer = undefined;
    }
  };

  const clearFlyoutCloseTimer = (): void => {
    if (flyoutCloseTimer !== undefined) {
      window.clearTimeout(flyoutCloseTimer);
      flyoutCloseTimer = undefined;
    }
  };

  const setExpanded = (expanded: boolean): void => {
    sidebar.classList.toggle('is-expanded', expanded);
  };

  const flyoutFor = (trigger: HTMLElement): HTMLElement | null => {
    const id = trigger.getAttribute('aria-controls');
    return id ? document.getElementById(id) : null;
  };

  const currentFlyout = (): HTMLElement | null =>
    sidebar.querySelector<HTMLElement>('.hub-flyout.is-open');

  const pickerSelectFor = (flyout: HTMLElement | null): CategoryPickerSelect | null =>
    flyout?.querySelector<CategoryPickerSelect>('select.navbar-category-select') ?? null;

  // The currently open category panel belonging to the open flyout. TomSelect
  // renders it inside the picker row, but resolve it from the instance so a
  // detached or stale node can never count as an interaction area.
  const openPickerDropdown = (flyout: HTMLElement | null): HTMLElement | null => {
    const dropdown = pickerSelectFor(flyout)?.tomselect?.dropdown;
    if (!dropdown?.isConnected) {
      return null;
    }
    return window.getComputedStyle(dropdown).display === 'none' ? null : dropdown;
  };

  // True while the pointer target belongs to the flyout or its open category
  // panel. Descendant-to-descendant transitions inside this area are moves
  // within the menu, not exits.
  const isInFlyoutArea = (target: EventTarget | null): boolean => {
    const flyout = currentFlyout();
    if (!flyout || !(target instanceof Node)) {
      return false;
    }
    if (flyout.contains(target)) {
      return true;
    }
    const dropdown = openPickerDropdown(flyout);
    return dropdown !== null && dropdown.contains(target);
  };

  const flyoutIsHovered = (): boolean => {
    const flyout = currentFlyout();
    if (!flyout) {
      return false;
    }
    if (flyout.matches(':hover')) {
      return true;
    }
    const dropdown = openPickerDropdown(flyout);
    return dropdown !== null && dropdown.matches(':hover');
  };

  const isPointerInside = (): boolean => {
    if (sidebar.matches(':hover')) {
      return true;
    }
    return flyoutIsHovered();
  };

  const isFocusInside = (): boolean => {
    const focused = document.activeElement;
    return focused instanceof Node && sidebar.contains(focused);
  };

  // A focused quick-search field means the flyout is an active typing surface
  // (and may be hosting an IME candidate window), so a pointer leave must not
  // dismiss it. The category picker is deliberately excluded: leaving it still
  // closes the flyout as before.
  const isSearchFieldFocused = (): boolean => {
    const flyout = currentFlyout();
    const focused = document.activeElement;
    return flyout !== null
      && focused instanceof Node
      && flyout.querySelector('form.dropdown-item.form-inline')?.contains(focused) === true;
  };

  const positionFlyout = (flyout: HTMLElement, trigger: HTMLElement): void => {
    // On narrow screens the flyout is a full-width sheet (see _hub-nav.scss).
    if (window.innerWidth <= 720) {
      for (const property of ['left', 'right', 'top', 'bottom', 'max-height']) {
        flyout.style.removeProperty(property);
      }
      return;
    }

    const expandedWidth = Number.parseFloat(
      window.getComputedStyle(document.documentElement).getPropertyValue('--hub-sidebar-expanded'),
    ) || SIDEBAR_EXPANDED_FALLBACK;
    const left = sidebar.classList.contains('is-expanded')
      ? expandedWidth
      : sidebar.getBoundingClientRect().width;

    flyout.style.left = `${Math.round(left + 4)}px`;
    flyout.style.right = 'auto';
    flyout.style.maxHeight = `${window.innerHeight - (VIEWPORT_MARGIN * 2)}px`;

    const height = flyout.offsetHeight;
    const triggerRect = trigger.getBoundingClientRect();
    const isBottomGroup = trigger.closest('.hub-sidebar-nav-bottom') !== null;

    if (isBottomGroup) {
      const bottom = Math.max(
        VIEWPORT_MARGIN,
        Math.round(window.innerHeight - triggerRect.bottom),
      );
      // The flyout's bottom edge sits at the trigger's bottom. Reserve the
      // viewport margin above it so a long list cannot push the header offscreen.
      flyout.style.maxHeight = `${Math.max(0, Math.round(triggerRect.bottom - VIEWPORT_MARGIN))}px`;
      flyout.style.top = 'auto';
      flyout.style.bottom = `${bottom}px`;
      return;
    }

    let top = Math.round(triggerRect.top);
    if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
      top = window.innerHeight - VIEWPORT_MARGIN - height;
    }
    top = Math.max(VIEWPORT_MARGIN, top);
    flyout.style.top = `${top}px`;
    flyout.style.bottom = 'auto';
  };

  const resetPickerSpace = (flyout: HTMLElement): void => {
    flyout.classList.remove('has-open-picker');
    flyout.style.removeProperty('--hub-picker-space');
  };

  // The panel is inset from the flyout on both sides by the picker row's
  // padding. Use that same inset below it so the panel does not look glued to
  // the flyout's bottom edge.
  const pickerInset = (flyout: HTMLElement, dropdown: HTMLElement): number => {
    const flyoutRect = flyout.getBoundingClientRect();
    const dropdownRect = dropdown.getBoundingClientRect();
    return Math.max(0, Math.round(dropdownRect.left - flyoutRect.left));
  };

  const keepPickerInView = (flyout: HTMLElement, dropdown: HTMLElement): void => {
    const inset = pickerInset(flyout, dropdown);
    const flyoutRect = flyout.getBoundingClientRect();
    const dropdownRect = dropdown.getBoundingClientRect();
    const overflow = Math.ceil(dropdownRect.bottom + inset - flyoutRect.bottom);
    if (overflow > 0) {
      flyout.scrollTop += overflow;
    }
  };

  const reservePickerSpace = (flyout: HTMLElement, dropdown: HTMLElement): void => {
    if (!flyout.classList.contains('is-open')) {
      return;
    }
    // The panel is absolutely positioned, so it does not enlarge the flyout on
    // its own; reserve its height as bottom padding instead of letting the
    // flyout grow a second scrollbar (or clip the panel). Grow it until the
    // panel's bottom sits at the same inset used on its left and right sides.
    resetPickerSpace(flyout);
    const flyoutRect = flyout.getBoundingClientRect();
    const dropdownRect = dropdown.getBoundingClientRect();
    const inset = Math.max(0, Math.round(dropdownRect.left - flyoutRect.left));
    const basePadding = Number.parseFloat(window.getComputedStyle(flyout).paddingBottom) || 0;
    const extraSpace = Math.max(0, Math.ceil(dropdownRect.bottom + inset - flyoutRect.bottom));
    flyout.style.setProperty('--hub-picker-space', `${basePadding + extraSpace}px`);
    flyout.classList.add('has-open-picker');
    if (activeTrigger) {
      positionFlyout(flyout, activeTrigger);
    }
    keepPickerInView(flyout, dropdown);
  };

  const closeFlyout = (restoreFocus = false): void => {
    keepFlyoutOpenUntilPointerMove = false;
    clearFlyoutCloseTimer();
    const flyout = currentFlyout();
    const focusWasInFlyout = flyout?.contains(document.activeElement) ?? false;
    if (flyout) {
      // Close the category panel first so nothing stays displayed outside the
      // dismissed flyout, then drop the space it reserved.
      pickerSelectFor(flyout)?.tomselect?.close();
      resetPickerSpace(flyout);
      flyout.classList.remove('is-open');
      flyout.hidden = true;
    }
    sidebar
      .querySelectorAll<HTMLElement>('[data-hub-flyout][aria-expanded="true"]')
      .forEach((trigger) => trigger.setAttribute('aria-expanded', 'false'));

    const triggerToFocus = activeTrigger;
    activeTrigger = null;
    if ((restoreFocus || focusWasInFlyout) && triggerToFocus?.isConnected) {
      triggerToFocus.focus();
    }
  };

  const scheduleCollapse = (): void => {
    clearCollapseTimer();
    collapseTimer = window.setTimeout(() => {
      if (keepFlyoutOpenUntilPointerMove || isPointerInside() || isSearchFieldFocused() || (composing && isFocusInside()) || (keyboardMode && isFocusInside())) {
        return;
      }
      closeFlyout();
      setExpanded(false);
    }, COLLAPSE_DELAY);
  };

  const cancelCollapse = (): void => {
    clearCollapseTimer();
  };

  const scheduleFlyoutClose = (): void => {
    clearFlyoutCloseTimer();
    flyoutCloseTimer = window.setTimeout(() => {
      if (keepFlyoutOpenUntilPointerMove || !currentFlyout() || flyoutIsHovered() || isSearchFieldFocused() || (composing && isFocusInside())) {
        return;
      }
      closeFlyout();
    }, FLYOUT_CLOSE_DELAY);
  };

  const openFlyout = (trigger: HTMLElement): void => {
    const flyout = flyoutFor(trigger);
    if (!flyout) {
      return;
    }

    const current = currentFlyout();
    if (current === flyout) {
      closeFlyout(true);
      return;
    }

    closeFlyout();
    clearExpandTimer();
    clearCollapseTimer();
    clearFlyoutCloseTimer();
    setExpanded(true);
    flyout.hidden = false;
    flyout.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    activeTrigger = trigger;
    window.requestAnimationFrame(() => positionFlyout(flyout, trigger));
  };

  const bindCategoryPicker = (select: CategoryPickerSelect): void => {
    const picker = select.tomselect;
    if (!picker) {
      return;
    }

    // TomSelect activates the first selectable option when the dropdown opens
    // or the query changes, and leaves that class behind when the pointer
    // leaves the panel. Only a real option hover (or keyboard navigation)
    // should keep the highlight.
    const clearAutoHighlight = (): void => {
      if (picker.dropdown?.querySelector('.option:hover')) {
        return;
      }
      picker.clearActiveOption();
    };

    picker.on('dropdown_open', (dropdown?: HTMLElement): void => {
      const flyout = select.closest<HTMLElement>('.hub-flyout');
      if (flyout && dropdown) {
        reservePickerSpace(flyout, dropdown);
      }
      // A pointer opening the picker should not leave a phantom highlight;
      // a keyboard opening may keep TomSelect's first-option active state.
      if (flyout?.matches(':hover')) {
        clearAutoHighlight();
        window.requestAnimationFrame(clearAutoHighlight);
      }
    });
    picker.on('type', (): void => {
      clearAutoHighlight();
    });
    picker.dropdown?.addEventListener('pointerleave', (): void => {
      picker.clearActiveOption();
    });

    // Clearing the automatic highlight also clears TomSelect's active option,
    // so own the option navigation while the dropdown is open. Capture runs
    // before TomSelect and stopPropagation avoids a double move.
    const wrapper = picker.dropdown?.closest<HTMLElement>('.ts-wrapper');
    wrapper?.addEventListener('keydown', (event: KeyboardEvent): void => {
      if (!picker.isOpen || event.isComposing || event.keyCode === 229) {
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const options = Array.from(picker.selectable());
        if (options.length === 0) {
          return;
        }
        const current = picker.activeOption ? options.indexOf(picker.activeOption) : -1;
        const nextIndex = event.key === 'ArrowDown'
          ? (current < 0 ? 0 : Math.min(current + 1, options.length - 1))
          : (current < 0 ? options.length - 1 : Math.max(current - 1, 0));
        picker.setActiveOption(options[nextIndex]);
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // Enter with no active option (e.g. after typing a filter) should still
      // select the first match; let TomSelect handle the selection itself.
      if (event.key === 'Enter' && !picker.activeOption) {
        const option = Array.from(picker.selectable())[0];
        if (option) {
          picker.setActiveOption(option, false);
        }
      }
    }, true);

    picker.on('dropdown_close', (): void => {
      const flyout = select.closest<HTMLElement>('.hub-flyout');
      if (!flyout) {
        return;
      }
      resetPickerSpace(flyout);
      if (!flyout.hidden && activeTrigger) {
        positionFlyout(flyout, activeTrigger);
      }
    });
  };

  sidebar.addEventListener('click', (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const trigger = target.closest<HTMLElement>('[data-hub-flyout]');
    if (!trigger || !sidebar.contains(trigger)) {
      return;
    }
    event.preventDefault();
    openFlyout(trigger);
  });

  sidebar.addEventListener('pointerenter', (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') {
      cancelCollapse();
      clearExpandTimer();
      expandTimer = window.setTimeout(() => setExpanded(true), EXPAND_DELAY);
    }
  });

  sidebar.addEventListener('pointerleave', (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && !keepFlyoutOpenUntilPointerMove) {
      clearExpandTimer();
      scheduleCollapse();
    }
  });

  sidebar.addEventListener('focusin', (): void => {
    cancelCollapse();
    clearExpandTimer();
    setExpanded(true);
  });

  sidebar.addEventListener('focusout', (): void => {
    window.setTimeout(() => {
      if (!isFocusInside() && !composing) {
        scheduleCollapse();
      }
    }, 0);
  });

  // IME composition must not be mistaken for menu shortcuts: Escape cancels a
  // candidate window and Space/Enter commit candidates, so ignore keys while a
  // composition is active.
  document.addEventListener('compositionstart', (): void => {
    composing = true;
  }, true);
  document.addEventListener('compositionend', (): void => {
    composing = false;
  }, true);

  // Entering the menu (or its category panel) cancels a pending dismissal.
  // Entering the primary rail does not: returning there still dismisses the
  // secondary menu after the established delay.
  document.addEventListener('pointerover', (event: PointerEvent): void => {
    if (isInFlyoutArea(event.target)) {
      cancelCollapse();
      clearFlyoutCloseTimer();
    }
  });

  document.addEventListener('pointerout', (event: PointerEvent): void => {
    if (keepFlyoutOpenUntilPointerMove) {
      return;
    }
    if (!isInFlyoutArea(event.target) || isInFlyoutArea(event.relatedTarget)) {
      return;
    }
    scheduleFlyoutClose();
    scheduleCollapse();
  });

  // Release the post-reload hold only on a real pointer move. If that move
  // leaves the flyout, fall back to the normal dismissal timers.
  document.addEventListener('pointermove', (event: PointerEvent): void => {
    if (!keepFlyoutOpenUntilPointerMove) {
      return;
    }
    keepFlyoutOpenUntilPointerMove = false;
    if (!isInFlyoutArea(event.target)) {
      scheduleFlyoutClose();
      scheduleCollapse();
    }
  });

  document.addEventListener('pointerdown', (event: PointerEvent): void => {
    keyboardMode = false;
    keepFlyoutOpenUntilPointerMove = false;
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    if (target.closest('#main-navbar') || isInFlyoutArea(target)) {
      return;
    }
    closeFlyout();
    scheduleCollapse();
  });

  // Keyboard handling runs in the capture phase because TomSelect stops Escape
  // from bubbling while its panel is open. Without this the flyout would stay
  // open and focus would remain in the hidden picker.
  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.isComposing || composing || event.keyCode === 229) {
      return;
    }
    if (['Tab', 'Enter', ' ', 'Escape', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      keyboardMode = true;
    }
    if (event.key !== 'Escape') {
      return;
    }
    const flyout = currentFlyout();
    if (!flyout) {
      if (sidebar.classList.contains('is-expanded')) {
        setExpanded(false);
      }
      return;
    }
    const pickerWasOpen = openPickerDropdown(flyout) !== null;
    if (pickerWasOpen && event.target instanceof Node && flyout.contains(event.target)) {
      event.preventDefault();
      event.stopPropagation();
    }
    closeFlyout(true);
  }, true);

  // A fragment reload (mark all read / Clear all) replaces the flyout markup.
  // Restore the same flyout when the reload started with the pointer inside
  // it; normal pointer-leave/click-outside handlers then close it as usual.
  window.addEventListener('hub-flyout-reopen', (event): void => {
    const flyoutId = (event as CustomEvent<{ flyoutId?: string }>).detail?.flyoutId;
    if (!flyoutId) {
      return;
    }
    const trigger = sidebar.querySelector<HTMLElement>(`[data-hub-flyout][aria-controls="${flyoutId}"]`);
    if (!trigger) {
      return;
    }
    clearFlyoutCloseTimer();
    clearCollapseTimer();
    if (currentFlyout()) {
      closeFlyout();
    }
    openFlyout(trigger);
    // openFlyout() calls closeFlyout() internally, which resets the hold;
    // arm it only after the restored flyout is visible.
    keepFlyoutOpenUntilPointerMove = true;
  });

  window.addEventListener('resize', (): void => {
    const flyout = currentFlyout();
    if (!flyout || !activeTrigger) {
      return;
    }
    positionFlyout(flyout, activeTrigger);
    const dropdown = openPickerDropdown(flyout);
    if (dropdown) {
      keepPickerInView(flyout, dropdown);
    }
  });

  // TomSelect instances are created after this module has initialized. Retry
  // briefly so the flyout still reserves panel space if that initialization is
  // deferred by another script.
  const bindCategoryPickers = (attempt = 0): void => {
    const selects = Array.from(sidebar.querySelectorAll<CategoryPickerSelect>('select.navbar-category-select'));
    if (selects.length === 0) {
      return;
    }
    if (selects.every((select) => select.tomselect)) {
      selects.forEach((select) => bindCategoryPicker(select));
      return;
    }
    if (attempt < 20) {
      window.setTimeout(() => bindCategoryPickers(attempt + 1), 100);
    }
  };
  window.setTimeout(() => bindCategoryPickers(), 0);
}
