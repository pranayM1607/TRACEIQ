import puppeteer from 'puppeteer-core';

async function diagnose() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--window-size=1920,1080'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });

  const metrics = await page.evaluate(() => {
    const body = document.body;
    const doc = document.documentElement;
    const root = document.getElementById('root');
    const landing = document.querySelector('.min-h-screen');

    return {
      bodyClass: body.className,
      bodyOverflow: window.getComputedStyle(body).overflow,
      bodyOverflowY: window.getComputedStyle(body).overflowY,
      bodyHeight: body.clientHeight,
      bodyScrollHeight: body.scrollHeight,
      docOverflow: window.getComputedStyle(doc).overflow,
      docOverflowY: window.getComputedStyle(doc).overflowY,
      docHeight: doc.clientHeight,
      docScrollHeight: doc.scrollHeight,
      rootHeight: root?.clientHeight,
      rootScrollHeight: root?.scrollHeight,
      rootOverflow: root ? window.getComputedStyle(root).overflow : null,
      landingHeight: landing?.clientHeight,
      landingScrollHeight: landing?.scrollHeight,
      landingOverflow: landing ? window.getComputedStyle(landing).overflow : null,
      scrollYBefore: window.scrollY,
    };
  });

  console.log('Metrics before scroll:', metrics);

  // Attempt window.scrollTo
  await page.evaluate(() => {
    window.scrollTo(0, 1000);
  });
  const scrollYAfter = await page.evaluate(() => window.scrollY);
  console.log('ScrollY after window.scrollTo(0, 1000):', scrollYAfter);

  // Attempt mouse wheel scroll
  await page.mouse.wheel({ deltaY: 500 });
  await new Promise((r) => setTimeout(r, 200));
  const scrollYAfterWheel = await page.evaluate(() => window.scrollY);
  console.log('ScrollY after wheel:', scrollYAfterWheel);

  await browser.close();
}

diagnose().catch(console.error);
