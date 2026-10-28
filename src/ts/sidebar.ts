/**
 * wzhoulabHUB navigation shell: hover-expandable sidebar and click-only flyouts.
 *
 * The markup and menu contents stay in Twig. This file only manages expansion,
 * flyout visibility/positioning and focus/pointer state, so existing eLabFTW
 * links, forms, permissions and event handlers keep working unchanged.
 */

const sidebar = document.getElementById('main-navbar');

if (sidebar?.classList.contains('hub-sidebar')) {
  const EXPAND_DELAY = 140;
  const COLLAPSE_DELAY = 280;
  const FLYOUT_CLOSE_DELAY = 240;
  const SIDEBAR_EXPANDED_FALLBACK = 232;
  const VIEWPORT_MARGIN = 8;

  let expandTimer: number | undefined;
  let collapseTimer: number | undefined;
  let flyoutCloseTimer: number | undefined;
  let activeTrigger: HTMLElement | null = null;
  let keyboardMode = false;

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

  const isPointerInside = (): boolean => {
    if (sidebar.matches(':hover')) {
      return true;
    }
    const flyout = currentFlyout();
    return flyout ? flyout.matches(':hover') : false;
  };

  const isFocusInside = (): boolean => {
    const focused = document.activeElement;
    return focused instanceof Node && sidebar.contains(focused);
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

  const closeFlyout = (restoreFocus = false): void => {
    clearFlyoutCloseTimer();
    const flyout = currentFlyout();
    const focusWasInFlyout = flyout?.contains(document.activeElement) ?? false;
    if (flyout) {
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
      if (isPointerInside() || flyoutIsHovered() || (keyboardMode && isFocusInside())) {
        return;
      }
      closeFlyout();
      setExpanded(false);
    }, COLLAPSE_DELAY);
  };

  const cancelCollapse = (): void => {
    clearCollapseTimer();
  };

  const flyoutIsHovered = (): boolean => {
    const flyout = currentFlyout();
    if (flyout?.matches(':hover')) {
      return true;
    }
    const selectDropdown = document.querySelector<HTMLElement>('.ts-dropdown');
    return selectDropdown !== null && window.getComputedStyle(selectDropdown).display !== 'none';
  };

  const scheduleFlyoutClose = (): void => {
    clearFlyoutCloseTimer();
    flyoutCloseTimer = window.setTimeout(() => {
      if (!currentFlyout() || flyoutIsHovered()) {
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
    if (event.pointerType === 'mouse') {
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
      if (!isFocusInside()) {
        scheduleCollapse();
      }
    }, 0);
  });

  document.addEventListener('pointerover', (event: PointerEvent): void => {
    const target = event.target;
    if (
      target instanceof Element
      && (target.closest('.hub-flyout') || target.closest('.ts-dropdown') || target.closest('.ts-wrapper'))
    ) {
      cancelCollapse();
      clearFlyoutCloseTimer();
    }
  });

  document.addEventListener('pointerout', (event: PointerEvent): void => {
    const target = event.target;
    const related = event.relatedTarget;
    if (!(target instanceof Element)) {
      return;
    }
    const targetArea = target.closest('.hub-flyout, .ts-dropdown');
    const relatedArea = related instanceof Element
      ? related.closest('.hub-flyout, .ts-dropdown')
      : null;
    if (!targetArea || targetArea === relatedArea) {
      return;
    }
    scheduleFlyoutClose();
    if (!(related instanceof Element && related.closest('.ts-dropdown, .ts-wrapper'))) {
      scheduleCollapse();
    }
  });

  document.addEventListener('pointerdown', (event: PointerEvent): void => {
    keyboardMode = false;
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    // TomSelect renders its dropdown outside the flyout; keep the flyout open
    // while the user picks a category.
    if (
      target.closest('#main-navbar')
      || target.closest('.ts-dropdown')
      || target.closest('.ts-wrapper')
    ) {
      return;
    }
    closeFlyout();
    scheduleCollapse();
  });

  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (['Tab', 'Enter', ' ', 'Escape', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      keyboardMode = true;
    }
    if (event.key !== 'Escape') {
      return;
    }
    if (currentFlyout()) {
      closeFlyout(true);
    } else if (sidebar.classList.contains('is-expanded')) {
      setExpanded(false);
    }
  });

  window.addEventListener('resize', (): void => {
    const flyout = currentFlyout();
    if (flyout && activeTrigger) {
      positionFlyout(flyout, activeTrigger);
    }
  });
}
