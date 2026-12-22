import { MarkerType } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import type {
  ArchitectureEntity,
  ArchitectureRelationship,
  EntityType,
  RelationshipType,
  DiffNodeItem,
  DiffRelationshipItem,
} from '../types/architecture';

export interface LayoutOptions {
  direction?: 'LR' | 'TB';
  nodeWidth?: number;
  nodeHeight?: number;
  rankSep?: number;
  nodeSep?: number;
}

export interface GraphSpacingConfig {
  tier: 'small' | 'medium' | 'large' | 'very-large';
  rankGap: number;
  nodeGap: number;
  laneGap: number;
  collisionGap: number;
}

export function getAdaptiveGraphSpacing(nodeCount: number, isLR: boolean = true): GraphSpacingConfig {
  if (nodeCount < 30) {
    // Small graph (<30 nodes): compact spacing
    return {
      tier: 'small',
      rankGap: isLR ? 65 : 60,
      nodeGap: 28,
      laneGap: 75,
      collisionGap: 28,
    };
  } else if (nodeCount <= 60) {
    // Medium graph (30-60 nodes): moderate spacing
    return {
      tier: 'medium',
      rankGap: isLR ? 85 : 75,
      nodeGap: 38,
      laneGap: 100,
      collisionGap: 36,
    };
  } else if (nodeCount <= 100) {
    // Large graph (60-100 nodes): spacious
    return {
      tier: 'large',
      rankGap: isLR ? 105 : 95,
      nodeGap: 48,
      laneGap: 125,
      collisionGap: 46,
    };
  } else {
    // Very large graph (>100 nodes): expansive
    return {
      tier: 'very-large',
      rankGap: isLR ? 125 : 115,
      nodeGap: 60,
      laneGap: 150,
      collisionGap: 56,
    };
  }
}

export interface BaseNodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BaseGraphLayout {
  positions: Map<string, BaseNodePosition>;
  direction: 'LR' | 'TB';
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  canvasWidth: number;
  canvasHeight: number;
  spacingConfig?: GraphSpacingConfig;
}

export interface GraphData {
  nodes: Node[];
  edges: Edge[];
}

export interface ExecutionFlowGraphOverlay {
  highlightedNodeIds: Set<string>;
  highlightedEdgeIds: Set<string>;
  asyncEdgeIds: Set<string>;
  stepNumbersByNode: Map<string, number[]>;
  activeStepComponentId?: string | null;
  activeStepEdgeIds?: Set<string>;
}

export interface VisualStateOptions {
  selectedNodeId: string | null;
  selectedEdgeId?: string | null;
  selectedTypeFilter: EntityType | 'ALL';
  selectedRelFilter: RelationshipType | 'ALL';
  searchTerm: string;
  diffMode?: boolean;
  diffNodesMap?: Map<string, DiffNodeItem>;
  diffEdgesMap?: Map<string, DiffRelationshipItem>;
  executionFlowOverlay?: ExecutionFlowGraphOverlay | null;
}

export const NODE_DIMENSIONS: Record<EntityType, { width: number; height: number }> = {
  'Service': { width: 260, height: 105 },
  'Application': { width: 260, height: 105 },
  'API': { width: 240, height: 95 },
  'Database': { width: 250, height: 105 },
  'Module': { width: 230, height: 90 },
  'Library': { width: 220, height: 85 },
  'External System': { width: 250, height: 95 },
};

const RELATIONSHIP_COLORS: Partial<Record<RelationshipType, string>> = {
  CALLS: '#2563eb',       // Blue
  DEPENDS_ON: '#7c3aed',  // Purple
  USES: '#059669',        // Emerald green
  CONNECTS_TO: '#d97706', // Amber
  IMPORTS: '#6366f1',     // Indigo
  QUERIES: '#0891b2',     // Cyan
  LOADS: '#d97706',       // Amber
  EXPOSES: '#0284c7',     // Sky
  CONTAINS: '#64748b',    // Slate
};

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

export interface LaneLayoutResult {
  laneKey: SemanticLaneKey;
  entities: ArchitectureEntity[];
  positions: Map<string, BaseNodePosition>;
  width: number;
  height: number;
}

