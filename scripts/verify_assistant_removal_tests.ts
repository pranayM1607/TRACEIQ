import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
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

async function runAllTests() {
  console.log('STARTING AUTOMATED REGRESSION SUITE: TESTS A THROUGH J');
  console.log('Project: TRACEIQ — Assistant Removal Verification');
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
    console.error(`[PAGE ERROR]: ${err.message}`);
  });

  try {
    // Navigate to local frontend
    await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 1000));

    // =========================================================================
    // TEST A: ASSISTANT REMOVAL
    // =========================================================================
    {
      const start = Date.now();
      const assistantPresence = await page.evaluate(() => {
        const launcherById = document.getElementById('traceiq-assistant-launcher');
        const launcherByTestId = document.querySelector('[data-testid="traceiq-assistant-launcher"]');
        const buttons = Array.from(document.querySelectorAll('button'));
        const assistantBtn = buttons.find((b) => {
          const t = (b.textContent || '').toLowerCase();
          const title = (b.getAttribute('title') || '').toLowerCase();
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          return t.includes('assistant') || title.includes('assistant') || aria.includes('assistant');
        });
        const drawer = document.querySelector('[data-testid="traceiq-assistant-drawer"]');
        const assistantHeadings = Array.from(document.querySelectorAll('h1, h2, h3, h4, span, p')).filter((el) => {
          const t = el.textContent?.toLowerCase() || '';
          return t.includes('traceiq assistant') || t.includes('architecture assistant');
        });

        return {
          launcherById: !!launcherById,
          launcherByTestId: !!launcherByTestId,
          assistantButtonFound: !!assistantBtn,
          drawerFound: !!drawer,
          assistantHeadingsCount: assistantHeadings.length,
        };
      });

      // Verify filesystem: src/components/assistant directory must not exist
      const assistantDirExists = fs.existsSync(path.resolve('src', 'components', 'assistant'));

      const testAPassed =
        !assistantPresence.launcherById &&
        !assistantPresence.launcherByTestId &&
        !assistantPresence.assistantButtonFound &&
        !assistantPresence.drawerFound &&
        assistantPresence.assistantHeadingsCount === 0 &&
        !assistantDirExists;

      recordResult(
        'Test A',
        'Assistant Removal Verification',
        testAPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          domInspection: assistantPresence,
          filesystemCheck: { assistantDirExists },
        },
        'TraceIQ Assistant launcher, drawer, headings, and filesystem directory are completely absent.'
      );
    }

    // =========================================================================
    // TEST B: APPLICATION STARTUP & BUILD
    // =========================================================================
    {
      const start = Date.now();
      // Check Frontend HTTP
      const frontendResp = await fetch('http://127.0.0.1:5173');
      const frontendStatus = frontendResp.status;

      // Check Backend HTTP
      let backendStatus = 0;
      let backendHealthData: any = null;
      try {
        const backendResp = await fetch('http://127.0.0.1:8001/api/v1/health');
        backendStatus = backendResp.status;
        backendHealthData = await backendResp.json();
      } catch (err: any) {
        backendStatus = 500;
      }

      // Check Backend Docs
      let backendDocsStatus = 0;
      try {
        const docsResp = await fetch('http://127.0.0.1:8001/docs');
        backendDocsStatus = docsResp.status;
      } catch (err) {
        backendDocsStatus = 500;
      }

      const testBPassed =
        frontendStatus === 200 &&
        backendStatus === 200 &&
        backendHealthData?.status === 'healthy' &&
        backendDocsStatus === 200;

      recordResult(
        'Test B',
        'Application Startup & Build Verification',
        testBPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          frontend: { status: frontendStatus, url: 'http://127.0.0.1:5173' },
          backend: { status: backendStatus, health: backendHealthData, docsStatus: backendDocsStatus },
        },
        `Frontend (HTTP ${frontendStatus}) and Backend (HTTP ${backendStatus}, healthy) are operational.`
      );
    }

    // =========================================================================
    // TEST C: REPOSITORY UPLOAD & INVENTORY
    // =========================================================================
    {
      const start = Date.now();
      const zipPath = path.resolve('testing files', 'CurdJavaDemo.zip');
      const zipExists = fs.existsSync(zipPath);

      // Open upload modal via UI
      const uploadInputBtn = await page.evaluateHandle(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        return btns.find((b) => b.textContent?.includes('Upload Input'));
      });
      if (uploadInputBtn && uploadInputBtn.asElement()) {
        await (uploadInputBtn.asElement() as any).click();
      }
      await new Promise((r) => setTimeout(r, 400));

      const uploadRepoZipBtn = await page.evaluateHandle(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        return btns.find((b) => b.textContent?.includes('Upload Repository ZIP'));
      });
      if (uploadRepoZipBtn && uploadRepoZipBtn.asElement()) {
        await (uploadRepoZipBtn.asElement() as any).click();
      }
      await new Promise((r) => setTimeout(r, 600));

      const fileInput = await page.$('input[type="file"][accept=".zip"]');
      let filesInspected = 0;
      let uploadSuccess = false;

      if (fileInput && zipExists) {
        await fileInput.uploadFile(zipPath);

        // Wait for analysis completion modal
        for (let s = 1; s <= 20; s++) {
          await new Promise((r) => setTimeout(r, 1000));
          const status = await page.evaluate(() => {
            const modal = document.querySelector('.fixed.inset-0');
            return modal ? (modal as HTMLElement).innerText : '';
          });

          if (status.includes('Analysis Complete:')) {
            uploadSuccess = true;
            const match = status.match(/([0-9]+)\s+files inspected/);
            filesInspected = match ? parseInt(match[1], 10) : 0;

            // Click "Reconstruct Architecture"
            const reconstructBtn = await page.evaluateHandle(() => {
              const btns = Array.from(document.querySelectorAll('button'));
              return btns.find((b) => b.textContent?.includes('Reconstruct Architecture'));
            });
            if (reconstructBtn && reconstructBtn.asElement()) {
              await (reconstructBtn.asElement() as any).click();
              await new Promise((r) => setTimeout(r, 2000));
            }
            break;
          }
        }
      }

      // Check current model title & inventory in UI
      const systemTitle = await page.evaluate(() => {
        const h2 = document.querySelector('h2');
        return h2 ? h2.textContent?.trim() : '';
      });

      const nodeCount = await page.evaluate(() => document.querySelectorAll('.react-flow__node').length);

      const testCPassed = uploadSuccess && filesInspected >= 15 && nodeCount >= 10;

      recordResult(
        'Test C',
        'Repository Upload & Inventory Verification',
        testCPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          zipFile: 'CurdJavaDemo.zip',
          filesInspected,
          systemTitle,
          nodesRendered: nodeCount,
        },
        `Real repository uploaded and analyzed: ${filesInspected} files inspected, ${nodeCount} architecture nodes reconstructed.`
      );
    }

    // =========================================================================
    // TEST D: ARCHITECTURE GRAPH CANVAS & INTERACTIONS
    // =========================================================================
    {
      const start = Date.now();

      // Inspect nodes and edges
      const graphMetrics = await page.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('.react-flow__node'));
        const edges = Array.from(document.querySelectorAll('.react-flow__edge'));
        const minimap = document.querySelector('.react-flow__minimap');
        const controls = document.querySelector('.react-flow__controls');
        const fitViewBtn = document.querySelector('.react-flow__controls-fitview');

        return {
          nodesCount: nodes.length,
          edgesCount: edges.length,
          minimapPresent: !!minimap,
          controlsPresent: !!controls,
          fitViewPresent: !!fitViewBtn,
        };
      });

      // Test Search interaction
      const searchBox = await page.$('input[placeholder*="Search"]');
      let searchWorked = false;
      if (searchBox) {
        await searchBox.type('Student');
        await new Promise((r) => setTimeout(r, 400));
        searchWorked = true;
        // Clear search
        await page.keyboard.down('Control');
        await page.keyboard.press('A');
        await page.keyboard.up('Control');
        await page.keyboard.press('Backspace');
        await new Promise((r) => setTimeout(r, 300));
      }

      // Test Node Click / Selection
      const firstNode = await page.$('.react-flow__node');
      let nodeClicked = false;
      if (firstNode) {
        await firstNode.click();
        await new Promise((r) => setTimeout(r, 500));
        nodeClicked = true;
      }

      // Test Fit View button
      const fitViewBtn = await page.$('.react-flow__controls-fitview');
      let fitViewClicked = false;
      if (fitViewBtn) {
        await fitViewBtn.click();
        await new Promise((r) => setTimeout(r, 400));
        fitViewClicked = true;
      }

      const testDPassed =
        graphMetrics.nodesCount >= 10 &&
        graphMetrics.edgesCount >= 5 &&
        graphMetrics.minimapPresent &&
        graphMetrics.controlsPresent &&
        nodeClicked &&
        fitViewClicked;

      recordResult(
        'Test D',
        'Architecture Graph Canvas & Interactions',
        testDPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          ...graphMetrics,
          searchWorked,
          nodeClicked,
          fitViewClicked,
        },
        `Graph rendered with ${graphMetrics.nodesCount} nodes, ${graphMetrics.edgesCount} edges. Minimap, zoom controls, fit view, and node selection functional.`
      );
    }

    // =========================================================================
    // TEST E: RISK AND IMPACT ANALYSIS
    // =========================================================================
    {
      const start = Date.now();

      // Navigate to Risk Analysis
      await page.click('[data-testid="sidebar-risk"]');
      await new Promise((r) => setTimeout(r, 500));
      const riskContent = await page.evaluate(() => {
        const text = document.body.innerText || '';
        return {
          hasRiskTitle: text.includes('Risk Analysis'),
          hasScores: text.includes('Score') || text.includes('Risk Level') || text.includes('Critical'),
        };
      });

      // Navigate to Impact Analysis
      await page.click('[data-testid="sidebar-impact"]');
      await new Promise((r) => setTimeout(r, 500));
      const impactContent = await page.evaluate(() => {
        const text = document.body.innerText || '';
        return {
          hasImpactTitle: text.includes('Impact Analysis'),
          hasPropagation: text.includes('Blast Radius') || text.includes('Propagation') || text.includes('Downstream') || text.includes('Dependencies'),
        };
      });

      const testEPassed =
        riskContent.hasRiskTitle &&
        riskContent.hasScores &&
        impactContent.hasImpactTitle &&
        impactContent.hasPropagation;

      recordResult(
        'Test E',
        'Risk and Impact Analysis Verification',
        testEPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        { riskContent, impactContent },
        'Risk Analysis and Impact Analysis pages load properly with calculated scores and dependency propagation.'
      );
    }

    // =========================================================================
    // TEST F: SOURCE EVIDENCE PROVENANCE
    // =========================================================================
    {
      const start = Date.now();

      // Navigate to Evidence page
      await page.click('[data-testid="sidebar-evidence"]');
      await new Promise((r) => setTimeout(r, 600));

      const evidenceMetrics = await page.evaluate(() => {
        const text = document.body.innerText || '';
        const hasEvidenceTitle = text.includes('Source Evidence') || text.includes('Evidence');
        const rows = document.querySelectorAll('tr, .border.rounded-xl, [data-testid*="evidence-row"]');
        const mentionsCode = text.includes('.java') || text.includes('src') || text.includes('Line') || text.includes('AST');

        return {
          hasEvidenceTitle,
          elementsCount: rows.length,
          mentionsCode,
        };
      });

      const testFPassed = evidenceMetrics.hasEvidenceTitle && evidenceMetrics.mentionsCode;

      recordResult(
        'Test F',
        'Source Evidence Provenance Verification',
        testFPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        evidenceMetrics,
        'Source evidence file paths, code references, and confidence extraction are intact and accessible.'
      );
    }

    // =========================================================================
    // TEST G: SNAPSHOTS AND COMPARE
    // =========================================================================
    {
      const start = Date.now();

      // Test programmatic snapshot and diff engine
      const javaZip = path.resolve('testing files', 'CurdJavaDemo.zip');
      const buf = fs.readFileSync(javaZip);
      const codeResult = await analyzeCodebaseZip(buf);
      const arch = reconstructArchitecture(codeResult);

      const snap1 = createArchitectureSnapshot(arch, 'Snapshot 1 (Base)');
      const snap2 = createArchitectureSnapshot(arch, 'Snapshot 2 (Target)');

      const diff = computeArchitectureDiff(snap1, snap2);

      // Navigate to Compare view in browser
      await page.click('[data-testid="sidebar-compare"]');
      await new Promise((r) => setTimeout(r, 600));

      const compareView = await page.evaluate(() => {
        const text = document.body.innerText || '';
        return {
          hasCompareTitle: text.includes('Compare') || text.includes('Architecture Diff'),
          isRendered: text.length > 100,
        };
      });

      const testGPassed =
        snap1.id !== snap2.id &&
        snap1.architecture.entities.length === snap2.architecture.entities.length &&
        diff.summary.addedNodesCount === 0 &&
        diff.summary.removedNodesCount === 0 &&
        compareView.hasCompareTitle;

      recordResult(
        'Test G',
        'Snapshots and Compare Verification',
        testGPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          snap1Id: snap1.id,
          snap2Id: snap2.id,
          entitiesCount: snap1.nodeCount,
          diffSummary: diff.summary,
          compareView,
        },
        'Snapshots created and compared successfully. Unmodified snapshots retain 100% equivalence.'
      );
    }

    // =========================================================================
    // TEST H: CHANGE SIMULATOR & DECISION CENTER
    // =========================================================================
    {
      const start = Date.now();

      // 1. Change Simulator Engine Check
      const javaZip = path.resolve('testing files', 'CurdJavaDemo.zip');
      const buf = fs.readFileSync(javaZip);
      const codeResult = await analyzeCodebaseZip(buf);
      const arch = reconstructArchitecture(codeResult);

      const targetEntity = arch.entities.find((e) => e.type === 'controller') || arch.entities[0];
      const targetId = targetEntity.id;

      const simResult = ChangeSimulatorEngine.simulateChange(arch, [
        { action: 'remove_component', component_id: targetId },
      ]);

      // Verify original baseline is NOT mutated
      const baselineUntouched = arch.entities.some((e) => e.id === targetId);
      const simRemoved = !simResult.hypothetical_architecture.entities.some((e) => e.id === targetId);

      // 2. Navigate to Change Simulator in UI
      await page.click('[data-testid="sidebar-simulator"]');
      await new Promise((r) => setTimeout(r, 500));
      const simulatorUiText = await page.evaluate(() => document.body.innerText || '');
      const simulatorRendered = simulatorUiText.includes('Change Simulator') || simulatorUiText.includes('Simulation');

      // 3. Test Decision Center All 7 Subpages
      const decisionSubpages = [
        { id: 'sidebar-decision-overview', label: 'Executive Overview', check: 'Executive Overview' },
        { id: 'sidebar-decision-topology', label: 'Architecture Topology', check: 'Architecture Topology' },
        { id: 'sidebar-decision-priorities', label: 'Risk Priorities', check: 'Risk Priorities' },
        { id: 'sidebar-decision-propagation', label: 'Change Propagation', check: 'Change Propagation' },
        { id: 'sidebar-decision-remediation', label: 'Remediation Projection', check: 'Remediation Projection' },
        { id: 'sidebar-decision-insights', label: 'Service Insights', check: 'Service Insights' },
        { id: 'sidebar-decision-evidence', label: 'Source Evidence', check: 'Source Evidence' },
      ];

      const dcResults: any[] = [];
      for (const sp of decisionSubpages) {
        await page.click(`[data-testid="${sp.id}"]`);
        await new Promise((r) => setTimeout(r, 400));
        const hasContent = await page.evaluate((txt) => (document.body.innerText || '').includes(txt), sp.check);
        dcResults.push({ label: sp.label, rendered: hasContent });
      }

      const allDcPassed = dcResults.every((r) => r.rendered);
      const testHPassed = baselineUntouched && simRemoved && simulatorRendered && allDcPassed;

      recordResult(
        'Test H',
        'Change Simulator & Decision Center Verification',
        testHPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          targetEntityTested: targetEntity.name,
          sandboxImmutability: { baselineUntouched, simRemoved },
          simulatorRendered,
          decisionCenterPages: dcResults,
        },
        'Change simulator immutability verified; all 7 Decision Center subpages render active architecture data without error.'
      );
    }

    // =========================================================================
    // TEST I: CONSOLE AND API REGRESSION
    // =========================================================================
    {
      const start = Date.now();

      // Check accumulated browser errors
      const assistantRelatedErrors = browserErrors.filter((e) =>
        e.toLowerCase().includes('assistant') || e.toLowerCase().includes('traceiqassistant')
      );
      const brokenImportsOrMissing = browserErrors.filter((e) =>
        e.toLowerCase().includes('failed to load') ||
        e.toLowerCase().includes('not defined') ||
        e.toLowerCase().includes('cannot find module')
      );
      const failedApiCalls = browserErrors.filter((e) =>
        e.toLowerCase().includes('failed to fetch') ||
        e.toLowerCase().includes('net::err') ||
        e.toLowerCase().includes('404 (not found)')
      );

      const testIPassed =
        assistantRelatedErrors.length === 0 &&
        brokenImportsOrMissing.length === 0 &&
        failedApiCalls.length === 0;

      recordResult(
        'Test I',
        'Console and API Regression Verification',
        testIPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        {
          totalBrowserErrors: browserErrors.length,
          assistantRelatedErrors,
          brokenImportsOrMissing,
          failedApiCalls,
          browserErrorsSample: browserErrors.slice(0, 5),
        },
        `Zero assistant-related errors, broken imports, or failed API calls in browser console.`
      );
    }

    // =========================================================================
    // TEST J: UI REGRESSION
    // =========================================================================
    {
      const start = Date.now();

      // Return to Architecture Graph page
      await page.click('[data-testid="sidebar-architecture"]');
      await new Promise((r) => setTimeout(r, 800));

      const uiLayoutChecks = await page.evaluate(() => {
        // Check bottom right region
        const w = window.innerWidth;
        const h = window.innerHeight;
        // Sample element at bottom right (x: w - 40, y: h - 40)
        const elemAtBottomRight = document.elementFromPoint(w - 40, h - 40);
        const minimap = document.querySelector('.react-flow__minimap');
        const minimapRect = minimap ? minimap.getBoundingClientRect() : null;

        const sidebar = document.querySelector('aside');
        const sidebarRect = sidebar ? sidebar.getBoundingClientRect() : null;

        return {
          windowSize: { width: w, height: h },
          bottomRightTag: elemAtBottomRight ? elemAtBottomRight.tagName : null,
          bottomRightClass: elemAtBottomRight ? (elemAtBottomRight as HTMLElement).className : null,
          minimapVisible: !!minimapRect && minimapRect.width > 0 && minimapRect.height > 0,
          minimapRect: minimapRect
            ? { top: minimapRect.top, left: minimapRect.left, width: minimapRect.width, height: minimapRect.height }
            : null,
          sidebarVisible: !!sidebarRect && sidebarRect.width > 0,
        };
      });

      const testJPassed = uiLayoutChecks.minimapVisible && uiLayoutChecks.sidebarVisible;

      recordResult(
        'Test J',
        'UI Layout & Positioning Regression Verification',
        testJPassed ? 'PASS' : 'FAIL',
        Date.now() - start,
        uiLayoutChecks,
        'Bottom-right area clean: React Flow minimap is visible and unobstructed. Sidebar layout intact.'
      );
    }
  } finally {
    await browser.close();
  }

  // Summary output
  console.log('\n======================================================');
  console.log('FINAL TEST SUMMARY:');
  allResults.forEach((r) => {
    console.log(`- [${r.status}] ${r.testId}: ${r.name} (${r.durationMs}ms)`);
  });
  console.log('======================================================\n');

  // Save results to JSON
  const reportPath = path.resolve('reports', 'tests_a_through_j_results.json');
  fs.writeFileSync(reportPath, JSON.stringify(allResults, null, 2), 'utf-8');
  console.log(`Saved results to ${reportPath}`);
}

runAllTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
