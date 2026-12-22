import puppeteer from 'puppeteer-core';
import path from 'path';
import fs from 'fs';

async function capture() {
  const screenshotDir = path.resolve('reports', 'screenshots');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1000'],
    defaultViewport: { width: 1600, height: 1000 },
  });

  const page = await browser.newPage();

  async function uploadAndCapture(archiveName: string, screenshotName: string) {
    const archivePath = path.resolve('Testing Files', archiveName);
    console.log(`\nCapturing screenshot for: ${archiveName}`);

    await page.goto('http://localhost:5173', { waitUntil: 'networkidle0' });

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

    const fileInput = await page.$('input[type="file"][accept=".zip"]');
    if (!fileInput) {
      console.error('File input not found');
      return;
    }

    await fileInput.uploadFile(archivePath);
    console.log('File uploaded. Waiting for analysis...');

    for (let s = 1; s <= 35; s++) {
      await new Promise((r) => setTimeout(r, 1000));
      const status = await page.evaluate(() => {
        const modal = document.querySelector('.fixed.inset-0');
        return modal ? (modal as HTMLElement).innerText : '';
      });

      if (status.includes('Analysis Complete:')) {
        console.log(`Analysis complete at ${s}s! Reconstructing architecture...`);
        const reconstructBtn = await page.evaluateHandle(() => {
          const btns = Array.from(document.querySelectorAll('button'));
          return btns.find((b) => b.textContent?.includes('Reconstruct Architecture'));
        });
        if (reconstructBtn && reconstructBtn.asElement()) {
          await (reconstructBtn.asElement() as any).click();
          await new Promise((r) => setTimeout(r, 2500));
        }
        break;
      }
    }

    // Wait for react flow to render and fit view
    await new Promise((r) => setTimeout(r, 2000));

    // Capture screenshot of canvas
    const dest = path.join(screenshotDir, screenshotName);
    await page.screenshot({ path: dest, fullPage: false });
    console.log(`Saved screenshot to: ${dest}`);

    // Inspect live node labels and transform positions
    const nodeInfo = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('.react-flow__node'));
      return nodes.map((n) => {
        const label = (n.querySelector('.font-bold, .font-semibold, .text-xs, .text-sm') as HTMLElement)?.innerText || n.textContent?.slice(0, 30);
        const style = (n as HTMLElement).getAttribute('style') || '';
        return { label: label?.trim(), style };
      });
    });

    console.log(`Rendered ${nodeInfo.length} nodes.`);
    nodeInfo.slice(0, 8).forEach((n) => console.log(` - Node: "${n.label}" -> ${n.style}`));
  }

  try {
    await uploadAndCapture('CurdJavaDemo.zip', 'curd_java_demo_semantic_lanes.png');
    await uploadAndCapture('microservices-demo-main.zip', 'online_boutique_semantic_lanes.png');
  } catch (err) {
    console.error('Error during capture:', err);
  } finally {
    await browser.close();
  }
}

capture();
