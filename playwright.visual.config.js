// Visual comparison of the whole store, run by hand around CSS refactors (not in CI: pixels differ between machines).
//   npm run test:visual -- (with VISUAL_OUT=before|after)   then   python3 tests/visual/compare.py before after
import base from "./playwright.config.js";
import { devices } from "@playwright/test";

export default {
  ...base,
  testDir: "tests/visual",
  timeout: 300000,
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
  ],
};
