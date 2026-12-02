# Graph Report - yitiji-app  (2026-12-03)

## Corpus Check
- 5 files · ~5,121 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 1, .log 1, .jsonc 1)

## Summary
- 51 nodes · 87 edges · 9 communities
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4ce979c9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- api
- test.mjs
- worker.js
- scripts
- 一体机 App + 云端后台
- package.json
- startSession
- q
- devDependencies

## God Nodes (most connected - your core abstractions)
1. `api()` - 19 edges
2. `q()` - 7 edges
3. `current()` - 7 edges
4. `startSession()` - 7 edges
5. `scripts` - 6 edges
6. `digest()` - 6 edges
7. `fail()` - 6 edges
8. `limit()` - 5 edges
9. `hex()` - 4 edges
10. `random()` - 4 edges

## Surprising Connections (you probably didn't know these)
- `digest()` --calls--> `hex()`  [EXTRACTED]
  worker.js → worker.js  _Bridges community 2 → community 7_
- `api()` --calls--> `random()`  [EXTRACTED]
  worker.js → worker.js  _Bridges community 2 → community 0_
- `startSession()` --calls--> `random()`  [EXTRACTED]
  worker.js → worker.js  _Bridges community 2 → community 6_
- `api()` --calls--> `digest()`  [EXTRACTED]
  worker.js → worker.js  _Bridges community 7 → community 0_
- `startSession()` --calls--> `digest()`  [EXTRACTED]
  worker.js → worker.js  _Bridges community 7 → community 6_

## Import Cycles
- None detected.

## Communities (9 total, 0 thin omitted)

### Community 0 - "api"
Cohesion: 0.31
Nodes (10): adminNames(), api(), body(), cleanName(), current(), equal(), fail(), num() (+2 more)

### Community 1 - "test.mjs"
Cohesion: 0.25
Nodes (5): a, admin, b, now, samples

### Community 2 - "worker.js"
Cohesion: 0.38
Nodes (6): CMDS, enc, FIELDS, hex(), passwordHash(), random()

### Community 3 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, db:local, db:remote, deploy, dev, test

### Community 4 - "一体机 App + 云端后台"
Cohesion: 0.40
Nodes (4): Deploy, How data flows, Local, 一体机 App + 云端后台

### Community 5 - "package.json"
Cohesion: 0.50
Nodes (3): name, private, type

### Community 6 - "startSession"
Cohesion: 0.50
Nodes (4): cookie(), fetch(), json(), startSession()

### Community 7 - "q"
Cohesion: 0.50
Nodes (4): digest(), limit(), q(), scheduled()

### Community 8 - "devDependencies"
Cohesion: 0.67
Nodes (3): devDependencies, wrangler@^4, wrangler

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `api()` connect `api` to `worker.js`, `startSession`, `q`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._