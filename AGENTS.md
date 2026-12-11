# AGENTS.md

Working contract for coding agents. `README.md` is for humans; this file is the short, binding version.

## What this is

A static browser tool that rewrites Bambu Studio / MakerWorld `.3mf` archives into plain core 3MF that Cura, PrusaSlicer and Anycubic accept, keeping painted faces, the filament palette, per-part extruders, plate layout and the designer's process settings.

No build step, no bundler, no framework, no backend. GitHub Pages publishes the repository root on push to `main`. The public hostname is `3mf.pulcitopi.qzz.io`, mirrored in `CNAME` and in the repository Pages settings: keep the two in sync, and change neither as a side effect of another task.

## Repository map

| Path | Role |
| --- | --- |
| `index.html` | Markup (Tailwind CDN classes), SEO metadata, and the whole browser glue script: drop zone, log, modal, download. Loads the CDN scripts and the two local ones. |
| `sanitizer.js` | The engine. UMD wrapper, zero dependencies, also loadable from Node. ~1.6k lines, regex-driven. |
| `preview.js` | Three.js source/sanitized viewer, browser-only, with hand-rolled orbit controls. |
| `tests/sanitizer.test.js` | `node:test` suites for the engine. |
| `package.json` | One devDependency (`jszip`) and the `test` script. |
| `privacy.html` | Standalone privacy policy page, linked from the README only. |
| `favicon.svg`, `favicon.png`, `apple-touch-icon.png` | Icons referenced from the HTML. |

## Commands

```powershell
npm install                                              # jszip, dev only
npm test                                                 # node --test tests/*.test.js
node --test tests/sanitizer.test.js                      # whole file
node --test --test-name-pattern="plates" tests/sanitizer.test.js
```

- No linter, formatter or type checker. Do not introduce tooling unless asked.
- Preview locally by opening `index.html` (CDN assets load fine from `file://`) or with any static file server.
- `node` and `npm` may be missing locally; the CI run is then the authoritative check. If you could not execute the tests, say so — never infer a pass.
- The `tests/*.test.js` glob is expanded by the shell: bash handles it, Windows `cmd`/PowerShell may not. There, use `node --test tests/`.

## Deployment and CI

- `.github/workflows/test.yml` runs `npm install` and `npm test` on Node 20 for every push and pull request.
- GitHub Pages publishes the repository root from `main` on push. No build artifact, no deploy script: what is committed is what goes live.
- `package-lock.json` is gitignored, so CI installs with `npm install`. `npm ci` fails without a lockfile.
- Because a push both runs the tests and updates the public site, work on a branch and open a pull request for anything beyond a trivial fix.

## Architecture

Entry point: `sanitize3mf(JSZip, bytes, { log })` → `{ bytes, report }`.

1. Unzip and index entries by lowercase path (`pathKey`); read `Metadata/project_settings.config` (JSON), `Metadata/model_settings.config` (XML) and every `*.model`.
2. Split settings: `extractBambuSettings` → `mapSettingsToSlic3r` (designer intent) and `sanitizeProjectSettings` (what survives, minus printer/machine keys).
3. `parseAllModels` / `resolveTarget` walk Production-Extension components (`p:path`, `objectid`, `transform`) down to real meshes, composing matrices with `multiplyTransform`.
4. `buildFlattenedModel` emits one `3D/3dmodel.model`: `<basematerials>` for the palette, per-triangle `pid`/`p1`/`paint_color`, merged assemblies, rewritten build items.
5. Write auxiliary configs (`Metadata/Slic3r_PE.config`, `Slic3r_PE_model.config`, `model_settings.config`, sanitized `project_settings.config`) and regenerate `[Content_Types].xml` and `_rels/.rels`.
6. Copy every remaining asset, dropping what `shouldDropEntry` matches.

`extractPreviewMeshes(JSZip, bytes)` reuses the same parsing and returns flat position/color buffers consumed by `preview.js`.

## Invariants

- `sanitizer.js` must keep working in both worlds: `module.exports` for Node and `globalThis.ThreeMFSanitizer` for the page. Never add `import`/`require` inside the factory — JSZip is a parameter.
- `preview.js` assumes a global `THREE` and must not rely on `THREE.OrbitControls`; modern UMD builds no longer attach it.
- Output must stay core 3MF: a single `3D/3dmodel.model`, no `requiredextensions`, no `p:` attributes, no references to dropped entries.
- XML is built with string templates and read with regex. Every interpolated value goes through `escapeXml`; escaping is manual.
- Geometry is renumbered: after `mergePartsToMesh`, volumes must keep matching `firstid`/`lastid` offsets.
- Paint state is a Bambu TriangleSelector bitstream. `encodePaintState` and `decodePaintState` must stay exact inverses; tests pin `4`, `8`, `0C`, `2C`.
- `BAMBU_TO_SLIC3R` holds designer intent only. Machine-specific keys belong in `STRIP_SETTING_KEYS`, or match `machine_max_*`, `machine_min_*`, `*_gcode`, `printhost_*`.
- Bambu writes `nil` and `-1` for "unset". `sanitizeSettingValue` drops them; `isUnsetFilamentSlot` drops `*_filament: 0`.
- Editing `sanitizer.js` or `preview.js` requires bumping its `?v=` query string in `index.html`. There is no cache-header control on GitHub Pages.

## Conventions

- 4-space indent, double quotes, semicolons, K&R braces. Named helpers use `function` declarations; callbacks are arrows.
- Comments and identifiers in English. One short header comment per file, no decorative banners.
- Plain ES2019-compatible code that runs untranspiled in current browsers and Node. Nothing newer than the file already uses.
- Compare archive paths only through `pathKey()` (forward slashes, lowercase); never compare raw strings.
- The engine is deliberately procedural. Do not refactor it into classes or split it into modules without an explicit request.

## Testing

- Tests build synthetic archives in memory with JSZip. Prefer adding a synthetic case over committing a `.3mf` fixture.
- The two `real Bambu Studio 3MF` tests read absolute paths under `C:\Users\cld\Downloads\...` and self-skip when absent. Do not add new hard-coded sample paths.
- Assert on preserved counts (vertices, triangles, painted faces), plate remapping, per-part extruders, and stripped machine keys.

## Boundaries

- Everything runs client-side. No upload, no `fetch` of user files, no analytics, no cookies.
- Do not vendor the CDN dependencies or add a build pipeline without an explicit request.
- Do not rename or remove the public exports of `sanitizer.js`; the page and any downstream consumer call them.

## Definition of done

1. The `tests` workflow is green on the branch, or the run is reported as not executable.
2. `?v=` bumped for every changed script.
3. No new runtime dependency and no new network call.
4. For behavior changes, the sanitized archive still opens in a slicer.
