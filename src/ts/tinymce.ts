/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */
import tinymce from 'tinymce/tinymce';
import { Editor } from 'tinymce/tinymce';
import { DateTime } from 'luxon';
import i18next from './i18n';
import type { DropzoneFile } from 'dropzone';
import 'tinymce/models/dom';
import 'tinymce/icons/default';
import 'tinymce/themes/silver';
// Note about tinymce css stuff: this page https://www.tiny.cloud/docs/tinymce/6/webpack-es6-npm/ just doesn't work as advertised
// so it's easier to simply copy/extract the css files to web/assets/tinymce_skins instead via the yarn-plugin-tinymce.js
import 'tinymce/plugins/accordion';
import 'tinymce/plugins/advlist';
import 'tinymce/plugins/anchor';
import 'tinymce/plugins/autolink';
import 'tinymce/plugins/autoresize';
import 'tinymce/plugins/autosave';
import 'tinymce/plugins/charmap';
import 'tinymce/plugins/code';
import 'tinymce/plugins/codesample';
import 'tinymce/plugins/emoticons';
import 'tinymce/plugins/fullscreen';
import 'tinymce/plugins/image';
import 'tinymce/plugins/insertdatetime';
import 'tinymce/plugins/link';
import 'tinymce/plugins/lists';
import 'tinymce/plugins/media';
import 'tinymce/plugins/pagebreak';
import 'tinymce/plugins/preview';
import 'tinymce/plugins/save';
import 'tinymce/plugins/searchreplace';
import 'tinymce/plugins/table';
import 'tinymce/plugins/template';
import 'tinymce/plugins/visualblocks';
import 'tinymce/plugins/visualchars';
import '../js/tinymce-langs/ca_ES.js';
import '../js/tinymce-langs/cs_CZ.js';
import '../js/tinymce-langs/de_DE.js';
import '../js/tinymce-langs/el_GR.js';
import '../js/tinymce-langs/en_GB.js';
import '../js/tinymce-langs/en_US.js';
import '../js/tinymce-langs/es_ES.js';
import '../js/tinymce-langs/et_EE.js';
import '../js/tinymce-langs/fi_FI.js';
import '../js/tinymce-langs/fr_FR.js';
import '../js/tinymce-langs/hr_HR.js';
import '../js/tinymce-langs/id_ID.js';
import '../js/tinymce-langs/it_IT.js';
import '../js/tinymce-langs/ja_JP.js';
import '../js/tinymce-langs/ko_KR.js';
import '../js/tinymce-langs/nl_BE.js';
import '../js/tinymce-langs/pl_PL.js';
import '../js/tinymce-langs/pt_BR.js';
import '../js/tinymce-langs/pt_PT.js';
import '../js/tinymce-langs/ru_RU.js';
import '../js/tinymce-langs/sk_SK.js';
import '../js/tinymce-langs/sl_SI.js';
import '../js/tinymce-langs/sv_SE.js';
import '../js/tinymce-langs/uk_UA.js';
import '../js/tinymce-langs/uz_UZ.js';
import '../js/tinymce-langs/zh_CN.js';
import '../js/tinymce-langs/zh_TW.js';
import '../js/tinymce-plugins/mention/plugin.js';
import { EntityType, Model } from './interfaces';
import { reloadElements, escapeExtendedQuery, updateEntityBody, getNewIdFromPostRequest } from './misc';
import { ApiC } from './api';
import { isSortable } from './TableSorting.class';
import type { MathJaxObject } from '@mathjax/src/js/components/startup.js';
declare const MathJax: MathJaxObject;
import { entity } from './getEntity';
import { isDarkTheme } from './theme';

