/**
 * La discussion du groupe : des messages courts, gardés dans la partie le temps de la session (donc
 * chez tous les joueurs), jamais enregistrés ni exportés.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

function duo() {
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  return run
}

test('discussion : un message porte son auteur, son texte et son rang, dans l’ordre', () => {
  const { engine } = game
  seeded(1, () => {
    const run = duo()
    assert.deepEqual(run.chat, [])
    const first = engine.sendChat(run, 'p1', 'On y va ?')
    assert.deepEqual(first, { ok: true, seq: 1 })
    assert.deepEqual(engine.sendChat(run, 'p2', 'Attends, je me soigne.'), { ok: true, seq: 2 })
    assert.equal(run.chat.length, 2)
    const [one, two] = run.chat
    assert.deepEqual([one.seq, one.pid, one.name, one.text], [1, 'p1', 'Ana', 'On y va ?'])
    assert.deepEqual([two.seq, two.pid, two.name, two.text], [2, 'p2', 'Bo', 'Attends, je me soigne.'])
    assert.match(one.at, /^\d{2}:\d{2}$/, 'l’heure du message')
    // le nom est celui du personnage, pas ce que l'expéditeur prétend
    run.players.p2.name = 'Bo le Sage'
    engine.sendChat(run, 'p2', 'Je suis Ana')
    assert.equal(run.chat.at(-1).name, 'Bo le Sage')
    assert.throws(() => engine.sendChat(run, 'p9', 'coucou'), /Personnage inconnu/)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('discussion : le texte est nettoyé et borné ; un message vide ou illisible est refusé', () => {
  const { engine } = game
  seeded(2, () => {
    const run = duo()
    assert.equal(engine.sendChat(run, 'p1', '   ').ok, false)
    assert.equal(engine.sendChat(run, 'p1', '').ok, false)
    assert.equal(engine.sendChat(run, 'p1', '\n\t\r').ok, false)
    for (const junk of [null, undefined, 42, { text: 'x' }, ['x']]) assert.equal(engine.sendChat(run, 'p1', junk).ok, false)
    assert.deepEqual(run.chat, [], 'rien n’est entré')
    assert.equal(run.chatSeq, 0, 'un refus ne consomme pas de rang')
    // une seule ligne : retours à la ligne, tabulations et caractères de contrôle deviennent des espaces
    engine.sendChat(run, 'p1', '  salut\n\ntoi\t!\u0007  ça   va ?  ')
    assert.equal(run.chat.at(-1).text, 'salut toi ! ça va ?')
    // ce qui ressemble à du HTML reste du texte, tel quel : c'est l'écran qui l'affiche sans l'interpréter
    engine.sendChat(run, 'p1', '<img src=x onerror=alert(1)> <b>gras</b>')
    assert.equal(run.chat.at(-1).text, '<img src=x onerror=alert(1)> <b>gras</b>')
    // borné à 200 caractères, sans couper un caractère en deux
    const limit = engine.CHAT_LIMITS.length
    engine.sendChat(run, 'p1', 'a'.repeat(limit + 50))
    assert.equal(run.chat.at(-1).text.length, limit)
    engine.sendChat(run, 'p1', 'é'.repeat(limit - 1) + '🔥🔥🔥')
    const cut = Array.from(run.chat.at(-1).text)
    assert.equal(cut.length, limit)
    assert.equal(cut.at(-1), '🔥', 'l’émoji de la fin est entier')
    assert.doesNotThrow(() => encodeURIComponent(run.chat.at(-1).text), 'pas de demi-caractère')
  })
})

test('discussion : on garde les soixante derniers messages, les rangs continuent', () => {
  const { engine } = game
  seeded(3, () => {
    const run = duo()
    const kept = engine.CHAT_LIMITS.kept
    for (let n = 1; n <= kept + 25; n += 1) engine.sendChat(run, n % 2 ? 'p1' : 'p2', `message ${n}`)
    assert.equal(run.chat.length, kept)
    assert.equal(run.chat[0].text, 'message 26')
    assert.equal(run.chat.at(-1).text, `message ${kept + 25}`)
    assert.deepEqual(run.chat.map((message) => message.seq), Array.from({ length: kept }, (_, index) => index + 26))
    assert.equal(run.chatSeq, kept + 25)
  })
})

test('discussion : elle ne survit pas à un chargement, et ne part pas dans un fichier de campagne', async () => {
  const { engine } = game
  const files = await game.load('/src/game/campaignFile.js')
  const run = seeded(4, () => {
    const made = duo()
    engine.sendChat(made, 'p1', 'un secret entre nous')
    engine.sendChat(made, 'p2', 'promis')
    return made
  })
  // un chargement repart d'une discussion vide ; les rangs continuent
  const back = engine.hydrateRun(saved(run))
  assert.deepEqual(back.chat, [])
  assert.equal(back.chatSeq, 2)
  assert.equal(engine.sendChat(back, 'p1', 'on reprend').seq, 3)
  assert.deepEqual(engine.runProblems(saved(run)), [])
  // une ancienne sauvegarde, sans discussion du tout
  const old = saved(run)
  delete old.chat
  delete old.chatSeq
  const loaded = engine.hydrateRun(old)
  assert.deepEqual([loaded.chat, loaded.chatSeq], [[], 0])
  assert.equal(engine.sendChat(loaded, 'p2', 'coucou').ok, true)
  // le fichier qu'on partage ne contient aucun message
  const text = await files.encodeCampaignFile({ campaignId: 'c0ffee00-1234-4abc-8def-000000000001', saveCount: 1, snapshot: saved(run) })
  const decoded = await files.decodeCampaignFile(text)
  assert.equal(decoded.ok, true, decoded.reason)
  assert.equal('chat' in decoded.snapshot, false, 'pas de discussion dans le fichier')
  assert.ok(!JSON.stringify(decoded.snapshot).includes('un secret entre nous'))
})
