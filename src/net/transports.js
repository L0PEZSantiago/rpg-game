/**
 * Les moyens de relier les joueurs. Tous offrent la même chose :
 *
 *   const room = await transport.host(code)      // chez l'hôte : room.onpeer = (peer) => …, room.close()
 *   const peer = await transport.join(code)      // chez l'invité : un lien vers l'hôte
 *   peer.send(texte) ; peer.onmessage = (texte) => … ; peer.onclose = () => … ; peer.close()
 *
 * - webrtcTransport : par internet. Les données passent directement d'un joueur à l'autre (WebRTC) ;
 *   un service public de mise en relation (compatible PeerJS) sert seulement à échanger les adresses
 *   à partir du code de salon. Rien d'autre n'y transite : ni nom, ni sauvegarde.
 * - localTransport : entre deux onglets du même navigateur (essais, développement).
 * - memoryNetwork : en mémoire, pour les tests du moteur sans navigateur.
 *
 * Les messages longs (la campagne entière à l'arrivée d'un invité) sont découpés en morceaux.
 */

const CHUNK = 16000
let chunkSeq = 0

/** Découpe un message trop long pour un canal de données. */
export function frame(text) {
  if (text.length <= CHUNK) {
    return [text]
  }
  const id = `${Date.now().toString(36)}${(chunkSeq += 1).toString(36)}`
  const count = Math.ceil(text.length / CHUNK)
  return Array.from({ length: count }, (_, index) => `~${id}:${index}:${count}:${text.slice(index * CHUNK, (index + 1) * CHUNK)}`)
}

/** Recolle les morceaux ; rend le message complet, ou null tant qu'il en manque. */
export function createUnframer(maxLength = 40_000_000) {
  const pending = new Map()
  return (piece) => {
    if (typeof piece !== 'string' || piece[0] !== '~') {
      return piece
    }
    const match = /^~([0-9a-z]+):(\d+):(\d+):/.exec(piece)
    if (!match) {
      return null
    }
    const [head, id, indexText, countText] = match
    const index = Number(indexText)
    const count = Number(countText)
    if (count * CHUNK > maxLength || index >= count) {
      return null
    }
    let entry = pending.get(id)
    if (!entry) {
      entry = { parts: new Array(count), received: 0 }
      pending.set(id, entry)
      if (pending.size > 8) {
        pending.delete(pending.keys().next().value)
      }
    }
    if (entry.parts[index] === undefined) {
      entry.parts[index] = piece.slice(head.length)
      entry.received += 1
    }
    if (entry.received < count) {
      return null
    }
    pending.delete(id)
    return entry.parts.join('')
  }
}

/** Habille un canal brut (envoi de textes) en lien avec découpage et recollage. */
function wrapPeer(id, sendRaw, closeRaw) {
  const unframe = createUnframer()
  const peer = {
    id,
    open: true,
    onmessage: null,
    onclose: null,
    send(text) {
      if (!peer.open) {
        return false
      }
      try {
        for (const piece of frame(text)) {
          sendRaw(piece)
        }
        return true
      } catch {
        return false
      }
    },
    close() {
      if (!peer.open) {
        return
      }
      peer.open = false
      try {
        closeRaw()
      } catch {
        // déjà fermé
      }
      peer.onclose?.()
    },
    /** Appelé par le transport quand un morceau arrive. */
    receive(piece) {
      const text = unframe(piece)
      if (text != null) {
        peer.onmessage?.(text)
      }
    },
    /** Appelé par le transport quand le canal tombe. */
    dropped() {
      if (!peer.open) {
        return
      }
      peer.open = false
      peer.onclose?.()
    },
  }
  return peer
}

const randomId = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)

/* ── En mémoire (tests) ─────────────────────────────────────────────────────────────────── */

/** Un réseau en mémoire : plusieurs « appareils » dans le même programme. */
export function memoryNetwork() {
  const rooms = new Map()
  const later = (fn) => setTimeout(fn, 0)
  return {
    kind: 'memory',
    async host(code) {
      if (rooms.has(code)) {
        throw new Error('Ce salon existe déjà.')
      }
      const room = {
        code,
        onpeer: null,
        close() {
          rooms.delete(code)
        },
      }
      rooms.set(code, room)
      return room
    },
    async join(code) {
      const room = rooms.get(code)
      if (!room) {
        throw new Error('Salon introuvable.')
      }
      const id = randomId()
      let hostSide = null
      const guestSide = wrapPeer(
        'host',
        (piece) => later(() => hostSide.open && hostSide.receive(piece)),
        () => later(() => hostSide.dropped()),
      )
      hostSide = wrapPeer(
        id,
        (piece) => later(() => guestSide.open && guestSide.receive(piece)),
        () => later(() => guestSide.dropped()),
      )
      later(() => room.onpeer?.(hostSide))
      return guestSide
    },
  }
}

