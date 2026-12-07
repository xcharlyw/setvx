import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Lets tests import repository code that uses the app's "@/" alias.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
