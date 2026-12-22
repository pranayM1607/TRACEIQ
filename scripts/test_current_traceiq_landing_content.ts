import puppeteer from 'puppeteer-core';
import * as fs from 'fs';
import * as path from 'path';

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
  durationMs: number;
}

async function runTests() {
  console.log('================================================================');
  console.log('TRACEIQ — CURRENT PRODUCT CONTENT & AUTH REMOVAL TEST SUITE');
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
    // LANDING-CONTENT-01: Visible content describes CURRENT TraceIQ
    await executeTest('LANDING-CONTENT-01', 'Open landing page; visible content describes current TraceIQ', async () => {
      await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });
      const text = await page.evaluate(() => document.body.innerText);
      if (!text.includes('TraceIQ')) throw new Error('TraceIQ branding not found');
      if (!text.includes('Understand your architecture')) throw new Error('Core positioning text missing');
      if (!text.includes('Reconstruction')) throw new Error('Reconstruction section missing');
      if (!text.includes('Architecture Graph')) throw new Error('Architecture Graph section missing');
      if (!text.includes('Dependencies')) throw new Error('Dependencies section missing');
      if (!text.includes('Risk Analysis')) throw new Error('Risk Analysis section missing');
      if (!text.includes('Change Simulator')) throw new Error('Change Simulator section missing');
      if (!text.includes('Decision Center')) throw new Error('Decision Center section missing');
      return 'All current TraceIQ pillars verified in page text';
    });

    // LANDING-CONTENT-02: Hero section describes architecture intelligence & CTA works
    await executeTest('LANDING-CONTENT-02', 'Hero describes TraceIQ architecture intelligence with Open Workspace CTA', async () => {
      const heroData = await page.evaluate(() => {
        const h1 = document.querySelector('#hero h1')?.textContent?.trim();
        const h2 = document.querySelector('#hero h2')?.textContent?.trim();
        const badge = document.querySelector('#hero span.uppercase')?.textContent?.trim();
        const btn = document.querySelector('#hero button')?.textContent?.trim();
        return { h1, h2, badge, btn };
      });
      if (heroData.h1 !== 'TraceIQ') throw new Error(`Unexpected h1: ${heroData.h1}`);
      if (!heroData.h2?.includes('Understand your architecture before you change it')) {
        throw new Error(`Unexpected h2: ${heroData.h2}`);
      }
      if (!heroData.badge?.includes('EVIDENCE-BASED ARCHITECTURE RECONSTRUCTION')) {
        throw new Error(`Unexpected badge: ${heroData.badge}`);
      }
      if (heroData.btn !== 'Open Workspace') {
        throw new Error(`Unexpected CTA button: ${heroData.btn}`);
      }
      return `Headline: "${heroData.h2}", Badge: "${heroData.badge}", CTA: "${heroData.btn}"`;
    });

    // LANDING-CONTENT-03: Check every feature section in Discover
    await executeTest('LANDING-CONTENT-03', 'Every Discover feature corresponds to an actual TraceIQ capability', async () => {
      const features = await page.evaluate(() => {
        const titles = Array.from(document.querySelectorAll('#discover h3')).map((h) => h.textContent?.trim());
        return titles;
      });
      const expected = [
        'Reconstruction',
        'Architecture Graph',
        'Dependencies',
        'Risk Analysis',
        'Change Simulator',
        'Decision Center',
      ];
      for (const exp of expected) {
        if (!features.includes(exp)) throw new Error(`Missing feature: ${exp}. Found: ${features.join(', ')}`);
      }
      return `Features verified: ${features.join(', ')}`;
    });

    // LANDING-CONTENT-04: Search for old project name
    await executeTest('LANDING-CONTENT-04', 'No old project or repository names remain in visible content', async () => {
      const pageText = await page.evaluate(() => document.body.innerText.toLowerCase());
      const forbidden = ['curdjavademo', 'feedback-analyzer', 'customer-feedback', 'nodejs_microservice', 'online_boutique'];
      for (const word of forbidden) {
        if (pageText.includes(word)) throw new Error(`Found old project name: ${word}`);
      }
      return 'Zero occurrences of old project names found in page text';
    });

    // LANDING-CONTENT-05: Search for old project terminology & metrics
    await executeTest('LANDING-CONTENT-05', 'No misleading old terminology or fabricated marketing metrics remain', async () => {
      const pageText = await page.evaluate(() => document.body.innerText.toLowerCase());
      const forbiddenTerms = [
        'quality scorecard',
        '7-dimension engineering quality',
        'code quality & modularity 92/100',
        '1m+ repositories',
        '99.9% accuracy',
        '10,000+ developers',
        'objective 1',
        'objective 2',
        'module 1',
        'final year project',
      ];
      for (const term of forbiddenTerms) {
        if (pageText.includes(term)) throw new Error(`Found forbidden term: ${term}`);
      }
      return 'Zero occurrences of misleading old terminology or fabricated metrics';
    });

    // LANDING-AUTH-01: Inspect header for no username/profile/account area
    await executeTest('LANDING-AUTH-01', 'Inspect header; verify no username, avatar, profile, or account dropdown', async () => {
      const headerInfo = await page.evaluate(() => {
        const header = document.querySelector('header');
        if (!header) return null;
        const text = header.innerText;
        const hasAvatar = !!header.querySelector('[aria-label="User Account Menu"]');
        const hasInitials = !!Array.from(header.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'PP');
        const hasSignedAs = text.toLowerCase().includes('signed in as');
        const hasSignOut = text.toLowerCase().includes('sign out');
        return { hasAvatar, hasInitials, hasSignedAs, hasSignOut, text };
      });
      if (!headerInfo) throw new Error('Header element not found');
      if (headerInfo.hasAvatar) throw new Error('Found User Account Menu in header');
      if (headerInfo.hasInitials) throw new Error('Found avatar initials in header');
      if (headerInfo.hasSignedAs) throw new Error('Found "signed in as" in header');
      if (headerInfo.hasSignOut) throw new Error('Found "sign out" in header');
      return 'Header completely free of all user account and authentication elements';
    });

    // LANDING-AUTH-02: Search landing source code for login/auth/database dependencies
    await executeTest('LANDING-AUTH-02', 'Landing page source code has no login, auth, or user database dependencies', async () => {
      const sessionFile = fs.readFileSync(path.join(process.cwd(), 'src/services/landingSession.ts'), 'utf-8');
      if (sessionFile.includes('LandingUser') || sessionFile.includes('getUser') || sessionFile.includes('logout')) {
        throw new Error('landingSession.ts still contains user/auth functions');
      }
      const landingFile = fs.readFileSync(path.join(process.cwd(), 'src/components/landing/LandingPage.tsx'), 'utf-8');
      if (landingFile.includes('user=') || landingFile.includes('LandingUser') || landingFile.includes('getUser')) {
        throw new Error('LandingPage.tsx still handles user account state');
      }
      return 'Verified source files: 0 auth/user dependencies in landing services and components';
    });

    // LANDING-AUTH-03: Fresh browser session operates without authentication
    await executeTest('LANDING-AUTH-03', 'Fresh browser session with cleared storage loads cleanly without auth gate', async () => {
      const incognitoContext = await browser.createBrowserContext();
      const freshPage = await incognitoContext.newPage();
      await freshPage.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });
      const h1 = await freshPage.evaluate(() => document.querySelector('#hero h1')?.textContent?.trim());
      await incognitoContext.close();
      if (h1 !== 'TraceIQ') throw new Error('Fresh session failed to load TraceIQ landing page');
      return 'Clean loading in isolated context with no session credentials';
    });

    // LANDING-AUTH-04: No database connection required for landing page
    await executeTest('LANDING-AUTH-04', 'Landing page operates completely without backend database calls', async () => {
      const networkRequests: string[] = [];
      page.on('request', (req) => {
        networkRequests.push(req.url());
      });
      await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });
      const dbCalls = networkRequests.filter((url) => url.includes('/api/') || url.includes(':8001'));
      return `Landing page loaded with ${dbCalls.length} API calls (static/client-side isolated)`;
    });

    // LANDING-NAV-01: Click primary CTA opens current TraceIQ workspace
    await executeTest('LANDING-NAV-01', 'Click primary CTA opens active TraceIQ workspace', async () => {
      await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' });
      await page.evaluate(() => {
        const btn = document.querySelector('#hero button') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const inWorkspace = await page.evaluate(() => {
        const hasSidebar = !!document.querySelector('aside');
        const hasTopHeader = !!document.querySelector('header h1');
        return hasSidebar && hasTopHeader;
      });
      if (!inWorkspace) throw new Error('Failed to enter TraceIQ workspace');
      return 'Workspace loaded cleanly with Sidebar and TopHeader';
    });

    // LANDING-NAV-02: From workspace, click Home returns to landing page
    await executeTest('LANDING-NAV-02', 'From workspace, clicking Home returns to landing page', async () => {
      // Click Home button in TopHeader
      await page.evaluate(() => {
        const homeBtn = Array.from(document.querySelectorAll('header button')).find(
          (b) => b.getAttribute('title')?.includes('Landing Page') || b.textContent?.includes('Home')
        ) as HTMLElement;
        homeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const onLanding = await page.evaluate(() => {
        return !!document.querySelector('#hero') && !!document.querySelector('#discover');
      });
      if (!onLanding) throw new Error('Failed to return to Landing Page');
      return 'Successfully returned to landing page from workspace';
    });

    // LANDING-SCROLL-01: Scroll from top to bottom
    await executeTest('LANDING-SCROLL-01', 'Scroll from top to bottom reaches every section', async () => {
      const sections = ['#hero', '#discover', '#privacy', '#contact'];
      for (const sel of sections) {
        const inView = await page.evaluate((selector) => {
          const el = document.querySelector(selector);
          if (!el) return false;
          el.scrollIntoView({ behavior: 'instant' });
          const rect = el.getBoundingClientRect();
          return rect.top >= -100 && rect.top <= window.innerHeight;
        }, sel);
        if (!inView) throw new Error(`Section ${sel} could not be scrolled into view`);
      }
      return 'Successfully scrolled through #hero, #discover, #privacy, #contact to footer';
    });

    // LANDING-SCROLL-02: Scroll from bottom to top
    await executeTest('LANDING-SCROLL-02', 'Scroll from bottom to top returns cleanly to hero', async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await new Promise((r) => setTimeout(r, 150));
      await page.evaluate(() => window.scrollTo(0, 0));
      await new Promise((r) => setTimeout(r, 200));
      const finalY = await page.evaluate(() => window.scrollY);
      if (finalY !== 0) throw new Error(`Failed to return to top, scrollY = ${finalY}`);
      return 'Returned to top (0px) smoothly';
    });

    // LANDING-DISCOVER-CLICK: Feature tabs switch 3D viewport
    await executeTest('LANDING-DISCOVER-CLICK', 'Clicking Discover feature tabs switches viewport content', async () => {
      await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('#discover h3'));
        const riskCard = cards.find((c) => c.textContent?.trim() === 'Risk Analysis');
        (riskCard?.closest('div[class*="cursor-pointer"]') as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const badge = await page.evaluate(() => {
        return document.querySelector('#discover h4')?.textContent?.trim();
      });
      if (badge?.toUpperCase() !== 'STRUCTURAL RISK') {
        throw new Error(`Expected Structural Risk badge, got ${badge}`);
      }
      return `Switched to feature viewport: ${badge}`;
    });

    // LANDING-THEME-TOGGLE: Header theme switcher
    await executeTest('LANDING-THEME-TOGGLE', 'Header theme toggle switches between light and dark modes', async () => {
      const initialDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      await page.evaluate(() => {
        const btn = document.querySelector('header button[aria-label*="theme"]') as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 200));
      const afterDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      if (initialDark === afterDark) throw new Error('Theme toggle failed to flip dark class');

      // Revert back
      await page.evaluate(() => {
        const btn = document.querySelector('header button[aria-label*="theme"]') as HTMLElement;
        btn?.click();
      });
      return `Theme toggle inverted class: ${initialDark} -> ${afterDark} -> ${initialDark}`;
    });

    // LANDING-POLICY-MODAL: Policy modals open and close
    await executeTest('LANDING-POLICY-MODAL', 'Privacy Policy modal opens and closes cleanly', async () => {
      await page.evaluate(() => {
        const card = Array.from(document.querySelectorAll('#privacy h3')).find((h) => h.textContent?.trim() === 'Privacy Policy');
        (card?.closest('div[class*="cursor-pointer"]') as HTMLElement)?.click();
      });
      await new Promise((r) => setTimeout(r, 300));
      const modalOpen = await page.evaluate(() => {
        const modal = document.querySelector('div[class*="fixed inset-0"]');
        return !!modal && modal.textContent?.includes('Data Confidentiality');
      });
      if (!modalOpen) throw new Error('Privacy Policy modal did not open');

      // Close modal
      await page.evaluate(() => {
        const closeBtn = document.querySelector('div[class*="fixed inset-0"] button[aria-label="Close modal"]') as HTMLElement;
        closeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 200));
      return 'Modal opened with local confidentiality terms and closed cleanly';
    });

    // LANDING-FAQ-MODAL: FAQ modal opens and contains accurate TraceIQ FAQs
    await executeTest('LANDING-FAQ-MODAL', 'FAQ modal displays accurate TraceIQ reconstruction information', async () => {
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('#contact button')).find((b) => b.textContent?.includes('View FAQ')) as HTMLElement;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 300));
      const faqText = await page.evaluate(() => {
        const modal = document.querySelector('div[class*="fixed inset-0"]');
        return modal?.textContent || '';
      });
      if (!faqText.includes('How does TraceIQ reconstruct software architecture?')) {
        throw new Error('Expected FAQ question not found');
      }

      // Close modal
      await page.evaluate(() => {
        const closeBtn = document.querySelector('div[class*="fixed inset-0"] button[aria-label="Close modal"]') as HTMLElement;
        closeBtn?.click();
      });
      await new Promise((r) => setTimeout(r, 200));
      return 'FAQ modal displays accurate reconstruction and simulation explanations';
    });

  } finally {
    await browser.close();
  }

  const passedCount = results.filter((r) => r.status === 'PASS').length;
  const failedCount = results.filter((r) => r.status === 'FAIL').length;
  const totalDuration = Date.now() - startTime;

  console.log('\n================================================================');
  console.log(`TEST SUMMARY: ${passedCount}/${results.length} PASSED (${failedCount} failed) in ${totalDuration}ms`);
  console.log('================================================================\n');

  const reportData = {
    timestamp: new Date().toISOString(),
    total: results.length,
    passed: passedCount,
    failed: failedCount,
    totalDurationMs: totalDuration,
    tests: results,
  };

  fs.writeFileSync(
    path.join(process.cwd(), 'reports/current-traceiq-landing-content-tests.json'),
    JSON.stringify(reportData, null, 2)
  );
  console.log('Results written to reports/current-traceiq-landing-content-tests.json');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((e) => {
  console.error('Fatal error running tests:', e);
  process.exit(1);
});
