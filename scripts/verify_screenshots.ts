import puppeteer from 'puppeteer-core';
import * as path from 'path';

async function verifyScreenshots() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1920,1080'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0', timeout: 15000 });

  // 1. Architecture page
  const archNavLink = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll('aside button'));
    return buttons.find((b) => b.textContent?.includes('Architecture Graph'));
  });
  if (archNavLink && 'click' in archNavLink) {
    await (archNavLink as any).click();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const archScreenshot = path.resolve(process.cwd(), 'reports/live_cleaned_architecture.png');
    await page.screenshot({ path: archScreenshot });
    console.log('Saved architecture screenshot:', archScreenshot);
  }

  // 2. Risk analysis page
  const riskNavLink = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll('aside button'));
    return buttons.find((b) => b.textContent?.includes('Risk Analysis'));
  });
  if (riskNavLink && 'click' in riskNavLink) {
    await (riskNavLink as any).click();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const riskScreenshot = path.resolve(process.cwd(), 'reports/live_cleaned_risks.png');
    await page.screenshot({ path: riskScreenshot });
    console.log('Saved risk analysis screenshot:', riskScreenshot);
  }

  // 3. Evidence page
  const evidenceNavLink = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll('aside button'));
    return buttons.find((b) => b.textContent?.includes('Evidence'));
  });
  if (evidenceNavLink && 'click' in evidenceNavLink) {
    await (evidenceNavLink as any).click();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const evidenceScreenshot = path.resolve(process.cwd(), 'reports/live_cleaned_evidence.png');
    await page.screenshot({ path: evidenceScreenshot });
    console.log('Saved evidence screenshot:', evidenceScreenshot);
  }

  await browser.close();
  console.log('Screenshots captured successfully.');
}

verifyScreenshots().catch((err) => {
  console.error(err);
  process.exit(1);
});
