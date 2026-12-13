# tenders-records: the guide for agents

## What it adds

Three write tools; the model sees them as `tenders-records.<tool>`, the Authority Matrix action is `plugin.tenders-records.<tool>`. A new
plugin's write tool starts as `approve`: each call waits for the owner. Read the records with `tenders-sources.list`. Only the tenders
agent can use them, and only during its own run: SqwiroClaw refuses any other.

| Tool | Arguments | What it asks SqwiroClaw | Answer |
|---|---|---|---|
| `add` | `country`, `source`, `ref`, `title`, `deadline` (ISO date and time); optional `url`, `buyer`, `value`, `reservedFor` | `opportunity.add` | `Recorded an opportunity: <title> (<id>), stage found` |
| `judge` | `id`, and `fit`, `eligibility`, `effort`, `value`, `deadlineRisk`, `chance`, each `"N: one sentence"`, N 1 to 5 | `opportunity.judge` | `Judged an opportunity (<id>), stage judged` |
| `stage` | `id`, `stage` (preparing, submitted, won, lost), and with preparing `bidder` (an entity id) | preparing: `opportunity.prepare`; submitted: `opportunity.submit`; won or lost: `opportunity.close` | one line with the id and the stage; for submitted, the owner's approval card id, and the stage stays preparing until they approve |

SqwiroClaw runs the tenders tools' own checks, and a refusal comes back in SqwiroClaw's own words as an error result: a country not open,
a source not that country's, missing title, reference or deadline, an unknown reserved scheme, already recorded, no such opportunity, six
parts not all judged, a bid not judged or without a named entity, a reserved bid (AGPO) under the wrong entity or without a certificate
that outlives the deadline, a stage out of order. The plugin itself only refuses `stage` found or judged (use `judge`) and an unknown stage.
Never retry a refused call with changed words to get past a rule: a reserved bid refused for a certificate is for the owner to fix in Documents.

## Settings

None. Permissions: no hosts, no folders, store scope `office:ask` only.

## The store request it makes

One: `store.ask { action: "opportunity.add" | "opportunity.judge" | "opportunity.prepare" | "opportunity.close" | "opportunity.submit", ... }`,
settled with the Aiapps Developer (AIA-217, sqwiro-hq f1102c3). The fields are those of the tool: `add` the nine above; `judge` the id and
six parts; `prepare` `{ id, bidder }`; `close` `{ id, outcome: "won" | "lost" }`; `submit` `{ id }`. SqwiroClaw answers `{ id, stage }`, and
for `submit` also `approval`, the owner's pending card id. The plugin writes no record, reads nothing and marks nothing submitted: only the
owner's approval does. `askOffice` in `src/index.mjs` is the only place that knows the shape.

## Migration notes

The plugin's asks also follow your 'Find, judge and stage tenders' rule: set it to Free, as well as the plugin's own rule, for the plugin to record and stage tenders. Marking one submitted is always your approval.

Both rules apply and the stricter wins, so the plugin never does more than the agent's own tools. If an ask is refused with "the tenders tools are not yours to use now", that rule is not Free: tell the owner; never work around it.

## Test it

`node --test tests/` (10 tests). They start the bundle over stdio and play SqwiroClaw's part, answering `store.ask` as AIA-217 settled it
and refusing in SqwiroClaw's words; every name and value is made up. They check `tools/list` against `plugin.json`, what each tool asks
for, a refusal passed on as an error result, that submitted only asks, and that no other request or action is ever made. The checks
themselves (reserved bids, stage order) are SqwiroClaw's own tests, not repeated here.

## Rebuild `dist/index.mjs`

The build is `copy`: `cp src/index.mjs dist/index.mjs`, then run the tests. Keep `TOOLS` in `src/index.mjs` equal to `plugin.json`'s
`tools` (names, descriptions, `args` = `inputSchema`). The source imports only Node's own modules.

## Platforms its tests ran on

mac (Node 22 and later on macOS): `node --test tests/`. `cell` is listed from 0.2.0 BEFORE its first run in a cell's plugin container, so that a dev cell can install it at all (SqwiroClaw refuses a plugin that does not list its platform). That first cell run follows the release; if it finds a problem the fix is 0.2.1. Do not read `cell` here as already verified.

## What an agent must never do with it

- Never put a host, a key, a path or a customer's data in it or in a test; tests use made-up values.
- Never make it mark a bid submitted, check around SqwiroClaw, or ask for any action other than the five `opportunity.*` ones.
- Never change a released version: raise `version` in `plugin.json` and release again.
- Never push or release except through `plugin_publish` and `plugin_release`.
