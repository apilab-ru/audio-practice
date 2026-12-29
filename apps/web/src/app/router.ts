import { createRouter, createWebHashHistory, type Router, type RouterHistory } from 'vue-router';

const catalogPage = (): Promise<typeof import('../catalog/pages/catalog-page')> =>
  import('../catalog/pages/catalog-page');

const songPage = (): Promise<typeof import('../catalog/pages/song-detail-page')> =>
  import('../catalog/pages/song-detail-page');

const audioLab = (): Promise<typeof import('../audio-spike/components/audio-spike-page')> =>
  import('../audio-spike/components/audio-spike-page');

/** Connect the catalog pages and the audio lab. */
export function createAppRouter(history: RouterHistory = createWebHashHistory()): Router {
  return createRouter({
    history,
    routes: [
      { path: '/', redirect: { name: 'catalog' } },
      {
        path: '/catalog',
        name: 'catalog',
        component: () => catalogPage().then(({ CatalogPage }) => CatalogPage),
      },
      {
        path: '/songs/:songId',
        name: 'song',
        component: () => songPage().then(({ SongDetailPage }) => SongDetailPage),
      },
      {
        path: '/lab',
        name: 'audio-lab',
        component: () => audioLab().then(({ AudioSpikePage }) => AudioSpikePage),
      },
      { path: '/:pathMatch(.*)*', redirect: { name: 'catalog' } },
    ],
    scrollBehavior: (to, from, savedPosition) => {
      if (to.path === from.path) return savedPosition ?? false;

      return savedPosition ?? { top: 0 };
    },
  });
}
