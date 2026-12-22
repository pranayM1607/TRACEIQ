import * as fs from 'fs';
import * as path from 'path';

interface TestCaseResult {
  id: string;
  name: string;
  component: string;
  labelVerifiedOrRemoved: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  details?: string;
}

const results: TestCaseResult[] = [];

function runTest(
  id: string,
  name: string,
  component: string,
  labelVerifiedOrRemoved: string,
  fn: () => void
) {
  const start = performance.now();
  try {
    fn();
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    results.push({
      id,
      name,
      component,
      labelVerifiedOrRemoved,
      status: 'PASS',
      durationMs,
    });
    console.log(`[PASS] ${id}: ${name} (${durationMs}ms)`);
  } catch (err: any) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    results.push({
      id,
      name,
      component,
      labelVerifiedOrRemoved,
      status: 'FAIL',
      durationMs,
      details: err?.message || String(err),
    });
    console.error(`[FAIL] ${id}: ${name} - ${err?.message}`);
  }
}

const ROOT = process.cwd();

// UI-01: Sidebar Brand & Header
runTest(
  'UI-01',
  'Sidebar brand removes PRO badge and keeps clean TRACEIQ title',
  'src/components/layout/Sidebar.tsx',
  'PRO badge removed; clean TRACEIQ & Architecture Intelligence retained',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/layout/Sidebar.tsx'), 'utf-8');
    if (content.includes('>PRO</span>')) {
      throw new Error('Found PRO badge in Sidebar.tsx');
    }
    if (!content.includes('TRACEIQ') || !content.includes('Architecture Intelligence')) {
      throw new Error('Missing TRACEIQ or Architecture Intelligence in Sidebar.tsx');
    }
    if (content.includes('TraceIQ v1.2')) {
      throw new Error('Found TraceIQ v1.2 in Sidebar.tsx footer');
    }
  }
);

// UI-02: TopHeader Source State Pill & Upload Subtitle
runTest(
  'UI-02',
  'TopHeader removes version tag from Source State pill and simplifies upload subtitle',
  'src/components/layout/TopHeader.tsx',
  '| v{version} removed; upload subtitle simplified',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/layout/TopHeader.tsx'), 'utf-8');
    if (content.includes('| v{version}')) {
      throw new Error('Found | v{version} in TopHeader.tsx');
    }
    if (!content.includes('Analyze repository files and structure')) {
      throw new Error('Missing professional upload dropdown subtitle');
    }
  }
);

// UI-03: Index.html Title
runTest(
  'UI-03',
  'Document title removes academic Objective 1 suffix',
  'index.html',
  '(Objective 1) removed from <title>',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    if (content.includes('(Objective 1)')) {
      throw new Error('Found (Objective 1) in index.html');
    }
    if (!content.includes('<title>TraceIQ — Architecture Intelligence</title>')) {
      throw new Error('Incorrect document title in index.html');
    }
  }
);

// UI-04: Architecture Page Header & Subtitle
runTest(
  'UI-04',
  'Architecture page removes version badge and Level 2 semantic model terminology',
  'src/components/pages/ArchitecturePage.tsx',
  'v{model.version} badge and Level 2 semantic architecture model subtitle removed',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/ArchitecturePage.tsx'), 'utf-8');
    if (content.includes('Level 2 semantic architecture model')) {
      throw new Error('Found Level 2 semantic architecture model in ArchitecturePage.tsx');
    }
    if (content.includes('v{model.version || \'1.0.0\'}')) {
      throw new Error('Found version badge in ArchitecturePage.tsx');
    }
    if (!content.includes('Software architecture overview')) {
      throw new Error('Missing professional subtitle in ArchitecturePage.tsx');
    }
  }
);

