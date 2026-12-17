# Contributing

secure-input is a TypeScript plugin for Paseo 0.15.0 and later: a React Native half in the Paseo app (the pill, the form, the settings screen) and a Node.js half on the daemon (the tools, the requests, the sets in `drop/`). A change must keep [SECURITY.md](SECURITY.md) true: no value in a tool result, a message, a pill, a status, an RPC answer, a log or a state file. Update the user documentation when behavior changes, and verify its claims against the implementation.

## Setup

Node.js 22.12.0 or newer and npm, on macOS or Linux, as a user that is not root:

```sh
npm ci
npm run check                        # typecheck the three TypeScript projects, then the full test suite
npm test -- tests/registry.test.ts   # one file
```

The tests use real files, directories and child processes, need `git` and `/bin/sh`, and refuse to run as root: their permission cases need a user the kernel can refuse. The suite passes on macOS and on Linux; the plugin itself has been run on macOS only.

On Windows most of the suite cannot pass, because it is built from POSIX permissions, links and `/bin/sh`. `npm run typecheck` and `npm test -- tests/windows.test.ts tests/form-state.test.ts` cover Windows access lists, form validation, sealed two-field delivery and release. The filesystem tests require Windows PowerShell 5.1 and a local volume with Windows ACL support.

`npm run typecheck` checks three projects. `tsconfig.server.json` holds the daemon half and the tests that load nothing of the app, with Node's types; `tsconfig.client.json` the app half, which runs on Hermes, with neither Node's types nor the DOM's; `tsconfig.client-tests.json` the tests that import modules of `client/`, which bring React Native's global types with them. A new test that imports `client/` goes in the third project and in the exclusions of the first; `tests/client-boundaries.test.ts` fails until it does.

The development SDK (`@getpaseo/*`) is pinned to 0.15.0, the oldest release the manifest accepts, so typechecking proves the plugin uses only that API, and `tests/mirrored-constants.test.ts` holds the most one Paseo RPC may carry, which bounds a submission, to that release's protocol and relay. Among the `@getpaseo/*` packages, runtime code imports only `@getpaseo/plugin`; `@getpaseo/client` and `@getpaseo/protocol` stay development dependencies, absent from an npm installation. The runtime dependencies are `@noble/ciphers`, `@noble/curves` and `@noble/hashes`; Paseo supplies `zod`, `react`, `react-native` and `@tanstack/react-query`.

## The documents are tested

`tests/docs.test.ts` holds README.md, SECURITY.md, OVERVIEW.md and the skill to the code where a check can: the tool names, the «…» strings against the English text in `client/messages.ts`, the plugin's messages and refusals as quoted, the numbers with a unit against the constants behind them, local links and anchors in the checkout, the request examples, the list of ways a set goes, and the `.env`, whole-file and remote-file recipes, which it runs with a value in a real file. It does not validate every prose claim, host behavior, external links or live commands; review those against the source and recorded validation evidence. When a document changes, change what the test claims of it in the same commit; never loosen the test to let a sentence pass. `tests/canary.test.ts` sends recognisable values through the tools and the whole plugin, and fails if one turns up anywhere but in the files in `drop/`.

`docs/preview.png` is rendered from `docs/preview.svg` by `scripts/preview-png.sh` (Chrome and the Swift toolchain, macOS).

## The app's languages

The words of the pill, the form and the settings screen are in `client/messages.ts`, one resource per language. English is the source: change a sentence there first, then in every other language. Paseo falls back to English key by key, so a missing key would show one English line in a translated screen; `tests/messages.test.ts` fails until every language has every English key, in each plural form its language needs. Three sentences name the retry limit in words, and the same test holds `MAX_RETRIES` to the number they say. A new language is a resource under its canonical tag, shown once Paseo offers that language.

## Changelog and releases

