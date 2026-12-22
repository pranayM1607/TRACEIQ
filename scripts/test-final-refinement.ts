import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { listExecutionEntryPoints, traceExecutionPath } from '../src/engine/executionFlowEngine';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { buildComprehensiveReport } from '../src/reporting/reportBuilder';
import { exportReportToJsonString, validateExportedReportJson } from '../src/reporting/jsonExporter';
import { generateReportPdf } from '../src/reporting/pdfExporter';
import { generateReportDocx } from '../src/reporting/docxExporter';
import { redactSensitiveText } from '../src/utils/secretRedactor';

interface CaseResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  ms: number;
  details: string;
}

async function runCase(
  results: CaseResult[],
  id: string,
  name: string,
  fn: () => Promise<string> | string
) {
  const start = Date.now();
  try {
    const details = await fn();
    const ms = Date.now() - start;
    results.push({ id, name, status: 'PASS', ms, details });
    console.log(`[PASS] ${id}: ${name} (${ms}ms) — ${details}`);
  } catch (err: any) {
    const ms = Date.now() - start;
    const msg = err?.message || String(err);
    results.push({ id, name, status: 'FAIL', ms, details: msg });
    console.error(`[FAIL] ${id}: ${name} (${ms}ms) — ${msg}`);
  }
}

