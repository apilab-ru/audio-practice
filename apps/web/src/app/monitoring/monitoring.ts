import * as Sentry from '@sentry/vue';
import { nextTick, type App } from 'vue';
import type { Router } from 'vue-router';
import { redact } from './redact';

const PRODUCTION_TRACE_RATE = 0.1;

/** Turn off each data category. The type makes a new category fail the type check. */
const NO_PRIVATE_DATA = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  hostName: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies Sentry.ExhaustiveDataCollection;

/** Report errors, traces, and logs when the build has a Sentry DSN. */
export function startMonitoring(app: App, router: Router): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;

  if (!dsn) return;

  const replay = Sentry.replayIntegration({
    maskAllText: true,
    maskAllInputs: true,
    blockAllMedia: true,
    beforeAddRecordingEvent: redact,
  });

  Sentry.init({
    app,
    dsn,
    environment: import.meta.env.MODE,
    dataCollection: NO_PRIVATE_DATA,
    integrations: [
      Sentry.browserTracingIntegration({ router }),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
      replay,
    ],
    tracesSampleRate: import.meta.env.PROD ? PRODUCTION_TRACE_RATE : 1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1,
    beforeSend: redact,
    beforeSendSpan: redact,
    beforeSendLog: redact,
  });
  // Replay events do not pass through beforeSend.
  Sentry.addEventProcessor(redact);

  router.afterEach((to) => {
    Sentry.setTag('songId', to.params.songId ? String(to.params.songId) : undefined);
  });
  pauseReplayDuringSearch(router, replay);
}

/** Stop the recording while the address, which replay stores as is, has search text. */
function pauseReplayDuringSearch(
  router: Router,
  replay: ReturnType<typeof Sentry.replayIntegration>,
): void {
  router.beforeEach((to) => {
    if (to.query.q) void replay.stop();
  });
  router.afterEach((to, from) => {
    if (!from.query.q || to.query.q) return;

    // The old page links also contain the search text. Wait until they are gone.
    void nextTick(() => replay.startBuffering());
  });
}
