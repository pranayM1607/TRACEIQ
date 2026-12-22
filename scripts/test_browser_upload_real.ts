import puppeteer from 'puppeteer-core';
import path from 'path';

async function testUpload(archiveName: string) {
  const archivePath = path.resolve('testing files', archiveName);
  console.log(`\n========================================`);
  console.log(`TESTING UPLOAD: ${archiveName}`);
  console.log(`Path: ${archivePath}`);

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  let pageError: any = null;
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.text().includes('error') || msg.text().includes('Error')) {
      console.log(`[BROWSER CONSOLE ${msg.type().toUpperCase()}]:`, msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageError = err;
    console.error('[BROWSER UNCAUGHT PAGE ERROR]:', err.message);
    console.error(err.stack);
  });

  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0' });

  // Open Upload Dropdown
  const uploadInputBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find((b) => b.textContent?.includes('Upload Input'));
  });
  if (uploadInputBtn && uploadInputBtn.asElement()) {
    await (uploadInputBtn.asElement() as any).click();
  }
  await new Promise((r) => setTimeout(r, 400));

  // Click Upload Repository ZIP
  const uploadRepoZipBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find((b) => b.textContent?.includes('Upload Repository ZIP'));
  });
  if (uploadRepoZipBtn && uploadRepoZipBtn.asElement()) {
    await (uploadRepoZipBtn.asElement() as any).click();
  }
  await new Promise((r) => setTimeout(r, 600));

  // Find file input element and upload the file
  const fileInput = await page.$('input[type="file"][accept=".zip"]');
  if (!fileInput) {
    console.error('File input element not found!');
    await browser.close();
    return;
  }

  console.log('Setting file on file input...');
  await fileInput.uploadFile(archivePath);
  console.log('File set! Waiting for analysis to finish...');

  // Poll for completion or failure
  for (let s = 1; s <= 30; s++) {
    await new Promise((r) => setTimeout(r, 1000));
    const status = await page.evaluate(() => {
      const modal = document.querySelector('.fixed.inset-0');
      if (!modal) return 'No modal';
      const text = (modal as HTMLElement).innerText;
      return text;
    });

    const isComplete = status.includes('Analysis Complete:');
    const isFailed = status.includes('Extraction Failed');

    if (isComplete) {
      console.log(`[T+${s}s] SUCCESS: Found "Analysis Complete"`);
      // Print files inspected
      const match = status.match(/([0-9]+)\s+files inspected/);
      console.log(`Files inspected:`, match ? match[1] : 'unknown');

      // Click "Reconstruct Architecture"
      console.log('Clicking "Reconstruct Architecture"...');
      const reconstructBtn = await page.evaluateHandle(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        return btns.find((b) => b.textContent?.includes('Reconstruct Architecture'));
      });
      if (reconstructBtn && reconstructBtn.asElement()) {
        await (reconstructBtn.asElement() as any).click();
        await new Promise((r) => setTimeout(r, 2000));
        const nodesCount = await page.evaluate(() => document.querySelectorAll('.react-flow__node').length);
        const titleText = await page.evaluate(() => document.querySelector('h2')?.textContent || 'No title');
        console.log(`GRAPH VERIFICATION: Title="${titleText}", Nodes rendered=${nodesCount}`);
      }
      break;
    } else if (isFailed) {
      console.error(`[T+${s}s] FAILED: Found "Extraction Failed"!`);
      console.error('Modal snippet:\n', status.slice(0, 400));
      break;
    } else {
      if (s % 3 === 0) {
        console.log(`[T+${s}s] Still analyzing...`);
      }
    }
  }

  if (pageError) {
    console.error('Encountered page error during upload:', pageError);
  }

  await browser.close();
}

async function main() {
  const archives = [
    'CurdJavaDemo.zip',
    'AI-Customer-Feedback-Analyzer-main.zip',
    'microservices-demo-main.zip',
    'phishing-ai-extention-main (1).zip',
    'claude-code-main.zip',
  ];

  for (const a of archives) {
    try {
      await testUpload(a);
    } catch (e) {
      console.error(`Error testing ${a}:`, e);
    }
  }
}

main();
