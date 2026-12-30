import { ref, watch, type Ref } from 'vue';
import { loadProgress } from '../storage/practice-progress';

/** Read the cue where the learner stopped in a song. */
export function useLessonPosition(songId: Ref<string>): Ref<string | undefined> {
  const cueId = ref<string>();

  watch(
    songId,
    async (id, _, onCleanup): Promise<void> => {
      let current = true;
      onCleanup((): void => {
        current = false;
      });
      cueId.value = undefined;

      try {
        const progress = await loadProgress(id);

        if (current) cueId.value = progress.cueId;
      } catch {
        // The subtitles remain usable without the saved position.
      }
    },
    { immediate: true },
  );

  return cueId;
}
