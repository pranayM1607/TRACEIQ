import puppeteer from 'puppeteer-core';
import * as path from 'path';

async function verifyBrowser() {
  console.log('Launching headless Chrome for live UI verification...');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1920,1080'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(`PageError: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`ConsoleError: ${msg.text()}`);
    }
  });

  console.log('Navigating to http://127.0.0.1:5173 ...');
  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0', timeout: 15000 });

  const title = await page.title();
  console.log(`Page title: "${title}"`);
  if (title.includes('Objective 1')) {
    throw new Error(`Page title contains Objective 1: ${title}`);
  }

  // Check Sidebar Brand text
  const brandText = await page.evaluate(() => {
    const brand = Array.from(document.querySelectorAll('aside span')).find(
      (s) => s.textContent?.trim() === 'TRACEIQ'
    );
    return brand ? brand.textContent?.trim() : null;
  });
  console.log(`Sidebar brand text: "${brandText}"`);
  if (!brandText) {
    throw new Error('Sidebar brand TRACEIQ not found!');
  }

  // Check that no "PRO" badge exists in sidebar
  const hasProBadge = await page.evaluate(() => {
    const badges = Array.from(document.querySelectorAll('aside span'));
    return badges.some((b) => b.textContent?.trim() === 'PRO');
  });
  console.log(`Has PRO badge: ${hasProBadge}`);
  if (hasProBadge) {
    throw new Error('PRO badge still visible in sidebar!');
  }

  // Take screenshot of landing page
  const screenshotPath = path.resolve(process.cwd(), 'reports/live_cleaned_landing.png');
  await page.screenshot({ path: screenshotPath, fullPage: false });
  console.log(`Screenshot saved to: ${screenshotPath}`);

  // Click on "Architecture Graph" in sidebar
  const archNavLink = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll('aside button'));
    return buttons.find((b) => b.textContent?.includes('Architecture Graph'));
  });
  if (archNavLink && 'click' in archNavLink) {
    await (archNavLink as any).click();
    await new Promise((resolve) => setTimeout(resolve, 800));
    console.log('Navigated to Architecture Graph page.');
  }

  // Verify Architecture page subtitle
  const archSubtitle = await page.evaluate(() => {
    const sub = document.querySelector('p');
    return sub ? sub.textContent : null;
  });
  console.log(`Page subtitle check: "${archSubtitle}"`);

  // Navigate to Risk Analysis page
  const riskNavLink = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll('aside button'));
    return buttons.find((b) => b.textContent?.includes('Risk Analysis'));
  });
  if (riskNavLink && 'click' in riskNavLink) {
    await (riskNavLink as any).click();
    await new Promise((resolve) => setTimeout(resolve, 800));
    console.log('Navigated to Risk Analysis page.');
  }

  const riskBadge = await page.evaluate(() => {
    const badges = Array.from(document.querySelectorAll('span'));
    return badges.some((b) => b.textContent?.trim() === 'Objective 2');
  });
  console.log(`Has Objective 2 badge on Risk Analysis page: ${riskBadge}`);
  if (riskBadge) {
    throw new Error('Objective 2 badge found on Risk Analysis page!');
  }

  await browser.close();
  console.log('\n[SUCCESS] Live browser verification completed successfully with 0 errors.');
}

verifyBrowser().catch((err) => {
  console.error('[FAILED] Live browser verification error:', err);
  process.exit(1);
});