// Method Edit Template-only Lucide toolbar overrides. Kept in one map so the
// visual language can be reused later when other editors are intentionally
// migrated; no other TinyMCE consumer receives these overrides.
const methodLucideIcon = (body: string, size = 20): string => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="fill:none;stroke:currentColor;width:${size}px;height:${size}px">${body}</svg>`;

const methodLucideIcons: Record<string, string> = {
  'preview': methodLucideIcon('<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /> <circle cx="12" cy="12" r="3" />'),
  'undo': methodLucideIcon('<path d="M9 14 4 9l5-5" /> <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />'),
  'redo': methodLucideIcon('<path d="m15 14 5-5-5-5" /> <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" />'),
  'bold': methodLucideIcon('<path d="M6 12h9a4 4 0 010 8H7a1 1 0 01-1-1V5a1 1 0 011-1h7a4 4 0 010 8" />'),
  'italic': methodLucideIcon('<line x1="19" x2="10" y1="4" y2="4" /> <line x1="14" x2="5" y1="20" y2="20" /> <line x1="15" x2="9" y1="4" y2="20" />'),
  'underline': methodLucideIcon('<path d="M6 4v6a6 6 0 0 0 12 0V4" /> <line x1="4" x2="20" y1="20" y2="20" />'),
  'strike-through': methodLucideIcon('<path d="M16 4H9a3 3 0 0 0-2.83 4" /> <path d="M14 12a4 4 0 0 1 0 8H6" /> <line x1="4" x2="20" y1="12" y2="12" />'),
  'align-left': methodLucideIcon('<path d="M21 5H3" /> <path d="M15 12H3" /> <path d="M17 19H3" />'),
  'align-center': methodLucideIcon('<path d="M21 5H3" /> <path d="M17 12H7" /> <path d="M19 19H5" />'),
  'align-right': methodLucideIcon('<path d="M21 5H3" /> <path d="M21 12H9" /> <path d="M21 19H7" />'),
  'align-justify': methodLucideIcon('<path d="M3 5h18" /> <path d="M3 12h18" /> <path d="M3 19h18" />'),
  'superscript': methodLucideIcon('<path d="m4 19 8-8" /> <path d="m12 19-8-8" /> <path d="M20 12h-4c0-1.5.442-2 1.5-2.5S20 8.334 20 7.002c0-.472-.17-.93-.484-1.29a2.105 2.105 0 0 0-2.617-.436c-.42.239-.738.614-.899 1.06" />'),
  'subscript': methodLucideIcon('<path d="m4 5 8 8" /> <path d="m12 5-8 8" /> <path d="M20 19h-4c0-1.5.44-2 1.5-2.5S20 15.33 20 14c0-.47-.17-.93-.48-1.29a2.11 2.11 0 0 0-2.62-.44c-.42.24-.74.62-.9 1.07" />'),
  'unordered-list': methodLucideIcon('<path d="M3 5h.01" /> <path d="M3 12h.01" /> <path d="M3 19h.01" /> <path d="M8 5h13" /> <path d="M8 12h13" /> <path d="M8 19h13" />'),
  'ordered-list': methodLucideIcon('<path d="M11 5h10" /> <path d="M11 12h10" /> <path d="M11 19h10" /> <path d="M4 4h1v5" /> <path d="M4 9h2" /> <path d="M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02" />'),
  'outdent': methodLucideIcon('<path d="M21 5H11" /> <path d="M21 12H11" /> <path d="M21 19H11" /> <path d="m7 8-4 4 4 4" />'),
  'indent': methodLucideIcon('<path d="M21 5H11" /> <path d="M21 12H11" /> <path d="M21 19H11" /> <path d="m3 8 4 4-4 4" />'),
  'insert-character': methodLucideIcon('<path d="M3 20h4.5a.5.5 0 0 0 .5-.5v-.282a.52.52 0 0 0-.247-.437 8 8 0 1 1 8.494-.001.52.52 0 0 0-.247.438v.282a.5.5 0 0 0 .5.5H21" />'),
  'emoji': methodLucideIcon('<path d="M15 10V9" /> <path d="M16.472 15a6 6 0 01-8.943 0" /> <path d="M9 10V9" /> <circle cx="12" cy="12" r="10" />'),
  'insert-time': methodLucideIcon('<circle cx="12" cy="12" r="10" /> <path d="M12 6v6h4" />'),
  'code-sample': methodLucideIcon('<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1" /> <path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />'),
  'link': methodLucideIcon('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /> <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />'),
  'image': methodLucideIcon('<rect width="18" height="18" x="3" y="3" rx="2" ry="2" /> <circle cx="9" cy="9" r="2" /> <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />'),
  'sort-amount-down-alt': methodLucideIcon('<path d="M15 3v18" /> <rect width="18" height="18" x="3" y="3" rx="2" /> <path d="M21 9H3" /> <path d="M21 15H3" />'),
  'customSave': methodLucideIcon('<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /> <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /> <path d="M7 3v4a1 1 0 0 0 1 1h7" />'),
  'chevron-down': methodLucideIcon('<path d="m6 9 6 6 6-6" />', 14),
  'text-color': methodLucideIcon('<g class="method-lucide-color-outline"><path d="M4 20h16" /> <path d="m6 16 6-12 6 12" /> <path d="M8 12h8" /></g><g class="method-lucide-color-glyph"><path d="M4 20h16" /> <path d="m6 16 6-12 6 12" /> <path d="M8 12h8" /></g><path class="tox-icon-text-color__color" d="M3 23h18v1H3z" fill="#000000" stroke="none" display="none" />'),
  'highlight-bg-color': methodLucideIcon('<g class="method-lucide-color-outline"><path d="m9 11-6 6v3h9l3-3" /> <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></g><g class="method-lucide-color-glyph"><path d="m9 11-6 6v3h9l3-3" /> <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></g><path class="tox-icon-highlight-bg-color__color" d="M3 23h18v1H3z" fill="#000000" stroke="none" display="none" />'),
  'forecolor': methodLucideIcon('<g class="method-lucide-color-outline"><path d="M4 20h16" /> <path d="m6 16 6-12 6 12" /> <path d="M8 12h8" /></g><g class="method-lucide-color-glyph"><path d="M4 20h16" /> <path d="m6 16 6-12 6 12" /> <path d="M8 12h8" /></g><path class="tox-icon-text-color__color" d="M3 23h18v1H3z" fill="#000000" stroke="none" display="none" />'),
  'backcolor': methodLucideIcon('<g class="method-lucide-color-outline"><path d="m9 11-6 6v3h9l3-3" /> <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></g><g class="method-lucide-color-glyph"><path d="m9 11-6 6v3h9l3-3" /> <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></g><path class="tox-icon-highlight-bg-color__color" d="M3 23h18v1H3z" fill="#000000" stroke="none" display="none" />'),
};

// AUTOSAVE
const doneTypingInterval = 7000;  // time in ms between end of typing and save

function getNow(): DateTime {
  const locale = document.getElementById('user-prefs').dataset.jslang;
  return DateTime.now().setLocale(locale);
}

function getDatetime(): string {
  const useIso = document.getElementById('user-prefs').dataset.isodate;
  if (useIso === '1') {
    const fullDatetime = getNow().toISO({ includeOffset: false });
    // now we remove the milliseconds from that string
    // 2021-04-23T18:57:28.633  ->  2021-04-23T18:57:28
    return fullDatetime.slice(0, -4);
  }
  return getNow().toLocaleString(DateTime.DATETIME_MED_WITH_WEEKDAY);
}

// ctrl-shift-D will add the date in the tinymce editor
function addDatetimeOnCursor(): void {
  tinymce.activeEditor.execCommand('mceInsertContent', false, `${getDatetime()} `);
}

function isOverCharLimit(): boolean {
  const body = tinymce.get(0).getBody();
  const text = tinymce.trim(body.innerText || body.textContent);
  return text.length > 1000000;
}

// user finished typing, save work
function doneTyping(): void {
  if (isOverCharLimit()) {
    alert('Too many characters!!! Cannot save properly!!!');
    return;
  }
  updateEntityBody(false);
}

// Object to hold control data for selected image
const tinymceEditImage = {
  selected: false,
  uploadId: 0,
  filename: 'unknown.png',
  reset: function(): void {
    this.selected = false;
    this.uploadId = 0;
    this.filename = 'unknown.png';
  },
};

// see issue about adding an interface for this object: https://github.com/tinymce/tinymce/issues/7982
interface TinyMCEBlobInfo {
  blob(): Blob;
  name(): string;
}

/**
 * This function handles image uploads dropped in the editor or uploaded with the Image plugin
 */
const imagesUploadHandler = (blobInfo: TinyMCEBlobInfo) => new Promise((resolve, reject) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dropzoneEl = document.getElementById('elabftw-dropzone') as any;
  const dropZone = dropzoneEl.dropzone;
  // when a file is added to dropZone (and uploaded), hook into the "complete" event
  // and reload uploadsDiv so we can grab the image url to replace the blob in the editor
  dropZone.on('complete', () => {
    if (dropZone.getUploadingFiles().length === 0 && dropZone.getQueuedFiles().length === 0) {
      reloadElements(['uploadsDiv']).then(() => {
        resolve(document.getElementById('last-uploaded-link').dataset.url);
      });
    }
  });
  // Edgecase for editing an image using tinymce ImageTools
  // Check if it was selected. This is set by an event hook below
  if (tinymceEditImage.selected === true) {
    // Note: confirm will trigger the SelectionChange event hook below again
    if (confirm(i18next.t('replace-edited-file'))) {
      const formData = new FormData();
      const newfilecontent = new File(
        [blobInfo.blob()],
        tinymceEditImage.filename,
        { lastModified: new Date().getTime(), type: blobInfo.blob().type },
      );
      formData.set('file', newfilecontent);
      // prevent the browser from redirecting us
      formData.set('extraParam', 'noRedirect');
      // because the upload id is set this will replace the file directly
      fetch(`api/v2/${entity.type}/${entity.id}/${Model.Upload}/${tinymceEditImage.uploadId}`, {
        method: 'POST',
        body: formData,
      }).then(resp => {
        const newId = getNewIdFromPostRequest(resp);
        // fetch info about the newly created upload
        return ApiC.getJson(`${entity.type}/${entity.id}/${Model.Upload}/${newId}`);
      }).then(json => {
        resolve(`app/download.php?f=${json.long_name}&storage=${json.storage}`);
        // save here because using the old real_name will not return anything from the db (status is archived now)
        updateEntityBody();
        reloadElements(['uploadsDiv']);
      });
    } else {
      // Revert changes if confirm is cancelled
      // ToDo: several times undo, e.g. if user rotated twice 90° but does not confirm the change
      tinymce.activeEditor.undoManager.undo();
      reject('Action cancelled');
    }
  // If the blob has no filename, ask for one. (Firefox edgecase: Embedded image in Data URL)
  } else if (typeof blobInfo.name() === 'undefined') {
    const filename = prompt('Enter filename with extension e.g. .jpeg');
    if (typeof filename !== 'undefined' && filename !== null) {
      const file = new File([blobInfo.blob()], filename, { lastModified: new Date().getTime(), type: blobInfo.blob().type }) as DropzoneFile;
      dropZone.addFile(file);
    } else {
      // Just disregard the edit if the name prompt is cancelled
      tinymce.activeEditor.undoManager.undo();
      reject('Action cancelled');
    }
  } else {
    dropZone.addFile(blobInfo.blob());
  }
});


/**
 * Stage 4J experiment editor scrolling:
 * - hover (not editing): wheel scrolls the page;
 * - caret in the editor: page stays fixed and the editor scrolls internally;
 * - editing state also enables the sticky toolbar CSS.
 */
function setupExperimentEditorScroll(editor: Editor): void {
  const editorRoot = editor.getContainer();
  const doc = editor.getDoc();
  let editing = false;

  const setEditing = (value: boolean): void => {
    editing = value;
    document.body.classList.toggle('experiment-editor-editing', value);
  };

  const scrollPage = (event: WheelEvent): void => {
    event.preventDefault();
    window.scrollBy(event.deltaX, event.deltaY);
  };

  const scrollEditor = (event: WheelEvent): void => {
    event.preventDefault();
    const scroller = doc.scrollingElement ?? doc.documentElement;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    const atTop = scroller.scrollTop <= 0 && event.deltaY < 0;
    const atBottom = scroller.scrollTop >= maxScroll - 1 && event.deltaY > 0;
    // Upward overflow at the top reveals the editor's first lines without
    // leaving edit mode. Downward overflow at the bottom may move the page
    // only far enough to show the next section's border/title, never its
    // table/toolbar.
    if (atTop) {
      window.scrollBy(0, event.deltaY);
      return;
    }
    if (atBottom) {
      const editorRect = editorRoot.getBoundingClientRect();
      const editorBottom = window.scrollY + editorRect.bottom;
      const maxPageY = Math.max(0, Math.round(editorBottom - (window.innerHeight - 110)));
      const remaining = maxPageY - window.scrollY;
      if (remaining > 0) {
        window.scrollBy(0, Math.min(event.deltaY, remaining));
      }
      return;
    }
    scroller.scrollTop = Math.max(0, scroller.scrollTop + event.deltaY);
  };

  // A click/tap inside the editor starts editing; hovering alone does not.
  editorRoot.addEventListener('mousedown', () => setEditing(true), true);
  doc.addEventListener('mousedown', () => setEditing(true), true);
  doc.addEventListener('keydown', () => setEditing(true), true);

  // TinyMCE renders menus/dialogs/tooltips in body-level portals. They are
  // editor UI even though they are outside editorRoot.
  const isEditorUi = (target: EventTarget | null): boolean => {
    if (!(target instanceof Node)) return false;
    if (editorRoot.contains(target)) return true;
    const element = target instanceof Element ? target : target.parentElement;
    return element?.closest('.tox-tinymce-aux, .tox-menu, .tox-collection, .tox-dialog, .tox-pop, .tox-silver-sink') !== null;
  };

  // Clicking/focusing outside the editor leaves editing mode.
  document.addEventListener('mousedown', (event) => {
    if (!isEditorUi(event.target)) setEditing(false);
  }, true);
  document.addEventListener('focusin', (event) => {
    if (!isEditorUi(event.target)) setEditing(false);
  }, true);

  // Wheel inside the iframe doesn't bubble to the parent document.
  doc.addEventListener('wheel', (event) => {
    if (editing) scrollEditor(event);
    else scrollPage(event);
  }, { passive: false });

  // Wheel over the toolbar/chrome of the editor.
  editorRoot.addEventListener('wheel', (event) => {
    if (event.target instanceof Node && doc.contains(event.target)) return;
    if (editing) scrollEditor(event);
    else scrollPage(event);
  }, { passive: false });

  // The body class is only needed while this editor is active.
  window.addEventListener('pagehide', () => setEditing(false));
}

// options for tinymce to pass to tinymce.init()
export function getTinymceBaseConfig(page: string): object {
  let plugins = 'accordion advlist anchor autolink autoresize table searchreplace code fullscreen insertdatetime charmap lists save image media link pagebreak codesample template mention visualblocks visualchars emoticons preview';
  let toolbar1 = 'preview | undo redo | styles fontsize bold italic underline strikethrough | alignleft aligncenter alignright alignjustify | superscript subscript | bullist numlist outdent indent | forecolor backcolor | charmap emoticons adddate | codesample | link | sort-table';
  let removedMenuItems = 'newdocument, image, anchor';
  let fileMenuItems = 'preview | print';
  if (page === 'edit') {
    fileMenuItems = 'restoredraft | saveAndGoBack ' + fileMenuItems;
    plugins += ' autosave';
    // add Image button in toolbar
    toolbar1 = toolbar1.replace('link |', 'link image |');
    // let Image in menu
    removedMenuItems = 'newdocument, anchor';
  }

  const isDark = isDarkTheme();
  const templateEndpoint = (entity.type === EntityType.Experiment || entity.type === EntityType.Template)
    ? EntityType.Template
    : EntityType.ItemType;
  const entityToolbar = document.getElementById('entityToolbar') as HTMLElement;
  let isToolbarSticky = false;
  if (entityToolbar) {
    document.documentElement.style.setProperty('--toolbar-height', `${entityToolbar.offsetHeight ?? 0}px`);
    isToolbarSticky = true;
  }

  // Experiment uses a tall bounded document viewport with its own internal
  // scroll; Method/Resource editors retain their current autoresize behavior.
  const isExperimentEditor = document.getElementById('experimentDocument')?.dataset.editable === '1';
  if (isExperimentEditor) {
    plugins = plugins.replace(' autoresize', '');
  }
  const bodyArea = document.getElementById('body_area') as HTMLTextAreaElement | null;
  const minHeight = isExperimentEditor
    ? Math.max(820, Math.round(window.innerHeight * 0.95))
    : (page === 'edit' && !bodyArea?.value.trim() ? 500 : 100);

  return {
    selector: '.mceditable',
    table_default_styles: {
      'min-width':'25%',
    },
    // The table width is changed when manipulating columns, the size of other columns is maintained.
    table_column_resizing: 'resizetable',
    browser_spellcheck: true,
    // location of the skin directory
    skin_url: isDark ? '/assets/tinymce_skins_dark' : '/assets/tinymce_skins',
    skin: isDark ? 'oxide-dark' : 'oxide',
    content_css: isDark ? ['/assets/tinymce_content_dark.min.css', '/assets/tinymce_content.min.css'] : ['/assets/tinymce_content.min.css'],
    // Prevent inserted images from overflowing the editor. See #5050.
    content_style: isExperimentEditor
      ? 'body { padding: 2rem 2.5rem !important; } @media (max-width: 767.98px) { body { padding: 1rem !important; } } img { max-width: 100%; height: auto; }'
      : 'img { max-width: 100%; height: auto; }',
    emoticons_database_url: 'assets/tinymce_emojis.js',
    // remove the "Upgrade" button
    promotion: false,
    autoresize_bottom_margin: 50,
    min_height: minHeight,
    // autoresize plugin will disallow manually resizing, but setting resize to true will make the scrollbar disappear
    //resize: true,
    plugins: plugins,
    pagebreak_split_block: true,
    pagebreak_separator: '<div class="page-break"></div>',
    toolbar1: toolbar1,
    // this addresses CVE-2024-29881, it defaults to true in 7.0, so can be removed in tiny 7.0 TODO
    convert_unsafe_embeds: true,
    // disable automatic h1 when using #
    text_patterns: false,
    removed_menuitems: removedMenuItems,
    image_caption: true,
    images_reuse_filename: false, // if set to true the src url gets a date appended
    images_upload_credentials: true,
    images_upload_handler: imagesUploadHandler,
    // use undocumented callback function to asynchronously get the templates
    // see https://github.com/tinymce/tinymce/issues/5637#issuecomment-624982699
    templates: (callback): void => {
      // add full param to get the body
      ApiC.getJson(`${templateEndpoint}?full=1`).then(json => {
        const res = [];
        json.forEach(tpl => {
          res.push({'title': tpl.title, 'description': '', 'content': tpl.body});
        });
        callback(res);
      });
    },
    contextmenu: false,
    paste_data_images: Boolean(page === 'edit'),
    // use the preprocessing function on paste event to fix the bgcolor attribute from libreoffice into proper background-color style
    paste_preprocess: function(plugin, args) {
      args.content = args.content.replaceAll('bgcolor="', 'style="background-color:');
    },
    // also add it to Filter.php in Attr.AllowedClasses
    codesample_languages: [
      {text: 'Bash', value: 'bash'},
      {text: 'C', value: 'c'},
      {text: 'C++', value: 'cpp'},
      {text: 'CSS', value: 'css'},
      {text: 'Diff', value: 'diff'},
      {text: 'Fortran', value: 'fortran'},
      {text: 'Go', value: 'go'},
      {text: 'Igor', value: 'igor'},
      {text: 'Java', value: 'java'},
      {text: 'JavaScript', value: 'javascript'},
      {text: 'Json', value: 'json'},
      {text: 'Julia', value: 'julia'},
      {text: 'Latex', value: 'latex'},
      {text: 'Lua', value: 'lua'},
      {text: 'Makefile', value: 'makefile'},
      {text: 'Matlab', value: 'matlab'},
      {text: 'Perl', value: 'perl'},
      {text: 'PHP', value: 'php'},
      {text: 'Python', value: 'python'},
      {text: 'R', value: 'r'},
      {text: 'Ruby', value: 'ruby'},
      {text: 'Rust', value: 'rust'},
      {text: 'SQL', value: 'sql'},
      {text: 'Tcl', value: 'tcl'},
      {text: 'VHDL', value: 'vhdl'},
      {text: 'YAML', value: 'yaml'},
    ],
    codesample_global_prismjs: true,
    language: document.getElementById('user-prefs').dataset.lang,
    charmap_append: [
      [0x2640, 'female sign'],
      [0x2642, 'male sign'],
      [0x25A1, 'white square'],
      [0x2702, 'black scissors'],
      [0x21BB, 'clockwise open circle arrow'],
    ],
    height: isExperimentEditor ? minHeight : '500',
    mentions: {
      // use # for autocompletion
      delimiter: ['#'],
      // get the source from json with get request
      source: function(query: string, process: (data) => void): void {
        query = escapeExtendedQuery(query);
        if (query.length < 1) {
          return;
        }
        // grab experiments and items
        const expjson = ApiC.getJson(`${EntityType.Experiment}?limit=12&scope=3&fastq=${query}`);
        const itemjson = ApiC.getJson(`${EntityType.Item}?limit=12&scope=3&fastq=${query}`);
        // and merge them into one
        Promise.all([expjson, itemjson]).then(values => {
          process(values[0].concat(values[1]));
        });
      },
      insert: function(selected): string {
        const endpoint = selected.type === 'items' ? 'items_links' : 'experiments_links';
        ApiC.post(`${entity.type}/${entity.id}/${endpoint}/${selected.id}`)
          .then(() => reloadElements(['linksDiv']));
        const category = selected.category_title ? `${selected.category_title} - `: '';
        return `<span><a href='${selected.page}?mode=view&id=${selected.id}'>${category}${selected.title}</a></span>`;
      },
    },
    mobile: {
      plugins: [ 'autolink', 'image', 'link', 'lists', 'save', 'table', 'mention' ],
    },
    // use a custom function for the save button in toolbar
    save_onsavecallback: (): Promise<void> => updateEntityBody(false),
    // keyboard shortcut to insert today's date at cursor in editor
    menu: {
      file: { title: 'File', items: fileMenuItems },
    },
    setup: (editor: Editor): void => {
      // holds the timer setTimeout function
      let typingTimer;
      // use event SkinLoaded instead of init so we're sure skinNode is present
      editor.on('SkinLoaded', () => {
        // prevent skin.min.css from changing appearance of .mce-preview-body element
        const skinNode = document.querySelector('[rel=stylesheet][href$="/skin.min.css"]') as HTMLLinkElement;
        const skinCSS = skinNode.sheet;
        Array.from(skinCSS.cssRules).forEach((rule, index) => {
          if (rule instanceof CSSStyleRule) {
            const selectors = rule.selectorText.split(',');
            const modifiedSelectors = selectors.map((selector) => selector.trim() + ':not(.mce-preview-body *)').join(',');
            rule.selectorText = modifiedSelectors;
            skinCSS.deleteRule(index);
            skinCSS.insertRule(rule.cssText, index);
          }
        });
      });
      // set default line height to 1 (is 1.4 for some reason)
      editor.on('init', () => {
        // doing this will give focus to the editor, which is OK for entities but on admin page it's not wanted, so avoid it
        if (page !== 'admin' && page !== 'sysconfig') {
          editor.execCommand('lineheight', false, '1');
        }
        // recalculate after the initial layout to avoid an oversized editor. See #7301.
        if (page === 'edit' && editor.plugins.autoresize) {
          window.requestAnimationFrame(() => editor.execCommand('mceAutoResize'));
        }
        if (isExperimentEditor) {
          setupExperimentEditorScroll(editor);
        }
      });
      // Hook into the blur event - Finalize potential changes to images if user clicks outside of editor
      editor.on('blur', () => {
        // this will trigger the images_upload_handler event hook defined further above
        editor.uploadImages();
      });
      // Hook into the SelectionChange event - This is to make sure we reset our control variable correctly
      editor.on('SelectionChange', () => {
        // Check if the user has selected an image
        if (editor.selection.getNode().tagName === 'IMG') {
          tinymceEditImage.selected = true;
          // Save all the details needed for replacing upload
          // Then check for and get those details when you are handling file uploads
          const selectedImage = (editor.selection.getNode() as HTMLImageElement);
          const searchParams = new URL(selectedImage.src).searchParams;
          // Get all the uploads from that entity
          ApiC.getJson(`${entity.type}/${entity.id}/${Model.Upload}`).then(json => {
            // Now find the one corresponding to the image selected in the body
            const upload = json.find(upload => upload.long_name === searchParams.get('f'));
            if (!upload) {
              return;
            }
            // Get id and filename (real_name) from this
            // this allows us to know which corresponding upload is selected so we can replace it if needed (after a crop for instance)
            tinymceEditImage.uploadId = upload.id;
            tinymceEditImage.filename = upload.real_name;
          });
        } else if (tinymceEditImage.selected === true) {
          // delay reset a bit so that images_upload_handler gets called first and can finish
          setTimeout(() => {
            tinymceEditImage.reset();
          }, 50);
        }
      });
      editor.on('GetContent', (e) => {
        // prevent tables width from being set to "auto" and cause pdf export issues (see #5601)
        e.content = e.content.replace(/(<table[^>]*?)\sstyle="[^"]*?width\s*:\s*auto;?[^"]*?"([^>]*?>)/gi, '$1$2');
        // fix internal links on pasting with shortcut (&amp; → &). see #6291
        e.content = e.content.replace(/href="([^"]*\.php\?mode=(?:view|edit)[^"]*?)&amp;([^"]*?)"/g, 'href="$1&$2"');
      });

      // floppy disk icon from COLLECTION: Zest Interface Icons LICENSE: MIT License AUTHOR: zest
      editor.ui.registry.addIcon('customSave', '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" clip-rule="evenodd" d="M4 5a1 1 0 0 1 1-1h2v3a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V4h.172a1 1 0 0 1 .707.293l2.828 2.828a1 1 0 0 1 .293.707V19a1 1 0 0 1-1 1h-1v-7a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v7H5a1 1 0 0 1-1-1V5Zm4 15h8v-6H8v6Zm6-16H9v2h5V4ZM5 2a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3V7.828a3 3 0 0 0-.879-2.12l-2.828-2.83A3 3 0 0 0 16.172 2H5Z" /></svg>'), // eslint-disable-line

      // add date+time button
      editor.ui.registry.addButton('adddate', {
        icon: 'insert-time',
        tooltip: 'Insert timestamp',
        onAction: function() {
          editor.insertContent(`${getDatetime()} `);
        },
      });
      // save and go back button for toolbar, inside "File" menu.
      editor.ui.registry.addMenuItem('saveAndGoBack', {
        text: i18next.t('save-and-go-back'),
        icon: 'customSave',
        onAction: () => {
          const btn = document.querySelector('[data-action="update-entity-body"][data-redirect="view"]') as HTMLButtonElement;
          // eslint-disable-next-line @typescript-eslint/no-unused-expressions
          btn ? btn.click() : editor.execCommand('mceSave');
        },
      });
      // some shortcuts
      editor.addShortcut('ctrl+shift+d', 'add date/time at cursor', addDatetimeOnCursor);
      editor.addShortcut('ctrl+=', 'subscript', () => editor.execCommand('subscript'));
      editor.addShortcut('ctrl+shift+=', 'superscript', () => editor.execCommand('superscript'));

      // on edit page there is an autosave triggered
      if (page === 'edit') {
        editor.on('keydown', () => clearTimeout(typingTimer));
        editor.on('keyup', () => {
          clearTimeout(typingTimer);
          if (document.getElementById('experimentDocument')) {
            document.dispatchEvent(new CustomEvent('elabftw:document-dirty', { detail: { field: 'body' } }));
            typingTimer = setTimeout(doneTyping, 1500);
          } else {
            typingTimer = setTimeout(doneTyping, doneTypingInterval);
          }
        });
      }

      // sort down icon from COLLECTION: Dazzle Line Icons LICENSE: CC Attribution License AUTHOR: Dazzle UI
      editor.ui.registry.addIcon('sort-amount-down-alt', '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M13 12h8m-8-4h8m-8 8h8M6 7v10m0 0-3-3m3 3 3-3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'), // eslint-disable-line
      // add toggle button for table sorting
      editor.ui.registry.addToggleButton('sort-table', {
        icon: 'sort-amount-down-alt',
        tooltip: 'sortable table',
        onAction: api => {
          const table = editor.selection.getNode().closest('table');
          if (table) {
            if (api.isActive()) {
              // unset sortable
              delete table.dataset.tableSort;
              api.setActive(false);
            } else {
              // show alert if table is not sortable
              if (!isSortable(table, true)) {
                editor.focus();
                return;
              }
              // set sortable
              table.dataset.tableSort = 'true';
              // here the top row could be reformatted automatically td -> th
              api.setActive(true);
            }
            editor.undoManager.add();
          }
          editor.focus();
        },
        onSetup: api => {
          // button is enabled only if table is selected
          // button is active (highlighted) only if table is set sortable
          api.setEnabled(false);

          const callback = event => {
            const table = event.element.closest('table');
            if (!table) {
              api.setEnabled(false);
              api.setActive(false);
              return;
            }

            // table is selected, enable button
            api.setEnabled(true);
            if (table.dataset.tableSort === 'true') {
              // table is set sortable, highlight button
              api.setActive(true);
              return;
            }
            api.setActive(false);
          };

          editor.on('NodeChange', callback);

          return () => {
            editor.off('NodeChange', callback);
          };
        },
      });
      // Stage 4I: Method Edit Template only. Register after the custom save/
      // sort icons so the Lucide map wins, while other editors keep defaults.
      if (document.getElementById('methodEdit') || document.getElementById('experimentDocument')?.dataset.editable === '1') {
        Object.entries(methodLucideIcons).forEach(([name, svg]) => {
          editor.ui.registry.addIcon(name, svg);
        });
        editor.on('init', () => {
          const bindColorGlyph = (label: string, swatchClass: string): void => {
            const splitButton = Array.from(document.querySelectorAll<HTMLElement>('.tox-split-button'))
              .find(button => button.getAttribute('aria-label')?.startsWith(label));
            const swatch = splitButton?.querySelector<SVGPathElement>(`.${swatchClass}`);
            const glyph = splitButton?.querySelector<SVGGElement>('.method-lucide-color-glyph');
            if (!swatch || !glyph) return;
            const sync = (): void => {
              glyph.style.stroke = swatch.getAttribute('fill') || 'currentColor';
            };
            new MutationObserver(sync).observe(swatch, { attributes: true, attributeFilter: ['fill'] });
            sync();
          };
          window.setTimeout(() => {
            bindColorGlyph('Text color', 'tox-icon-text-color__color');
            bindColorGlyph('Background color', 'tox-icon-highlight-bg-color__color');
          }, 0);
        });
      }
    },
    style_formats_merge: true,
    style_formats: [
      {
        title: 'Image Left',
        selector: 'img',
        styles: {
          'float': 'left',
          'margin': '0 10px 0 10px',
        },
      }, {
        title: 'Image Right',
        selector: 'img',
        styles: {
          'float': 'right',
          'margin': '0 0 10px 10px',
        },
      },
    ],
    // Experiment uses the Stage 4J editing-only sticky CSS instead of the
    // native fixed toolbar clone, which conflicts with the in-flow layout.
    toolbar_sticky: isToolbarSticky && !isExperimentEditor,
    toolbar_sticky_offset: isToolbarSticky ? ((document.querySelector<HTMLElement>('.sticky-navbar')?.offsetHeight ?? 0) + (entityToolbar?.offsetHeight ?? 0)) : 0,
    // render MathJax for TinyMCE preview
    init_instance_callback: (editor) => {
      editor.on('ExecCommand', (e) => {
        if (e.command == 'mcePreview') {
          // declaration as iFrame element required to avoid errors with getting srcdoc property
          const iframe = (document.querySelector('iframe.tox-dialog__iframe') as HTMLIFrameElement);
          if (iframe) {
            iframe.onload = async () => {
              const tinyDiv = document.createElement('div');
              tinyDiv.setAttribute('class', 'mce-content-body mce-preview-body');
              Array.from(iframe.contentDocument.body.childNodes).forEach((node) => {
                tinyDiv.append(node);
              });
              // iframe replaced with div element because MathJax otherwise doesn't render menus properly; see #5295
              iframe.replaceWith(tinyDiv);
              await MathJax.typesetPromise().catch(error => console.error(error));
            };
          }
        }
      });
    },
  };
}