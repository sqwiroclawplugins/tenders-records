// The template's tests (node --test tests/): start the bundle as SqwiroClaw does, over stdio, and check what it lists and answers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const dir = new URL('../', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('plugin.json', dir), 'utf8'))

function start() {
  const p = spawn(process.execPath, [fileURLToPath(new URL(manifest.entry, dir))], { stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = new Map()
  createInterface({ input: p.stdout }).on('line', (l) => {
    const m = JSON.parse(l)
    waiting.get(m.id)?.(m)
    waiting.delete(m.id)
  })
  let id = 0
  const call = (method, params) =>
    new Promise((resolve) => {
      const n = ++id
      waiting.set(n, resolve)
      p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`)
    })
  return { call, stop: () => p.kill() }
}

test('it lists exactly the tools plugin.json declares', async () => {
  const s = start()
  await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })
  const { result } = await s.call('tools/list')
  assert.deepEqual(result.tools.map((t) => t.name), manifest.tools.map((t) => t.name))
  assert.deepEqual(result.tools.map((t) => t.inputSchema), manifest.tools.map((t) => t.args))
  s.stop()
})

test('greet says hello, and an empty name is an error result', async () => {
  const s = start()
  assert.deepEqual((await s.call('tools/call', { name: 'greet', arguments: { name: 'Wanjiku' } })).result, { content: [{ type: 'text', text: 'Hello, Wanjiku!' }] })
  assert.equal((await s.call('tools/call', { name: 'greet', arguments: { name: ' ' } })).result.isError, true)
  s.stop()
})
