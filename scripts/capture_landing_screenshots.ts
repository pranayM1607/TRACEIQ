import puppeteer from 'puppeteer-core';
import * as fs from 'fs';
import * as path from 'path';

async function capture() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1920,1080'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });

  const reportsDir = path.join(process.cwd(), 'reports');
  const artifactsDir = 'C:\\Users\\prana\\.gemini\\antigravity\\brain\\4c9022f2-fd9a-4c1a-a145-36900b84d7b8';

  const fullPathReports = path.join(reportsDir, 'current_traceiq_landing_full.png');
  const heroPathReports = path.join(reportsDir, 'current_traceiq_landing_hero.png');

  await page.screenshot({ path: fullPathReports, fullPage: true });
  await page.screenshot({ path: heroPathReports, fullPage: false });

  if (fs.existsSync(artifactsDir)) {
    fs.copyFileSync(fullPathReports, path.join(artifactsDir, 'current_traceiq_landing_full.png'));
    fs.copyFileSync(heroPathReports, path.join(artifactsDir, 'current_traceiq_landing_hero.png'));
  }

  console.log('Screenshots captured successfully to reports and artifacts!');
  await browser.close();
}

capture().catch((err) => {
  console.error('Screenshot error:', err);
  process.exit(1);
});
