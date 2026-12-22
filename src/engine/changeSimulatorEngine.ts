import type {
  ArchitectureModel,
  ArchitectureEntity,
  ArchitectureRelationship,
  ArchitectureStats,
  Objective2AnalysisResult,
  ProposedChange,
  DimensionDeltaItem,
  ModeledRiskFactor,
  SequentialSimulationStep,
  ChangeSimulationResult,
  ChangeStoryStep,
  RiskLevel,
} from '../types/architecture';
import { Objective2AnalysisEngine } from './objective2AnalysisEngine';
import { GraphProjectionService } from './graphProjectionService';
import { UnifiedRiskEngine, roundHalfUp } from './unifiedRiskEngine';

export const ALLOWED_CHANGE_ACTIONS = [
  'add_component',
  'remove_component',
  'add_dependency',
  'remove_dependency',
] as const;

export const SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE =
  'These values represent sequential modeled changes in structural risk under the selected mutation order. ' +
  'They do not establish independent or real-world causal effects. ' +
  'Interactions between mutations may affect subsequent deltas.';

export class SimulationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimulationValidationError';
  }
}

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

/**
 * Pure TypeScript FIPS 180-4 SHA-256 hex digest (Browser + Node safe, matches Python hashlib.sha256).
 */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function deterministicSimId(prefix: string, stepIndex: number, seed: string): string {
  const digest = sha256Hex(`${prefix}|${stepIndex}|${seed}`).slice(0, 8);
  return `${prefix}-${stepIndex}-${digest}`;
}

export function recalculateArchitectureStats(
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[]
): ArchitectureStats {
  return {
    services: entities.filter((e) => e.type === 'Service' || e.type === 'Application').length,
    apis: entities.filter((e) => e.type === 'API').length,
    databases: entities.filter((e) => e.type === 'Database' || (e.type as string) === 'Queue').length,
    modules: entities.filter((e) => e.type === 'Module' || (e.type as string) === 'Package').length,
    libraries: entities.filter((e) => e.type === 'Library').length,
    externalSystems: entities.filter((e) => e.type === 'External System').length,
    totalEntities: entities.length,
    totalRelationships: relationships.length,
    detectedCount: entities.filter((e) => e.source === 'Detected').length,
    userProvidedCount: entities.filter((e) => e.source === 'User-provided').length,
  };
}

function coerceEntity(rawComp: any, stepIndex: number, systemName: string): ArchitectureEntity {
  if (!rawComp || typeof rawComp !== 'object' || Array.isArray(rawComp)) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Malformed add_component payload: 'component' object is required.`
    );
  }
  const name = rawComp.name;
  const compType = rawComp.type;
  if (typeof name !== 'string' || !name.trim()) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Malformed add_component payload: non-empty component 'name' is required.`
    );
  }
  if (typeof compType !== 'string' || !compType.trim()) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Malformed add_component payload: non-empty component 'type' is required.`
    );
  }
  if (rawComp.id !== undefined && rawComp.id !== null && typeof rawComp.id !== 'string') {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Malformed add_component payload: component 'id' must be a string.`
    );
  }
  const compId =
    typeof rawComp.id === 'string' && rawComp.id.trim()
      ? rawComp.id.trim()
      : deterministicSimId('sim-comp', stepIndex, `${systemName}|${name.trim()}|${compType.trim()}`);

  return {
    ...deepClone(rawComp),
    id: compId,
    name: name.trim(),
    type: compType.trim() as ArchitectureEntity['type'],
    technology: rawComp.technology || 'Generic',
    source: rawComp.source || 'User-provided',
  };
}

function coerceRelationship(rawRel: any, stepIndex: number): ArchitectureRelationship {
  if (!rawRel || typeof rawRel !== 'object' || Array.isArray(rawRel)) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Malformed add_dependency payload: 'relationship' object is required.`
    );
  }
  const src = rawRel.source;
  const tgt = rawRel.target;
  const rtype = rawRel.type;
  if (typeof src !== 'string' || !src.trim()) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Missing source component ID in add_dependency.`
    );
  }
  if (typeof tgt !== 'string' || !tgt.trim()) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Missing target component ID in add_dependency.`
    );
  }
  if (typeof rtype !== 'string' || !rtype.trim()) {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Missing relationship 'type' in add_dependency.`
    );
  }
  if (rawRel.id !== undefined && rawRel.id !== null && typeof rawRel.id !== 'string') {
    throw new SimulationValidationError(
      `Step ${stepIndex}: Malformed add_dependency payload: relationship 'id' must be a string.`
    );
  }
  const proto = rawRel.protocol || '';
  const relId =
    typeof rawRel.id === 'string' && rawRel.id.trim()
      ? rawRel.id.trim()
      : deterministicSimId('sim-rel', stepIndex, `${src.trim()}|${tgt.trim()}|${rtype.trim()}|${proto}`);

  return {
    ...deepClone(rawRel),
    id: relId,
    source: src.trim(),
    target: tgt.trim(),
    type: rtype.trim() as ArchitectureRelationship['type'],
  };
}

