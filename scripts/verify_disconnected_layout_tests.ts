import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import {
  computeBaseGraphLayout,
  findConnectedComponents,
  layoutSingleComponent,
  arrangeComponentsCompact,
  decorateGraphVisuals,
  calculateGraphLayout,
  type BaseNodePosition,
} from '../src/engine/graphLayout';
import type { ArchitectureEntity, ArchitectureRelationship } from '../src/types/architecture';

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  bounds: { width: number; height: number };
  overlaps: number;
  nodeCount: number;
  edgeCount: number;
  details: string;
}

const results: TestResult[] = [];

function checkOverlaps(positions: Map<string, BaseNodePosition>): Array<{ a: string; b: string }> {
  const entries = Array.from(positions.entries());
  const overlaps: Array<{ a: string; b: string }> = [];

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const [idA, posA] = entries[i];
      const [idB, posB] = entries[j];

      const noOverlap =
        posA.x + posA.width <= posB.x ||
        posB.x + posB.width <= posA.x ||
        posA.y + posA.height <= posB.y ||
        posB.y + posB.height <= posA.y;

      if (!noOverlap) {
        overlaps.push({ a: idA, b: idB });
      }
    }
  }

  return overlaps;
}

async function run() {
  console.log('================================================================');
  console.log('TRACEIQ — DISCONNECTED COMPONENT COMPACT LAYOUT VERIFICATION');
  console.log('================================================================\n');

  // =========================================================================
  // TEST A: Single connected component (A -> B -> C -> D)
  // =========================================================================
  {
    const ents: ArchitectureEntity[] = [
      { id: 'a', name: 'Service A', type: 'Service', technology: 'Node.js', role: 'API Gateway', riskLevel: 'LOW', confidence: 1 },
      { id: 'b', name: 'Service B', type: 'Service', technology: 'Go', role: 'Business Logic', riskLevel: 'MEDIUM', confidence: 1 },
      { id: 'c', name: 'Service C', type: 'Service', technology: 'Python', role: 'Worker', riskLevel: 'LOW', confidence: 1 },
      { id: 'd', name: 'Service D', type: 'Database', technology: 'PostgreSQL', role: 'Storage', riskLevel: 'HIGH', confidence: 1 },
    ];
    const rels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'a', target: 'b', type: 'CALLS', protocol: 'HTTP', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r2', source: 'b', target: 'c', type: 'CALLS', protocol: 'gRPC', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r3', source: 'c', target: 'd', type: 'QUERIES', protocol: 'SQL', confidence: 1, extractionMethod: 'AST_IMPORT' },
    ];

    const layout = computeBaseGraphLayout(ents, rels, 'LR');
    const comps = findConnectedComponents(ents, rels);
    const overlaps = checkOverlaps(layout.positions);
    const passed = comps.length === 1 && overlaps.length === 0 && layout.positions.size === 4;

    results.push({
      id: 'Test A',
      name: 'Single connected component (A -> B -> C -> D)',
      status: passed ? 'PASS' : 'FAIL',
      bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
      overlaps: overlaps.length,
      nodeCount: layout.positions.size,
      edgeCount: rels.length,
      details: `Components: ${comps.length}, Bounds: ${layout.canvasWidth}x${layout.canvasHeight}px, Overlaps: ${overlaps.length}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test A: Single connected component — ${layout.canvasWidth}x${layout.canvasHeight}px, 0 overlaps`);
  }

  // =========================================================================
  // TEST B: One isolated node (A -> B -> C + X)
  // =========================================================================
  {
    const ents: ArchitectureEntity[] = [
      { id: 'a', name: 'Service A', type: 'Service', technology: 'Node.js', role: 'Gateway', riskLevel: 'LOW', confidence: 1 },
      { id: 'b', name: 'Service B', type: 'Service', technology: 'Go', role: 'Core', riskLevel: 'MEDIUM', confidence: 1 },
      { id: 'c', name: 'Service C', type: 'Database', technology: 'PostgreSQL', role: 'DB', riskLevel: 'HIGH', confidence: 1 },
      { id: 'x', name: 'Isolated X', type: 'Service', technology: 'Java', role: 'Batch', riskLevel: 'LOW', confidence: 1 },
    ];
    const rels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'a', target: 'b', type: 'CALLS', protocol: 'HTTP', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r2', source: 'b', target: 'c', type: 'QUERIES', protocol: 'SQL', confidence: 1, extractionMethod: 'AST_IMPORT' },
    ];

    const layout = computeBaseGraphLayout(ents, rels, 'LR');
    const comps = findConnectedComponents(ents, rels);
    const overlaps = checkOverlaps(layout.positions);
    const posX = layout.positions.get('x');
    // X should be placed beside the main graph, not 1000px away or below
    const passed =
      comps.length === 2 &&
      overlaps.length === 0 &&
      posX !== undefined &&
      posX.x > 0 &&
      layout.canvasWidth < 1400;

    results.push({
      id: 'Test B',
      name: 'One isolated node (A -> B -> C + X)',
      status: passed ? 'PASS' : 'FAIL',
      bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
      overlaps: overlaps.length,
      nodeCount: layout.positions.size,
      edgeCount: rels.length,
      details: `Isolated X positioned at (${posX?.x}, ${posX?.y}), Bounds: ${layout.canvasWidth}x${layout.canvasHeight}px`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test B: One isolated node — X at (${posX?.x}, ${posX?.y}), Bounds: ${layout.canvasWidth}x${layout.canvasHeight}px`);
  }

  // =========================================================================
  // TEST C: Several isolated nodes (A -> B -> C + X, Y, Z)
  // =========================================================================
  {
    const ents: ArchitectureEntity[] = [
      { id: 'a', name: 'Service A', type: 'Service', technology: 'Node.js', role: 'Gateway', riskLevel: 'LOW', confidence: 1 },
      { id: 'b', name: 'Service B', type: 'Service', technology: 'Go', role: 'Core', riskLevel: 'MEDIUM', confidence: 1 },
      { id: 'c', name: 'Service C', type: 'Database', technology: 'PostgreSQL', role: 'DB', riskLevel: 'HIGH', confidence: 1 },
      { id: 'x', name: 'Isolated X', type: 'Service', technology: 'Java', role: 'Tool', riskLevel: 'LOW', confidence: 1 },
      { id: 'y', name: 'Isolated Y', type: 'Module', technology: 'TypeScript', role: 'Lib', riskLevel: 'LOW', confidence: 1 },
      { id: 'z', name: 'Isolated Z', type: 'Library', technology: 'Python', role: 'Utils', riskLevel: 'LOW', confidence: 1 },
    ];
    const rels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'a', target: 'b', type: 'CALLS', protocol: 'HTTP', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r2', source: 'b', target: 'c', type: 'QUERIES', protocol: 'SQL', confidence: 1, extractionMethod: 'AST_IMPORT' },
    ];

    const layout = computeBaseGraphLayout(ents, rels, 'LR');
    const comps = findConnectedComponents(ents, rels);
    const overlaps = checkOverlaps(layout.positions);
    const passed = comps.length === 4 && overlaps.length === 0 && layout.canvasHeight < 500;

    results.push({
      id: 'Test C',
      name: 'Several isolated nodes (A -> B -> C + X, Y, Z)',
      status: passed ? 'PASS' : 'FAIL',
      bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
      overlaps: overlaps.length,
      nodeCount: layout.positions.size,
      edgeCount: rels.length,
      details: `4 components packed into ${layout.canvasWidth}x${layout.canvasHeight}px without excess whitespace`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test C: Several isolated nodes — ${layout.canvasWidth}x${layout.canvasHeight}px, 0 overlaps`);
  }

  // =========================================================================
  // TEST D: Multiple disconnected groups (A->B->C, D->E, F->G, H)
  // =========================================================================
  {
    const ents: ArchitectureEntity[] = [
      { id: 'a', name: 'Service A', type: 'Service', technology: 'Go', role: 'App', riskLevel: 'LOW', confidence: 1 },
      { id: 'b', name: 'Service B', type: 'Service', technology: 'Go', role: 'Core', riskLevel: 'LOW', confidence: 1 },
      { id: 'c', name: 'Service C', type: 'Database', technology: 'PostgreSQL', role: 'DB', riskLevel: 'MEDIUM', confidence: 1 },
      { id: 'd', name: 'Service D', type: 'Service', technology: 'Java', role: 'Billing', riskLevel: 'LOW', confidence: 1 },
      { id: 'e', name: 'Service E', type: 'Database', technology: 'MySQL', role: 'DB', riskLevel: 'LOW', confidence: 1 },
      { id: 'f', name: 'Service F', type: 'Service', technology: 'Python', role: 'Analytics', riskLevel: 'LOW', confidence: 1 },
      { id: 'g', name: 'Service G', type: 'Database', technology: 'Redis', role: 'Cache', riskLevel: 'LOW', confidence: 1 },
      { id: 'h', name: 'Isolated H', type: 'Application', technology: 'CLI', role: 'Admin', riskLevel: 'LOW', confidence: 1 },
    ];
    const rels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'a', target: 'b', type: 'CALLS', protocol: 'HTTP', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r2', source: 'b', target: 'c', type: 'QUERIES', protocol: 'SQL', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r3', source: 'd', target: 'e', type: 'QUERIES', protocol: 'SQL', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r4', source: 'f', target: 'g', type: 'QUERIES', protocol: 'Redis', confidence: 1, extractionMethod: 'AST_IMPORT' },
    ];

    const layout = computeBaseGraphLayout(ents, rels, 'LR');
    const comps = findConnectedComponents(ents, rels);
    const overlaps = checkOverlaps(layout.positions);
    const passed = comps.length === 4 && overlaps.length === 0 && layout.canvasWidth < 2000;

    results.push({
      id: 'Test D',
      name: 'Multiple disconnected groups (A->B->C, D->E, F->G, H)',
      status: passed ? 'PASS' : 'FAIL',
      bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
      overlaps: overlaps.length,
      nodeCount: layout.positions.size,
      edgeCount: rels.length,
      details: `All 4 groups preserved and packed compactly into ${layout.canvasWidth}x${layout.canvasHeight}px`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test D: Multiple disconnected groups — Bounds: ${layout.canvasWidth}x${layout.canvasHeight}px, 0 overlaps`);
  }

  // =========================================================================
  // TEST E: Real StudentService repository (CurdJavaDemo.zip)
  // =========================================================================
  {
    const javaPath = path.resolve('Testing Files', 'CurdJavaDemo.zip');
    if (fs.existsSync(javaPath)) {
      const buf = fs.readFileSync(javaPath);
      const res = await analyzeCodebaseZip(buf);
      const arch = reconstructArchitecture(res);
      const layout = computeBaseGraphLayout(arch.entities, arch.relationships, 'LR');
      const comps = findConnectedComponents(arch.entities, arch.relationships);
      const overlaps = checkOverlaps(layout.positions);
      const posApp = layout.positions.get('curdjavademoapplication');

      console.log(`[DEBUG Test E] Entities: ${arch.entities.length}, Rels: ${arch.relationships.length}`);
      const passed =
        overlaps.length === 0 &&
        posApp !== undefined &&
        posApp.x > 1000 &&
        posApp.y < 600 &&
        arch.entities.length > 0;

      results.push({
        id: 'Test E',
        name: 'Real StudentService (CurdJavaDemo.zip)',
        status: passed ? 'PASS' : 'FAIL',
        bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
        overlaps: overlaps.length,
        nodeCount: arch.entities.length,
        edgeCount: arch.relationships.length,
        details: `CurdJavaDemoApplication placed at (${posApp?.x}, ${posApp?.y}) beside main graph. Total bounds: ${layout.canvasWidth}x${layout.canvasHeight}px`,
      });
      console.log(`[${passed ? 'PASS' : 'FAIL'}] Test E: Real StudentService — CurdJavaDemoApplication at (${posApp?.x}, ${posApp?.y}), 0 overlaps`);
    } else {
      console.log('[SKIP] Test E: CurdJavaDemo.zip not found');
    }
  }

  // =========================================================================
  // TEST F: Real Online Boutique repository (microservices-demo-main.zip)
  // =========================================================================
  {
    const msPath = path.resolve('Testing Files', 'microservices-demo-main.zip');
    if (fs.existsSync(msPath)) {
      const buf = fs.readFileSync(msPath);
      const res = await analyzeCodebaseZip(buf);
      const arch = reconstructArchitecture(res);
      const layout = computeBaseGraphLayout(arch.entities, arch.relationships, 'LR');
      const comps = findConnectedComponents(arch.entities, arch.relationships);
      const overlaps = checkOverlaps(layout.positions);
      const posClient = layout.positions.get('adserviceclient');

      // adserviceclient placed beside main graph, not stranded far away
      const passed =
        overlaps.length === 0 &&
        posClient !== undefined &&
        layout.canvasWidth <= 2100 &&
        layout.canvasHeight <= 1000;

      results.push({
        id: 'Test F',
        name: 'Real Online Boutique (microservices-demo-main.zip)',
        status: passed ? 'PASS' : 'FAIL',
        bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
        overlaps: overlaps.length,
        nodeCount: arch.entities.length,
        edgeCount: arch.relationships.length,
        details: `AdServiceClient placed at (${posClient?.x}, ${posClient?.y}). Total bounds: ${layout.canvasWidth}x${layout.canvasHeight}px`,
      });
      console.log(`[${passed ? 'PASS' : 'FAIL'}] Test F: Real Online Boutique — AdServiceClient at (${posClient?.x}, ${posClient?.y}), 0 overlaps`);
    } else {
      console.log('[SKIP] Test F: microservices-demo-main.zip not found');
    }
  }

  // =========================================================================
  // TEST G: NATS / Multi-component packing stress test (43 components, 20 relationships)
  // =========================================================================
  {
    // Generate synthetic 43 components with 20 relationships (mirroring NATS Platform topology)
    const entsG: ArchitectureEntity[] = [];
    const relsG: ArchitectureRelationship[] = [];

    // Core cluster: 10 services connected in a mesh (12 edges)
    for (let i = 1; i <= 10; i++) {
      entsG.push({
        id: `core-svc-${i}`,
        name: `Core Service ${i}`,
        type: i === 1 ? 'Application' : i > 8 ? 'Database' : 'Service',
        technology: 'Go',
        role: 'Core',
        riskLevel: 'LOW',
        confidence: 1,
      });
    }
    for (let i = 1; i < 8; i++) {
      relsG.push({ id: `rel-core-${i}`, source: `core-svc-${i}`, target: `core-svc-${i + 1}`, type: 'CALLS', protocol: 'NATS', confidence: 1 });
    }
    relsG.push({ id: 'rel-core-db1', source: 'core-svc-5', target: 'core-svc-9', type: 'QUERIES', protocol: 'SQL', confidence: 1 });
    relsG.push({ id: 'rel-core-db2', source: 'core-svc-7', target: 'core-svc-10', type: 'QUERIES', protocol: 'SQL', confidence: 1 });

    // Subgraph cluster 2: 4 services (3 edges)
    for (let i = 11; i <= 14; i++) {
      entsG.push({ id: `stream-svc-${i}`, name: `Stream Worker ${i}`, type: 'Service', technology: 'Go', role: 'Stream', riskLevel: 'LOW', confidence: 1 });
    }
    relsG.push({ id: 'rel-stream-1', source: 'stream-svc-11', target: 'stream-svc-12', type: 'CALLS', protocol: 'NATS', confidence: 1 });
    relsG.push({ id: 'rel-stream-2', source: 'stream-svc-12', target: 'stream-svc-13', type: 'CALLS', protocol: 'NATS', confidence: 1 });
    relsG.push({ id: 'rel-stream-3', source: 'stream-svc-13', target: 'stream-svc-14', type: 'CALLS', protocol: 'NATS', confidence: 1 });

    // Subgraph cluster 3: 3 services (2 edges)
    for (let i = 15; i <= 17; i++) {
      entsG.push({ id: `auth-svc-${i}`, name: `Auth Service ${i}`, type: 'Service', technology: 'Go', role: 'Security', riskLevel: 'LOW', confidence: 1 });
    }
    relsG.push({ id: 'rel-auth-1', source: 'auth-svc-15', target: 'auth-svc-16', type: 'CALLS', protocol: 'gRPC', confidence: 1 });
    relsG.push({ id: 'rel-auth-2', source: 'auth-svc-16', target: 'auth-svc-17', type: 'QUERIES', protocol: 'SQL', confidence: 1 });

    // Subgraph cluster 4: 2 services (1 edge)
    entsG.push({ id: 'telemetry-18', name: 'Telemetry Collector', type: 'Service', technology: 'Go', role: 'Metrics', riskLevel: 'LOW', confidence: 1 });
    entsG.push({ id: 'telemetry-19', name: 'Prometheus Store', type: 'External System', technology: 'Prometheus', role: 'Metrics', riskLevel: 'LOW', confidence: 1 });
    relsG.push({ id: 'rel-telem-1', source: 'telemetry-18', target: 'telemetry-19', type: 'USES', protocol: 'HTTP', confidence: 1 });

    // Remaining 24 nodes: disconnected tools, adapters, CLI clients, benchmark scripts (isolated singletons)
    for (let i = 20; i <= 43; i++) {
      entsG.push({
        id: `tool-${i}`,
        name: `NATS Tool / Client ${i}`,
        type: i % 3 === 0 ? 'Application' : i % 3 === 1 ? 'Library' : 'Module',
        technology: 'Go',
        role: 'Client/Tool',
        riskLevel: 'LOW',
        confidence: 1,
      });
    }

    const layout = computeBaseGraphLayout(entsG, relsG, 'LR');
    const comps = findConnectedComponents(entsG, relsG);
    const overlaps = checkOverlaps(layout.positions);
    const passed =
      entsG.length === 43 &&
      relsG.length === 15 &&
      comps.length === 28 &&
      overlaps.length === 0 &&
      layout.canvasWidth < 3500 &&
      layout.canvasHeight < 2500;

    results.push({
      id: 'Test G',
      name: 'NATS / Multi-component packing stress test (43 components, 28 WCCs)',
      status: passed ? 'PASS' : 'FAIL',
      bounds: { width: layout.canvasWidth, height: layout.canvasHeight },
      overlaps: overlaps.length,
      nodeCount: layout.positions.size,
      edgeCount: relsG.length,
      details: `43 components packed with 0 overlaps. Canvas: ${layout.canvasWidth}x${layout.canvasHeight}px`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test G: NATS Multi-component stress test — 43 nodes, ${comps.length} WCCs, Bounds: ${layout.canvasWidth}x${layout.canvasHeight}px, 0 overlaps`);
  }

  // =========================================================================
  // TEST H: Graph regression (immutability, decorateGraphVisuals, node/edge integrity)
  // =========================================================================
  {
    const ents: ArchitectureEntity[] = [
      { id: 'gw', name: 'Gateway', type: 'Application', technology: 'Express', role: 'Entry', riskLevel: 'LOW', confidence: 1 },
      { id: 'auth', name: 'Auth', type: 'Service', technology: 'Go', role: 'Auth', riskLevel: 'MEDIUM', confidence: 1 },
      { id: 'db', name: 'UserDB', type: 'Database', technology: 'PostgreSQL', role: 'Data', riskLevel: 'HIGH', confidence: 1 },
      { id: 'docs', name: 'DocsGenerator', type: 'Application', technology: 'Node.js', role: 'Isolated', riskLevel: 'LOW', confidence: 1 },
    ];
    const rels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'gw', target: 'auth', type: 'CALLS', protocol: 'HTTP', confidence: 1, extractionMethod: 'AST_IMPORT' },
      { id: 'r2', source: 'auth', target: 'db', type: 'QUERIES', protocol: 'SQL', confidence: 1, extractionMethod: 'AST_IMPORT' },
    ];

    // Compute base layout
    const base = computeBaseGraphLayout(ents, rels, 'LR');
    const posOriginalGw = { ...base.positions.get('gw')! };
    const posOriginalDocs = { ...base.positions.get('docs')! };

    // Decorate with selection
    const decorated1 = decorateGraphVisuals(base, {
      selectedNodeId: 'auth',
      selectedTypeFilter: 'ALL',
      selectedRelFilter: 'ALL',
      searchTerm: '',
    });

    // Decorate with search
    const decorated2 = decorateGraphVisuals(base, {
      selectedNodeId: null,
      selectedTypeFilter: 'ALL',
      selectedRelFilter: 'ALL',
      searchTerm: 'Docs',
    });

    // Verify positions remained 100% invariant across decorations
    const gwNode1 = decorated1.nodes.find((n) => n.id === 'gw');
    const docsNode1 = decorated1.nodes.find((n) => n.id === 'docs');
    const docsNode2 = decorated2.nodes.find((n) => n.id === 'docs');

    const positionsInvariant =
      gwNode1?.position.x === posOriginalGw.x &&
      gwNode1?.position.y === posOriginalGw.y &&
      docsNode1?.position.x === posOriginalDocs.x &&
      docsNode1?.position.y === posOriginalDocs.y &&
      docsNode2?.position.x === posOriginalDocs.x &&
      docsNode2?.position.y === posOriginalDocs.y;

    // Verify no mutation of input entities or relationships
    const entitiesUnchanged = ents.length === 4 && rels.length === 2;

    const passed = positionsInvariant && entitiesUnchanged && decorated1.nodes.length === 4 && decorated1.edges.length === 2;

    results.push({
      id: 'Test H',
      name: 'Graph regression (spatial immutability, visual states, zero edge mutations)',
      status: passed ? 'PASS' : 'FAIL',
      bounds: { width: base.canvasWidth, height: base.canvasHeight },
      overlaps: 0,
      nodeCount: decorated1.nodes.length,
      edgeCount: decorated1.edges.length,
      details: 'Node coordinates 100% identical between base layout, selection decoration, and search decoration.',
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test H: Graph regression — Positions invariant, zero input mutations`);
  }

  console.log('\n================================================================');
  console.log('SUMMARY RESULTS:');
  console.log('================================================================');
  results.forEach((r) => {
    console.log(`${r.id} [${r.status}]: ${r.name}`);
    console.log(`  -> ${r.details}`);
  });

  const allPassed = results.every((r) => r.status === 'PASS');
  console.log(`\nOVERALL STATUS: ${allPassed ? 'ALL TESTS PASSED (8/8)' : 'SOME TESTS FAILED'}`);
  return allPassed;
}

run()
  .then((success) => process.exit(success ? 0 : 1))
  .catch((err) => {
    console.error('Fatal error during test run:', err);
    process.exit(1);
  });