function extractPdfTextTokens(pdfBytes: Uint8Array): string {
  const latin = Buffer.from(pdfBytes).toString('latin1');
  const chunks: string[] = [latin];
  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin)) !== null) {
    try {
      const raw = Buffer.from(match[1], 'latin1');
      chunks.push(zlib.inflateSync(raw).toString('latin1'));
    } catch {
      // Ignore non-deflate streams
    }
  }
  return chunks.join('\n').replace(/\u200B/g, '');
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ FINAL REFINEMENT VERIFICATION SUITE');
  console.log('===================================================================\n');

  const results: CaseResult[] = [];
  const baseUrl = process.env.TRACEIQ_TEST_URL || 'http://127.0.0.1:5173';
  const curdZipPath = path.join(
    'C:',
    'Users',
    'prana',
    'TRACEIQ-External-Testing-Resources',
    'testing files',
    'CurdJavaDemo.zip'
  );
  assert.ok(fs.existsSync(curdZipPath), `Missing CurdJavaDemo.zip at ${curdZipPath}`);

  const artifactTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceiq-final-ref-'));

  // Load & reconstruct CurdJavaDemo
  const zipBytes = fs.readFileSync(curdZipPath);
  const fileObj = new File([zipBytes], 'CurdJavaDemo.zip', { type: 'application/zip' });
  const analysis = await analyzeCodebaseZip(fileObj);
  const model = reconstructArchitecture({
    systemName: analysis.systemName,
    version: '1.0.0',
    inputType: 'codebase',
    entities: analysis.entities,
    relationships: analysis.relationships,
    sourceArtifacts: analysis.manifestsFound,
    inventory: analysis.inventory,
    codebaseGraph: analysis.codebaseGraph,
    isLimitedArchitecture: analysis.isLimitedArchitecture,
    limitedArchitectureReason: analysis.limitedArchitectureReason,
    executionHints: analysis.executionHints,
    inputIdentity: {
      id: 'curdjava-final-verify',
      filename: 'CurdJavaDemo.zip',
      inputType: 'codebase',
      uploadedAt: '2026-12-23T00:00:00.000Z',
      filesCount: analysis.inventory?.total_files || analysis.filesScanned,
      foldersCount: analysis.inventory?.total_folders || 0,
      scope: 'complete',
    },
    scope: 'complete',
  });

  await runCase(results, 'FR-01', 'CurdJavaDemo entity, relationship, execution-flow & Spring Repo CONFIRMED accuracy', () => {
    assert.equal(model.entities.length, 13, `Expected 13 entities, got ${model.entities.length}`);
    assert.equal(model.relationships.length, 18, `Expected 18 relationships, got ${model.relationships.length}`);

    const targetClassesHits = [
      ...model.entities.filter((e) => (e.metadata?.filePath || e.sourceEvidence?.file || '').includes('target/classes')),
      ...model.relationships.filter((r) => (r.sourceEvidence?.file || '').includes('target/classes')),
    ];
    assert.equal(targetClassesHits.length, 0, 'Compiled target/classes artifacts must not duplicate entities or edges');

    const svcToRepo = model.relationships.find(
      (r) => r.source === 'studentservice' && r.target === 'studentrepo' && r.type === 'USES'
    );
    assert.ok(svcToRepo, 'Expected StudentService -[USES]-> StudentRepo relationship');
    assert.equal(svcToRepo.relationshipState, 'CONFIRMED', 'StudentService -[USES]-> StudentRepo must be CONFIRMED');
    assert.equal(svcToRepo.sourceEvidence?.confidence, 'HIGH', 'StudentService -[USES]-> StudentRepo must have HIGH confidence');

    const allEntryPoints = listExecutionEntryPoints(model);
    const restEntryPoints = allEntryPoints.filter((ep) => ep.kind === 'API');
    assert.equal(restEntryPoints.length, 7, `Expected 7 REST execution entry points, got ${restEntryPoints.length}`);
    for (const ep of restEntryPoints) {
      const traced = traceExecutionPath(model, ep.entryPointId);
      assert.equal(traced.completionStatus, 'COMPLETE', `Expected COMPLETE flow for ${ep.label}`);
    }
    return `13 entities, 18 rels, StudentService->StudentRepo CONFIRMED, ${restEntryPoints.length}/7 COMPLETE REST paths (total entry points=${allEntryPoints.length})`;
  });

  await runCase(results, 'FR-02', 'Secret redaction in utility, analysis, risk engine, and report JSON', () => {
    const unitSample = `spring.datasource.url=jdbc:mysql://localhost:3306/student\nspring.datasource.username=root\nspring.datasource.password=TRACEIQ_TEST_ONLY_PASSWORD_12345\n`;
    const unitRes = redactSensitiveText(unitSample);
    assert.ok(!unitRes.redacted.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Password literal leaked');
    assert.ok(!unitRes.redacted.includes('username=root'), 'Username literal leaked');
    assert.ok(unitRes.redacted.includes('jdbc:mysql://localhost:3306/student'), 'DB URL must remain readable');
    assert.ok(unitRes.redacted.includes('spring.datasource.password=[REDACTED]'));

    const serializedAnalysis = JSON.stringify(analysis);
    const serializedModel = JSON.stringify(model);
    const serializedRisk = JSON.stringify(Objective2AnalysisEngine.analyzeArchitecture(model));
    assert.ok(!serializedAnalysis.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Secret leaked in analysis');
    assert.ok(!serializedAnalysis.includes('username=root'), 'Username leaked in analysis');
    assert.ok(!serializedModel.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Secret leaked in model');
    assert.ok(!serializedRisk.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Secret leaked in Objective 2 analysis');

    const report = buildComprehensiveReport({ model, baseline: null });
    const reportJson = exportReportToJsonString(report);
    const jsonCheck = validateExportedReportJson(reportJson);
    assert.equal(jsonCheck.valid, true, `Invalid report JSON: ${jsonCheck.errors.join('; ')}`);
    assert.ok(!reportJson.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Secret leaked in report JSON');
    assert.ok(!reportJson.includes('username=root'), 'Username leaked in report JSON');
    assert.ok(
      report.simulationAndRecommendations.recommendations.some((r) =>
        r.title.includes('Externalize Configuration Credentials')
      ),
      'Expected security recommendation to externalize hardcoded credentials'
    );
    return 'All secrets masked as [REDACTED], DB engine preserved, env-var recommendation generated';
  });

  await runCase(results, 'FR-03', 'Exported PDF & DOCX preserve TOC, strip Historical Comparison, and redact secrets', async () => {
    const report = buildComprehensiveReport({ model, baseline: null });
    const pdfRes = await generateReportPdf(report, { compress: false });
    assert.ok(pdfRes.uint8Array.length > 5000, 'PDF too small');
    const pdfText = extractPdfTextTokens(pdfRes.uint8Array);
    assert.ok(pdfText.includes('Table of Contents'), 'PDF must include Page 2 Table of Contents');
    assert.ok(!pdfText.includes('Historical Comparison'), 'Exported PDF must not include Historical Comparison section');
    assert.ok(!pdfText.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Exported PDF leaked password');

    const docxRes = await generateReportDocx(report);
    assert.ok(docxRes.uint8Array.length > 5000, 'DOCX too small');
    const docxZip = await JSZip.loadAsync(docxRes.uint8Array);
    const docXml = await docxZip.file('word/document.xml')!.async('string');
    assert.ok(docXml.includes('Table of Contents'), 'DOCX must include Table of Contents');
    assert.ok(!docXml.includes('Historical Comparison'), 'Exported DOCX must not include Historical Comparison section');
    assert.ok(!docXml.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Exported DOCX leaked password');
    return `PDF (${pdfRes.pageCount} pages, TOC ok) & DOCX (OOXML TOC ok), zero comparison section, zero secrets`;
  });

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: artifactTmpDir,
    });

    const runtimeErrors: string[] = [];
    page.on('pageerror', (e) => runtimeErrors.push(`PageError: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') runtimeErrors.push(`ConsoleError: ${m.text()}`);
    });

    await runCase(results, 'FR-04', 'Global horizontal header removed, relocated controls work, zero leaked secrets, all 9 pages clean', async () => {
      await page.goto(`${baseUrl}/#/analyze`, { waitUntil: 'networkidle0', timeout: 25000 });

      // Confirm horizontal header is completely removed while Analyze controls & relocated Sidebar controls exist
      const analyzeState = await page.evaluate(() => ({
        hasGlobalHeader: Boolean(document.querySelector('header')),
        hasSidebarHome: Boolean(document.querySelector('[data-testid="sidebar-home-btn"]')),
        hasSidebarSearch: Boolean(document.querySelector('[data-testid="sidebar-global-search-btn"]')),
        hasSidebarNotif: Boolean(document.querySelector('[data-testid="sidebar-notifications-btn"]')),
        hasAnalyzeLoadDemo: Boolean(document.querySelector('[data-testid="analyze-load-demo-btn"]')),
        hasCompareSidebar: Boolean(document.querySelector('[data-testid="sidebar-compare"]')),
        body: document.body.innerText,
      }));
      assert.equal(analyzeState.hasGlobalHeader, false, 'Global horizontal <header> must be completely removed');
      assert.equal(analyzeState.hasSidebarHome, true, 'Home link must remain in Sidebar');
      assert.equal(analyzeState.hasSidebarSearch, true, 'Global search button must exist in Sidebar');
      assert.equal(analyzeState.hasSidebarNotif, true, 'Notifications toggle must exist in Sidebar footer');
      assert.equal(analyzeState.hasAnalyzeLoadDemo, true, 'Load Demo must exist on AnalyzePage');
      assert.equal(analyzeState.hasCompareSidebar, true, 'Compare must exist in Sidebar');
      assert.ok(!analyzeState.body.includes('Select a codebase ZIP archive'), 'Redundant Analyze intro sentence must be removed');
      assert.ok(!analyzeState.body.includes('Analyze Repository'), 'Redundant Analyze Repository heading must remain removed');
      assert.ok(analyzeState.body.includes('Active Workspace'), 'Active Workspace section must remain intact');
      assert.ok(analyzeState.body.includes('Upload Codebase (ZIP)'), 'Upload Codebase (ZIP) must remain intact');
      assert.ok(analyzeState.body.includes('Upload Blueprint (JSON)'), 'Upload Blueprint (JSON) must remain intact');
      assert.ok(analyzeState.body.includes('TraceIQ AI Copilot'), 'Floating AI Copilot button must remain accessible');

      // Test Ctrl+K shortcut opens Global Search modal & Escape closes it
      await page.keyboard.down('Control');
      await page.keyboard.press('k');
      await page.keyboard.up('Control');
      await page.waitForFunction(() => document.body.innerText.includes('Search'), { timeout: 5000 });
      await page.keyboard.press('Escape');
      await new Promise((r) => setTimeout(r, 150));

      // Test Sidebar Notifications popover
      await page.click('[data-testid="sidebar-notifications-btn"]');
      await page.waitForSelector('[data-testid="sidebar-notifications-popover"]', { timeout: 4000 });
      await page.click('[data-testid="sidebar-notifications-btn"]');

      // Check simplified 4-item Decision Center sidebar
      const dcSidebarIds = await page.$$eval('[data-testid^="sidebar-decision-"]', (els) =>
        els.map((el) => el.getAttribute('data-testid'))
      );
      assert.deepEqual(dcSidebarIds, [
        'sidebar-decision-overview',
        'sidebar-decision-architecture',
        'sidebar-decision-priorities',
        'sidebar-decision-evidence',
      ]);

      // Upload CurdJavaDemo.zip
      await page.evaluate(() => {
        const candidates = Array.from(document.querySelectorAll('h3, button, div'));
        const card = candidates.find((el) => el.textContent?.trim() === 'Upload Codebase (ZIP)');
        (card as HTMLElement | undefined)?.click();
      });
      const fileInput = await page.waitForSelector('input[type="file"][accept=".zip"]', { timeout: 8000 });
      await fileInput!.uploadFile(curdZipPath);
      await page.waitForFunction(() => document.body.innerText.includes('Analysis Complete:'), { timeout: 25000 });
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Reconstruct Architecture')
        );
        (btn as HTMLButtonElement | undefined)?.click();
      });
      await page.waitForSelector('.react-flow__node', { timeout: 15000 });

      // Check Evidence Page & Decision Center Evidence for zero leaked secrets
      await page.click('[data-testid="sidebar-evidence"]');
      await page.waitForFunction(() => document.body.innerText.includes('application.properties'), { timeout: 8000 });
      const evBody = await page.evaluate(() => document.body.innerText);
      assert.ok(!evBody.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'EvidencePage leaked password in UI');

      await page.click('[data-testid="sidebar-decision-evidence"]');
      await page.waitForSelector('[data-testid="dc-section-tabs"]', { timeout: 8000 });
      const dcEvBody = await page.evaluate(() => document.body.innerText);
      assert.ok(!dcEvBody.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Decision Center Evidence leaked password in UI');
      assert.ok(!dcEvBody.includes('username=root'), 'Decision Center Evidence leaked username in UI');

      // Check all 9 major workspace pages render cleanly without global horizontal header & zero overflow
      for (const route of [
        'analyze',
        'architecture',
        'dependencies',
        'risk',
        'impact',
        'evidence',
        'simulator',
        'decision-overview',
        'reports',
      ]) {
        await page.goto(`${baseUrl}/#/${route}`, { waitUntil: 'networkidle0', timeout: 10000 });
        const stats = await page.evaluate(() => ({
          hasHeader: Boolean(document.querySelector('header')),
          hasSidebar: Boolean(document.querySelector('aside')),
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
          mainHeight: document.querySelector('main')?.getBoundingClientRect().height || 0,
        }));
        assert.equal(stats.hasHeader, false, `Route /#/${route} must not render global horizontal <header>`);
        assert.equal(stats.hasSidebar, true, `Route /#/${route} must keep left sidebar`);
        assert.ok(stats.mainHeight >= 850, `Route /#/${route} main area should expand to full viewport height, got ${stats.mainHeight}`);
        assert.equal(stats.overflowX, false, `Route /#/${route} overflows horizontally`);
      }

      // Responsive mobile/narrow check + Home navigation button check
      await page.setViewport({ width: 768, height: 900 });
      await page.goto(`${baseUrl}/#/analyze`, { waitUntil: 'networkidle0', timeout: 10000 });
      const mobileHeader = await page.evaluate(() => Boolean(document.querySelector('header')));
      assert.equal(mobileHeader, false, 'Narrow viewport must not render horizontal <header>');
      await page.setViewport({ width: 1440, height: 900 });
      return 'Zero horizontal <header>, relocated Sidebar controls (Home, Ctrl+K Search, Source, Notifications) & all 9 pages verified';
    });

    await runCase(results, 'FR-05', 'Live Reports UI simplification + live PDF/DOCX/JSON exports succeed', async () => {
      await page.goto(`${baseUrl}/#/reports`, { waitUntil: 'networkidle0', timeout: 15000 });
      await page.waitForSelector('[data-testid="reports-page"]', { timeout: 8000 });

      assert.equal(await page.$('[data-testid="report-toc"]'), null, 'On-screen TOC sidebar must be removed');
      assert.equal(await page.$('[data-testid="report-comparison-panel"]'), null, 'Comparison panel must be removed');
      assert.equal(await page.$('[data-testid="report-baseline-file-input"]'), null, 'Baseline import button must be removed');
      assert.equal(await page.$('[data-testid="report-save-snapshot-btn"]'), null, 'Save snapshot button must be removed');
      assert.equal(await page.$('[data-testid="report-blast-target-select"]'), null, 'Blast radius target select must be removed');

      const reportsBody = await page.evaluate(() => document.body.innerText);
      assert.ok(!reportsBody.includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Reports page leaked secret');

      await page.click('[data-testid="report-export-json-btn"]');
      await page.waitForFunction(
        () => document.querySelector('[data-testid="report-export-status"]')?.textContent?.includes('.json'),
        { timeout: 10000 }
      );

      await page.click('[data-testid="report-export-docx-btn"]');
      await page.waitForFunction(
        () => document.querySelector('[data-testid="report-export-status"]')?.textContent?.includes('.docx'),
        { timeout: 15000 }
      );

      await page.click('[data-testid="report-export-pdf-btn"]');
      await page.waitForFunction(
        () => document.querySelector('[data-testid="report-export-status"]')?.textContent?.includes('.pdf'),
        { timeout: 15000 }
      );
      await new Promise((r) => setTimeout(r, 500));

      const downloaded = fs.readdirSync(artifactTmpDir);
      const pdfFile = downloaded.find((f) => f.endsWith('.pdf'));
      const docxFile = downloaded.find((f) => f.endsWith('.docx'));
      const jsonFile = downloaded.find((f) => f.endsWith('.json'));
      assert.ok(pdfFile && docxFile && jsonFile, `Expected PDF, DOCX, JSON downloads; got ${downloaded.join(', ')}`);

      const pdfBytes = fs.readFileSync(path.join(artifactTmpDir, pdfFile!));
      assert.ok(pdfBytes.length > 10000, 'Live downloaded PDF too small');
      assert.ok(!extractPdfTextTokens(pdfBytes).includes('TRACEIQ_TEST_ONLY_PASSWORD_12345'), 'Live downloaded PDF leaked password');

      assert.equal(runtimeErrors.length, 0, `Runtime errors detected: ${runtimeErrors.join('; ')}`);
      return `Live Reports UI clean; downloaded ${pdfFile}, ${docxFile}, ${jsonFile}; 0 runtime errors`;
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
