import { createApp } from 'vue'
import './ui/theme/index.css'
import App from './App.vue'
import router from './router'
import { vTip } from './ui/directives/tip'

// Planche de démonstration du kit UI : `#ui-kit` (développement uniquement).
const showUiKit = import.meta.env.DEV && window.location.hash === '#ui-kit'
const Root = showUiKit ? (await import('./ui/UiKitPreview.vue')).default : App

const app = createApp(Root)

app.use(router)
app.directive('tip', vTip)

app.mount('#app')
