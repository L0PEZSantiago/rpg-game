/**
 * Étages assemblés : une fois sur deux, une carte du parcours ne suit pas son plan dessiné — son étage
 * est assemblé à partir de quatre salles dessinées à la main, reliées par des couloirs. La région
 * garde son décor, ses monstres et son boss, qui tient la salle dégagée près de la sortie. Jamais sur
 * la première carte, la dernière, le tutoriel, les zones secrètes, ni les cartes à énigme.
 *
 * Hors de la salle du boss, un quart de carte reçoit six fois sur dix une « zone » à obstacles au lieu
 * d'une salle ordinaire (éboulis, ponts, galeries… : leurs règles sont dans obstacles.test.mjs). Ici on
 * juge le plan obstacles ouverts : ce qu'on rejoint à pied une fois tout dégagé.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, openPlan, saved, seeded, useGame, withoutCoop } from './lib/harness.mjs'

const game = useGame()

const W = 16
const H = 12
const ROOM_W = 6
const ROOM_H = 4
const ORIGINS = [{ x: 1, y: 1 }, { x: 9, y: 1 }, { x: 1, y: 7 }, { x: 9, y: 7 }]
const key = (x, y) => `${x},${y}`
const quarterOf = (cell) => (cell.y >= H / 2 ? 2 : 0) + (cell.x % W >= W / 2 ? 1 : 0)

/** Les quatre retournements d'un tracé. */
function flips(tiles) {
  const mirror = (rows) => rows.map((row) => [...row].reverse().join(''))
  const upside = (rows) => [...rows].reverse()
  return [tiles, mirror(tiles), upside(tiles), upside(mirror(tiles))].map((rows) => rows.join('|'))
}

/** Les cases de sol qu'on rejoint à pied depuis `from` (clés « x,y »). */
function reach(tiles, from) {
  const seen = new Set()
  const queue = []
  const visit = (x, y) => {
    if (tiles[y]?.[x] !== '.' || seen.has(key(x, y))) return
    seen.add(key(x, y))
    queue.push([x, y])
  }
  visit(from.x, from.y)
  while (queue.length) {
    const [x, y] = queue.pop()
    visit(x + 1, y)
    visit(x - 1, y)
    visit(x, y + 1)
    visit(x, y - 1)
  }
  return seen
}

const floorOf = (tiles) => tiles.flatMap((row, y) => [...row].map((tile, x) => (tile === '.' ? { x, y } : null)).filter(Boolean))

/** Le tracé de la salle d'un quart de carte (dans la partie `part` d'une carte agrandie). */
const roomAt = (tiles, quarter, part = 0) =>
  Array.from({ length: ROOM_H }, (_, y) => tiles[ORIGINS[quarter].y + y].slice(part * W + ORIGINS[quarter].x, part * W + ORIGINS[quarter].x + ROOM_W))

/** Les couloirs d'un plan assemblé : pour chacun des quatre murs entre salles, les lignes (ou colonnes) percées. */
function corridorsOf(tiles, part = 0) {
  const at = (x, y) => tiles[y][part * W + x]
  const rows = (ys) => ys.filter((y) => at(7, y) === '.' && at(8, y) === '.')
  const cols = (xs) => xs.filter((x) => at(x, 5) === '.' && at(x, 6) === '.')
  return { top: rows([1, 2, 3, 4]), bottom: rows([7, 8, 9, 10]), left: cols([1, 2, 3, 4, 5, 6]), right: cols([9, 10, 11, 12, 13, 14]) }
}

/** Le tracé d'une zone à obstacles, obstacles ouverts : ses murs et son eau ; tout le reste est du sol. */
const zonePlan = (zone) => zone.tiles.map((row) => [...row].map((mark) => (mark === '#' || mark === '~' ? mark : '.')).join(''))

/** Tous les tracés qu'un quart de carte peut porter : les salles et les zones, retournées ou non. */
const knownQuarters = () => [...game.data.ROOMS.flatMap((room) => flips(room.tiles)), ...game.data.ZONES.flatMap((zone) => flips(zonePlan(zone)))]

