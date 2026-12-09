# Updating from upstream without losing the customisations

Status: active model for this fork (`Duds/dontbemichael`).
Owner: Dale Rogers. Related: `docs/designs/inference-provider-openrouter.md`,
`electron-builder.yml` (publish block), `scripts/sync-upstream.sh`.

## The model: a rebase stack, never merges

`main` in this fork is **upstream/main plus the custom commits on top**
(currently 4: OpenRouter provider, Telegram foundation, OAuth connect,
toggle/env fixes). Upstream changes are taken by **rebasing** the stack
(`scripts/sync-upstream.sh`), never by merging upstream into `main`.
Merges would bury the stack inside history and make every later sync a
fresh archaeology dig; a stack rebases commit by commit, and conflicts
surface one custom feature at a time.

Remotes (already set):

| Remote     | Repo                                  | Role                        |
| ---------- | ------------------------------------- | --------------------------- |
| `origin`   | `Duds/dontbemichael`                  | the fork; push target       |
| `upstream` | `agentvivekkumar/dontbemichael`       | the author; fetch-only      |

Customisations are kept as small as possible and mostly in new files
(`src/shared/inferenceProvider.ts`, `src/main/openRouterOAuth.ts`,
`src/main/telegram.ts`, the Settings component, tests), with thin hooks in
shared files (`config.ts`, `index.ts`, `preload`, `officeKeys.ts`,
`en.json`). That shape is deliberate: thin hooks conflict rarely, and when
they do, the fix is mechanical.

## Updating

```
scripts/sync-upstream.sh              # fetch upstream, rebase, typecheck + tests
scripts/sync-upstream.sh --dry-run    # preview: counts, stack, suggested version
# on conflict: resolve, git rebase --continue, re-run typecheck/tests by hand
git push --force-with-lease origin main
```

The script makes a `pre-sync-<timestamp>` branch before touching anything,
refuses a dirty tree, stops on the first conflict, and never pushes.

## Releases and the updater

- `electron-builder.yml` `publish` points at **this fork**
  (`Duds/dontbemichael`), so an installed custom build only ever offers
  custom releases, never an upstream build that would overwrite the
  customisations. (It pointed at upstream until this change; the risk was
  an auto-update silently removing OpenRouter/Telegram.)
- Fork releases are cut by `.github/workflows/release-duds.yml` on a
  `duds-v*` tag (macOS). GitHub disables workflows in forks by default:
  enable Actions in the fork repo once. The upstream `release.yml` is left
  inert on the fork (no `v*` tags pushed here).
- **Version rule:** a fork release version must be strictly greater than
  both the last fork release and upstream's latest (the sync script prints
  a suggestion). Semver-stable only (no prerelease suffixes), so
  electron-updater offers it to the installed custom builds. Never reuse a
  version; if upstream later ships the same number, the next fork release
  is the one after.

## Signing: the honest limit

True one-click in-app updates on macOS need a Developer ID Application
certificate (Apple Developer Program) signing the update builds; the
notarize hook already consumes `APPLE_*` secrets when present (see
`release-duds.yml`). Without it, builds seal ad hoc: they run fine when
installed by hand, but Squirrel.Mac will not replace an existing app with
a differently-signed download. Until signing exists, “update” means:
download the new DMG from this fork's releases (or `npm run dist:mac`
locally) and replace the app. Customisations are in the source either way,
which is the point of the stack.

## Ratchets

- `main` must always read as upstream + stack: `git log upstream/main..main`
  shows only custom commits. If a sync merges instead, redo it as a rebase.
- `publish` in `electron-builder.yml` must stay `Duds/dontbemichael`.
- New custom features land as new files plus thin hooks, with tests, like
  the existing ones; a large in-place rewrite of a shared file is what
  makes the next upstream sync hurt.
