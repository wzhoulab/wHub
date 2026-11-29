/**
 * @author Nicolas CARPi / Deltablot
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

/**
 * This page will conditionally load ts code depending on the page or presence of an element
 */
const mode = new URLSearchParams(window.location.search).get('mode');
import { core } from './core';

if (document.getElementById('ketcher-root')) {
  void import(
    /* webpackChunkName: 'chem-editor' */
    './chem-editor'
  );
}

if (document.getElementById('syc-root')) {
  void import(
    /* webpackChunkName: 'opencloning' */
    './opencloning'
  );
}

if (window.location.pathname === '/ucp.php') {
  void import(
    /* webpackChunkName: 'ucp' */
    './ucp'
  );
}

if (window.location.pathname === '/scheduler.php') {
  void import(
    /* webpackChunkName: 'scheduler' */
    './scheduler'
  );
}

if (document.getElementById('users-table')) {
  void import(
    /* webpackChunkName: 'editusers' */
    './editusers'
  );
}

if (window.location.pathname === '/sysconfig.php') {
  void import(
    /* webpackChunkName: 'sysconfig' */
    './sysconfig'
  );
}

if (document.getElementById('compounds-table')) {
  void import(
    /* webpackChunkName: 'compounds-table' */
    './compounds-table'
  );
}

if (window.location.pathname === '/profile.php') {
  void import(
    /* webpackChunkName: 'profile' */
    './profile'
  );
}

if (document.getElementById('stepsDiv')) {
  void import(
    /* webpackChunkName: 'steps-links' */
    './steps-links'
  );
}

const experimentDocumentEditable = document.getElementById('experimentDocument')?.dataset.editable === '1';
const templateDocumentEditable = document.getElementById('templateDocument')?.dataset.editable === '1';

if (mode === 'view' && !templateDocumentEditable || experimentDocumentEditable) {
  void import(
    /* webpackChunkName: 'view' */
    './view'
  );
}

if (mode === 'edit' || experimentDocumentEditable || templateDocumentEditable) {
  void import(
    /* webpackChunkName: 'edit' */
    './edit'
  );
}

if (document.getElementById('resourcesWorkspace')) {
  void import(
    /* webpackChunkName: 'resources-workspace' */
    './resources-workspace'
  );
}

if (document.getElementById('resourcesEditors')) {
  void import(
    /* webpackChunkName: 'resources-editors' */
    './resources-editors'
  );
}

if (document.getElementById('classificationManager') || document.getElementById('classificationManagerModal')) {
  void import(
    /* webpackChunkName: 'classification-manager' */
    './classification-manager'
  );
}

if (document.getElementById('templateDocument')) {
  void import(
    /* webpackChunkName: 'template-detail' */
    './template-detail'
  );
}

if (document.getElementById('methodDetail')) {
  void import(
    /* webpackChunkName: 'method-detail' */
    './method-detail'
  );
}

if (window.location.pathname === '/team.php') {
  void import(
    /* webpackChunkName: 'team' */
    './team'
  );
}

if (document.getElementById('uploadsDiv')) {
  void import(
    /* webpackChunkName: 'uploads' */
    './uploads'
  );
}

if (window.location.pathname === '/revisions.php') {
  void import(
    /* webpackChunkName: 'revisions' */
    './revisions'
  );
}

if (document.getElementById('topToolbar')) {
  void import(
    /* webpackChunkName: 'toolbar' */
    './toolbar'
  );
}

if (document.getElementById('todolistPanel') && !core.isAnon) {
  void import(
    /* webpackChunkName: 'todolist' */
    './todolist'
  );
}
