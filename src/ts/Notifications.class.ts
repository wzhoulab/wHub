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

// A lone success toast lasts 3 s including entrance/exit; when another
// notification is already waiting, the visible one is cut to 1.5 s so the
// queue can show the next notification in the same top-right slot. Ordinary
// warning/error toasts last 6 s and also advance the queue automatically.
const SUCCESS_LIFETIME_MS = 3000;
const SUCCESS_SHORT_LIFETIME_MS = 1500;
const ALERT_LIFETIME_MS = 6000;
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

  private lifecycleTimer: number | null = null;

  private successStartedAt = 0;

  private persistedAt = new Map<string, number>();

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
    // Ordinary warning/error messages also get an unread inbox record. Success
    // messages and protected editor states are never archived here.
    if (type !== NotificationType.Success) {
      this.persist(message, type);
    }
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
      this.lifecycleTimer = window.setTimeout(() => this.beginExit(overlay), lifetime - TOAST_EXIT_MS);
    } else {
      // ordinary warning/error: auto-dismiss after 6 s, then show the next
      this.lifecycleTimer = window.setTimeout(() => this.beginExit(overlay), ALERT_LIFETIME_MS - TOAST_EXIT_MS);
      // warning and error also keep a keyboard-accessible close button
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


  /**
   * Store an ordinary alert in the existing notifications inbox. The toast is
   * shown regardless of this request; failures are logged and not retried, so
   * a broken backend cannot create a notification loop.
   */
  private persist(message: string, type: NotificationType): void {
    // Never archive an editor-specific unsaved/save-failed state as an
    // ordinary inbox notification; that protection belongs to the editor.
    if (this.hasDirtyEditor()) {
      return;
    }
    const key = `${type}:${message}`;
    const now = Date.now();
    const previous = this.persistedAt.get(key);
    if (previous !== undefined && now - previous < 10000) {
      // Avoid duplicate records for the same repeated warning/error burst.
      return;
    }
    const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content;
    const text = message.trim().slice(0, 500);
    if (csrf === undefined || text === '') {
      return;
    }
    this.persistedAt.set(key, now);
    fetch('api/v2/users/me/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ message: text, type }),
    }).then((response) => {
      if (!response.ok) {
        throw new Error(`Could not persist notification (HTTP ${response.status})`);
      }
      // Refresh the server-rendered inbox fragment so the red dot/header/list
      // reflect the record that was just stored.
      window.dispatchEvent(new CustomEvent('hub-notification-stored'));
    }).catch((error) => {
      // Retry on a later event, but never loop on this one.
      this.persistedAt.delete(key);
      console.warn('Notification was shown but not stored in the inbox.', error);
    });
  }

  /** TinyMCE exposes a reliable dirty flag for the rich-text editor. */
  private hasDirtyEditor(): boolean {
    const tiny = (window as unknown as { tinymce?: { activeEditor?: { isDirty?: () => boolean } } }).tinymce;
    return tiny?.activeEditor?.isDirty?.() === true;
  }

  /** Shorten the visible success toast to half its lifetime when one is waiting. */
  private accelerateSuccess(overlay: HTMLElement): void {
    if (this.lifecycleTimer !== null) {
      window.clearTimeout(this.lifecycleTimer);
      this.lifecycleTimer = null;
    }
    const untilExit = this.successStartedAt + SUCCESS_SHORT_LIFETIME_MS - TOAST_EXIT_MS - performance.now();
    this.lifecycleTimer = window.setTimeout(() => this.beginExit(overlay), Math.max(0, untilExit));
  }

  /** Slide a toast out, then remove it and show the next queued notification. */
  private beginExit(overlay: HTMLElement): void {
    if (this.lifecycleTimer !== null) {
      window.clearTimeout(this.lifecycleTimer);
      this.lifecycleTimer = null;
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