/** Vrai si ces 16 × 12 cases (obstacles ouverts) sont un plan assemblé : quatre salles ou zones, des murs, des couloirs. */
function isAssembledPlan(tiles, part = 0) {
  const known = new Set(knownQuarters())
  return [0, 1, 2, 3].every((quarter) => known.has(roomAt(tiles, quarter, part).join('|')))
}

function soloOn(mapId) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
  return run
}

/** Les cartes du parcours dont l'étage peut être assemblé : ni la première, ni la dernière, ni celles à énigme. */
function eligible() {
  const { data } = game
  return data.MAP_ORDER.filter((mapId, index) => {
    const map = data.MAPS[mapId]
    return index >= 1 && map.exit && !map.noVariants && !map.leverPuzzle && !(map.levers ?? []).length
  })
}

test('les salles de la bibliothèque respectent leurs règles', () => {
  const { data } = game
  assert.deepEqual([data.ROOM_WIDTH, data.ROOM_HEIGHT], [ROOM_W, ROOM_H])
  assert.ok(data.ROOMS.length >= 12, `${data.ROOMS.length} salles`)
  assert.equal(new Set(data.ROOMS.map((room) => room.id)).size, data.ROOMS.length, 'des identifiants uniques')
  assert.equal(new Set(data.ROOMS.map((room) => room.tiles.join('|'))).size, data.ROOMS.length, 'des tracés tous différents')
  for (const room of data.ROOMS) {
    const label = `salle « ${room.id} »`
    assert.equal(room.tiles.length, ROOM_H, label)
    assert.ok(room.tiles.every((row) => row.length === ROOM_W && /^[#.~]+$/.test(row)), `${label} : ${ROOM_W} cases par ligne, mur, sol ou eau`)
    // les portes : au milieu de chaque côté, toujours du sol — un couloir peut y arriver
    for (const y of [1, 2]) assert.deepEqual([room.tiles[y][0], room.tiles[y][ROOM_W - 1]], ['.', '.'], `${label} : portes de gauche et de droite`)
    for (const x of [2, 3]) assert.deepEqual([room.tiles[0][x], room.tiles[ROOM_H - 1][x]], ['.', '.'], `${label} : portes du haut et du bas`)
    const floor = floorOf(room.tiles)
    assert.equal(reach(room.tiles, floor[0]).size, floor.length, `${label} : tout son sol se tient`)
    assert.ok(floor.length >= 18, `${label} : assez de place (${floor.length} cases de sol)`)
    if (room.arena) assert.deepEqual([room.tiles[1], room.tiles[2]], ['......', '......'], `${label} : une salle de boss est dégagée`)
  }
  assert.ok(data.ROOMS.filter((room) => room.arena).length >= 3, 'au moins trois salles de boss')
})

test('une carte du parcours sur deux est assemblée ; jamais la première, la dernière, ni une carte à énigme', () => {
  const { engine, data } = game
  assert.equal(engine.ASSEMBLY.chance, 0.5)
  assert.equal(engine.ASSEMBLY.fromMapIndex, 1)
  const can = eligible()
  assert.equal(can.length, 11, 'onze cartes du parcours peuvent être assemblées')
  let made = 0
  let total = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const mapId of data.MAP_ORDER) {
      seeded(seed, () => {
        const run = soloOn(mapId)
        const state = run.world.maps[mapId]
        const label = `${mapId}, graine ${seed}`
        if (can.includes(mapId)) {
          total += 1
          if (state.assembled) made += 1
          // l'état dit vrai : quatre salles ou zones s'il est assemblé, sinon le plan dessiné de la carte
          // (un plan dessiné peut ressembler à des salles : c'est lui qu'on reconnaît d'abord)
          if (state.assembled) assert.ok(isAssembledPlan(openPlan(state)), `${label} : l’état dit vrai`)
          else assert.ok(flips(data.MAPS[mapId].tiles).includes(openPlan(state).join('|')), `${label} : pas assemblé, son plan dessiné`)
        } else {
          assert.equal(state.assembled, undefined, `${label} : garde son plan dessiné`)
          assert.ok(flips(data.MAPS[mapId].tiles).includes(openPlan(state).join('|')), `${label} : son plan, retourné ou non`)
        }
        // les zones secrètes ouvertes en chemin ne sont jamais assemblées
        for (const [otherId, other] of Object.entries(run.world.maps)) {
          if (!data.MAP_ORDER.includes(otherId)) assert.equal(other.assembled, undefined, `${otherId} : hors parcours`)
        }
      })
    }
  }
  const share = made / total
  assert.ok(share > 0.42 && share < 0.58, `une sur deux (${made}/${total})`)
  // la première carte du parcours : toujours son plan
  seeded(5, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    assert.equal(run.world.maps[data.MAP_ORDER[0]].assembled, undefined)
  })
})

