import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { newCampaignId } from './campaignFile'
import { campaignSummary, hydrateRun } from './engine'

const DB_STORAGE_KEY = 'rpg.sqlite.binary'
/** Nombre de campagnes que l'on peut garder côte à côte (la place du navigateur est comptée). */
export const MAX_CAMPAIGNS = 6

/*
 * Enregistrer une campagne, c'est réécrire toute la base sur l'appareil : d'autant plus long
 * qu'il y a de campagnes. Or le jeu enregistre à chaque pas. La base en mémoire est donc mise à
 * jour tout de suite, et l'écriture sur l'appareil attend que les actions cessent de s'enchaîner
 * (WRITE_DELAY), sans jamais attendre plus de WRITE_MAX_WAIT. Elle est faite sans délai quand
 * la page se ferme, se recharge ou passe à l'arrière-plan.
 */
const WRITE_DELAY = 400
const WRITE_MAX_WAIT = 2000

let sql = null
let db = null
/** Vrai tant que la dernière écriture sur l'appareil a échoué (place pleine, stockage interdit). */
let storageFailed = false
let writeTimer = null
let writeDueBy = 0
let storageListener = null

function uint8ToBase64(uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < uint8Array.length; i += chunkSize) {
    const chunk = uint8Array.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

function base64ToUint8(base64String) {
  const binary = atob(base64String)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/*
 * Les tables :
 *   campaigns       — les campagnes enregistrées, une ligne par emplacement. Seule table de
 *                     sauvegarde encore écrite. `save_count` compte les enregistrements d'une
 *                     campagne : il sert à reconnaître, à l'import, laquelle de deux copies est
 *                     la plus avancée. `summary` permet de lister sans tout relire.
 *   campaign_state  — l'unique sauvegarde des versions d'avant les emplacements.
 *   save_state      — l'unique sauvegarde d'avant le coop (un seul héros).
 *   meta            — repères internes : quelle ancienne sauvegarde a déjà été reprise.
 *   run_history     — chroniques des parties terminées.
 *
 * campaign_state et save_state ne sont plus jamais écrites ni effacées : une ancienne version
 * du jeu y retrouve sa partie, dans l'état où elle était quand elle a été reprise. À l'ouverture,
 * si l'une des deux a changé depuis (une ancienne version a rejoué), sa partie est reprise dans
 * un emplacement — voir adoptLegacySave.
 */
function ensureSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS save_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaign_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      summary TEXT NOT NULL,
      save_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS run_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      class_id TEXT NOT NULL,
      level INTEGER NOT NULL,
      result TEXT NOT NULL,
      note TEXT
    );
  `)
  // `party` : tous les personnages de la campagne (une chronique d'avant n'en a pas)
  if (!queryMany('PRAGMA table_info(run_history)').some((column) => column.name === 'party')) {
    db.run('ALTER TABLE run_history ADD COLUMN party TEXT')
  }
}

/**
 * Écrit la base sur l'appareil, tout de suite. Rend false si l'appareil refuse (plus de place,
 * par exemple). Emporte au passage l'enregistrement de campagne qui attendait son tour.
 */
function persistDbToLocalStorage() {
  if (!db) {
    return false
  }
  const carriedSave = writeTimer !== null
  clearTimeout(writeTimer)
  writeTimer = null
  try {
    localStorage.setItem(DB_STORAGE_KEY, uint8ToBase64(db.export()))
    storageFailed = false
  } catch {
    storageFailed = true
  }
  if (carriedSave) {
    storageListener?.(!storageFailed)
  }
  return !storageFailed
}

/** Programme l'écriture sur l'appareil d'une campagne qui vient d'être enregistrée en mémoire. */
function scheduleWrite() {
  const now = Date.now()
  if (writeTimer === null) {
    writeDueBy = now + WRITE_MAX_WAIT
  }
  clearTimeout(writeTimer)
  writeTimer = setTimeout(persistDbToLocalStorage, Math.max(0, Math.min(WRITE_DELAY, writeDueBy - now)))
}

/**
 * Écrit sur l'appareil, sans attendre, la campagne qui attendait son tour (rien à faire sinon).
 * Appelé de lui-même quand la page se ferme ou passe à l'arrière-plan.
 */
export function flushDatabase() {
  if (writeTimer !== null) {
    persistDbToLocalStorage()
  }
}

/**
 * `listener(ok)` est appelé après chaque écriture sur l'appareil d'une campagne enregistrée par
 * saveCampaign : ok est false si l'appareil l'a refusée (la campagne n'est alors qu'en mémoire).
 */
export function onCampaignWritten(listener) {
  storageListener = listener
}

function queryOne(sqlQuery, params = {}) {
  const statement = db.prepare(sqlQuery)
  statement.bind(params)
  const hasRow = statement.step()
  const row = hasRow ? statement.getAsObject() : null
  statement.free()
  return row
}

function queryMany(sqlQuery, params = {}) {
  const statement = db.prepare(sqlQuery)
  statement.bind(params)
  const rows = []
  while (statement.step()) {
    rows.push(statement.getAsObject())
  }
  statement.free()
  return rows
}

function getMeta(key) {
  return queryOne('SELECT value FROM meta WHERE key = $key', { $key: key })?.value ?? null
}

function setMeta(key, value) {
  db.run('INSERT INTO meta (key, value) VALUES ($key, $value) ON CONFLICT(key) DO UPDATE SET value = excluded.value', {
    $key: key,
    $value: String(value),
  })
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Le résumé d'une campagne enregistrée, ou null si elle est illisible par cette version du jeu. */
function summaryOf(snapshot) {
  try {
    const run = hydrateRun(snapshot)
    return run ? campaignSummary(run) : null
  } catch {
    return null
  }
}

/**
 * Reprend dans un emplacement la partie laissée par une ancienne version du jeu (une seule
 * sauvegarde, dans campaign_state ou save_state). Ne fait rien si elle a déjà été reprise et
 * n'a pas changé depuis. Les anciennes tables ne sont pas touchées.
 *
 * Si une ancienne version a rejoué entre-temps :
 *   - l'emplacement issu de la reprise précédente n'a pas servi depuis → il est mis à jour ;
 *   - il a servi (les deux versions ont chacune avancé) → la partie arrive dans un nouvel
 *     emplacement, pour ne rien écraser.
 */
function adoptLegacySave() {
  const plural = queryOne('SELECT payload, updated_at FROM campaign_state WHERE id = 1')
  const single = queryOne('SELECT payload, updated_at FROM save_state WHERE id = 1')
  const row = plural && single ? (single.updated_at > plural.updated_at ? single : plural) : (plural ?? single)
  if (!row) {
    return
  }
  const adoptedAt = getMeta('legacy_adopted_at')
  if (adoptedAt && row.updated_at <= adoptedAt) {
    return
  }
  // noté tout de suite : une ancienne sauvegarde illisible n'est pas réessayée à chaque ouverture
  setMeta('legacy_adopted_at', row.updated_at)

  const snapshot = parseJson(row.payload)
  const summary = snapshot ? summaryOf(snapshot) : null
  if (!summary || summary.isTutorial) {
    return
  }

  const linkedId = getMeta('legacy_campaign_id')
  const linked = linkedId ? queryOne('SELECT updated_at FROM campaigns WHERE id = $id', { $id: linkedId }) : null
  const untouched = Boolean(linked && adoptedAt && linked.updated_at === adoptedAt)
  const id = untouched ? linkedId : newCampaignId()
  db.run(
    `
      INSERT INTO campaigns (id, payload, summary, save_count, created_at, updated_at)
      VALUES ($id, $payload, $summary, 1, $createdAt, $updatedAt)
      ON CONFLICT(id) DO UPDATE SET
        payload = excluded.payload,
        summary = excluded.summary,
        save_count = campaigns.save_count + 1,
        updated_at = excluded.updated_at
    `,
    {
      $id: id,
      $payload: row.payload,
      $summary: JSON.stringify(summary),
      $createdAt: summary.createdAt ?? row.updated_at,
      $updatedAt: row.updated_at,
    },
  )
  setMeta('legacy_campaign_id', id)
}

export async function initDatabase() {
  if (db) {
    return db
  }

  sql = await initSqlJs({
    locateFile: () => wasmUrl,
  })

  const serializedDb = localStorage.getItem(DB_STORAGE_KEY)
  if (serializedDb) {
    db = new sql.Database(base64ToUint8(serializedDb))
  } else {
    db = new sql.Database()
  }

  ensureSchema()
  adoptLegacySave()
  persistDbToLocalStorage()
  // rien ne doit rester en attente quand la page s'en va
  window.addEventListener('pagehide', flushDatabase)
  window.addEventListener('beforeunload', flushDatabase)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushDatabase()
  })
  return db
}

/** Les campagnes enregistrées, la dernière jouée en premier. */
export function listCampaigns() {
  return queryMany(
    `
      SELECT id, summary, save_count AS saveCount, created_at AS createdAt, updated_at AS updatedAt, length(payload) AS size
      FROM campaigns
      ORDER BY updated_at DESC, id
    `,
  ).map((row) => ({ ...row, summary: parseJson(row.summary) ?? {} }))
}

/** Où en est l'emplacement `id` (pour comparer avec une copie reçue), ou null s'il n'existe pas. */
export function campaignInfo(id) {
  const row = queryOne('SELECT summary, save_count AS saveCount, updated_at AS updatedAt FROM campaigns WHERE id = $id', { $id: id })
  return row ? { ...row, summary: parseJson(row.summary) ?? {} } : null
}

/** La campagne de l'emplacement `id`, telle qu'enregistrée (à passer à hydrateRun), ou null. */
export function loadCampaign(id) {
  const row = queryOne('SELECT payload, save_count AS saveCount, updated_at AS updatedAt FROM campaigns WHERE id = $id', { $id: id })
  const snapshot = row ? parseJson(row.payload) : null
  return snapshot ? { id, snapshot, saveCount: row.saveCount, updatedAt: row.updatedAt } : null
}

/**
 * Enregistre la campagne dans l'emplacement `id` (créé au besoin) et compte une sauvegarde de plus.
 * Elle est tout de suite dans la base en mémoire ; son écriture sur l'appareil suit de peu
 * (voir WRITE_DELAY) et son issue est annoncée par onCampaignWritten.
 */
/** La campagne telle qu'on l'écrit : sans la discussion du groupe, qui ne dure que le temps de la session. */
function payloadOf(run) {
  const { chat: _chat, ...kept } = run
  return JSON.stringify(kept)
}

export function saveCampaign(id, run) {
  const now = new Date().toISOString()
  db.run(
    `
      INSERT INTO campaigns (id, payload, summary, save_count, created_at, updated_at)
      VALUES ($id, $payload, $summary, 1, $now, $now)
      ON CONFLICT(id) DO UPDATE SET
        payload = excluded.payload,
        summary = excluded.summary,
        save_count = campaigns.save_count + 1,
        updated_at = excluded.updated_at
    `,
    {
      $id: id,
      $payload: payloadOf(run),
      $summary: JSON.stringify(campaignSummary(run)),
      $now: now,
    },
  )
  scheduleWrite()
}

/**
 * Range une campagne reçue dans l'emplacement `id`, à la place de ce qui s'y trouvait.
 * `saveCount` est celui de la copie reçue. Rend false si l'appareil n'a pas pu l'écrire
 * (rien n'est alors changé).
 */
export function importCampaign({ id, run, saveCount = 0 }) {
  const now = new Date().toISOString()
  const before = queryOne('SELECT payload, summary, save_count, created_at, updated_at FROM campaigns WHERE id = $id', { $id: id })
  const summary = campaignSummary(run)
  db.run(
    `
      INSERT INTO campaigns (id, payload, summary, save_count, created_at, updated_at)
      VALUES ($id, $payload, $summary, $saveCount, $createdAt, $now)
      ON CONFLICT(id) DO UPDATE SET
        payload = excluded.payload,
        summary = excluded.summary,
        save_count = excluded.save_count,
        updated_at = excluded.updated_at
    `,
    {
      $id: id,
      $payload: payloadOf(run),
      $summary: JSON.stringify(summary),
      $saveCount: saveCount,
      $createdAt: summary.createdAt ?? now,
      $now: now,
    },
  )
  if (persistDbToLocalStorage()) {
    return true
  }
  // pas la place : on remet l'emplacement comme il était, pour que mémoire et appareil disent la même chose
  if (before) {
    db.run(
      'UPDATE campaigns SET payload = $payload, summary = $summary, save_count = $saveCount, created_at = $createdAt, updated_at = $updatedAt WHERE id = $id',
      {
        $id: id,
        $payload: before.payload,
        $summary: before.summary,
        $saveCount: before.save_count,
        $createdAt: before.created_at,
        $updatedAt: before.updated_at,
      },
    )
  } else {
    db.run('DELETE FROM campaigns WHERE id = $id', { $id: id })
  }
  persistDbToLocalStorage()
  return false
}

/** Efface l'emplacement `id`. Les sauvegardes laissées aux anciennes versions du jeu ne sont pas touchées. */
export function deleteCampaign(id) {
  db.run('DELETE FROM campaigns WHERE id = $id', { $id: id })
  return persistDbToLocalStorage()
}

export function logRun({ difficulty, classId, level, result, note = '', party = [] }) {
  db.run(
    `
      INSERT INTO run_history (created_at, difficulty, class_id, level, result, note, party)
      VALUES ($createdAt, $difficulty, $classId, $level, $result, $note, $party)
    `,
    {
      $createdAt: new Date().toISOString(),
      $difficulty: difficulty,
      $classId: classId,
      $level: level,
      $result: result,
      $note: note,
      $party: JSON.stringify(party),
    },
  )
  persistDbToLocalStorage()
}

export function listRunHistory(limit = 8) {
  return queryMany(
    `
      SELECT created_at AS createdAt, difficulty, class_id AS classId, level, result, note, party
      FROM run_history
      ORDER BY id DESC
      LIMIT $limit
    `,
    { $limit: limit },
  ).map((row) => ({ ...row, party: parseJson(row.party ?? '') ?? [] }))
}

export function exportRawDatabaseBase64() {
  const exported = db.export()
  return uint8ToBase64(exported)
}
