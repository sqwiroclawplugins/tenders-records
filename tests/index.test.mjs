// tenders-records' tests (node --test tests/): start the bundle as SqwiroClaw does, over stdio, and play the engine's part: answer its
// `store.ask` requests the way SqwiroClaw settled them (AIA-217), refusing in SqwiroClaw's own words where it would. The checks
// themselves (country open, duplicates, reserved bids, stage order) are SqwiroClaw's own tests; here we check what the plugin sends,
// what it makes of the answers, and that it never writes or checks around SqwiroClaw. Every name below is made up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const dir = new URL('../', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('plugin.json', dir), 'utf8'))
const J = Object.fromEntries(['fit', 'eligibility', 'effort', 'value', 'deadlineRisk', 'chance'].map((k) => [k, `4: ${k} is fine`]))
const ADD = { country: 'aa', source: 'aa-portal', url: 'https://tenders.example.test/1', ref: 'R/1', title: 'Water pumps', buyer: 'County Health', deadline: '2030-06-01T09:00:00Z' }

/** The engine's part: `engine(params)` answers a store.ask with the settled answer, or throws a refusal's words. */
function start(engine) {
  const p = spawn(process.execPath, [fileURLToPath(new URL(manifest.entry, dir))], { stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = new Map()
  const asked = []
  const other = []
  const write = (m) => p.stdin.write(`${JSON.stringify(m)}\n`)
  createInterface({ input: p.stdout }).on('line', (l) => {
    const m = JSON.parse(l)
    if (m.method?.startsWith('store.')) {
      if (m.method !== 'store.ask') other.push(m.method)
      else asked.push(m.params)
      try {
        write({ jsonrpc: '2.0', id: m.id, result: engine(m.params) })
      } catch (e) {
        write({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: e.message } })
      }
      return
    }
    waiting.get(m.id)?.(m)
    waiting.delete(m.id)
  })
  let id = 0
  const call = (method, params) =>
    new Promise((resolve) => {
      const n = ++id
      waiting.set(n, resolve)
      write({ jsonrpc: '2.0', id: n, method, params })
    })
  const tool = async (name, args = {}) => {
    const r = (await call('tools/call', { name, arguments: args })).result
    return { ok: !r.isError, text: r.content[0].text }
  }
  return { call, tool, asked, other, stop: () => p.kill() }
}

const STAGE = { 'opportunity.add': 'found', 'opportunity.judge': 'judged', 'opportunity.prepare': 'preparing', 'opportunity.submit': 'preparing' }
const settled = (q) => ({ id: q.id ?? 'opp-1', stage: STAGE[q.action] ?? q.outcome, ...(q.action === 'opportunity.submit' ? { approval: 'appr-1' } : {}) })

test('it lists exactly the tools plugin.json declares', async () => {
  const s = start(settled)
  await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })
  const { result } = await s.call('tools/list')
  assert.deepEqual(result.tools.map((t) => t.name), manifest.tools.map((t) => t.name))
  assert.deepEqual(result.tools.map((t) => t.inputSchema), manifest.tools.map((t) => t.args))
  s.stop()
})

test('the manifest asks for no host, no folder and only office:ask; every tool writes, so its rule starts as approve', () => {
  assert.deepEqual(manifest.permissions, { hosts: [], folders: [], store: ['office:ask'] })
  assert.ok(manifest.tools.every((t) => t.readOnly === false && t.action === `plugin.${manifest.name}.${t.name}`))
})

test('add: asks opportunity.add with what it was given (country in capitals, empty parts left out) and says what was recorded', async () => {
  const s = start(() => ({ id: 'opp-1', stage: 'found' }))
  const r = await s.tool('add', { ...ADD, value: '', reservedFor: ' ' })
  assert.equal(r.ok, true)
  assert.equal(r.text, 'Recorded an opportunity: Water pumps (opp-1), stage found')
  assert.deepEqual(s.asked, [{ action: 'opportunity.add', country: 'AA', source: 'aa-portal', url: ADD.url, ref: 'R/1', title: 'Water pumps', buyer: 'County Health', deadline: ADD.deadline }])
  s.stop()
})

