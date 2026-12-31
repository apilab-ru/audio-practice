import './styles.css';
import './app/practice.css';
import { createApp } from 'vue';
import App from './app/App.vue';
import { startMonitoring } from './app/monitoring';
import { createAppRouter, loadDevelopmentRoutes } from './app/router';
import { prepareOfflineLibrary } from './offline/api/offline-library';

const app = createApp(App);
const router = createAppRouter();
startMonitoring(app, router);
app.use(router);
app.mount('#root');

prepareOfflineLibrary(import.meta.env.DEV ? loadDevelopmentRoutes : undefined);