/* ── Entre onglets du même navigateur ───────────────────────────────────────────────────── */

export function localTransport() {
  const channelFor = (code) => new BroadcastChannel(`cvb-salon-${code}`)
  return {
    kind: 'local',
    async host(code) {
      const channel = channelFor(code)
      const peers = new Map()
      const room = {
        code,
        onpeer: null,
        close() {
          for (const peer of peers.values()) {
            peer.close()
          }
          channel.close()
        },
      }
      channel.onmessage = ({ data }) => {
        if (!data || data.to !== 'host') {
          return
        }
        if (data.kind === 'hello-host') {
          if (peers.has(data.from)) {
            return
          }
          const peer = wrapPeer(
            data.from,
            (piece) => channel.postMessage({ to: data.from, from: 'host', kind: 'data', piece }),
            () => channel.postMessage({ to: data.from, from: 'host', kind: 'bye' }),
          )
          peers.set(data.from, peer)
          const previous = peer.onclose
          peer.onclose = () => {
            peers.delete(data.from)
            previous?.()
          }
          channel.postMessage({ to: data.from, from: 'host', kind: 'welcome-link' })
          room.onpeer?.(peer)
        } else if (data.kind === 'data') {
          peers.get(data.from)?.receive(data.piece)
        } else if (data.kind === 'bye') {
          peers.get(data.from)?.dropped()
        }
      }
      return room
    },
    join(code) {
      return new Promise((resolve, reject) => {
        const channel = channelFor(code)
        const id = randomId()
        let peer = null
        const timer = setTimeout(() => {
          channel.close()
          reject(new Error('Salon introuvable.'))
        }, 3000)
        channel.onmessage = ({ data }) => {
          if (!data || data.to !== id) {
            return
          }
          if (data.kind === 'welcome-link' && !peer) {
            clearTimeout(timer)
            peer = wrapPeer(
              'host',
              (piece) => channel.postMessage({ to: 'host', from: id, kind: 'data', piece }),
              () => {
                channel.postMessage({ to: 'host', from: id, kind: 'bye' })
                channel.close()
              },
            )
            resolve(peer)
          } else if (data.kind === 'data') {
            peer?.receive(data.piece)
          } else if (data.kind === 'bye') {
            peer?.dropped()
            channel.close()
          }
        }
        channel.postMessage({ to: 'host', from: id, kind: 'hello-host' })
      })
    },
  }
}

/* ── Par internet : WebRTC, mis en relation par des serveurs publics ───────────────────────── */

/**
 * La mise en relation : quelques messages (les adresses réseau des deux joueurs, au format WebRTC)
 * passent par des serveurs publics et gratuits de messagerie (MQTT). Le jeu s'adresse à plusieurs à la
 * fois et retient le premier qui répond, pour ne pas dépendre d'un seul. Le sujet des messages est tiré
 * du code du salon (le code lui-même n'y figure pas) et leur contenu est chiffré avec une clé tirée du
 * code : ces serveurs ne voient passer ni nom, ni code, ni adresse lisible. Ensuite les données du jeu
 * vont directement d'un joueur à l'autre.
 *
 * Remplaçables sans toucher au code : localStorage « cvb.signal » (liste JSON d'adresses wss://…) et
 * « cvb.ice » (liste JSON de serveurs ICE, par exemple un relais TURN :
 * [{"urls":"turn:…","username":"…","credential":"…"}]).
 */
export const NET_DEFAULTS = {
  brokers: ['wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081', 'wss://broker.emqx.io:8084/mqtt'],
  ice: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
  topic: 'chroniques-voile-brise/v1',
}

function netSetting(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

const toHex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

/** Le sujet et la clé d'un salon, tirés de son code. */
async function roomSecrets(code) {
  const subtle = globalThis.crypto?.subtle
  const text = new TextEncoder().encode(`${NET_DEFAULTS.topic}:${code}`)
  if (!subtle) {
    // sans chiffrement possible (page non sécurisée) : sujet tiré du code tout de même
    let hash = 2166136261
    for (const byte of text) hash = Math.imul(hash ^ byte, 16777619)
    return { topic: `${NET_DEFAULTS.topic}/${(hash >>> 0).toString(16)}`, key: null }
  }
  const topic = `${NET_DEFAULTS.topic}/${toHex(await subtle.digest('SHA-256', text)).slice(0, 32)}`
  const material = await subtle.importKey('raw', text, 'PBKDF2', false, ['deriveKey'])
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt: new TextEncoder().encode('voile-brise-salon'), iterations: 60000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { topic, key }
}

async function seal(key, message) {
  const text = JSON.stringify(message)
  if (!key) return `0${text}`
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)))
  return `1${toBase64(iv)}.${toBase64(data)}`
}

