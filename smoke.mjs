import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.setContent("<title>Playwright smoke test</title><h1>Browser launched successfully</h1>");
console.log(`${await page.title()} — ${await page.locator("h1").innerText()}`);
await browser.close();
