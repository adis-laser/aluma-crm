import { defineConfig } from "vite";

// Placeholder from /home/user/aluma-crm/.firebaserc - replace with the real project id once it exists.
const FIREBASE_PROJECT_ID = "REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID";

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
