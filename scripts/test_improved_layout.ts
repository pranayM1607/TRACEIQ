import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import type { ArchitectureEntity, ArchitectureRelationship } from '../src/types/architecture';
import { NODE_DIMENSIONS } from '../src/engine/graphLayout';

interface BaseNodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeImprovedGraphLayout(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR'
) {
  if (entities.length === 0) {
    return { positions: new Map<string, BaseNodePosition>(), canvasWidth: 0, canvasHeight: 0 };
  }

  const isLR = direction === 'LR';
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

  // Separate connected vs disconnected entities
  const hasEdges = entities.some(e => (inDegree.get(e.id) || 0) > 0 || (outDegree.get(e.id) || 0) > 0);
  const connectedEntities = hasEdges
    ? entities.filter(e => (inDegree.get(e.id) || 0) > 0 || (outDegree.get(e.id) || 0) > 0)
    : entities;
  const disconnectedEntities = hasEdges
    ? entities.filter(e => (inDegree.get(e.id) || 0) === 0 && (outDegree.get(e.id) || 0) === 0)
    : [];

  const nonSinks = connectedEntities.filter(
    (e) => e.type !== 'Database' && e.type !== 'External System'
  );

  // Identify entry points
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
  }

  // Remove cycle back-edges to form a DAG for topological layering
  const visitedState = new Map<string, number>(); // 0: unvisited, 1: visiting (on stack), 2: visited
  const dagAdj = new Map<string, string[]>();
  connectedEntities.forEach(e => dagAdj.set(e.id, []));

  function dfsDetectBackEdges(curr: string) {
    visitedState.set(curr, 1);
    const neighbors = adj.get(curr) || [];
    for (const next of neighbors) {
      const state = visitedState.get(next) || 0;
      if (state === 1) {
        // Back edge: cycle detected! Exclude from dagAdj
        continue;
      }
      dagAdj.get(curr)?.push(next);
      if (state === 0) {
        dfsDetectBackEdges(next);
      }
    }
    visitedState.set(curr, 2);
  }

  entryPoints.forEach(ep => {
    if ((visitedState.get(ep.id) || 0) === 0) {
      dfsDetectBackEdges(ep.id);
    }
  });
  connectedEntities.forEach(e => {
    if ((visitedState.get(e.id) || 0) === 0) {
      dfsDetectBackEdges(e.id);
    }
  });

  // Calculate topological depth on DAG
  const levelMap = new Map<string, number>();
  entryPoints.forEach(ep => levelMap.set(ep.id, 0));

  const queue = [...entryPoints.map(e => e.id)];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLevel = levelMap.get(curr) || 0;
    const children = dagAdj.get(curr) || [];

    for (const childId of children) {
      const child = connectedEntities.find(e => e.id === childId);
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

  // Catch unassigned connected non-sinks
  nonSinks.forEach(e => {
    if (!levelMap.has(e.id)) {
      levelMap.set(e.id, 1);
    }
  });

  // Caller-adjacent placement for Databases & External Systems
  const sinks = connectedEntities.filter(
    (e) => e.type === 'Database' || e.type === 'External System'
  );
  sinks.forEach(sink => {
    const callers = revAdj.get(sink.id) || [];
    if (callers.length > 0) {
      const maxCallerTier = Math.max(...callers.map(cId => levelMap.get(cId) ?? 0));
      levelMap.set(sink.id, maxCallerTier + 1);
    } else {
      levelMap.set(sink.id, 1);
    }
  });

  // Group connected nodes by tier
  const tierGroups = new Map<number, ArchitectureEntity[]>();
  connectedEntities.forEach(e => {
    const t = levelMap.get(e.id) || 0;
    if (!tierGroups.has(t)) tierGroups.set(t, []);
    tierGroups.get(t)?.push(e);
  });

  const rankGap = isLR ? 85 : 75;
  const nodeGap = isLR ? 28 : 36;
  const defaultNodeW = 260;
  const defaultNodeH = 105;

  const positions = new Map<string, BaseNodePosition>();

  // Order nodes within tiers using barycenter heuristic
  const sortedTierIndices = [...tierGroups.keys()].sort((a, b) => a - b);
  const nodeOrderInTier = new Map<string, number>();

  sortedTierIndices.forEach(tierIdx => {
    const nodes = tierGroups.get(tierIdx) || [];
    if (tierIdx > 0) {
      // Calculate barycenter based on callers in previous tiers
      nodes.sort((a, b) => {
        const aCallers = (revAdj.get(a.id) || []).filter(cId => (levelMap.get(cId) ?? 0) < tierIdx);
        const bCallers = (revAdj.get(b.id) || []).filter(cId => (levelMap.get(cId) ?? 0) < tierIdx);
        const aBary = aCallers.length > 0
          ? aCallers.reduce((sum, cId) => sum + (nodeOrderInTier.get(cId) ?? 0), 0) / aCallers.length
          : 999;
        const bBary = bCallers.length > 0
          ? bCallers.reduce((sum, cId) => sum + (nodeOrderInTier.get(cId) ?? 0), 0) / bCallers.length
          : 999;
        return aBary - bBary;
      });
    }
    nodes.forEach((n, idx) => nodeOrderInTier.set(n.id, idx));
  });

  // Calculate max cross-dimension for centering connected tiers
  let maxCrossDim = 0;
  sortedTierIndices.forEach(tierIdx => {
    const nodes = tierGroups.get(tierIdx) || [];
    const tierDim = nodes.reduce((sum, n, idx) => {
      const dim = NODE_DIMENSIONS[n.type] || { width: defaultNodeW, height: defaultNodeH };
      return sum + (isLR ? dim.height : dim.width) + (idx > 0 ? nodeGap : 0);
    }, 0);
    if (tierDim > maxCrossDim) maxCrossDim = tierDim;
  });

  // Position connected nodes
  let currentRankX = 0;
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
          x: currentRankX,
          y: currentCrossPos,
          width: dim.width,
          height: dim.height,
        });
      } else {
        positions.set(node.id, {
          x: currentCrossPos,
          y: currentRankX,
          width: dim.width,
          height: dim.height,
        });
      }

      currentCrossPos += crossDim + nodeGap;
    });

    currentRankX += maxRankDim + rankGap;
  });

  // Position disconnected entities in satellite cluster below the main graph
  if (disconnectedEntities.length > 0) {
    const satelliteStartY = maxCrossDim + 60;
    let satX = 0;
    let satY = satelliteStartY;
    const maxSatWidth = Math.max(currentRankX, 800);

    disconnectedEntities.forEach((node) => {
      const dim = NODE_DIMENSIONS[node.type] || { width: defaultNodeW, height: defaultNodeH };
      if (satX + dim.width > maxSatWidth && satX > 0) {
        satX = 0;
        satY += dim.height + nodeGap;
      }
      positions.set(node.id, {
        x: satX,
        y: satY,
        width: dim.width,
        height: dim.height,
      });
      satX += dim.width + nodeGap;
    });
  }

  // Calculate true bounding box
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  positions.forEach((pos) => {
    if (pos.x < minX) minX = pos.x;
    if (pos.x + pos.width > maxX) maxX = pos.x + pos.width;
    if (pos.y < minY) minY = pos.y;
    if (pos.y + pos.height > maxY) maxY = pos.y + pos.height;
  });

  const canvasWidth = Number.isFinite(maxX) ? maxX - minX : 0;
  const canvasHeight = Number.isFinite(maxY) ? maxY - minY : 0;

  return { positions, canvasWidth, canvasHeight };
}

async function test(zipName: string) {
  const filePath = path.resolve('Testing Files', zipName);
  const buf = fs.readFileSync(filePath);
  const res = await analyzeCodebaseZip(buf);
  const layout = computeImprovedGraphLayout(res.entities, res.relationships, 'LR');
  const aspectRatio = (layout.canvasWidth / layout.canvasHeight).toFixed(2);
  console.log(`[${zipName}]`);
  console.log(`  Entities: ${res.entities.length}, Rels: ${res.relationships.length}`);
  console.log(`  Improved Bounding Box: ${layout.canvasWidth.toFixed(0)}px x ${layout.canvasHeight.toFixed(0)}px (aspect ratio: ${aspectRatio})`);
  console.log(`  Positions:`);
  layout.positions.forEach((pos, id) => {
    console.log(`    - ${id}: x=${pos.x.toFixed(0)}, y=${pos.y.toFixed(0)}`);
  });
  console.log('');
}

async function main() {
  await test('CurdJavaDemo.zip');
  await test('AI-Customer-Feedback-Analyzer-main.zip');
  await test('microservices-demo-main.zip');
}

main().catch(console.error);