test('add: a refusal is SqwiroClaw’s own words, as an error result', async () => {
  const s = start(() => {
    throw new Error("ZZ isn't open for tenders: the owner opens a country")
  })
  const r = await s.tool('add', { ...ADD, country: 'ZZ' })
  assert.equal(r.ok, false)
  assert.equal(r.text, "ZZ isn't open for tenders: the owner opens a country")
  s.stop()
})

test('judge: asks opportunity.judge with the id and the six parts, as written', async () => {
  const s = start(settled)
  const r = await s.tool('judge', { id: 'opp-1', ...J })
  assert.equal(r.text, 'Judged an opportunity (opp-1), stage judged')
  assert.deepEqual(s.asked, [{ action: 'opportunity.judge', id: 'opp-1', ...J }])
  s.stop()
})

test('stage: preparing asks opportunity.prepare with the bidder; won and lost ask opportunity.close with the outcome', async () => {
  const s = start(settled)
  assert.equal((await s.tool('stage', { id: 'opp-1', stage: 'preparing', bidder: 'acme' })).text, 'Moved an opportunity to preparing (opp-1), stage preparing')
  assert.equal((await s.tool('stage', { id: 'opp-2', stage: 'won' })).text, 'Moved an opportunity to won (opp-2), stage won')
  assert.equal((await s.tool('stage', { id: 'opp-3', stage: 'lost' })).text, 'Moved an opportunity to lost (opp-3), stage lost')
  assert.deepEqual(s.asked, [
    { action: 'opportunity.prepare', id: 'opp-1', bidder: 'acme' },
    { action: 'opportunity.close', id: 'opp-2', outcome: 'won' },
    { action: 'opportunity.close', id: 'opp-3', outcome: 'lost' },
  ])
  s.stop()
})

test('stage: submitted only asks the owner, by the id alone; the card id is told and the stage stays preparing', async () => {
  const s = start(settled)
  const r = await s.tool('stage', { id: 'opp-1', stage: 'submitted', bidder: 'acme' })
  assert.equal(r.ok, true)
  assert.match(r.text, /Its id is appr-1\. The opportunity \(opp-1\) stays preparing\./)
  assert.deepEqual(s.asked, [{ action: 'opportunity.submit', id: 'opp-1' }])
  s.stop()
})

test('stage: found, judged or an unknown stage are refused by the plugin and ask nothing', async () => {
  const s = start(settled)
  assert.match((await s.tool('stage', { id: 'opp-1', stage: 'judged' })).text, /judged with the judge tool/)
  assert.match((await s.tool('stage', { id: 'opp-1', stage: 'found' })).text, /judged with the judge tool/)
  assert.match((await s.tool('stage', { id: 'opp-1', stage: 'dropped' })).text, /The stage is preparing, submitted, won or lost/)
  assert.equal(s.asked.length, 0)
  s.stop()
})

test('the plugin asks only for opportunity.* actions and makes no other store request, whatever it is told', async () => {
  const s = start(settled)
  await s.tool('add', ADD)
  await s.tool('judge', { id: 'opp-1', ...J })
  await s.tool('stage', { id: 'opp-1', stage: 'submitted' })
  await s.tool('stage', { id: 'opp-1', stage: 'preparing', bidder: 'acme', action: 'payment.send' })
  assert.ok(s.asked.every((q) => /^opportunity\.(add|judge|prepare|close|submit)$/.test(q.action)))
  assert.deepEqual(s.other, [])
  s.stop()
})

test('a refused ask for want of the scope, and an unknown tool, are error results, never a crash', async () => {
  const s = start(() => {
    throw new Error("office:ask isn't in this plugin's manifest")
  })
  const r = await s.tool('judge', { id: 'opp-1', ...J })
  assert.equal(r.ok, false)
  assert.match(r.text, /office:ask isn't in this plugin's manifest/)
  assert.equal((await s.tool('nope')).ok, false)
  s.stop()
})

test('it lists mac and cell, builds with copy (the only build a cell installs), and answers initialize with the manifest’s own version', async () => {
  assert.deepEqual(manifest.platforms, ['mac', 'cell'])
  assert.equal(manifest.build.tool, 'copy')
  const s = start(settled)
  const { result } = await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })
  assert.equal(result.serverInfo.name, manifest.name)
  assert.equal(result.serverInfo.version, manifest.version)
  s.stop()
})
