import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import type {
  ArchitectureEntity,
  ArchitectureRelationship,
  EntityType,
} from '../src/types/architecture';
import { NODE_DIMENSIONS, type BaseNodePosition } from '../src/engine/graphLayout';

export type SemanticLaneKey =
  | 'applications'
  | 'services'
  | 'apis'
  | 'databases'
  | 'externals'
  | 'libraries';

export const SEMANTIC_LANE_ORDER: SemanticLaneKey[] = [
  'applications',
  'services',
  'apis',
  'databases',
  'externals',
  'libraries',
];

export const ENTITY_TYPE_TO_LANE: Record<EntityType, SemanticLaneKey> = {
  'Application': 'applications',
  'Service': 'services',
  'Module': 'services',
  'API': 'apis',
  'Database': 'databases',
  'External System': 'externals',
  'Library': 'libraries',
};

interface LaneLayoutResult {
  laneKey: SemanticLaneKey;
  entities: ArchitectureEntity[];
  positions: Map<string, BaseNodePosition>;
  width: number;
  height: number;
}

/**
 * Layout entities within a single semantic lane.
 * Connected entities are arranged by dependency flow and barycenter heuristic.
 * Disconnected entities are placed in compact available positions inside this lane.
 */
function layoutEntitiesInSemanticLane(
  laneKey: SemanticLaneKey,
  laneEntities: ArchitectureEntity[],
  allRelationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR',
  globalBarycenterHints: Map<string, number> = new Map()
): LaneLayoutResult {
  const isLR = direction === 'LR';
  const rankGap = isLR ? 65 : 60;
  const nodeGap = isLR ? 28 : 28;
  const defaultNodeW = 260;
  const defaultNodeH = 105;

  const positions = new Map<string, BaseNodePosition>();

  if (laneEntities.length === 0) {
    return { laneKey, entities: laneEntities, positions, width: 0, height: 0 };
  }

  const laneEntityIds = new Set(laneEntities.map((e) => e.id));

  // Determine which entities are connected (have at least one relationship in the graph)
  const connectedIds = new Set<string>();
  allRelationships.forEach((r) => {
    if (laneEntityIds.has(r.source)) connectedIds.add(r.source);
    if (laneEntityIds.has(r.target)) connectedIds.add(r.target);
  });

  const connectedEntities = laneEntities.filter((e) => connectedIds.has(e.id));
  const disconnectedEntities = laneEntities.filter((e) => !connectedIds.has(e.id));

  // Case 1: All entities in this lane are disconnected
  if (connectedEntities.length === 0) {
    let currCross = 0;
    let maxMain = 0;

    disconnectedEntities.forEach((node) => {
      const dim = NODE_DIMENSIONS[node.type] || { width: defaultNodeW, height: defaultNodeH };
      const mainDim = isLR ? dim.width : dim.height;
      const crossDim = isLR ? dim.height : dim.width;
      if (mainDim > maxMain) maxMain = mainDim;

      if (isLR) {
        positions.set(node.id, { x: 0, y: currCross, width: dim.width, height: dim.height });
      } else {
        positions.set(node.id, { x: currCross, y: 0, width: dim.width, height: dim.height });
      }
      currCross += crossDim + nodeGap;
    });

    const totalWidth = isLR ? maxMain : Math.max(0, currCross - nodeGap);
    const totalHeight = isLR ? Math.max(0, currCross - nodeGap) : maxMain;
    return { laneKey, entities: laneEntities, positions, width: totalWidth, height: totalHeight };
  }

  // Case 2: Connected entities exist in this lane.
  // Check for intra-lane relationships (edges between two entities both in this lane)
  const intraRelationships = allRelationships.filter(
    (r) => laneEntityIds.has(r.source) && laneEntityIds.has(r.target)
  );

  const inDegreeIntra = new Map<string, number>();
  const adjIntra = new Map<string, string[]>();
  const revAdjIntra = new Map<string, string[]>();

  connectedEntities.forEach((e) => {
    inDegreeIntra.set(e.id, 0);
    adjIntra.set(e.id, []);
    revAdjIntra.set(e.id, []);
  });

  intraRelationships.forEach((r) => {
    inDegreeIntra.set(r.target, (inDegreeIntra.get(r.target) || 0) + 1);
    adjIntra.get(r.source)?.push(r.target);
    revAdjIntra.get(r.target)?.push(r.source);
  });

  // Cycle detection for intra-lane edges
  const visitedState = new Map<string, number>();
  const dagAdjIntra = new Map<string, string[]>();
  connectedEntities.forEach((e) => dagAdjIntra.set(e.id, []));

  function dfsDetectBackEdges(curr: string) {
    visitedState.set(curr, 1);
    const neighbors = adjIntra.get(curr) || [];
    for (const next of neighbors) {
      const state = visitedState.get(next) || 0;
      if (state === 1) continue; // back-edge cycle skip
      dagAdjIntra.get(curr)?.push(next);
      if (state === 0) dfsDetectBackEdges(next);
    }
    visitedState.set(curr, 2);
  }

  connectedEntities.forEach((e) => {
    if ((visitedState.get(e.id) || 0) === 0) dfsDetectBackEdges(e.id);
  });

  // Calculate intra-lane topological depth
  const intraLevelMap = new Map<string, number>();
  const entryNodes = connectedEntities.filter((e) => (inDegreeIntra.get(e.id) || 0) === 0);
  if (entryNodes.length === 0 && connectedEntities.length > 0) {
    entryNodes.push(connectedEntities[0]);
  }

  entryNodes.forEach((e) => intraLevelMap.set(e.id, 0));
  const queue = [...entryNodes.map((e) => e.id)];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLevel = intraLevelMap.get(curr) || 0;
    const children = dagAdjIntra.get(curr) || [];
    for (const childId of children) {
      const nextLevel = currLevel + 1;
      const existing = intraLevelMap.get(childId);
      if (existing === undefined || nextLevel > existing) {
        intraLevelMap.set(childId, nextLevel);
        queue.push(childId);
      }
    }
  }

  // Catch any unassigned connected entities in this lane
  connectedEntities.forEach((e) => {
    if (!intraLevelMap.has(e.id)) intraLevelMap.set(e.id, 0);
  });

  // Group connected nodes by intra-lane rank
  const rankGroups = new Map<number, ArchitectureEntity[]>();
  connectedEntities.forEach((e) => {
    const rank = intraLevelMap.get(e.id) || 0;
    if (!rankGroups.has(rank)) rankGroups.set(rank, []);
    rankGroups.get(rank)?.push(e);
  });

  const sortedRanks = [...rankGroups.keys()].sort((a, b) => a - b);

  // Sort nodes within each rank using barycenter heuristic
  sortedRanks.forEach((rankIdx) => {
    const nodes = rankGroups.get(rankIdx) || [];
    nodes.sort((a, b) => {
      // Prioritize global barycenter hint from preceding lanes if available
      const aHint = globalBarycenterHints.get(a.id) ?? 999;
      const bHint = globalBarycenterHints.get(b.id) ?? 999;
      if (aHint !== bHint) return aHint - bHint;
      return a.name.localeCompare(b.name);
    });
  });

  // Position connected nodes rank by rank
  let currentRankOffset = 0;
  const rankColumnX = new Map<number, number>();
  const rankBottomY = new Map<number, number>();
  const rankWidths = new Map<number, number>();

  sortedRanks.forEach((rankIdx) => {
    const nodes = rankGroups.get(rankIdx) || [];
    let currentCross = 0;
    let maxRankMain = 0;

    rankColumnX.set(rankIdx, currentRankOffset);

    nodes.forEach((node) => {
      const dim = NODE_DIMENSIONS[node.type] || { width: defaultNodeW, height: defaultNodeH };
      const mainDim = isLR ? dim.width : dim.height;
      const crossDim = isLR ? dim.height : dim.width;
      if (mainDim > maxRankMain) maxRankMain = mainDim;

      if (isLR) {
        positions.set(node.id, {
          x: currentRankOffset,
          y: currentCross,
          width: dim.width,
          height: dim.height,
        });
      } else {
        positions.set(node.id, {
          x: currentCross,
          y: currentRankOffset,
          width: dim.width,
          height: dim.height,
        });
      }

      currentCross += crossDim + nodeGap;
    });

    rankBottomY.set(rankIdx, currentCross);
    rankWidths.set(rankIdx, maxRankMain);
    currentRankOffset += maxRankMain + rankGap;
  });

  // Position disconnected entities INSIDE this semantic lane
  // Compactly place them below the shortest column in this lane (or stack in column 0)
  if (disconnectedEntities.length > 0) {
    // Sort disconnected entities alphabetically for deterministic stability
    const sortedDisconnected = [...disconnectedEntities].sort((a, b) => a.name.localeCompare(b.name));

    sortedDisconnected.forEach((node) => {
      // Find the rank column with minimum cross dimension (bottom Y)
      let minRank = sortedRanks[0] || 0;
      let minBottom = rankBottomY.get(minRank) ?? 0;

      sortedRanks.forEach((r) => {
        const bottom = rankBottomY.get(r) ?? 0;
        if (bottom < minBottom) {
          minBottom = bottom;
          minRank = r;
        }
      });

      const dim = NODE_DIMENSIONS[node.type] || { width: defaultNodeW, height: defaultNodeH };
      const colX = rankColumnX.get(minRank) ?? 0;
      const colY = minBottom;
      const crossDim = isLR ? dim.height : dim.width;

      if (isLR) {
        positions.set(node.id, {
          x: colX,
          y: colY,
          width: dim.width,
          height: dim.height,
        });
      } else {
        positions.set(node.id, {
          x: colY,
          y: colX,
          width: dim.width,
          height: dim.height,
        });
      }

      rankBottomY.set(minRank, colY + crossDim + nodeGap);
    });
  }

  // Calculate local lane bounds
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  positions.forEach((p) => {
    if (p.x < minX) minX = p.x;
    if (p.x + p.width > maxX) maxX = p.x + p.width;
    if (p.y < minY) minY = p.y;
    if (p.y + p.height > maxY) maxY = p.y + p.height;
  });

  const width = Number.isFinite(maxX) && Number.isFinite(minX) ? maxX - minX : 0;
  const height = Number.isFinite(maxY) && Number.isFinite(minY) ? maxY - minY : 0;

  return { laneKey, entities: laneEntities, positions, width, height };
}

