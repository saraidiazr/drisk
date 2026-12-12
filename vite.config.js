import { defineConfig, loadEnv } from "vite";
import { readFileSync } from "node:fs";

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const API = { "/api/check": "./api/check.js", "/api/extract-checklist": "./api/extract-checklist.js" };

/**
 * Serves the serverless functions locally (`npm run dev` / `npm run preview`), with the key and access
 * code from .env.local. DRISK_FAKE_CLAUDE=1 swaps in the simulated Claude used by the tests (local only:
 * on Vercel the functions always call the real API).
 */
function localApi(env) {
  const middleware = async (req, res, next) => {
    const path = req.url.split("?")[0];
    if (!API[path]) return next();
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const request = new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks) });
      // Absolute URLs: Vite runs this config from a temporary copy.
      const { handle } = await import(new URL(API[path], import.meta.url).href);
      const client = env.DRISK_FAKE_CLAUDE === "1"
        ? (await import(new URL("./tests/fake-claude.js", import.meta.url).href)).fakeClaude() : undefined;
      const response = await handle(request, { env, client });
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error("local api error:", e?.message);
      res.statusCode = 500;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ error: "internal" }));
    }
  };
  return {
    name: "drisk-local-api",
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  return {
    plugins: [localApi(env)],
    optimizeDeps: { exclude: ["mupdf"] },   // keep MuPDF.js as-is (top-level await + wasm)
    worker: { format: "es" },
    build: { target: "esnext" },
    // `npm run preview` sends the same security headers as Vercel (vercel.json), to test them locally.
    preview: { headers: Object.fromEntries(json("./vercel.json").headers[0].headers.map((h) => [h.key, h.value])) },
    define: {
      __APP_VERSION__: JSON.stringify(json("./package.json").version),
      __MUPDF_VERSION__: JSON.stringify(json("./node_modules/mupdf/package.json").version),
    },
  };
});
