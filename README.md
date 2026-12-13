# tenders-records

A SqwiroClaw plugin for the tenders desk. It lets the tenders agent keep the record of a tender, one step at a time:

- **`add`**: record an opportunity found on one of the sources of a country you opened. It checks the country, the source, the title,
  the reference and the deadline, and records each opportunity once.
- **`judge`**: judge it on six parts (fit, eligibility, effort, value, deadline risk, chance to win), each a score from 1 to 5 and one
  sentence. A found opportunity becomes judged.
- **`stage`**: move it to **preparing** (with the entity that bids), **submitted**, **won** or **lost**.

Reading what is recorded is the plugin `tenders-sources`.

## What stays in your hands

- **A bid is marked submitted only by you.** `stage` to submitted only asks you, in the Sqwiro Claw app. Nothing changes until you
  approve. This plugin cannot mark anything submitted.
- **A reserved bid (for example AGPO) goes only under the entity the country's profile names, with a certificate in Documents that
  lasts past the deadline.** SqwiroClaw refuses otherwise, and checks again when you approve.
- **Each call waits for you at first.** A new plugin's write tools start as "approve": you see each one before it happens. Only you
  change that rule.

## Install it in SqwiroClaw

Ask your agent to find it (`plugin_search`, "tenders") and install it (`plugin_install`). You get one approval card that shows its
tools, what it may read and write, the release tag and Bernard's release approval line. Approve it and it is on.

## What it needs

- One permission: to **ask SqwiroClaw to record and move tender opportunities** (store scope `office:ask`). SqwiroClaw does each step
  itself with the tenders tools' own checks, and only for the tenders agent during its own run.
- Nothing is read by this plugin. No network address, no shared folder and no secret. Which countries are open, their sources and their
  reserved schemes are SqwiroClaw's own settings, never this plugin's.

## What it will not do

- Reach the internet or any other host.
- Mark a bid submitted, change a grant, delete anything, or move an opportunity backwards (never back from submitted, won or lost).
- Read your tasks, notes, knowledge or the contents of a document.

## An example

The tenders agent finds a tender and calls `tenders-records.add` with its country, source, reference, title, buyer and deadline. It
answers: `Recorded an opportunity: Water pumps (opp-1b2c3d4e), deadline 1 Jun 2030, 09:00`.

## Migration notes

The plugin's asks also follow your 'Find, judge and stage tenders' rule: set it to Free, as well as the plugin's own rule, for the plugin to record and stage tenders. Marking one submitted is always your approval.

Both rules apply and the stricter wins, so the plugin never does more than the tenders agent's own tools.

## Supported platforms

mac and cell. Its own tests (`node --test tests/`) run on a Mac. `cell` is listed from 0.2.0 so that a business's cell, whose host runs plugin containers, can install it; its first run there is being checked right after this release, and 0.2.1 follows if that run finds a problem. This plugin has no code that depends on either platform: it asks SqwiroClaw to do each step.

## Version 0.2.0

0.2.0 changes nothing in how the plugin works; it only adds `cell` to the platforms. 0.1.0 listed `mac` only.
