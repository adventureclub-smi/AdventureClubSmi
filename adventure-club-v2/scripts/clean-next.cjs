// Runs before every `npm run build` (locally and on Vercel).
//
// Turbopack (Next 16.2) can fail the whole build with
//   "next/font/google queries have exactly one entry"
// when it reuses a .next folder from an earlier build — and Vercel restores
// that folder's cache between deploys, so deploys failed on and off with
// unchanged, working code. Starting every build from an empty .next avoids
// it. .next is generated output only; nothing in it needs keeping.
const fs = require("fs");
const path = require("path");

fs.rmSync(path.join(__dirname, "..", ".next"), { recursive: true, force: true });
console.log("Cleared .next before build");
