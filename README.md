# Story Packer

Pack many photos (10, 12, up to 30) into one **9:16 Instagram Story (1080 × 1920)**, without Instagram's fixed grids.

- **No rotation.** Every photo keeps its orientation (EXIF is respected, so phone portraits stay portrait).
- **Equal size.** Every photo gets the same area. The **Size flex** slider (0–15%) lets sizes differ a little so they fill more of the canvas.
- **Crop** slider (0–15%, default 0): how much of each photo's edge may be trimmed to help the fit. At 0 every photo shows in full.
- **No gaps** between photos. Leftover space is **black**.
- Everything runs in the browser. Photos never leave the device.
- Mobile-first: on a phone, **Share** sends the JPEG straight to the share sheet (Instagram → Story). It can be added to the home screen.

## How the packing works

`src/packer/` solves a rectangle-packing problem: fit n rectangles of fixed shape into a 1080×1920 box, as large as possible.

1. **Equal-area baseline.** Every photo gets area *A* (w = √(A·a), h = √(A/a)). Binary search on *A* with a MaxRects bin packer tried over many orderings gives a valid layout (`stage1.ts`, `maxrects.ts`).
2. **Search.** Simulated annealing over *sequence pairs* (a standard VLSI floorplanning representation in which every candidate is overlap-free). Each candidate is scored in O(n²) by longest paths: the largest uniform scale at which the equal-area photos fit (`anneal.ts`, `sequencePair.ts`).
3. **Flex + crop.** With the arrangement fixed, a linear program picks every photo's exact position and size. Constraints: no overlap, inside the canvas, aspect within the crop limit, size within ±flex of a common size. The objective maximises size (`lp.ts`, solved by a small built-in simplex in `simplex.ts`).
4. The best layout is centred on the canvas.

Typical fill for 12 mixed photos: about 87% with equal sizes, 91–97% with flex/crop.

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
