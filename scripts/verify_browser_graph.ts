import puppeteer from 'puppeteer-core';

async function main() {
  console.log('Connecting to Chrome headless for live verification...');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  const consoleErrors: string[] = [];
  const uncaughtErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    uncaughtErrors.push(err.message);
  });

  console.log('Navigating to http://127.0.0.1:5173...');
  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0', timeout: 30000 });

  // Give the UI a moment to settle
  await new Promise((r) => setTimeout(r, 2000));

  const title = await page.title();
  console.log('Page Title:', title);

  const reactFlowWrapper = await page.$('.react-flow');
  console.log('React Flow Canvas present:', !!reactFlowWrapper);

  const nodesCount = await page.evaluate(() => {
    return document.querySelectorAll('.react-flow__node').length;
  });
  console.log('Initial rendered nodes count:', nodesCount);

  console.log('Uncaught errors:', uncaughtErrors.length);
  console.log('Console errors:', consoleErrors.length);

  await browser.close();

  if (uncaughtErrors.length > 0) {
    console.error('Browser had uncaught errors:', uncaughtErrors);
    process.exit(1);
  } else {
    console.log('BROWSER VERIFICATION PASSED with 0 uncaught errors!');
    process.exit(0);
  }
}

main().catch((e) => {
  console.error('Test execution failed:', e);
  process.exit(1);
});
