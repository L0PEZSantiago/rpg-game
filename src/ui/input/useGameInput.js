import { onBeforeUnmount, onMounted, ref } from 'vue'
import { createMoveRepeater } from './moveRepeater'
import { moveFocus, topOverlay } from './spatialNav'

/**
 * Entrées de jeu unifiées : clavier, pad tactile et manette.
 *
 * - Clavier : flèches + ZQSD / WASD (touches physiques, quel que soit le
 *   clavier), maintien = déplacement continu cadencé.
 * - Manette (Gamepad API) : croix ou stick gauche pour se déplacer ; dès qu'une
 *   fenêtre est ouverte, la croix déplace le focus et A valide, B ferme.
 *
 * options :
 *   move(dx, dy)   — tente un pas sur la carte
 *   canMove()      — vrai si le héros peut marcher (pas de combat, pas de fenêtre)
 *   stepMs()       — le délai entre deux pas du héros (vitesse de marche : la même en maintenant ou en martelant)
 *   actions        — { interact, dismiss, cycleTarget, inventory, skills, passives, stats, quests, menu }
 */
const KEY_DIRECTIONS = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
}

const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, SELECT: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 }
const STICK_DEADZONE = 0.5
const FOCUS_FIRST_DELAY = 320
const FOCUS_INTERVAL = 150

function isTypingTarget(target) {
  const tag = target?.tagName?.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable
}

export function useGameInput({ move, canMove, stepMs = () => 190, actions = {} }) {
  const gamepadConnected = ref(false)

  const repeater = createMoveRepeater((dx, dy) => {
    if (!canMove()) {
      repeater.releaseAll()
      return
    }
    move(dx, dy)
  }, { interval: stepMs })

  /* ── Clavier ── */
  function onKeydown(event) {
    const dir = KEY_DIRECTIONS[event.code]
    if (!dir || event.ctrlKey || event.metaKey || event.altKey) return
    if (isTypingTarget(event.target) || event.target?.getAttribute?.('role') === 'combobox') return
    if (!canMove()) return
    event.preventDefault()
    if (event.repeat) return
    repeater.press(event.code, dir[0], dir[1])
  }

  function onKeyup(event) {
    if (KEY_DIRECTIONS[event.code]) repeater.release(event.code)
  }

  /* ── Manette ── */
  let frame = null
  let previousButtons = []
  let focusDir = null
  let focusNextAt = 0

  function readDirection(pad) {
    const pressed = (index) => Boolean(pad.buttons[index]?.pressed)
    if (pressed(PAD.UP)) return [0, -1]
    if (pressed(PAD.DOWN)) return [0, 1]
    if (pressed(PAD.LEFT)) return [-1, 0]
    if (pressed(PAD.RIGHT)) return [1, 0]
    const x = pad.axes[0] ?? 0
    const y = pad.axes[1] ?? 0
    if (Math.max(Math.abs(x), Math.abs(y)) < STICK_DEADZONE) return null
    return Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)]
  }

  function confirm(overlay) {
    if (!overlay) {
      actions.interact?.()
      return
    }
    const focused = document.activeElement
    if (focused && overlay.contains(focused) && focused !== overlay) focused.click()
    else moveFocus(overlay, 0, 1)
  }

  function back(overlay) {
    if (!overlay) return
    if (overlay.matches('.rpg-modal, .rpg-select__pop')) {
      const target = overlay.matches('.rpg-select__pop') ? document.activeElement : window
      target?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    } else if (!overlay.matches('.overlay-combat, .overlay-end')) {
      overlay.click()
    }
  }

  function pollGamepad(now) {
    frame = requestAnimationFrame(pollGamepad)
    const pad = [...(navigator.getGamepads?.() ?? [])].find((entry) => entry?.connected)
    if (!pad) return

    const overlay = topOverlay()
    const dir = readDirection(pad)

    if (!overlay && canMove()) {
      focusDir = null
      if (dir) repeater.press('gamepad', dir[0], dir[1])
      else repeater.release('gamepad')
    } else {
      repeater.release('gamepad')
      const key = dir ? `${dir[0]},${dir[1]}` : null
      if (!key) focusDir = null
      else if (overlay && (key !== focusDir || now >= focusNextAt)) {
        focusNextAt = now + (key !== focusDir ? FOCUS_FIRST_DELAY : FOCUS_INTERVAL)
        focusDir = key
        moveFocus(overlay, dir[0], dir[1])
      }
    }

    const justPressed = (index) => Boolean(pad.buttons[index]?.pressed) && !previousButtons[index]
    // un message passager (piège ou bonus de coffre) se referme d'abord, avec A ou B
    if ((justPressed(PAD.A) || justPressed(PAD.B)) && actions.dismiss?.()) {
      previousButtons = pad.buttons.map((button) => button.pressed)
      return
    }
    if (justPressed(PAD.A)) confirm(overlay)
    if (justPressed(PAD.B)) back(overlay)
    if (!overlay) {
      if (justPressed(PAD.X)) actions.inventory?.()
      if (justPressed(PAD.Y)) actions.skills?.()
      if (justPressed(PAD.LB)) actions.passives?.()
      if (justPressed(PAD.RB)) actions.stats?.()
      if (justPressed(PAD.SELECT)) actions.quests?.()
      if (justPressed(PAD.START)) actions.menu?.()
      if (justPressed(PAD.L3) || justPressed(PAD.R3)) actions.cycleTarget?.()
    }
    previousButtons = pad.buttons.map((button) => button.pressed)
  }

  function refreshGamepad() {
    const connected = [...(navigator.getGamepads?.() ?? [])].some((entry) => entry?.connected)
    gamepadConnected.value = connected
    document.documentElement.classList.toggle('using-gamepad', connected)
    if (connected && frame == null) {
      frame = requestAnimationFrame(pollGamepad)
    } else if (!connected && frame != null) {
      cancelAnimationFrame(frame)
      frame = null
      previousButtons = []
      repeater.release('gamepad')
    }
  }

  const releaseAll = () => repeater.releaseAll()

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('keyup', onKeyup)
    window.addEventListener('blur', releaseAll)
    window.addEventListener('gamepadconnected', refreshGamepad)
    window.addEventListener('gamepaddisconnected', refreshGamepad)
    refreshGamepad()
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('keyup', onKeyup)
    window.removeEventListener('blur', releaseAll)
    window.removeEventListener('gamepadconnected', refreshGamepad)
    window.removeEventListener('gamepaddisconnected', refreshGamepad)
    if (frame != null) cancelAnimationFrame(frame)
    repeater.releaseAll()
    document.documentElement.classList.remove('using-gamepad')
  })

  return {
    gamepadConnected,
    /** À brancher sur le pad tactile. */
    pressDirection: (dx, dy) => repeater.press('touch', dx, dy),
    releaseDirection: () => repeater.release('touch'),
    releaseAll,
  }
}
