/**
 * Différences d'état entre l'hôte et ses invités.
 *
 * L'hôte garde une copie de ce qu'il a déjà envoyé (la « base ») ; à chaque envoi il compare la
 * campagne vivante à cette base et n'envoie que les changements, sous forme d'opérations :
 *
 *   { p: ['players', 'p2', 'hp'], v: 87 }      donner une valeur (objet ou tableau compris)
 *   { p: ['world', 'maps', 'x', 'npcs', 3], d: 1 }   supprimer une clé
 *   { p: ['players', 'p1', 'inventory'], n: 4 }      raccourcir un tableau
 *
 * Les valeurs sont des copies : la base ne partage rien avec la campagne vivante.
 */

const isObject = (value) => value !== null && typeof value === 'object'

/** Copie profonde d'une valeur telle qu'elle voyagera (JSON). */
export function copyValue(value) {
  if (value === undefined) {
    return undefined
  }
  if (!isObject(value)) {
    return typeof value === 'number' && !Number.isFinite(value) ? null : value
  }
  return JSON.parse(JSON.stringify(value))
}

/**
 * Les opérations qui transforment `before` en `after`. `exclude` : chemins à ignorer, écrits
 * « clé.clé » (par exemple 'clock' ou 'metadata.playTimeMs').
 */
export function diffState(before, after, { exclude = [] } = {}) {
  const ops = []
  const skip = new Set(exclude)
  const path = []
  walk(before, after, path, ops, skip)
  return ops
}

function walk(before, after, path, ops, skip) {
  if (before === after) {
    return
  }
  if (path.length && path.length <= 3 && skip.size && skip.has(path.join('.'))) {
    return
  }
  if (!isObject(before) || !isObject(after) || Array.isArray(before) !== Array.isArray(after)) {
    if (typeof before === 'number' && typeof after === 'number' && Number.isNaN(before) && Number.isNaN(after)) {
      return
    }
    if (after === undefined) {
      ops.push({ p: path.slice(), d: 1 })
    } else {
      ops.push({ p: path.slice(), v: copyValue(after) })
    }
    return
  }
  if (Array.isArray(after)) {
    for (let index = 0; index < after.length; index += 1) {
      path.push(index)
      walk(before[index], after[index], path, ops, skip)
      path.pop()
    }
    if (before.length > after.length) {
      ops.push({ p: path.slice(), n: after.length })
    }
    return
  }
  for (const key of Object.keys(after)) {
    path.push(key)
    walk(before[key], after[key], path, ops, skip)
    path.pop()
  }
  for (const key of Object.keys(before)) {
    if (!(key in after)) {
      if (!path.length && skip.has(key)) {
        continue
      }
      ops.push({ p: [...path, key], d: 1 })
    }
  }
}

/** Applique des opérations à `target` (modifié sur place). Une valeur à la racine n'est pas permise. */
export function applyOps(target, ops) {
  for (const op of ops) {
    const path = op.p
    if (!Array.isArray(path) || !path.length) {
      continue
    }
    let node = target
    for (let index = 0; index < path.length - 1; index += 1) {
      const key = path[index]
      if (!isSafeKey(key)) {
        node = null
        break
      }
      if (!isObject(node[key])) {
        node[key] = typeof path[index + 1] === 'number' ? [] : {}
      }
      node = node[key]
    }
    const last = path[path.length - 1]
    if (!node || !isSafeKey(last)) {
      continue
    }
    if (op.d) {
      if (Array.isArray(node) && typeof last === 'number') {
        node[last] = undefined
      } else {
        delete node[last]
      }
    } else if (typeof op.n === 'number') {
      if (Array.isArray(node[last])) {
        node[last].length = op.n
      }
    } else {
      node[last] = copyValue(op.v)
    }
  }
  return target
}

/** Une clé de chemin acceptable : jamais de quoi atteindre le prototype d'un objet. */
function isSafeKey(key) {
  if (typeof key === 'number') {
    return Number.isInteger(key) && key >= 0
  }
  return typeof key === 'string' && key !== '__proto__' && key !== 'constructor' && key !== 'prototype'
}
