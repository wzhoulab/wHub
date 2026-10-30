/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */
import $ from 'jquery';
import { Model } from './interfaces';

export default class SidePanel {
  panelId: string;
  model: Model;

  constructor(model: Model) {
    this.model = model;
  }

  hide(): void {
    const panel = document.getElementById(this.panelId);
    if (!panel) return;
    // make container great again
    $('#container').css('width', '100%').css('margin-left', 'auto');
    // hide panel
    panel.toggleAttribute('hidden', true);
    // store the current state
    localStorage.removeItem('opened-sidepanel');
    document.getElementById(`${this.panelId}Opener`)?.setAttribute('aria-expanded', 'false');
  }

  show(): void {
    const panel = document.getElementById(this.panelId);
    if (!panel) return;
    $('#container').css('width', '76%').css('margin-left', 'max(24%, 330px)');
    // show panel
    panel.removeAttribute('hidden');
    // store the current state
    localStorage.setItem('opened-sidepanel', this.model);
    document.getElementById(`${this.panelId}Opener`)?.setAttribute('aria-expanded', 'true');
  }

  // TOGGLE PANEL VISIBILITY
  toggle(): void {
    const panel = document.getElementById(this.panelId);
    if (!panel) return;
    if (panel.hasAttribute('hidden')) {
      this.show();
    } else {
      this.hide();
    }
  }
}
