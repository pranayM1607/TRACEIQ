import puppeteer from 'puppeteer-core';

async function run() {
  console.log('Launching Chrome...');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  page.on('console', (msg) => {
    console.log(`[BROWSER CONSOLE ${msg.type().toUpperCase()}]:`, msg.text());
  });

  page.on('pageerror', (err) => {
    console.error('[BROWSER UNCAUGHT PAGE ERROR]:', err);
    console.error('Stack:', err.stack);
  });

  console.log('Navigating to http://127.0.0.1:5173...');
  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0' });

  console.log('Page loaded. Looking for Upload / Ingestion button...');

  // Find "Upload Input" button
  const uploadInputBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find((b) => b.textContent?.includes('Upload Input'));
  });
  if (uploadInputBtn && uploadInputBtn.asElement()) {
    console.log('Found "Upload Input" button, clicking...');
    await (uploadInputBtn.asElement() as any).click();
  }

  await new Promise((r) => setTimeout(r, 600));

  // Find "Upload Repository ZIP" dropdown item
  const uploadRepoZipBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find((b) => b.textContent?.includes('Upload Repository ZIP'));
  });
  if (uploadRepoZipBtn && uploadRepoZipBtn.asElement()) {
    console.log('Found "Upload Repository ZIP" button, clicking...');
    await (uploadRepoZipBtn.asElement() as any).click();
  }

  await new Promise((r) => setTimeout(r, 600));

  // Wait for the modal to be visible
  console.log('Waiting for Codebase Ingestion modal to be rendered...');
  await page.waitForSelector('.fixed.inset-0', { timeout: 5000 });
  console.log('Modal is open!');

  await new Promise((r) => setTimeout(r, 500));

  // Find "Test Sample ZIP" button
  console.log('Searching for "Test Sample ZIP" button inside modal...');
  const testSampleBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find((b) => b.textContent?.includes('Test Sample ZIP'));
  });

  if (!testSampleBtn || !testSampleBtn.asElement()) {
    console.error('Could NOT find "Test Sample ZIP" button!');
    const modalHtml = await page.evaluate(() => document.querySelector('.fixed.inset-0')?.innerHTML);
    console.log('Modal HTML:\n', modalHtml?.slice(0, 500));
    await browser.close();
    return;
  }

  console.log('Found "Test Sample ZIP" button! Clicking it now...');
  await (testSampleBtn.asElement() as any).click();
  console.log('Clicked "Test Sample ZIP"! Waiting for extraction to complete...');

  // Wait 10 seconds and log whatever happens
  for (let i = 1; i <= 10; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const statusText = await page.evaluate(() => {
      const modal = document.querySelector('.fixed.inset-0');
      return modal ? (modal as HTMLElement).innerText : 'No modal';
    });
    console.log(`[T+${i}s status]:`, statusText.replace(/\n+/g, ' | ').slice(0, 180));
    if (statusText.includes('Extraction Complete') || statusText.includes('Extraction Failed')) {
      console.log('Extraction finished with final status at second', i);
      break;
    }
  }

  // Click "Reconstruct Architecture" button
  console.log('Searching for "Reconstruct Architecture" button inside modal...');
  const reconstructBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find((b) => b.textContent?.includes('Reconstruct Architecture'));
  });

  if (reconstructBtn && reconstructBtn.asElement()) {
    console.log('Found "Reconstruct Architecture" button! Clicking it now...');
    await (reconstructBtn.asElement() as any).click();
    console.log('Clicked "Reconstruct Architecture"! Waiting for graph to load...');
    await new Promise((r) => setTimeout(r, 2000));

    // Verify modal is closed
    const isModalPresent = await page.evaluate(() => !!document.querySelector('.fixed.inset-0'));
    console.log('Is modal present after clicking Reconstruct?', isModalPresent);

    // Verify graph nodes in DOM
    const nodesCount = await page.evaluate(() => {
      return document.querySelectorAll('.react-flow__node').length;
    });
    console.log('ReactFlow nodes rendered on page:', nodesCount);

    const titleText = await page.evaluate(() => {
      const h2 = document.querySelector('h2');
      return h2 ? h2.textContent : 'No h2';
    });
    console.log('Page h2 title:', titleText);
  } else {
    console.error('Could not find Reconstruct Architecture button!');
  }

  await browser.close();
  console.log('Done.');
}

run().catch((e) => {
  console.error('SCRIPT ERROR:', e);
});
