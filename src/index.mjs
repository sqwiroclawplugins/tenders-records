// tenders-records (the SqwiroClaw plugin standard, docs/plugins.md): the tenders desk's three write tools. An MCP server over stdio:
// one JSON-RPC 2.0 message per line on stdin, one per line on stdout. It asks SqwiroClaw to do each step through the plugin store API
// (`store.ask`, scope office:ask, over the same stdio, during a tool call). SqwiroClaw runs the tenders tools' own checks (country
// open, source, duplicates, the reserved-bid rules, the stage order) and owns the record: this plugin writes no record and marks nothing
// submitted; only the owner's approval does. It imports nothing but Node's own modules. It has no network, no folder and no secret.
import { createInterface } from 'node:readline'

const NAME = 'tenders-records'
const VERSION = '0.2.0'
const STORE_TIMEOUT_MS = 20_000
const str = (v, max = 500) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '').slice(0, max)
const arg = (description) => ({ type: 'string', description })
const TOOLS = [
  {
    name: 'add',
    description: 'Record an opportunity found on one of the sources.',
    inputSchema: {
      type: 'object',
      properties: {
        country: arg('The country code, e.g. KE'), source: arg('The source id'), url: arg('Its page'), ref: arg('Its reference'), title: arg('Its title'),
        buyer: arg('Who buys'), deadline: arg('The deadline, ISO date and time'), value: arg('Optional: its value'), reservedFor: arg('Optional: a reserved scheme, e.g. AGPO'),
      },
      additionalProperties: false,
    },
  },
  {
    name: 'judge',
    description: 'Judge an opportunity: each part "N: one sentence", N from 1 to 5.',
    inputSchema: {
      type: 'object',
      properties: {
        id: arg('The opportunity'), fit: arg('N: sentence'), eligibility: arg('N: sentence'), effort: arg('N: sentence'), value: arg('N: sentence'),
        deadlineRisk: arg('N: sentence'), chance: arg('N: sentence (chance to win)'),
      },
      additionalProperties: false,
    },
  },
  {
    name: 'stage',
    description: 'Move an opportunity: preparing (with the bidding entity), submitted (asks the owner), won or lost.',
    inputSchema: {
      type: 'object',
      properties: { id: arg('The opportunity'), stage: arg('preparing, submitted, won or lost'), bidder: arg('With preparing: the entity that bids, e.g. acme') },
      additionalProperties: false,
    },
  },
]

// ---------- the store API: SqwiroClaw answers this plugin's own requests on stdin ----------

const waiting = new Map()
let nextId = 0
const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`)

/** One request to SqwiroClaw. Rejects with SqwiroClaw's own words on a refusal. */
function request(method, params) {
  return new Promise((resolve, reject) => {
    const id = `store-${++nextId}`
    const timer = setTimeout(() => {
      waiting.delete(id)
      reject(new Error('SqwiroClaw did not answer the store request in time'))
    }, STORE_TIMEOUT_MS)
    timer.unref?.()
    waiting.set(id, { resolve, reject, timer })
    send({ jsonrpc: '2.0', id, method, params })
  })
}

// The office:ask shapes, settled with the Aiapps Developer in AIA-217 (sqwiro-hq f1102c3): this function is the only place that knows them.
/** store.ask { action: "opportunity.<verb>", ... } answers { id, stage } (submit adds `approval`), or refuses with SqwiroClaw's words. */
async function askOffice(verb, fields) {
  const a = await request('store.ask', { action: `opportunity.${verb}`, ...fields })
  return a?.result ?? a ?? {}
}

// ---------- the tools: each takes its arguments and returns text; a refusal is the agent's answer, never a crash ----------

const present = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ''))
const PARTS = ['fit', 'eligibility', 'effort', 'value', 'deadlineRisk', 'chance']

const handlers = {
  add: async (args) => {
    const r = await askOffice('add', present({
      country: str(args.country, 8).toUpperCase(), source: str(args.source, 80), url: str(args.url, 500), ref: str(args.ref, 120), title: str(args.title, 300),
      buyer: str(args.buyer, 200), deadline: str(args.deadline, 40), value: str(args.value, 40), reservedFor: str(args.reservedFor, 40),
    }))
    return `Recorded an opportunity: ${str(args.title, 300)} (${r.id}), stage ${r.stage}`
  },
  judge: async (args) => {
    const r = await askOffice('judge', { id: str(args.id, 80), ...Object.fromEntries(PARTS.map((k) => [k, str(args[k], 320)])) })
    return `Judged an opportunity (${r.id}), stage ${r.stage}`
  },
  stage: async (args) => {
    const id = str(args.id, 80)
    const to = str(args.stage, 20)
    if (to === 'found' || to === 'judged') throw new Error('An opportunity is judged with the judge tool')
    if (to === 'preparing') {
      const r = await askOffice('prepare', { id, bidder: str(args.bidder, 40) })
      return `Moved an opportunity to preparing (${r.id}), stage ${r.stage}`
    }
    if (to === 'submitted') {
      const r = await askOffice('submit', { id })
      return `Asked the owner: The owner decides this in the Sqwiro Claw app; nothing changes until they approve. Its id is ${r.approval}. The opportunity (${r.id}) stays ${r.stage}.`
    }
    if (to === 'won' || to === 'lost') {
      const r = await askOffice('close', { id, outcome: to })
      return `Moved an opportunity to ${to} (${r.id}), stage ${r.stage}`
    }
    throw new Error('The stage is preparing, submitted, won or lost')
  },
}

async function answer(msg) {
  switch (msg.method) {
    case 'initialize':
      return { protocolVersion: msg.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: NAME, version: VERSION } }
    case 'ping':
      return {}
    case 'tools/list':
      return { tools: TOOLS }
    case 'tools/call': {
      const fn = handlers[msg.params?.name]
      if (!fn) return { content: [{ type: 'text', text: `No tool ${msg.params?.name}` }], isError: true }
      try {
        return { content: [{ type: 'text', text: String(await fn(msg.params?.arguments ?? {})) }] }
      } catch (e) {
        return { content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true }
      }
    }
    default:
      throw Object.assign(new Error(`Method not found: ${msg.method}`), { code: -32601 })
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  // An answer to one of this plugin's own store requests.
  if (msg.method === undefined && msg.id !== undefined && waiting.has(msg.id)) {
    const w = waiting.get(msg.id)
    waiting.delete(msg.id)
    clearTimeout(w.timer)
    return msg.error ? w.reject(new Error(msg.error.message ?? 'the store request failed')) : w.resolve(msg.result)
  }
  if (msg.id === undefined) return // a notification (notifications/initialized): nothing to answer
  answer(msg).then(
    (result) => send({ jsonrpc: '2.0', id: msg.id, result }),
    (e) => send({ jsonrpc: '2.0', id: msg.id, error: { code: e.code ?? -32603, message: e.message } }),
  )
})
