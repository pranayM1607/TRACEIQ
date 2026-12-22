import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import type { ArchitectureEntity, ArchitectureRelationship } from '../src/types/architecture';
import { NODE_DIMENSIONS } from '../src/engine/graphLayout';

interface BaseNodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ComponentLayout {
  id: string;
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  positions: Map<string, BaseNodePosition>;
  width: number;
  height: number;
  isSingleton: boolean;
  isMajor: boolean;
}

// 1. Weakly Connected Component (WCC) decomposition
function findConnectedComponents(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[]
): Array<{ entities: ArchitectureEntity[]; relationships: ArchitectureRelationship[] }> {
  const entityMap = new Map<string, ArchitectureEntity>();
  entities.forEach((e) => entityMap.set(e.id, e));

  const undirectedAdj = new Map<string, Set<string>>();
  entities.forEach((e) => undirectedAdj.set(e.id, new Set()));

  relationships.forEach((r) => {
    if (entityMap.has(r.source) && entityMap.has(r.target)) {
      undirectedAdj.get(r.source)?.add(r.target);
      undirectedAdj.get(r.target)?.add(r.source);
    }
  });

  const visited = new Set<string>();
  const components: Array<{ entities: ArchitectureEntity[]; relationships: ArchitectureRelationship[] }> = [];

  for (const entity of entities) {
    if (visited.has(entity.id)) continue;

    const compEntityIds = new Set<string>();
    const queue = [entity.id];
    visited.add(entity.id);
    compEntityIds.add(entity.id);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const neighbors = undirectedAdj.get(curr) || new Set();
      for (const n of neighbors) {
        if (!visited.has(n)) {
          visited.add(n);
          compEntityIds.add(n);
          queue.push(n);
        }
      }
    }

    const compEntities = entities.filter((e) => compEntityIds.has(e.id));
    const compRelationships = relationships.filter(
      (r) => compEntityIds.has(r.source) && compEntityIds.has(r.target)
    );

    components.push({ entities: compEntities, relationships: compRelationships });
  }

  // Sort components: major components first, then by entity count descending, edge count descending
  components.sort((a, b) => {
    if (b.entities.length !== a.entities.length) {
      return b.entities.length - a.entities.length;
    }
    return b.relationships.length - a.relationships.length;
  });

  return components;
}

