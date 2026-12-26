# Preview page

Source of the private preview page (a claude.ai artifact). `logic.ts` bundles
the same photo prompt, checks and scoring the app uses; nothing is copied.

Build: `node preview/build.mjs <outdir>` (needs `esbuild`; set ESBUILD to its
path if it is not in node_modules).
