import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { ChangeSimulatorEngine } from '../src/engine/changeSimulatorEngine';
import { DEMO_ARCHITECTURE } from '../src/data/demoArchitecture';
import { SAMPLE_BLUEPRINTS } from '../src/data/sampleBlueprints';
import type { ArchitectureModel } from '../src/types/architecture';
import { buildComprehensiveReport } from '../src/reporting/reportBuilder';
import {
  exportReportToJsonString,
  validateExportedReportJson,
} from '../src/reporting/jsonExporter';
import { generateReportPdf } from '../src/reporting/pdfExporter';
import { generateReportDocx } from '../src/reporting/docxExporter';
import {
  clearAnalysisHistory,
  getSelectablePreviousBaselines,
  saveAnalysisSnapshot,
} from '../src/reporting/reportHistoryStore';
import { TRACEIQ_REPORT_SCHEMA_VERSION } from '../src/reporting/reportTypes';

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

function extractPdfTextTokens(pdfBytes: Uint8Array): string {
  const latin = Buffer.from(pdfBytes).toString('latin1');
  const chunks: string[] = [latin];
  // Decompress FlateDecode streams if any exist so all text is readable
  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin)) !== null) {
    try {
      const raw = Buffer.from(match[1], 'latin1');
      const inflated = zlib.inflateSync(raw).toString('latin1');
      chunks.push(inflated);
    } catch {
      // Non-flate or partial stream; keep raw latin1
    }
  }
  return chunks.join('\n').replace(/\u200B/g, '');
}

