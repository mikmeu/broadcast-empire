# Broadcast Empire: notes for Claude

A tycoon game (React, three.js, Electron) built for a designer, Mike (`mikmeu` on GitHub). The work goes by issues and versions: see [PIPELINE.md](PIPELINE.md). Before changing anything, look up what it touches in [Decisions.md](Decisions.md) (how the game is built and why), [CHANGELOG.md](CHANGELOG.md) (what is released) and the README (commands, releasing, the website). Decisions.md and the changelog are long: search them for the system, don't read them whole.

## Before acting

- **Look at the graph first.** `graphify-out/` (gitignored, so local only) holds a knowledge graph of the code: read `graphify-out/GRAPH_REPORT.md`, or `graphify query "<question>"`, `graphify explain "<node>"`, `graphify path "A" "B"` for the parts a request touches. Check it is not stale (`Built from commit` against `git rev-parse HEAD`); `graphify update .` refreshes it at no cost.
- **Numbers live in `src/config/balance.ts`** and the office in `src/config/office.ts`; they are not repeated in Decisions.md.

## Rules

- **Commits:** in a session with Mike, only when he asks. The pipeline's agents commit only on their issue's branch (`issue/<n>-<name>`) or the version's branch (`next/<version>`), and never push: the dispatcher does. Never push with `--all` or `--mirror`, or any branch other than `main`, `issue/*` and `next/*`: the history before 0.10.0 (`phase-*`, `release-*`, `website`, `refs/history/`) exists on Mike's Mac only and stays private.
- **Never commit `design/references/`.** Those are other people's photos, used as references only; it is excluded through `.git/info/exclude`, so never `git add -f` it. Saying a model is "after the designer's photo" is fine.
- **`lore.md` and `website.md` are Mike's** (the world of the game, and his brief for the website): read them, change them only when asked.
- **Recorded voice lines** (`public/voice/`) must not change their words without asking. A changed or new line goes on `TO_RECORD` in `src/config/voiceOver.ts` until its recording is in, and `npm run voice-over` rewrites `design/voice-over.md` (a test holds both).
- **A change to what is saved** bumps the save version with a migration in `src/sim/save.ts`, so older games load.
- **Balance:** the test players (`src/sim/bots.ts`, `npm run simulate`) guard the economy. When a change moves them (a bot goes bankrupt, a start no longer reaches the black), measure it, say so in the issue, and relax a guard only with the reason in the test.
- **Text in the game and the docs** is plain, short and concrete, in the voice of the existing text; British spelling; the player is "you".

## Tests

- **Where a test goes:** next to the file that holds the rule, under its name: `src/sim/licenses.ts` is tested in `src/sim/licenses.test.ts`, a subject of its own in `licenses.renewals.test.ts`, a whole game by the test players in `bots.<what it guards>.test.ts` (`.long.test.ts` when it plays years). Add to the file that is there. Never a file per version, phase or issue: the issue number goes in the describe title. `src/fileNames.test.ts` holds this.
- `npm run typecheck`, and `npm run test:related -- <files>` for the tests of what you touched: `vitest related` without the long tests, which runs a file that only timed out again on its own and ends with a verdict. The full suite (`npm test`, about 2,000 tests, minutes on all cores) is not for the server or Mike's laptop unless asked. On GitHub Actions every push gets the build and the quick tests; the long tests (`*.long.test.ts`, whole games from 1970 to 2030) hold up no build: they run in `long.yml` on the version's branch after a merge that touches game logic, and `release.yml` runs everything (see PIPELINE.md, "Testing: what runs where"). Don't raise a time limit to make one pass: a game that got much slower is a bug to find.
- Never wrap vitest in a timeout that kills only `npx`: its workers keep spinning. After killing a run: `pkill -9 -f experimental-import-meta-resolve`.
- A test loop like `while (s.day < N)` needs a bankruptcy check, or it never ends when a bot goes bankrupt.
- Checking in a real browser: `npm run dev` and playwright-core; on Mike's Mac use Microsoft Edge (`/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`), Chromium.app there is broken.
