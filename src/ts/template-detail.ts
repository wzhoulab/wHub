/**
 * Stage 4C: template detail actions (body-only experiment creation and SOP preview).
 */
import { ApiC } from './api';
import { on } from './handlers';
import { showModalAndFocusFirstInput } from './common';

on('open-template-create', (el: HTMLElement) => {
  const modal = document.getElementById('templateCreateExperimentModal');
  if (!modal) return;
  const form = document.getElementById('templateCreateExperimentForm') as HTMLFormElement | null;
  const titleInput = document.getElementById('templateCreateExperimentTitle') as HTMLInputElement | null;
  if (form) form.dataset.templateId = el.dataset.templateId ?? '';
  if (titleInput) titleInput.value = el.dataset.templateTitle ?? '';
  showModalAndFocusFirstInput('#templateCreateExperimentModal');
});

on('create-experiment-from-template', async (el: HTMLElement, event: Event) => {
  event.preventDefault();
  const form = el.closest('form') as HTMLFormElement | null;
  if (!form) return;
  const titleInput = form.querySelector<HTMLInputElement>('#templateCreateExperimentTitle');
  const projectSelect = form.querySelector<HTMLSelectElement>('#templateCreateExperimentProject');
  const params: Record<string, string | number> = {
    title: titleInput?.value ?? '',
    template: Number(form.dataset.templateId),
  };
  if (projectSelect?.value) params.project_id = Number(projectSelect.value);
  const id = await ApiC.post2location('experiments', params);
  window.location.href = `experiments.php?mode=view&id=${id}`;
});

const sopSelect = document.getElementById('templateSopSelect') as HTMLSelectElement | null;
const sopEmbed = document.getElementById('templateSopEmbed') as HTMLEmbedElement | null;
const sopOpen = document.getElementById('templateSopOpen') as HTMLAnchorElement | null;

sopSelect?.addEventListener('change', () => {
  const url = sopSelect.value;
  if (sopEmbed) sopEmbed.src = url;
  if (sopOpen) sopOpen.href = url;
});
