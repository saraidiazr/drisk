import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

export default defineConfig({
  optimizeDeps: { exclude: ["mupdf"] },   // keep MuPDF.js as-is (top-level await + wasm)
  worker: { format: "es" },
  build: { target: "esnext" },
  // `npm run preview` sends the same security headers as Vercel (vercel.json), to test them locally.
  preview: { headers: Object.fromEntries(json("./vercel.json").headers[0].headers.map((h) => [h.key, h.value])) },
  define: {
    __APP_VERSION__: JSON.stringify(json("./package.json").version),
    __MUPDF_VERSION__: JSON.stringify(json("./node_modules/mupdf/package.json").version),
  },
});