// 2. Layout for a single connected component
function layoutSingleComponent(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR'
): { positions: Map<string, BaseNodePosition>; width: number; height: number } {
  const isLR = direction === 'LR';
  const rankGap = isLR ? 85 : 75;
  const nodeGap = isLR ? 28 : 36;
  const defaultNodeW = 260;
  const defaultNodeH = 105;

  if (entities.length === 0) {
    return { positions: new Map(), width: 0, height: 0 };
  }

  if (entities.length === 1) {
    const e = entities[0];
    const dim = NODE_DIMENSIONS[e.type] || { width: defaultNodeW, height: defaultNodeH };
    const pos = new Map<string, BaseNodePosition>();
    pos.set(e.id, { x: 0, y: 0, width: dim.width, height: dim.height });
    return { positions: pos, width: dim.width, height: dim.height };
  }

  // Multi-node component: Tiered DAG layout
  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const revAdj = new Map<string, string[]>();

  entities.forEach((e) => {
    inDegree.set(e.id, 0);
    outDegree.set(e.id, 0);
    adj.set(e.id, []);
    revAdj.set(e.id, []);
  });

  relationships.forEach((r) => {
    if (inDegree.has(r.target)) inDegree.set(r.target, (inDegree.get(r.target) || 0) + 1);
    if (outDegree.has(r.source)) outDegree.set(r.source, (outDegree.get(r.source) || 0) + 1);
    if (adj.has(r.source)) adj.get(r.source)?.push(r.target);
    if (revAdj.has(r.target)) revAdj.get(r.target)?.push(r.source);
  });

  const nonSinks = entities.filter(
    (e) => e.type !== 'Database' && e.type !== 'External System'
  );

  let entryPoints = nonSinks.filter((e) => {
    const parents = revAdj.get(e.id) || [];
    const idLower = e.id.toLowerCase();
    const nameLower = e.name.toLowerCase();
    return (
      e.type === 'Application' ||
      parents.length === 0 ||
      idLower.includes('frontend') ||
      idLower.includes('client') ||
      idLower.includes('extension') ||
      idLower.includes('ui') ||
      nameLower.includes('frontend') ||
      nameLower.includes('client')
    );
  });

  if (entryPoints.length === 0 && nonSinks.length > 0) {
    entryPoints.push(nonSinks[0]);
  } else if (entryPoints.length === 0 && entities.length > 0) {
    entryPoints.push(entities[0]);
  }

  // Cycle detection via DFS recursion stack
  const visitedState = new Map<string, number>();
  const dagAdj = new Map<string, string[]>();
  entities.forEach((e) => dagAdj.set(e.id, []));

  function dfsDetectBackEdges(curr: string) {
    visitedState.set(curr, 1);
    const neighbors = adj.get(curr) || [];
    for (const next of neighbors) {
      const state = visitedState.get(next) || 0;
      if (state === 1) continue; // Skip back-edge
      dagAdj.get(curr)?.push(next);
      if (state === 0) {
        dfsDetectBackEdges(next);
      }
    }
    visitedState.set(curr, 2);
  }

  entryPoints.forEach((ep) => {
    if ((visitedState.get(ep.id) || 0) === 0) dfsDetectBackEdges(ep.id);
  });
  entities.forEach((e) => {
    if ((visitedState.get(e.id) || 0) === 0) dfsDetectBackEdges(e.id);
  });

  // Calculate topological depth on DAG
  const levelMap = new Map<string, number>();
  entryPoints.forEach((ep) => levelMap.set(ep.id, 0));

  const queue = [...entryPoints.map((e) => e.id)];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLevel = levelMap.get(curr) || 0;
    const children = dagAdj.get(curr) || [];

    for (const childId of children) {
      const child = entities.find((e) => e.id === childId);
      if (child && child.type !== 'Database' && child.type !== 'External System') {
        const nextLevel = currLevel + 1;
        const existing = levelMap.get(childId);
        if (existing === undefined || nextLevel > existing) {
          levelMap.set(childId, nextLevel);
          queue.push(childId);
        }
      }
    }
  }

  nonSinks.forEach((e) => {
    if (!levelMap.has(e.id)) levelMap.set(e.id, 1);
  });

  // Caller-adjacent placement for sinks
  const sinks = entities.filter(
    (e) => e.type === 'Database' || e.type === 'External System'
  );
  sinks.forEach((sink) => {
    const callers = revAdj.get(sink.id) || [];
    if (callers.length > 0) {
      const maxCallerTier = Math.max(...callers.map((cId) => levelMap.get(cId) ?? 0));
      levelMap.set(sink.id, maxCallerTier + 1);
    } else {
      levelMap.set(sink.id, 1);
    }
  });

  // Group nodes by tier
  const tierGroups = new Map<number, ArchitectureEntity[]>();
  entities.forEach((e) => {
    const t = levelMap.get(e.id) || 0;
    if (!tierGroups.has(t)) tierGroups.set(t, []);
    tierGroups.get(t)?.push(e);
  });

  const sortedTierIndices = [...tierGroups.keys()].sort((a, b) => a - b);
  const nodeOrderInTier = new Map<string, number>();

  sortedTierIndices.forEach((tierIdx) => {
    const nodes = tierGroups.get(tierIdx) || [];
    if (tierIdx > 0) {
      nodes.sort((a, b) => {
        const aCallers = (revAdj.get(a.id) || []).filter(
          (cId) => (levelMap.get(cId) ?? 0) < tierIdx
        );
        const bCallers = (revAdj.get(b.id) || []).filter(
          (cId) => (levelMap.get(cId) ?? 0) < tierIdx
        );
        const aBary =
          aCallers.length > 0
            ? aCallers.reduce((sum, cId) => sum + (nodeOrderInTier.get(cId) ?? 0), 0) /
              aCallers.length
            : 999;
        const bBary =
          bCallers.length > 0
            ? bCallers.reduce((sum, cId) => sum + (nodeOrderInTier.get(cId) ?? 0), 0) /
              bCallers.length
            : 999;
        return aBary - bBary;
      });
    }
    nodes.forEach((n, idx) => nodeOrderInTier.set(n.id, idx));
  });

  let maxCrossDim = 0;
  sortedTierIndices.forEach((tierIdx) => {
    const nodes = tierGroups.get(tierIdx) || [];
    const tierDim = nodes.reduce((sum, n, idx) => {
      const dim = NODE_DIMENSIONS[n.type] || { width: defaultNodeW, height: defaultNodeH };
      return sum + (isLR ? dim.height : dim.width) + (idx > 0 ? nodeGap : 0);
    }, 0);
    if (tierDim > maxCrossDim) maxCrossDim = tierDim;
  });

  const positions = new Map<string, BaseNodePosition>();
  let currentRank = 0;

  sortedTierIndices.forEach((tierIdx) => {
    const nodes = tierGroups.get(tierIdx) || [];
    const tierCrossDim = nodes.reduce((sum, n, idx) => {
      const dim = NODE_DIMENSIONS[n.type] || { width: defaultNodeW, height: defaultNodeH };
      return sum + (isLR ? dim.height : dim.width) + (idx > 0 ? nodeGap : 0);
    }, 0);
    const crossOffset = Math.max(0, (maxCrossDim - tierCrossDim) / 2);

    let currentCrossPos = crossOffset;
    let maxRankDim = 0;

    nodes.forEach((node) => {
      const dim = NODE_DIMENSIONS[node.type] || { width: defaultNodeW, height: defaultNodeH };
      const mainDim = isLR ? dim.width : dim.height;
      const crossDim = isLR ? dim.height : dim.width;
      if (mainDim > maxRankDim) maxRankDim = mainDim;

      if (isLR) {
        positions.set(node.id, {
          x: currentRank,
          y: currentCrossPos,
          width: dim.width,
          height: dim.height,
        });
      } else {
        positions.set(node.id, {
          x: currentCrossPos,
          y: currentRank,
          width: dim.width,
          height: dim.height,
        });
      }

      currentCrossPos += crossDim + nodeGap;
    });

    currentRank += maxRankDim + rankGap;
  });

  // Calculate local bounds
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  positions.forEach((p) => {
    if (p.x < minX) minX = p.x;
    if (p.x + p.width > maxX) maxX = p.x + p.width;
    if (p.y < minY) minY = p.y;
    if (p.y + p.height > maxY) maxY = p.y + p.height;
  });

  // Normalize so local origin is (0, 0)
  positions.forEach((p) => {
    p.x -= minX;
    p.y -= minY;
  });

  const width = Number.isFinite(maxX) && Number.isFinite(minX) ? maxX - minX : 0;
  const height = Number.isFinite(maxY) && Number.isFinite(minY) ? maxY - minY : 0;

  return { positions, width, height };
}

