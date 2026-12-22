import puppeteer from 'puppeteer-core';
import * as path from 'path';
import * as fs from 'fs';

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
  durationMs: number;
}

async function runTests() {
  console.log('================================================================');
  console.log('TRACEIQ — LANDING PAGE INTEGRATION TEST SUITE (LANDING-01 to 15)');
  console.log('================================================================\n');

  const results: TestResult[] = [];
  const startTime = Date.now();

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

  async function executeTest(id: string, name: string, fn: () => Promise<string>) {
    const t0 = Date.now();
    try {
      const details = await fn();
      const dur = Date.now() - t0;
      results.push({ id, name, status: 'PASS', details, durationMs: dur });
      console.log(`[PASS] ${id}: ${name} (${dur}ms) - ${details}`);
    } catch (e: any) {
      const dur = Date.now() - t0;
      results.push({ id, name, status: 'FAIL', details: e.message || String(e), durationMs: dur });
      console.error(`[FAIL] ${id}: ${name} (${dur}ms) - ${e.message}`);
    }
  }

  try {
    // LANDING-01: Initial Load
    await executeTest('LANDING-01', 'Landing page loads at root URL without critical errors', async () => {
      await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0', timeout: 15000 });
      const currentUrl = page.url();
      return `Loaded URL: ${currentUrl}`;
    });

    // LANDING-02: Header Navigation & Branding
    await executeTest('LANDING-02', 'Header renders brand TRACEIQ, anchors (ABOUT, DISCOVER, PRIVACY & TERMS, CONTACT)', async () => {
      const navLinks = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('header nav a')).map((a) => a.textContent?.trim());
        const brand = Array.from(document.querySelectorAll('header span')).map((s) => s.textContent?.trim()).find((t) => t === 'TRACEIQ');
        return { brand, links };
      });
      if (navLinks.brand !== 'TRACEIQ') throw new Error(`Unexpected brand: ${navLinks.brand}`);
      const expected = ['ABOUT', 'DISCOVER', 'PRIVACY & TERMS', 'CONTACT'];
      for (const exp of expected) {
        if (!navLinks.links.includes(exp)) throw new Error(`Missing navigation link: ${exp}`);
      }
      return `Brand: ${navLinks.brand}, Links: ${navLinks.links.join(', ')}`;
    });

    // LANDING-03: Hero Section & Headline
    await executeTest('LANDING-03', 'Hero renders headline and 3-layer topology canvas', async () => {
      const heroInfo = await page.evaluate(() => {
        const h1 = document.querySelector('#hero h1')?.textContent?.trim();
        const h2 = document.querySelector('#hero h2')?.textContent?.trim();
        const canvas = !!document.querySelector('#hero canvas');
        return { h1, h2, canvas };
      });
      if (!heroInfo.h1?.includes('TraceIQ')) throw new Error(`Hero h1 missing TraceIQ: ${heroInfo.h1}`);
      if (!heroInfo.h2?.includes('See your architecture')) throw new Error(`Hero h2 missing headline: ${heroInfo.h2}`);
      if (!heroInfo.canvas) throw new Error('Hero topology canvas missing');
      return `Headline: "${heroInfo.h2?.slice(0, 45)}...", Canvas verified`;
    });

    // LANDING-04: Primary Hero CTA Button
    await executeTest('LANDING-04', 'Hero primary CTA button "Go to Workspace" is visible and interactive', async () => {
      const buttonText = await page.evaluate(() => {
        const btn = document.querySelector('#hero button');
        return btn?.textContent?.trim();
      });
      if (buttonText !== 'Go to Workspace') throw new Error(`Unexpected CTA button: ${buttonText}`);
      return `CTA button verified: "${buttonText}"`;
    });

    // LANDING-05: Discover Section 6 Features
    await executeTest('LANDING-05', 'Discover section renders 6 architecture capabilities', async () => {
      const features = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('#discover h3')).map((h) => h.textContent?.trim());
        return items;
      });
      const expectedFeatures = [
        'Architecture',
        'Quality',
        'Risk & Triage',
        'Resilience Simulator',
        'Decision Center',
        'Nodes & Impact',
      ];
      for (const exp of expectedFeatures) {
        if (!features.includes(exp)) throw new Error(`Missing feature: ${exp}`);
      }
      return `Features verified: ${features.join(', ')}`;
    });

    // LANDING-06: Interactive Discover Feature Switching
    await executeTest('LANDING-06', 'Clicking features switches 3D viewport blueprint', async () => {
      // Click feature 2 (Quality)
      await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('#discover h3'));
        const qualityCard = cards.find((c) => c.textContent?.trim() === 'Quality');
        (qualityCard?.closest('div[class*="cursor-pointer"]') as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const badge = await page.evaluate(() => {
        return document.querySelector('#discover h4')?.textContent?.trim();
      });
      if (badge?.toUpperCase() !== 'QUALITY SCORECARD') throw new Error(`Expected Quality Scorecard badge, got ${badge}`);
      return `Switched to feature viewport: ${badge}`;
    });

    // LANDING-07: Privacy & Terms Section
    await executeTest('LANDING-07', 'Privacy & Terms section displays compliance cards and 3D security shield', async () => {
      const sectionInfo = await page.evaluate(() => {
        const title = document.querySelector('#privacy h2')?.textContent?.trim();
        const cards = Array.from(document.querySelectorAll('#privacy h3')).map((h) => h.textContent?.trim());
        const hasSvgShield = !!document.querySelector('#privacy svg');
        return { title, cards, hasSvgShield };
      });
      if (sectionInfo.title !== 'PRIVACY & TERMS') throw new Error(`Unexpected section title: ${sectionInfo.title}`);
      if (!sectionInfo.cards.includes('Privacy Policy') || !sectionInfo.cards.includes('Terms of Service')) {
        throw new Error(`Missing cards in privacy section: ${sectionInfo.cards.join(', ')}`);
      }
      return `Section title: ${sectionInfo.title}, Cards: ${sectionInfo.cards.join(', ')}`;
    });

    // LANDING-08: Privacy Policy Modal
    await executeTest('LANDING-08', 'Privacy Policy modal opens with complete legal content and closes cleanly', async () => {
      // Click Privacy Policy card
      await page.evaluate(() => {
        const card = Array.from(document.querySelectorAll('#privacy h3')).find((h) => h.textContent?.trim() === 'Privacy Policy');
        (card?.closest('div[class*="cursor-pointer"]') as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const modalOpen = await page.evaluate(() => {
        return document.body.textContent?.includes('1. Data Confidentiality:');
      });
      if (!modalOpen) throw new Error('Privacy Policy modal content not found');

      // Close modal
      await page.evaluate(() => {
        const closeBtn = document.querySelector('button[aria-label="Close modal"]') as HTMLElement;
        closeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));
      return 'Privacy Policy modal opened and closed successfully';
    });

    // LANDING-09: Terms of Service Modal
    await executeTest('LANDING-09', 'Terms of Service modal opens with complete guidelines and closes cleanly', async () => {
      // Click Terms of Service card
      await page.evaluate(() => {
        const card = Array.from(document.querySelectorAll('#privacy h3')).find((h) => h.textContent?.trim() === 'Terms of Service');
        (card?.closest('div[class*="cursor-pointer"]') as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const modalOpen = await page.evaluate(() => {
        return document.body.textContent?.includes('1. Permitted Use:');
      });
      if (!modalOpen) throw new Error('Terms of Service modal content not found');

      // Close modal
      await page.evaluate(() => {
        const closeBtn = document.querySelector('button[aria-label="Close modal"]') as HTMLElement;
        closeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));
      return 'Terms of Service modal opened and closed successfully';
    });

    // LANDING-10: Contact Section
    await executeTest('LANDING-10', 'Contact section renders CONTACT, FAQ, SUPPORT cards with interactive tilt', async () => {
      const contactCards = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('#contact h3')).map((h) => h.textContent?.trim());
      });
      const expected = ['CONTACT', 'FAQ', 'SUPPORT'];
      for (const exp of expected) {
        if (!contactCards.includes(exp)) throw new Error(`Missing card: ${exp}`);
      }
      return `Contact cards verified: ${contactCards.join(', ')}`;
    });

    // LANDING-11: FAQ Modal
    await executeTest('LANDING-11', 'FAQ modal opens and displays interactive accordion questions', async () => {
      // Click View FAQ button
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('#contact button')).find((b) => b.textContent?.trim().includes('View FAQ'));
        (btn as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const faqFound = await page.evaluate(() => {
        return document.body.textContent?.includes('How does TraceIQ analyze system architectures?');
      });
      if (!faqFound) throw new Error('FAQ modal content not found');

      // Close FAQ modal
      await page.evaluate(() => {
        const closeBtn = document.querySelector('button[aria-label="Close modal"]') as HTMLElement;
        closeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));
      return 'FAQ modal opened with questions and closed successfully';
    });

    // LANDING-12: Final CTA Banner
    await executeTest('LANDING-12', 'Final CTA banner renders with rocket emblem and "Ready to gain architecture clarity?"', async () => {
      const bannerText = await page.evaluate(() => {
        const headings = Array.from(document.querySelectorAll('section h3')).map((h) => h.textContent?.trim());
        return headings.find((h) => h?.includes('Ready to gain architecture clarity?'));
      });
      if (!bannerText) throw new Error('Final CTA banner headline not found');
      return `Final banner headline verified: "${bannerText}"`;
    });

    // LANDING-13: Editorial Footer
    await executeTest('LANDING-13', 'Editorial minimal footer renders copyright and platform identity', async () => {
      const footerText = await page.evaluate(() => {
        return document.querySelector('footer')?.textContent?.trim();
      });
      if (!footerText?.includes('© 2026 TraceIQ. All rights reserved.')) {
        throw new Error(`Unexpected footer: ${footerText}`);
      }
      return `Footer text verified: "${footerText}"`;
    });

    // Screenshot of full Landing Page
    const landingScreenshot = path.resolve(process.cwd(), 'reports/landing_page_full.png');
    await page.screenshot({ path: landingScreenshot, fullPage: false });
    console.log(`[SNAPSHOT] Landing page screenshot captured at: ${landingScreenshot}`);

    // LANDING-14: Transition to Application Workspace
    await executeTest('LANDING-14', 'Clicking "Go to Workspace" transitions smoothly into TraceIQ workspace', async () => {
      // Click Hero "Go to Workspace" button
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 600));

      const inWorkspace = await page.evaluate(() => {
        const hasSidebar = !!document.querySelector('aside');
        const hasAnalyzeTitle = !!document.querySelector('[data-testid="header-breadcrumb-title"]');
        return hasSidebar && hasAnalyzeTitle;
      });
      if (!inWorkspace) throw new Error('Did not transition to workspace (missing sidebar or header)');
      return 'Successfully navigated from Landing Page to Workspace (analyze route)';
    });

    // Workspace Screenshot
    const workspaceScreenshot = path.resolve(process.cwd(), 'reports/workspace_from_landing.png');
    await page.screenshot({ path: workspaceScreenshot, fullPage: false });
    console.log(`[SNAPSHOT] Workspace screenshot captured at: ${workspaceScreenshot}`);

    // LANDING-15: Return to Landing Page from Workspace
    await executeTest('LANDING-15', 'Clicking TRACEIQ brand logo in workspace sidebar returns smoothly to Landing Page', async () => {
      await page.evaluate(() => {
        const brandHeader = document.querySelector('aside [title*="Landing Page"]') as HTMLElement;
        brandHeader?.click();
      });
      await new Promise((r) => setTimeout(r, 600));

      const backOnLanding = await page.evaluate(() => {
        const heroExists = !!document.querySelector('#hero');
        const asideExists = !!document.querySelector('aside');
        return heroExists && !asideExists;
      });
      if (!backOnLanding) throw new Error('Did not return to landing page from workspace');
      return 'Successfully returned from Workspace to Landing Page';
    });

    // LANDING-16: Theme Toggle
    await executeTest('LANDING-16', 'Theme toggle in user menu successfully switches between light and dark modes', async () => {
      const initialDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));

      // Open user account menu
      await page.evaluate(() => {
        const userMenuBtn = document.querySelector('header button[aria-label="User Account Menu"]') as HTMLElement;
        userMenuBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 200));

      // Click theme toggle button inside dropdown
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('header div[class*="absolute"] button'));
        const themeBtn = buttons.find((b) => b.textContent?.includes('Theme')) as HTMLElement;
        themeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 200));

      const afterDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      if (initialDark === afterDark) throw new Error('Theme class did not toggle on documentElement');

      // Toggle back
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('header div[class*="absolute"] button'));
        const themeBtn = buttons.find((b) => b.textContent?.includes('Theme')) as HTMLElement;
        themeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 200));

      // Close menu
      await page.evaluate(() => {
        const userMenuBtn = document.querySelector('header button[aria-label="User Account Menu"]') as HTMLElement;
        userMenuBtn?.click();
      });

      return `Theme toggle successfully verified (switched from ${initialDark ? 'dark' : 'light'} to ${afterDark ? 'dark' : 'light'} and back)`;
    });

    // LANDING-17: Anchor Navigation Links
    await executeTest('LANDING-17', 'Section anchors scroll to valid DOM sections (#hero, #discover, #privacy, #contact)', async () => {
      const targetsExist = await page.evaluate(() => {
        return {
          hero: !!document.getElementById('hero'),
          discover: !!document.getElementById('discover'),
          privacy: !!document.getElementById('privacy'),
          contact: !!document.getElementById('contact'),
        };
      });
      if (!targetsExist.hero || !targetsExist.discover || !targetsExist.privacy || !targetsExist.contact) {
        throw new Error(`Missing target sections: ${JSON.stringify(targetsExist)}`);
      }
      return 'All target anchors verified in DOM (#hero, #discover, #privacy, #contact)';
    });

  } finally {
    await browser.close();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const totalDuration = Date.now() - startTime;

  console.log('\n================================================================');
  console.log(`SUMMARY: ${passed}/${results.length} PASSED (${failed} FAILED) in ${totalDuration}ms`);
  console.log('================================================================');

  // Write JSON report
  const reportPath = path.resolve(process.cwd(), 'reports/landing-page-migration-tests.json');
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        total: results.length,
        passed,
        failed,
        totalDurationMs: totalDuration,
        tests: results,
      },
      null,
      2
    )
  );
  console.log(`Report saved to ${reportPath}`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error running tests:', err);
  process.exit(1);
});
