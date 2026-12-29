// Bundles src/<name>/main.js and its imports into scripts/<name>.user.js; --check fails when the output is stale

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'

const BUNDLES = [{ entry: 'src/bili-home/main.js', header: 'src/bili-home/header.txt', out: 'scripts/bili-home.user.js' }]
const IMPORT = /^import\s+\{[^}]*\}\s+from\s+'(\.[^']+)'\s*$/gm

function collect(file, seen, order) {
  if (seen.has(file)) return
  seen.add(file)
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(IMPORT)) collect(resolve(dirname(file), m[1]), seen, order)
  order.push(file)
}

function strip(src) {
  return src
    .replace(IMPORT, '')
    .replace(/^export\s+(?=(async\s+)?(function|const|let|class)\b)/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function bundle({ entry, header }) {
  const order = []
  collect(resolve(entry), new Set(), order)
  const names = new Map()
  const parts = order.map((file) => {
    const rel = relative(process.cwd(), file)
    const body = strip(readFileSync(file, 'utf8'))
    if (/^(export|import)\b/m.test(body)) throw new Error(`${rel}: only single declarations may be exported, and imports must be named`)
    for (const m of body.matchAll(/^(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) {
      if (names.has(m[1])) throw new Error(`top-level name ${m[1]} in ${rel} also in ${names.get(m[1])}`)
      names.set(m[1], rel)
    }
    return `// ---- ${rel}\n${body}`
  })
  return `${readFileSync(header, 'utf8').trim()}\n\n;(() => {\n'use strict'\n\n${parts.join('\n\n')}\n})()\n`
}

const check = process.argv.includes('--check')
let stale = 0
for (const b of BUNDLES) {
  const text = bundle(b)
  if (check) {
    if (!existsSync(b.out) || readFileSync(b.out, 'utf8') !== text) {
      console.error(`${b.out} is stale; run node build.mjs`)
      stale++
    }
  } else {
    writeFileSync(b.out, text)
    console.log(`${b.out}: ${text.split('\n').length} lines`)
  }
}
process.exit(stale ? 1 : 0)
