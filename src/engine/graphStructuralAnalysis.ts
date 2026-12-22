import type { ArchitectureEntity, ArchitectureRelationship } from '../types/architecture';

export interface GraphNodeRef {
  id: string;
  name?: string;
  type?: string;
}

export interface GraphEdgeRef {
  id: string;
  source: string;
  target: string;
  type?: string;
}

export interface StronglyConnectedComponent {
  componentIndex: number;
  nodeIds: string[];
  isCycle: boolean;
}

export interface DependencyCycle {
  cycleId: string;
  path: string[]; // ['A', 'B', 'A']
  length: number;
}

export interface StructuralMetrics {
  totalNodes: number;
  totalEdges: number;
  inDegrees: Record<string, number>;
  outDegrees: Record<string, number>;
  graphDensity: number;
  stronglyConnectedComponents: StronglyConnectedComponent[];
  cycles: DependencyCycle[];
  isolatedNodes: string[];
  directionConvention: string;
}

export interface DependencyMatrix {
  nodeIds: string[];
  matrix: number[][]; // matrix[i][j] = 1 if nodeIds[i] depends on nodeIds[j]
  cellEdgeTypes: Record<string, string[]>; // "i-j" -> ['CALLS', 'USES']
}

/**
 * Executes Tarjan's strongly connected components algorithm on a directed dependency graph.
 * In this graph, an edge from A -> B means A depends on B (or A calls B).
 */
export function findStronglyConnectedComponents(
  nodeIds: string[],
  edges: Array<{ source: string; target: string }>
): StronglyConnectedComponent[] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlinks = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: StronglyConnectedComponent[] = [];

  // Build adjacency list: source -> [targets]
  const adj = new Map<string, string[]>();
  for (const n of nodeIds) adj.set(n, []);
  for (const e of edges) {
    if (adj.has(e.source)) {
      adj.get(e.source)!.push(e.target);
    }
  }

  function strongConnect(v: string) {
    indices.set(v, index);
    lowlinks.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    const neighbors = adj.get(v) || [];
    for (const w of neighbors) {
      if (!indices.has(w)) {
        // Successor w has not yet been visited; recurse on it
        strongConnect(w);
        lowlinks.set(v, Math.min(lowlinks.get(v)!, lowlinks.get(w)!));
      } else if (onStack.has(w)) {
        // Successor w is in stack and hence in the current SCC
        lowlinks.set(v, Math.min(lowlinks.get(v)!, indices.get(w)!));
      }
    }

    // If v is a root node, pop the stack and generate an SCC
    if (lowlinks.get(v) === indices.get(v)) {
      const componentNodes: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        componentNodes.push(w);
      } while (w !== v);

      const hasSelfLoop = (adj.get(v) || []).includes(v);
      const isCycle = componentNodes.length > 1 || hasSelfLoop;

      sccs.push({
        componentIndex: sccs.length,
        nodeIds: componentNodes,
        isCycle,
      });
    }
  }

  for (const nodeId of nodeIds) {
    if (!indices.has(nodeId)) {
      strongConnect(nodeId);
    }
  }

  return sccs;
}

/**
 * Enumerates elementary cycles in the graph using DFS with cycle path reconstruction.
 */
export function findDependencyCycles(
  nodeIds: string[],
  edges: Array<{ source: string; target: string }>
): DependencyCycle[] {
  const adj = new Map<string, string[]>();
  for (const n of nodeIds) adj.set(n, []);
  for (const e of edges) {
    if (adj.has(e.source)) {
      adj.get(e.source)!.push(e.target);
    }
  }

  const cycles: DependencyCycle[] = [];
  const seenCycleKeys = new Set<string>();

  const visited = new Set<string>();
  const recursionStack = new Set<string>();
  const currentPath: string[] = [];

  function dfs(u: string) {
    visited.add(u);
    recursionStack.add(u);
    currentPath.push(u);

    const neighbors = adj.get(u) || [];
    for (const v of neighbors) {
      if (!visited.has(v)) {
        dfs(v);
      } else if (recursionStack.has(v)) {
        // Cycle detected: slice path from v to current u, then append v
        const cycleStartIndex = currentPath.indexOf(v);
        if (cycleStartIndex >= 0) {
          const cyclePath = currentPath.slice(cycleStartIndex);
          cyclePath.push(v);

          // Canonical key to prevent duplicates
          const canonical = [...cyclePath.slice(0, -1)].sort().join('->');
          if (!seenCycleKeys.has(canonical)) {
            seenCycleKeys.add(canonical);
            cycles.push({
              cycleId: `cycle-${cycles.length + 1}`,
              path: cyclePath,
              length: cyclePath.length - 1,
            });
          }
        }
      }
    }

    currentPath.pop();
    recursionStack.delete(u);
  }

  for (const nodeId of nodeIds) {
    if (!visited.has(nodeId)) {
      dfs(nodeId);
    }
  }

  return cycles;
}

/**
 * Computes complete structural metrics for the active architecture graph.
 */
export function analyzeGraphStructure(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[]
): StructuralMetrics {
  const nodeIds = entities.map((e) => e.id);
  const edges = relationships.map((r) => ({ source: r.source, target: r.target }));

  const inDegrees: Record<string, number> = {};
  const outDegrees: Record<string, number> = {};
  for (const id of nodeIds) {
    inDegrees[id] = 0;
    outDegrees[id] = 0;
  }

  for (const e of edges) {
    if (outDegrees[e.source] !== undefined) outDegrees[e.source]++;
    if (inDegrees[e.target] !== undefined) inDegrees[e.target]++;
  }

  const sccs = findStronglyConnectedComponents(nodeIds, edges);
  const cycles = findDependencyCycles(nodeIds, edges);

  const n = nodeIds.length;
  const maxPossibleEdges = n > 1 ? n * (n - 1) : 1;
  const graphDensity = n > 1 ? edges.length / maxPossibleEdges : 0;

  const isolatedNodes = nodeIds.filter(
    (id) => inDegrees[id] === 0 && outDegrees[id] === 0
  );

  return {
    totalNodes: n,
    totalEdges: edges.length,
    inDegrees,
    outDegrees,
    graphDensity,
    stronglyConnectedComponents: sccs,
    cycles,
    isolatedNodes,
    directionConvention: 'A -> B means A depends on B (A calls B, A imports B, A queries B)',
  };
}

/**
 * Generates an N×N adjacency dependency matrix.
 */
export function generateDependencyMatrix(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[]
): DependencyMatrix {
  const nodeIds = entities.map((e) => e.id);
  const indexMap = new Map<string, number>();
  nodeIds.forEach((id, idx) => indexMap.set(id, idx));

  const n = nodeIds.length;
  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const cellEdgeTypes: Record<string, string[]> = {};

  for (const rel of relationships) {
    const si = indexMap.get(rel.source);
    const ti = indexMap.get(rel.target);
    if (si !== undefined && ti !== undefined) {
      matrix[si][ti] = 1;
      const key = `${si}-${ti}`;
      if (!cellEdgeTypes[key]) cellEdgeTypes[key] = [];
      if (!cellEdgeTypes[key].includes(rel.type)) {
        cellEdgeTypes[key].push(rel.type);
      }
    }
  }

  return {
    nodeIds,
    matrix,
    cellEdgeTypes,
  };
}
