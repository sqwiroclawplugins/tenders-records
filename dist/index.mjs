// The template plugin (the SqwiroClaw plugin standard, docs/plugins.md). An MCP server over stdio: one JSON-RPC 2.0 message per line
// on stdin, one answer per line on stdout. It lists exactly the tools its plugin.json declares, by their short names, and answers
// tools/call. It imports nothing but Node's own modules, so its bundle (dist/index.mjs) is the whole of what runs.
import { createInterface } from 'node:readline'

const NAME = 'tenders-records'
const VERSION = '0.1.0'
const TOOLS = [
  {
    name: 'greet',
    description: 'Say hello to someone by name.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Who to greet' } }, required: ['name'], additionalProperties: false },
  },
]

/** The tools themselves: each takes its arguments and returns text. Throw to report a failure. */
const handlers = {
  greet: ({ name }) => {
    if (typeof name !== 'string' || !name.trim()) throw new Error('name is required')
    return `Hello, ${name.trim()}!`
  },
}

function answer(msg) {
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
        return { content: [{ type: 'text', text: String(fn(msg.params?.arguments ?? {})) }] }
      } catch (e) {
        return { content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true }
      }
    }
    default:
      throw Object.assign(new Error(`Method not found: ${msg.method}`), { code: -32601 })
  }
}

const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`)
createInterface({ input: process.stdin }).on('line', (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  if (msg.id === undefined) return // a notification (notifications/initialized): nothing to answer
  try {
    send({ jsonrpc: '2.0', id: msg.id, result: answer(msg) })
  } catch (e) {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: e.code ?? -32603, message: e.message } })
  }
})
