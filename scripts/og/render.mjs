// OGP画像とapple-touch-iconを書き出す: node scripts/og/render.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { fileURLToPath } from "node:url";
import path from "node:path";
const dir = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(dir, "../../public");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto("file://" + path.join(dir, "og.html"), { waitUntil: "networkidle" }).catch(() => {});
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(pub, "ogp.png") });
await page.setViewportSize({ width: 180, height: 180 });
await page.goto("file://" + path.join(dir, "icon.html"));
await page.screenshot({ path: path.join(pub, "apple-touch-icon.png") });
await browser.close();
