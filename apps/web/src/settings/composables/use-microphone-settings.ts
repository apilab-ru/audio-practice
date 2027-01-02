import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from 'vue';
import {
  describeMicrophoneProblem,
  listMicrophones,
  readMicrophonePreference,
  revealMicrophones,
  saveMicrophonePreference,
} from '../../speech/microphone-devices';

interface MicrophoneSettings {
  devices: Ref<MediaDeviceInfo[]>;
  selected: Ref<string>;
  isMissing: ComputedRef<boolean>;
  isSupported: boolean;
  loading: Ref<boolean>;
  problem: Ref<string>;
  allowAccess: () => Promise<void>;
  select: (event: Event) => void;
}

/** Load available inputs and keep the selected microphone on this device. */
export function useMicrophoneSettings(): MicrophoneSettings {
  const mediaDevices = navigator.mediaDevices;
  const isSupported =
    typeof mediaDevices?.enumerateDevices === 'function' &&
    typeof mediaDevices.getUserMedia === 'function';
  const devices = ref<MediaDeviceInfo[]>([]);
  const selected = ref(readMicrophonePreference());
  const isMissing = computed(
    () => !!selected.value && !devices.value.some(({ deviceId }) => deviceId === selected.value),
  );
  const loading = ref(false);
  const problem = ref('');
  let request = 0;
  let asking = false;

  /** Read the inputs again when the browser reports a hardware change. */
  async function refresh(): Promise<void> {
    if (asking) return;

    const current = ++request;
    loading.value = true;

    try {
      const inputs = await listMicrophones();

      if (current === request) devices.value = inputs;
    } catch {
      if (current === request) problem.value = 'The microphone list could not be loaded.';
    } finally {
      if (current === request) loading.value = false;
    }
  }

  /** Request permission only after the learner selects the access button. */
  async function allowAccess(): Promise<void> {
    const current = ++request;
    asking = true;
    loading.value = true;
    problem.value = '';

    try {
      const inputs = await revealMicrophones();

      if (current === request) devices.value = inputs;
    } catch (cause) {
      if (current === request) problem.value = describeMicrophoneProblem(cause).message;
    } finally {
      asking = false;

      if (current === request) loading.value = false;
    }
  }

  /** Change the menu selection only when the browser stores the preference. */
  function select(event: Event): void {
    const input = event.target as HTMLSelectElement;

    try {
      saveMicrophonePreference(input.value);
      selected.value = input.value;
      problem.value = '';
    } catch {
      input.value = selected.value;
      problem.value = 'The microphone choice could not be saved in this browser.';
    }
  }

  onMounted((): void => {
    if (!isSupported) return;

    mediaDevices.addEventListener('devicechange', refresh);
    void refresh();
  });
  onUnmounted((): void => {
    request++;
    mediaDevices?.removeEventListener('devicechange', refresh);
  });

  return { devices, selected, isMissing, isSupported, loading, problem, allowAccess, select };
}
