import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { analyzeCodebaseZip, analyzeCodebaseFiles } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { parseMavenPom, parseJavaSource, analyzeJavaMavenCodebase } from '../src/engine/javaMavenAnalyzer';

interface BaselineTestCase {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  expected: string;
  actual: string;
  evidence: any;
}

interface ArchiveBaseline {
  archiveName: string;
  sizeBytes: number;
  inventoryFilesCount: number;
  entitiesCount: number;
  entitiesByType: Record<string, number>;
  relationshipsCount: number;
  relationshipsByType: Record<string, number>;
  durationMs: number;
}

async function runPhase1Baseline() {
  console.log('===================================================================');
  console.log('TRACEIQ ARCHITECTURE RECONSTRUCTION — PHASE 1 AUDIT & BASELINE');
  console.log('===================================================================\n');

  const testCases: BaselineTestCase[] = [];

  // =========================================================================
  // TEST 1A — Complete repository inventory
  // =========================================================================
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file('src/main/java/com/example/App.java', 'package com.example; public class App {}');
    zip.file('README.md', '# Documentation for App\nApp -> Service');
    zip.file('tests/AppTest.java', 'public class AppTest {}');
    zip.file('config/application.yml', 'server:\n  port: 8080');
    zip.file('requirements.txt', 'requests==2.28.0');
    zip.file('images/architecture.png', new Uint8Array([137, 80, 78, 71]));

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf as any);
    const dur = Date.now() - start;

    const totalFiles = res.inventory?.total_files ?? 0;
    const filesInInv = (res.inventory?.files ?? []).map((f) => f.path);
    const hasAll6 = [
      'src/main/java/com/example/App.java',
      'README.md',
      'tests/AppTest.java',
      'config/application.yml',
      'requirements.txt',
      'images/architecture.png',
    ].every((p) => filesInInv.includes(p));

    // Verify non-source files are NOT turned into architecture entities
    const fakeEntities = res.entities.filter((e) =>
      ['readme', 'architecture', 'application', 'requests'].includes(e.name.toLowerCase())
    );

    const passed = totalFiles === 6 && hasAll6 && fakeEntities.length === 0;

    testCases.push({
      testId: 'TEST-1A',
      name: 'Complete repository inventory retention',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: '6 files retained in inventory (100%), no fake architecture entities from docs/images',
      actual: `Retained: ${totalFiles}/6 files, fake entities: ${fakeEntities.length}`,
      evidence: { inventoryFiles: filesInInv, entities: res.entities.map((e) => `${e.name} (${e.type})`) },
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TEST-1A: Complete repository inventory retention (${dur}ms)`);
  }

  // =========================================================================
  // TEST 1B — Simple dependency
  // =========================================================================
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'src/main/java/com/example/A.java',
      `package com.example;
import com.example.B;
public class A {
    private B b;
    public void run() {
        b.execute();
    }
}`
    );
    zip.file(
      'src/main/java/com/example/B.java',
      `package com.example;
public class B {
    public void execute() {}
}`
    );

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf as any);
    const dur = Date.now() - start;

    const rel = res.relationships.find(
      (r) => (r.source === 'a' || r.source === 'a-service') && (r.target === 'b' || r.target === 'b-service')
    );

    const passed = !!rel && !!rel.sourceEvidence?.file && (rel.type === 'CALLS' || rel.type === 'REFERENCES_TYPE' || rel.type === 'USES');

    testCases.push({
      testId: 'TEST-1B',
      name: 'Simple dependency resolution with source evidence',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'A -> B dependency extracted with concrete source evidence file and line',
      actual: rel ? `Extracted: ${rel.source} -[${rel.type}]-> ${rel.target} (${rel.sourceEvidence?.file}:L${rel.sourceEvidence?.line})` : 'No relationship found',
      evidence: rel ? { ...rel.sourceEvidence, type: rel.type } : null,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TEST-1B: Simple dependency resolution (${dur}ms)`);
  }

  // =========================================================================
  // TEST 1C — Unresolved reference (Negative test)
  // =========================================================================
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'src/main/java/com/example/A.java',
      `package com.example;
public class A {
    private UnknownService service;
    public void doWork() {
        // Just variable declaration, UnknownService does not exist in project
    }
}`
    );

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf as any);
    const dur = Date.now() - start;

    // Must NOT create an entity or high-confidence edge to UnknownService
    const hasUnknownEntity = res.entities.some((e) => e.name.toLowerCase().includes('unknown'));
    const hasUnknownEdge = res.relationships.some(
      (r) => r.target.toLowerCase().includes('unknown') && r.confidence === 'HIGH'
    );

    const passed = !hasUnknownEntity && !hasUnknownEdge;

    testCases.push({
      testId: 'TEST-1C',
      name: 'Unresolved reference does not fabricate entity or high-confidence edge',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'No imaginary UnknownService entity or high-confidence edge created',
      actual: `Fake entity created: ${hasUnknownEntity}, Fake edge created: ${hasUnknownEdge}`,
      evidence: { entities: res.entities.map((e) => e.name), relationships: res.relationships },
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TEST-1C: Unresolved reference (${dur}ms)`);
  }

  // =========================================================================
  // TEST 1D — Repeatability
  // =========================================================================
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'src/main/java/com/example/A.java',
      `package com.example;
import com.example.B;
public class A {
    private B b;
    public void run() { b.execute(); }
}`
    );
    zip.file(
      'src/main/java/com/example/B.java',
      `package com.example;
public class B {
    public void execute() {}
}`
    );

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const run1 = await analyzeCodebaseZip(buf as any);
    const run2 = await analyzeCodebaseZip(buf as any);
    const dur = Date.now() - start;

    const entitiesMatch =
      run1.entities.length === run2.entities.length &&
      run1.entities.every((e, i) => e.id === run2.entities[i].id && e.name === run2.entities[i].name);

    const relsMatch =
      run1.relationships.length === run2.relationships.length &&
      run1.relationships.every(
        (r, i) => r.id === run2.relationships[i].id && r.source === run2.relationships[i].source && r.target === run2.relationships[i].target
      );

    const passed = entitiesMatch && relsMatch;

    testCases.push({
      testId: 'TEST-1D',
      name: 'Repeatability across consecutive analyses',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Identical entities, IDs, relationships, and evidence on repeated execution',
      actual: `Entities match: ${entitiesMatch}, Relationships match: ${relsMatch}`,
      evidence: { run1Entities: run1.entities.length, run2Entities: run2.entities.length },
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TEST-1D: Repeatability (${dur}ms)`);
  }

  // =========================================================================
  // REAL ARCHIVES BASELINE SCAN
  // =========================================================================
  console.log('\n--- Scanning Real Testing Repositories for Baseline ---');
  const archives = [
    'CurdJavaDemo.zip',
    'AI-Customer-Feedback-Analyzer-main.zip',
    'nodejs_microservice-master.zip',
    'microservices-demo-main.zip',
    'Test2-main.zip',
    'startupsense-main.zip',
  ];

  const archiveBaselines: ArchiveBaseline[] = [];
  const testFilesDir = path.resolve(process.cwd(), 'testing files');

  for (const arc of archives) {
    const fullPath = path.join(testFilesDir, arc);
    if (!fs.existsSync(fullPath)) {
      console.log(`[SKIP] Archive not found: ${arc}`);
      continue;
    }

    const tStart = Date.now();
    const stat = fs.statSync(fullPath);
    const buf = fs.readFileSync(fullPath);
    const res = await analyzeCodebaseZip(buf as any);
    const dur = Date.now() - tStart;

    const entTypes: Record<string, number> = {};
    for (const e of res.entities) {
      entTypes[e.type] = (entTypes[e.type] || 0) + 1;
    }

    const relTypes: Record<string, number> = {};
    for (const r of res.relationships) {
      relTypes[r.type] = (relTypes[r.type] || 0) + 1;
    }

    const base: ArchiveBaseline = {
      archiveName: arc,
      sizeBytes: stat.size,
      inventoryFilesCount: res.inventory?.total_files ?? res.filesScanned,
      entitiesCount: res.entities.length,
      entitiesByType: entTypes,
      relationshipsCount: res.relationships.length,
      relationshipsByType: relTypes,
      durationMs: dur,
    };
    archiveBaselines.push(base);

    console.log(`[ARCHIVE OK] ${arc} (${(stat.size / 1024).toFixed(1)} KB) in ${dur}ms:`);
    console.log(`  Files: ${base.inventoryFilesCount} | Entities: ${base.entitiesCount} | Relationships: ${base.relationshipsCount}`);
  }

  // Save Baseline JSON
  const baselineJson = {
    generatedAt: new Date().toISOString(),
    engine: 'TraceIQ Architecture Reconstruction Engine (Baseline Audit)',
    supportedLanguages: ['Java', 'Python', 'TypeScript', 'JavaScript', 'Go', 'Dart', 'C#', 'Rust', 'PHP', 'Ruby', 'C/C++'],
    supportedRelationshipTypes: [
      'CALLS', 'USES', 'CONNECTS_TO', 'IMPORTS', 'CONTAINS', 'EXPOSES', 'QUERIES',
      'LOADS', 'WRITES', 'REFERENCES_TYPE', 'CONSTRUCTS', 'EXTENDS', 'IMPLEMENTS',
      'DEPENDS_ON_MODULE', 'EXPOSES_ROUTE', 'QUERIES_DATABASE'
    ],
    phase1Tests: testCases,
    archiveBaselines,
  };

  const jsonOut = path.resolve(process.cwd(), 'reports/reconstruction-baseline-tests.json');
  fs.writeFileSync(jsonOut, JSON.stringify(baselineJson, null, 2), 'utf-8');
  console.log(`\nBaseline tests written to: ${jsonOut}`);
}

runPhase1Baseline().catch((err) => {
  console.error('Fatal Phase 1 error:', err);
  process.exit(1);
});
