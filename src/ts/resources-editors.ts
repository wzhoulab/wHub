import i18next from './i18n';
import { notify } from './notify';

const csrf = (document.querySelector('meta[name=csrf-token]') as HTMLMetaElement | null)?.content ?? '';
const inputs = document.querySelectorAll<HTMLInputElement>('[data-resource-editor-userid]');
inputs.forEach((input) => {
  input.addEventListener('change', async () => {
    const value = input.checked ? 1 : 0;
    const targetId = input.dataset.resourceEditorLabel;
    const label = targetId ? document.querySelector<HTMLElement>(`[data-resource-editor-label-target="${targetId}"]`) : null;
    input.disabled = true;
    input.closest('label')?.classList.add('is-pending');
    try {
      const response = await fetch('resources-api.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({ action: 'editor_set', userid: Number(input.dataset.resourceEditorUserid), value }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Could not update Resources Editor.');
      if (label) {
        label.textContent = input.checked ? i18next.t('Resources Editor') : i18next.t('Viewer');
        label.classList.toggle('is-editor', input.checked);
      }
    } catch (error) {
      input.checked = !input.checked;
      notify.error(error instanceof Error ? error.message : 'Could not update Resources Editor.');
    } finally {
      input.disabled = false;
      input.closest('label')?.classList.remove('is-pending');
    }
  });
});