async function unseal(key, text) {
  try {
    if (text[0] === '0') return key ? null : JSON.parse(text.slice(1))
    if (text[0] !== '1' || !key) return null
    const [iv, data] = text.slice(1).split('.')
    const plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(data))
    return JSON.parse(new TextDecoder().decode(plain))
  } catch {
    // un message d'un autre salon, abîmé ou d'une autre version : ignoré
    return null
  }
}

/**
 * Le canal de mise en relation d'un salon. `mailbox` : la boîte de ce participant ('host' pour l'hôte,
 * un identifiant au hasard pour un invité). Rend { send(to, message), onmessage, close() } ; chaque
 * message part par tous les serveurs joints, et n'est livré qu'une fois.
 */
export async function openSignal(code, mailbox, { brokers = netSetting('cvb.signal', NET_DEFAULTS.brokers), connect, persistent = false } = {}) {
  const { topic, key } = await roomSecrets(code)
  const connectBroker = connect ?? (await import('./mqtt.js')).connectMqtt
  const attempts = brokers.map((url) => connectBroker(url, { timeout: 7000 }).then((client) => ({ url, client })).catch(() => ({ url, client: null })))
  // le premier serveur qui répond suffit pour commencer ; les autres rejoignent en route
  const clients = []
  const seen = new Set()
  const signal = {
    onmessage: null,
    get servers() {
      return clients.length
    },
    async send(to, message) {
      const text = await seal(key, { ...message, id: randomId(), from: mailbox })
      for (const client of clients) client.publish(`${topic}/${to}`, text)
    },
    close() {
      signal.closed = true
      for (const client of clients) client.close()
    },
  }
  /** Un salon ouvert longtemps (l'hôte) se réinscrit auprès d'un serveur qui a lâché, sans presser. */
  const retry = (url, delay) => {
    if (!persistent || signal.closed) return
    setTimeout(() => {
      if (signal.closed) return
      connectBroker(url, { timeout: 7000 })
        .then((client) => join(url, client))
        .catch(() => retry(url, Math.min(delay * 2, 60000)))
    }, delay)
  }
  const join = (url, client) => {
    if (!client) {
      retry(url, 15000)
      return
    }
    if (signal.closed) {
      client.close()
      return
    }
    clients.push(client)
    client.onclose = () => {
      const index = clients.indexOf(client)
      if (index >= 0) clients.splice(index, 1)
      retry(url, 5000)
    }
    client.subscribe(`${topic}/${mailbox}`, async (text) => {
      const message = await unseal(key, text)
      if (!message?.id || seen.has(message.id)) return
      seen.add(message.id)
      if (seen.size > 500) seen.delete(seen.values().next().value)
      signal.onmessage?.(message)
    })
  }
  await new Promise((resolve, reject) => {
    let pending = attempts.length
    for (const attempt of attempts) {
      attempt.then(({ url, client }) => {
        join(url, client)
        pending -= 1
        if (client || clients.length) resolve()
        else if (!pending) {
          // personne ne répond : on n'insiste pas en arrière-plan
          signal.closed = true
          reject(new Error('Aucun service de mise en relation ne répond : vérifie ta connexion à internet.'))
        }
      })
    }
  })
  // laisser au serveur le temps d'enregistrer l'abonnement avant le premier message
  await new Promise((resolve) => setTimeout(resolve, 300))
  return signal
}

function waitIceGathering(connection, timeout = 3000) {
  return new Promise((resolve) => {
    if (connection.iceGatheringState === 'complete') {
      resolve()
      return
    }
    const timer = setTimeout(resolve, timeout)
    connection.addEventListener('icegatheringstatechange', () => {
      if (connection.iceGatheringState === 'complete') {
        clearTimeout(timer)
        resolve()
      }
    })
  })
}

/** Surveille un canal de données : il tombe si la connexion échoue ou se ferme. */
function linkChannel(connection, channel, id) {
  const peer = wrapPeer(
    id,
    (piece) => channel.send(piece),
    () => {
      channel.close()
      connection.close()
    },
  )
  channel.onmessage = (event) => peer.receive(event.data)
  channel.onclose = () => peer.dropped()
  let lostTimer = null
  connection.addEventListener('connectionstatechange', () => {
    const state = connection.connectionState
    if (state === 'failed' || state === 'closed') {
      peer.dropped()
    } else if (state === 'disconnected') {
      // une coupure brève se rattrape toute seule ; au-delà, le lien est perdu
      clearTimeout(lostTimer)
      lostTimer = setTimeout(() => connection.connectionState === 'disconnected' && peer.dropped(), 8000)
    } else if (state === 'connected') {
      clearTimeout(lostTimer)
    }
  })
  return peer
}

