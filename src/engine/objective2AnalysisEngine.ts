import type {
  ArchitectureModel,
  ArchitectureRelationship,
  Objective2AnalysisResult,
  ComponentMetrics,
  CriticalComponent,
  SpofAnalysis,
  HighRiskDependency,
  SupportingEvidenceObservation,
  ComplexityAnalysis,
  ComplexityRating,
  ComponentRiskSummary,
  RiskLevel,
  SpofSeverity,
  SpofClassification,
} from '../types/architecture';
import { GraphProjectionService } from './graphProjectionService';
import { classifyComponent, ensureEntityClassification } from './componentClassifier';
import {
  UnifiedRiskEngine,
  classifyRiskLevel,
  classifyNormalizedRiskLevel,
  roundHalfUp,
} from './unifiedRiskEngine';

const REL_TYPE_PRIORITY: Record<string, number> = {
  CALLS: 9,
  QUERIES: 8,
  QUERIES_DATABASE: 8,
  CONNECTS_TO: 7,
  CONNECTS_TO_EXTERNAL_SYSTEM: 7,
  PUBLISHES: 6,
  SUBSCRIBES: 5,
  LOADS: 4,
  USES: 3,
  DEPENDS_ON: 2,
  DEPENDS_ON_MODULE: 2,
  IMPORTS: 1,
};

