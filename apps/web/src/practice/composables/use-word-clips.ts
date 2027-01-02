import { computed, onUnmounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { loadWordClip } from '../../offline/api/word-clips';
import { unlockPlayer } from '../audio/cue-player';
import type { SoundReadiness } from '../audio/sound-recovery';

export type ClipId = string | null;

interface WordClips {
  playable: ComputedRef<boolean[]>;
  play: (position: number) => Promise<void>;
}

/** Load the clips of the shown words before a tap, because iOS blocks sound that starts later. */
export function useWordClips(clipIds: Ref<readonly ClipId[]>, sound: SoundReadiness): WordClips {
  const player = new Audio();
  const urls = ref<Record<string, string>>({});
  const playable = computed(() => clipIds.value.map((id) => Boolean(id && urls.value[id])));
  let loading: AbortController | undefined;
  let request = 0;

  /** Stop the sound and release the clips of the previous phrase. */
  function release(): void {
    request++;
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

  /** Play a word from the start when the sound is ready. It replaces the previous word. */
  async function play(position: number): Promise<void> {
    const id = clipIds.value[position];

    if (!id || !urls.value[id]) return;

    const current = ++request;
    player.src = urls.value[id];

    if (!sound.isReady()) {
      unlockPlayer(player);
      await sound.ready();

      if (current !== request) return;
    }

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
