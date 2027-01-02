import { computed, onUnmounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { loadWordClip } from '../../offline/api/word-clips';

export type ClipId = string | null;

interface WordClips {
  playable: ComputedRef<boolean[]>;
  play: (position: number) => void;
}

/** Load the clips of the shown words before a tap, because iOS blocks sound that starts later. */
export function useWordClips(clipIds: Ref<readonly ClipId[]>): WordClips {
  const player = new Audio();
  const urls = ref<Record<string, string>>({});
  const playable = computed(() => clipIds.value.map((id) => Boolean(id && urls.value[id])));
  let loading: AbortController | undefined;

  /** Stop the sound and release the clips of the previous phrase. */
  function release(): void {
    loading?.abort();
    player.pause();
    player.removeAttribute('src');
    Object.values(urls.value).forEach((url): void => URL.revokeObjectURL(url));
    urls.value = {};
  }

  /** Load one clip. A word without its clip stays plain text. */
  async function load(id: string, signal: AbortSignal): Promise<void> {
    const clip = await loadWordClip(id, signal).catch((): undefined => undefined);

    if (clip && !signal.aborted) urls.value[id] = URL.createObjectURL(clip);
  }

  /** Play a word from the start. It replaces the word that is playing. */
  function play(position: number): void {
    const id = clipIds.value[position];

    if (!id || !urls.value[id]) return;

    player.src = urls.value[id];
    void player.play().catch((): undefined => undefined);
  }

  watch(
    clipIds,
    (ids): void => {
      release();
      const current = new AbortController();
      loading = current;
      new Set(ids).forEach((id): void => {
        if (id) void load(id, current.signal);
      });
    },
    { immediate: true },
  );

  onUnmounted(release);

  return { playable, play };
}