test('un étage assemblé : quatre salles, des couloirs, tout se rejoint, le boss tient la salle de la sortie', () => {
  const { engine, data } = game
  const rooms = new Map(data.ROOMS.map((room) => [room.id, room]))
  const zones = new Map(data.ZONES.map((zone) => [zone.id, zone]))
  const used = new Set()
  const shapes = new Set()
  const stats = { floors: 0, three: 0, four: 0, wide: 0, corridors: 0, closed: new Set(), turnable: 0, turned: 0, zones: 0, quarters: 0 }
  for (let seed = 1; seed <= 60; seed += 1) {
    for (const [index, mapId] of eligible().entries()) {
      // (une graine par carte : la même donnerait le même assemblage sur toutes)
      seeded(seed * 37 + index, () => {
        const run = soloOn(mapId)
        const state = run.world.maps[mapId]
        if (!state.assembled) return
        const label = `${mapId}, graine ${seed * 37 + index}`
        // (obstacles ouverts : un éboulis ou un pont à bâtir tiennent sur du sol qu'on rejoindra)
        const tiles = openPlan(state)
        stats.floors += 1
        shapes.add(state.tiles.join('|'))

        // le format d'un écran, un mur tout autour
        assert.equal(tiles.length, H, label)
        assert.ok(tiles.every((row) => typeof row === 'string' && row.length === W && /^[#.~]+$/.test(row)), `${label} : ${W} cases par ligne`)
        assert.ok(state.tiles.every((row) => typeof row === 'string' && row.length === W && new RegExp(`^[#.~${data.OBSTACLE_TILE}]+$`).test(row)), `${label} : mur, sol, eau ou sol tenu par un obstacle`)
        assert.ok(/^#+$/.test(tiles[0]) && /^#+$/.test(tiles[H - 1]) && tiles.every((row) => row[0] === '#' && row[W - 1] === '#'), `${label} : mur tout autour`)
        assert.equal(state.width, undefined, `${label} : une seule partie en solo`)

        // quatre salles différentes de la bibliothèque, chacune retournée ou non — ou une zone à obstacles
        assert.equal(state.assembled.length, 4)
        assert.equal(new Set(state.assembled).size, 4, `${label} : quatre salles différentes`)
        const arenaQuarter = quarterOf(state.exit)
        state.assembled.forEach((id, quarter) => {
          used.add(id)
          if (quarter !== arenaQuarter) stats.quarters += 1
          if (zones.has(id)) {
            const zone = zones.get(id)
            stats.zones += 1
            assert.notEqual(quarter, arenaQuarter, `${label} : jamais de zone dans la salle du boss`)
            assert.ok(data.MAP_ORDER.indexOf(mapId) >= zone.from, `${label} : la zone « ${id} » n’arrive qu’à la carte ${zone.from + 1}`)
            assert.ok(!zone.coop, `${label} : la zone « ${id} » demande d’être plusieurs`)
            if (zone.danger) assert.notEqual(quarter, quarterOf(state.start), `${label} : pas de zone dangereuse là où l’on arrive`)
            // une zone est orientée : ses portes regardent le cœur de la carte
            assert.equal(roomAt(tiles, quarter).join('|'), flips(zonePlan(zone))[quarter], `${label} : le quart ${quarter} est bien la zone « ${id} », tournée vers le centre`)
            return
          }
          assert.ok(rooms.has(id), `${label} : salle connue (${id})`)
          assert.ok(flips(rooms.get(id).tiles).includes(roomAt(tiles, quarter).join('|')), `${label} : le quart ${quarter} est bien la salle « ${id} »`)
          // une salle qui n'est pas symétrique se voit quand elle est retournée
          if (new Set(flips(rooms.get(id).tiles)).size > 1) {
            stats.turnable += 1
            if (roomAt(tiles, quarter).join('|') !== rooms.get(id).tiles.join('|')) stats.turned += 1
          }
        })

        // entre les salles, deux cases de mur que seuls les couloirs percent
        for (const [x, y] of [[7, 5], [8, 5], [7, 6], [8, 6]]) assert.equal(tiles[y][x], '#', `${label} : le cœur de la carte est plein`)
        const corridors = corridorsOf(tiles)
        const open = Object.entries(corridors).filter(([, lanes]) => lanes.length)
        assert.ok(open.length === 3 || open.length === 4, `${label} : trois ou quatre couloirs (${open.length})`)
        if (open.length === 3) stats.three += 1
        else stats.four += 1
        for (const [side, lanes] of Object.entries(corridors)) {
          if (!lanes.length) stats.closed.add(side)
          stats.corridors += lanes.length ? 1 : 0
          if (lanes.length === 2) stats.wide += 1
          assert.ok(lanes.length <= 2, `${label} : un couloir fait une ou deux cases de large`)
          // un couloir part d'une porte : le milieu du côté des salles
          const doors = { top: [2, 3], bottom: [8, 9], left: [3, 4], right: [11, 12] }[side]
          for (const lane of lanes) assert.ok(doors.includes(lane), `${label} : le couloir « ${side} » part d’une porte (${lane})`)
        }
        // hors des couloirs, les bandes de mur sont pleines
        let pierced = 0
        for (let y = 1; y < H - 1; y += 1) for (const x of [7, 8]) pierced += tiles[y][x] === '.' ? 1 : 0
        for (let x = 1; x < W - 1; x += 1) for (const y of [5, 6]) pierced += tiles[y][x] === '.' ? 1 : 0
        assert.equal(pierced, Object.values(corridors).reduce((sum, lanes) => sum + lanes.length * 2, 0), `${label} : rien d’autre n’est percé`)

        // tout le sol se tient, et tout ce qui est posé s'atteint depuis le départ
        const all = reach(tiles, state.start)
        assert.equal(all.size, floorOf(tiles).length, `${label} : tout le sol se rejoint`)
        const placed = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.enemies, ...state.traps, ...state.cacheLevers, ...state.obstacles, ...state.obstacleLevers]
        for (const entity of placed.filter(Boolean)) {
          assert.ok(all.has(key(entity.x, entity.y)), `${label} : ${entity.id ?? entity.type ?? 'portail'} en ${key(entity.x, entity.y)} est sur du sol qu’on rejoint`)
        }
        assert.notEqual(key(state.start.x, state.start.y), key(state.exit.x, state.exit.y))

        // le boss : dans la salle dégagée, celle de la sortie
        const boss = state.enemies.find((enemy) => enemy.isBoss)
        const arena = quarterOf(state.exit)
        assert.equal(rooms.get(state.assembled[arena]).arena, true, `${label} : la salle de la sortie est une salle de boss`)
        assert.equal(quarterOf(boss), arena, `${label} : le boss tient la salle de la sortie`)
        const origin = ORIGINS[arena]
        assert.ok(boss.x >= origin.x && boss.x < origin.x + ROOM_W && boss.y >= origin.y && boss.y < origin.y + ROOM_H, `${label} : dans la salle, pas dans un couloir`)

        // la région garde ses monstres et son boss
        const map = data.MAPS[mapId]
        assert.equal(boss.templateId, map.boss.templateId)
        const wanted = new Set((map.enemies ?? []).map((spawn) => spawn.templateId))
        for (const enemy of state.enemies.filter((entry) => !entry.isBoss && !entry.elite)) {
          if (wanted.has(enemy.templateId)) continue
          assert.match(enemy.templateId, /spider|araign/i, `${label} : ${enemy.templateId} n’est pas de cette région`)
        }
        assert.deepEqual(campaignProblems(engine, run), [], label)
      })
    }
  }
  assert.ok(stats.floors >= 250, `assez d’étages assemblés vus (${stats.floors})`)
  assert.ok(shapes.size >= stats.floors * 0.95, `ils ne se répètent pas (${shapes.size} formes pour ${stats.floors} étages)`)
  for (const room of data.ROOMS) assert.ok(used.has(room.id), `la salle « ${room.id} » sert`)
  // hors de la salle du boss, six quarts sur dix sont des zones à obstacles ; seul, jamais celles qui demandent d'être plusieurs
  assert.equal(engine.ASSEMBLY.zoneChance, 0.6)
  const zoneShare = stats.zones / stats.quarters
  assert.ok(zoneShare > 0.53 && zoneShare < 0.67, `six quarts sur dix sont des zones (${stats.zones}/${stats.quarters})`)
  const lastEligible = Math.max(...eligible().map((mapId) => data.MAP_ORDER.indexOf(mapId)))
  for (const zone of data.ZONES.filter((entry) => !entry.coop && entry.from <= lastEligible - 2)) assert.ok(used.has(zone.id), `la zone « ${zone.id} » sert`)
  // tantôt trois couloirs, tantôt quatre ; un bon tiers des couloirs sont larges ; n'importe lequel peut manquer
  const loops = stats.four / stats.floors
  assert.ok(loops > 0.4 && loops < 0.6, `une boucle une fois sur deux (${stats.four}/${stats.floors})`)
  const wide = stats.wide / stats.corridors
  assert.ok(wide > 0.27 && wide < 0.43, `un couloir large sur trois environ (${stats.wide}/${stats.corridors})`)
  assert.deepEqual([...stats.closed].sort(), ['bottom', 'left', 'right', 'top'])
  assert.ok(stats.turned / stats.turnable > 0.4, `les salles sont retournées au hasard (${stats.turned}/${stats.turnable})`)
})

test('sauvegarde : un étage assemblé se recharge à l’identique ; une ancienne sauvegarde garde ses cases', () => {
  const { engine, data } = game
  let checked = 0
  for (let seed = 1; seed <= 12 && checked < 4; seed += 1) {
    seeded(seed, () => {
      const mapId = eligible()[seed % 5]
      const run = soloOn(mapId)
      const state = run.world.maps[mapId]
      if (!state.assembled) return
      checked += 1
      const loaded = engine.hydrateRun(saved(run))
      assert.deepEqual(loaded.world.maps[mapId].tiles, state.tiles)
      assert.deepEqual(loaded.world.maps[mapId].assembled, state.assembled)
      assert.deepEqual(campaignProblems(engine, loaded), [])
      // une sauvegarde d'avant : pas de liste de salles, les cases restent celles qu'elle a
      const old = saved(run)
      delete old.world.maps[mapId].assembled
      const kept = engine.hydrateRun(old)
      assert.deepEqual(kept.world.maps[mapId].tiles, state.tiles)
      assert.equal(kept.world.maps[mapId].assembled, undefined)
      // une liste abîmée est écartée, sans toucher aux cases
      const odd = saved(run)
      odd.world.maps[mapId].assembled = 'hall'
      const fixed = engine.hydrateRun(odd)
      assert.equal(fixed.world.maps[mapId].assembled, undefined)
      assert.deepEqual(fixed.world.maps[mapId].tiles, state.tiles)
    })
  }
  assert.ok(checked >= 2, 'des étages assemblés ont été rechargés')
  // une carte déjà visitée n'est pas refaite quand on y revient
  seeded(3, () => {
    const [, second, third] = data.MAP_ORDER
    const run = soloOn(second)
    const tiles = [...run.world.maps[second].tiles]
    engine.navigateToMap(run, 'p1', third)
    engine.navigateToMap(run, 'p1', second)
    assert.deepEqual(run.world.maps[second].tiles, tiles)
  })
})

test('à plusieurs : un étage assemblé reçoit ses parties, assemblées elles aussi une fois sur deux ; tout se rejoint', () => {
  const { engine, data } = game
  const layouts = new Set(data.MAP_EXTENSION_LAYOUTS.flatMap((layout) => flips(layout)))
  let assembledParts = 0
  let drawnParts = 0
  let floors = 0
  let plainSecond = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const mapId of eligible().slice(0, 4)) {
      seeded(seed * 3 + 1, () => {
        const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
        for (const [name, classId] of [['Bo', 'mage'], ['Cy', 'archer']]) engine.addPlayer(run, { name, classId })
        for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
        const state = run.world.maps[mapId]
        const label = `${mapId}, graine ${seed * 3 + 1}`
        assert.equal(state.width, W * 3, `${label} : trois parties à trois`)
        // (la réserve d'un défi à plusieurs ferme une case : on la rouvre pour compter ; et obstacles ouverts)
        const tiles = openPlan(withoutCoop(saved(state)))
        // les passages percés dans les murs communs mis à part, chaque partie ajoutée est un tracé connu
        for (const part of [1, 2]) {
          const rows = tiles.map((row) => `#${row.slice(part * W + 1, part * W + W - 1)}#`)
          // (un passage se prolonge parfois d'une case ou deux dans la partie, jusqu'au premier sol : sur
          // une ligne de passage, un mur du tracé — ou l'eau d'un coin de salle — peut être devenu du sol)
          const pierced = tiles.map((row) => row[part * W] === '.' || row[part * W + W - 1] === '.')
          const matches = (plan) => plan.split('|').every((line, y) => [...line].every((tile, x) => tile === rows[y][x] || (pierced[y] && tile !== '.' && rows[y][x] === '.')))
          const isRooms = isAssembledPlan(tiles, part) || [0, 1, 2, 3].every((quarter) => {
            const room = roomAt(tiles, quarter, part)
            const known = knownQuarters()
            return known.some((plan) => plan.split('|').every((line, y) => [...line].every((tile, x) => tile === room[y][x] || (pierced[ORIGINS[quarter].y + y] && tile !== '.' && room[y][x] === '.'))))
          })
          const isDrawn = layouts.has(rows.join('|')) || [...layouts].some(matches)
          assert.ok(isRooms || isDrawn, `${label} : la partie ${part + 1} est un tracé dessiné ou un assemblage de salles`)
          if (!state.assembled) {
            assert.ok(isDrawn, `${label} : un étage qui suit son plan reçoit des parties dessinées`)
            plainSecond += 1
          } else if (isRooms) assembledParts += 1
          else drawnParts += 1
        }
        if (state.assembled) floors += 1
        assert.equal(reach(tiles, state.start).size, floorOf(tiles).length, `${label} : tout le sol des trois parties se rejoint`)
        assert.deepEqual(campaignProblems(engine, run), [], label)
      })
    }
  }
  assert.ok(floors >= 50 && plainSecond >= 50, `assez d’étages des deux sortes (${floors} assemblés)`)
  const share = assembledParts / (assembledParts + drawnParts)
  assert.ok(share > 0.38 && share < 0.62, `une partie ajoutée sur deux est assemblée (${assembledParts}/${assembledParts + drawnParts})`)
})

test('des joueurs automatiques traversent des étages assemblés sans rien casser', () => {
  const { engine, data } = game
  let seen = 0
  for (const [seed, count] of [[21, 1], [22, 2], [23, 1], [24, 2]]) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      if (count > 1) engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      // on les dépose sur une carte assemblée du début du parcours
      const mapId = eligible().slice(0, 4).find((id) => {
        for (const pid of run.playerOrder) engine.navigateToMap(run, pid, id)
        return Boolean(run.world.maps[id].assembled)
      })
      if (!mapId) return
      seen += 1
      const holder = { run }
      const bots = botsFor(game, holder, seed)
      for (let step = 0; step < 500 && !holder.run.gameOver; step += 1) {
        for (const { bot } of bots) bot.step()
        if (step % 5 === 0) engine.tickWorld(holder.run, 400)
      }
      assert.deepEqual(campaignProblems(engine, holder.run), [], `graine ${seed}`)
      // personne n'a quitté le sol
      for (const player of engine.playerList(holder.run)) {
        if (player.phase === 'hub') continue
        const state = holder.run.world.maps[player.mapId]
        // (le joueur automatique se pose parfois sur la chose même qu'il vise — voir `placeNear` : un obstacle qu'il
        // est en train de forcer se trouve alors sous ses pieds, c'est lui qui s'y est mis)
        const onTarget = (state.resources ?? []).some((entry) => entry.x === player.position.x && entry.y === player.position.y)
        assert.ok(onTarget || ['.', data.GATE_TILE].includes(state.tiles[player.position.y]?.[player.position.x]), `graine ${seed} : ${player.name} est sur du sol`)
      }
    })
  }
  assert.ok(seen >= 2, `des étages assemblés ont été joués (${seen})`)
})
