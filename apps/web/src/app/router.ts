import { nextTick } from 'vue';
import { createRouter, createWebHashHistory, type Router, type RouterHistory } from 'vue-router';
import { CatalogPage } from '../catalog/pages/catalog-page';
import { SongDetailPage } from '../catalog/pages/song-detail-page';
import { DownloadsPage } from '../offline/pages/downloads-page';
import { SettingsPage } from '../settings/pages/settings-page';

const uploadsPage = (): Promise<typeof import('../uploads/pages/uploads-page')> =>
  import('../uploads/pages/uploads-page');

const practicePage = (): Promise<typeof import('../practice/pages/practice-page')> =>
  import('../practice/pages/practice-page');

const karaokePage = (): Promise<typeof import('../karaoke/pages/karaoke-page')> =>
  import('../karaoke/pages/karaoke-page');

const audioLab = (): Promise<typeof import('../audio-spike/components/audio-spike-page')> =>
  import('../audio-spike/components/audio-spike-page');

/** Load lazy Vite source modules so the development worker can cache their URLs. */
export async function loadDevelopmentRoutes(): Promise<void> {
  await Promise.all([practicePage(), karaokePage(), uploadsPage(), audioLab()]);
}

/** Connect the catalog pages and the audio lab. */
export function createAppRouter(history: RouterHistory = createWebHashHistory()): Router {
  const router = createRouter({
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
      {
        path: '/songs/:songId/practice',
        name: 'practice',
        component: () => practicePage().then(({ PracticePage }) => PracticePage),
      },
      {
        path: '/songs/:songId/karaoke',
        name: 'karaoke',
        component: () => karaokePage().then(({ KaraokePage }) => KaraokePage),
      },
      { path: '/downloads', name: 'downloads', component: DownloadsPage },
      { path: '/settings', name: 'settings', component: SettingsPage },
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

  let finishTransition: (() => void) | undefined;

  router.beforeResolve((to, from): Promise<void> | void => {
    if (
      to.path === from.path ||
      !from.matched.length ||
      typeof document.startViewTransition !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    return new Promise<void>((resolve): void => {
      document.startViewTransition((): Promise<void> => {
        resolve();

        return new Promise<void>((done): void => {
          finishTransition = done;
        });
      });
    });
  });

  router.afterEach(async (): Promise<void> => {
    await nextTick();
    finishTransition?.();
    finishTransition = undefined;
  });

  router.onError((): void => {
    finishTransition?.();
    finishTransition = undefined;
  });

  return router;
}
