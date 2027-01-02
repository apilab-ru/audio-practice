<script setup lang="ts">
import { AppNavigation } from '../../../shared/components/app-navigation';
import { useMicrophoneSettings } from '../../composables/use-microphone-settings';

const { devices, selected, isMissing, isSupported, loading, problem, allowAccess, select } =
  useMicrophoneSettings();
</script>

<template>
  <main class="practice-page settings-page">
    <h1>Settings</h1>
    <section class="practice-panel settings-microphone" aria-labelledby="microphone-heading">
      <h2 id="microphone-heading">Microphone</h2>
      <p id="microphone-description">
        Use the built-in or USB microphone while listening through Bluetooth headphones. Choosing a
        separate input skips the wait before the next phrase.
      </p>
      <div class="settings-input">
        <label for="microphone-input">Microphone input</label>
        <select
          id="microphone-input"
          :value="selected"
          aria-describedby="microphone-description"
          @change="select"
        >
          <option value="">System default</option>
          <option v-if="isMissing" :value="selected">
            {{ devices.length ? 'Saved microphone (unavailable)' : 'Saved microphone' }}
          </option>
          <option
            v-for="(device, index) in devices"
            :key="device.deviceId"
            :value="device.deviceId"
          >
            {{ device.label || `Microphone ${index + 1}` }}
          </option>
        </select>
      </div>
      <p v-if="!isSupported" role="status">This browser does not offer microphone selection.</p>
      <button
        v-else-if="!devices.length"
        class="practice-button"
        type="button"
        :disabled="loading"
        @click="allowAccess"
      >
        {{ loading ? 'Checking microphones…' : 'Allow microphone access' }}
      </button>
      <p v-if="problem" role="alert">{{ problem }}</p>
    </section>
  </main>
  <AppNavigation />
</template>

<style src="./settings-page.css"></style>
