# 3MF Sanitizer

Drop a Bambu Studio or MakerWorld `.3mf` and get a plain 3MF that Cura, PrusaSlicer and Anycubic can open — with painted faces, filament colors, plate layout and the designer's print settings still intact.

**[3mf.pulcitopi.qzz.io](https://3mf.pulcitopi.qzz.io/)** · [Privacy](privacy.html)

## Why

Bambu Studio stores projects with the 3MF Production Extension and several proprietary attributes. Other slicers either refuse the archive or import it flat and gray. This tool flattens everything back into core 3MF without throwing away what the designer set up.

## What it preserves

| Kept | Written as |
| --- | --- |
| Painted faces | `paint_color` + `slic3rpe:mmu_segmentation`, remapped to `pid`/`p1` |
| Filament palette | `<basematerials>` with `displaycolor` |
| Multi-part assemblies | One merged object with per-part extruders and volumes |
| Plates | `<plate>` and `<assemble>` in `Metadata/model_settings.config` |
| Process settings | `slic3r:*` model metadata and `Metadata/Slic3r_PE.config` |
| Filament settings | Sanitized `Metadata/project_settings.config` |
| Thumbnail | `Metadata/thumbnail.png` |

## What it removes

G-code and sliced previews, `slice_info`, custom G-code, cutter data, the printer/machine profile, and the per-object `.model` files that the Production Extension depends on.

Processing happens entirely in the browser. The file is never uploaded; the site sets no cookies and runs no analytics.

## Usage

1. Open the site and drop a `.3mf` (or click to browse).
2. Check the side-by-side Source / Sanitized preview and the processing log.
3. Download `<name>_cleaned.3mf` and open it in your slicer.

## Development

No build step. `index.html` loads JSZip, Three.js and Tailwind from CDNs and the two local scripts directly.

```powershell
npm install     # jszip, dev dependency only
npm test        # node --test tests/*.test.js
```

Serve the folder with any static file server, or just open `index.html`.

The same tests run in GitHub Actions on every push and pull request (`.github/workflows/test.yml`). Pushing to `main` also publishes the site through GitHub Pages, straight from the repository root.

| File | Purpose |
| --- | --- |
| `index.html` | UI and browser glue (drop zone, log, modal, download) |
| `sanitizer.js` | The engine: `sanitize3mf`, `extractPreviewMeshes` and helpers |
| `preview.js` | Three.js viewer for the source/sanitized comparison |
| `tests/sanitizer.test.js` | `node:test` suites |
| `privacy.html` | Privacy policy page |

## Notes

- `sanitizer.js` and `preview.js` are cache-busted with `?v=` in `index.html`; bump it when you edit them.
- The engine is a UMD module, so the same file runs in the browser and under Node tests.
- Two tests exercise real Bambu files from a local Downloads folder and skip when those files are absent.
