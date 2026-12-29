import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Fonts stay separate files, so the page can use a strict content security policy.
  build: { target: "es2022", assetsInlineLimit: 0 },
});
