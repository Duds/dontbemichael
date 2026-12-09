#!/usr/bin/env bash
# Sync the custom fork stack onto the latest upstream, without losing the
# customisations.
#
# Model (docs/designs/upstream-sync.md): `main` here is ALWAYS
# upstream/main plus the custom commits on top. Updating = rebasing that
# stack onto the new upstream/main, never merging upstream into main
# (merges bury the stack and make the next sync painful).
#
#   scripts/sync-upstream.sh           fetch, rebase, verify
#   scripts/sync-upstream.sh --dry-run show the plan, change nothing
#
# Safety: refuses a dirty tree or a non-main branch, makes a
# pre-sync-<timestamp> backup branch before rebasing, stops on the first
# conflict for manual resolution, and NEVER pushes. Review, then:
#   git push --force-with-lease origin main
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

branch="$(git branch --show-current)"
[ "$branch" = "main" ] || { echo "sync: must be on main (on $branch)" >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "sync: dirty tree, commit or stash first" >&2; exit 1; }

echo "sync: fetching upstream…"
git fetch upstream --quiet

behind="$(git rev-list --count main..upstream/main)"
ahead="$(git rev-list --count upstream/main..main)"
echo "sync: $behind upstream commit(s) to take, $ahead custom commit(s) to replay:"
git log --oneline upstream/main..main | sed 's/^/  custom  /' | head -20

# Next custom version suggestion: strictly greater than both the current
# package version and upstream's, so electron-updater always sees a step up
# (and a future upstream release can never collide with a fork version).
node -e '
const { execSync } = require("node:child_process");
const cur = JSON.parse(require("node:fs").readFileSync("package.json", "utf8")).version;
const up = JSON.parse(execSync("git show upstream/main:package.json", { encoding: "utf8" })).version;
const bump = (v) => { const [a, b, c] = v.split("-")[0].split(".").map(Number); return [a, b, (c || 0) + 1]; };
const cmp = (x, y) => { for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] - y[i]; } return 0; };
const next = cmp(bump(cur), bump(up)) >= 0 ? bump(cur) : bump(up);
console.log(`sync: versions current=${cur} upstream=${up} suggested next custom=${next.join(".")}`);
'

if [ "$behind" -eq 0 ]; then echo "sync: already on the latest upstream. Nothing to do."; exit 0; fi
if [ "$DRY_RUN" -eq 1 ]; then echo "sync: dry run, no changes made."; exit 0; fi

backup="pre-sync-$(date +%Y%m%d%H%M%S)"
git branch "$backup"
echo "sync: backup branch $backup created"

if ! git rebase upstream/main; then
  echo "sync: CONFLICTS. Resolve them, then:" >&2
  echo "  git add -A && git rebase --continue" >&2
  echo "  …then re-run the verify step below by hand. Backup: $backup" >&2
  exit 2
fi
echo "sync: rebase clean. Verifying (typecheck + inference/Telegram slice)…"
npm run typecheck
node --test test/inference-provider.test.cjs test/openrouter-oauth.test.cjs test/telegram.test.cjs test/inference-settings-ui.test.cjs test/agent-provider.test.cjs 2>&1 | tail -5
echo "sync: verified locally. Review with: git log --oneline upstream/main..main"
echo "sync: publish with: git push --force-with-lease origin main"
