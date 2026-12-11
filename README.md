# Mineral Estimator

An interactive, client-side visual estimation trainer for exploration core logging, field geology, and petrography. Specimens are synthesized procedurally from seed by the **Petrobiblos** rock-physics engine (`gen-v49`), providing exact pixel-counted ground truth across **23 rock textures**, **15 geological suites**, and **51 minerals** (plus 9 lithic clast types, backed by a 94-mineral catalogue).

> **Repository scope:** This public repository contains the **Mineral Estimator** web application (React, TypeScript, Web Worker harness, Dennison & Shea tolerance scoring, calibration logbook, and test suite). The underlying procedural rock-physics engine (`petrobiblos`) is maintained in a separate private repository and is not bundled here.

![Mineral Estimator desktop gameplay showing garnet porphyroblastic schist and live estimate sheet](docs/screenshots/01-gameplay-desktop.png)

---

## Why It Exists

Geologists routinely estimate mineral percentages by eye during drill-core logging and outcrop mapping—especially economically critical trace sulfides (`<5%` pyrite, chalcopyrite, arsenopyrite, sphalerite) and alteration minerals. Classic stereological experiments (Dennison & Shea, 1966) show that human observers systematically overestimate trace phases while tracking major phases closely.

**Mineral Estimator** replaces static black-and-white visual comparison charts with realistic, deterministically synthesized rocks where every grain, vein, pore, and foliation domain is tracked at the pixel level (Delesse principle). After submitting an estimate, you can highlight any mineral directly on the specimen to compare your visual impression against its exact areal share, and track systematic under- or over-estimation across sessions in the Calibration Logbook.

![Post-check reveal with exact pixel-counted Garnet mask overlay and error tracks](docs/screenshots/02-reveal-scoring.png)

---

## The Physics Engine Behind It

Every specimen in Mineral Estimator is synthesized from scratch with zero raster textures or image libraries. Below is a 12-specimen mini contact sheet rendered directly from the **Petrobiblos** engine (`npm run sheet:mini`), illustrating a cross-section of its underlying microstructure, stereology, and rendering models:

![Twelve representative rock microstructure demos synthesized by the Petrobiblos engine](docs/screenshots/mini-contact-sheet.png)

| # | Specimen | Class | Underlying Microstructure / Physics Model | Ground Truth (Top Phases) |
| :- | :--- | :--- | :--- | :--- |
| 1 | **Seriate Quartz Syenite** | Igneous | Laguerre tessellation with log-linear crystal size distribution (Marsh 1988; Bourne et al. 2020) | K-feldspar 65% · Quartz 16% · Biotite 11% |
| 2 | **Quartz Porphyry** | Igneous | Random 2D sections of 3D crystal habits & glomerocryst clustering (Morgan & Jerram 2006; Jerram et al. 2003) | Quartz 86% · Hornblende 6% · K-feldspar 4% |
| 3 | **Lined Vesicular Basalt** | Igneous | Power-law vesicle size distribution, neck coalescence & zoned rim lining (Blower 2003; Neuhoff 1999) | Groundmass 68% · Vesicles 21% · Chlorite 10% |
| 4 | **Spinifex Komatiite** | Igneous | Directional skeletal olivine plate-spinifex crystal books in clinopyroxene matrix | Olivine 52% · Pyroxene 43% · Talc 2% |
| 5 | **Massive Sulfide Ore** | Metamorphic | *Durchbewegung* ductile pyrrhotite–chalcopyrite–sphalerite wrapping euhedral pyrite & wall-rock clasts | Pyrrhotite 54% · Quartz 21% · Chalcopyrite 14% |
| 6 | **Garnet Amphibolite** | Metamorphic | Euhedral porphyroblasts with deflected foliation domains & quartz pressure shadows | Hornblende 51% · Plagioclase 32% · Garnet 12% |
| 7 | **Banded Hornblende Gneiss** | Metamorphic | Continuous vs. anastomosing cleavage domains and compositional gneissic banding (Powell 1979) | Hornblende 28% · Quartz 28% · Plagioclase 25% |
| 8 | **S–C Mylonite** | Metamorphic | High-strain ductile shear zone: quartz ribbons (`>10:1`), mica fish & sigma porphyroclasts (Boullier & Bouchez 1978) | Plagioclase 54% · Biotite 22% · Quartz 14% |
| 9 | **Porous Quartz Arenite** | Sedimentary | Compacted detrital grain packing, syntaxial quartz overgrowth rims & intergranular pores (Øren & Bakke 2002) | Quartz 91% · Pores 8% · Plagioclase 2% |
| 10 | **Hydrothermal Breccia** | Fault | Angular crackle/mosaic/chaotic clast fragmentation with cross-cutting hydrothermal matrix infill | Rhyolite 83% · Quartz 14% · Dolomite 2% |
| 11 | **Ooid Grainstone** | Sedimentary | Concentric tangential carbonate ooids, sparry calcite cement & primary interparticle porosity | Ooids 72% · Calcite spar 20% · Pores 5% |
| 12 | **Bioclastic Packstone** | Sedimentary | Bedding-parallel shell valves, crinoid ossicles & peloids in micrite with shelter spar | Bioclasts 34% · Micrite mud 33% · Dolomite spar 32% |

