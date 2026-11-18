/**
 * Serialized read-modify-write for Experiment metadata.
 *
 * Multiple 4J features own independent metadata keys (working spreadsheet,
 * local references). PATCH metadata replaces the whole JSON value, so two
 * stale snapshots can silently drop each other's changes. Serialize updates
 * in this page and re-read the server value immediately before each write.
 */
import { ApiC } from './api';

export type ExperimentMetadata = Record<string, unknown>;

const queues = new Map<string, Promise<ExperimentMetadata>>();

export async function updateExperimentMetadata(
  entityType: string,
  entityId: number | string,
  mutate: (metadata: ExperimentMetadata) => void,
): Promise<ExperimentMetadata> {
  const key = `${entityType}:${entityId}`;
  const previous = queues.get(key);
  const task = (previous ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      const current = await ApiC.getJson(`${entityType}/${entityId}`) as { metadata?: string | null };
      let metadata: ExperimentMetadata = {};
      try {
        const parsed = JSON.parse(current.metadata || '{}') as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          metadata = parsed as ExperimentMetadata;
        }
      } catch {
        // Keep an empty object rather than overwriting malformed metadata.
      }
      mutate(metadata);
      await ApiC.patch(`${entityType}/${entityId}`, {
        metadata: JSON.stringify(metadata),
        notifOnSaved: 0,
      });
      return metadata;
    });
  queues.set(key, task);
  try {
    return await task;
  } finally {
    if (queues.get(key) === task) queues.delete(key);
  }
}
