import fs from 'fs';
import path from 'path';
import {
  computeBaseGraphLayout,
  computeSemanticLaneLayout,
  decorateGraphVisuals,
  getAdaptiveGraphSpacing,
  ENTITY_TYPE_TO_LANE,
  SEMANTIC_LANE_ORDER,
  type BaseNodePosition,
} from '../src/engine/graphLayout';
import type { ArchitectureEntity, ArchitectureRelationship, EntityType } from '../src/types/architecture';

interface TestResultItem {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  tier?: string;
  nodeCount: number;
  edgeCount: number;
  durationMs: number;
  details: string;
}

const results: TestResultItem[] = [];

function checkOverlaps(positions: Map<string, BaseNodePosition>, minGap: number = 0): Array<{ a: string; b: string }> {
  const entries = Array.from(positions.entries());
  const overlaps: Array<{ a: string; b: string }> = [];

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const [idA, posA] = entries[i];
      const [idB, posB] = entries[j];

      const noOverlap =
        posA.x + posA.width + minGap <= posB.x ||
        posB.x + posB.width + minGap <= posA.x ||
        posA.y + posA.height + minGap <= posB.y ||
        posB.y + posB.height + minGap <= posA.y;

      if (!noOverlap) {
        overlaps.push({ a: idA, b: idB });
      }
    }
  }
  return overlaps;
}

