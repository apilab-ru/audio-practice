import './styles.css';
import './app/practice.css';
import { createApp } from 'vue';
import App from './app/App.vue';
import { createAppRouter } from './app/router';

const app = createApp(App);
app.use(createAppRouter());
app.mount('#root');
