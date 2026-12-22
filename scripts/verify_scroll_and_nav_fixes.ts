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

async function runVerification() {
  console.log('================================================================');
  console.log('TRACEIQ — SCROLL & NAVIGATION COMPREHENSIVE VERIFICATION SUITE');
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
    // -------------------------------------------------------------
    // PART 1: SCROLL TESTS (SCROLL-01 to SCROLL-10)
    // -------------------------------------------------------------

    // SCROLL-01: Page can scroll downward immediately
    await executeTest('SCROLL-01', 'Page can scroll downward immediately on load', async () => {
      await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });
      const initialScrollY = await page.evaluate(() => window.scrollY);
      if (initialScrollY !== 0) throw new Error(`Initial scrollY was not 0: ${initialScrollY}`);

      // Perform natural mouse wheel scroll
      await page.mouse.wheel({ deltaY: 600 });
      await new Promise((r) => setTimeout(r, 250));

      const scrollYAfterWheel = await page.evaluate(() => window.scrollY);
      if (scrollYAfterWheel <= 0) {
        throw new Error(`Page failed to scroll downward on wheel event. scrollY = ${scrollYAfterWheel}`);
      }
      return `Scrolled from 0px to ${scrollYAfterWheel}px using mouse wheel`;
    });

    // SCROLL-02: User can reach every landing section by scrolling
    await executeTest('SCROLL-02', 'Scroll from top to bottom reaches every landing section', async () => {
      const sections = ['#hero', '#discover', '#privacy', '#contact'];
      for (const sel of sections) {
        const isVisible = await page.evaluate((selector) => {
          const el = document.querySelector(selector);
          if (!el) return false;
          el.scrollIntoView({ behavior: 'instant' });
          const rect = el.getBoundingClientRect();
          return rect.top >= -100 && rect.top <= window.innerHeight;
        }, sel);
        if (!isVisible) throw new Error(`Section ${sel} could not be scrolled into view`);
      }
      return 'Successfully scrolled through #hero, #discover, #privacy, and #contact';
    });

    // SCROLL-03: User can return from footer to hero
    await executeTest('SCROLL-03', 'User can scroll back upward from footer to hero', async () => {
      // Scroll to bottom
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await new Promise((r) => setTimeout(r, 150));
      const bottomY = await page.evaluate(() => window.scrollY);

      // Scroll to top
      await page.evaluate(() => window.scrollTo(0, 0));
      await new Promise((r) => setTimeout(r, 150));
      const topY = await page.evaluate(() => window.scrollY);

      if (topY !== 0) throw new Error(`Failed to return to top. scrollY = ${topY}`);
      return `Scrolled from bottom (${bottomY}px) back to top (${topY}px)`;
    });

    // SCROLL-04: Header anchor ABOUT scrolls to correct section
    await executeTest('SCROLL-04', 'Header anchor ABOUT scrolls to Hero section', async () => {
      await page.evaluate(() => window.scrollTo(0, 800));
      await page.evaluate(() => {
        const aboutLink = Array.from(document.querySelectorAll('header nav a')).find((a) => a.textContent?.trim() === 'ABOUT');
        (aboutLink as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const heroRect = await page.evaluate(() => {
        const hero = document.getElementById('hero');
        return hero ? hero.getBoundingClientRect().top : -9999;
      });
      if (Math.abs(heroRect) > 120) throw new Error(`Hero top was ${heroRect}px after clicking ABOUT`);
      return `ABOUT scrolled smoothly to #hero (top offset: ${Math.round(heroRect)}px)`;
    });

    // SCROLL-05: Header anchor DISCOVER scrolls to Discover
    await executeTest('SCROLL-05', 'Header anchor DISCOVER scrolls to Discover section', async () => {
      await page.evaluate(() => {
        const link = Array.from(document.querySelectorAll('header nav a')).find((a) => a.textContent?.trim() === 'DISCOVER');
        (link as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const discoverRect = await page.evaluate(() => {
        const el = document.getElementById('discover');
        return el ? el.getBoundingClientRect().top : -9999;
      });
      if (Math.abs(discoverRect) > 150) throw new Error(`Discover top was ${discoverRect}px after clicking DISCOVER`);
      return `DISCOVER scrolled smoothly to #discover (top offset: ${Math.round(discoverRect)}px)`;
    });

    // SCROLL-06: Header anchor PRIVACY & TERMS scrolls to Privacy section
    await executeTest('SCROLL-06', 'Header anchor PRIVACY & TERMS scrolls to Privacy section', async () => {
      await page.evaluate(() => {
        const link = Array.from(document.querySelectorAll('header nav a')).find((a) => a.textContent?.trim() === 'PRIVACY & TERMS');
        (link as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const privacyRect = await page.evaluate(() => {
        const el = document.getElementById('privacy');
        return el ? el.getBoundingClientRect().top : -9999;
      });
      if (Math.abs(privacyRect) > 150) throw new Error(`Privacy top was ${privacyRect}px after clicking PRIVACY & TERMS`);
      return `PRIVACY & TERMS scrolled smoothly to #privacy (top offset: ${Math.round(privacyRect)}px)`;
    });

    // SCROLL-07: Header anchor CONTACT scrolls to Contact section
    await executeTest('SCROLL-07', 'Header anchor CONTACT scrolls to Contact section', async () => {
      await page.evaluate(() => {
        const link = Array.from(document.querySelectorAll('header nav a')).find((a) => a.textContent?.trim() === 'CONTACT');
        (link as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const contactRect = await page.evaluate(() => {
        const el = document.getElementById('contact');
        return el ? el.getBoundingClientRect().top : -9999;
      });
      if (Math.abs(contactRect) > 150) throw new Error(`Contact top was ${contactRect}px after clicking CONTACT`);
      return `CONTACT scrolled smoothly to #contact (top offset: ${Math.round(contactRect)}px)`;
    });

    // SCROLL-08: Footer reached
    await executeTest('SCROLL-08', 'Footer is reachable through normal vertical scrolling', async () => {
      await page.evaluate(() => {
        const footer = document.querySelector('footer');
        footer?.scrollIntoView({ behavior: 'instant' });
      });
      await new Promise((r) => setTimeout(r, 150));
      const footerVisible = await page.evaluate(() => {
        const footer = document.querySelector('footer');
        if (!footer) return false;
        const rect = footer.getBoundingClientRect();
        return rect.top >= 0 && rect.top <= window.innerHeight;
      });
      if (!footerVisible) throw new Error('Footer is not visible after scrolling to bottom');

      const footerScreenshot = path.resolve(process.cwd(), 'reports/landing_scroll_footer.png');
      await page.screenshot({ path: footerScreenshot, fullPage: false });

      return 'Footer reached and verified in viewport';
    });

    // SCROLL-09: Browser refresh while landing page is open
    await executeTest('SCROLL-09', 'Browser refresh while landing page is open preserves usability and scrolling', async () => {
      await page.reload({ waitUntil: 'networkidle0' });
      const scrollHeight = await page.evaluate(() => document.body.scrollHeight);
      const clientHeight = await page.evaluate(() => window.innerHeight);
      if (scrollHeight <= clientHeight) {
        throw new Error(`Page is not taller than viewport after reload: scrollHeight=${scrollHeight}, clientHeight=${clientHeight}`);
      }
      await page.mouse.wheel({ deltaY: 400 });
      await new Promise((r) => setTimeout(r, 200));
      const yAfter = await page.evaluate(() => window.scrollY);
      if (yAfter <= 0) throw new Error('Page cannot scroll after reload');
      return `Page reloaded successfully; scrollHeight = ${scrollHeight}px, scrollY = ${yAfter}px`;
    });

    // SCROLL-10: Workspace -> Landing -> Workspace transition does not corrupt scroll state
    await executeTest('SCROLL-10', 'Workspace -> Landing -> Workspace transitions maintain clean scroll state', async () => {
      // Go to workspace
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      // Return to landing via Sidebar Brand
      await page.evaluate(() => {
        const brand = document.querySelector('aside [title*="Landing Page"]') as HTMLElement;
        brand?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      // Check landing can scroll
      await page.mouse.wheel({ deltaY: 500 });
      await new Promise((r) => setTimeout(r, 200));
      const landingY = await page.evaluate(() => window.scrollY);
      if (landingY <= 0) throw new Error('Landing page lost scrolling capability after returning from workspace');

      // Go back to workspace
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const inWorkspace = await page.evaluate(() => !!document.querySelector('aside'));
      if (!inWorkspace) throw new Error('Failed to re-enter workspace');

      return 'Round-trip transitions completed with clean scroll state';
    });

    // -------------------------------------------------------------
    // PART 2: NAVIGATION TESTS (NAV-01 to NAV-10)
    // -------------------------------------------------------------

    // NAV-01: Landing -> Workspace
    await executeTest('NAV-01', 'Landing page: Clicking "Go to Workspace" opens active TraceIQ workspace', async () => {
      // Ensure on landing first
      await page.goto('http://127.0.0.1:5173/#landing', { waitUntil: 'networkidle0' });
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const hasSidebar = await page.evaluate(() => !!document.querySelector('aside'));
      const hasAnalyzeTitle = await page.evaluate(() => !!document.querySelector('[data-testid="header-breadcrumb-title"]'));
      if (!hasSidebar || !hasAnalyzeTitle) throw new Error('Workspace did not open from landing CTA');
      return 'Workspace opened cleanly with Sidebar and TopHeader';
    });

    // NAV-02: Workspace -> Landing via Brand / Home control
    await executeTest('NAV-02', 'Workspace: Clicking TraceIQ brand / Home control in sidebar returns to Landing Page', async () => {
      await page.evaluate(() => {
        const brandHeader = document.querySelector('aside [title*="Landing Page"]') as HTMLElement;
        brandHeader?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const onLanding = await page.evaluate(() => !!document.getElementById('hero') && !document.querySelector('aside'));
      if (!onLanding) throw new Error('Did not return to landing page from workspace');
      return 'Returned to Landing Page via Sidebar Home Brand control';
    });

    // NAV-03: Landing -> Workspace again
    await executeTest('NAV-03', 'Landing page: Clicking "Go to Workspace" again re-opens workspace', async () => {
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const hasSidebar = await page.evaluate(() => !!document.querySelector('aside'));
      if (!hasSidebar) throw new Error('Failed to re-enter workspace');
      return 'Re-entered workspace successfully';
    });

    // NAV-04: Workspace -> Landing via TopHeader Home Button
    await executeTest('NAV-04', 'Workspace: Clicking Home button in TopHeader breadcrumb returns to Landing Page', async () => {
      await page.evaluate(() => {
        const homeBtn = document.querySelector('header button[title="Back to Landing Page"]') as HTMLElement;
        homeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const onLanding = await page.evaluate(() => !!document.getElementById('hero') && !document.querySelector('aside'));
      if (!onLanding) throw new Error('Did not return to landing page via TopHeader Home button');
      return 'Returned to Landing Page via TopHeader breadcrumb Home button';
    });

    // NAV-05: Repeated navigation cycle
    await executeTest('NAV-05', 'Repeated navigation: Landing -> Workspace -> Landing -> Workspace -> Landing (no broken routes)', async () => {
      for (let i = 0; i < 3; i++) {
        // Go to workspace
        await page.evaluate(() => {
          const btn = document.querySelector('#hero button') as HTMLElement;
          btn?.click();
        });
        await new Promise((r) => setTimeout(r, 200));

        // Return to landing
        await page.evaluate(() => {
          const brand = document.querySelector('aside [title*="Landing Page"]') as HTMLElement;
          brand?.click();
        });
        await new Promise((r) => setTimeout(r, 200));
      }

      const onLanding = await page.evaluate(() => !!document.getElementById('hero'));
      if (!onLanding) throw new Error('Navigation broke during repeated round-trips');
      return 'Completed 3 consecutive round-trip transitions flawlessly';
    });

    // NAV-06: Deep page Architecture Graph -> Landing
    await executeTest('NAV-06', 'Deep page: Open Architecture Graph, click Home, returns to Landing Page', async () => {
      // Enter workspace
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));

      // Navigate to Architecture Graph
      await page.evaluate(() => {
        const navItem = Array.from(document.querySelectorAll('aside nav button, aside nav div[role="button"], aside a')).find((el) =>
          el.textContent?.includes('Architecture')
        ) as HTMLElement;
        navItem?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      // Click TopHeader Home button
      await page.evaluate(() => {
        const homeBtn = document.querySelector('header button[title="Back to Landing Page"]') as HTMLElement;
        homeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const onLanding = await page.evaluate(() => !!document.getElementById('hero') && !document.querySelector('aside'));
      if (!onLanding) throw new Error('Failed to return to landing from Architecture Graph');
      return 'Returned to Landing Page directly from Architecture Graph';
    });

    // NAV-07: Deep page Risk Analysis -> Landing
    await executeTest('NAV-07', 'Deep page: Open Risk Analysis, click Home, returns to Landing Page', async () => {
      // Enter workspace
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));

      // Navigate to Risk Analysis
      await page.evaluate(() => {
        const navItem = Array.from(document.querySelectorAll('aside button, aside div[role="button"]')).find((el) =>
          el.textContent?.includes('Risk Analysis')
        ) as HTMLElement;
        navItem?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      // Click Sidebar Brand Home
      await page.evaluate(() => {
        const brand = document.querySelector('aside [title*="Landing Page"]') as HTMLElement;
        brand?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const onLanding = await page.evaluate(() => !!document.getElementById('hero') && !document.querySelector('aside'));
      if (!onLanding) throw new Error('Failed to return to landing from Risk Analysis');
      return 'Returned to Landing Page directly from Risk Analysis';
    });

    // NAV-08: Deep page Decision Center -> Landing
    await executeTest('NAV-08', 'Deep page: Open Decision Center, click Home, returns to Landing Page', async () => {
      // Enter workspace
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));

      // Navigate to Decision Center
      await page.evaluate(() => {
        const navItem = Array.from(document.querySelectorAll('aside button, aside div[role="button"]')).find((el) =>
          el.textContent?.includes('Executive Overview') || el.textContent?.includes('Decision Center')
        ) as HTMLElement;
        navItem?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      // Click TopHeader Home
      await page.evaluate(() => {
        const homeBtn = document.querySelector('header button[title="Back to Landing Page"]') as HTMLElement;
        homeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      const onLanding = await page.evaluate(() => !!document.getElementById('hero') && !document.querySelector('aside'));
      if (!onLanding) throw new Error('Failed to return to landing from Decision Center');
      return 'Returned to Landing Page directly from Decision Center';
    });

    // NAV-09: Browser refresh on landing page
    await executeTest('NAV-09', 'Browser refresh while on landing page keeps landing page open', async () => {
      await page.reload({ waitUntil: 'networkidle0' });
      const onLanding = await page.evaluate(() => !!document.getElementById('hero') && !document.querySelector('aside'));
      if (!onLanding) throw new Error('Landing page was lost upon reload');
      return 'Landing page reloaded and remained fully available';
    });

    // NAV-10: Browser refresh on workspace
    await executeTest('NAV-10', 'Browser refresh while on workspace keeps workspace view active', async () => {
      // Enter workspace
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));

      // Reload
      await page.reload({ waitUntil: 'networkidle0' });
      const inWorkspace = await page.evaluate(() => !!document.querySelector('aside'));
      if (!inWorkspace) throw new Error('Workspace was lost upon reload');

      // Capture screenshot of workspace with visible Home controls
      const wsScreenshot = path.resolve(process.cwd(), 'reports/workspace_nav_home_button.png');
      await page.screenshot({ path: wsScreenshot, fullPage: false });

      return 'Workspace reloaded and remained fully active with Sidebar and TopHeader';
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

  // Update reports/landing-page-migration-tests.json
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
  console.log(`Updated test report saved to ${reportPath}`);

  if (failed > 0) {
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error('Fatal error running verification:', err);
  process.exit(1);
});
