# Bundle size log

Measured with `npm run build` (Vite, gzip column of the main `index-*.js` entry chunk) on 2026-12-10, Node 22.23.2.

| Step | Command | Main entry JS (min) | Main entry JS (gzip) | CSS (gzip) |
| --- | --- | --- | --- | --- |
| Before motion (Task 3 baseline, after Task 2) | `npm run build` | 1,016.03 kB | 324.64 kB | 20.34 kB |
| After `motion` 15.0.2 + root `MotionConfig`/`LazyMotion` (`domAnimation`) | `npm install --save-exact motion` then `npm run build` | 1,105.72 kB | 358.08 kB | 20.34 kB |
| After Task 4 (`@radix-ui/react-tabs`, `@radix-ui/react-tooltip`, `src/ui` additions) | `npm run build` | 1,143.82 kB | 371.12 kB | 21.98 kB |

Delta (main entry): +89.69 kB min, +33.44 kB gzip. Budget: under ~60 kB gzip.

Notes: `domAnimation` is imported statically in `src/main.tsx`, so it lands in the main chunk; later tasks use `m.*` elements. Other chunks (mermaid, katex, etc.) are unchanged.