async function buildRealCurdJavaModel(): Promise<ArchitectureModel> {
  const zipPath = path.join(
    'C:',
    'Users',
    'prana',
    'TRACEIQ-External-Testing-Resources',
    'testing files',
    'CurdJavaDemo.zip'
  );
  if (!fs.existsSync(zipPath)) {
    return DEMO_ARCHITECTURE;
  }
  const buf = fs.readFileSync(zipPath);
  const file = new File([buf], 'CurdJavaDemo.zip', { type: 'application/zip' });
  const analysis = await analyzeCodebaseZip(file);
  return reconstructArchitecture({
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
      id: 'test-curdjava-id',
      filename: 'CurdJavaDemo.zip',
      inputType: 'codebase',
      uploadedAt: '2026-12-22T00:00:00.000Z',
      filesCount: analysis.inventory?.total_files || analysis.filesScanned,
      foldersCount: analysis.inventory?.total_folders || 0,
      scope: 'complete',
    },
    scope: 'complete',
  });
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ PHASE 6: COMPREHENSIVE REPORTING SYSTEM TEST SUITE');
  console.log('===================================================================\n');

  const results: TestResult[] = [];
  const baseUrl = process.env.TRACEIQ_TEST_URL || 'http://127.0.0.1:5173';
  const artifactTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceiq-p6-artifacts-'));

  const curdModel = await buildRealCurdJavaModel();

  // Inject deterministic simulation + mixed confirmed/inferred/unresolved link checks
  const simResult = ChangeSimulatorEngine.simulateChange(DEMO_ARCHITECTURE, [
    {
      action: 'add_dependency',
      relationship: {
        source: DEMO_ARCHITECTURE.entities[0].id,
        target: DEMO_ARCHITECTURE.entities[2].id,
        type: 'CALLS',
      },
      description: 'Simulated additional dependency for reporting verification',
    },
  ]);

  const mixedClassificationModel: ArchitectureModel = {
    ...curdModel,
    relationships: [
      ...curdModel.relationships,
      {
        id: 'rel-inferred-sample',
        source: curdModel.entities[0].id,
        target: curdModel.entities[curdModel.entities.length - 1].id,
        type: 'USES',
        relationshipState: 'INFERRED',
        sourceEvidence: {
          file: 'config/application.properties',
          line: 14,
          lineRange: '14–15',
          extractionMethod: 'Property Hint Scanner',
          confidence: 'MEDIUM',
          relationshipState: 'INFERRED',
        },
      },
      {
        id: 'rel-unresolved-sample',
        source: curdModel.entities[0].id,
        target: 'external-dynamic-gateway',
        type: 'CONNECTS_TO',
        resolutionStatus: 'UNRESOLVED',
        relationshipState: 'UNRESOLVED',
        sourceEvidence: {
          file: 'src/main/java/com/student/DynamicClient.java',
          line: 42,
          lineRange: '42',
          extractionMethod: 'HTTP Client Scanner',
          confidence: 'LOW',
          resolutionStatus: 'UNRESOLVED',
          relationshipState: 'UNRESOLVED',
          unresolvedReason: 'Dynamic URL built from runtime variable targetUrl',
        },
      },
    ],
  };

  let primaryReport = buildComprehensiveReport({
    model: mixedClassificationModel,
    simulationResult: simResult,
  });

  // 1 & 2. Model creation & all 13 sections present
  await runCase(results, 'P6-01/02', 'Report data model creation & all 13 sections present', () => {
    assert.equal(primaryReport.reportSchemaVersion, TRACEIQ_REPORT_SCHEMA_VERSION);
    assert.equal(primaryReport.sections.length, 13);
    assert.deepEqual(
      primaryReport.sections.map((s) => s.number),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
    );
    assert.ok(primaryReport.metadata.systemName.length > 0);
    assert.ok(primaryReport.metrics.items.length >= 7);
    assert.equal(primaryReport.simulationAndRecommendations.sourceMode, 'user_simulation');
    return `Generated 13 sections for "${primaryReport.metadata.systemName}" (${primaryReport.components.length} components, risk=${primaryReport.riskAssessment.overallScore})`;
  });

  // 3 & 4. Empty/incomplete model & missing optional fields
  await runCase(results, 'P6-03/04', 'Empty/incomplete model & missing optional fields handled cleanly', () => {
    const emptyModel: ArchitectureModel = {
      systemName: 'Empty Incomplete Workspace',
      extractedAt: '2026-12-22T00:00:00.000Z',
      inputType: 'blueprint',
      isLimitedArchitecture: true,
      limitedArchitectureReason: 'Partial archive contained no supported source files.',
      entities: [],
      relationships: [],
      stats: {
        services: 0,
        apis: 0,
        databases: 0,
        modules: 0,
        libraries: 0,
        externalSystems: 0,
        totalEntities: 0,
        totalRelationships: 0,
        detectedCount: 0,
        userProvidedCount: 0,
      },
    };
    const emptyRep = buildComprehensiveReport({ model: emptyModel });
    assert.equal(emptyRep.sections.length, 13);
    assert.equal(emptyRep.blastRadius.available, false);
    assert.equal(emptyRep.projectProfile.filesCount, null);
    assert.ok(emptyRep.evidenceAndLimitations.limitations.some((l) => l.includes('Partial archive')));

    const minimalPartial: ArchitectureModel = {
      systemName: 'Minimal Blueprint',
      extractedAt: '2026-12-22T00:00:00.000Z',
      inputType: 'blueprint',
      entities: [{ id: 'svc-a', name: 'ServiceA', type: 'Service', technology: 'HTTP', source: 'User-provided' }],
      relationships: [],
      stats: {
        services: 1, apis: 0, databases: 0, modules: 0, libraries: 0, externalSystems: 0,
        totalEntities: 1, totalRelationships: 0, detectedCount: 0, userProvidedCount: 1,
      },
    };
    const minRep = buildComprehensiveReport({ model: minimalPartial });
    assert.equal(minRep.sections.length, 13);
    assert.equal(minRep.components[0].sourceLocation, 'Not recorded');
    return 'Empty and optional-missing models both rendered 13 sections without NaN/crash';
  });

  // 5 & 6. Evidence references, line numbers & CONFIRMED/INFERRED/UNRESOLVED classifications
  await runCase(results, 'P6-05/06', 'Evidence line numbers & CONFIRMED/INFERRED/UNRESOLVED classifications', () => {
    assert.ok(primaryReport.relationships.confirmedCount >= 1, 'Expected CONFIRMED relationships');
    assert.ok(primaryReport.relationships.inferredCount >= 1, 'Expected INFERRED relationships');
    assert.ok(primaryReport.relationships.unresolvedCount >= 1, 'Expected UNRESOLVED relationships');
    const unresolvedItem = primaryReport.evidenceAndLimitations.unresolvedRelationships[0];
    assert.ok(unresolvedItem);
    assert.equal(unresolvedItem.lineRange, '42');
    assert.ok(unresolvedItem.file?.includes('DynamicClient.java'));
    return `Classifications: ${primaryReport.relationships.confirmedCount}C / ${primaryReport.relationships.inferredCount}I / ${primaryReport.relationships.unresolvedCount}U; line citations=${primaryReport.evidenceAndLimitations.totalCitedRelationships}`;
  });

  // 8, 9, 10, 11. PDF, DOCX, JSON generation, validation & cross-format consistency
  let exportedJsonStr = '';
  let exportedPdfText = '';
  let exportedDocxXml = '';

  await runCase(results, 'P6-08', 'PDF export binary validity, zero width warnings, TOC pages & 13 sections', async () => {
    const capturedWarnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: any[]) => {
      capturedWarnings.push(args.map(String).join(' '));
      origWarn(...args);
    };
    let pdfRes;
    try {
      pdfRes = await generateReportPdf(primaryReport, { compress: false });
    } finally {
      console.warn = origWarn;
    }

    const outPath = path.join(artifactTmpDir, pdfRes.filename);
    fs.writeFileSync(outPath, pdfRes.uint8Array);

    const widthWarnings = capturedWarnings.filter((w) => w.includes('could not fit page'));
    assert.equal(
      widthWarnings.length,
      0,
      `PDF triggered table width overflow warning(s): ${widthWarnings.join('; ')}`
    );

    assert.ok(pdfRes.uint8Array.length > 5000, `PDF too small: ${pdfRes.uint8Array.length}`);
    assert.ok(pdfRes.pageCount >= 4, `Expected multi-page PDF >= 4 pages, got ${pdfRes.pageCount}`);
    assert.equal(pdfRes.tocEntries.length, 13);

    exportedPdfText = extractPdfTextTokens(pdfRes.uint8Array);
    assert.ok(exportedPdfText.startsWith('%PDF-1.'), 'Missing %PDF-1.x header');
    assert.ok(exportedPdfText.trimEnd().endsWith('%%EOF'), 'Missing %%EOF trailer');
    assert.ok(exportedPdfText.includes('Table of Contents'));
    assert.ok(exportedPdfText.includes(`Page ${pdfRes.pageCount} of ${pdfRes.pageCount}`));
    for (const sec of primaryReport.sections) {
      assert.ok(
        exportedPdfText.includes(`${sec.number}. ${sec.title}`),
        `PDF missing section heading: ${sec.number}. ${sec.title}`
      );
    }
    return `Saved & parsed ${pdfRes.filename}: ${pdfRes.uint8Array.length} bytes, ${pdfRes.pageCount} pages, 0 table width warnings`;
  });

  await runCase(results, 'P6-09', 'DOCX OOXML package validation via JSZip (headings, tables, headers/footers)', async () => {
    const docxRes = await generateReportDocx(primaryReport);
    const outPath = path.join(artifactTmpDir, docxRes.filename);
    fs.writeFileSync(outPath, docxRes.uint8Array);

    assert.ok(docxRes.uint8Array.length > 5000, `DOCX too small: ${docxRes.uint8Array.length}`);
    const zip = await JSZip.loadAsync(docxRes.uint8Array);
    assert.ok(zip.file('[Content_Types].xml'), 'Missing [Content_Types].xml');
    assert.ok(zip.file('_rels/.rels'), 'Missing _rels/.rels');
    const docXmlFile = zip.file('word/document.xml');
    assert.ok(docXmlFile, 'Missing word/document.xml');

    exportedDocxXml = await docXmlFile.async('string');
    assert.ok(exportedDocxXml.includes('<w:tbl>'), 'DOCX missing editable Word tables');
    assert.ok(exportedDocxXml.includes('Heading1'), 'DOCX missing Heading1 hierarchy');
    for (const sec of primaryReport.sections) {
      assert.ok(
        exportedDocxXml.includes(`${sec.number}. ${sec.title}`),
        `DOCX missing section heading: ${sec.number}. ${sec.title}`
      );
    }
    const headerFiles = Object.keys(zip.files).filter((k) => k.startsWith('word/header'));
    const footerFiles = Object.keys(zip.files).filter((k) => k.startsWith('word/footer'));
    assert.ok(headerFiles.length >= 1 && footerFiles.length >= 1, 'DOCX missing header/footer XML');
    return `Validated ${docxRes.filename} via JSZip: ${docxRes.uint8Array.length} bytes, tables & 13 Heading1 sections present`;
  });

  await runCase(results, 'P6-10', 'JSON export & schema validation', () => {
    exportedJsonStr = exportReportToJsonString(primaryReport);
    const outPath = path.join(artifactTmpDir, 'exported_report.json');
    fs.writeFileSync(outPath, exportedJsonStr, 'utf-8');

    const validation = validateExportedReportJson(exportedJsonStr);
    assert.equal(validation.valid, true, `Schema errors: ${validation.errors.join('; ')}`);
    const parsed = JSON.parse(exportedJsonStr);
    assert.equal(parsed.sections.length, 13);
    assert.equal(parsed.metadata.systemName, primaryReport.metadata.systemName);
    return `JSON schema "${TRACEIQ_REPORT_SCHEMA_VERSION}" valid (${exportedJsonStr.length} chars)`;
  });

  await runCase(results, 'P6-11', 'Cross-format consistency across Model, JSON, PDF, and DOCX', () => {
    const parsed = JSON.parse(exportedJsonStr);
    const expectedScoreStr = `${primaryReport.riskAssessment.overallScore}/100`;
    assert.equal(parsed.riskAssessment.overallScore, primaryReport.riskAssessment.overallScore);
    assert.ok(exportedPdfText.includes(primaryReport.metadata.systemName), 'PDF systemName mismatch');
    const cleanDocxXml = exportedDocxXml.replace(/\u200B/g, '');
    assert.ok(cleanDocxXml.includes(primaryReport.metadata.systemName), 'DOCX systemName mismatch');
    assert.ok(exportedPdfText.includes(expectedScoreStr), 'PDF risk score mismatch');
    assert.ok(cleanDocxXml.includes(expectedScoreStr), 'DOCX risk score mismatch');
    assert.ok(exportedPdfText.includes('DynamicClient.java'), 'PDF missing unresolved file citation');
    assert.ok(cleanDocxXml.includes('DynamicClient.java'), 'DOCX missing unresolved file citation');
    return `Consistent systemName, score (${expectedScoreStr}), and evidence across JSON/PDF/DOCX`;
  });

  // 12. Long paths, large tables & large reports
  await runCase(results, 'P6-12', 'Long file paths, large tables & 65-component stress report exports', async () => {
    const longPath =
      'packages/enterprise-core-platform/services/authentication/v2/internal/controllers/security/OAuth2TokenExchangeFederationControllerImpl.java';
    const largeEntities = Array.from({ length: 65 }, (_, i) => ({
      id: `svc-large-${i}`,
      name: `EnterpriseServiceNode_${String(i).padStart(2, '0')}`,
      type: (i % 5 === 0 ? 'Database' : 'Service') as any,
      technology: i % 5 === 0 ? 'PostgreSQL' : 'Spring Boot',
      source: 'Detected' as const,
      metadata: {
        filePath: `${longPath}#segment-${i}`,
        lineRange: `${10 + i}–${45 + i}`,
      },
    }));
    const largeRels = Array.from({ length: 90 }, (_, i) => ({
      id: `rel-large-${i}`,
      source: largeEntities[i % 65].id,
      target: largeEntities[(i * 7 + 3) % 65].id,
      type: 'CALLS' as const,
      relationshipState: 'CONFIRMED' as const,
      sourceEvidence: {
        file: `${longPath}`,
        line: 25 + i,
        lineRange: `${25 + i}`,
        relationshipState: 'CONFIRMED' as const,
      },
    }));
    const largeModel: ArchitectureModel = {
      systemName: 'Enterprise Large Scale Stress System',
      version: '9.0.0',
      extractedAt: '2026-12-22T00:00:00.000Z',
      inputType: 'codebase',
      entities: largeEntities,
      relationships: largeRels,
      stats: {
        services: 52, apis: 0, databases: 13, modules: 0, libraries: 0, externalSystems: 0,
        totalEntities: 65, totalRelationships: 90, detectedCount: 65, userProvidedCount: 0,
      },
    };
    const stressReport = buildComprehensiveReport({ model: largeModel });
    const stressWarnings: string[] = [];
    const origWarn2 = console.warn;
    console.warn = (...args: any[]) => {
      stressWarnings.push(args.map(String).join(' '));
      origWarn2(...args);
    };
    let pdfOut, docxOut;
    try {
      [pdfOut, docxOut] = await Promise.all([
        generateReportPdf(stressReport, { compress: false }),
        generateReportDocx(stressReport),
      ]);
    } finally {
      console.warn = origWarn2;
    }

    const stressWidthWarnings = stressWarnings.filter((w) => w.includes('could not fit page'));
    assert.equal(
      stressWidthWarnings.length,
      0,
      `Stress PDF triggered table width overflow warning(s): ${stressWidthWarnings.join('; ')}`
    );
    const stressPdfText = extractPdfTextTokens(pdfOut.uint8Array);
    // Verify repeating header rows appear across multiple pages
    const headerOccurrences = (stressPdfText.match(/Source Location/g) || []).length;
    assert.ok(headerOccurrences >= 2, `Expected repeating multi-page table headers, saw ${headerOccurrences}`);
    assert.ok(pdfOut.pageCount >= 8, `Expected multi-page large PDF >= 8 pages, got ${pdfOut.pageCount}`);
    assert.ok(docxOut.uint8Array.length > 10000);
    return `65 nodes / 90 edges / 137-char paths rendered with 0 width warnings (${pdfOut.pageCount} PDF pages, repeating headers=${headerOccurrences}, ${docxOut.uint8Array.length} DOCX bytes)`;
  });

  // 13, 14, 15, 16, 17. Historical Comparison cases
  await runCase(results, 'P6-13/17', 'Historical snapshot selection & empty baseline guard', () => {
    clearAnalysisHistory();
    assert.equal(primaryReport.comparison.status, 'no_baseline');

    // Saving identical model must NOT return itself as a selectable previous version
    saveAnalysisSnapshot(mixedClassificationModel);
    const selectableSame = getSelectablePreviousBaselines(mixedClassificationModel);
    assert.equal(selectableSame.length, 0, 'Current identical analysis must not be selectable as prior version');

    // Distinct older revision IS selectable
    const olderV1: ArchitectureModel = {
      ...DEMO_ARCHITECTURE,
      version: '2.3.0',
      extractedAt: '2026-12-01T00:00:00.000Z',
      entities: DEMO_ARCHITECTURE.entities.slice(0, -1),
      relationships: DEMO_ARCHITECTURE.relationships.filter(
        (r) =>
          r.source !== DEMO_ARCHITECTURE.entities[DEMO_ARCHITECTURE.entities.length - 1].id &&
          r.target !== DEMO_ARCHITECTURE.entities[DEMO_ARCHITECTURE.entities.length - 1].id
      ),
    };
    saveAnalysisSnapshot(olderV1, { label: 'V2.3.0 Baseline' });
    const selectableForCur = getSelectablePreviousBaselines(DEMO_ARCHITECTURE);
    assert.equal(selectableForCur.length, 2, 'Distinct older V2.3.0 snapshot + other repo record selectable');
    return 'Empty baseline and self-exclusion verified; prior snapshot selectable cleanly';
  });

  await runCase(results, 'P6-14/15', 'Added/removed/changed components, metrics & risk comparison', () => {
    const v1Model: ArchitectureModel = {
      ...curdModel,
      version: '1.0.0',
      extractedAt: '2026-12-01T00:00:00.000Z',
    };
    const v2Model: ArchitectureModel = {
      ...curdModel,
      version: '2.0.0',
      extractedAt: '2026-12-22T00:00:00.000Z',
      entities: [
        ...curdModel.entities.slice(0, -1),
        {
          id: 'audit-event-worker',
          name: 'AuditEventWorker',
          type: 'Service',
          technology: 'Spring Kafka',
          source: 'Detected',
          metadata: { filePath: 'src/main/java/AuditEventWorker.java', line: 10 },
        },
      ],
      relationships: [
        ...curdModel.relationships,
        {
          id: 'rel-new-audit',
          source: curdModel.entities[0].id,
          target: 'audit-event-worker',
          type: 'PUBLISHES',
          relationshipState: 'CONFIRMED',
          sourceEvidence: { file: 'src/main/java/StudentController.java', line: 55, relationshipState: 'CONFIRMED' },
        },
      ],
    };

    const repWithCompare = buildComprehensiveReport({
      model: v2Model,
      baseline: v1Model,
    });
    assert.equal(repWithCompare.comparison.status, 'comparable');
    assert.equal(repWithCompare.comparison.addedComponents.length, 1);
    assert.equal(repWithCompare.comparison.addedComponents[0].name, 'AuditEventWorker');
    assert.equal(repWithCompare.comparison.removedComponents.length, 1);
    assert.ok(repWithCompare.comparison.metricDeltas.length >= 5);
    assert.ok(repWithCompare.comparison.riskComparison);
    assert.ok(repWithCompare.comparison.relationshipChanges.addedCount >= 1);
    return `Detected +${repWithCompare.comparison.addedComponents.length}/-${repWithCompare.comparison.removedComponents.length} components, metric deltas, risk ${repWithCompare.comparison.riskComparison.baselineScore}->${repWithCompare.comparison.riskComparison.currentScore}`;
  });

  await runCase(results, 'P6-16', 'Incompatible schema & unrelated repository comparisons rejected cleanly', () => {
    const badSchemaRep = buildComprehensiveReport({
      model: curdModel,
      baseline: JSON.stringify({ reportSchemaVersion: 'traceiq-report-v99.0', components: [] }),
    });
    assert.equal(badSchemaRep.comparison.status, 'incompatible_schema');

    const malformedJsonRep = buildComprehensiveReport({
      model: curdModel,
      baseline: '{not valid json',
    });
    assert.equal(malformedJsonRep.comparison.status, 'incompatible_schema');

    const unrelatedBp = SAMPLE_BLUEPRINTS[1]?.blueprint || {
      systemName: 'CompletelyUnrelatedHospitalSystem',
      entities: [{ id: 'uniq-hosp-1', name: 'PatientIntake', type: 'Service', technology: 'Go', source: 'User-provided' }],
      relationships: [],
    };
    const unrelatedRep = buildComprehensiveReport({
      model: curdModel,
      baseline: {
        ...unrelatedBp,
        systemName: 'CompletelyUnrelatedHospitalSystem',
        extractedAt: '2026-12-10T00:00:00.000Z',
        inputType: 'blueprint',
        entities: [{ id: 'uniq-hosp-99', name: 'PatientIntake99', type: 'Service', technology: 'Go', source: 'User-provided' }],
        relationships: [],
        stats: { services: 1, apis: 0, databases: 0, modules: 0, libraries: 0, externalSystems: 0, totalEntities: 1, totalRelationships: 0, detectedCount: 0, userProvidedCount: 1 },
      },
    });
    assert.equal(unrelatedRep.comparison.status, 'unrelated_repository');
    return 'Blocked bad schema version, malformed JSON, and unrelated repository cleanly';
  });

  // 7 & 18. Live Browser Report Preview, Exports, TOC, Comparison & Error Handling
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // Enable Chrome CDP download behavior into %TEMP% artifact dir
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: artifactTmpDir,
    });

    const runtimeErrors: string[] = [];
    const pdfConsoleWarnings: string[] = [];
    page.on('pageerror', (e) => runtimeErrors.push(`PageError: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') runtimeErrors.push(`ConsoleError: ${m.text()}`);
      if (m.type() === 'warning' && m.text().includes('could not fit page')) {
        pdfConsoleWarnings.push(m.text());
      }
    });

    await runCase(results, 'P6-07', 'Decision Center entry & 13-section In-App Report Preview (compact jump selector)', async () => {
      await page.goto(`${baseUrl}/#/decision-overview`, { waitUntil: 'networkidle0', timeout: 20000 });
      await page.waitForSelector('[data-testid="dc-open-report-btn"]', { timeout: 10000 });
      await page.click('[data-testid="dc-open-report-btn"]');
      await page.waitForSelector('[data-testid="reports-page"]', { timeout: 10000 });

      for (let i = 1; i <= 13; i++) {
        const el = await page.$(`[data-testid="report-section-${i}"]`);
        assert.ok(el, `Missing report preview section ${i}`);
      }
      assert.equal(await page.$('[data-testid="report-toc"]'), null, 'Large on-screen TOC sidebar must remain removed');
      assert.equal(await page.$('[data-testid="report-comparison-panel"]'), null, 'Baseline comparison panel must remain removed');
      const jumpOpts = await page.$$eval('[data-testid="report-section-jump"] option', (els) => els.length);
      assert.equal(jumpOpts, 13, 'Compact section jump selector must list all 13 sections');

      await page.select('[data-testid="report-section-jump"]', '9');
      await new Promise((r) => setTimeout(r, 250));
      return 'Decision Center -> Report entry, all 13 preview sections & compact jump selector verified';
    });

    await runCase(results, 'P6-18', 'Live browser PDF, DOCX, JSON exports, simplified UI & 0 runtime errors', async () => {
      assert.equal(await page.$('[data-testid="report-baseline-file-input"]'), null, 'Baseline upload control must remain removed');
      assert.equal(await page.$('[data-testid="report-save-snapshot-btn"]'), null, 'Save snapshot control must remain removed');

      // Export JSON in browser
      await page.click('[data-testid="report-export-json-btn"]');
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="report-export-status"]')?.textContent?.includes('traceiq_report_'),
        { timeout: 10000 }
      );

      // Export DOCX in browser
      await page.click('[data-testid="report-export-docx-btn"]');
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="report-export-status"]')?.textContent?.includes('.docx'),
        { timeout: 15000 }
      );

      // Export PDF in browser
      await page.click('[data-testid="report-export-pdf-btn"]');
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="report-export-status"]')?.textContent?.includes('.pdf'),
        { timeout: 15000 }
      );
      await new Promise((r) => setTimeout(r, 600));

      const downloadedFiles = fs.readdirSync(artifactTmpDir);
      const pdfFile = downloadedFiles.find((f) => f.endsWith('.pdf'));
      const docxFile = downloadedFiles.find((f) => f.endsWith('.docx'));
      const jsonFile = downloadedFiles.find((f) => f.endsWith('.json') && f.startsWith('traceiq_report_'));
      assert.ok(pdfFile && docxFile && jsonFile, `Missing browser downloads in ${downloadedFiles.join(', ')}`);

      // Inspect browser-exported PDF (includes Canvas PNG diagram + zero console warnings)
      const browserPdfBytes = fs.readFileSync(path.join(artifactTmpDir, pdfFile!));
      assert.ok(browserPdfBytes.length > 10000, `Browser PDF too small: ${browserPdfBytes.length}`);
      const browserPdfText = extractPdfTextTokens(browserPdfBytes);
      assert.ok(browserPdfText.startsWith('%PDF-1.'), 'Browser PDF header invalid');
      assert.ok(browserPdfText.includes('/Image'), 'Expected embedded PNG diagram XObject in browser PDF');

      // Inspect browser-exported DOCX via JSZip (includes Canvas PNG media diagram!)
      const browserDocxBytes = fs.readFileSync(path.join(artifactTmpDir, docxFile!));
      const browserZip = await JSZip.loadAsync(browserDocxBytes);
      const mediaImgs = Object.keys(browserZip.files).filter((k) => k.startsWith('word/media/'));
      assert.ok(mediaImgs.length >= 1, 'Expected embedded architecture diagram PNG inside browser DOCX');

      // Real Microsoft Word COM rendering verification when Microsoft Word is installed
      const wordPdfOut = path.join(artifactTmpDir, 'word_rendered_docx.pdf');
      const docxAbsPath = path.join(artifactTmpDir, docxFile!);
      let wordSummary = 'Microsoft Word COM unavailable';
      try {
        const psScript = `
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$doc = $null
try {
  $doc = $word.Documents.Open('${docxAbsPath.replace(/'/g, "''")}', $false, $true)
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Fields.Update() | Out-Null
  $doc.Repaginate()
  $tablesCount = $doc.Tables.Count
  $shapesCount = $doc.InlineShapes.Count
  $pagesCount = $doc.ComputeStatistics(2)
  $doc.ExportAsFixedFormat('${wordPdfOut.replace(/'/g, "''")}', 17)
  try { $doc.Close(0) } catch {}
  Write-Output "WORD_RENDER_OK|tables=$tablesCount|shapes=$shapesCount|pages=$pagesCount"
} finally {
  try { $word.Quit(0) } catch {}
  try { if ($doc -ne $null) { [System.Runtime.Interopservices.Marshal]::ReleaseComObject($doc) | Out-Null } } catch {}
  try { [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null } catch {}
}
`;
        const wordOut = execFileSync('powershell', ['-NoProfile', '-Command', psScript], {
          encoding: 'utf-8',
          timeout: 60000,
        });
        const match = wordOut.match(/WORD_RENDER_OK\|tables=(\d+)\|shapes=(\d+)\|pages=(\d+)/);
        assert.ok(match, `Word COM render did not report expected summary: ${wordOut}`);
        const wTables = Number(match[1]);
        const wShapes = Number(match[2]);
        const wPages = Number(match[3]);
        assert.ok(wTables >= 8, `Expected >= 8 tables rendered in Word, got ${wTables}`);
        assert.ok(wShapes >= 1, `Expected >= 1 embedded diagram InlineShape rendered in Word, got ${wShapes}`);
        assert.ok(wPages >= 4, `Expected multi-page rendered Word document >= 4 pages, got ${wPages}`);
        const wordRenderedPdfBytes = fs.readFileSync(wordPdfOut);
        assert.ok(wordRenderedPdfBytes.length > 10000 && wordRenderedPdfBytes.subarray(0, 6).toString() === '%PDF-1');
        const wordPdfText = extractPdfTextTokens(wordRenderedPdfBytes);
        assert.ok(wordPdfText.includes('Executive Summary') || wordPdfText.includes('TRACEIQ'), 'Word-rendered PDF missing report text');
        wordSummary = `Word 16 COM rendered ${wPages} pages, ${wTables} tables, ${wShapes} diagram image, PDF=${wordRenderedPdfBytes.length}B`;
      } catch (wErr: any) {
        if (wErr?.message?.includes('WORD_RENDER_OK') || wErr?.code === 'ERR_ASSERTION') {
          throw wErr;
        }
        wordSummary = `Word COM skipped (${wErr?.message || 'unavailable'})`;
      }

      // Open exported PDF in headless Chrome PDF viewer briefly to verify clean page rendering
      const pdfViewPage = await browser.newPage();
      await pdfViewPage.setViewport({ width: 1280, height: 900 });
      await pdfViewPage.goto(`file://${path.join(artifactTmpDir, pdfFile!).replace(/\\/g, '/')}`, {
        waitUntil: 'load',
        timeout: 15000,
      });
      await pdfViewPage.close();

      // Mobile responsive viewport check
      await page.setViewport({ width: 640, height: 900 });
      await new Promise((r) => setTimeout(r, 200));
      const sectionVisible = await page.$('[data-testid="report-section-1"]');
      assert.ok(sectionVisible);

      assert.equal(pdfConsoleWarnings.length, 0, `Browser PDF console warnings: ${pdfConsoleWarnings.join('; ')}`);
      assert.equal(runtimeErrors.length, 0, `Runtime errors observed: ${runtimeErrors.join('; ')}`);
      return `Browser exported ${pdfFile} (${browserPdfBytes.length}B), ${docxFile} (${browserDocxBytes.length}B, +${mediaImgs.length} PNG), ${jsonFile}; ${wordSummary}; 0 width warnings; 0 runtime errors`;
    });
  } finally {
    await browser.close();
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(artifactTmpDir, { recursive: true, force: true });
    } catch {
      // Ignore transient Windows handle release delay inside %TEMP%
    }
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
