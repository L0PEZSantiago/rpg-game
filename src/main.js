import { createApp } from 'vue'
import './ui/theme/index.css'
import App from './App.vue'
import router from './router'
import { vTip } from './ui/directives/tip'

// Planches de développement : `#ui-kit` (kit d'interface) et `#cave-lab` (rendu de grotte).
const devPage = import.meta.env.DEV ? window.location.hash : ''
let Root = App
if (devPage === '#ui-kit') Root = (await import('./ui/UiKitPreview.vue')).default
else if (devPage === '#cave-lab') Root = (await import('./ui/cave/CaveLab.vue')).default

const app = createApp(Root)

app.use(router)
app.directive('tip', vTip)

app.mount('#app')
