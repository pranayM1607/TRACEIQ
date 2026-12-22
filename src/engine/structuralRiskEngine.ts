import type {
  ArchitectureModel,
  ArchitectureEntity,
  ArchitectureDiff,
  ImpactAnalysisResult,
  StructuralRiskDelta,
} from '../types/architecture';
import { Objective2AnalysisEngine } from './objective2AnalysisEngine';
import { GraphProjectionService } from './graphProjectionService';
import { UnifiedRiskEngine } from './unifiedRiskEngine';

/**
 * Computes graph-based impact analysis.
 * Identifies directly changed components and traverses dependency edges
 * (upstream callers and downstream dependencies) to find potentially impacted nodes.
 */
export function computeImpactAnalysis(
  original: ArchitectureModel,
  changed: ArchitectureModel,
  diff: ArchitectureDiff
): ImpactAnalysisResult {
  const directMap = new Map<string, ArchitectureEntity>();

  diff.addedNodes.forEach((n) => directMap.set(n.id, n));
  diff.removedNodes.forEach((n) => directMap.set(n.id, n));
  diff.modifiedNodes.forEach((n) => directMap.set(n.id, n));

  const newDependencies = diff.addedRelationships.map((r) => r.relationship);
  const removedDependencies = diff.removedRelationships.map((r) => r.relationship);

  // Entities connected to new/removed dependencies are also directly touched
  const unionEntitiesMap = new Map<string, ArchitectureEntity>();
  original.entities.forEach((e) => unionEntitiesMap.set(e.id, e));
  changed.entities.forEach((e) => unionEntitiesMap.set(e.id, e));

  diff.addedRelationships.forEach((r) => {
    if (r.sourceEntity) directMap.set(r.sourceEntity.id, r.sourceEntity);
    if (r.targetEntity) directMap.set(r.targetEntity.id, r.targetEntity);
  });
  diff.removedRelationships.forEach((r) => {
    if (r.sourceEntity) directMap.set(r.sourceEntity.id, r.sourceEntity);
    if (r.targetEntity) directMap.set(r.targetEntity.id, r.targetEntity);
  });

  const directlyChangedNodes = Array.from(directMap.values());
  const directIds = new Set(directlyChangedNodes.map((n) => n.id));

  // Build reverse adjacency (upstream callers: target -> sources) on the changed architecture
  // (and original for removed elements), filtering to dependency-bearing relationships
  const upstreamMap = new Map<string, string[]>();
  const activeRelationships = changed.relationships.length > 0 ? changed.relationships : original.relationships;
  const depRelationships = GraphProjectionService.projectRelationships(activeRelationships).dependency;

  depRelationships.forEach((rel) => {
    if (!upstreamMap.has(rel.target)) {
      upstreamMap.set(rel.target, []);
    }
    upstreamMap.get(rel.target)!.push(rel.source);
  });

  // BFS propagation to identify callers that transitively depend on changed nodes
  const impactedMap = new Map<string, ArchitectureEntity>();
  const propagationPaths: Array<{
    source: string;
    impacted: string;
    path: string[];
    description: string;
  }> = [];

  directlyChangedNodes.forEach((directNode) => {
    const queue: Array<{ currentId: string; path: string[] }> = [{ currentId: directNode.id, path: [directNode.id] }];
    const visited = new Set<string>([directNode.id]);

    while (queue.length > 0) {
      const { currentId, path } = queue.shift()!;
      const callers = upstreamMap.get(currentId) || [];

      for (const callerId of callers) {
        if (!visited.has(callerId)) {
          visited.add(callerId);
          const nextPath = [...path, callerId];
          const callerEntity = unionEntitiesMap.get(callerId);

          if (callerEntity && !directIds.has(callerId)) {
            impactedMap.set(callerId, callerEntity);
            propagationPaths.push({
              source: directNode.id,
              impacted: callerId,
              path: nextPath,
              description: `Component "${callerEntity.name}" calls "${directNode.name}" directly or transitively along ${nextPath.join(' -> ')}`,
            });
          }

          queue.push({ currentId: callerId, path: nextPath });
        }
      }
    }
  });

  return {
    directlyChangedNodes,
    newDependencies,
    removedDependencies,
    potentiallyImpactedNodes: Array.from(impactedMap.values()),
    propagationPaths,
  };
}

/**
 * Computes modeled structural risk delta and itemized Modeled Structural Risk Attribution Ledger
 * using the canonical 7-dimension UnifiedRiskEngine (Phase 2).
 */