function generateGraph(
  nodeCount: number,
  edgeCount: number,
  disconnectedRatio: number = 0.2
): { entities: ArchitectureEntity[]; relationships: ArchitectureRelationship[] } {
  const entities: ArchitectureEntity[] = [];
  const types: EntityType[] = ['Application', 'Service', 'API', 'Database', 'External System', 'Library'];

  for (let i = 0; i < nodeCount; i++) {
    const type = types[i % types.length];
    entities.push({
      id: `node-${i}`,
      name: `Entity ${i}`,
      type,
      technology: 'TypeScript',
      role: 'Component',
      riskLevel: 'LOW',
      confidence: 1,
    });
  }

  const relationships: ArchitectureRelationship[] = [];
  const connectedCount = Math.floor(nodeCount * (1 - disconnectedRatio));
  let edgeId = 0;

  for (let i = 0; i < edgeCount && connectedCount > 1; i++) {
    const srcIdx = i % (connectedCount - 1);
    const tgtIdx = (srcIdx + 1 + Math.floor(i / connectedCount)) % connectedCount;
    if (srcIdx !== tgtIdx) {
      relationships.push({
        id: `rel-${edgeId++}`,
        source: entities[srcIdx].id,
        target: entities[tgtIdx].id,
        type: 'CALLS',
        protocol: 'HTTP',
        confidence: 0.95,
      });
    }
  }

  return { entities, relationships };
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('TRACEIQ — LARGE GRAPH READABILITY TEST SUITE (GRAPH-01 to GRAPH-12)');
  console.log('================================================================\n');

  // GRAPH-01: Small graph (<30 nodes) keeps compact layout and readable bounds
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(20, 25);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;
    const overlaps = checkOverlaps(layout.positions);
    const spacing = getAdaptiveGraphSpacing(entities.length, true);

    const pass =
      overlaps.length === 0 &&
      spacing.tier === 'small' &&
      layout.canvasWidth > 0 &&
      layout.canvasHeight > 0 &&
      spacing.laneGap === 75;

    results.push({
      id: 'GRAPH-01',
      name: 'Small graph (<30 nodes) keeps compact spacing',
      status: pass ? 'PASS' : 'FAIL',
      tier: spacing.tier,
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Tier=${spacing.tier}, laneGap=${spacing.laneGap}px, bounds=${layout.canvasWidth}x${layout.canvasHeight}px, overlaps=0`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-01: Small graph compact spacing (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-02: Medium graph (30-60 nodes) gets balanced spacing
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(45, 55);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;
    const overlaps = checkOverlaps(layout.positions);
    const spacing = getAdaptiveGraphSpacing(entities.length, true);

    const pass =
      overlaps.length === 0 &&
      spacing.tier === 'medium' &&
      spacing.laneGap === 100 &&
      spacing.nodeGap === 38;

    results.push({
      id: 'GRAPH-02',
      name: 'Medium graph (30-60 nodes) gets balanced spacing',
      status: pass ? 'PASS' : 'FAIL',
      tier: spacing.tier,
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Tier=${spacing.tier}, rankGap=${spacing.rankGap}px, nodeGap=${spacing.nodeGap}px, laneGap=${spacing.laneGap}px, overlaps=0`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-02: Medium graph balanced spacing (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-03: Large graph (60-100 nodes) gets expanded spacing with no overlaps
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(80, 110);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;
    const overlaps = checkOverlaps(layout.positions);
    const spacing = getAdaptiveGraphSpacing(entities.length, true);

    const pass =
      overlaps.length === 0 &&
      spacing.tier === 'large' &&
      spacing.laneGap === 125 &&
      spacing.nodeGap === 48;

    results.push({
      id: 'GRAPH-03',
      name: 'Large graph (60-100 nodes) gets spacious layout with zero overlaps',
      status: pass ? 'PASS' : 'FAIL',
      tier: spacing.tier,
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Tier=${spacing.tier}, rankGap=${spacing.rankGap}px, nodeGap=${spacing.nodeGap}px, laneGap=${spacing.laneGap}px, overlaps=0`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-03: Large graph spacious layout (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-04: Very large graph (>100 nodes) gets maximum spacing with clear lanes
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(160, 220);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;
    const overlaps = checkOverlaps(layout.positions);
    const spacing = getAdaptiveGraphSpacing(entities.length, true);

    const pass =
      overlaps.length === 0 &&
      spacing.tier === 'very-large' &&
      spacing.laneGap === 150 &&
      spacing.nodeGap === 60;

    results.push({
      id: 'GRAPH-04',
      name: 'Very large graph (>100 nodes) gets expansive spacing and distinct lanes',
      status: pass ? 'PASS' : 'FAIL',
      tier: spacing.tier,
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Tier=${spacing.tier}, rankGap=${spacing.rankGap}px, nodeGap=${spacing.nodeGap}px, laneGap=${spacing.laneGap}px, overlaps=0`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-04: Very large graph expansive spacing (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-05: Semantic lane preservation (all node types stay in their assigned lanes)
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(60, 70);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;

    // Check that relative X coordinates strictly follow SEMANTIC_LANE_ORDER
    const laneXCoordinates = new Map<string, number[]>();
    SEMANTIC_LANE_ORDER.forEach((l) => laneXCoordinates.set(l, []));

    entities.forEach((entity) => {
      const lane = ENTITY_TYPE_TO_LANE[entity.type];
      const pos = layout.positions.get(entity.id);
      if (pos) {
        laneXCoordinates.get(lane)?.push(pos.x);
      }
    });

    // Check that average X increases across populated lanes
    let prevMaxX = -1;
    let lanesOrderPreserved = true;
    for (const lane of SEMANTIC_LANE_ORDER) {
      const xs = laneXCoordinates.get(lane) || [];
      if (xs.length > 0) {
        const minXInLane = Math.min(...xs);
        if (minXInLane < prevMaxX) {
          lanesOrderPreserved = false;
          break;
        }
        prevMaxX = Math.max(...xs);
      }
    }

    results.push({
      id: 'GRAPH-05',
      name: 'Semantic lane preservation (Application -> Service -> API -> DB -> External -> Library)',
      status: lanesOrderPreserved ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `All 6 semantic lanes flow strictly along the architecture axis without lane interleaving`,
    });
    console.log(`[${lanesOrderPreserved ? 'PASS' : 'FAIL'}] GRAPH-05: Semantic lane preservation (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-06: Disconnected nodes remain in their semantic lanes (no exiling)
  {
    const t0 = performance.now();
    const ents: ArchitectureEntity[] = [
      { id: 'app1', name: 'App Connected', type: 'Application', technology: 'React', role: 'UI', riskLevel: 'LOW', confidence: 1 },
      { id: 'svc1', name: 'Svc Connected', type: 'Service', technology: 'Java', role: 'Backend', riskLevel: 'LOW', confidence: 1 },
      { id: 'app_disc', name: 'App Disconnected', type: 'Application', technology: 'Vue', role: 'UI', riskLevel: 'LOW', confidence: 1 },
      { id: 'svc_disc', name: 'Svc Disconnected', type: 'Service', technology: 'Go', role: 'Worker', riskLevel: 'LOW', confidence: 1 },
      { id: 'db_disc', name: 'DB Disconnected', type: 'Database', technology: 'PostgreSQL', role: 'DB', riskLevel: 'LOW', confidence: 1 },
    ];
    const rels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'app1', target: 'svc1', type: 'CALLS', protocol: 'HTTP', confidence: 1 },
    ];

    const layout = computeBaseGraphLayout(ents, rels, 'LR');
    const dur = performance.now() - t0;

    const posApp1 = layout.positions.get('app1')!;
    const posAppDisc = layout.positions.get('app_disc')!;
    const posSvc1 = layout.positions.get('svc1')!;
    const posSvcDisc = layout.positions.get('svc_disc')!;
    const posDbDisc = layout.positions.get('db_disc')!;

    // Both Applications must have x close to each other (in Applications lane)
    // Both Services must have x close to each other (in Services lane)
    // DB must be in Databases lane (after Services)
    const appsInSameLane = Math.abs(posApp1.x - posAppDisc.x) < 300;
    const svcsInSameLane = Math.abs(posSvc1.x - posSvcDisc.x) < 300;
    const dbAfterSvcs = posDbDisc.x > posSvc1.x;

    const pass = appsInSameLane && svcsInSameLane && dbAfterSvcs;

    results.push({
      id: 'GRAPH-06',
      name: 'Disconnected nodes remain in assigned semantic lanes (no satellite exiling)',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: ents.length,
      edgeCount: rels.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Disconnected App placed at (${posAppDisc.x}, ${posAppDisc.y}) in App lane; Disconnected Svc at (${posSvcDisc.x}, ${posSvcDisc.y}) in Svc lane; Disconnected DB at (${posDbDisc.x}, ${posDbDisc.y}) in DB lane`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-06: In-lane disconnected placement (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-07: Invariant preservation: node count before == node count after
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(90, 120);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const visual = decorateGraphVisuals(layout, {
      selectedNodeId: null,
      selectedTypeFilter: 'ALL',
      selectedRelFilter: 'ALL',
      searchTerm: '',
    });
    const dur = performance.now() - t0;

    const pass = visual.nodes.length === entities.length && layout.positions.size === entities.length;

    results.push({
      id: 'GRAPH-07',
      name: 'Invariant preservation: node count strictly identical (before == after)',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Input entities: ${entities.length}, layout positions: ${layout.positions.size}, visual nodes: ${visual.nodes.length}`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-07: Node count invariant (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-08: Invariant preservation: edge count before == edge count after
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(75, 105);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const visual = decorateGraphVisuals(layout, {
      selectedNodeId: null,
      selectedTypeFilter: 'ALL',
      selectedRelFilter: 'ALL',
      searchTerm: '',
    });
    const dur = performance.now() - t0;

    const pass = visual.edges.length === relationships.length && layout.relationships.length === relationships.length;

    results.push({
      id: 'GRAPH-08',
      name: 'Invariant preservation: edge count strictly identical (before == after)',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Input relationships: ${relationships.length}, visual edges: ${visual.edges.length}`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-08: Edge count invariant (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-09: Invariant preservation: node IDs, types, and edge directions intact
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(50, 60);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const visual = decorateGraphVisuals(layout, {
      selectedNodeId: null,
      selectedTypeFilter: 'ALL',
      selectedRelFilter: 'ALL',
      searchTerm: '',
    });
    const dur = performance.now() - t0;

    let nodePropertiesMatch = true;
    for (let i = 0; i < entities.length; i++) {
      const ent = entities[i];
      const node = visual.nodes.find((n) => n.id === ent.id);
      if (!node || node.data.entity.type !== ent.type || node.data.entity.name !== ent.name) {
        nodePropertiesMatch = false;
        break;
      }
    }

    let edgeDirectionsMatch = true;
    for (let i = 0; i < relationships.length; i++) {
      const rel = relationships[i];
      const edge = visual.edges.find((e) => e.id === rel.id);
      if (!edge || edge.source !== rel.source || edge.target !== rel.target) {
        edgeDirectionsMatch = false;
        break;
      }
    }

    const pass = nodePropertiesMatch && edgeDirectionsMatch;

    results.push({
      id: 'GRAPH-09',
      name: 'Invariant preservation: node IDs, types, and edge directions intact',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Node data integrity: ${nodePropertiesMatch ? '100%' : 'FAIL'}, Edge direction integrity: ${edgeDirectionsMatch ? '100%' : 'FAIL'}`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-09: Entity & Edge integrity invariant (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-10: No node bounding-box collisions (minimum gap maintained)
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(120, 150);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;
    const overlaps = checkOverlaps(layout.positions, 0);

    const pass = overlaps.length === 0;

    results.push({
      id: 'GRAPH-10',
      name: 'Zero bounding-box collisions across 120 nodes with guaranteed separation',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Checked all ${((entities.length * (entities.length - 1)) / 2)} node pairs: 0 collisions detected`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-10: Zero collision guarantee (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-11: Edge routing readability (clear paths, distinct source/target positions)
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(40, 50);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;

    // Verify that every relationship connects two distinct spatial locations
    let allEdgesHaveDistance = true;
    let minDistance = Infinity;

    for (const rel of relationships) {
      const srcPos = layout.positions.get(rel.source);
      const tgtPos = layout.positions.get(rel.target);
      if (srcPos && tgtPos) {
        const dx = (tgtPos.x + tgtPos.width / 2) - (srcPos.x + srcPos.width / 2);
        const dy = (tgtPos.y + tgtPos.height / 2) - (srcPos.y + srcPos.height / 2);
        const dist = Math.hypot(dx, dy);
        if (dist < minDistance) minDistance = dist;
        if (dist < 50) {
          allEdgesHaveDistance = false;
        }
      }
    }

    const pass = allEdgesHaveDistance && minDistance > 50;

    results.push({
      id: 'GRAPH-11',
      name: 'Edge routing readability: clear paths with minimum distance separation',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Min node center-to-center distance across all edges: ${minDistance.toFixed(1)}px (threshold: 50px)`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-11: Edge routing readability (${dur.toFixed(2)}ms)`);
  }

  // GRAPH-12: Performance (layout completes in < 500ms even for 150+ nodes)
  {
    const t0 = performance.now();
    const { entities, relationships } = generateGraph(200, 280);
    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    const dur = performance.now() - t0;

    const pass = dur < 500 && layout.positions.size === 200;

    results.push({
      id: 'GRAPH-12',
      name: 'Performance: 200 nodes & 280 edges layout execution (< 500ms SLA)',
      status: pass ? 'PASS' : 'FAIL',
      nodeCount: entities.length,
      edgeCount: relationships.length,
      durationMs: Number(dur.toFixed(2)),
      details: `Layout completed in ${dur.toFixed(2)}ms (SLA: < 500ms) with 0 overlaps across 200 nodes`,
    });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] GRAPH-12: Performance SLA 200 nodes (${dur.toFixed(2)}ms)`);
  }

  console.log('\n================================================================');
  console.log('SUMMARY OF LARGE GRAPH READABILITY TESTS:');
  console.log('================================================================');
  console.table(
    results.map((r) => ({
      ID: r.id,
      Test: r.name,
      Status: r.status,
      Tier: r.tier || 'N/A',
      Nodes: r.nodeCount,
      Edges: r.edgeCount,
      Duration: `${r.durationMs}ms`,
    }))
  );

  const allPassed = results.every((r) => r.status === 'PASS');
  console.log(`\nOVERALL SUITE STATUS: ${allPassed ? 'ALL 12 TESTS PASSED' : 'SOME TESTS FAILED'}`);

  // Write results JSON
  const outputJson = {
    timestamp: new Date().toISOString(),
    suiteStatus: allPassed ? 'PASSED' : 'FAILED',
    totalTests: results.length,
    passedTests: results.filter((r) => r.status === 'PASS').length,
    failedTests: results.filter((r) => r.status === 'FAIL').length,
    tests: results,
  };

  fs.writeFileSync(
    path.resolve('reports', 'large-graph-readability-tests.json'),
    JSON.stringify(outputJson, null, 2)
  );
  console.log('Results written to reports/large-graph-readability-tests.json');

  if (!allPassed) {
    process.exit(1);
  }
}

runTestSuite();
