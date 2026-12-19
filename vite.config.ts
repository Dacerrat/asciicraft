import { defineConfig } from "vite";

// SharedArrayBuffer, which the threads use to share the world, only exists with these two headers.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  server: { port: 5200, strictPort: true, headers },
  preview: { port: 5201, strictPort: true, headers },
  worker: { format: "es" },
});