function extractDimensionMap(analysis: Objective2AnalysisResult): Map<string, { name: string; score: number }> {
  const out = new Map<string, { name: string; score: number }>();
  if (analysis.system_risk?.dimensions) {
    for (const d of analysis.system_risk.dimensions) {
      out.set(d.key, { name: d.label, score: Number(d.weighted_score) });
    }
  }
  return out;
}

function computeStepDimensionChanges(
  prevDims: Map<string, { name: string; score: number }>,
  currDims: Map<string, { name: string; score: number }>
): DimensionDeltaItem[] {
  const changes: DimensionDeltaItem[] = [];
  currDims.forEach(({ name, score: currRaw }, key) => {
    const prevVal = roundHalfUp(prevDims.get(key)?.score ?? 0, 2);
    const currVal = roundHalfUp(currRaw, 2);
    const delta = roundHalfUp(currVal - prevVal, 1);
    if (Math.abs(delta) >= 0.05) {
      changes.push({
        key,
        name,
        previous_score: prevVal,
        current_score: currVal,
        delta,
      });
    }
  });
  return changes;
}

function buildStepFactorAndExplanation(
  stepIndex: number,
  action: string,
  affectedTarget: string,
  prevScore: number,
  currScore: number,
  stepDelta: number,
  dimChanges: DimensionDeltaItem[],
  stepBroken: Array<{ callerName: string; missingTargetName: string }>
): { factor: string; explanation: string } {
  const actionLabels: Record<string, string> = {
    add_component: 'Add Component',
    remove_component: 'Remove Component',
    add_dependency: 'Add Dependency',
    remove_dependency: 'Remove Dependency',
  };
  const actionLabel = actionLabels[action] || action;

  const dimTag = (dim: DimensionDeltaItem): string => {
    if (dim.key === 'coupling') {
      return dim.delta > 0 ? 'Increased Dependency Coupling' : 'Reduced Dependency Coupling';
    }
    if (dim.key === 'spof') {
      return dim.delta > 0 ? 'SPOF Exposure Increased' : 'SPOF Exposure Reduced';
    }
    if (dim.key === 'cycles') {
      return dim.delta > 0 ? 'Cycle Risk Increased' : 'Cycle Risk Resolved';
    }
    if (dim.key === 'external_exposure') {
      return dim.delta > 0 ? 'External Exposure Added' : 'External Exposure Reduced';
    }
    if (dim.key === 'criticality') {
      return dim.delta > 0 ? 'Centrality Concentration Increased' : 'Centrality Concentration Reduced';
    }
    if (dim.key === 'depth_propagation') {
      return dim.delta > 0 ? 'Dependency Depth Increased' : 'Dependency Depth Reduced';
    }
    if (dim.key === 'broken_fragile') {
      return dim.delta > 0
        ? 'Broken/Fragile Dependency Risk Increased'
        : 'Broken/Fragile Dependency Risk Reduced';
    }
    return dim.name;
  };

  const rankedDims = [...dimChanges].sort((a, b) => {
    const diff = Math.abs(b.delta) - Math.abs(a.delta);
    if (Math.abs(diff) > 1e-9) return diff;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
  const tags: string[] = [];
  if (stepBroken.length > 0 && stepDelta > 0) {
    tags.push('Broken Required Dependency Detected');
  }
  for (const d of rankedDims.slice(0, 2)) {
    const tag = dimTag(d);
    if (!tags.includes(tag)) tags.push(tag);
  }
  const couplingDim = rankedDims.find((d) => d.key === 'coupling');
  if (couplingDim && !tags.includes(dimTag(couplingDim))) {
    tags.push(dimTag(couplingDim));
  }

  const driverTag = tags.length > 0 ? tags.join(' & ') : 'No Net Dimension Shift';

  const factor = `Step ${stepIndex}: ${actionLabel} — ${driverTag}`;
  const dimSummary =
    dimChanges.length > 0
      ? dimChanges.map((d) => `${d.name} (${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(1)} pts)`).join(', ')
      : 'no measurable shift across canonical dimensions';

  const modeledActionNote =
    action === 'remove_dependency'
      ? `Modeled decoupling of ${affectedTarget}`
      : action === 'remove_component'
      ? `Modeled decommissioning of ${affectedTarget}`
      : action === 'add_dependency'
      ? `Modeled new dependency ${affectedTarget}`
      : `Modeled addition of ${affectedTarget}`;

  const deltaStr = `${stepDelta >= 0 ? '+' : ''}${stepDelta.toFixed(1)}`;
  const explanation =
    stepBroken.length > 0
      ? `${modeledActionNote} shifted canonical Objective 2 risk from ${prevScore.toFixed(1)} to ${currScore.toFixed(1)} (${deltaStr} pts); ${dimSummary}. Caller-breakage exposure alert (tracked separately): ${stepBroken
          .map((b) => `"${b.callerName}" missing "${b.missingTargetName}"`)
          .join(', ')}.`
      : `${modeledActionNote} shifted canonical Objective 2 risk from ${prevScore.toFixed(1)} to ${currScore.toFixed(1)} (${deltaStr} pts); primary modeled shifts: ${dimSummary}.`;

  return { factor, explanation };
}

export class ChangeSimulatorEngine {
  /**
   * Executes a sequential, deterministic Objective 3 hypothetical change simulation.
   * GUARANTEE: Never mutates currentArchitecture, snapshots, or repository files.
   */
  static simulateChange(
    currentArchitecture: ArchitectureModel,
    changes: ProposedChange[],
    projectId: string = 'sim-run'
  ): ChangeSimulationResult {
    if (!currentArchitecture || !Array.isArray(currentArchitecture.entities)) {
      throw new SimulationValidationError('Current architecture must provide a valid entities list.');
    }
    if (!Array.isArray(changes)) {
      throw new SimulationValidationError('Proposed changes must be an array of mutation objects.');
    }

    // Validate item structure upfront
    for (let i = 0; i < changes.length; i++) {
      const c = changes[i];
      if (!c || typeof c !== 'object' || Array.isArray(c) || typeof c.action !== 'string') {
        throw new SimulationValidationError(
          `Step ${i + 1}: Malformed mutation payload: 'action' string is required.`
        );
      }
    }

    // 1. Baseline evaluation M_0 (computed once)
    const baselineCopy = deepClone(currentArchitecture);
    const currentAnalysis = Objective2AnalysisEngine.analyzeArchitecture(
      baselineCopy,
      `${projectId}-baseline`
    );
    if (!currentAnalysis.system_risk) {
      currentAnalysis.system_risk = UnifiedRiskEngine.computeUnifiedRisk(currentAnalysis, baselineCopy);
    }

    const r0 = roundHalfUp(currentAnalysis.system_risk.score, 1);
    const sev0: RiskLevel = currentAnalysis.system_risk.risk_level;

    // 2. Empty mutation list fast-path (Decision 2): single evaluation, 0 delta, empty ledger
    if (changes.length === 0) {
      const hypoNoop = deepClone(currentArchitecture);
      hypoNoop.stats = recalculateArchitectureStats(hypoNoop.entities, hypoNoop.relationships);
      const hypoAnalysisNoop = deepClone(currentAnalysis);
      return {
        current_architecture: currentArchitecture,
        hypothetical_architecture: hypoNoop,
        current_analysis: currentAnalysis,
        hypothetical_analysis: hypoAnalysisNoop,
        directly_affected_nodes: [],
        indirectly_affected_nodes: [],
        propagation_paths: [],
        current_risk_score: r0,
        hypothetical_risk_score: r0,
        risk_delta: 0.0,
        current_severity: sev0,
        hypothetical_severity: sev0,
        modeled_risk_ledger: [],
        causal_risk_ledger: [],
        sequential_steps: [],
        aggregate_dimension_deltas: [],
        attribution_methodology_note: SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
        is_order_dependent: true,
        change_story: [
          {
            step: 1,
            title: 'No-Op Baseline Evaluation',
            description: 'Zero proposed mutations staged; baseline architecture and risk score remain unchanged.',
            category: 'Scope & Staging',
          },
        ],
        broken_dependencies: [],
        caller_breakage_exposure: UnifiedRiskEngine.computeCallerBreakageExposure(r0, r0, []),
        recommended_checks: ['No mutations staged; baseline architecture remains unchanged.'],
        why_risk_changed:
          'No proposed changes were provided; modeled baseline structural risk remains unchanged (0.0 pts).',
        validation_status: 'VALID',
      };
    }

    // 3. Working deep-clone state and atomic validation across sequential stages M_1 .. M_n
    const working = deepClone(currentArchitecture);
    let workingEntities: ArchitectureEntity[] = [...working.entities];
    let workingRelationships: ArchitectureRelationship[] = [...working.relationships];

    const entityMap = new Map<string, ArchitectureEntity>();
    workingEntities.forEach((e) => entityMap.set(e.id, e));
    const relIdSet = new Set<string>(workingRelationships.map((r) => r.id));

    const baselineEntityMap = new Map<string, ArchitectureEntity>();
    currentArchitecture.entities.forEach((e) => baselineEntityMap.set(e.id, e));

    const removedEntityIds = new Set<string>();
    const explicitlyRemovedRelIds = new Set<string>();
    const removedEntitiesRecord: ArchitectureEntity[] = [];
    const directlyAffectedIds = new Set<string>();
    const directlyAffectedEntities: ArchitectureEntity[] = [];

    const baselineDepRels = GraphProjectionService.getDependencyRelationships(currentArchitecture);

    interface StagedState {
      step_index: number;
      mutation_id: string;
      mutation_type: string;
      description: string;
      affected_target: string;
      affected_entity_ids: string[];
      snapshot: ArchitectureModel;
      snapshot_stats: ArchitectureStats;
      explicitly_removed_rel_ids: Set<string>;
    }

    const stagedStates: StagedState[] = [];

    for (let i = 0; i < changes.length; i++) {
      const idx = i + 1;
      const change = changes[i];
      const action = (change.action || '').trim();
      if (!(ALLOWED_CHANGE_ACTIONS as readonly string[]).includes(action)) {
        throw new SimulationValidationError(
          `Step ${idx}: Invalid mutation action '${change.action}'. Allowed actions: ${ALLOWED_CHANGE_ACTIONS.join(', ')}.`
        );
      }

      let affectedTarget = '';
      let stepAffectedIds: string[] = [];

      if (action === 'add_component') {
        if (!change.component) {
          throw new SimulationValidationError(`Step ${idx}: Missing 'component' payload for add_component.`);
        }
        const comp = coerceEntity(change.component, idx, currentArchitecture.systemName);
        if (entityMap.has(comp.id)) {
          throw new SimulationValidationError(
            `Step ${idx}: Duplicate entity ID '${comp.id}' already exists in architecture.`
          );
        }
        workingEntities.push(comp);
        entityMap.set(comp.id, comp);
        removedEntityIds.delete(comp.id);
        directlyAffectedIds.add(comp.id);
        if (!directlyAffectedEntities.some((e) => e.id === comp.id)) {
          directlyAffectedEntities.push(deepClone(comp));
        }
        affectedTarget = `${comp.name} (${comp.id})`;
        stepAffectedIds = [comp.id];
      } else if (action === 'remove_component') {
        const rawTargetId = change.component_id ?? change.component?.id;
        const targetId = typeof rawTargetId === 'string' ? rawTargetId.trim() : '';
        if (!targetId) {
          throw new SimulationValidationError(`Step ${idx}: Missing component_id for remove_component.`);
        }
        if (!entityMap.has(targetId)) {
          if (removedEntityIds.has(targetId)) {
            throw new SimulationValidationError(
              `Step ${idx}: Component '${targetId}' was removed earlier in this batch.`
            );
          }
          throw new SimulationValidationError(
            `Step ${idx}: Component '${targetId}' does not exist in architecture.`
          );
        }

        const found = entityMap.get(targetId)!;
        entityMap.delete(targetId);
        removedEntityIds.add(targetId);
        if (baselineEntityMap.has(found.id) && !removedEntitiesRecord.some((r) => r.id === found.id)) {
          removedEntitiesRecord.push(deepClone(found));
        }
        directlyAffectedIds.add(found.id);
        if (!directlyAffectedEntities.some((e) => e.id === found.id)) {
          directlyAffectedEntities.push(deepClone(found));
        }
        workingEntities = workingEntities.filter((e) => e.id !== found.id);
        const keptRels: ArchitectureRelationship[] = [];
        for (const r of workingRelationships) {
          if (r.source === found.id || r.target === found.id) {
            relIdSet.delete(r.id);
          } else {
            keptRels.push(r);
          }
        }
        workingRelationships = keptRels;
        affectedTarget = `${found.name} (${found.id})`;
        stepAffectedIds = [found.id];
      } else if (action === 'add_dependency') {
        if (!change.relationship) {
          throw new SimulationValidationError(`Step ${idx}: Missing 'relationship' payload for add_dependency.`);
        }
        const rel = coerceRelationship(change.relationship, idx);
        if (!entityMap.has(rel.source)) {
          if (removedEntityIds.has(rel.source)) {
            throw new SimulationValidationError(
              `Step ${idx}: Dependency source '${rel.source}' was removed earlier in this batch.`
            );
          }
          throw new SimulationValidationError(
            `Step ${idx}: Dependency source '${rel.source}' does not exist in architecture.`
          );
        }
        if (!entityMap.has(rel.target)) {
          if (removedEntityIds.has(rel.target)) {
            throw new SimulationValidationError(
              `Step ${idx}: Dependency target '${rel.target}' was removed earlier in this batch.`
            );
          }
          throw new SimulationValidationError(
            `Step ${idx}: Dependency target '${rel.target}' does not exist in architecture.`
          );
        }
        if (relIdSet.has(rel.id)) {
          throw new SimulationValidationError(
            `Step ${idx}: Duplicate relationship ID '${rel.id}' already exists in architecture.`
          );
        }

        workingRelationships.push(rel);
        relIdSet.add(rel.id);
        directlyAffectedIds.add(rel.source);
        directlyAffectedIds.add(rel.target);
        const srcEnt = entityMap.get(rel.source)!;
        const tgtEnt = entityMap.get(rel.target)!;
        for (const ent of [srcEnt, tgtEnt]) {
          if (!directlyAffectedEntities.some((e) => e.id === ent.id)) {
            directlyAffectedEntities.push(deepClone(ent));
          }
        }
        affectedTarget = `${srcEnt.name} -> ${tgtEnt.name} (${rel.type})`;
        stepAffectedIds = [rel.source, rel.target];
      } else if (action === 'remove_dependency') {
        const relId = typeof change.relationship_id === 'string' && change.relationship_id.trim()
          ? change.relationship_id.trim()
          : null;
        let matched: ArchitectureRelationship | undefined;

        if (relId) {
          matched = workingRelationships.find((r) => r.id === relId);
          if (!matched) {
            throw new SimulationValidationError(
              `Step ${idx}: Relationship '${relId}' does not exist or was already removed.`
            );
          }
        } else if (change.relationship && typeof change.relationship === 'object') {
          const rawSrc = change.relationship.source;
          const rawTgt = change.relationship.target;
          if (typeof rawSrc !== 'string' || !rawSrc.trim() || typeof rawTgt !== 'string' || !rawTgt.trim()) {
            throw new SimulationValidationError(
              `Step ${idx}: Malformed remove_dependency payload: relationship_id or source/target required.`
            );
          }
          matched = workingRelationships.find(
            (r) => r.source === rawSrc.trim() && r.target === rawTgt.trim()
          );
          if (!matched) {
            throw new SimulationValidationError(
              `Step ${idx}: Dependency '${rawSrc.trim()} -> ${rawTgt.trim()}' does not exist or was already removed.`
            );
          }
        } else {
          throw new SimulationValidationError(`Step ${idx}: Missing relationship_id for remove_dependency.`);
        }

        directlyAffectedIds.add(matched.source);
        directlyAffectedIds.add(matched.target);
        const srcEnt = entityMap.get(matched.source);
        const tgtEnt = entityMap.get(matched.target);
        for (const ent of [srcEnt, tgtEnt]) {
          if (ent && !directlyAffectedEntities.some((e) => e.id === ent.id)) {
            directlyAffectedEntities.push(deepClone(ent));
          }
        }
        workingRelationships = workingRelationships.filter((r) => r.id !== matched!.id);
        relIdSet.delete(matched.id);
        explicitlyRemovedRelIds.add(matched.id);
        const srcName = srcEnt?.name || matched.source;
        const tgtName = tgtEnt?.name || matched.target;
        affectedTarget = `${srcName} -> ${tgtName} (${matched.type})`;
        stepAffectedIds = [matched.source, matched.target];
      }

      const mutationId =
        typeof change.id === 'string' && change.id.trim()
          ? change.id.trim()
          : deterministicSimId('sim-chg', idx, `${action}|${affectedTarget}`);
      const mutationDesc = change.description || `${action}: ${affectedTarget}`;

      const stepEntitiesCopy = deepClone(workingEntities);
      const stepRelsCopy = deepClone(workingRelationships);
      const stepStats = recalculateArchitectureStats(stepEntitiesCopy, stepRelsCopy);

      const snapshotI: ArchitectureModel = deepClone(currentArchitecture);
      snapshotI.entities = stepEntitiesCopy;
      snapshotI.relationships = stepRelsCopy;
      snapshotI.stats = stepStats;

      stagedStates.push({
        step_index: idx,
        mutation_id: mutationId,
        mutation_type: action,
        description: mutationDesc,
        affected_target: affectedTarget,
        affected_entity_ids: stepAffectedIds,
        snapshot: snapshotI,
        snapshot_stats: stepStats,
        explicitly_removed_rel_ids: new Set(explicitlyRemovedRelIds),
      });
    }

    // 4. Sequential Objective 2 Risk Evaluation across M_1 .. M_n
    const sequentialSteps: SequentialSimulationStep[] = [];
    const modeledRiskLedger: ModeledRiskFactor[] = [];

    let prevScore = r0;
    let prevSeverity: RiskLevel = sev0;
    let prevDims = extractDimensionMap(currentAnalysis);

    let finalSnapshot = stagedStates[stagedStates.length - 1].snapshot;
    let finalAnalysis = currentAnalysis;
    let finalBrokenDeps: Array<{ callerName: string; missingTargetName: string }> = [];

    for (const stage of stagedStates) {
      const idx = stage.step_index;
      const snapI = stage.snapshot;
      const explicitRemRels = stage.explicitly_removed_rel_ids;

      const analysisI = Objective2AnalysisEngine.analyzeArchitecture(snapI, `${projectId}-step-${idx}`);
      if (!analysisI.system_risk) {
        analysisI.system_risk = UnifiedRiskEngine.computeUnifiedRisk(analysisI, snapI);
      }

      const snapIds = new Set(snapI.entities.map((e) => e.id));
      const stillMissingBaselineTargets = currentArchitecture.entities.filter((e) => !snapIds.has(e.id));

      const stepBroken: Array<{ callerName: string; missingTargetName: string }> = [];
      const seenB = new Set<string>();
      for (const rem of stillMissingBaselineTargets) {
        for (const rel of baselineDepRels) {
          if (explicitRemRels.has(rel.id)) continue;
          if (rel.target === rem.id && snapIds.has(rel.source)) {
            const callerName = baselineEntityMap.get(rel.source)?.name || rel.source;
            const key = `${callerName}->${rem.name}`;
            if (!seenB.has(key)) {
              seenB.add(key);
              stepBroken.push({ callerName, missingTargetName: rem.name });
            }
          }
        }
      }
      stepBroken.sort((a, b) =>
        a.callerName !== b.callerName
          ? a.callerName < b.callerName
            ? -1
            : 1
          : a.missingTargetName < b.missingTargetName
          ? -1
          : a.missingTargetName > b.missingTargetName
          ? 1
          : 0
      );

      // Objective 2 separation: every intermediate state M_i strictly uses pure Objective 2 score
      const currScore = roundHalfUp(analysisI.system_risk.score, 1);
      const currSeverity: RiskLevel = analysisI.system_risk.risk_level;
      const stepExposure = UnifiedRiskEngine.computeCallerBreakageExposure(r0, currScore, stepBroken);

      const stepDelta = roundHalfUp(currScore - prevScore, 1);
      const currDims = extractDimensionMap(analysisI);
      const dimChanges = computeStepDimensionChanges(prevDims, currDims);
      const sevChange =
        prevSeverity !== currSeverity ? `${prevSeverity} -> ${currSeverity}` : `UNCHANGED (${currSeverity})`;

      const { factor, explanation } = buildStepFactorAndExplanation(
        idx,
        stage.mutation_type,
        stage.affected_target,
        prevScore,
        currScore,
        stepDelta,
        dimChanges,
        stepBroken
      );

      const evCount = Math.max(stepBroken.length, dimChanges.length, 1);
      const ledgerEntry: ModeledRiskFactor = {
        factor,
        points: stepDelta,
        description: explanation,
        evidenceCount: evCount,
        step_index: idx,
        mutation_id: stage.mutation_id,
        mutation_type: stage.mutation_type,
        affected_target: stage.affected_target,
        previous_risk_score: prevScore,
        current_risk_score: currScore,
        risk_delta: stepDelta,
        previous_severity: prevSeverity,
        current_severity: currSeverity,
        severity_change: sevChange,
        dimension_changes: dimChanges,
        explanation,
      };
      modeledRiskLedger.push(ledgerEntry);

      sequentialSteps.push({
        step_index: idx,
        mutation_id: stage.mutation_id,
        mutation_type: stage.mutation_type,
        description: stage.description,
        affected_target: stage.affected_target,
        affected_entity_ids: stage.affected_entity_ids,
        previous_risk_score: prevScore,
        current_risk_score: currScore,
        risk_delta: stepDelta,
        previous_severity: prevSeverity,
        current_severity: currSeverity,
        severity_change: sevChange,
        dimension_changes: dimChanges,
        explanation,
        broken_dependencies: stepBroken,
        caller_breakage_exposure: stepExposure,
        snapshot_stats: stage.snapshot_stats,
        snapshot: snapI,
        analysis: analysisI,
      });

      prevScore = currScore;
      prevSeverity = currSeverity;
      prevDims = currDims;
      finalSnapshot = snapI;
      finalAnalysis = analysisI;
      finalBrokenDeps = stepBroken;
    }

    // 5. Aggregate M_0 -> M_n canonical summary (pure Objective 2 scores, caller-breakage tracked separately)
    const effectiveHypoRisk = prevScore;
    const effectiveDelta = roundHalfUp(effectiveHypoRisk - r0, 1);
    const finalExposure = UnifiedRiskEngine.computeCallerBreakageExposure(
      r0,
      effectiveHypoRisk,
      finalBrokenDeps
    );
    const aggregateDeltaOut = UnifiedRiskEngine.computeDeltaAndLedger(
      currentArchitecture,
      currentAnalysis,
      finalSnapshot,
      finalAnalysis,
      []
    );
    const aggregateDimensionDeltas = aggregateDeltaOut.ledger;

    // 6. Deterministic BFS propagation paths (matching Python 1-to-1)
    const allKnownEntities = new Map<string, ArchitectureEntity>();
    [...currentArchitecture.entities, ...finalSnapshot.entities, ...removedEntitiesRecord].forEach((e) =>
      allKnownEntities.set(e.id, e)
    );

    const buildReverseAdj = (model: ArchitectureModel): Map<string, string[]> => {
      const adj = new Map<string, string[]>();
      model.entities.forEach((e) => adj.set(e.id, []));
      GraphProjectionService.getDependencyRelationships(model).forEach((r) => {
        if (!adj.has(r.target)) adj.set(r.target, []);
        adj.get(r.target)!.push(r.source);
      });
      adj.forEach((list, k) => {
        adj.set(k, Array.from(new Set(list)).sort());
      });
      return adj;
    };

    const inAdjHypo = buildReverseAdj(finalSnapshot);
    const inAdjCurr = buildReverseAdj(currentArchitecture);

    const indirectlyAffectedIds = new Set<string>();
    const propagationPaths: Array<{
      source: string;
      target: string;
      path_ids: string[];
      path_names: string[];
      propagation_type: string;
      description: string;
    }> = [];
    const seenPathKeys = new Set<string>();

    const sortedDirectIds = Array.from(directlyAffectedIds).sort();
    for (const changedId of sortedDirectIds) {
      const changedName = allKnownEntities.get(changedId)?.name || changedId;
      for (const adj of [inAdjHypo, inAdjCurr]) {
        const queue: Array<{ curr: string; path: string[] }> = [{ curr: changedId, path: [changedId] }];
        const visited = new Set<string>([changedId]);
        while (queue.length > 0) {
          const { curr, path } = queue.shift()!;
          for (const callerId of adj.get(curr) || []) {
            if (!visited.has(callerId)) {
              visited.add(callerId);
              const nextPath = [callerId, ...path];
              if (!directlyAffectedIds.has(callerId)) {
                indirectlyAffectedIds.add(callerId);
                const callerName = allKnownEntities.get(callerId)?.name || callerId;
                const pathNames = nextPath.map((nid) => allKnownEntities.get(nid)?.name || nid);
                const key = nextPath.join('>');
                if (!seenPathKeys.has(key)) {
                  seenPathKeys.add(key);
                  propagationPaths.push({
                    source: callerId,
                    target: changedId,
                    path_ids: nextPath,
                    path_names: pathNames,
                    propagation_type: 'Upstream Dependent Impact',
                    description: `'${callerName}' depends transitively on changed node '${changedName}' along ${pathNames.join(' -> ')}.`,
                  });
                }
              }
              queue.push({ curr: callerId, path: nextPath });
            }
          }
        }
      }
    }

    const indirectlyAffectedEntities = Array.from(indirectlyAffectedIds)
      .sort()
      .map((id) => allKnownEntities.get(id))
      .filter((e): e is ArchitectureEntity => !!e);

    // 7. Recommended Checks parity
    const deltaEdges = finalSnapshot.relationships.length - currentArchitecture.relationships.length;
    const currSpofIds = new Set(currentAnalysis.spofs.filter((s) => s.is_spof).map((s) => s.component_id));
    const hypoSpofIds = new Set(finalAnalysis.spofs.filter((s) => s.is_spof).map((s) => s.component_id));
    const newSpofIds = Array.from(hypoSpofIds)
      .filter((id) => !currSpofIds.has(id))
      .sort();
    const deltaCycles = finalAnalysis.complexity.cycles_count - currentAnalysis.complexity.cycles_count;
    const currExtCount = currentArchitecture.entities.filter((e) => e.type === 'External System').length;
    const hypoExtCount = finalSnapshot.entities.filter((e) => e.type === 'External System').length;
    const deltaExt = hypoExtCount - currExtCount;

    const recommendedChecks: string[] = [];
    for (const b of finalBrokenDeps) {
      recommendedChecks.push(
        `Refactor or update upstream caller "${b.callerName}" before removing "${b.missingTargetName}", or configure fallback stub/mock endpoints.`
      );
    }
    if (deltaEdges > 0) {
      recommendedChecks.push(
        `Perform latency and retry tests on ${deltaEdges} new dependency integration(s).`
      );
    }
    if (newSpofIds.length > 0) {
      const names = newSpofIds.map((id) => allKnownEntities.get(id)?.name || id).join(', ');
      recommendedChecks.push(
        `Introduce redundant secondary failover or load balancing for newly introduced Single Point of Failure (${names}).`
      );
    }
    if (deltaCycles > 0) {
      recommendedChecks.push(
        `Decouple circular dependency loop using asynchronous event queues or Mediator pattern.`
      );
    }
    if (deltaExt > 0) {
      recommendedChecks.push(
        `Configure circuit breakers, timeout budgets, and SLA alert monitors for new external boundary system(s).`
      );
    }
    if (recommendedChecks.length === 0) {
      recommendedChecks.push(
        `Run standard regression integration tests to confirm architecture stability.`
      );
    }

    let whyRiskChanged =
      modeledRiskLedger.length > 0
        ? modeledRiskLedger
            .map(
              (item) =>
                `${item.factor}: ${item.description} (${item.points >= 0 ? '+' : ''}${item.points.toFixed(1)} pts)`
            )
            .join('; ')
        : 'No structural risk regressions or improvements detected.';
    if (finalExposure.has_unresolved_callers) {
      whyRiskChanged = `${whyRiskChanged} | ${finalExposure.summary}`;
    }

    let topDriver = modeledRiskLedger[0];
    for (const entry of modeledRiskLedger) {
      if (Math.abs(entry.points) > Math.abs(topDriver.points)) {
        topDriver = entry;
      }
    }

    const deltaSignStr = `${effectiveDelta >= 0 ? '+' : ''}${effectiveDelta.toFixed(1)}`;
    const topPtsStr = `${topDriver.points >= 0 ? '+' : ''}${topDriver.points.toFixed(1)}`;
    const riskShiftNote =
      finalBrokenDeps.length > 0
        ? `Canonical risk of remaining topology shifted (${deltaSignStr}), while ${finalBrokenDeps.length} broken baseline caller contract(s) raised separate caller-breakage exposure to ${finalExposure.exposure_adjusted_score.toFixed(1)}.`
        : effectiveDelta > 0
        ? 'Risk increased due to new architectural obligations.'
        : effectiveDelta < 0
        ? 'Risk reduced via architectural decoupling.'
        : 'Risk posture remains neutral.';
    const changeStory: ChangeStoryStep[] = [
      {
        step: 1,
        title: 'Sequential Proposed Changes Application',
        description: `Applied ${changes.length} sequential modification(s) across ${directlyAffectedEntities.length} directly affected entity/entities in isolated intermediate snapshots M_1..M_${changes.length}.`,
        category: 'Scope & Staging',
      },
      {
        step: 2,
        title: 'Dependency Propagation Analysis',
        description:
          indirectlyAffectedEntities.length > 0
            ? `Identified ${indirectlyAffectedEntities.length} upstream dependent component(s) across ${propagationPaths.length} transitive propagation path(s).`
            : 'No upstream dependent services are indirectly impacted by this modification.',
        category: 'Blast Radius',
      },
      {
        step: 3,
        title: 'Modeled Structural Risk Shift',
        description: `Canonical Objective 2 structural risk transitioned from ${r0} to ${effectiveHypoRisk} (Net Delta: ${deltaSignStr}). ${riskShiftNote}`,
        category: 'Risk Delta',
      },
      {
        step: 4,
        title: 'Modeled Structural Risk Attribution',
        description: `Largest modeled step shift: ${topDriver.factor} (${topPtsStr} pts) — ${topDriver.description}`,
        category: 'Modeled Risk Attribution',
      },
    ];

    return {
      current_architecture: currentArchitecture,
      hypothetical_architecture: finalSnapshot,
      current_analysis: currentAnalysis,
      hypothetical_analysis: finalAnalysis,
      directly_affected_nodes: directlyAffectedEntities,
      indirectly_affected_nodes: indirectlyAffectedEntities,
      propagation_paths: propagationPaths,
      current_risk_score: r0,
      hypothetical_risk_score: effectiveHypoRisk,
      risk_delta: effectiveDelta,
      current_severity: sev0,
      hypothetical_severity: prevSeverity,
      modeled_risk_ledger: modeledRiskLedger,
      causal_risk_ledger: deepClone(modeledRiskLedger),
      sequential_steps: sequentialSteps,
      aggregate_dimension_deltas: aggregateDimensionDeltas,
      attribution_methodology_note: SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
      is_order_dependent: true,
      change_story: changeStory,
      broken_dependencies: finalBrokenDeps,
      caller_breakage_exposure: finalExposure,
      recommended_checks: recommendedChecks,
      why_risk_changed: whyRiskChanged,
      validation_status: 'VALID',
    };
  }
}