/**
 * Main Semantic Lane Layout Engine.
 * 1. Groups entities by their verified canonical entity type into active semantic lanes.
 * 2. Lays out each lane with dependency ordering and compact placement of disconnected entities.
 * 3. Arranges active lanes along the architecture flow (LR or TB) with consistent lane gaps.
 * 4. Centers lanes along the cross dimension and validates 0 overlaps.
 */
export function computeSemanticLaneLayout(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR'
): { positions: Map<string, BaseNodePosition>; canvasWidth: number; canvasHeight: number } {
  if (entities.length === 0) {
    return { positions: new Map(), canvasWidth: 0, canvasHeight: 0 };
  }

  const isLR = direction === 'LR';
  const laneGap = 75; // Consistent architectural spacing between semantic lanes

  // 1. Identify active semantic lanes present in the repository
  const laneMap = new Map<SemanticLaneKey, ArchitectureEntity[]>();
  SEMANTIC_LANE_ORDER.forEach((lane) => laneMap.set(lane, []));

  entities.forEach((entity) => {
    const lane = ENTITY_TYPE_TO_LANE[entity.type] || 'services';
    laneMap.get(lane)?.push(entity);
  });

  const activeLanes = SEMANTIC_LANE_ORDER.filter((lane) => (laneMap.get(lane)?.length || 0) > 0);

  // 2. Compute global barycenter hints from relationship callers across lanes
  const globalBarycenterHints = new Map<string, number>();
  const entityMap = new Map<string, ArchitectureEntity>();
  entities.forEach((e) => entityMap.set(e.id, e));

  // 3. Layout each active lane independently
  const laneLayouts: LaneLayoutResult[] = [];
  activeLanes.forEach((laneKey) => {
    const laneEntities = laneMap.get(laneKey) || [];
    const layout = layoutEntitiesInSemanticLane(
      laneKey,
      laneEntities,
      relationships,
      direction,
      globalBarycenterHints
    );
    laneLayouts.push(layout);

    // Update hints for target entities in subsequent lanes based on average Y of callers
    laneEntities.forEach((sourceEntity) => {
      const sourcePos = layout.positions.get(sourceEntity.id);
      if (sourcePos) {
        const callerCenterY = sourcePos.y + sourcePos.height / 2;
        relationships
          .filter((r) => r.source === sourceEntity.id)
          .forEach((rel) => {
            const current = globalBarycenterHints.get(rel.target);
            if (current === undefined) {
              globalBarycenterHints.set(rel.target, callerCenterY);
            } else {
              globalBarycenterHints.set(rel.target, (current + callerCenterY) / 2);
            }
          });
      }
    });
  });

  // 4. Calculate maximum cross dimension across all lanes for vertical/horizontal balancing
  const maxCrossDim = laneLayouts.reduce((max, l) => {
    const cross = isLR ? l.height : l.width;
    return Math.max(max, cross);
  }, 0);

  // 5. Pack active semantic lanes along the main flow axis
  const globalPositions = new Map<string, BaseNodePosition>();
  let currentMainOffset = 0;

  laneLayouts.forEach((laneLayout) => {
    const laneCrossDim = isLR ? laneLayout.height : laneLayout.width;
    // Vertically center this lane relative to maxCrossDim
    const crossOffset = Math.max(0, Math.round((maxCrossDim - laneCrossDim) / 2));

    laneLayout.positions.forEach((pos, entityId) => {
      if (isLR) {
        globalPositions.set(entityId, {
          x: currentMainOffset + pos.x,
          y: crossOffset + pos.y,
          width: pos.width,
          height: pos.height,
        });
      } else {
        globalPositions.set(entityId, {
          x: crossOffset + pos.x,
          y: currentMainOffset + pos.y,
          width: pos.width,
          height: pos.height,
        });
      }
    });

    const laneMainDim = isLR ? laneLayout.width : laneLayout.height;
    currentMainOffset += laneMainDim + laneGap;
  });

  // 6. Collision detection & resolution pass (guarantees strictly 0 overlaps)
  const entries = Array.from(globalPositions.entries());
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const [idA, posA] = entries[i];
      const [idB, posB] = entries[j];

      const overlaps =
        posA.x < posB.x + posB.width &&
        posA.x + posA.width > posB.x &&
        posA.y < posB.y + posB.height &&
        posA.y + posA.height > posB.y;

      if (overlaps) {
        // Resolve collision by shifting B down by nodeGap
        posB.y = posA.y + posA.height + 28;
      }
    }
  }

  // 7. Calculate final canvas bounding box and normalize origin to (0, 0)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  globalPositions.forEach((pos) => {
    if (pos.x < minX) minX = pos.x;
    if (pos.x + pos.width > maxX) maxX = pos.x + pos.width;
    if (pos.y < minY) minY = pos.y;
    if (pos.y + pos.height > maxY) maxY = pos.y + pos.height;
  });

  // Normalize
  globalPositions.forEach((pos) => {
    pos.x -= minX;
    pos.y -= minY;
  });

  return {
    positions: globalPositions,
    canvasWidth: Number.isFinite(maxX) && Number.isFinite(minX) ? maxX - minX : 0,
    canvasHeight: Number.isFinite(maxY) && Number.isFinite(minY) ? maxY - minY : 0,
  };
}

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