function selectPrimaryRelationship(rels: ArchitectureRelationship[]): ArchitectureRelationship {
  return rels.reduce((best, curr) => {
    const bestPrio = REL_TYPE_PRIORITY[(best.type || '').trim().toUpperCase()] || 0;
    const currPrio = REL_TYPE_PRIORITY[(curr.type || '').trim().toUpperCase()] || 0;
    if (currPrio !== bestPrio) return currPrio > bestPrio ? curr : best;
    return curr.id > best.id ? curr : best;
  }, rels[0]);
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

/**
 * Deterministic Client-Side Graph Analysis Engine for Objective 2.
 * Mirrors the NetworkX algorithms and formulas from the Python backend
 * on the simple directed dependency projection G_dep = (V, E_unique),
 * while aggregating and preserving parallel relationship records and evidence.
 */
export class Objective2AnalysisEngine {
  /**
   * Translates a numerical structural risk score (0-100) into the canonical RiskLevel tier.
   * Canonical Phase 2 thresholds: CRITICAL >= 70, HIGH >= 50, MEDIUM >= 25, LOW < 25.
   */
  static getRiskLevel(score: number): RiskLevel {
    return classifyRiskLevel(score);
  }

  /**
   * Returns the canonical 7-dimension structural risk score (0 - 100).
   * Uses attached `analysis.system_risk.score` when present or computes it deterministically.
   */
  static calculateDeterministicRiskScore(analysis: Objective2AnalysisResult): number {
    if (analysis.system_risk && typeof analysis.system_risk.score === 'number') {
      return analysis.system_risk.score;
    }
    return UnifiedRiskEngine.computeUnifiedRisk(analysis, analysis.architecture).score;
  }

  /**
   * Executes Tarjan's Strongly Connected Components algorithm on directed adjacency.
   */
  private static findSCCs(nodeIds: string[], outAdj: Map<string, string[]>): string[][] {
    let index = 0;
    const indices = new Map<string, number>();
    const lowlink = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const sccs: string[][] = [];

    const strongConnect = (v: string) => {
      indices.set(v, index);
      lowlink.set(v, index);
      index++;
      stack.push(v);
      onStack.add(v);

      for (const w of outAdj.get(v) || []) {
        if (!indices.has(w)) {
          strongConnect(w);
          lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
        } else if (onStack.has(w)) {
          lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
        }
      }

      if (lowlink.get(v) === indices.get(v)) {
        const comp: string[] = [];
        let w: string;
        do {
          w = stack.pop()!;
          onStack.delete(w);
          comp.push(w);
        } while (w !== v);
        sccs.push(comp);
      }
    };

    for (const v of nodeIds) {
      if (!indices.has(v)) {
        strongConnect(v);
      }
    }

    return sccs;
  }

  /**
   * Executes Johnson's simple cycles enumeration, matching NetworkX nx.simple_cycles,
   * returning cycles canonicalized and deterministically sorted.
   */
  private static findSimpleCycles(
    nodeIds: string[],
    outAdj: Map<string, string[]>,
    maxCycles: number = 10
  ): string[][] {
    const rawCycles: string[][] = [];
    const sortedNodes = [...nodeIds].sort();

    // Remove self-loops first (consistent with NetworkX simple_cycles yielding [u])
    for (const u of sortedNodes) {
      if ((outAdj.get(u) || []).includes(u)) {
        rawCycles.push([u]);
      }
    }

    const blocked = new Set<string>();
    const closed = new Set<string>();
    const blockMap = new Map<string, Set<string>>();
    const path: string[] = [];

    const unblock = (node: string) => {
      const stack = [node];
      while (stack.length > 0) {
        const n = stack.pop()!;
        if (blocked.has(n)) {
          blocked.delete(n);
          const bSet = blockMap.get(n);
          if (bSet) {
            for (const m of bSet) {
              stack.push(m);
            }
            bSet.clear();
          }
        }
      }
    };

    const circuit = (
      startNode: string,
      v: string,
      compAdj: Map<string, string[]>
    ): boolean => {
      let foundCycle = false;
      path.push(v);
      blocked.add(v);

      for (const w of compAdj.get(v) || []) {
        if (w === startNode) {
          rawCycles.push([...path]);
          closed.add(v);
          foundCycle = true;
        } else if (!blocked.has(w)) {
          if (circuit(startNode, w, compAdj)) {
            foundCycle = true;
          }
        }
      }

      if (foundCycle) {
        unblock(v);
      } else {
        for (const w of compAdj.get(v) || []) {
          if (!blockMap.has(w)) blockMap.set(w, new Set());
          blockMap.get(w)!.add(v);
        }
      }

      path.pop();
      return foundCycle;
    };

    // Process subgraphs induced by nodes >= startNode using Tarjan SCCs
    for (let i = 0; i < sortedNodes.length; i++) {
      const startNode = sortedNodes[i];
      const subNodes = sortedNodes.slice(i);
      const subSet = new Set(subNodes);

      const subAdj = new Map<string, string[]>();
      for (const u of subNodes) {
        subAdj.set(
          u,
          (outAdj.get(u) || []).filter((w) => w !== u && subSet.has(w))
        );
      }

      const sccs = this.findSCCs(subNodes, subAdj);
      const sccWithStart = sccs.find((c) => c.includes(startNode) && c.length > 1);
      if (sccWithStart) {
        const sccSet = new Set(sccWithStart);
        const compAdj = new Map<string, string[]>();
        for (const u of sccWithStart) {
          compAdj.set(
            u,
            (subAdj.get(u) || []).filter((w) => sccSet.has(w)).sort()
          );
        }
        blocked.clear();
        closed.clear();
        blockMap.clear();
        circuit(startNode, startNode, compAdj);
      }
    }

    // Canonicalize each cycle by rotating minimum node ID first, deduplicate, and sort
    const seen = new Set<string>();
    const canonicalCycles: string[][] = [];
    for (const c of rawCycles) {
      if (c.length === 0) continue;
      let minIdx = 0;
      for (let i = 1; i < c.length; i++) {
        if (c[i] < c[minIdx]) minIdx = i;
      }
      const rotated = [...c.slice(minIdx), ...c.slice(0, minIdx)];
      const key = rotated.join('->');
      if (!seen.has(key)) {
        seen.add(key);
        canonicalCycles.push(rotated);
      }
    }

    canonicalCycles.sort((a, b) => {
      if (a.length !== b.length) return a.length - b.length;
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return a[i].localeCompare(b[i]);
      }
      return 0;
    });

    return canonicalCycles.slice(0, maxCycles);
  }

  /**
   * Computes longest path length in a directed acyclic graph (DAG).
   */
  private static dagLongestPathLength(nodeIds: string[], outAdj: Map<string, string[]>): number {
    if (nodeIds.length === 0) return 0;
    const inDeg = new Map<string, number>();
    nodeIds.forEach((n) => inDeg.set(n, 0));
    nodeIds.forEach((u) => {
      for (const v of outAdj.get(u) || []) {
        inDeg.set(v, (inDeg.get(v) || 0) + 1);
      }
    });

    const queue = nodeIds.filter((n) => (inDeg.get(n) || 0) === 0);
    const dist = new Map<string, number>();
    nodeIds.forEach((n) => dist.set(n, 0));

    let maxLen = 0;
    while (queue.length > 0) {
      const u = queue.shift()!;
      const d = dist.get(u) || 0;
      if (d > maxLen) maxLen = d;
      for (const v of outAdj.get(u) || []) {
        if (d + 1 > (dist.get(v) || 0)) {
          dist.set(v, d + 1);
        }
        const nxtDeg = (inDeg.get(v) || 0) - 1;
        inDeg.set(v, nxtDeg);
        if (nxtDeg === 0) {
          queue.push(v);
        }
      }
    }
    return maxLen;
  }

  /**
   * Executes the full Objective 2 graph analysis pipeline on an ArchitectureModel.
   */
  static analyzeArchitecture(
    model: ArchitectureModel,
    projectId: string = 'client-project'
  ): Objective2AnalysisResult {
    const entities = (model.entities || []).map((e) => ensureEntityClassification(e));
    const relationships = model.relationships || [];
    const entityMap = new Map(entities.map((e) => [e.id, e]));

    // Apply semantic graph projections (Finding P0-REL-01)
    // Dependency interactions are isolated from structural containment and API exposure declarations
    const projections = GraphProjectionService.projectRelationships(relationships);
    const depRelationships = projections.dependency;

    // Collect graph nodes (entities plus any loose dependency endpoints)
    const graphNodeIds: string[] = entities.map((e) => e.id);
    const graphNodeSet = new Set<string>(graphNodeIds);
    for (const rel of depRelationships) {
      if (!graphNodeSet.has(rel.source)) {
        graphNodeSet.add(rel.source);
        graphNodeIds.push(rel.source);
      }
      if (!graphNodeSet.has(rel.target)) {
        graphNodeSet.add(rel.target);
        graphNodeIds.push(rel.target);
      }
    }

    const N = graphNodeIds.length;

    // Group parallel dependency relationships by unique ordered (source, target) pair
    const groupedPairs = new Map<string, ArchitectureRelationship[]>();
    const incomingRelCounts = new Map<string, number>();
    const outgoingRelCounts = new Map<string, number>();
    graphNodeIds.forEach((id) => {
      incomingRelCounts.set(id, 0);
      outgoingRelCounts.set(id, 0);
    });

    for (const rel of depRelationships) {
      outgoingRelCounts.set(rel.source, (outgoingRelCounts.get(rel.source) || 0) + 1);
      incomingRelCounts.set(rel.target, (incomingRelCounts.get(rel.target) || 0) + 1);
      const pairKey = `${rel.source}\u0000${rel.target}`;
      if (!groupedPairs.has(pairKey)) {
        groupedPairs.set(pairKey, []);
      }
      groupedPairs.get(pairKey)!.push(rel);
    }

    // Simple directed graph adjacency maps over unique ordered pairs
    // A -> B means A depends on B:
    // outAdj[A] = sorted distinct targets B
    // inAdj[B]  = sorted distinct callers A
    const outAdj = new Map<string, string[]>();
    const inAdj = new Map<string, string[]>();
    graphNodeIds.forEach((id) => {
      outAdj.set(id, []);
      inAdj.set(id, []);
    });

    for (const pairRels of groupedPairs.values()) {
      const { source, target } = pairRels[0];
      outAdj.get(source)!.push(target);
      inAdj.get(target)!.push(source);
    }

    graphNodeIds.forEach((id) => {
      outAdj.get(id)!.sort();
      inAdj.get(id)!.sort();
    });

    const E_unique = groupedPairs.size;
    const E_dep_records = depRelationships.length;
    const E_total = relationships.length;

    // 1. Component Metrics
    const componentMetrics: Record<string, ComponentMetrics> = {};

    const getReachableSorted = (startId: string, adjMap: Map<string, string[]>): string[] => {
      const visited = new Set<string>();
      const queue = [startId];
      let head = 0;
      while (head < queue.length) {
        const curr = queue[head++];
        for (const neighbor of adjMap.get(curr) || []) {
          if (!visited.has(neighbor) && neighbor !== startId) {
            visited.add(neighbor);
            queue.push(neighbor);
          }
        }
      }
      return Array.from(visited).sort();
    };

    const getReachableSetExcluding = (
      startId: string,
      adjMap: Map<string, string[]>,
      excludedNode: string
    ): Set<string> => {
      const visited = new Set<string>();
      if (startId === excludedNode) return visited;
      visited.add(startId);
      const queue = [startId];
      let head = 0;
      while (head < queue.length) {
        const curr = queue[head++];
        for (const nxt of adjMap.get(curr) || []) {
          if (nxt !== excludedNode && !visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }
      return visited;
    };

    const getShortestPath = (
      startId: string,
      targetId: string,
      adjMap: Map<string, string[]>,
      excludedNode?: string
    ): string[] | null => {
      if (startId === excludedNode || targetId === excludedNode) return null;
      if (startId === targetId) return [startId];
      const visited = new Set<string>([startId]);
      const parent = new Map<string, string>();
      const queue: string[] = [startId];
      let head = 0;
      while (head < queue.length) {
        const node = queue[head++];
        for (const nxt of adjMap.get(node) || []) {
          if (nxt === excludedNode || visited.has(nxt)) continue;
          parent.set(nxt, node);
          if (nxt === targetId) {
            const path: string[] = [targetId];
            let curr: string | undefined = targetId;
            while (curr && curr !== startId) {
              curr = parent.get(curr);
              if (curr) path.push(curr);
            }
            return path.reverse();
          }
          visited.add(nxt);
          queue.push(nxt);
        }
      }
      return null;
    };

    // Longest simple path from start (mirrors MetricsService.calculate_longest_path)
    const getLongestPath = (startId: string, adjMap: Map<string, string[]>, maxLimit = 15): string[] => {
      if ((adjMap.get(startId) || []).length === 0) return [startId];
      let longest: string[] = [startId];
      const queue: Array<{ path: string[]; visited: Set<string> }> = [
        { path: [startId], visited: new Set([startId]) },
      ];
      let head = 0;

      while (head < queue.length) {
        const { path, visited } = queue[head++];
        if (path.length > longest.length) longest = path;
        if (path.length >= maxLimit) return path;

        const curr = path[path.length - 1];
        for (const nxt of adjMap.get(curr) || []) {
          if (!visited.has(nxt)) {
            const nextPath = [...path, nxt];
            // BFS explores non-decreasing path lengths; the first path reaching maxLimit is guaranteed optimal.
            if (nextPath.length >= maxLimit) return nextPath;
            const nextVisited = new Set(visited);
            nextVisited.add(nxt);
            queue.push({ path: nextPath, visited: nextVisited });
          }
        }
      }
      return longest;
    };

    // Brandes Betweenness Centrality (normalized for directed graph)
    const betweenness = new Map<string, number>();
    graphNodeIds.forEach((id) => betweenness.set(id, 0));

    for (const s of graphNodeIds) {
      const S: string[] = [];
      const P = new Map<string, string[]>();
      const sigma = new Map<string, number>();
      const d = new Map<string, number>();

      graphNodeIds.forEach((v) => {
        P.set(v, []);
        sigma.set(v, 0);
        d.set(v, -1);
      });

      sigma.set(s, 1);
      d.set(s, 0);
      const Q = [s];
      let qHead = 0;

      while (qHead < Q.length) {
        const v = Q[qHead++];
        S.push(v);
        for (const w of outAdj.get(v) || []) {
          if (!d.has(w)) continue;
          if (d.get(w)! < 0) {
            Q.push(w);
            d.set(w, d.get(v)! + 1);
          }
          if (d.get(w)! === d.get(v)! + 1) {
            sigma.set(w, sigma.get(w)! + sigma.get(v)!);
            P.get(w)!.push(v);
          }
        }
      }

      const delta = new Map<string, number>();
      graphNodeIds.forEach((v) => delta.set(v, 0));

      while (S.length > 0) {
        const w = S.pop()!;
        for (const v of P.get(w) || []) {
          const c = (sigma.get(v)! / sigma.get(w)!) * (1 + delta.get(w)!);
          delta.set(v, delta.get(v)! + c);
        }
        if (w !== s) {
          betweenness.set(w, betweenness.get(w)! + delta.get(w)!);
        }
      }
    }

    const scale = N > 2 ? 1 / ((N - 1) * (N - 2)) : 1;
    graphNodeIds.forEach((id) => {
      betweenness.set(id, (betweenness.get(id) || 0) * scale);
    });

    // PageRank via Power Iteration (matching NetworkX / _pure_python_pagerank)
    const pagerank = new Map<string, number>();
    const alpha = 0.85;
    const initialPr = N > 0 ? 1 / N : 0;
    graphNodeIds.forEach((id) => pagerank.set(id, initialPr));

    if (E_unique > 0 && N > 0) {
      for (let iter = 0; iter < 200; iter++) {
        let danglingSum = 0;
        graphNodeIds.forEach((id) => {
          if ((outAdj.get(id) || []).length === 0) {
            danglingSum += pagerank.get(id) || 0;
          }
        });

        const nextPr = new Map<string, number>();
        graphNodeIds.forEach((id) => {
          let sum = 0;
          for (const inNeighbor of inAdj.get(id) || []) {
            const outDegree = (outAdj.get(inNeighbor) || []).length;
            if (outDegree > 0) {
              sum += (pagerank.get(inNeighbor) || 0) / outDegree;
            }
          }
          const val = (1 - alpha) / N + alpha * (sum + danglingSum / N);
          nextPr.set(id, val);
        });

        let diff = 0;
        graphNodeIds.forEach((id) => {
          diff += Math.abs((nextPr.get(id) || 0) - (pagerank.get(id) || 0));
          pagerank.set(id, nextPr.get(id) || 0);
        });
        if (diff < 1e-6) break;
      }
    }

    // Build metrics for each entity
    entities.forEach((entity) => {
      const directCallers = inAdj.get(entity.id) || [];
      const directDependencies = outAdj.get(entity.id) || [];
      const upstreamCallers = getReachableSorted(entity.id, inAdj);
      const downstreamDependents = getReachableSorted(entity.id, outAdj);

      const longestDownstream = getLongestPath(entity.id, outAdj);
      const longestUpstream = getLongestPath(entity.id, inAdj).reverse();

      const pathsThrough: string[][] = [];
      const seenTransitive = new Set<string>();
      for (const s of upstreamCallers.slice(0, 10)) {
        if (pathsThrough.length >= 3) break;
        for (const t of downstreamDependents.slice(0, 10)) {
          const p = getShortestPath(s, t, outAdj);
          if (p && p.slice(1, -1).includes(entity.id)) {
            const k = p.join('->');
            if (!seenTransitive.has(k)) {
              seenTransitive.add(k);
              pathsThrough.push(p);
              if (pathsThrough.length >= 3) break;
            }
          }
        }
      }

      componentMetrics[entity.id] = {
        component_id: entity.id,
        name: entity.name,
        type: entity.type,
        in_degree: directCallers.length,
        out_degree: directDependencies.length,
        total_degree: directCallers.length + directDependencies.length,
        betweenness_centrality: roundTo(betweenness.get(entity.id) || 0, 4),
        pagerank: roundTo(pagerank.get(entity.id) || 0, 4),
        direct_callers_count: directCallers.length,
        direct_callers: directCallers,
        direct_dependencies_count: directDependencies.length,
        direct_dependencies: directDependencies,
        incoming_relationship_count: incomingRelCounts.get(entity.id) || 0,
        outgoing_relationship_count: outgoingRelCounts.get(entity.id) || 0,
        upstream_callers_count: upstreamCallers.length,
        upstream_callers: upstreamCallers,
        downstream_dependents_count: downstreamDependents.length,
        downstream_dependents: downstreamDependents,
        max_dependency_depth: Math.max(0, longestDownstream.length - 1),
        max_propagation_depth: Math.max(0, longestUpstream.length - 1),
        longest_downstream_path: longestDownstream,
        longest_upstream_path: longestUpstream,
        transitive_paths_through: pathsThrough,
      };
    });

    // 2. Counterfactual Directed Single Point of Failure (SPOF) Analysis
    // Matches Python SpofService.detect_spofs:
    //   - Transit SPOF: removal of v permanently severs >= 1 directed path (s -> ... -> v -> ... -> t)
    //   - Shared Sink SPOF: Database/External System/terminal sink (out_degree == 0) with >= 2 DISTINCT direct callers
    const spofs: SpofAnalysis[] = [];
    if (N > 1) {
      const sortedAllNodeIds = [...graphNodeIds].sort();
      const descMap = new Map<string, string[]>();
      const ancMap = new Map<string, string[]>();
      for (const s of sortedAllNodeIds) {
        const desc = getReachableSorted(s, outAdj);
        descMap.set(s, desc);
        for (const t of desc) {
          let list = ancMap.get(t);
          if (!list) {
            list = [];
            ancMap.set(t, list);
          }
          list.push(s);
        }
      }

      for (const entity of entities) {
        const v = entity.id;
        // ancMap entries are populated iterating sortedAllNodeIds, so candSources is already sorted
        const candSources = ancMap.get(v) || [];
        const candTargetsList = descMap.get(v) || [];
        const candTargets = new Set(candTargetsList);

        const transitivelySeveredPairs: Array<[string, string]> = [];
        const transitivelySeveredTargets = new Set<string>();
        const affectedCallers = new Set<string>();
        const concreteSeveredPaths: string[][] = [];

        if (candSources.length > 0 && candTargets.size > 0) {
          for (const s of candSources) {
            const visitedWithoutV = getReachableSetExcluding(s, outAdj, v);
            for (const t of descMap.get(s) || []) {
              if (t !== v && candTargets.has(t) && !visitedWithoutV.has(t)) {
                transitivelySeveredPairs.push([s, t]);
                transitivelySeveredTargets.add(t);
                affectedCallers.add(s);
                if (concreteSeveredPaths.length < 6) {
                  const basePath = getShortestPath(s, t, outAdj);
                  if (basePath && basePath.includes(v)) {
                    concreteSeveredPaths.push(basePath);
                  }
                }
              }
            }
          }
        }

        const ancestors = new Set(componentMetrics[v]?.upstream_callers || []);
        const directCallers = inAdj.get(v) || [];
        const incomingRelCount = incomingRelCounts.get(v) || 0;

        // Evidence-based classification: separate runtime components from non-runtime code artifacts
        const compCls = classifyComponent(entity);
        const compCategory = compCls.component_category;
        const opEligible = compCls.operational_spof_eligible;

        const isTransitSpof = transitivelySeveredPairs.length > 0;
        const isSharedSinkSpof =
          (entity.type === 'Database' ||
            entity.type === 'External System' ||
            (outAdj.get(v) || []).length === 0) &&
          directCallers.length >= 2;

        const isStructuralArticulationPoint = isTransitSpof;
        const isDependencyCritical = isTransitSpof || isSharedSinkSpof;
        const isOperationalSpofCandidate = isDependencyCritical && opEligible;
        const isSpof = isOperationalSpofCandidate;

        let spofClassification: SpofClassification = 'NON_SPOF';
        if (isOperationalSpofCandidate) {
          spofClassification = 'OPERATIONAL_SPOF_CANDIDATE';
        } else if (isTransitSpof) {
          spofClassification = 'STRUCTURAL_ARTICULATION_ONLY';
        } else if (isSharedSinkSpof) {
          spofClassification = 'DEPENDENCY_CRITICAL_ARTIFACT';
        }

        let disconnectedCount = transitivelySeveredPairs.length;
        if (isSharedSinkSpof) {
          disconnectedCount += ancestors.size;
          for (const caller of directCallers.slice(0, 4)) {
            concreteSeveredPaths.push([caller, v]);
          }
        }

        const affectedIds = new Set<string>();
        if (isTransitSpof) {
          transitivelySeveredTargets.forEach((id) => affectedIds.add(id));
          affectedCallers.forEach((id) => affectedIds.add(id));
        }
        if (isSharedSinkSpof) {
          directCallers.forEach((id) => affectedIds.add(id));
          ancestors.forEach((id) => affectedIds.add(id));
        }

        const severedComponentIds = Array.from(affectedIds).sort();
        const severedComponentNames = severedComponentIds.map(
          (tid) => entityMap.get(tid)?.name || tid
        );

        let severity: SpofSeverity = 'NONE';
        let spofType = 'TRANSIT';
        if (isSharedSinkSpof && !isTransitSpof) {
          spofType = 'SHARED_DATASTORE';
        }
        let explanation: string;

        if (isSpof) {
          if (disconnectedCount >= 5 || (isSharedSinkSpof && directCallers.length >= 4)) {
            severity = 'CRITICAL';
          } else if (disconnectedCount >= 2 || directCallers.length >= 2) {
            severity = 'HIGH';
          } else {
            severity = 'MEDIUM';
          }

          if (spofType === 'SHARED_DATASTORE') {
            explanation = `Operational Shared-Sink SPOF Candidate: '${entity.name}' (${compCategory}) is a shared terminal node depended upon by ${directCallers.length} distinct caller(s): ${severedComponentNames
              .slice(0, 3)
              .join(', ')}${severedComponentNames.length > 3 ? ' and more' : ''}. (Derived from static topology; actual availability risk depends on deployment replication and failover.)`;
          } else {
            explanation = `Operational Transit SPOF Candidate: Counterfactual removal of '${entity.name}' (${compCategory}) severs ${disconnectedCount} directed static path(s), affecting ${severedComponentNames.length} distinct component(s): ${severedComponentNames
              .slice(0, 3)
              .join(', ')}${severedComponentNames.length > 3 ? ' and more' : ''}. (Derived from static topology; actual availability risk depends on runtime deployment and redundancy.)`;
          }
        } else if (spofClassification === 'STRUCTURAL_ARTICULATION_ONLY') {
          explanation = `Structural Articulation Point (Non-Runtime Artifact '${compCategory}'): '${entity.name}' bridges ${disconnectedCount} static dependency path(s), but is excluded from operational SPOF candidacy (${compCls.classification_reason}).`;
        } else if (spofClassification === 'DEPENDENCY_CRITICAL_ARTIFACT') {
          explanation = `Dependency-Critical Code Artifact ('${compCategory}'): '${entity.name}' is imported/shared by ${directCallers.length} distinct dependent(s), but is excluded from operational SPOF candidacy (${compCls.classification_reason}).`;
        } else {
          explanation = `Component '${entity.name}' has redundant alternative paths or is an edge leaf; static removal does not sever inter-component dependency workflows.`;
        }

        spofs.push({
          component_id: v,
          name: entity.name,
          type: entity.type,
          technology: entity.technology,
          component_category: compCategory,
          operational_spof_eligible: opEligible,
          spof_classification: spofClassification,
          is_structural_articulation_point: isStructuralArticulationPoint,
          is_dependency_critical: isDependencyCritical,
          is_operational_spof_candidate: isOperationalSpofCandidate,
          is_spof: isSpof,
          spof_type: spofType,
          disconnected_paths_count: disconnectedCount,
          affected_components_count: severedComponentIds.length,
          distinct_direct_callers_count: directCallers.length,
          incoming_relationship_count: incomingRelCount,
          severed_components: severedComponentIds,
          severed_component_names: severedComponentNames,
          severed_paths: concreteSeveredPaths,
          has_alternate_path: !isSpof,
          severity,
          explanation,
        });
      }
    }

    // 3. Cycle Detection & SCCs (Johnson's simple cycles + Tarjan's SCCs on G_dep)
    const sccs = this.findSCCs(graphNodeIds, outAdj);
    const sccCount = sccs.length;
    const cycles = this.findSimpleCycles(graphNodeIds, outAdj, 10);

    // Weakly connected components (P) on undirected view of G_dep
    const wccVisited = new Set<string>();
    let weaklyConnectedComponents = 0;
    for (const startId of graphNodeIds) {
      if (wccVisited.has(startId)) continue;
      weaklyConnectedComponents++;
      const q = [startId];
      let qHead = 0;
      wccVisited.add(startId);
      while (qHead < q.length) {
        const curr = q[qHead++];
        for (const nxt of outAdj.get(curr) || []) {
          if (!wccVisited.has(nxt)) {
            wccVisited.add(nxt);
            q.push(nxt);
          }
        }
        for (const prev of inAdj.get(curr) || []) {
          if (!wccVisited.has(prev)) {
            wccVisited.add(prev);
            q.push(prev);
          }
        }
      }
    }

    // Maximum dependency depth (DAG longest path or SCC condensation DAG longest path)
    let maxDepth = 0;
    if (N > 0) {
      if (cycles.length === 0) {
        maxDepth = this.dagLongestPathLength(graphNodeIds, outAdj);
      } else {
        const nodeToScc = new Map<string, string>();
        sccs.forEach((comp, idx) => {
          const cid = `scc-${idx}`;
          comp.forEach((nid) => nodeToScc.set(nid, cid));
        });
        const condNodes = sccs.map((_, idx) => `scc-${idx}`);
        const condAdj = new Map<string, string[]>();
        condNodes.forEach((cid) => condAdj.set(cid, []));
        for (const [u, targets] of outAdj.entries()) {
          const cu = nodeToScc.get(u)!;
          for (const v of targets) {
            const cv = nodeToScc.get(v)!;
            if (cu !== cv && !condAdj.get(cu)!.includes(cv)) {
              condAdj.get(cu)!.push(cv);
            }
          }
        }
        maxDepth = this.dagLongestPathLength(condNodes, condAdj);
      }
    }

    // 4. Complexity Analysis (evaluated on simple dependency graph G_dep = (V, E_dir) & undirected projection G_undir = (V, E_undir))
    const undirectedEdgeSet = new Set<string>();
    for (const [u, targets] of outAdj.entries()) {
      for (const v of targets) {
        const edgeKey = u <= v ? `${u}\u0000${v}` : `${v}\u0000${u}`;
        undirectedEdgeSet.add(edgeKey);
      }
    }
    const E_undirected = N > 0 ? undirectedEdgeSet.size : 0;
    const avgDegree = N > 0 ? roundHalfUp((2.0 * E_unique) / N, 2) : 0.0;
    const avgTotalDegree = avgDegree;
    const avgOutDegree = N > 0 ? roundHalfUp(E_unique / N, 2) : 0.0;
    const density = N > 1 ? roundTo(E_unique / (N * (N - 1)), 4) : 0.0;
    // Standard undirected graph cycle rank (circuit rank / first Betti number):
    // cycle_rank = E_undir - V + P (isolated vertices contribute 0: +1 to V and +1 to P)
    const cycleRank = N > 0 ? Math.max(0, E_undirected - N + weaklyConnectedComponents) : 0;

    let complexityPoints = 0.0;
    if (density > 0.20) complexityPoints += 3.0;
    else if (density > 0.12) complexityPoints += 2.0;
    else if (density > 0.06) complexityPoints += 1.0;

    if (cycleRank > 10) complexityPoints += 3.0;
    else if (cycleRank > 5) complexityPoints += 2.0;
    else if (cycleRank > 2) complexityPoints += 1.0;

    if (cycles.length > 0) complexityPoints += 3.0;

    if (maxDepth >= 5) complexityPoints += 2.0;
    else if (maxDepth >= 3) complexityPoints += 1.0;

    const complexityRating: ComplexityRating =
      complexityPoints >= 7.0 ? 'HIGH' : complexityPoints >= 3.5 ? 'MEDIUM' : 'LOW';

    const summaryParts = [
      `Architecture exhibits ${complexityRating} structural complexity (Density: ${(density * 100).toFixed(2)}%, Cycle Rank: ${cycleRank}).`,
    ];
    if (cycles.length > 0) {
      summaryParts.push(
        `ALERT: ${cycles.length} circular dependency chain(s) detected, introducing tight coupling and deadlock risks.`
      );
    }
    if (maxDepth >= 4) {
      summaryParts.push(
        `Deep dependency chains present (Maximum chain depth: ${maxDepth} tiers), increasing end-to-end latency and failure propagation.`
      );
    } else {
      summaryParts.push(
        `Dependency depth is well-contained (${maxDepth} tiers), allowing clean service isolation.`
      );
    }

    const formulaExplanation =
      N > 0
        ? `Dependency Graph Cycle Rank (Undirected Projection): cycle_rank = E - V + P = ${E_undirected} - ${N} + ${weaklyConnectedComponents} = ${cycleRank} (E_undir=${E_undirected}, E_dir=${E_unique})`
        : 'Dependency Graph Cycle Rank (Undirected Projection): cycle_rank = E - V + P = 0';

    const complexity: ComplexityAnalysis = {
      node_count: N,
      edge_count: E_unique,
      undirected_edge_count: E_undirected,
      cycle_rank: cycleRank,
      unique_dependency_pairs_count: E_unique,
      dependency_relationships_count: E_dep_records,
      total_relationships_count: E_total,
      average_degree: avgDegree,
      average_total_degree: avgTotalDegree,
      average_out_degree: avgOutDegree,
      density,
      cyclomatic_complexity: cycleRank,
      max_dependency_depth: maxDepth,
      cycles_count: cycles.length,
      simple_cycles: cycles,
      scc_count: sccCount,
      weakly_connected_components: weaklyConnectedComponents,
      formula_explanation: formulaExplanation,
      complexity_rating: complexityRating,
      summary: N > 0 ? summaryParts.join(' ') : 'Empty architecture with no components.',
      factors: {
        density_score: density,
        directed_edge_count: E_unique,
        undirected_edge_count: E_undirected,
        average_total_degree: avgTotalDegree,
        average_out_degree: avgOutDegree,
        cycle_rank: cycleRank,
        cyclomatic_number: cycleRank,
        cycles_penalty: cycles.length * 2.0,
        chain_depth: maxDepth,
        composite_complexity_points: roundTo(complexityPoints, 1),
      },
    };

    // 5. Critical Components (min-max normalized weights matching CriticalityService)
    const spofMap = new Map(spofs.map((s) => [s.component_id, s]));
    const metricValues = Object.values(componentMetrics);

    const normalize = (val: number, minVal: number, maxVal: number): number => {
      if (maxVal < 1e-9) return 0.0;
      if (maxVal - minVal < 1e-9) return 0.5;
      return Math.max(0.0, Math.min(1.0, (val - minVal) / (maxVal - minVal)));
    };

    const cbVals = metricValues.map((m) => m.betweenness_centrality);
    const prVals = metricValues.map((m) => m.pagerank);
    const inVals = metricValues.map((m) => m.in_degree);
    const blastVals = metricValues.map((m) => m.upstream_callers_count);

    const minCb = cbVals.length ? Math.min(...cbVals) : 0;
    const maxCb = cbVals.length ? Math.max(...cbVals) : 0;
    const minPr = prVals.length ? Math.min(...prVals) : 0;
    const maxPr = prVals.length ? Math.max(...prVals) : 0;
    const minIn = inVals.length ? Math.min(...inVals) : 0;
    const maxIn = inVals.length ? Math.max(...inVals) : 0;
    const minBlast = blastVals.length ? Math.min(...blastVals) : 0;
    const maxBlast = blastVals.length ? Math.max(...blastVals) : 0;

    const criticalComponents: CriticalComponent[] = entities
      .map((e) => {
        const m = componentMetrics[e.id];
        const spofInfo = spofMap.get(e.id);
        const isSpof = spofInfo?.is_spof || false;

        const normCb = normalize(m.betweenness_centrality, minCb, maxCb);
        const normPr = normalize(m.pagerank, minPr, maxPr);
        const normIn = normalize(m.in_degree, minIn, maxIn);
        const normBlast = normalize(m.upstream_callers_count, minBlast, maxBlast);
        const spofScore = isSpof ? 1.0 : 0.0;

        const score = roundTo(
          0.3 * normCb + 0.25 * normPr + 0.2 * normIn + 0.15 * normBlast + 0.1 * spofScore,
          4
        );

        const tier: RiskLevel =
          score >= 0.7 ? 'CRITICAL' : score >= 0.45 ? 'HIGH' : score >= 0.25 ? 'MEDIUM' : 'LOW';

        const evidence: string[] = [];
        if (normCb >= 0.6) {
          evidence.push(
            `High Betweenness Centrality (${m.betweenness_centrality.toFixed(4)}): Acts as a major transit bottleneck across architectural pathways.`
          );
        }
        if (normIn >= 0.6 || m.in_degree >= 3) {
          evidence.push(
            `Elevated Fan-In (${m.in_degree} direct callers): Multiple services depend directly on its continuous availability.`
          );
        }
        if (isSpof) {
          evidence.push(
            `Single Point of Failure: Structural removal severs ${spofInfo?.disconnected_paths_count ?? 'multiple'} dependent workflows.`
          );
        }
        if (m.upstream_callers_count >= 4 || normBlast >= 0.6) {
          evidence.push(
            `Wide Failure Impact (${m.upstream_callers_count} callers in blast radius): An outage propagates widely across the topology.`
          );
        }
        if (normPr >= 0.6) {
          evidence.push(
            `High PageRank (${m.pagerank.toFixed(4)}): Depended upon by other structurally significant services.`
          );
        }
        if (evidence.length === 0) {
          evidence.push('Normal peripheral component with low coupling and redundant routing.');
        }

        return {
          component_id: e.id,
          name: e.name,
          type: e.type,
          technology: e.technology || 'Generic',
          criticality_score: score,
          criticality_tier: tier,
          rank: 0,
          score_breakdown: {
            betweenness_factor: roundTo(normCb * 0.3, 4),
            pagerank_factor: roundTo(normPr * 0.25, 4),
            in_degree_factor: roundTo(normIn * 0.2, 4),
            blast_radius_factor: roundTo(normBlast * 0.15, 4),
            spof_factor: roundTo(spofScore * 0.1, 4),
          },
          evidence,
        };
      })
      .sort((a, b) => {
        if (b.criticality_score !== a.criticality_score) {
          return b.criticality_score - a.criticality_score;
        }
        return a.component_id.localeCompare(b.component_id);
      })
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    const critMap = new Map(criticalComponents.map((c) => [c.component_id, c]));

    // Identify cycle edges & cycle nodes
    const cycleEdges = new Set<string>();
    const cycleNodes = new Set<string>();
    for (const cyc of cycles) {
      cyc.forEach((nid) => cycleNodes.add(nid));
      for (let i = 0; i < cyc.length; i++) {
        const u = cyc[i];
        const v = cyc[(i + 1) % cyc.length];
        cycleEdges.add(`${u}\u0000${v}`);
      }
    }

    // 6. High-Risk Dependencies (evaluated once per unique (source, target) pair, preserving all supporting evidence)
    const highRiskDependencies: HighRiskDependency[] = [];
    for (const [pairKey, pairRels] of groupedPairs.entries()) {
      const rel = selectPrimaryRelationship(pairRels);
      const srcId = rel.source;
      const tgtId = rel.target;
      const srcEnt = entityMap.get(srcId);
      const tgtEnt = entityMap.get(tgtId);
      const srcName = srcEnt?.name || srcId;
      const tgtName = tgtEnt?.name || tgtId;

      const tgtCrit = critMap.get(tgtId);
      const tgtCritScore = tgtCrit ? tgtCrit.criticality_score : 0.2;
      const isTargetSpof = spofMap.get(tgtId)?.is_spof || false;
      const isInCycle = cycleEdges.has(pairKey);

      let riskScore = 0.15;
      const factors: string[] = [];

      if (isTargetSpof) {
        riskScore += 0.35;
        factors.push(
          `Target '${tgtName}' is a Single Point of Failure; disruption halts upstream processes.`
        );
      }
      if (tgtCrit && tgtCrit.criticality_tier === 'CRITICAL') {
        riskScore += 0.25;
        factors.push(
          `Dependent on top-tier Critical component '${tgtName}' (Score: ${tgtCritScore}).`
        );
      } else if (tgtCrit && tgtCrit.criticality_tier === 'HIGH') {
        riskScore += 0.15;
        factors.push(`Dependent on high-centrality service '${tgtName}'.`);
      }
      if (isInCycle) {
        riskScore += 0.3;
        factors.push(
          'Participates in a circular dependency loop, risking lock contention and recursion.'
        );
      }
      const tgtInDeg = (inAdj.get(tgtId) || []).length;
      if (tgtInDeg >= 4) {
        riskScore += 0.15;
        factors.push(
          `Target is heavily shared (${tgtInDeg} inbound connections), creating a concurrency bottleneck.`
        );
      }

      riskScore = roundTo(Math.min(1.0, riskScore), 3);
      const riskLevel: RiskLevel = classifyNormalizedRiskLevel(riskScore);

      if (factors.length === 0) {
        factors.push('Standard service-to-service communication with normal redundancy.');
      }

      let propPath = [srcId, tgtId];
      const srcAncestors = componentMetrics[srcId]?.upstream_callers || [];
      if (srcAncestors.length > 0) {
        const sp = getShortestPath(srcAncestors[0], srcId, outAdj);
        if (sp) propPath = [...sp, tgtId];
      }

      const supportingIds = pairRels.map((r) => r.id);
      const supportingTypes: ArchitectureRelationship['type'][] = [];
      const supportingProtocols: string[] = [];
      const supportingObs: SupportingEvidenceObservation[] = [];

      for (const r of pairRels) {
        if (!supportingTypes.includes(r.type)) supportingTypes.push(r.type);
        const proto = r.protocol || 'Default';
        if (!supportingProtocols.includes(proto)) supportingProtocols.push(proto);
        const ev = r.sourceEvidence;
        supportingObs.push({
          relationship_id: r.id,
          type: r.type,
          protocol: r.protocol,
          file: ev?.file,
          line: ev?.line,
          lineRange: ev?.lineRange || (ev?.line ? `${ev.line}` : undefined),
          method: ev?.method || ev?.extractionMethod || r.extractionMethod,
          confidence: r.confidence ?? ev?.confidence,
          snippet: ev?.snippet,
        });
      }

      highRiskDependencies.push({
        relationship_id: rel.id,
        source_id: srcId,
        source_name: srcName,
        target_id: tgtId,
        target_name: tgtName,
        type: rel.type,
        protocol: rel.protocol,
        supporting_relationship_ids: supportingIds,
        supporting_relationship_types: supportingTypes,
        supporting_protocols: supportingProtocols,
        supporting_relationship_count: pairRels.length,
        supporting_evidence: supportingObs,
        risk_level: riskLevel,
        risk_score: riskScore,
        risk_factors: factors,
        is_part_of_cycle: isInCycle,
        is_target_spof: isTargetSpof,
        target_criticality: tgtCritScore,
        propagation_path: propPath,
      });
    }

    highRiskDependencies.sort((a, b) => {
      if (b.risk_score !== a.risk_score) return b.risk_score - a.risk_score;
      if (a.source_id !== b.source_id) return a.source_id.localeCompare(b.source_id);
      return a.target_id.localeCompare(b.target_id);
    });

    // 7. Component Risk Summary placeholder (replaced below by canonical 7-dim local attribution)
    const componentRisks: Record<string, ComponentRiskSummary> = {};

    // 8. Top Insights
    const topInsights: string[] = [];
    if (criticalComponents.length > 0) {
      const topCrit = criticalComponents[0];
      topInsights.push(
        `Most Critical Service: '${topCrit.name}' (Score: ${topCrit.criticality_score.toFixed(2)}) due to ${topCrit.evidence
          .slice(0, 2)
          .map((ev) => ev.split(':')[0])
          .join(', ')}.`
      );
    }
    const trueSpofs = spofs.filter((s) => s.is_spof);
    if (trueSpofs.length > 0) {
      topInsights.push(
        `SPOF Alert: ${trueSpofs.length} component(s) act as structural Single Points of Failure, most severely '${trueSpofs[0].name}' whose loss severs ${trueSpofs[0].disconnected_paths_count} path(s).`
      );
    } else {
      topInsights.push('SPOF Check: No single points of failure detected; redundant routing exists.');
    }
    if (cycles.length > 0) {
      const cycleDesc = [...cycles[0], cycles[0][0]].join(' -> ');
      topInsights.push(`Circular Dependency: Detected cycle (${cycleDesc}), creating tight coupling.`);
    }
    const critDeps = highRiskDependencies.filter(
      (d) => d.risk_level === 'CRITICAL' || d.risk_level === 'HIGH'
    );
    if (critDeps.length > 0) {
      topInsights.push(
        `High-Risk Links: ${critDeps.length} relationship(s) exhibit elevated risk, headed by '${critDeps[0].source_name} -> ${critDeps[0].target_name}'.`
      );
    }
    topInsights.push(
      `Overall Architectural Complexity: ${complexityRating} (Density: ${(density * 100).toFixed(1)}%, Max Chain Depth: ${maxDepth} tiers).`
    );

    const prelimResult: Objective2AnalysisResult = {
      project_id: projectId,
      system_name: model.systemName,
      version: model.version || '1.0.0',
      analyzed_at: new Date().toISOString(),
      architecture: model,
      component_metrics: componentMetrics,
      critical_components: criticalComponents,
      spofs,
      high_risk_dependencies: highRiskDependencies,
      complexity,
      component_risks: componentRisks,
      top_insights: topInsights,
      analysis_schema_version: 'phase2.1-explainable-v1',
      is_legacy_record: false,
    };
    prelimResult.system_risk = UnifiedRiskEngine.computeUnifiedRisk(prelimResult, model);
    prelimResult.component_risks = UnifiedRiskEngine.buildComponentRiskSummaries(
      prelimResult,
      prelimResult.system_risk
    );
    return prelimResult;
  }
}