Versions follow [semantic versioning](https://semver.org). A pull request with a user-visible change adds an entry under `## Unreleased` at the top of `CHANGELOG.md`, in the `Added`, `Changed`, `Fixed` or `Removed` group. That section becomes the release notes, so write for people who run the plugin.

To cut a release from an up-to-date `main`:

```sh
node scripts/release.mjs prepare minor   # or patch, major, premajor, preminor, prepatch, prerelease (beta id), or 1.2.3-beta.1
npm run check
```

`prepare` dates the Unreleased section, sets the version in `package.json` and `package-lock.json`, and prints the commit, push and tag commands. It does not touch `PLUGIN_VERSION` in `shared/limits.ts`, which the settings screen shows: set it, and the version `tests/mirrored-constants.test.ts` expects of it, before the commit, or `npm run check` fails. Pushing the `v` tag starts the [Release workflow](.github/workflows/release.yml), which checks that the tag is on `main`, matches `package.json`, has a dated changelog section and is newer than everything on npm; packs and checks the tarball; runs the suite on macOS and Ubuntu with Node 22.12 and 24; publishes with `npm publish --provenance`; and creates the GitHub release from the changelog. Prereleases go to the `next` dist-tag and are marked as prereleases on GitHub.

A run that failed for a reason outside the tagged commit, such as npm settings or a flaky runner, can be run again from the same tag with `gh workflow run release.yml --ref vX.Y.Z`; a version already on npm is not published again, and the run only completes the GitHub release. A fix to the code needs a new version.

Publishing uses npm trusted publishing, so the repository stores no npm token: the trusted publisher on npmjs.com names repository `dutchakdev/paseo-plugin-secure-input`, workflow `release.yml` and environment `npm`. Keep that environment limited to `v*` tags in the repository settings, since npm does not check which ref a run started from.

`npm pack` and `npm publish` run `prepack`, which writes `npm-shrinkwrap.json` (the production part of `package-lock.json`: the three `@noble/*` packages), and `postpack`, which deletes it. npm publishes the shrinkwrap and honors it when Paseo installs the plugin; the plugin directory requires it for a package with runtime dependencies, and `scripts/check-package.mjs` rejects a tarball without it, with what the plugin does not run from (`tests/`, `docs/`, `scripts/`, `.github/`), or with a file that differs from the commit checked out, read from Git (the shrinkwrap is rebuilt from that commit's `package-lock.json`), so commit before you run it. It stays out of Git, because npm would prefer it to `package-lock.json` for development installs; if packing is interrupted, run `node scripts/shrinkwrap.mjs remove`.

The plugin directory on paseo.sh pins an npm version: once the plugin is listed, a new npm release reaches its listing through a bump pull request in [getpaseo/plugins](https://github.com/getpaseo/plugins), and the listing changes when a reviewer approves it. The listing text is `OVERVIEW.md` in the package: update it when setup or behavior changes, and keep install commands out of it, which the directory rejects and so does `scripts/check-package.mjs`. Paseo Cafe expects npm's `latest` to match `package.json` on `main`, so push the tag right after the release commit.

## Live validation

Run the plugin from the checkout with `paseo plugin install "$PWD"`. After each edit, reload it rather than restarting the daemon; source edits are not picked up by themselves:

```sh
paseo plugin reload secure-input
paseo plugin ls          # expect: running
paseo plugin logs secure-input
```

`running` covers the daemon half only. The app checks its own version before it runs the client half, so check the pill, the form and the settings screen in the app as well, on the desktop and on a phone, in light and dark themes, in English and in Korean, and press «Check» on each. Use test values, never a real secret. Report automated checks separately from what you saw in the app.

Observed on Paseo 0.14.0-beta.1 with Claude Code 2.1.311 and Codex 0.164.0: Claude Code lists the tools as `mcp__paseo__request_secret` and the other three alike, deferred until loaded with `ToolSearch`; Codex has them as nested tools of `exec`, listed in `ALL_TOOLS`, and one Codex model did not find them until told to look there. In Claude Code's `default` mode and Codex's `auto` mode every call asked for permission, and Claude Code also before each `cp` of a delivered file. Kimi and other modes were not tried.

## Paseo compatibility

`paseo-plugin.json` claims Paseo `>=0.15.0`, an open range: a new Paseo release needs no change to the plugin, and no document names a newest supported release. The SDK stays pinned at the oldest release the range admits (see [Setup](#setup)). The [Paseo compatibility workflow](.github/workflows/paseo-compat.yml) finds out when a release breaks the plugin: every day, or by hand for the versions you give it, it tests npm's `latest` and `beta` of `@getpaseo/cli` on macOS and Ubuntu, with no provider key and no secret.

```mermaid
flowchart LR
  T["npm: latest, beta"] --> C{"claimed by<br/>paseo-plugin.json?"}
  C -- no --> S["skipped"]
  C -- yes --> K{"passed for<br/>this commit?"}
  K -- yes --> N["not tested again"]
  K -- no --> R["scripts/paseo-compat.mjs<br/>on macos-15 and ubuntu-24.04"]
  R -- fails --> I["paseo-compat issue<br/>opened or updated"]
  R -- reaches no verdict --> H["paseo-compat-harness issue<br/>opened or updated"]
  R -- passes on both --> P["issues closed,<br/>pass recorded"]
```

One run of `scripts/paseo-compat.mjs <version>` prints a line per step and ends in pass, skip, fail (exit 1) or unverified (exit 3):

| Step | What it checks |
| --- | --- |
| 1 range | The release's own `assertPluginCompatibility` (`@getpaseo/protocol`) admits it for the daemon and the app. A release outside the range is skipped, not failed. |
| 2 sdk | With `--with-sdk`, as the workflow runs it: `npm run typecheck` and `npm test` against the release's `@getpaseo/*` and its exact Zod peer when specified, installed over the pinned ones and put back afterwards. |
| 3 daemon | The release's CLI, in a temporary prefix, starts a daemon in a temporary home on a free port, never 6767. The plugin, installed from the checkout, is `running` and logs "Plugin ready". |
| 4 rpc | Through that daemon, with the release's client: the diagnostics answer parses with the plugin's own schema, and reading an unknown request gets the plugin's refusal. |
| 5 hooks | An agent of the built-in `mock` provider opens its session through the plugin's `agent.session_open` hook and runs one turn; the diagnostics then show no hook failure. |
| 6 cleanup | The daemon stops, the pinned SDK is back and the temporary directory goes, after a failure, a timeout, Ctrl-C or a hangup too. Each command runs in a process group of its own, which a timeout kills whole. Only killing the script itself (`kill -9`) leaves them behind. |

```sh
npm run test:paseo -- 0.15.0              # steps 1 and 3 to 6, against that release
npm run test:paseo -- 0.15.0 --with-sdk   # with step 2
```

It is safe to run inside a Paseo agent: what it starts gets an allowlist of the environment (no provider key or configuration directory, no `PASEO_*`) and a home directory of its own, and talks only to the daemon it started. The mock provider needs no key, but it calls no tools, so the four tools stay unexercised; for a beta, add a round of [live validation](#live-validation) with a real agent.

A version the plugin fails with gets one issue, `Paseo <version> compatibility`, labelled `paseo-compat`, with each runner's failed step and the run. To fix it, make the plugin work on both the oldest claimed release and the new one; if the new release dropped something the plugin cannot do without, raise the minimum in `paseo-plugin.json` and the pinned SDK together. Neither adds an upper bound. A run that ends unverified is the check's to fix, not the plugin's: the mock provider (it exists only in a development daemon, `PASEO_NODE_ENV=development`, and can change in any release), a CLI option or output, a module of the release, or the network was not what `scripts/paseo-compat.mjs` expects. Such a version gets an issue labelled `paseo-compat-harness` instead, and no pass is recorded for it.

Each run that still ends so updates its issue, and the first that ends otherwise closes it: a pass on every runner for `paseo-compat`, a verdict on every runner for `paseo-compat-harness`. A pre-release that npm's `latest` and `beta` have both moved past is tested no more, so a scheduled run closes its issues. A run started by hand from another branch only prints what it would do.

Two follow-ups would make the check stronger. A stub ACP agent, registered as a custom provider the documented way, could replace the development-only `mock`. A count of hook calls in the plugin's diagnostics would turn step 5's "no hook failed" into "every hook ran", but it changes the diagnostics contract, so it waits for a plugin release.

## Issues and pull requests

For a bug, include the steps to reproduce it, what you expected and what happened, the plugin, daemon and app versions, the daemon's OS and the agent. Leave out every real secret, the content of any `si-secret-` file, private paths and host names. A vulnerability goes through the private report that [SECURITY.md](SECURITY.md#reporting) describes, never an issue.

A pull request explains the resulting behavior, the tests that hold it and the documents it changed, and says what was not checked live. Keep changes focused so they can be reviewed on their own.
