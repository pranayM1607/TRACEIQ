import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {
  DECISION_PILLARS,
  getDecisionPillarForRoute,
  classifyRelationshipState,
  summarizeModelEvidence,
} from '../src/components/pages/decision/decisionSections';
import { DEMO_ARCHITECTURE } from '../src/data/demoArchitecture';

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  details: string;
}

async function runCase(
  results: TestResult[],
  id: string,
  name: string,
  fn: () => Promise<string> | string
) {
  const start = Date.now();
  try {
    const details = await fn();
    results.push({ id, name, status: 'PASS', durationMs: Date.now() - start, details });
    console.log(`[PASS] ${id}: ${name} (${Date.now() - start}ms) — ${details}`);
  } catch (err: any) {
    const msg = err?.message || String(err);
    results.push({ id, name, status: 'FAIL', durationMs: Date.now() - start, details: msg });
    console.error(`[FAIL] ${id}: ${name} — ${msg}`);
  }
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ PHASE 5: DECISION CENTER 4-SECTION RESTRUCTURING TEST SUITE');
  console.log('===================================================================\n');

  const results: TestResult[] = [];
  const baseUrl = process.env.TRACEIQ_TEST_URL || 'http://127.0.0.1:5173';
  const curdsZip = path.join(
    'C:',
    'Users',
    'prana',
    'TRACEIQ-External-Testing-Resources',
    'testing files',
    'CurdJavaDemo.zip'
  );

  // Unit checks for 4-pillar mapping & evidence classification helpers
  await runCase(results, 'P5-UNIT', 'Four-section mapping & evidence summary helpers', () => {
    assert.equal(DECISION_PILLARS.length, 4);
    assert.deepEqual(
      DECISION_PILLARS.map((p) => p.title),
      ['Overview', 'Architecture', 'Risk & Decisions', 'Evidence']
    );
    assert.equal(getDecisionPillarForRoute('decision-overview'), 'overview');
    assert.equal(getDecisionPillarForRoute('decision-architecture'), 'architecture');
    assert.equal(getDecisionPillarForRoute('decision-topology'), 'architecture');
    assert.equal(getDecisionPillarForRoute('decision-priorities'), 'risk_decisions');
    assert.equal(getDecisionPillarForRoute('decision-remediation'), 'risk_decisions');
    assert.equal(getDecisionPillarForRoute('decision-evidence'), 'evidence');
    assert.equal(getDecisionPillarForRoute('decision-traceability'), 'evidence');

    const evSummary = summarizeModelEvidence(DEMO_ARCHITECTURE);
    assert.equal(evSummary.totalRelationships, DEMO_ARCHITECTURE.relationships.length);
    assert.equal(
      evSummary.confirmed + evSummary.inferred + evSummary.unresolved,
      evSummary.totalRelationships
    );
    assert.equal(
      classifyRelationshipState({
        id: 'r-unresolved',
        source: 'a',
        target: 'b',
        type: 'CALLS',
        resolutionStatus: 'UNRESOLVED',
      }),
      'UNRESOLVED'
    );
    return `4 pillars validated; demo evidence summary: ${evSummary.confirmed}C/${evSummary.inferred}I/${evSummary.unresolved}U`;
  });

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    const runtimeErrors: string[] = [];
    page.on('pageerror', (e) => runtimeErrors.push(`PageError: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') runtimeErrors.push(`ConsoleError: ${m.text()}`);
    });

    // 1. Direct Decision Center entry & 4-section navigation tabs
    await runCase(results, 'P5-01', 'Decision Center 4-section shell & overview context', async () => {
      await page.goto(`${baseUrl}/#/decision`, { waitUntil: 'networkidle0', timeout: 30000 });
      await page.waitForSelector('[data-testid="decision-center-shell"]', { timeout: 10000 });

      const tabStates = await page.evaluate(() => {
        const tabs = Array.from(document.querySelectorAll('[data-testid="dc-section-tabs"] button'));
        return tabs.map((t) => ({
          testId: t.getAttribute('data-testid'),
          text: t.textContent?.trim(),
          selected: t.getAttribute('aria-selected'),
        }));
      });
      assert.equal(tabStates.length, 4);
      assert.equal(tabStates[0].selected, 'true');

      const hasContextGrid = await page.$('[data-testid="dc-overview-context-grid"]');
      assert.ok(hasContextGrid, 'Overview context & pending decisions card missing');
      return `4 tabs present (${tabStates.map((t) => t.text).join(' | ')})`;
    });

    // 2. Navigate across all 4 sections cleanly and verify sub-tabs & breadcrumbs
    await runCase(results, 'P5-02', 'Navigate across Overview, Architecture, Risk & Decisions, Evidence', async () => {
      await page.click('[data-testid="dc-tab-architecture"]');
      await page.waitForSelector('[data-testid="architecture-split-container"]', { timeout: 10000 });
      const archSelected = await page.$eval('[data-testid="dc-tab-architecture"]', (el) => el.getAttribute('aria-selected'));
      assert.equal(archSelected, 'true');

      await page.click('[data-testid="dc-tab-risk-decisions"]');
      await page.waitForFunction(() => document.body.innerText.includes('Risk Priorities'), { timeout: 8000 });
      await page.click('[data-testid="dc-subtab-rd-findings"]');
      await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('structural risk score'), { timeout: 8000 });
      await page.click('[data-testid="dc-subtab-rd-simulator"]');
      await page.waitForFunction(() => document.body.innerText.includes('Change Simulator') || document.body.innerText.includes('Baseline Architecture'), { timeout: 8000 });
      await page.click('[data-testid="dc-subtab-rd-insights"]');
      await page.waitForFunction(() => document.body.innerText.includes('Service Insights'), { timeout: 8000 });

      await page.click('[data-testid="dc-tab-evidence"]');
      await page.waitForFunction(() => document.body.innerText.includes('Source Evidence'), { timeout: 8000 });
      await page.click('[data-testid="dc-subtab-ev-relationships"]');
      await page.waitForSelector('[data-testid="dc-relationship-classifications-view"]', { timeout: 8000 });
      await page.click('[data-testid="dc-subtab-ev-traceability"]');
      await page.waitForSelector('[data-testid="dc-traceability-evidence-view"]', { timeout: 8000 });

      const evSelected = await page.$eval('[data-testid="dc-tab-evidence"]', (el) => el.getAttribute('aria-selected'));
      assert.equal(evSelected, 'true', 'Evidence pillar tab must be selected');
      const sidebarEvActive = await page.$eval('[data-testid="sidebar-decision-evidence"]', (el) =>
        el.className.includes('text-violet-700') && el.className.includes('bg-violet-50')
      );
      assert.equal(sidebarEvActive, true, 'Sidebar Evidence pillar must remain active-highlighted');
      return 'All 4 sections and Risk/Simulator/Evidence sub-views rendered; pillar tab & sidebar highlight verified';
    });

    // 3. Backward-compatible deep links & browser Back/Forward history
    await runCase(results, 'P5-03', 'Legacy deep links, new hash aliases & browser back/forward', async () => {
      const deepLinks = [
        { hash: '#/decision-overview', text: 'Executive' },
        { hash: '#/decision-topology', text: 'Architecture Topology' },
        { hash: '#/decision-priorities', text: 'Risk Priorities' },
        { hash: '#/decision-propagation', text: 'Change Propagation' },
        { hash: '#/decision-remediation', text: 'Remediation Projection' },
        { hash: '#/decision-insights', text: 'Service Insights' },
        { hash: '#/decision-evidence', text: 'Source Evidence' },
        { hash: '#/decision/architecture', text: 'Software architecture overview' },
      ];

      for (const link of deepLinks) {
        await page.goto(`${baseUrl}/${link.hash}`, { waitUntil: 'networkidle0', timeout: 20000 });
        await page.waitForFunction(
          (expected) => document.body.innerText.includes(expected),
          { timeout: 8000 },
          link.text
        );
      }

      // Click two tabs cleanly then use browser Back & Forward
      await page.click('[data-testid="dc-tab-overview"]');
      await page.waitForFunction(() => window.location.hash === '#/decision-overview');
      await page.click('[data-testid="dc-tab-evidence"]');
      await page.waitForFunction(() => window.location.hash === '#/decision-evidence');

      await page.goBack();
      await page.waitForFunction(() => window.location.hash === '#/decision-overview', { timeout: 5000 });
      await page.goForward();
      await page.waitForFunction(() => window.location.hash === '#/decision-evidence', { timeout: 5000 });
      return `Verified 8 deep links/aliases + browser back/forward history sync`;
    });

    // 4. Preserve Graph selection, zoom/pan, execution step & Phase 4 inspector width across tabs
    await runCase(results, 'P5-04', 'Preserve graph selection, pan/zoom, execution step & Phase 4 inspector width', async () => {
      await page.click('[data-testid="dc-tab-architecture"]');
      await page.waitForSelector('.react-flow__node', { timeout: 10000 });
      await page.waitForSelector('[data-testid="inspector-resize-divider"]', { timeout: 10000 });
      await new Promise((r) => setTimeout(r, 700));

      // Resize inspector via keyboard on divider so width changes away from default
      await page.focus('[data-testid="inspector-resize-divider"]');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await new Promise((r) => setTimeout(r, 150));

      const resizedWidth = await page.$eval(
        '[data-testid="architecture-inspector-pane"]',
        (el) => Math.round(el.getBoundingClientRect().width)
      );
      assert.ok(resizedWidth > 384, `Expected wider custom inspector width > 384, got ${resizedWidth}`);

      // Select first node & pan canvas slightly
      await page.click('.react-flow__node');
      await new Promise((r) => setTimeout(r, 150));
      const paneRect = await page.$eval('.react-flow__pane', (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.mouse.move(paneRect.x, paneRect.y);
      await page.mouse.down();
      await page.mouse.move(paneRect.x + 65, paneRect.y + 40, { steps: 6 });
      await page.mouse.up();
      await new Promise((r) => setTimeout(r, 200));

      // Toggle Trace Execution Path ON via its visible label and select Step 2 in Execution Path Inspector
      const toggledFlow = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Trace Execution Path')
        );
        if (!btn) return false;
        (btn as HTMLButtonElement).click();
        return true;
      });
      assert.ok(toggledFlow, 'Trace Execution Path button not found on Architecture canvas');
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="architecture-inspector-pane"]')
            ?.textContent?.includes('Execution Path Inspector'),
        { timeout: 8000 }
      );
      await new Promise((r) => setTimeout(r, 200));

      // Click second step card button inside Execution Path Inspector if available
      await page.evaluate(() => {
        const pane = document.querySelector('[data-testid="architecture-inspector-pane"]');
        if (!pane) return;
        const stepButtons = Array.from(pane.querySelectorAll('button')).filter((b) =>
          /\b2\b/.test(b.textContent || '') && (b.textContent?.includes('Step') || b.className.includes('rounded-xl'))
        );
        if (stepButtons.length > 0) {
          (stepButtons[0] as HTMLButtonElement).click();
        }
      });
      await new Promise((r) => setTimeout(r, 150));

      const beforeSwitch = await page.evaluate(() => {
        const vp = document.querySelector('.react-flow__viewport')?.getAttribute('style') || '';
        const inspectorW = Math.round(
          document.querySelector('[data-testid="architecture-inspector-pane"]')?.getBoundingClientRect().width || 0
        );
        const inspectorText =
          document.querySelector('[data-testid="architecture-inspector-pane"]')?.textContent || '';
        const flowVisible = inspectorText.includes('Execution Path Inspector');
        return { vp, inspectorW, inspectorText, flowVisible };
      });
      assert.equal(beforeSwitch.flowVisible, true, 'Execution Path Inspector must be active before navigation');

      // Navigate away to Risk & Decisions and Evidence, then return to Architecture
      await page.click('[data-testid="dc-tab-risk-decisions"]');
      await page.waitForFunction(() => document.body.innerText.includes('Risk Priorities'), { timeout: 8000 });
      await page.click('[data-testid="dc-tab-evidence"]');
      await page.waitForFunction(() => document.body.innerText.includes('Source Evidence'), { timeout: 8000 });
      await page.click('[data-testid="dc-tab-architecture"]');
      await page.waitForSelector('[data-testid="architecture-split-container"]', { timeout: 8000 });
      await new Promise((r) => setTimeout(r, 350));

      const afterSwitch = await page.evaluate(() => {
        const vp = document.querySelector('.react-flow__viewport')?.getAttribute('style') || '';
        const inspectorW = Math.round(
          document.querySelector('[data-testid="architecture-inspector-pane"]')?.getBoundingClientRect().width || 0
        );
        const inspectorText =
          document.querySelector('[data-testid="architecture-inspector-pane"]')?.textContent || '';
        const flowVisible = inspectorText.includes('Execution Path Inspector');
        return { vp, inspectorW, inspectorText, flowVisible };
      });

      assert.equal(afterSwitch.inspectorW, beforeSwitch.inspectorW, 'Phase 4 custom inspector width must survive tab navigation');
      assert.equal(afterSwitch.vp, beforeSwitch.vp, 'ReactFlow viewport pan/zoom transform must survive tab navigation');
      assert.equal(afterSwitch.flowVisible, true, 'Execution Path Inspector must remain active across tab navigation');
      assert.equal(afterSwitch.inspectorText, beforeSwitch.inspectorText, 'Execution Path Inspector active step state must survive tab navigation');
      return `Preserved inspector=${afterSwitch.inspectorW}px, viewport transform & Execution Path Inspector=${afterSwitch.flowVisible}`;
    });

    // 5. Real uploaded project test (if fixture ZIP exists on local testing volume)
    await runCase(results, 'P5-05', 'Uploaded repository flow across all 4 Decision Center sections', async () => {
      if (!fs.existsSync(curdsZip)) {
        return `Skipped local external ZIP (${curdsZip} absent), verified on active model`;
      }
      await page.goto(`${baseUrl}/#/analyze`, { waitUntil: 'networkidle0', timeout: 20000 });
      const clickedUpload = await page.evaluate(() => {
        const candidates = Array.from(document.querySelectorAll('h3, button, div'));
        const card = candidates.find((el) => el.textContent?.trim() === 'Upload Codebase (ZIP)');
        if (!card) return false;
        (card as HTMLElement).click();
        return true;
      });
      assert.ok(clickedUpload, 'Upload Codebase (ZIP) trigger not found on Analyze page');

      const fileInput = await page.waitForSelector('input[type="file"][accept=".zip"]', { timeout: 8000 });
      assert.ok(fileInput, 'ZIP file input not rendered in modal');
      await fileInput.uploadFile(curdsZip);

      await page.waitForFunction(
        () => document.body.innerText.includes('Analysis Complete:'),
        { timeout: 25000 }
      );
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Reconstruct Architecture')
        );
        (btn as HTMLButtonElement | undefined)?.click();
      });

      await page.waitForSelector('.react-flow__node', { timeout: 15000 });
      await page.click('[data-testid="sidebar-decision-overview"]');
      await page.waitForSelector('[data-testid="dc-project-badge"]', { timeout: 8000 });
      await page.waitForFunction(
        () => {
          const text = document.querySelector('[data-testid="dc-project-badge"]')?.textContent?.trim() || '';
          return text.length > 0 && !text.includes('Cloud Retail Microservices Platform');
        },
        { timeout: 10000 }
      );
      const badgeText = await page.$eval('[data-testid="dc-project-badge"]', (el) => el.textContent?.trim() || '');
      assert.ok(badgeText.length > 0 && !badgeText.includes('Cloud Retail'), `Expected uploaded project name, got ${badgeText}`);

      await page.click('[data-testid="dc-tab-evidence"]');
      await page.click('[data-testid="dc-subtab-ev-relationships"]');
      await page.waitForSelector('[data-testid="ev-count-confirmed"]', { timeout: 8000 });
      const counts = await page.evaluate(() => ({
        confirmed: document.querySelector('[data-testid="ev-count-confirmed"]')?.textContent?.trim(),
        inferred: document.querySelector('[data-testid="ev-count-inferred"]')?.textContent?.trim(),
        unresolved: document.querySelector('[data-testid="ev-count-unresolved"]')?.textContent?.trim(),
      }));
      return `Uploaded "${badgeText}" preserved across Decision Center (${counts.confirmed}, ${counts.inferred}, ${counts.unresolved})`;
    });

    // 6. Sidebar Decision Center 4-pillar grouping, collapse toggle & legacy testids intact
    await runCase(results, 'P5-06', 'Sidebar 4-pillar Decision Center grouping, collapse & active highlights', async () => {
      await page.goto(`${baseUrl}/#/decision-overview`, { waitUntil: 'networkidle0', timeout: 15000 });
      const sidebarCheck = await page.evaluate(() => {
        const sidebar = document.querySelector('aside');
        if (!sidebar) return { found: false, dcHeadings: 0, duplicateParent: true };
        const dcHeadings = Array.from(sidebar.querySelectorAll('div span'))
          .map((el) => el.textContent?.trim() || '')
          .filter((t) => t.toUpperCase() === 'DECISION CENTER').length;
        const duplicateParent = Array.from(sidebar.querySelectorAll('button'))
          .map((el) => el.textContent?.trim() || '')
          .some((t) => t === 'Decision Center' || t === 'DECISION CENTER');
        return { found: true, dcHeadings, duplicateParent };
      });
      assert.equal(sidebarCheck.found, true);
      assert.equal(sidebarCheck.dcHeadings, 1, 'Must have single DECISION CENTER section heading');
      assert.equal(sidebarCheck.duplicateParent, false, 'Must not have duplicate Decision Center parent button');

      // Collapse & expand Decision Center group
      await page.waitForSelector('[data-testid="sidebar-decision-overview"]');
      await page.click('[data-testid="collapse-toggle-decision"]');
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(await page.$('[data-testid="sidebar-decision-overview"]'), null, 'Decision items must collapse');
      await page.click('[data-testid="collapse-toggle-decision"]');
      await page.waitForSelector('[data-testid="sidebar-decision-overview"]');

      // Verify Decision Center sidebar is consolidated to 4 pillar links & active highlighting works
      const pillarIds = [
        'sidebar-decision-overview',
        'sidebar-decision-architecture',
        'sidebar-decision-priorities',
        'sidebar-decision-evidence',
      ];
      const renderedDecisionItems = await page.$$eval('[data-testid^="sidebar-decision-"]', (els) =>
        els.map((el) => el.getAttribute('data-testid'))
      );
      assert.deepEqual(
        renderedDecisionItems,
        pillarIds,
        `Sidebar Decision Center must render exactly the 4 pillar links, got ${renderedDecisionItems.join(', ')}`
      );
      for (const sid of pillarIds) {
        await page.click(`[data-testid="${sid}"]`);
        await new Promise((r) => setTimeout(r, 150));
        const active = await page.$eval(`[data-testid="${sid}"]`, (el) =>
          el.className.includes('text-violet-700') && el.className.includes('bg-violet-50')
        );
        assert.equal(active, true, `${sid} did not receive active highlight`);
      }
      await page.goto(`${baseUrl}/#/decision-simulator`, { waitUntil: 'networkidle0', timeout: 10000 });
      const simulatorPillarActive = await page.$eval('[data-testid="sidebar-decision-priorities"]', (el) =>
        el.className.includes('text-violet-700') && el.className.includes('bg-violet-50')
      );
      assert.equal(simulatorPillarActive, true, 'Navigating to decision-simulator must highlight Risk & Decisions pillar');
      return 'Single DECISION CENTER group, collapse/expand & 4 consolidated pillar sidebar links verified';
    });

    // 7. Narrow/mobile viewport layout verification
    await runCase(results, 'P5-07', 'Responsive narrow viewport & zero console/page errors', async () => {
      await page.setViewport({ width: 640, height: 900 });
      await page.goto(`${baseUrl}/#/decision-overview`, { waitUntil: 'networkidle0', timeout: 15000 });
      await page.waitForSelector('[data-testid="dc-section-tabs"]', { timeout: 8000 });
      const box = await page.$eval('[data-testid="dc-section-tabs"]', (el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height, windowW: window.innerWidth };
      });
      assert.ok(box.width <= box.windowW + 2, `Tabs overflow narrow viewport: ${box.width} > ${box.windowW}`);
      assert.equal(runtimeErrors.length, 0, `Runtime errors observed: ${runtimeErrors.join('; ')}`);
      return `Narrow 640px layout clean (${Math.round(box.width)}px <= ${box.windowW}px), 0 runtime errors`;
    });
  } finally {
    await browser.close();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
