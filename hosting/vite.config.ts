import { defineConfig } from "vite";

const FIREBASE_PROJECT_ID = "aluma-crm";

export default defineConfig({
  build: {
    outDir: "dist",
  },
  server: {
    // Local dev: forward /api/* to the Firebase Functions emulator (function "api").
    // Path is prefixed by the target path, so /api/dashboard -> /<project>/us-central1/api/api/dashboard.
    proxy: {
      "/api": {
        target: `http://127.0.0.1:5001/${FIREBASE_PROJECT_ID}/us-central1/api`,
        changeOrigin: true,
      },
    },
  },
});
