import { createRouter, createWebHashHistory, type Router, type RouterHistory } from 'vue-router';
import { CatalogPage } from '../catalog/pages/catalog-page';
import { SongDetailPage } from '../catalog/pages/song-detail-page';
import { DownloadsPage } from '../offline/pages/downloads-page';

const uploadsPage = (): Promise<typeof import('../uploads/pages/uploads-page')> =>
  import('../uploads/pages/uploads-page');

const audioLab = (): Promise<typeof import('../audio-spike/components/audio-spike-page')> =>
  import('../audio-spike/components/audio-spike-page');

/** Connect the catalog pages and the audio lab. */
export function createAppRouter(history: RouterHistory = createWebHashHistory()): Router {
  return createRouter({
    history,
    routes: [
      {
        path: '/',
        redirect: () => ({ name: navigator.onLine ? 'catalog' : 'downloads' }),
      },
      {
        path: '/catalog',
        name: 'catalog',
        component: CatalogPage,
      },
      {
        path: '/songs/:songId',
        name: 'song',
        component: SongDetailPage,
      },
      { path: '/downloads', name: 'downloads', component: DownloadsPage },
      {
        path: '/lab',
        name: 'audio-lab',
        component: () => audioLab().then(({ AudioSpikePage }) => AudioSpikePage),
      },
      {
        path: '/uploads',
        name: 'uploads',
        component: () => uploadsPage().then(({ UploadsPage }) => UploadsPage),
      },
      { path: '/:pathMatch(.*)*', redirect: { name: 'catalog' } },
    ],
    scrollBehavior: (to, from, savedPosition) => {
      if (to.path === from.path) return savedPosition ?? false;

      return savedPosition ?? { top: 0 };
    },
  });
}
