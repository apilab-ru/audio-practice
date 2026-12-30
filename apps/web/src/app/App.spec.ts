import { afterEach, describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import App from './App.vue';
import { createAppRouter } from './router';

describe('App', () => {
  afterEach((): void => {
    vi.unstubAllEnvs();
  });
  it('opens the catalog on the default route in preview mode', async () => {
    vi.stubEnv('VITE_CATALOG_PREVIEW', 'true');
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    const wrapper = mount(App, { global: { plugins: [router] } });

    expect(wrapper.get('h1').text()).toBe('Find a song');
    expect(wrapper.text()).toContain('Morning Train');
  });

  it('keeps the audio spike available on its own route', async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push('/lab');
    const wrapper = mount(App, { global: { plugins: [router] } });

    expect(wrapper.get('h1').text()).toBe('Audio practice lab');
    expect(wrapper.find('input[accept=".lrc,.txt,text/plain"]').exists()).toBe(true);
  });
});
