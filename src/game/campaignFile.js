/**
 * Le fichier d'une campagne, pour la passer d'un appareil à un autre ou d'un joueur à un autre.
 *
 * Le texte produit est le même, qu'on le télécharge en fichier ou qu'on le copie-colle :
 *
 *   CVB1:<base64 de gzip(JSON)>
 *
 * Le JSON porte l'identité de la campagne (campaignId), son compteur de sauvegardes (saveCount),
 * la date de l'export et la campagne elle-même (snapshot, telle qu'elle est enregistrée).
 * Un JSON non compressé est accepté aussi.
 *
 * Ce module emballe et déballe, rien de plus : il ne dépend ni du moteur ni de l'interface.
 * Ce qu'il rend vient de l'extérieur — à l'appelant de le charger par hydrateRun et de le
 * contrôler (runProblems) avant d'en faire une partie.
 */

export const CAMPAIGN_FILE_FORMAT = 'chroniques-du-voile-brise/campagne'
export const CAMPAIGN_FILE_VERSION = 1

const PREFIX = 'CVB1:'
/** Au-delà, ce n'est pas une campagne : on ne tente même pas de lire. */
const MAX_TEXT_LENGTH = 8 * 1024 * 1024
const MAX_JSON_LENGTH = 16 * 1024 * 1024
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/
/** Une campagne ne contient que des chemins du jeu (/assets/…) : tout lien vers l'extérieur est suspect. */
const OUTSIDE_LINK = /^\s*(?:(?:https?|ftp|wss?|file|data|blob|javascript|vbscript|intent|capacitor|app|chrome):|\/\/|\\\\)/i

/** Des noms qu'aucune campagne ne contient et qui servent à détourner un programme JavaScript. */
const RIGGED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export const isCampaignId = (value) => typeof value === 'string' && ID_PATTERN.test(value)

export function newCampaignId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }
  const part = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')
  return `${part()}-${part()}-${Date.now().toString(36)}`
}

function bytesToBase64(bytes) {
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

function base64ToBytes(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Décompresse en s'arrêtant dès que le résultat dépasse `limit` caractères (fichier piégé). */
async function gunzip(bytes, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    text += decoder.decode(value, { stream: true })
    if (text.length > limit) {
      await reader.cancel()
      throw new Error('trop gros')
    }
  }
  return text + decoder.decode()
}

/** Premier lien vers l'extérieur trouvé dans les textes de la campagne, ou null. */
function outsideLinkIn(value, depth = 0) {
  if (typeof value === 'string') {
    return OUTSIDE_LINK.test(value) ? value : null
  }
  if (!value || typeof value !== 'object' || depth > 64) {
    return null
  }
  for (const entry of Array.isArray(value) ? value : Object.values(value)) {
    const found = outsideLinkIn(entry, depth + 1)
    if (found) {
      return found
    }
  }
  return null
}

/**
 * Le texte à partager pour une campagne.
 * `snapshot` est la campagne telle qu'enregistrée ; ses minuteurs (clock) ne voyagent pas.
 */
export async function encodeCampaignFile({ campaignId, saveCount = 0, snapshot, exportedAt = new Date().toISOString() }) {
  // ni les minuteurs, ni la discussion du groupe : elle ne quitte pas la session
  const { clock: _clock, chat: _chat, ...campaign } = snapshot
  const json = JSON.stringify({
    format: CAMPAIGN_FILE_FORMAT,
    formatVersion: CAMPAIGN_FILE_VERSION,
    campaignId,
    saveCount,
    exportedAt,
    snapshot: campaign,
  })
  if (typeof CompressionStream === 'undefined') {
    return json
  }
  return PREFIX + bytesToBase64(await gzip(json))
}

const refuse = (reason) => ({ ok: false, reason })

/**
 * Lit un texte reçu. Rend { ok: true, campaignId, saveCount, exportedAt, snapshot }
 * ou { ok: false, reason } avec une raison à montrer telle quelle au joueur.
 */
export async function decodeCampaignFile(input) {
  if (typeof input !== 'string') {
    return refuse('Aucun texte à lire.')
  }
  // trim retire aussi la marque d'encodage (BOM) que certains \u00E9diteurs posent en t\u00EAte de fichier
  const text = input.trim()
  if (!text) {
    return refuse('Le fichier est vide.')
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return refuse('Ce fichier est trop gros pour être une campagne.')
  }

  let json
  if (text.startsWith(PREFIX)) {
    try {
      // un copier-coller peut avoir ajouté des retours à la ligne
      json = await gunzip(base64ToBytes(text.slice(PREFIX.length).replace(/\s+/g, '')), MAX_JSON_LENGTH)
    } catch {
      return refuse('Le code est incomplet ou abîmé. Recopie-le en entier.')
    }
  } else if (text.startsWith('{')) {
    json = text
  } else {
    return refuse('Ce texte n’est pas une campagne exportée par le jeu.')
  }

  let data
  let rigged = false
  try {
    data = JSON.parse(json, (key, value) => {
      rigged ||= RIGGED_KEYS.has(key)
      return value
    })
  } catch {
    return refuse('Le fichier est abîmé : impossible de le lire.')
  }
  if (rigged) {
    return refuse('Ce fichier a été modifié à la main : import refusé.')
  }
  if (!data || typeof data !== 'object' || data.format !== CAMPAIGN_FILE_FORMAT) {
    return refuse('Ce fichier n’est pas une campagne exportée par le jeu.')
  }
  if (!Number.isInteger(data.formatVersion) || data.formatVersion < 1) {
    return refuse('Le fichier est abîmé : version illisible.')
  }
  if (data.formatVersion > CAMPAIGN_FILE_VERSION) {
    return refuse('Cette campagne vient d’une version plus récente du jeu. Mets le jeu à jour pour l’importer.')
  }
  if (!isCampaignId(data.campaignId)) {
    return refuse('Le fichier est abîmé : identifiant de campagne illisible.')
  }
  if (!data.snapshot || typeof data.snapshot !== 'object' || Array.isArray(data.snapshot)) {
    return refuse('Le fichier est abîmé : la campagne n’y est pas.')
  }
  if (outsideLinkIn(data.snapshot)) {
    return refuse('Ce fichier contient des liens vers l’extérieur du jeu : il a été modifié, import refusé.')
  }

  return {
    ok: true,
    campaignId: data.campaignId,
    saveCount: Number.isInteger(data.saveCount) && data.saveCount >= 0 ? data.saveCount : 0,
    exportedAt: typeof data.exportedAt === 'string' && !Number.isNaN(Date.parse(data.exportedAt)) ? data.exportedAt : null,
    snapshot: data.snapshot,
  }
}

/** Nom de fichier proposé au téléchargement : voile-brise-campagne-de-brann-2026-12-04.txt */
export function campaignFileName(title, date = new Date()) {
  const slug = String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  const day = Number.isNaN(date.getTime()) ? '' : `-${date.toISOString().slice(0, 10)}`
  return `voile-brise-${slug || 'campagne'}${day}.txt`
}
