# Releasing Story Writer

A release is ALL of these steps, done end to end without asking for
confirmation at each one. Never hand any step back to the user or claim it
is out of reach — every step works from this folder with `$GITHUB_PAT`.

Story Writer is a `peckboard:plugin@1.0.0` component (plugin SDK 1.0.0) and
needs PeckBoard 0.2.0+. `peck-plugin` comes from the SDK tag
(`cargo install --locked --git https://github.com/PeckBoard/peckboard --tag plugin-sdk-v1.0.0 peckboard-plugin-tool --root .tooling`;
`build.sh` picks up `.tooling/bin/peck-plugin`).

1. `npm test` passes; `bash build.sh` builds and checks `dist/story-writer.wasm`.
   Before a release with behaviour changes, run the smoke scenario on a
   scratch PeckBoard of the newest release
   (`node <peckboard>/scripts/plugin-smoke.mjs <binary> dist/story-writer.wasm scripts/plugin-smoke/story-writer.json`).
2. Bump `package.json` + `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`),
   then `npm run manifest` (manifest.json carries the version) and rebuild;
   commit `Release vX.Y.Z`; push `HEAD:main`; tag `vX.Y.Z` and push the tag.
3. GitHub release `vX.Y.Z` on firestar/peckboard-story-writer with
   `dist/story-writer.wasm` attached as `story-writer.wasm`
   (`GH_TOKEN=$GITHUB_PAT gh release create ...`; use `--notes-file`).
4. Update the `story-writer` entry in PeckBoard/creative-flows
   **`registry-v2.json`** (PeckBoard 0.2.0+ installs only from v2 indexes;
   `registry.json` is the frozen v1 index for 0.1.x and stays at 0.1.8) via
   the GitHub contents API (`$GITHUB_PAT`): `version`, `url`
   (`.../releases/download/vX.Y.Z/story-writer.wasm`), `sha256` of the
   DOWNLOADED release asset, `capabilities` / `hooks` (copy from
   manifest.json), and `min_peckboard` (at least 0.2.0; raise it whenever the
   component needs a newer core). Commit message `Story Writer vX.Y.Z`.

The release is not done until step 4 is committed.

An update whose manifest requests anything new (a capability, route, hook,
higher limits) waits for the operator to accept it; say in the release notes
what a new item is for.
