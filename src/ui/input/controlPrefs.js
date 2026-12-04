/**
 * Réglages des commandes tactiles, persistés sur l'appareil.
 *
 *   controlPrefs.padSide   'left' (défaut) | 'right' : côté du joystick ;
 *                          les boutons d'action passent de l'autre côté.
 */
import { reactive, watch } from 'vue'

const STORAGE_KEY = 'voile-brise.controls'

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return { padSide: saved.padSide === 'right' ? 'right' : 'left' }
  } catch {
    return { padSide: 'left' }
  }
}

export const controlPrefs = reactive(loadPrefs())

watch(controlPrefs, (prefs) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ padSide: prefs.padSide }))
  } catch {
    // stockage indisponible : le réglage vaut pour la session
  }
})