// 3. Compact arrangement of all components into unified canvas
export function arrangeComponentsCompact(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR'
): { positions: Map<string, BaseNodePosition>; canvasWidth: number; canvasHeight: number } {
  if (entities.length === 0) {
    return { positions: new Map(), canvasWidth: 0, canvasHeight: 0 };
  }

  const rawComponents = findConnectedComponents(entities, relationships);
  const componentGap = 60;
  const nodeGap = direction === 'LR' ? 28 : 36;

  // Lay out each component independently
  const layouts: ComponentLayout[] = rawComponents.map((c, idx) => {
    const layout = layoutSingleComponent(c.entities, c.relationships, direction);
    const isSingleton = c.entities.length === 1 && c.relationships.length === 0;
    const isMajor = c.entities.length >= 3 || c.relationships.length >= 2 || idx === 0;
    return {
      id: `comp-${idx}`,
      entities: c.entities,
      relationships: c.relationships,
      positions: layout.positions,
      width: layout.width,
      height: layout.height,
      isSingleton,
      isMajor,
    };
  });

  const globalPositions = new Map<string, BaseNodePosition>();

  // If there's only 1 component, return directly
  if (layouts.length === 1) {
    layouts[0].positions.forEach((pos, id) => globalPositions.set(id, pos));
    return {
      positions: globalPositions,
      canvasWidth: layouts[0].width,
      canvasHeight: layouts[0].height,
    };
  }

  // Separate major components from satellites / singletons
  const majorComponents = layouts.filter((l) => l.isMajor);
  const minorComponents = layouts.filter((l) => !l.isMajor);

  // CASE 1: Single dominant major component + satellite / isolated components
  if (majorComponents.length === 1) {
    const mainComp = majorComponents[0];
    // Position main component at (0, 0)
    mainComp.positions.forEach((pos, id) => {
      globalPositions.set(id, { ...pos });
    });

    const W_main = mainComp.width;
    const H_main = mainComp.height;

    // Arrange minor / isolated components
    // Strategy: Compact side region or nearby grid
    // If only 1 minor component (common case like CurdJavaDemoApplication or AdServiceClient)
    if (minorComponents.length === 1) {
      const sat = minorComponents[0];
      const satX = W_main + componentGap;
      // Vertically center with main component
      const satY = Math.max(0, Math.round((H_main - sat.height) / 2));

      sat.positions.forEach((pos, id) => {
        globalPositions.set(id, {
          x: satX + pos.x,
          y: satY + pos.y,
          width: pos.width,
          height: pos.height,
        });
      });
    } else {
      // Multiple minor / isolated components:
      // Pack into a compact side grid (multi-column vertical flow)
      const maxColHeight = Math.max(H_main, 500);
      let colX = W_main + componentGap;
      let colY = 0;
      let currentColWidth = 0;

      minorComponents.forEach((sat) => {
        if (colY + sat.height > maxColHeight && colY > 0) {
          // Wrap to next column in side region
          colX += currentColWidth + nodeGap;
          colY = 0;
          currentColWidth = 0;
        }

        sat.positions.forEach((pos, id) => {
          globalPositions.set(id, {
            x: colX + pos.x,
            y: colY + pos.y,
            width: pos.width,
            height: pos.height,
          });
        });

        currentColWidth = Math.max(currentColWidth, sat.width);
        colY += sat.height + nodeGap;
      });
    }
  } else {
    // CASE 2: Multiple major components (or all components are small)
    // 2D Shelf / Row Bounding-Box Packing
    const totalArea = layouts.reduce((sum, l) => sum + l.width * l.height, 0);
    const maxSingleWidth = Math.max(...layouts.map((l) => l.width));
    const targetRowWidth = Math.max(maxSingleWidth, Math.min(2000, Math.round(Math.sqrt(totalArea) * 1.5)));

    let shelfX = 0;
    let shelfY = 0;
    let shelfHeight = 0;

    // Pack major components first, then minor components
    const packingOrder = [...majorComponents, ...minorComponents];

    packingOrder.forEach((comp) => {
      if (shelfX + comp.width > targetRowWidth && shelfX > 0) {
        // Move to next shelf row
        shelfY += shelfHeight + componentGap;
        shelfX = 0;
        shelfHeight = 0;
      }

      comp.positions.forEach((pos, id) => {
        globalPositions.set(id, {
          x: shelfX + pos.x,
          y: shelfY + pos.y,
          width: pos.width,
          height: pos.height,
        });
      });

      shelfX += comp.width + componentGap;
      shelfHeight = Math.max(shelfHeight, comp.height);
    });
  }

  // Calculate final canvas bounding box
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  globalPositions.forEach((pos) => {
    if (pos.x < minX) minX = pos.x;
    if (pos.x + pos.width > maxX) maxX = pos.x + pos.width;
    if (pos.y < minY) minY = pos.y;
    if (pos.y + pos.height > maxY) maxY = pos.y + pos.height;
  });

  return {
    positions: globalPositions,
    canvasWidth: Number.isFinite(maxX) && Number.isFinite(minX) ? maxX - minX : 0,
    canvasHeight: Number.isFinite(maxY) && Number.isFinite(minY) ? maxY - minY : 0,
  };
}