export function webrtcTransport() {
  const iceServers = () => netSetting('cvb.ice', NET_DEFAULTS.ice)
  return {
    kind: 'webrtc',
    async host(code) {
      const signal = await openSignal(code, 'host', { persistent: true })
      const connections = new Map()
      const room = {
        code,
        onpeer: null,
        close() {
          room.closed = true
          signal.close()
          for (const connection of connections.values()) connection.close()
        },
      }
      signal.onmessage = async (message) => {
        if (message.kind === 'knock') {
          // un invité vérifie que le salon existe avant de tout préparer
          signal.send(message.from, { kind: 'here' })
          return
        }
        if (message.kind !== 'offer' || !message.sdp || connections.has(message.from)) {
          return
        }
        const connection = new RTCPeerConnection({ iceServers: iceServers() })
        connections.set(message.from, connection)
        connection.ondatachannel = ({ channel }) => {
          const ready = () => {
            const peer = linkChannel(connection, channel, message.from)
            const previous = peer.onclose
            peer.onclose = () => {
              connections.delete(message.from)
              previous?.()
            }
            room.onpeer?.(peer)
          }
          if (channel.readyState === 'open') ready()
          else channel.onopen = ready
        }
        try {
          await connection.setRemoteDescription({ type: 'offer', sdp: message.sdp })
          await connection.setLocalDescription(await connection.createAnswer())
          await waitIceGathering(connection)
          await signal.send(message.from, { kind: 'answer', sdp: connection.localDescription.sdp })
        } catch {
          connection.close()
          connections.delete(message.from)
        }
      }
      return room
    },
    async join(code) {
      const me = randomId()
      const signal = await openSignal(code, me)
      let connection = null
      try {
        // le salon existe-t-il ? (réponse en une seconde ou deux)
        let again = null
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            clearInterval(again)
            reject(new Error('Salon introuvable : vérifie le code, et que l’hôte a bien ouvert la partie.'))
          }, 10000)
          signal.onmessage = (message) => {
            if (message.kind === 'here') {
              clearTimeout(timer)
              clearInterval(again)
              resolve()
            }
          }
          const knock = () => !signal.closed && signal.send('host', { kind: 'knock' })
          knock()
          again = setInterval(knock, 2500)
        })
        connection = new RTCPeerConnection({ iceServers: iceServers() })
        const channel = connection.createDataChannel('jeu', { ordered: true })
        await connection.setLocalDescription(await connection.createOffer())
        await waitIceGathering(connection)
        const answered = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('L’hôte ne répond pas.')), 15000)
          signal.onmessage = (message) => {
            if (message.kind === 'answer' && message.sdp) {
              clearTimeout(timer)
              resolve(message.sdp)
            }
          }
        })
        await signal.send('host', { kind: 'offer', sdp: connection.localDescription.sdp })
        await connection.setRemoteDescription({ type: 'answer', sdp: await answered })
        await new Promise((resolve, reject) => {
          if (channel.readyState === 'open') {
            resolve()
            return
          }
          const timer = setTimeout(
            () => reject(new Error('Connexion impossible avec l’hôte : vos réseaux ne se laissent pas joindre directement. Essayez un autre réseau (partage de connexion, autre box).')),
            15000,
          )
          channel.onopen = () => {
            clearTimeout(timer)
            resolve()
          }
        })
        return linkChannel(connection, channel, 'host')
      } catch (error) {
        connection?.close()
        throw error
      } finally {
        signal.close()
      }
    },
  }
}

/* ── Codes de salon et identité de l'appareil ───────────────────────────────────────────── */

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Un code de salon de six signes, sans lettres qu'on confond (O et 0, I et 1…). */
export function newRoomCode(length = 6) {
  const values = new Uint32Array(length)
  globalThis.crypto.getRandomValues(values)
  return Array.from(values, (value) => CODE_ALPHABET[value % CODE_ALPHABET.length]).join('')
}

/** Un code tapé par un joueur, mis au propre (majuscules, sans espace ni tiret). */
export function normalizeRoomCode(text) {
  return String(text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12)
}

/**
 * L'identifiant stable de cet appareil : il permet de retrouver son personnage dans une campagne.
 * Deux onglets du même navigateur partagent l'appareil ; pour les essais, « ?appareil=b » dans
 * l'adresse fait passer un onglet pour un autre appareil.
 */
export function deviceId() {
  const key = 'cvb.device'
  const pretend = new URLSearchParams(globalThis.location?.search ?? '').get('appareil')
  if (pretend) {
    return `essai-${pretend.slice(0, 20)}`
  }
  try {
    let id = globalThis.localStorage?.getItem(key)
    if (!id) {
      id = globalThis.crypto?.randomUUID?.() ?? `${randomId()}${randomId()}`
      globalThis.localStorage?.setItem(key, id)
    }
    return id
  } catch {
    return `${randomId()}${randomId()}`
  }
}
