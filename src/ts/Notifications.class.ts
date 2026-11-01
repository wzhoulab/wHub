/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @author Moustapha Camara - Deltablot
 * @copyright 2025 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

import i18next from './i18n';
import type { ResponseMsg } from './interfaces';

enum NotificationType {
  Error = 'error',
  Success = 'success',
  Warning = 'warning'
}

const FLASH_PREFIX = 'flash_';

// A success toast has a 3.5 s total lifetime. When another notification is
// already waiting, the visible one is cut to half of that lifetime so the
// queue can show the next notification in the same top-right slot.
const SUCCESS_LIFETIME_MS = 3500;
const SUCCESS_SHORT_LIFETIME_MS = 1750;
const TOAST_EXIT_MS = 200;

type I18nOptions = Record<string, string | number | boolean>;

/**
 * Returns an i18n translated string, both single and interpolated.
 * Overlays come in different types. See methods: success(), error(), etc.
 * Examples:
 * - 'add-quantity' => 'Add quantity'
 * - 'increment-something', 5 => 'Add 5 units'
 * - 'Random sentence' => 'Random sentence' (if not found in i18n catalog)
 */
export class Notification {
  private activeOverlay: HTMLElement | null = null;

  private queue: Array<{ message: string; type: NotificationType }> = [];

  private successTimer: number | null = null;

  private successStartedAt = 0;

  // default value: 'Saved'
  public success(msg: string = 'saved', options?: I18nOptions): void {
    const translated = i18next.t(msg, options);
    this.notify(translated, NotificationType.Success);
  }

  // log the error in console and show a translated readable notification.
  public error(msg: string|Error, options?: I18nOptions): void {
    const translated = i18next.t(String(msg), options);
    console.error(translated);
    this.notify(translated, NotificationType.Error);
  }

  public warning(msg: string, options?: I18nOptions): void {
    const translated = i18next.t(msg, options);
    console.warn(translated);
    this.notify(translated, NotificationType.Warning);
  }

  // to handle json responses
  public response(json: ResponseMsg): void {
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    (json.res === true
      ? this.success(json.msg)
      : this.error(json.msg));
  }

  /**
   * Consume and display flash notifications stored in sessionStorage.
   * Notifications are shown once and then removed. Intended to be called on page load.
   * example usage:
   * sessionStorage.setItem('flash_ownershipTransfer', i18next.t('ownership-transfer'));
   * Location reloads and consumes the message.
   */
  public flashSuccess(): void {
    Object.keys(sessionStorage).filter(key => key.startsWith(FLASH_PREFIX))
      .forEach(key => {
        const message = sessionStorage.getItem(key);
        if (!message) {
          sessionStorage.removeItem(key);
          return;
        }
        this.notify(message, NotificationType.Success);
        sessionStorage.removeItem(key);
      });
  }

  private notify(message: string, type: NotificationType): void {
    // Only one toast is visible at a time; further notifications wait in the
    // queue and reuse the same top-right position once the current one leaves.
    if (this.activeOverlay !== null) {
      this.queue.push({ message, type });
      if (this.activeOverlay.classList.contains('overlay-success')
        && !this.activeOverlay.classList.contains('overlay-closing')) {
        this.accelerateSuccess(this.activeOverlay);
      }
      return;
    }
    this.present(message, type);
  }

  private present(message: string, type: NotificationType): void {
    // add a container to hold all overlays
    let container = document.getElementById('overlay-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'overlay-container';
      document.body.appendChild(container);
    }

    // create overlay
    const overlay = document.createElement('div');
    overlay.classList.add('overlay', `overlay-${type}`);
    this.activeOverlay = overlay;

    // A type icon keeps success/warning/error distinguishable now that all
    // three share the brand background; the message text still carries the
    // actual content for assistive technology.
    const iconWrap = document.createElement('span');
    iconWrap.classList.add('overlay-icon');
    iconWrap.setAttribute('aria-hidden', 'true');
    const icon = document.createElement('i');
    icon.classList.add('fas', this.iconFor(type));
    iconWrap.append(icon);

    // create overlay content
    const p = document.createElement('p');
    // "status" role: see WCAG2.1 4.1.3
    p.role = 'status';
    p.innerText = message;

    overlay.append(iconWrap, p);

    if (type === NotificationType.Success) {
      // success is removed by its lifecycle timer, not by the entrance animation
      this.successStartedAt = performance.now();
      // If other notifications are already waiting, this toast only gets half
      // its normal lifetime so the queue keeps moving.
      const lifetime = this.queue.length === 0 ? SUCCESS_LIFETIME_MS : SUCCESS_SHORT_LIFETIME_MS;
      this.successTimer = window.setTimeout(() => this.beginExit(overlay), lifetime - TOAST_EXIT_MS);
    } else { // warning and error get a keyboard-accessible close button
      const closeEl = document.createElement('button');
      closeEl.type = 'button';
      closeEl.classList.add('overlay-close');
      closeEl.setAttribute('aria-label', i18next.t('Close'));
      const closeIcon = document.createElement('i');
      closeIcon.classList.add('fas', 'fa-xmark');
      closeIcon.setAttribute('aria-hidden', 'true');
      closeEl.append(closeIcon);
      closeEl.addEventListener('click', () => this.beginExit(overlay));
      overlay.append(closeEl);
    }

    container.appendChild(overlay);
  }

  /** Shorten the visible success toast to half its lifetime when one is waiting. */
  private accelerateSuccess(overlay: HTMLElement): void {
    if (this.successTimer !== null) {
      window.clearTimeout(this.successTimer);
      this.successTimer = null;
    }
    const untilExit = this.successStartedAt + SUCCESS_SHORT_LIFETIME_MS - TOAST_EXIT_MS - performance.now();
    this.successTimer = window.setTimeout(() => this.beginExit(overlay), Math.max(0, untilExit));
  }

  /** Slide a toast out, then remove it and show the next queued notification. */
  private beginExit(overlay: HTMLElement): void {
    if (this.successTimer !== null) {
      window.clearTimeout(this.successTimer);
      this.successTimer = null;
    }
    if (overlay.classList.contains('overlay-closing')) {
      return;
    }
    overlay.classList.add('overlay-closing');
    let removed = false;
    const finish = (): void => {
      if (removed) {
        return;
      }
      removed = true;
      if (this.activeOverlay === overlay) {
        this.activeOverlay = null;
      }
      overlay.remove();
      this.showNext();
    };
    overlay.addEventListener('animationend', finish, { once: true });
    // Fallback in case a very short or disabled animation emits no event.
    window.setTimeout(finish, TOAST_EXIT_MS + 200);
  }

  private showNext(): void {
    if (this.activeOverlay !== null) {
      return;
    }
    const next = this.queue.shift();
    if (next === undefined) {
      return;
    }
    this.present(next.message, next.type);
  }

  /** Font Awesome icon that marks the notification type. */
  private iconFor(type: NotificationType): string {
    switch (type) {
    case NotificationType.Success:
      return 'fa-circle-check';
    case NotificationType.Warning:
      return 'fa-triangle-exclamation';
    default:
      return 'fa-circle-exclamation';
    }
  }
}