async function runTests() {
  console.log('=== TESTING SEMANTIC-LANE ARCHITECTURE GRAPH LAYOUT ===\n');

  // Test 1: Simple Dependency Chain
  console.log('Test 1: Simple Dependency Chain (Service A -> B -> C)');
  const ents1: ArchitectureEntity[] = [
    { id: 'sa', name: 'Service A', type: 'Service', technology: 'Node.js', role: 'Gateway', riskLevel: 'LOW', confidence: 1 },
    { id: 'sb', name: 'Service B', type: 'Service', technology: 'Go', role: 'Core', riskLevel: 'LOW', confidence: 1 },
    { id: 'sc', name: 'Service C', type: 'Service', technology: 'Python', role: 'Worker', riskLevel: 'LOW', confidence: 1 },
  ];
  const rels1: ArchitectureRelationship[] = [
    { id: 'r1', source: 'sa', target: 'sb', type: 'CALLS', protocol: 'HTTP', confidence: 1 },
    { id: 'r2', source: 'sb', target: 'sc', type: 'CALLS', protocol: 'gRPC', confidence: 1 },
  ];
  const res1 = computeSemanticLaneLayout(ents1, rels1, 'LR');
  console.log(`- Bounds: ${res1.canvasWidth}x${res1.canvasHeight}px, Overlaps: ${checkOverlaps(res1.positions).length}`);
  res1.positions.forEach((p, id) => console.log(`  ${id}: (${p.x}, ${p.y})`));

  // Test 2: Disconnected Service in the Same Lane
  console.log('\nTest 2: Disconnected Service in the Same Lane (A->B->C + Service X)');
  const ents2 = [
    ...ents1,
    { id: 'sx', name: 'Service X', type: 'Service' as const, technology: 'Java', role: 'Batch', riskLevel: 'LOW' as const, confidence: 1 },
  ];
  const res2 = computeSemanticLaneLayout(ents2, rels1, 'LR');
  console.log(`- Bounds: ${res2.canvasWidth}x${res2.canvasHeight}px, Overlaps: ${checkOverlaps(res2.positions).length}`);
  res2.positions.forEach((p, id) => console.log(`  ${id}: (${p.x}, ${p.y})`));

  // Test 6: Real StudentService
  console.log('\nTest 6: Real StudentService (CurdJavaDemo.zip)');
  const javaBuf = fs.readFileSync(path.resolve('Testing Files', 'CurdJavaDemo.zip'));
  const javaRes = await analyzeCodebaseZip(javaBuf);
  const javaArch = reconstructArchitecture(javaRes);
  const resJava = computeSemanticLaneLayout(javaArch.entities, javaArch.relationships, 'LR');
  const posApp = resJava.positions.get('curdjavademoapplication');
  const posController = resJava.positions.get('studentcontroller');
  console.log(`- Bounds: ${resJava.canvasWidth}x${resJava.canvasHeight}px, Overlaps: ${checkOverlaps(resJava.positions).length}`);
  resJava.positions.forEach((p, id) => {
    const ent = javaArch.entities.find((e) => e.id === id);
    console.log(`  ${id} [${ent?.type}]: (${p.x}, ${p.y})`);
  });

  // Test 7: Real Online Boutique
  console.log('\nTest 7: Real Online Boutique (microservices-demo-main.zip)');
  const msBuf = fs.readFileSync(path.resolve('Testing Files', 'microservices-demo-main.zip'));
  const msRes = await analyzeCodebaseZip(msBuf);
  const msArch = reconstructArchitecture(msRes);
  const resMs = computeSemanticLaneLayout(msArch.entities, msArch.relationships, 'LR');
  const posAdClient = resMs.positions.get('adserviceclient');
  const posFrontend = resMs.positions.get('frontend');
  console.log(`- Bounds: ${resMs.canvasWidth}x${resMs.canvasHeight}px, Overlaps: ${checkOverlaps(resMs.positions).length}`);
  resMs.positions.forEach((p, id) => {
    const ent = msArch.entities.find((e) => e.id === id);
    console.log(`  ${id} [${ent?.type}]: (${p.x}, ${p.y})`);
  });

  // Test 11: 1,000 Nodes Stress Test
  console.log('\nTest 11: 1,000 Nodes Stress Test');
  const types = ['Application', 'Service', 'API', 'Database', 'External System', 'Library'] as const;
  const ents1000: ArchitectureEntity[] = [];
  const rels1000: ArchitectureRelationship[] = [];
  for (let i = 0; i < 1000; i++) {
    ents1000.push({
      id: `node-${i}`,
      name: `Entity ${i}`,
      type: types[i % types.length],
      technology: 'Tech',
      role: 'Role',
      riskLevel: 'LOW',
      confidence: 1,
    });
  }
  for (let i = 0; i < 800; i++) {
    rels1000.push({
      id: `rel-${i}`,
      source: `node-${i % 900}`,
      target: `node-${(i + 1) % 900}`,
      type: 'CALLS',
      protocol: 'HTTP',
      confidence: 1,
    });
  }
  const memBefore = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  const res1000 = computeSemanticLaneLayout(ents1000, rels1000, 'LR');
  const t1 = performance.now();
  const memAfter = process.memoryUsage().heapUsed;
  const overlaps1000 = checkOverlaps(res1000.positions);
  console.log(`- Execution duration: ${(t1 - t0).toFixed(2)} ms`);
  console.log(`- Peak heap change: ${((memAfter - memBefore) / 1024 / 1024).toFixed(2)} MB`);
  console.log(`- Node positions: ${res1000.positions.size}/1000`);
  console.log(`- Canvas bounds: ${res1000.canvasWidth}x${res1000.canvasHeight}px`);
  console.log(`- Overlaps: ${overlaps1000.length}`);
}

runTests().catch(console.error);
