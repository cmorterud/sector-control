import { resolve } from "node:path";
import { defaultClientConditions, defineConfig } from "vite";
import { buildVersion } from "./tools/build-version";
import { seoPlugin } from "./tools/seo-plugin.mjs";

// Two pages: the game and the Armory weapon reference.
// SECTOR_PROFILE_BUILD=1 (npm run profile) links PlayCanvas's profiler build,
// which counts draw calls by kind, triangles, shadow/cull/sort time per frame.
const profileBuild = process.env.SECTOR_PROFILE_BUILD === "1";
export default defineConfig({
  ...(profileBuild ? { resolve: { conditions: ["profiler", ...defaultClientConditions] } } : {}),
  plugins: [seoPlugin()],
  define: { __BUILD_VERSION__: JSON.stringify(buildVersion()) },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        armory: resolve(__dirname, "armory/index.html"),
      },
    },
  },
});
