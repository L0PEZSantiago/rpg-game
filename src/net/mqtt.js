/**
 * Un client MQTT minimal (version 3.1.1, qualité de service 0) sur WebSocket : juste ce qu'il faut pour
 * échanger quelques messages de mise en relation par un serveur public, sans bibliothèque.
 *
 *   const client = await connectMqtt('wss://broker.example:8084/mqtt')
 *   client.subscribe('sujet', (texte) => …)
 *   client.publish('sujet', 'texte')
 *   client.close()
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function remainingLength(length) {
  const bytes = []
  do {
    let byte = length % 128
    length = Math.floor(length / 128)
    if (length > 0) byte |= 0x80
    bytes.push(byte)
  } while (length > 0)
  return bytes
}

function utf8Field(text) {
  const data = encoder.encode(text)
  return [data.length >> 8, data.length & 0xff, ...data]
}

function packet(type, body) {
  return new Uint8Array([type, ...remainingLength(body.length), ...body])
}

/** Lit les paquets complets d'un flux d'octets (un message WebSocket peut en contenir plusieurs, ou une partie). */
function createReader(onPacket) {
  let buffer = new Uint8Array(0)
  return (chunk) => {
    const merged = new Uint8Array(buffer.length + chunk.length)
    merged.set(buffer)
    merged.set(chunk, buffer.length)
    buffer = merged
    for (;;) {
      if (buffer.length < 2) return
      let length = 0
      let multiplier = 1
      let index = 1
      let byte
      do {
        if (index >= buffer.length) return
        byte = buffer[index]
        length += (byte & 0x7f) * multiplier
        multiplier *= 128
        index += 1
      } while (byte & 0x80)
      if (buffer.length < index + length) return
      onPacket(buffer[0], buffer.subarray(index, index + length))
      buffer = buffer.slice(index + length)
    }
  }
}

export function connectMqtt(url, { timeout = 8000, keepAlive = 30 } = {}) {
  return new Promise((resolve, reject) => {
    let socket
    try {
      socket = new WebSocket(url, 'mqtt')
    } catch (error) {
      reject(error)
      return
    }
    socket.binaryType = 'arraybuffer'
    const handlers = new Map()
    let packetId = 1
    let connected = false
    let ping = null
    const timer = setTimeout(() => {
      if (!connected) {
        try {
          socket.close()
        } catch {
          // déjà fermé
        }
        reject(new Error(`Serveur ${url} injoignable.`))
      }
    }, timeout)

    const client = {
      url,
      onclose: null,
      subscribe(topic, handler) {
        handlers.set(topic, handler)
        packetId = (packetId % 65535) + 1
        socket.send(packet(0x82, [packetId >> 8, packetId & 0xff, ...utf8Field(topic), 0]))
      },
      unsubscribe(topic) {
        handlers.delete(topic)
        packetId = (packetId % 65535) + 1
        if (socket.readyState === WebSocket.OPEN) socket.send(packet(0xa2, [packetId >> 8, packetId & 0xff, ...utf8Field(topic)]))
      },
      publish(topic, text) {
        if (socket.readyState !== WebSocket.OPEN) return false
        socket.send(packet(0x30, [...utf8Field(topic), ...encoder.encode(text)]))
        return true
      },
      close() {
        clearInterval(ping)
        if (socket.readyState === WebSocket.OPEN) socket.send(new Uint8Array([0xe0, 0]))
        try {
          socket.close()
        } catch {
          // déjà fermé
        }
      },
    }

    const read = createReader((header, body) => {
      const type = header & 0xf0
      if (type === 0x20) {
        if (body[1] !== 0) {
          clearTimeout(timer)
          reject(new Error(`Serveur ${url} : connexion refusée (${body[1]}).`))
          return
        }
        connected = true
        clearTimeout(timer)
        ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send(new Uint8Array([0xc0, 0])), (keepAlive * 1000) / 2)
        resolve(client)
      } else if (type === 0x30) {
        const topicLength = (body[0] << 8) | body[1]
        const topic = decoder.decode(body.subarray(2, 2 + topicLength))
        // qualité de service 0 : pas d'identifiant de paquet
        const qos = (header >> 1) & 0x03
        const start = 2 + topicLength + (qos > 0 ? 2 : 0)
        handlers.get(topic)?.(decoder.decode(body.subarray(start)))
      }
    })

    socket.onopen = () => {
      const clientId = `cvb${Math.random().toString(36).slice(2, 12)}`
      const body = [...utf8Field('MQTT'), 4, 0x02, keepAlive >> 8, keepAlive & 0xff, ...utf8Field(clientId)]
      socket.send(packet(0x10, body))
    }
    socket.onmessage = (event) => read(new Uint8Array(event.data))
    socket.onerror = () => {
      if (!connected) {
        clearTimeout(timer)
        reject(new Error(`Serveur ${url} injoignable.`))
      }
    }
    socket.onclose = () => {
      clearInterval(ping)
      if (!connected) {
        clearTimeout(timer)
        reject(new Error(`Serveur ${url} injoignable.`))
      }
      client.onclose?.()
    }
  })
}