// UI-05: Risk Analysis Page Header & Badge
runTest(
  'UI-05',
  'Risk Analysis page removes Objective 2 badge and streamlines title',
  'src/components/pages/RiskAnalysisPage.tsx',
  'Objective 2 badge removed; title streamlined to Architectural Risk Analysis',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/RiskAnalysisPage.tsx'), 'utf-8');
    if (content.includes('>Objective 2</span>')) {
      throw new Error('Found Objective 2 badge in RiskAnalysisPage.tsx');
    }
    if (!content.includes('Architectural Risk Analysis')) {
      throw new Error('Missing Architectural Risk Analysis title in RiskAnalysisPage.tsx');
    }
  }
);

// UI-06: Impact Analysis Page Header & Badge
runTest(
  'UI-06',
  'Impact Analysis page removes Objective 2 badge and streamlines title',
  'src/components/pages/ImpactAnalysisPage.tsx',
  'Objective 2 badge removed; title streamlined to Impact Analysis',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/ImpactAnalysisPage.tsx'), 'utf-8');
    if (content.includes('>Objective 2</span>')) {
      throw new Error('Found Objective 2 badge in ImpactAnalysisPage.tsx');
    }
    if (!content.includes('<h1 className="text-base font-bold text-slate-900 tracking-tight">\n                Impact Analysis\n              </h1>') &&
        !content.includes('Impact Analysis\n              </h1>')) {
      throw new Error('Missing Impact Analysis title in ImpactAnalysisPage.tsx');
    }
  }
);

// UI-07: Change Simulator Page Header & Assessment
runTest(
  'UI-07',
  'Change Simulator removes Objective 3 badge and internal assessment phrasing',
  'src/components/pages/ChangeSimulatorPage.tsx',
  'Objective 3 badge and Objective 3 evaluated phrasing removed',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/ChangeSimulatorPage.tsx'), 'utf-8');
    if (content.includes('>Objective 3</span>')) {
      throw new Error('Found Objective 3 badge in ChangeSimulatorPage.tsx');
    }
    if (content.includes('Objective 3 evaluated in-memory impact')) {
      throw new Error('Found Objective 3 evaluated in-memory impact in ChangeSimulatorPage.tsx');
    }
    if (!content.includes('Simulated in-memory impact across core architectural dimensions')) {
      throw new Error('Missing professional simulation statement in ChangeSimulatorPage.tsx');
    }
  }
);

// UI-08: Repository Inventory Page Header & Footer
runTest(
  'UI-08',
  'Repository Inventory page removes Level 1 terminology from title and footer',
  'src/components/pages/RepositoryInventoryPage.tsx',
  'Level 1 removed from title, subtitle, and footer',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/RepositoryInventoryPage.tsx'), 'utf-8');
    if (content.includes('Complete Level 1 inventory')) {
      throw new Error('Found Complete Level 1 inventory in RepositoryInventoryPage.tsx');
    }
    if (content.includes('Level 1 Complete Inventory')) {
      throw new Error('Found Level 1 Complete Inventory in RepositoryInventoryPage.tsx');
    }
    if (!content.includes('Complete Repository Inventory')) {
      throw new Error('Missing Complete Repository Inventory in footer of RepositoryInventoryPage.tsx');
    }
  }
);

// UI-09: Evidence Page Footer & Header
runTest(
  'UI-09',
  'Evidence page removes Objective 1 Ground Truth from footer and streamlines catalog header',
  'src/components/pages/EvidencePage.tsx',
  'Objective 1 Ground Truth replaced with Verified Source Evidence',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/EvidencePage.tsx'), 'utf-8');
    if (content.includes('Objective 1 Ground Truth')) {
      throw new Error('Found Objective 1 Ground Truth in EvidencePage.tsx');
    }
    if (!content.includes('Verified Source Evidence')) {
      throw new Error('Missing Verified Source Evidence in EvidencePage.tsx');
    }
  }
);

