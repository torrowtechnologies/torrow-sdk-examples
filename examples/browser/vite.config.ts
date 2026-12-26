import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(rootDir, "../..");

/**
 * Same-origin proxy (B4): browser → Vite → https://torrow.net.
 * Client uses `baseUrl: window.location.origin` so CORS is not required from the API.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, "");
  const apiTarget = env.TORROW_PROXY_TARGET?.trim() || "https://torrow.net";

  return {
    root: rootDir,
    envDir: repoRoot,
    optimizeDeps: {
      exclude: ["@torrow/sdk-brand-assets"],
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: path.resolve(rootDir, "index.html"),
          booking: path.resolve(rootDir, "booking-widget/index.html"),
          guest: path.resolve(rootDir, "guest-order/index.html"),
          auth: path.resolve(rootDir, "spa-auth/index.html"),
          contact: path.resolve(rootDir, "contact-card/index.html"),
          "torrow-booking-widget": path.resolve(rootDir, "src/booking-widget/main.ts"),
        },
        output: {
          entryFileNames: (chunk) =>
            chunk.name === "torrow-booking-widget" ? "torrow-booking-widget.js" : "assets/[name]-[hash].js",
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
    preview: {
      port: 4173,
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
  };
});