---

## Key Features

### Sample Setup Workbench

Filter practice sessions by rock texture, geological suite, mineral class, or curated economic/field presets (**Porphyry Cu core logging**, **VMS massive sulfide ore**, **Trace sulfides (<5%)**, **Orogenic & metamorphic**, **Sedimentary & reservoir**, **Blind free-for-all**). Control phase count (`2–8`), lookalike difficulty (`Py/Cpy`, `Qtz/Pl`, `Hbl/Bt/Px`, `Cal/Dol` controlled via OKLab perceptual color distance), cross-cutting veins and alteration halos, specular metallic glints, patchy spatial distributions, and natural color variation.

![Sample Setup workbench showing challenge dials and live-rendered rock texture thumbnails](docs/screenshots/03-setup-workbench.png)

### Calibration Logbook & Bias Diagnostics

Every submitted estimate is logged locally (`localStorage`, zero telemetry) and plotted on a log-scaled **Actual vs. Guess** calibration chart against tolerance envelopes derived from empirical visual-estimation error curves. The Logbook separates geometric-mean bias across **Under 5% (trace)**, **5 to 25% (minor)**, and **Over 25% (major)** bands, reports equivalent point-count precision, flags weak spots back to the Sample Setup panel, and supports one-click TSV export of your estimate history.

![Calibration Logbook showing log-scale scatter plot, tolerance bands, and trace overestimation bias](docs/screenshots/04-logbook-calibration.png)

### Field-Ready Mobile UI

On narrow viewports, Mineral Estimator switches to a single-hand mobile layout with quick mineral-chip switching, a custom decimal keypad, live remainder tracking, and the full post-check pixel-mask highlighter.

<p align="center">
  <img src="docs/screenshots/05-mobile-play.png" alt="Mobile view of Mineral Estimator with fine-grained volcanic rock, chalcopyrite specks, and decimal keypad" width="340">
</p>

---

## Architecture & Engineering

- **100% Client-Side, Zero Backend:** Built with **React 18**, **TypeScript 5.6**, and **Vite 5**.
- **Non-Blocking Web Worker Pipeline (`src/worker.ts`):** All procedural rock synthesis, surface shading, and thumbnail rendering execute off the main thread, with automatic background prefetching of the next specimen so transitions feel instantaneous.
- **Deterministic Shareable Sample IDs (`src/setup.ts`):** Every rock carries a compact URL-safe ID (e.g. `?sample=v49s-1WPEDFM-A5046530`) encoding generator version, 32-bit seed, texture, geological suite, overprints, and challenge parameters—opening the link reproduces the identical rock pixel-for-pixel on any device.
- **Automated Verification (`src/*.test.ts`):** `144` Vitest tests across `src/catalogue.test.ts` and `src/minerals.test.ts` validating `gen-v49` golden determinism hashes (`src/goldens/v49.json`), area conservation (`sum === 100.0%`), OKLab lookalike perceptual bounds, tolerance scoring math, setup pool invariants, and UI state logic.

---

## Local Development (Requires Private `petrobiblos` Engine)

With a local sibling checkout of `petrobiblos` at `../petrobiblos`:

```bash
npm run minerals:lib  # Pack & install ../petrobiblos into gitignored vendor/
npm run dev           # Start Vite dev server
npm run typecheck     # Strict TypeScript check (tsc --noEmit)
npm test              # Run all 144 Vitest tests (golden hashes, stereology & UI invariants)
npm run build         # Build production bundle into dist/
npm run sheet:mini    # Regenerate docs/screenshots/mini-contact-sheet.png (requires Chromium + ImageMagick)
```

---

## License

Licensed under the [MIT License](LICENSE). The separate `petrobiblos` rock-physics engine is proprietary software and is not included in this repository.
