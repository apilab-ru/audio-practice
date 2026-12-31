<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';

interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(element: HTMLElement, config: { type: 'standard'; size: 'large' }): void;
}

const emit = defineEmits<{ credential: [value: string] }>();
const target = ref<HTMLElement>();
const status = ref<'loading' | 'ready' | 'failed' | 'unconfigured'>('loading');
const clientId = String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '');

onMounted((): void => loadGoogleButton());

/** Load Google's browser client and render the official sign-in button. */
function loadGoogleButton(): void {
  if (!clientId) {
    status.value = 'unconfigured';

    return;
  }

  const googleWindow = window as Window & { google?: { accounts: { id: GoogleIdentity } } };

  /** Render the button if the view is still mounted. */
  function render(): void {
    const identity = googleWindow.google?.accounts.id;

    if (!target.value) return;

    if (!identity) {
      status.value = 'failed';

      return;
    }

    identity.initialize({
      client_id: clientId,
      callback: ({ credential }): void => emit('credential', credential),
    });
    identity.renderButton(target.value, { type: 'standard', size: 'large' });
    status.value = 'ready';
  }

  if (googleWindow.google?.accounts.id) {
    render();

    return;
  }

  let script = document.querySelector<HTMLScriptElement>('#google-identity-client');

  if (!script) {
    script = document.createElement('script');
    script.id = 'google-identity-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    document.head.append(script);
  }

  script.addEventListener('load', render, { once: true });
  script.addEventListener(
    'error',
    (): void => {
      script?.remove();
      status.value = 'failed';
    },
    { once: true },
  );
}
</script>

<template>
  <div ref="target"></div>
  <LoadingSkeleton v-if="status === 'loading'" layout="button" label="Loading Google sign-in…" />
  <p v-else-if="status === 'unconfigured'">Google sign-in is unavailable on this site.</p>
  <template v-else-if="status === 'failed'">
    <p role="alert">Google sign-in could not load.</p>
    <button type="button" class="practice-button" @click="loadGoogleButton">Retry</button>
  </template>
</template>
