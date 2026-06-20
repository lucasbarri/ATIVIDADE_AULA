import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const fixturesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../fixtures'
)

/** Carrega um XML de fixture pelo caminho relativo a tests/fixtures/. */
export function loadFixture(relativePath: string): string {
  return readFileSync(path.join(fixturesDir, relativePath), 'utf-8')
}
