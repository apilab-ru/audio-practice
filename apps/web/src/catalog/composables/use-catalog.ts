import { isCatalogPreviewEnabled } from '../../shared/api/catalog-config';
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { listCatalogSongs, type CatalogFilters } from '../api/catalog-client';
import { previewCatalog } from '../data/preview-catalog';
import { fromApiSong, type CatalogSong } from '../models/catalog-song';

interface CatalogState {
  options: Ref<readonly CatalogSong[]>;
  results: ComputedRef<readonly CatalogSong[]>;
  loading: Ref<boolean>;
  failed: Ref<boolean>;
  retry: () => void;
}

/** Apply catalog filters to the preview records. */
function previewResults({ q, album, genre }: CatalogFilters): CatalogSong[] {
  const term = q?.trim().toLowerCase() ?? '';

  return previewCatalog.filter(
    (song) =>
      (!term ||
        song.title.toLowerCase().includes(term) ||
        song.artist.toLowerCase().includes(term)) &&
      (!genre || song.genres.some(({ key }) => key === genre)) &&
      (!album || song.album === album),
  );
}

/** Load filter options and results, and cancel requests when filters change. */
export function useCatalog(filters: ComputedRef<CatalogFilters>): CatalogState {
  const catalogPreviewEnabled = isCatalogPreviewEnabled();
  const options = ref<readonly CatalogSong[]>(catalogPreviewEnabled ? previewCatalog : []);
  const songs = ref<readonly CatalogSong[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const attempt = ref(0);
  const results = computed(() => {
    if (catalogPreviewEnabled) return previewResults(filters.value);

    return songs.value;
  });

  if (!catalogPreviewEnabled) {
    watch(
      [filters, attempt],
      async ([activeFilters], _, onCleanup): Promise<void> => {
        const request = new AbortController();
        onCleanup((): void => request.abort());
        const unfiltered = listCatalogSongs(
          options.value.length ? activeFilters : {},
          request.signal,
        );
        const filtered =
          !options.value.length && Object.values(activeFilters).some(Boolean)
            ? listCatalogSongs(activeFilters, request.signal)
            : unfiltered;
        loading.value = true;
        failed.value = false;

        try {
          const [all, matches] = await Promise.all([unfiltered, filtered]);

          if (request.signal.aborted) return;

          if (!options.value.length) options.value = all.map(fromApiSong);

          songs.value = matches.map(fromApiSong);
        } catch {
          if (!request.signal.aborted) failed.value = true;
        } finally {
          if (!request.signal.aborted) loading.value = false;
        }
      },
      { immediate: true },
    );
  }

  return {
    options,
    results,
    loading,
    failed,
    retry: (): void => {
      attempt.value++;
    },
  };
}