export function computeStructuralRiskDelta(
  original: ArchitectureModel,
  changed: ArchitectureModel,
  diff: ArchitectureDiff,
  _impact?: ImpactAnalysisResult
): StructuralRiskDelta {
  const origAnalysis = Objective2AnalysisEngine.analyzeArchitecture(original);
  const chgAnalysis = Objective2AnalysisEngine.analyzeArchitecture(changed);

  const deltaOut = UnifiedRiskEngine.computeDeltaAndLedger(
    original,
    origAnalysis,
    changed,
    chgAnalysis,
    diff.removedNodes || []
  );

  const origScore = deltaOut.currentRiskScore;
  const chgScore = deltaOut.hypotheticalRiskScore;
  const origRiskLevel = deltaOut.currentRiskLevel;
  const chgRiskLevel = deltaOut.hypotheticalRiskLevel;
  const delta = deltaOut.riskDelta;
  const ledger = deltaOut.ledger;
  const brokenDeps = deltaOut.brokenDependencies.map((b) => ({
    callerName: b.callerName,
    removedTargetName: b.missingTargetName,
  }));
  const callerBreakageExposure = deltaOut.callerBreakageExposure;

  const shiftDirection: 'Higher structural risk' | 'Lower structural risk' | 'No structural risk change' =
    delta > 0 ? 'Higher structural risk' : delta < 0 ? 'Lower structural risk' : 'No structural risk change';

  let attributionStatement: string;
  if (brokenDeps.length > 0 && delta < 0) {
    attributionStatement = `Lower aggregate structural score (${delta} pts: ${origScore} [${origRiskLevel}] → ${chgScore} [${chgRiskLevel}]), but with ${brokenDeps.length} broken required ${brokenDeps.length === 1 ? 'dependency' : 'dependencies'} that require immediate resolution.`;
  } else if (brokenDeps.length > 0) {
    attributionStatement = `Higher structural risk (+${delta} pts: ${origScore} [${origRiskLevel}] → ${chgScore} [${chgRiskLevel}]) with ${brokenDeps.length} broken required ${brokenDeps.length === 1 ? 'dependency' : 'dependencies'} requiring immediate resolution.`;
  } else if (delta > 0) {
    const factors = ledger.filter((f) => f.points > 0).map((f) => f.factor.toLowerCase()).join(', ');
    attributionStatement = `Higher structural risk: Net shift of +${delta} points (${origScore} [${origRiskLevel}] → ${chgScore} [${chgRiskLevel}])${factors ? ` due to ${factors}` : ''}.`;
  } else if (delta < 0) {
    attributionStatement = `Lower structural risk: Net shift of ${delta} points (${origScore} [${origRiskLevel}] → ${chgScore} [${chgRiskLevel}]) through decoupling and architecture simplification.`;
  } else {
    attributionStatement = `No structural risk change: Structural risk posture remains stable at ${origScore} [${origRiskLevel}].`;
  }

  return {
    originalScore: origScore,
    changedScore: chgScore,
    delta,
    originalRiskLevel: origRiskLevel,
    changedRiskLevel: chgRiskLevel,
    shiftDirection,
    ledger,
    modeled_risk_ledger: ledger,
    attributionStatement,
    brokenDependencies: brokenDeps,
    callerBreakageExposure,
  };
}

/**
 * Builds a deterministic step-by-step Change Story.
 */
export function generateChangeStory(
  original: ArchitectureModel,
  changed: ArchitectureModel,
  diff: ArchitectureDiff,
  impact: ImpactAnalysisResult,
  risk: StructuralRiskDelta
): string[] {
  const story: string[] = [];

  const origName = original.systemName;
  const chgName = changed.systemName;
  const title = origName === chgName ? origName : `${origName} -> ${chgName}`;

  story.push(
    `System Evolution Overview: Reconstructed transition for "${title}" from version ${original.version} (${original.entities.length} components) to version ${changed.version} (${changed.entities.length} components).`
  );

  if (diff.repositoryDiff) {
    const rd = diff.repositoryDiff.summary;
    story.push(
      `Repository Inventory Delta: ${rd.addedFilesCount} added file(s), ${rd.removedFilesCount} removed file(s), ${rd.modifiedFilesCount} modified file(s), and ${rd.unchangedFilesCount} unchanged file(s) across ${rd.addedFoldersCount + rd.unchangedFoldersCount} directories.`
    );
  }

  story.push(
    `Architecture Delta: ${diff.summary.addedNodesCount} component(s) added, ${diff.summary.removedNodesCount} removed, ${diff.summary.modifiedNodesCount} modified. Dependencies: ${diff.summary.addedRelationshipsCount} added, ${diff.summary.removedRelationshipsCount} decommissioned.`
  );

  if (impact.directlyChangedNodes.length > 0 || impact.potentiallyImpactedNodes.length > 0) {
    story.push(
      `Impact Footprint: ${impact.directlyChangedNodes.length} component(s) directly altered. Graph propagation identified ${impact.potentiallyImpactedNodes.length} potentially impacted upstream callers (${impact.potentiallyImpactedNodes.map((n) => n.name).join(', ') || 'none'}).`
    );
  }

  story.push(
    `Risk Ledger Assessment: ${risk.attributionStatement} Base risk transitioned from ${risk.originalScore}/100 to ${risk.changedScore}/100 (net delta: ${risk.delta >= 0 ? '+' : ''}${risk.delta}).`
  );

  return story;
}