// 4. Overlap detector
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

// Run test on synthetic cases & real archives
async function runTests() {
  console.log('=== TESTING CONNECTED-COMPONENT-AWARE COMPACT LAYOUT ===\n');

  // Test A: Single connected component
  console.log('Test A: Single connected component (A -> B -> C -> D)');
  const entsA = [1, 2, 3, 4].map((i) => ({ id: `s${i}`, name: `Service ${i}`, type: 'Service' as const }));
  const relsA = [1, 2, 3].map((i) => ({ id: `r${i}`, source: `s${i}`, target: `s${i + 1}`, type: 'CALLS' as const }));
  const resA = arrangeComponentsCompact(entsA as any, relsA as any, 'LR');
  console.log(`- Bounds: ${resA.canvasWidth}x${resA.canvasHeight}px, Overlaps: ${checkOverlaps(resA.positions).length}`);

  // Test B: One isolated node
  console.log('\nTest B: One isolated node (A -> B -> C + X)');
  const entsB = [
    { id: 'a', name: 'Service A', type: 'Service' as const },
    { id: 'b', name: 'Service B', type: 'Service' as const },
    { id: 'c', name: 'Service C', type: 'Service' as const },
    { id: 'x', name: 'Isolated X', type: 'Service' as const },
  ];
  const relsB = [
    { id: 'r1', source: 'a', target: 'b', type: 'CALLS' as const },
    { id: 'r2', source: 'b', target: 'c', type: 'CALLS' as const },
  ];
  const resB = arrangeComponentsCompact(entsB as any, relsB as any, 'LR');
  const posX = resB.positions.get('x');
  console.log(`- Bounds: ${resB.canvasWidth}x${resB.canvasHeight}px, Overlaps: ${checkOverlaps(resB.positions).length}`);
  console.log(`- Position of X: x=${posX?.x}, y=${posX?.y}`);

  // Test C: Several isolated nodes
  console.log('\nTest C: Several isolated nodes (A -> B -> C + X, Y, Z)');
  const entsC = [
    { id: 'a', name: 'Service A', type: 'Service' as const },
    { id: 'b', name: 'Service B', type: 'Service' as const },
    { id: 'c', name: 'Service C', type: 'Service' as const },
    { id: 'x', name: 'Isolated X', type: 'Service' as const },
    { id: 'y', name: 'Isolated Y', type: 'Service' as const },
    { id: 'z', name: 'Isolated Z', type: 'Service' as const },
  ];
  const relsC = [
    { id: 'r1', source: 'a', target: 'b', type: 'CALLS' as const },
    { id: 'r2', source: 'b', target: 'c', type: 'CALLS' as const },
  ];
  const resC = arrangeComponentsCompact(entsC as any, relsC as any, 'LR');
  console.log(`- Bounds: ${resC.canvasWidth}x${resC.canvasHeight}px, Overlaps: ${checkOverlaps(resC.positions).length}`);
  console.log(`- Pos X: (${resC.positions.get('x')?.x}, ${resC.positions.get('x')?.y}), Pos Y: (${resC.positions.get('y')?.x}, ${resC.positions.get('y')?.y}), Pos Z: (${resC.positions.get('z')?.x}, ${resC.positions.get('z')?.y})`);

  // Test D: Multiple disconnected groups
  console.log('\nTest D: Multiple disconnected groups (A->B->C, D->E, F->G, H)');
  const entsD = [
    { id: 'a', name: 'Service A', type: 'Service' as const },
    { id: 'b', name: 'Service B', type: 'Service' as const },
    { id: 'c', name: 'Service C', type: 'Service' as const },
    { id: 'd', name: 'Service D', type: 'Service' as const },
    { id: 'e', name: 'Service E', type: 'Service' as const },
    { id: 'f', name: 'Service F', type: 'Service' as const },
    { id: 'g', name: 'Service G', type: 'Service' as const },
    { id: 'h', name: 'Isolated H', type: 'Service' as const },
  ];
  const relsD = [
    { id: 'r1', source: 'a', target: 'b', type: 'CALLS' as const },
    { id: 'r2', source: 'b', target: 'c', type: 'CALLS' as const },
    { id: 'r3', source: 'd', target: 'e', type: 'CALLS' as const },
    { id: 'r4', source: 'f', target: 'g', type: 'CALLS' as const },
  ];
  const resD = arrangeComponentsCompact(entsD as any, relsD as any, 'LR');
  console.log(`- Bounds: ${resD.canvasWidth}x${resD.canvasHeight}px, Overlaps: ${checkOverlaps(resD.positions).length}`);
  resD.positions.forEach((p, id) => console.log(`  ${id}: (${p.x}, ${p.y})`));

  // Test E: Real StudentService
  console.log('\nTest E: Real StudentService (CurdJavaDemo.zip)');
  const javaBuf = fs.readFileSync(path.resolve('Testing Files', 'CurdJavaDemo.zip'));
  const javaRes = await analyzeCodebaseZip(javaBuf);
  const javaArch = reconstructArchitecture(javaRes);
  const resJava = arrangeComponentsCompact(javaArch.entities, javaArch.relationships, 'LR');
  const posApp = resJava.positions.get('curdjavademoapplication');
  console.log(`- Bounds: ${resJava.canvasWidth}x${resJava.canvasHeight}px, Overlaps: ${checkOverlaps(resJava.positions).length}`);
  console.log(`- Position of CurdJavaDemoApplication: x=${posApp?.x}, y=${posApp?.y}`);

  // Test F: Real Online Boutique
  console.log('\nTest F: Real Online Boutique (microservices-demo-main.zip)');
  const msBuf = fs.readFileSync(path.resolve('Testing Files', 'microservices-demo-main.zip'));
  const msRes = await analyzeCodebaseZip(msBuf);
  const msArch = reconstructArchitecture(msRes);
  const resMs = arrangeComponentsCompact(msArch.entities, msArch.relationships, 'LR');
  console.log(`- Bounds: ${resMs.canvasWidth}x${resMs.canvasHeight}px, Overlaps: ${checkOverlaps(resMs.positions).length}`);
  resMs.positions.forEach((p, id) => {
    if (id.toLowerCase().includes('client') || id.toLowerCase().includes('ad')) {
      console.log(`  ${id}: (${p.x}, ${p.y})`);
    }
  });
}

runTests().catch(console.error);