// UI-10: Reports Page Header & Retention Section
runTest(
  'UI-10',
  'Reports page removes Objective 1 labels, version tags, and Level 1 section header',
  'src/components/pages/ReportsPage.tsx',
  'Objective 1 and Level 1 removed from report header, retention section, and footer',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/pages/ReportsPage.tsx'), 'utf-8');
    if (content.includes('Objective 1 Ground Truth')) {
      throw new Error('Found Objective 1 Ground Truth in ReportsPage.tsx');
    }
    if (content.includes('4. Level 1 Repository Retention Verification')) {
      throw new Error('Found Level 1 section title in ReportsPage.tsx');
    }
    if (content.includes('(Objective 1)')) {
      throw new Error('Found (Objective 1) in ReportsPage.tsx footer');
    }
    if (!content.includes('Generated automatically by TraceIQ Architecture Intelligence')) {
      throw new Error('Missing professional footer in ReportsPage.tsx');
    }
  }
);

// UI-11: Compare View Structural Risk & Inventory Diff
runTest(
  'UI-11',
  'DirectCompareView replaces Objective 2 Risk with Structural Risk and removes Level 1 labels',
  'src/components/compare/DirectCompareView.tsx',
  'Objective 2 Risk and Level 1 replaced with Structural Risk and clean inventory diff',
  () => {
    const content = fs.readFileSync(path.join(ROOT, 'src/components/compare/DirectCompareView.tsx'), 'utf-8');
    if (content.includes('Objective 2 Risk:')) {
      throw new Error('Found Objective 2 Risk: in DirectCompareView.tsx');
    }
    if (content.includes('Level 1 Repository Inventory Diff')) {
      throw new Error('Found Level 1 Repository Inventory Diff in DirectCompareView.tsx');
    }
    if (content.includes('STRUCTURAL RISK POSTURE (OBJECTIVE 2 DETERMINISTIC)')) {
      throw new Error('Found OBJECTIVE 2 DETERMINISTIC in DirectCompareView.tsx banner');
    }
  }
);

// UI-12: Workspace Card & Ingestion Modals
runTest(
  'UI-12',
  'Workspace Card & Modals remove version badges, Level 1, and Primary Review Demo',
  'src/components/workspace/CurrentWorkspaceCard.tsx & modals',
  'v{model.version}, Level 1, and Primary Review Demo removed',
  () => {
    const cardContent = fs.readFileSync(path.join(ROOT, 'src/components/workspace/CurrentWorkspaceCard.tsx'), 'utf-8');
    if (cardContent.includes('v{model.version}')) {
      throw new Error('Found v{model.version} in CurrentWorkspaceCard.tsx');
    }
    if (cardContent.includes('Complete Ingestion (100% Files Preserved)')) {
      throw new Error('Found verbose label in CurrentWorkspaceCard.tsx');
    }

    const modalContent = fs.readFileSync(path.join(ROOT, 'src/components/inventory/CodebaseInventoryModal.tsx'), 'utf-8');
    if (modalContent.includes('Codebase Inventory (Level 1)')) {
      throw new Error('Found Level 1 in CodebaseInventoryModal.tsx header');
    }
    if (modalContent.includes('In Level 2, they remain cleanly distinguished')) {
      throw new Error('Found Level 2 in CodebaseInventoryModal.tsx');
    }
    if (modalContent.includes('Level 1 Verification Complete')) {
      throw new Error('Found Level 1 Verification Complete in CodebaseInventoryModal.tsx footer');
    }

    const scenarioContent = fs.readFileSync(path.join(ROOT, 'src/components/input/ScenarioSwitcherModal.tsx'), 'utf-8');
    if (scenarioContent.includes('Primary Review Demo')) {
      throw new Error('Found Primary Review Demo in ScenarioSwitcherModal.tsx');
    }
  }
);

const outReport = {
  timestamp: new Date().toISOString(),
  testSuite: 'TRACEIQ Professional UI Cleanup Test Suite',
  totalTests: results.length,
  passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length,
  results,
};

fs.writeFileSync(
  path.join(ROOT, 'reports/professional-ui-cleanup-tests.json'),
  JSON.stringify(outReport, null, 2),
  'utf-8'
);

console.log('\n================================================================');
console.log(`SUMMARY: ${outReport.passed}/${outReport.totalTests} TESTS PASSED`);
console.log('Results written to reports/professional-ui-cleanup-tests.json');
console.log('================================================================');

if (outReport.failed > 0) {
  process.exit(1);
}
