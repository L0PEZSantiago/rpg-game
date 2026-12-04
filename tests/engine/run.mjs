/**
 * Lance les tests du moteur :  npm run test:engine
 * (ou un seul fichier :        node tests/engine/run.mjs coop)
 *
 * Le moteur tourne sans navigateur. Chaque fichier *.test.mjs de ce dossier est exécuté
 * dans son propre processus.
 */
import { readdirSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'

const here = new URL('.', import.meta.url)
const wanted = process.argv.slice(2)
const files = readdirSync(here)
  .filter((name) => name.endsWith('.test.mjs'))
  .filter((name) => !wanted.length || wanted.some((part) => name.includes(part)))
  .sort()
  .map((name) => fileURLToPath(new URL(name, here)))

if (!files.length) {
  console.error('Aucun fichier de test ne correspond.')
  process.exit(1)
}

run({ files, concurrency: false })
  .on('test:fail', () => {
    process.exitCode = 1
  })
  .compose(spec)
  .pipe(process.stdout)