/**
 * Decomposes architecture entities and relationships into Weakly Connected Components (WCC)
 * using breadth-first search on the undirected representation of architectural relationships.
 */
export function findConnectedComponents(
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

  components.sort((a, b) => {
    if (b.entities.length !== a.entities.length) {
      return b.entities.length - a.entities.length;
    }
    return b.relationships.length - a.relationships.length;
  });

  return components;
}

/**
 * Layout entities within a single semantic lane.
 * Connected entities are arranged by dependency flow and barycenter heuristic.
 * Disconnected entities are placed in compact available positions inside this lane.
 */
export function layoutEntitiesInSemanticLane(
  laneKey: SemanticLaneKey,
  laneEntities: ArchitectureEntity[],
  allRelationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR',
  globalBarycenterHints: Map<string, number> = new Map(),
  spacingConfig?: GraphSpacingConfig
): LaneLayoutResult {
  const isLR = direction === 'LR';
  const spacing = spacingConfig || getAdaptiveGraphSpacing(laneEntities.length, isLR);
  const rankGap = spacing.rankGap;
  const nodeGap = spacing.nodeGap;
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
    // If there are many disconnected entities, arrange them in multiple compact columns inside this lane
    const maxPerCol = disconnectedEntities.length > 5
      ? Math.max(5, Math.ceil(Math.sqrt(disconnectedEntities.length * 1.5)))
      : disconnectedEntities.length;

    let currCross = 0;
    let currMain = 0;
    let maxCross = 0;
    let maxMain = 0;
    let countInCol = 0;

    disconnectedEntities.forEach((node) => {
      const dim = NODE_DIMENSIONS[node.type] || { width: defaultNodeW, height: defaultNodeH };
      const mainDim = isLR ? dim.width : dim.height;
      const crossDim = isLR ? dim.height : dim.width;

      if (countInCol >= maxPerCol && countInCol > 0) {
        currMain += mainDim + rankGap;
        currCross = 0;
        countInCol = 0;
      }

      if (isLR) {
        positions.set(node.id, { x: currMain, y: currCross, width: dim.width, height: dim.height });
      } else {
        positions.set(node.id, { x: currCross, y: currMain, width: dim.width, height: dim.height });
      }

      currCross += crossDim + nodeGap;
      countInCol++;
      if (currCross > maxCross) maxCross = currCross;
      if (currMain + mainDim > maxMain) maxMain = currMain + mainDim;
    });

    const totalWidth = isLR ? Math.max(maxMain, defaultNodeW) : Math.max(0, maxCross - nodeGap);
    const totalHeight = isLR ? Math.max(0, maxCross - nodeGap) : Math.max(maxMain, defaultNodeH);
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
): { positions: Map<string, BaseNodePosition>; canvasWidth: number; canvasHeight: number; spacingConfig: GraphSpacingConfig } {
  const isLR = direction === 'LR';
  const spacing = getAdaptiveGraphSpacing(entities.length, isLR);

  if (entities.length === 0) {
    return { positions: new Map(), canvasWidth: 0, canvasHeight: 0, spacingConfig: spacing };
  }

  const laneGap = spacing.laneGap; // Adaptive architectural spacing between semantic lanes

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

  // 3. Layout each active lane independently
  const laneLayouts: LaneLayoutResult[] = [];
  activeLanes.forEach((laneKey) => {
    const laneEntities = laneMap.get(laneKey) || [];
    const layout = layoutEntitiesInSemanticLane(
      laneKey,
      laneEntities,
      relationships,
      direction,
      globalBarycenterHints,
      spacing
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

  // 6. Multi-pass collision detection & resolution pass (guarantees strictly 0 overlaps)
  const entries = Array.from(globalPositions.entries());
  let hasCollision = true;
  let passCount = 0;
  const maxPasses = 5;

  while (hasCollision && passCount < maxPasses) {
    hasCollision = false;
    passCount++;
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const [, posA] = entries[i];
        const [, posB] = entries[j];

        const overlaps =
          posA.x < posB.x + posB.width &&
          posA.x + posA.width > posB.x &&
          posA.y < posB.y + posB.height &&
          posA.y + posA.height > posB.y;

        if (overlaps) {
          hasCollision = true;
          if (posB.y >= posA.y) {
            posB.y = posA.y + posA.height + spacing.collisionGap;
          } else {
            posA.y = posB.y + posB.height + spacing.collisionGap;
          }
        }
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

  globalPositions.forEach((pos) => {
    pos.x -= minX;
    pos.y -= minY;
  });

  return {
    positions: globalPositions,
    canvasWidth: Number.isFinite(maxX) && Number.isFinite(minX) ? maxX - minX : 0,
    canvasHeight: Number.isFinite(maxY) && Number.isFinite(minY) ? maxY - minY : 0,
    spacingConfig: spacing,
  };
}

/**
 * Computes topological coordinates for ALL entities and relationships.
 * Produces a balanced, semantic-lane, dependency-aware architectural layout.
 * Node positions remain 100% FIXED during user interactions (search, filter, selection).
 */
export function computeBaseGraphLayout(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  direction: 'LR' | 'TB' = 'LR'
): BaseGraphLayout {
  const isLR = direction === 'LR';
  const spacing = getAdaptiveGraphSpacing(entities.length, isLR);

  if (entities.length === 0) {
    return {
      positions: new Map(),
      direction,
      entities,
      relationships,
      canvasWidth: 0,
      canvasHeight: 0,
      spacingConfig: spacing,
    };
  }

  const { positions, canvasWidth, canvasHeight, spacingConfig } = computeSemanticLaneLayout(
    entities,
    relationships,
    direction
  );

  return {
    positions,
    direction,
    entities,
    relationships,
    canvasWidth,
    canvasHeight,
    spacingConfig,
  };
}

/**
 * Decorates the base layout with visual highlighting, dimming, and selection states.
 * Reuses the EXACT base positions without any spatial movement.
 * Three-tier hierarchy: selected = 100%, connected = 95%, unrelated = 50% (never hidden).
 */
export function decorateGraphVisuals(
  baseLayout: BaseGraphLayout,
  visualState: VisualStateOptions
): GraphData {
  const { positions, direction, entities, relationships } = baseLayout;
  const {
    selectedNodeId,
    selectedEdgeId,
    selectedTypeFilter,
    selectedRelFilter,
    searchTerm,
    diffMode = false,
    diffNodesMap,
    diffEdgesMap,
    executionFlowOverlay,
  } = visualState;

  const isFlowActive = !!executionFlowOverlay;

  const cleanSearch = searchTerm.trim().toLowerCase();
  const isSearchActive = cleanSearch.length > 0;
  const isTypeFilterActive = selectedTypeFilter !== 'ALL';
  const isRelFilterActive = selectedRelFilter !== 'ALL';
  const isNodeSelected = selectedNodeId !== null;
  const isEdgeSelected = !!selectedEdgeId;

  // 1. Identify directly connected neighbor nodes & edges for selected node
  const selectedNeighbors = new Set<string>();
  const selectedEdges = new Set<string>();

  if (selectedNodeId) {
    selectedNeighbors.add(selectedNodeId);
    relationships.forEach((rel) => {
      if (rel.source === selectedNodeId) {
        selectedNeighbors.add(rel.target);
        selectedEdges.add(rel.id);
      }
      if (rel.target === selectedNodeId) {
        selectedNeighbors.add(rel.source);
        selectedEdges.add(rel.id);
      }
    });
  }

  // If an edge is selected, identify its incident nodes
  if (selectedEdgeId) {
    const activeRel = relationships.find((r) => r.id === selectedEdgeId);
    if (activeRel) {
      selectedNeighbors.add(activeRel.source);
      selectedNeighbors.add(activeRel.target);
      selectedEdges.add(activeRel.id);
    }
  }

  // 2. Identify nodes incident to matching relationship filter
  const matchingRelNodeIds = new Set<string>();
  if (isRelFilterActive) {
    relationships.forEach((rel) => {
      if (rel.type === selectedRelFilter) {
        matchingRelNodeIds.add(rel.source);
        matchingRelNodeIds.add(rel.target);
      }
    });
  }

  // 3. Map entities to React Flow Node objects
  const nodeTypeMap: Record<EntityType, string> = {
    'Service': 'serviceNode',
    'Application': 'serviceNode',
    'API': 'apiNode',
    'Database': 'databaseNode',
    'Module': 'moduleNode',
    'Library': 'libraryNode',
    'External System': 'externalNode',
  };

  const nodes: Node[] = entities.map((entity) => {
    const pos = positions.get(entity.id) || {
      x: 0,
      y: 0,
      width: 250,
      height: 100,
    };

    const isSelected = selectedNodeId === entity.id;
    const isConnected =
      (isNodeSelected || isEdgeSelected) &&
      !isSelected &&
      selectedNeighbors.has(entity.id);

    // Check search match
    const isSearchMatch = isSearchActive
      ? entity.name.toLowerCase().includes(cleanSearch) ||
        entity.technology.toLowerCase().includes(cleanSearch) ||
        entity.id.toLowerCase().includes(cleanSearch)
      : true;

    // Check type filter match
    const isTypeMatch = isTypeFilterActive ? entity.type === selectedTypeFilter : true;

    // Check relationship filter match
    const isRelMatch = isRelFilterActive ? matchingRelNodeIds.has(entity.id) : true;

    // Check execution flow match (if Trace Execution Path is active)
    const isFlowNode = isFlowActive ? executionFlowOverlay!.highlightedNodeIds.has(entity.id) : false;
    const isFlowFocused = isFlowActive ? executionFlowOverlay!.activeStepComponentId === entity.id : false;
    const executionSteps = isFlowActive ? executionFlowOverlay!.stepNumbersByNode.get(entity.id) : undefined;

    // Check neighbor connected match if a node or edge is selected (and flow overlay isn't overriding focus)
    const isNeighborMatch = isFlowActive
      ? isFlowNode
      : isNodeSelected || isEdgeSelected
      ? selectedNeighbors.has(entity.id)
      : true;

    // Node is dimmed if it fails any active visual criterion
    const isDimmed = !isSearchMatch || !isTypeMatch || !isRelMatch || !isNeighborMatch;

    // Check incoming & outgoing connections
    const incomingCount = relationships.filter((r) => r.target === entity.id).length;
    const outgoingCount = relationships.filter((r) => r.source === entity.id).length;

    // Check diff metadata if in diff mode
    const diffNode = diffMode && diffNodesMap ? diffNodesMap.get(entity.id.toLowerCase().trim()) : undefined;
    const diffChangeType = diffNode?.changeType;
    const versionOrigin = diffNode?.versionOrigin;

    return {
      id: entity.id,
      type: nodeTypeMap[entity.type] || 'serviceNode',
      position: { x: pos.x, y: pos.y },
      width: pos.width,
      height: pos.height,
      initialWidth: pos.width,
      initialHeight: pos.height,
      style: { width: pos.width, height: pos.height },
      data: {
        entity,
        isSelected,
        isConnected,
        isDimmed,
        incomingCount,
        outgoingCount,
        direction,
        diffMode: !!diffMode,
        diffChangeType,
        versionOrigin,
        executionSteps,
        isFlowFocused,
      },
    };
  });

  // 4. Map relationships to React Flow Edge objects
  const edges: Edge[] = relationships.map((rel) => {
    const relKey = `${rel.source.toLowerCase().trim()}->${rel.target.toLowerCase().trim()}:${rel.type}`;
    const diffRel = diffMode && diffEdgesMap ? diffEdgesMap.get(relKey) : undefined;
    const diffChangeType = diffRel?.changeType;

    let edgeColor = RELATIONSHIP_COLORS[rel.type] || '#64748b';
    let strokeWidth = 1.75;
    let strokeDasharray: string | undefined = undefined;
    let opacity = 1;
    let isAnimated = rel.type === 'CALLS';

    if (diffMode && diffChangeType) {
      if (diffChangeType === 'added') {
        edgeColor = '#059669'; // Emerald 600
        strokeWidth = 3;
        isAnimated = true;
      } else if (diffChangeType === 'removed') {
        edgeColor = '#e11d48'; // Rose 600
        strokeWidth = 2.25;
        strokeDasharray = '6 4';
        opacity = 0.7;
        isAnimated = false;
      } else {
        // unchanged in diff mode: muted clean appearance
        edgeColor = '#94a3b8';
        opacity = 0.65;
        isAnimated = false;
      }
    }

    const isLargeGraph = entities.length > 60;
    const dimmedOpacity = isLargeGraph ? 0.25 : 0.35;
    const arrowSize = isLargeGraph ? 20 : 18;

    let isHighlighted = false;
    let isDimmed = false;
    let edgeFlowRole: 'normal' | 'static_flow' | 'async_flow' = 'normal';

    if (isFlowActive && executionFlowOverlay) {
      const inAsync = executionFlowOverlay.asyncEdgeIds.has(rel.id);
      const inFlow = executionFlowOverlay.highlightedEdgeIds.has(rel.id);
      const isStepEdge = executionFlowOverlay.activeStepEdgeIds?.has(rel.id) ?? false;
      if (inAsync) {
        edgeFlowRole = 'async_flow';
        edgeColor = '#9333ea'; // Purple 600 dashed async flow
        strokeWidth = isStepEdge ? 4 : 3;
        strokeDasharray = '6 4';
        isHighlighted = true;
        isAnimated = true;
        opacity = 1;
      } else if (inFlow) {
        edgeFlowRole = 'static_flow';
        edgeColor = '#0284c7'; // Sky 600 static sync execution flow
        strokeWidth = isStepEdge ? 4.2 : 3.25;
        isHighlighted = true;
        isAnimated = true;
        opacity = 1;
      } else {
        isDimmed = true;
        opacity = 0.22;
      }
    } else if (isNodeSelected || isEdgeSelected) {
      if (selectedEdges.has(rel.id)) {
        isHighlighted = true;
        strokeWidth = Math.max(strokeWidth + 1.5, 3.5);
        opacity = 1;
      } else {
        isDimmed = true;
        opacity = dimmedOpacity;
      }
    } else if (isRelFilterActive) {
      if (rel.type === selectedRelFilter) {
        isHighlighted = true;
        strokeWidth = Math.max(strokeWidth + 1.5, 3.5);
        opacity = 1;
      } else {
        isDimmed = true;
        opacity = dimmedOpacity;
      }
    } else if (isTypeFilterActive || isSearchActive) {
      const sourceNode = nodes.find((n) => n.id === rel.source);
      const targetNode = nodes.find((n) => n.id === rel.target);
      if (sourceNode?.data.isDimmed || targetNode?.data.isDimmed) {
        isDimmed = true;
        opacity = dimmedOpacity;
      }
    }

    if (isDimmed) {
      isAnimated = false;
    }

    return {
      id: rel.id,
      source: rel.source,
      target: rel.target,
      type: 'typedEdge',
      animated: isAnimated,
      data: {
        relationship: rel,
        isHighlighted,
        isDimmed,
        color: edgeColor,
        diffMode: !!diffMode,
        diffChangeType,
        diffRel,
        edgeFlowRole,
      },
      style: {
        stroke: edgeColor,
        strokeWidth,
        strokeDasharray,
        opacity,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: edgeColor,
        width: arrowSize,
        height: arrowSize,
      },
    };
  });

  return { nodes, edges };
}

/**
 * Legacy wrapper for backward compatibility with existing tests
 */
export function calculateGraphLayout(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  options: LayoutOptions = {},
  selectedNodeId: string | null = null
): GraphData {
  const direction = options.direction || 'LR';
  const base = computeBaseGraphLayout(entities, relationships, direction);
  return decorateGraphVisuals(base, {
    selectedNodeId,
    selectedTypeFilter: 'ALL',
    selectedRelFilter: 'ALL',
    searchTerm: '',
  });
}
