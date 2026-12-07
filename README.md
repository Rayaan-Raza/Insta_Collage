# Story Packer

Pack many photos (10, 12, up to 30) into one Instagram image, without Instagram's fixed grids. Pick the format in the header:

| Format | Ratio | Size |
| --- | --- | --- |
| Story | 9:16 | 1080 × 1920 |
| Post | 4:5 | 1080 × 1350 (the tallest a feed post can be) |
| Square | 1:1 | 1080 × 1080 |

- **No rotation.** Every photo keeps its orientation (EXIF is respected, so phone portraits stay portrait).
- **Equal size.** Every photo gets the same area. The **Size flex** slider (0–15%) lets sizes differ a little so they fill more of the canvas.
- **Crop** slider (0–15%, default 0): how much of each photo's edge may be trimmed to help the fit. At 0 every photo shows in full.
- **No gaps** between photos. Leftover space is **black**.
- **Fill mode** (switch under the preview): photos grow and shrink so they cover the whole story with no black at all. The **Size range** slider (2×–6×) caps how much bigger the largest photo may be than the smallest.
- Everything runs in the browser. Photos never leave the device.
- Mobile-first: on a phone, **Share** sends the JPEG straight to the share sheet (Instagram → Story). It can be added to the home screen.

## How the packing works

`src/packer/` solves a rectangle-packing problem: fit n rectangles of fixed shape into a 1080×1920 box, as large as possible.

1. **Equal-area baseline.** Every photo gets area *A* (w = √(A·a), h = √(A/a)). Binary search on *A* with a MaxRects bin packer tried over many orderings gives a valid layout (`stage1.ts`, `maxrects.ts`).
2. **Search.** Simulated annealing over *sequence pairs* (a standard VLSI floorplanning representation in which every candidate is overlap-free). Each candidate is scored in O(n²) by longest paths: the largest uniform scale at which the equal-area photos fit (`anneal.ts`, `sequencePair.ts`).
3. **Flex + crop.** With the arrangement fixed, a linear program picks every photo's exact position and size. Constraints: no overlap, inside the canvas, aspect within the crop limit, size within ±flex of a common size. The objective maximises size (`lp.ts`, solved by a small built-in simplex in `simplex.ts`).
4. The best layout is centred on the canvas.

Typical fill for 12 mixed photos: about 87% with equal sizes, 91–97% with flex/crop.

**Fill mode** (`fill.ts`) uses a *slicing tree* instead: each split puts two groups side by side (same height, aspects add) or stacks them (same width, inverse aspects add). Photos therefore tile the tree's box exactly. Simulated annealing over the tree, stored as a Polish expression, searches for a box shaped as close to 9:16 as possible while keeping the size range under the limit. Scaling every photo's aspect by one factor k scales the whole box by k, so a uniform crop of 1–3% makes the fill exact. With 10–30 photos it typically covers 99.7–100% even at 0% crop.

Both annealers schedule their cooling against the time budget (`schedule.ts`), so slow phones still finish each run.

## Develop

```powershell
npm install
```

```powershell
npm run dev
```

```powershell
npm test
```

```powershell
npm run build
```

`npm run icons` regenerates the PWA icons in `public/`.

## Deploy to Vercel

1. Push this repo to GitHub.
2. In the Vercel dashboard: **Add New → Project → Import** the repo. Vercel detects Vite (build `npm run build`, output `dist`). No settings to change.
3. Every push to `main` redeploys automatically.
