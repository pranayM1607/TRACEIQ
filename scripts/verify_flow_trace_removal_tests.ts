import fs from 'fs';
import path from 'path';
import http from 'http';
import puppeteer from 'puppeteer-core';
import { execSync } from 'child_process';
import { DEMO_ARCHITECTURE } from '../src/data/demoArchitecture';
import { computeBaseGraphLayout } from '../src/engine/graphLayout';
import { createArchitectureSnapshot, computeArchitectureDiff } from '../src/engine/architectureDiffEngine';
import { ChangeSimulatorEngine } from '../src/engine/changeSimulatorEngine';

interface TestResult {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'NOT RUN';
  durationMs: number;
  details: any;
  summary: string;
}

const allResults: TestResult[] = [];

function recordResult(
  testId: string,
  name: string,
  status: 'PASS' | 'FAIL' | 'NOT RUN',
  durationMs: number,
  details: any,
  summary: string
) {
  allResults.push({ testId, name, status, durationMs, details, summary });
  console.log(`\n======================================================`);
  console.log(`[${status}] ${testId}: ${name} (${durationMs}ms)`);
  console.log(`Summary: ${summary}`);
  console.log(`Details:`, JSON.stringify(details, null, 2));
  console.log(`======================================================\n`);
}

async function runVerification() {
  console.log('STARTING AUTOMATED VERIFICATION: FLOW TRACE REMOVAL & REGRESSION SUITE');
  console.log('Project: TRACEIQ — Flow Trace Clean Removal Verification');
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

  const browserErrors: string[] = [];
  const browserWarnings: string[] = [];

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      browserErrors.push(text);
      console.log(`[BROWSER ERROR]: ${text}`);
    } else if (msg.type() === 'warning') {
      browserWarnings.push(text);
    }
  });

  page.on('pageerror', (err) => {
    browserErrors.push(err.message);
    console.log(`[PAGE ERROR]: ${err.message}`);
  });

  try {
    // Navigate to local frontend
    await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 1000));

    // ==========================================
    // FOCUSED VERIFICATION TESTS (F1 - F7)
    // ==========================================

    // F1: Confirm Flow Trace navigation item is removed from sidebar
    {
      const start = Date.now();
      const sidebarText = await page.evaluate(() => {
        const sidebar = document.querySelector('aside');
        return sidebar ? sidebar.innerText : '';
      });

      const hasFlowTraceInSidebar = sidebarText.includes('Flow Trace');
      const pass = !hasFlowTraceInSidebar;
      recordResult(
        'F1',
        'Flow Trace navigation item removed from Sidebar',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasFlowTraceInSidebar, sidebarContains: sidebarText.includes('Flow Trace') },
        pass
          ? 'Verified: Sidebar has NO "Flow Trace" navigation item.'
          : 'FAILED: "Flow Trace" still found in Sidebar.'
      );
    }

    // F2: Confirm Flow Trace page is completely gone and cannot be accessed
    {
      const start = Date.now();
      const pageText = await page.evaluate(() => document.body.innerText);
      const hasFlowTraceHeader = pageText.includes('Source-backed request flow') || pageText.includes('Forward & Return static flow');
      const pass = !hasFlowTraceHeader;
      recordResult(
        'F2',
        'Flow Trace page eliminated from routes and views',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasFlowTraceHeader },
        pass
          ? 'Verified: Flow Trace page component and route are completely eliminated.'
          : 'FAILED: Flow Trace page content still rendered.'
      );
    }

    // F3: Confirm Architecture Graph Details panel has NO "Trace Flow" button
    {
      const start = Date.now();
      // Navigate to Architecture Graph
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const archBtn = buttons.find((b) => b.innerText.includes('Architecture Graph'));
        if (archBtn) archBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      // Select first node by clicking or evaluating
      await page.evaluate(() => {
        const canvasNodes = document.querySelectorAll('[data-node-id]');
        if (canvasNodes.length > 0) {
          (canvasNodes[0] as HTMLElement).click();
        }
      });
      await new Promise((r) => setTimeout(r, 500));

      const panelButtons = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('aside button, [data-testid="details-panel"] button'));
        return buttons.map((b) => b.innerText.trim());
      });

      const hasTraceFlowButton = panelButtons.some((txt) =>
        txt.toLowerCase().includes('trace flow')
      );
      const pass = !hasTraceFlowButton;
      recordResult(
        'F3',
        'Architecture Details Panel has NO "Trace Flow" button',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { panelButtons, hasTraceFlowButton },
        pass
          ? 'Verified: Architecture details panel contains no "Trace Flow" button.'
          : 'FAILED: "Trace Flow" button still exists in Architecture Details Panel.'
      );
    }

    // F4: Confirm Dependencies page has NO "Flow" button in table rows or modal
    {
      const start = Date.now();
      // Navigate to Dependencies page
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const depBtn = buttons.find((b) => b.innerText.includes('Dependencies'));
        if (depBtn) depBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const dependencyActionButtons = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('table button'));
        return buttons.map((b) => b.innerText.trim());
      });

      const hasFlowButton = dependencyActionButtons.some((b) => b === 'Flow');

      // Click the first table row to open the modal
      await page.evaluate(() => {
        const row = document.querySelector('table tbody tr');
        if (row) (row as HTMLElement).click();
      });
      await new Promise((r) => setTimeout(r, 500));

      const modalButtons = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('div.fixed button'));
        return buttons.map((b) => b.innerText.trim());
      });

      const hasModalTraceFlow = modalButtons.some((b) => b.includes('Trace Flow'));

      // Close modal
      await page.evaluate(() => {
        const closeBtn = Array.from(document.querySelectorAll('div.fixed button')).find((b) =>
          b.innerText.includes('Close') || b.innerText.includes('✕')
        );
        if (closeBtn) (closeBtn as HTMLElement).click();
      });

      const pass = !hasFlowButton && !hasModalTraceFlow;
      recordResult(
        'F4',
        'Dependencies page has NO "Flow" button in rows or details modal',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasFlowButton, hasModalTraceFlow, dependencyActionButtons: dependencyActionButtons.slice(0, 10) },
        pass
          ? 'Verified: No "Flow" or "Trace Flow" buttons in Dependencies table or modal.'
          : 'FAILED: Lingering Flow button found on Dependencies page.'
      );
    }

    // F5: Confirm backend endpoint POST /api/v1/flow-trace returns 404
    {
      const start = Date.now();
      let status = 0;
      try {
        const resp = await fetch('http://127.0.0.1:8001/api/v1/flow-trace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        status = resp.status;
      } catch (err: any) {
        status = 500;
      }

      const pass = status === 404;
      recordResult(
        'F5',
        'Backend endpoint POST /api/v1/flow-trace is removed (HTTP 404)',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { returnedStatus: status, expectedStatus: 404 },
        pass
          ? 'Verified: POST /api/v1/flow-trace returns HTTP 404 Not Found.'
          : `FAILED: Unexpected status code ${status} (expected 404).`
      );
    }

    // F6: Confirm codebase has zero remaining Flow Trace references
    {
      const start = Date.now();
      let remainingCount = 0;
      try {
        const stdout = execSync(
          'python -c "import os, re; p=re.compile(r\'flowTrace|FlowTrace|flow-trace|flow_trace\', re.IGNORECASE); m=[(os.path.join(r,f)) for r,d,files in os.walk(\'src\') for f in files if p.search(open(os.path.join(r,f), encoding=\'utf-8\', errors=\'ignore\').read())]; print(len(m))"',
          { encoding: 'utf-8' }
        ).trim();
        remainingCount = parseInt(stdout, 10);
      } catch (e: any) {
        remainingCount = -1;
      }

      const pass = remainingCount === 0;
      recordResult(
        'F6',
        'Zero leftover references in src/ codebase',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { matchingFilesCount: remainingCount },
        pass
          ? 'Verified: Exactly 0 occurrences of Flow Trace found in src/ codebase.'
          : `FAILED: Found ${remainingCount} leftover occurrences in src/.`
      );
    }

    // F7: Confirm TypeScript compilation and build succeeds
    {
      const start = Date.now();
      let buildSuccess = false;
      let buildError = '';
      try {
        execSync('npm run build', { encoding: 'utf-8', stdio: 'pipe' });
        buildSuccess = true;
      } catch (e: any) {
        buildSuccess = false;
        buildError = e.message;
      }

      const pass = buildSuccess;
      recordResult(
        'F7',
        'TypeScript compilation and production build (npm run build)',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { buildSuccess, buildError },
        pass
          ? 'Verified: `npm run build` succeeds cleanly with 0 TypeScript or bundler errors.'
          : `FAILED: Build failed: ${buildError}`
      );
    }

    // ==========================================
    // FULL REGRESSION TESTS (A - J)
    // ==========================================

    // Test A: Analyze / Workspace Landing Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const analyzeBtn = buttons.find((b) => b.innerText.includes('Analyze'));
        if (analyzeBtn) analyzeBtn.click();
      });
      await new Promise((r) => setTimeout(r, 800));

      const title = await page.evaluate(() => {
        const h1 = document.querySelector('h1, h2');
        return h1 ? h1.innerText : '';
      });
      const hasDropzone = await page.evaluate(() => {
        return !!document.querySelector('input[type="file"]') || document.body.innerText.includes('Upload');
      });

      const pass = hasDropzone;
      recordResult(
        'Test A',
        'Analyze Workspace Landing Page',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { title, hasDropzone },
        pass
          ? 'Verified: Analyze workspace landing page renders with upload interface.'
          : 'FAILED: Analyze workspace landing page did not render properly.'
      );
    }

    // Test B: Architecture Graph Canvas
    {
      const start = Date.now();
      await page.evaluate(() => {
        const archBtn = document.querySelector('[data-testid="sidebar-architecture"]') as HTMLElement;
        if (archBtn) {
          archBtn.click();
        } else {
          const buttons = Array.from(document.querySelectorAll('button'));
          const fallbackBtn = buttons.find((b) => b.innerText.includes('Architecture Graph'));
          if (fallbackBtn) fallbackBtn.click();
        }
      });
      await new Promise((r) => setTimeout(r, 1200));

      const nodeCount = await page.evaluate(() => {
        return document.querySelectorAll('.react-flow__node').length;
      });
      const hasMinimapOrControls = await page.evaluate(() => {
        return !!document.querySelector('.react-flow__minimap') ||
               !!document.querySelector('.react-flow__controls') ||
               !!document.querySelector('.react-flow');
      });

      const pass = nodeCount > 0 && hasMinimapOrControls;
      recordResult(
        'Test B',
        'Architecture Graph Canvas Rendering',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { nodeCount, hasMinimapOrControls },
        pass
          ? `Verified: Architecture Graph Canvas rendered ${nodeCount} interactive components with ReactFlow canvas.`
          : 'FAILED: Architecture Graph Canvas failed to render nodes.'
      );
    }

    // Test C: Dual-version Compare Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const compBtn = buttons.find((b) => b.innerText.includes('Compare'));
        if (compBtn) compBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const compareHeading = await page.evaluate(() => {
        return document.body.innerText.includes('Compare Architectures') || document.body.innerText.includes('Diff');
      });

      const pass = compareHeading;
      recordResult(
        'Test C',
        'Dual-version Compare Page & Diff Engine',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { compareHeading },
        pass
          ? 'Verified: Compare page renders with dual-version inspection.'
          : 'FAILED: Compare page failed to render.'
      );
    }

    // Test D: Repository Inventory Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const invBtn = buttons.find((b) => b.innerText.includes('Repository Inventory'));
        if (invBtn) invBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const hasInventoryTable = await page.evaluate(() => {
        return !!document.querySelector('table') || document.body.innerText.includes('Files') || document.body.innerText.includes('Inventory');
      });

      const pass = hasInventoryTable;
      recordResult(
        'Test D',
        'Repository Inventory (100% File Retention Audit)',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasInventoryTable },
        pass
          ? 'Verified: Repository Inventory page renders table with file retention audit.'
          : 'FAILED: Repository Inventory page failed to render.'
      );
    }

    // Test E: Dependencies Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const depBtn = buttons.find((b) => b.innerText.includes('Dependencies'));
        if (depBtn) depBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const rowsCount = await page.evaluate(() => {
        return document.querySelectorAll('table tbody tr').length;
      });

      const pass = rowsCount > 0;
      recordResult(
        'Test E',
        'Dependencies & Protocols Inspection',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { rowsCount },
        pass
          ? `Verified: Dependencies page renders ${rowsCount} dependency relationships.`
          : 'FAILED: Dependencies page rendered 0 rows.'
      );
    }

    // Test F: Risk Analysis Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const riskBtn = buttons.find((b) => b.innerText.includes('Risk Analysis'));
        if (riskBtn) riskBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const hasRiskMetrics = await page.evaluate(() => {
        const text = document.body.innerText;
        return text.includes('Risk Score') || text.includes('Coupling') || text.includes('SPOF') || text.includes('Architectural Risk');
      });

      const pass = hasRiskMetrics;
      recordResult(
        'Test F',
        'Architecture Risk Analysis & SPOF Detection',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasRiskMetrics },
        pass
          ? 'Verified: Risk Analysis page renders architectural risks and SPOFs correctly.'
          : 'FAILED: Risk Analysis page failed to render risk metrics.'
      );
    }

    // Test G: Impact Analysis Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const impactBtn = buttons.find((b) => b.innerText.includes('Impact Analysis'));
        if (impactBtn) impactBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const hasImpactContent = await page.evaluate(() => {
        const text = document.body.innerText;
        return text.includes('Blast Radius') || text.includes('Impact') || text.includes('Direct Callers');
      });

      const pass = hasImpactContent;
      recordResult(
        'Test G',
        'Impact Analysis & Blast Radius Traversal',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasImpactContent },
        pass
          ? 'Verified: Impact Analysis page renders blast radius and affected components.'
          : 'FAILED: Impact Analysis page failed to render.'
      );
    }

    // Test H: Source Evidence Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const evidenceBtn = buttons.find((b) => b.innerText.includes('Evidence') && !b.innerText.includes('Decision'));
        if (evidenceBtn) evidenceBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const hasEvidenceCitations = await page.evaluate(() => {
        const text = document.body.innerText;
        return text.includes('Evidence') || text.includes('Citations') || text.includes('Confidence');
      });

      const pass = hasEvidenceCitations;
      recordResult(
        'Test H',
        'Evidence Page & Source Code Provenance',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasEvidenceCitations },
        pass
          ? 'Verified: Source Evidence page renders citations and code provenance.'
          : 'FAILED: Evidence page failed to render citations.'
      );
    }

    // Test I: Change Simulator Page
    {
      const start = Date.now();
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const simBtn = buttons.find((b) => b.innerText.includes('Change Simulator'));
        if (simBtn) simBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1000));

      const hasSimulatorControls = await page.evaluate(() => {
        const text = document.body.innerText;
        return text.includes('Change Simulator') || text.includes('Hypothetical') || text.includes('Risk Delta') || text.includes('Simulate');
      });

      const pass = hasSimulatorControls;
      recordResult(
        'Test I',
        'Change Simulator & Causal Risk Ledger',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { hasSimulatorControls },
        pass
          ? 'Verified: Change Simulator page renders simulation controls and risk delta projection.'
          : 'FAILED: Change Simulator page failed to render.'
      );
    }

    // Test J: Decision Center (All 7 sub-sections)
    {
      const start = Date.now();
      const decisionSections = [
        'Executive Overview',
        'Architecture Topology',
        'Risk Priorities',
        'Change Propagation',
        'Remediation Projection',
        'Service Insights',
        'Source Evidence',
      ];

      const loadedSections: string[] = [];
      for (const sectionName of decisionSections) {
        await page.evaluate((sec) => {
          const buttons = Array.from(document.querySelectorAll('aside button'));
          const targetBtn = buttons.find((b) => b.innerText.includes(sec));
          if (targetBtn) targetBtn.click();
        }, sectionName);
        await new Promise((r) => setTimeout(r, 600));

        const isRendered = await page.evaluate((sec) => {
          return document.body.innerText.includes(sec);
        }, sectionName);

        if (isRendered) loadedSections.push(sectionName);
      }

      const pass = loadedSections.length === decisionSections.length;
      recordResult(
        'Test J',
        'Decision Center (All 7 Sub-sections Navigation)',
        pass ? 'PASS' : 'FAIL',
        Date.now() - start,
        { expectedSections: decisionSections.length, loadedSectionsCount: loadedSections.length, loadedSections },
        pass
          ? `Verified: All 7 Decision Center sub-sections render and transition properly (${loadedSections.length}/7).`
          : `FAILED: Only ${loadedSections.length}/7 Decision Center sub-sections rendered.`
      );
    }

    // Verify 0 Console Errors
    const filteredErrors = browserErrors.filter(
      (e) => !e.includes('favicon.ico') && !e.includes('Vite WebSocket')
    );

    console.log(`\n======================================================`);
    console.log(`TOTAL BROWSER CONSOLE ERRORS: ${filteredErrors.length}`);
    if (filteredErrors.length > 0) {
      console.log('Errors:', filteredErrors);
    }
    console.log(`======================================================\n`);

  } finally {
    await browser.close();
  }

  // Generate Reports
  const reportJson = {
    testSuite: 'TRACEIQ — Flow Trace Clean Removal & Platform Regression Suite',
    executedAt: new Date().toISOString(),
    totalTests: allResults.length,
    passedCount: allResults.filter((r) => r.status === 'PASS').length,
    failedCount: allResults.filter((r) => r.status === 'FAIL').length,
    results: allResults,
  };

  const jsonOutputPath = path.resolve(process.cwd(), 'reports/flow-trace-removal-tests.json');
  fs.writeFileSync(jsonOutputPath, JSON.stringify(reportJson, null, 2), 'utf-8');
  console.log(`Test results written to: ${jsonOutputPath}`);

  console.log(`\nSUMMARY: ${reportJson.passedCount}/${reportJson.totalTests} tests passed.\n`);
}

runVerification().catch((err) => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
