# Review drills

Scripts used in the two five-round reviews. They use made-up data only and are **not** part of
`npm test`. Run from the `app` folder; each takes the app folder as its argument unless noted.

| Script | What it checks | Run |
|---|---|---|
| `fuzz.js` | 900-page crawl, random saves and hostile requests | `node tools/qc/fuzz.js . 101` (last number = seed) |
| `chaos.js` | 19 crash, kill, failed-save and lost-folder drills | `node tools/qc/chaos.js .` |
| `attack.js` | 14 attempts from outside (wrong host, no key, cross-site...) | `node tools/qc/attack.js .` |
| `r3.js` | bad addresses, 600 saves under load | `node tools/qc/r3.js .` |
| `states.js` | no vault, no settings, empty vault, view only | `node tools/qc/states.js .` |
| `redos.js` | slow-pattern attacks on the note reader | `node tools/qc/redos.js .` |
| `leak.js` | memory over 6,000 requests | `node --expose-gc tools/qc/leak.js .` |
| `rehearse.js` | install, update, older package refused, roll back, uninstall, vault unchanged (temporary home) | `node tools/qc/rehearse.js` |
| `mutate.py` | breaks the code on purpose 355 ways to see if tests notice (~12 min) | `python3 -I tools/qc/mutate.py` |
| `sweep.js`, `awkward.js`, `who.js` | browser pass over every page and width; very long names | need the `playwright-cli` tool and a running sample copy; see the top of each file |

Some scripts were written against a scratch folder and may need a path adjusted. Results of the
last run are in `docs/TEST_RESULTS.md`.
