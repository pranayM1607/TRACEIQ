import type {
  ArchitectureModel,
  ChangeSimulationResult,
  RelationshipState,
} from '../types/architecture';
import { Objective2AnalysisEngine } from '../engine/objective2AnalysisEngine';
import { Objective4DecisionEngine } from '../engine/objective4DecisionEngine';
import { GraphProjectionService } from '../engine/graphProjectionService';
import { SENSITIVE_REDACTED_TOKEN, redactString } from '../utils/secretRedactor';
import {
  STATIC_FLOW_DISCLAIMER,
  listExecutionEntryPoints,
  traceExecutionPath,
} from '../engine/executionFlowEngine';
import { classifyRelationshipState } from '../components/pages/decision/decisionSections';
import { buildReportComparison } from './reportComparison';
import {
  TRACEIQ_REPORT_SCHEMA_VERSION,
  type ReportComponentRow,
  type ReportCriticalComponentRow,
  type ReportExecutionPathSummary,
  type ReportMetricItem,
  type ReportRelationshipRow,
  type ReportRiskFindingRow,
  type ReportSectionBlock,
  type ReportSimulationSummary,
  type TraceIQReportDocument,
} from './reportTypes';

export interface BuildReportOptions {
  model: ArchitectureModel;
  simulationResult?: ChangeSimulationResult | null;
  selectedComponentId?: string | null;
  baseline?: unknown;
  generatedAt?: string;
}

const EXTENSION_TO_LANGUAGE: Array<[RegExp, string]> = [
  [/\.java$/i, 'Java'],
  [/\.py$/i, 'Python'],
  [/\.(ts|tsx)$/i, 'TypeScript'],
  [/\.(js|jsx|mjs|cjs)$/i, 'JavaScript'],
  [/\.sql$/i, 'SQL'],
  [/\.(ya?ml|json|xml|properties|toml)$/i, 'Configuration / Manifests'],
];

function detectLanguagesFromModel(model: ArchitectureModel): string[] {
  const langs = new Set<string>();

  for (const ent of model.entities || []) {
    if (ent.metadata?.language) {
      langs.add(String(ent.metadata.language));
    }
    const fp = ent.metadata?.filePath || ent.sourceEvidence?.file || '';
    for (const [regex, lang] of EXTENSION_TO_LANGUAGE) {
      if (regex.test(fp) && lang !== 'Configuration / Manifests') {
        langs.add(lang);
      }
    }
  }

  for (const file of model.inventory?.files || []) {
    if (file.language && file.category === 'source') {
      langs.add(file.language);
    } else if (file.category === 'source') {
      for (const [regex, lang] of EXTENSION_TO_LANGUAGE) {
        if (regex.test(file.path || file.name) && lang !== 'Configuration / Manifests') {
          langs.add(lang);
        }
      }
    }
  }

  return Array.from(langs).sort();
}

function buildImportantDependencyChains(
  model: ArchitectureModel,
  dependencyEdges: Array<{ source: string; target: string }>,
  entityNameMap: Map<string, string>
): string[][] {
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const e of model.entities || []) {
    adj.set(e.id, []);
    inDegree.set(e.id, 0);
  }
  for (const rel of dependencyEdges) {
    if (rel.source === rel.target) continue;
    const list = adj.get(rel.source);
    if (list && !list.includes(rel.target)) {
      list.push(rel.target);
      inDegree.set(rel.target, (inDegree.get(rel.target) || 0) + 1);
    }
  }

  const roots = (model.entities || [])
    .filter((e) => (inDegree.get(e.id) || 0) === 0 && (adj.get(e.id)?.length || 0) > 0)
    .slice(0, 6);
  const startNodes = roots.length > 0 ? roots : (model.entities || []).slice(0, 4);

  const chains: string[][] = [];
  const seenChainKeys = new Set<string>();

  for (const root of startNodes) {
    const dfs = (cur: string, path: string[], visited: Set<string>) => {
      if (chains.length >= 6) return;
      const neighbors = adj.get(cur) || [];
      if (neighbors.length === 0 || path.length >= 5) {
        if (path.length >= 2) {
          const named = path.map((id) => entityNameMap.get(id) || id);
          const key = named.join(' -> ');
          if (!seenChainKeys.has(key)) {
            seenChainKeys.add(key);
            chains.push(named);
          }
        }
        return;
      }
      for (const next of neighbors.slice(0, 2)) {
        if (visited.has(next)) {
          const named = [...path, next].map((id) => entityNameMap.get(id) || id);
          const key = named.join(' -> ');
          if (!seenChainKeys.has(key)) {
            seenChainKeys.add(key);
            chains.push(named);
          }
          continue;
        }
        const nextVisited = new Set(visited);
        nextVisited.add(next);
        dfs(next, [...path, next], nextVisited);
      }
    };
    dfs(root.id, [root.id], new Set([root.id]));
  }

  return chains;
}

/**
 * Normalizes active ArchitectureModel, Objective 2 analysis, Execution Flow traces,
 * Change Simulation, Evidence, and Historical Comparison into one canonical
 * 13-section Report Document shared identically by Preview, PDF, DOCX, and JSON exports.
 */
export function buildComprehensiveReport(options: BuildReportOptions): TraceIQReportDocument {
  const {
    model,
    simulationResult = null,
    selectedComponentId = null,
    baseline = null,
    generatedAt = new Date().toISOString(),
  } = options;

  const entities = model.entities || [];
  const relationships = model.relationships || [];
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const entityNameMap = new Map(entities.map((e) => [e.id, e.name]));

  // Reuse existing canonical engines (zero duplicated scoring or graph formulas)
  const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'phase6-report');
  const projections = GraphProjectionService.projectRelationships(relationships);
  const rankedPriorities = Objective4DecisionEngine.getRankedRiskPriorities(model);
  const metricExplanations = Objective4DecisionEngine.getMetricExplanations();

  const overallRiskScore = Math.round(analysis.system_risk?.score ?? 0);
  const overallRiskLevel = analysis.system_risk?.risk_level ?? 'LOW';
  const evidenceCompleteness = analysis.system_risk?.evidence_completeness ?? 0;

  // Component type & protocol tallies
  const componentTypeCounts: Record<string, number> = {};
  for (const e of entities) {
    componentTypeCounts[e.type] = (componentTypeCounts[e.type] || 0) + 1;
  }
  const protocolCounts: Record<string, number> = {};
  for (const r of relationships) {
    const p = r.protocol || 'Unspecified / Static';
    protocolCounts[p] = (protocolCounts[p] || 0) + 1;
  }

  // Classify every relationship once
  let confirmedCount = 0;
  let inferredCount = 0;
  let unresolvedCount = 0;
  let lineCitedCount = 0;

  const relationshipRows: ReportRelationshipRow[] = relationships.map((rel) => {
    const classification: RelationshipState = classifyRelationshipState(rel);
    if (classification === 'CONFIRMED') confirmedCount++;
    else if (classification === 'UNRESOLVED') unresolvedCount++;
    else inferredCount++;

    const file = rel.sourceEvidence?.file;
    const lineRange =
      rel.sourceEvidence?.lineRange ||
      (rel.sourceEvidence?.line
        ? rel.sourceEvidence.lineEnd && rel.sourceEvidence.lineEnd !== rel.sourceEvidence.line
          ? `${rel.sourceEvidence.line}–${rel.sourceEvidence.lineEnd}`
          : `${rel.sourceEvidence.line}`
        : undefined);
    if (file && lineRange) lineCitedCount++;

    const confRaw =
      rel.confidence_label ||
      rel.sourceEvidence?.confidence_label ||
      rel.sourceEvidence?.confidence ||
      rel.confidence;

    return {
      id: rel.id,
      sourceId: rel.source,
      sourceName: entityNameMap.get(rel.source) || rel.source,
      targetId: rel.target,
      targetName: entityNameMap.get(rel.target) || rel.target,
      type: rel.type,
      protocol: rel.protocol || 'Default',
      classification,
      confidenceLabel: typeof confRaw === 'number' ? `${Math.round(confRaw * 100)}%` : String(confRaw || 'UNSPECIFIED'),
      file,
      lineRange,
      extractionMethod:
        rel.sourceEvidence?.extractionMethod ||
        rel.sourceEvidence?.method ||
        rel.extractionMethod ||
        (model.inputType === 'codebase' ? 'Static Source Scanner' : 'Declared Relationship'),
      unresolvedReason: rel.sourceEvidence?.unresolvedReason,
    };
  });

  // Component rows enriched strictly from existing evidence and computed metrics
  const priorityById = new Map(rankedPriorities.map((p) => [p.componentId, p]));
  const spofSet = new Set((analysis.spofs || []).filter((s) => s.is_spof).map((s) => s.component_id));

  const componentRows: ReportComponentRow[] = entities.map((ent) => {
    const met = analysis.component_metrics[ent.id];
    const prio = priorityById.get(ent.id);
    const connectedSet = new Set<string>([
      ...(met?.direct_callers || []),
      ...(met?.direct_dependencies || []),
    ]);
    for (const rel of relationships) {
      if (rel.source === ent.id) connectedSet.add(rel.target);
      if (rel.target === ent.id) connectedSet.add(rel.source);
    }

    const responsibilities: string[] = [];
    if (ent.description && ent.description.trim()) {
      responsibilities.push(ent.description.trim());
    }
    if (ent.sourceEvidence?.description && ent.sourceEvidence.description.trim()) {
      responsibilities.push(ent.sourceEvidence.description.trim());
    }
    const exposedRoutes = projections.apiExposure
      .filter((r) => r.source === ent.id)
      .map((r) => entityNameMap.get(r.target) || r.target);
    if (exposedRoutes.length > 0) {
      responsibilities.push(
        `Exposes ${exposedRoutes.length} API route(s): ${exposedRoutes.slice(0, 3).join(', ')}${exposedRoutes.length > 3 ? '...' : ''}`
      );
    }
    const dbTargets = projections.dependency
      .filter((r) => r.source === ent.id && entityMap.get(r.target)?.type === 'Database')
      .map((r) => entityNameMap.get(r.target) || r.target);
    if (dbTargets.length > 0) {
      responsibilities.push(`Interacts with datastore(s): ${dbTargets.join(', ')}`);
    }

    const loc = ent.metadata?.filePath || ent.sourceEvidence?.file || 'Not recorded';
    const lr =
      ent.metadata?.lineRange ||
      ent.sourceEvidence?.lineRange ||
      (ent.metadata?.line ? String(ent.metadata.line) : undefined);

    return {
      id: ent.id,
      name: ent.name,
      type: ent.type,
      roleCategory: ent.component_category || 'UNCLASSIFIED',
      technology: ent.technology || 'Unspecified',
      sourceOrigin: ent.source || 'Detected',
      sourceLocation: loc,
      lineRange: lr,
      evidenceBackedResponsibilities: responsibilities,
      connectedComponents: Array.from(connectedSet)
        .filter((id) => id !== ent.id)
        .map((id) => entityNameMap.get(id) || id),
      inDegree: met?.in_degree ?? 0,
      outDegree: met?.out_degree ?? 0,
      riskScore: prio ? prio.riskScore : null,
      riskLevel: prio ? prio.riskLevel : 'UNRATED',
      isSpof: spofSet.has(ent.id),
    };
  });

  // Section 7 — Execution Flows
  const entryPoints = listExecutionEntryPoints(model);
  const executionPaths: ReportExecutionPathSummary[] = entryPoints.slice(0, 10).map((ep) => {
    const traced = traceExecutionPath(model, ep.entryPointId);
    return {
      pathId: traced.pathId,
      entryPointId: traced.entryPointId,
      entryPointName: traced.entryPointName,
      entryPointType: traced.entryPointType,
      httpMethod: traced.httpMethod,
      route: traced.route,
      handlerSymbol: traced.handlerSymbol,
      disclaimer: traced.analysisDisclaimer || STATIC_FLOW_DISCLAIMER,
      completionStatus: traced.completionStatus,
      evidenceCoverage: traced.evidenceCoverage,
      confirmedCount: traced.confirmedCount,
      inferredCount: traced.inferredCount,
      unresolvedCount: traced.unresolvedCount,
      steps: traced.steps.map((s) => ({
        order: s.order,
        componentName: s.componentName,
        operationType: s.operationType,
        title: s.title,
        explanation: s.explanation,
        sourceFile: s.sourceFile,
        lineRange: s.lineRange || (s.startLine ? String(s.startLine) : undefined),
        relationshipState: s.relationshipState,
        confidence: s.confidence,
        isAsync: s.isAsync,
      })),
      branches: traced.branches.map((b) => ({
        label: b.label,
        kind: b.kind,
        isAsync: b.isAsync,
        relationshipState: b.relationshipState,
      })),
      unresolvedSteps: traced.unresolvedSteps.map((u) => ({
        symbol: u.symbol,
        reason: u.reason,
        sourceFile: u.sourceFile,
        line: u.line,
      })),
      finalResponseSummary: traced.finalResponseSummary,
    };
  });

  // Section 8 — Structural Metrics & Complexity
  const comp = analysis.complexity;
  const avgTotalDeg = Number((comp.average_total_degree ?? comp.average_degree ?? 0).toFixed(2));
  const avgOutDeg = Number((comp.average_out_degree ?? 0).toFixed(2));
  const densityVal = Number((comp.density ?? 0).toFixed(3));
  const cycleRank = comp.cycle_rank ?? comp.cyclomatic_complexity ?? 0;

  const metricItems: ReportMetricItem[] = [
    {
      key: 'node_count',
      label: 'Component Nodes (V)',
      value: comp.node_count,
      measures: 'Total number of reconstructed architectural entities included in the dependency projection.',
      whyItMatters: 'Establishes the baseline system footprint across services, datastores, APIs, and external boundaries.',
    },
    {
      key: 'unique_dependency_pairs',
      label: 'Unique Directed Dependency Pairs (E_dir)',
      value: comp.edge_count,
      measures: 'Number of distinct ordered (source -> target) pairs in the simple directed dependency projection.',
      whyItMatters: 'Removes parallel edge inflation so coupling metrics reflect unique architectural dependencies.',
    },
    {
      key: 'connected_components',
      label: 'Weakly Connected Components (P)',
      value: comp.weakly_connected_components,
      measures: 'Number of disconnected islands when treating dependency relationships as undirected.',
      whyItMatters: 'Identifies isolated subsystems or unlinked components that may reflect missing edges or standalone modules.',
    },
    {
      key: 'density',
      label: 'Directed Dependency Density',
      value: densityVal,
      unit: `(${(densityVal * 100).toFixed(1)}%)`,
      measures: metricExplanations.density,
      whyItMatters: 'Higher density implies greater interconnectivity and broader change ripple potential across components.',
    },
    {
      key: 'average_total_degree',
      label: 'Average Total Degree (2 * E_dir / V)',
      value: avgTotalDeg,
      measures: metricExplanations.average_total_degree,
      whyItMatters: 'Indicates average inbound plus outbound coupling carried by each component.',
    },
    {
      key: 'average_out_degree',
      label: 'Average Out-Degree (E_dir / V)',
      value: avgOutDeg,
      measures: metricExplanations.average_out_degree,
      whyItMatters: 'Indicates how many distinct downstream targets an average component relies upon.',
    },
    {
      key: 'cycles_count',
      label: 'Directed Dependency Cycles',
      value: comp.cycles_count,
      measures: metricExplanations.cycles,
      whyItMatters: 'Circular dependencies tie release lifecycles together and complicate failure isolation.',
    },
    {
      key: 'cycle_rank',
      label: 'Topological Cycle Rank (E_undir - V + P)',
      value: cycleRank,
      measures: metricExplanations.cycle_rank,
      whyItMatters: 'Measures redundant/looping structural pathways without confusing structural topology with McCabe complexity.',
    },
  ];

  // Section 9 — Risk Findings
  const riskFindings: ReportRiskFindingRow[] = (analysis.system_risk?.findings || []).map((f) => ({
    id: f.id,
    title: f.title,
    dimension: f.dimension,
    severity: f.severity,
    componentName: f.component_name || (f.component_id ? entityNameMap.get(f.component_id) || f.component_id : 'System-wide'),
    scoreContribution: f.risk_contribution ?? null,
    explanation: f.explanation || f.description,
    consequence:
      f.severity === 'CRITICAL' || f.severity === 'HIGH'
        ? 'Elevates outage or cascading change propagation probability across dependent callers.'
        : 'Increases maintenance coordination overhead if dependency growth continues unchecked.',
    evidenceRefs: f.evidence_refs || [],
    sourceLocations: f.source_locations || [],
  }));

  // Section 10 — Critical Components & SPOFs
  const spofMap = new Map((analysis.spofs || []).map((s) => [s.component_id, s]));
  const criticalRows: ReportCriticalComponentRow[] = rankedPriorities
    .filter((p) => p.isSpof || p.riskLevel === 'CRITICAL' || p.riskLevel === 'HIGH' || p.blastRadius > 0)
    .slice(0, 15)
    .map((p) => {
      const met = analysis.component_metrics[p.componentId];
      const spofInfo = spofMap.get(p.componentId);
      return {
        rank: p.rank,
        componentId: p.componentId,
        componentName: p.name,
        type: p.type,
        isSpof: p.isSpof,
        riskScore: p.riskScore,
        riskLevel: p.riskLevel,
        distinctCallers: met?.direct_callers_count ?? p.dependentsCount,
        blastRadiusCount: p.blastRadius,
        betweenness: met?.betweenness_centrality ?? 0,
        pagerank: met?.pagerank ?? 0,
        failureConsequence: p.isSpof
          ? spofInfo?.explanation || `Loss or downtime disrupts ${p.blastRadius} upstream caller(s) without an alternate topological path.`
          : `Failure or breaking interface changes may affect ${p.blastRadius} upstream dependent(s).`,
        reason: p.primaryRiskReason,
      };
    });

  // Section 11 — Blast Radius & Impact Analysis
  const blastTargetId =
    (selectedComponentId && entityMap.has(selectedComponentId) ? selectedComponentId : null) ||
    rankedPriorities[0]?.componentId ||
    entities[0]?.id;
  const blastSummary = blastTargetId
    ? Objective4DecisionEngine.getComponentDecisionSummary(model, blastTargetId)
    : null;

  const affectedExecutionPaths = blastTargetId
    ? executionPaths
        .map((ep) => {
          const hit = ep.steps.find((s) => s.componentName === (entityNameMap.get(blastTargetId) || blastTargetId));
          return hit
            ? {
                entryPointName: ep.entryPointName,
                completionStatus: ep.completionStatus,
                stepOrder: hit.order,
              }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const blastRadiusSection = blastSummary
    ? {
        available: true,
        selectedComponentId: blastSummary.componentId,
        selectedComponentName: blastSummary.name,
        selectedComponentType: blastSummary.type,
        riskScore: blastSummary.riskScore,
        riskLevel: blastSummary.riskLevel,
        directDependents: blastSummary.dependents,
        transitiveDependents: blastSummary.blastRadiusComponents,
        downstreamDependencies: blastSummary.dependencies,
        affectedExecutionPaths,
        scopeAndLimitations: [
          'Blast radius reflects reverse topological reachability along reconstructed static dependency edges.',
          'Dynamic runtime reflection, service-discovery lookups not present in source/manifests, or message payloads without topic bindings are outside static reachability.',
        ],
      }
    : {
        available: false,
        directDependents: [],
        transitiveDependents: [],
        downstreamDependencies: [],
        affectedExecutionPaths: [],
        scopeAndLimitations: ['No components available to compute blast radius.'],
      };

  // Section 12 — Simulation & Grounded Recommendations
  const buildSimulationSection = (): ReportSimulationSummary => {
    const proposals = entities.length > 0 ? Objective4DecisionEngine.getRemediationProposals(model) : [];
    const groundedRecs: ReportSimulationSummary['recommendations'] = proposals.map((p) => ({
      title: `${p.title} (${p.targetComponentName})`,
      rationale: p.description,
      traceableFinding: p.projectedImpactSummary,
    }));
    if (blastSummary && blastSummary.recommendedChecks.length > 0) {
      for (const chk of blastSummary.recommendedChecks.slice(0, 3)) {
        groundedRecs.push({
          title: `Operational check for ${blastSummary.name}`,
          rationale: chk,
          traceableFinding: `Component risk ${blastSummary.riskScore}/100 (${blastSummary.riskLevel})`,
        });
      }
    }
    const redactedCredentialEntities = entities.filter(
      (e) =>
        Number(e.metadata?.secretsRedactedCount || 0) > 0 ||
        (typeof e.metadata?.snippet === 'string' && e.metadata.snippet.includes(SENSITIVE_REDACTED_TOKEN)) ||
        (e.sourceEvidence?.snippet || '').includes(SENSITIVE_REDACTED_TOKEN)
    );
    const redactedCredentialRels = relationships.filter((r) =>
      (r.sourceEvidence?.snippet || '').includes(SENSITIVE_REDACTED_TOKEN)
    );
    if (redactedCredentialEntities.length > 0 || redactedCredentialRels.length > 0) {
      groundedRecs.unshift({
        title: 'Externalize Configuration Credentials',
        rationale:
          'Plaintext credentials detected in configuration files were masked with [REDACTED]. Replace hardcoded datasource usernames/passwords or secrets with environment variables (e.g., ${DB_USERNAME}, ${DB_PASSWORD}) or a managed secret store.',
        traceableFinding: `${redactedCredentialEntities.length + redactedCredentialRels.length} configuration artifact(s) contained redactable credential fields.`,
      });
    }

    if (simulationResult) {
      return {
        available: true,
        sourceMode: 'user_simulation',
        disclaimer:
          simulationResult.attribution_methodology_note ||
          'Modeled structural risk projection based on in-memory graph mutations — not runtime production telemetry.',
        scenarioTitle:
          simulationResult.why_risk_changed ||
          `Interactive Change Simulation (${simulationResult.sequential_steps?.length || 0} sequential mutation step(s))`,
        baselineRiskScore: Number(simulationResult.current_risk_score.toFixed(1)),
        projectedRiskScore: Number(simulationResult.hypothetical_risk_score.toFixed(1)),
        riskDelta: Number(simulationResult.risk_delta.toFixed(1)),
        baselineSeverity: simulationResult.current_severity,
        projectedSeverity: simulationResult.hypothetical_severity,
        affectedComponents: [
          ...(simulationResult.directly_affected_nodes || []).map((n) => `${n.name} (direct)`),
          ...(simulationResult.indirectly_affected_nodes || []).map((n) => `${n.name} (indirect)`),
        ],
        changeSteps: (simulationResult.change_story || []).map((st) => ({
          step: st.step,
          title: st.title,
          description: st.description,
        })),
        ledgerEntries: (simulationResult.modeled_risk_ledger || []).map((l) => ({
          factor: l.factor,
          points: l.points,
          evidenceCount: l.evidenceCount ?? 0,
        })),
        recommendations: groundedRecs,
      };
    }

    if (proposals.length > 0) {
      const projection = Objective4DecisionEngine.projectRemediation(model, proposals[0].changes);
      return {
        available: true,
        sourceMode: 'remediation_projection',
        disclaimer:
          'Automated in-memory remediation preview derived from structural findings — represents modeled topological impact, not measured runtime telemetry.',
        scenarioTitle: `${proposals[0].title}: ${proposals[0].targetComponentName}`,
        baselineRiskScore: projection.currentRisk,
        projectedRiskScore: projection.projectedRisk,
        riskDelta: projection.riskDelta,
        baselineSeverity: projection.currentLevel,
        projectedSeverity: projection.projectedLevel,
        affectedComponents: [proposals[0].targetComponentName],
        changeSteps: (projection.simulationResult.change_story || []).map((st) => ({
          step: st.step,
          title: st.title,
          description: st.description,
        })),
        ledgerEntries: (projection.simulationResult.modeled_risk_ledger || []).map((l) => ({
          factor: l.factor,
          points: l.points,
          evidenceCount: l.evidenceCount ?? 0,
        })),
        recommendations: groundedRecs,
      };
    }

    return {
      available: false,
      sourceMode: 'none',
      disclaimer: 'No change simulation was run and no automatic structural remediation preset applied.',
      scenarioTitle: 'No simulation executed',
      baselineRiskScore: overallRiskScore,
      projectedRiskScore: overallRiskScore,
      riskDelta: 0,
      affectedComponents: [],
      changeSteps: [],
      ledgerEntries: [],
      recommendations: groundedRecs,
    };
  };

  const simulationSection = buildSimulationSection();

  // Evidence citations & limitations (Section 13)
  const sourceCitations: TraceIQReportDocument['evidenceAndLimitations']['sourceCitations'] = [];
  for (const rel of relationshipRows) {
    const rawRel = relationships.find((r) => r.id === rel.id);
    sourceCitations.push({
      subject: `${rel.sourceName} -[${rel.type}]-> ${rel.targetName}`,
      classification: rel.classification,
      file: rel.file || 'Not recorded (inferred or declarative)',
      lineRange: rel.lineRange,
      method: rel.extractionMethod,
      confidence: rel.confidenceLabel,
      snippet: redactString(rawRel?.sourceEvidence?.snippet),
    });
  }
  for (const compRow of componentRows) {
    if (compRow.sourceLocation && compRow.sourceLocation !== 'Not recorded') {
      sourceCitations.push({
        subject: `Component: ${compRow.name} (${compRow.type})`,
        classification: 'ENTITY',
        file: compRow.sourceLocation,
        lineRange: compRow.lineRange,
        method: compRow.sourceOrigin === 'Detected' ? 'Static Entity Extraction' : 'User-Provided Declaration',
        confidence: compRow.sourceOrigin === 'Detected' ? 'HIGH' : 'DECLARED',
      });
    }
  }

  const unresolvedRelationships = relationshipRows
    .filter((r) => r.classification === 'UNRESOLVED')
    .map((r) => ({
      sourceName: r.sourceName,
      targetName: r.targetName,
      type: r.type,
      reason: r.unresolvedReason || 'Dynamic target, unresolved symbol, or ambiguous dispatch.',
      file: r.file,
      lineRange: r.lineRange,
    }));

  const limitations: string[] = [
    ...(analysis.system_risk?.missing_signals || []),
    'All dependency, risk, execution-flow, and blast-radius findings are derived statically from source code, manifests, or blueprints — not from runtime APM traces or live production logs.',
  ];
  if (model.isLimitedArchitecture && model.limitedArchitectureReason) {
    limitations.unshift(model.limitedArchitectureReason);
  }
  if (unresolvedCount > 0) {
    limitations.push(`${unresolvedCount} relationship(s) remain UNRESOLVED due to dynamic URLs, external/missing symbols, or non-static configuration.`);
  }
  if (entities.length === 0) {
    limitations.push('The active model contains zero architectural components.');
  }

  const detectedLanguages = detectLanguagesFromModel(model);
  const importantChains = buildImportantDependencyChains(model, projections.dependency, entityNameMap);
  const comparison = buildReportComparison({
    currentModel: model,
    currentAnalysis: analysis,
    currentSimulation: simulationResult,
    baseline,
  });

  // Top findings, risks & recommendations for Section 1
  const topFindings = [
    `${entities.length} architectural component(s) and ${relationships.length} relationship(s) (${projections.dependency.length} dependency edges across ${comp.edge_count} unique pairs).`,
    `${confirmedCount} CONFIRMED, ${inferredCount} INFERRED, and ${unresolvedCount} UNRESOLVED relationships (${lineCitedCount} with file + line citations).`,
    `${executionPaths.length} static execution entry point(s) reconstructed.`,
  ];
  const majorRisks =
    riskFindings.length > 0
      ? riskFindings.slice(0, 4).map((f) => `[${f.severity}] ${f.title} (${f.componentName})`)
      : [`Overall modeled structural risk is ${overallRiskScore}/100 (${overallRiskLevel}) with ${analysis.spofs.filter((s) => s.is_spof).length} SPOF(s).`];
  const keyRecommendations =
    simulationSection.recommendations.length > 0
      ? simulationSection.recommendations.slice(0, 4).map((r) => `${r.title}: ${r.rationale}`)
      : ['Review high-degree and SPOF components and verify source evidence before deployment.'];

  const plainLanguageSummary =
    entities.length === 0
      ? `No architectural components were detected for "${model.systemName}". Review upload scope or provide an architecture blueprint.`
      : `TRACEIQ analyzed "${model.systemName}" using deterministic static reconstruction and structural graph analysis. The architecture comprises ${entities.length} components connected by ${comp.edge_count} unique dependency pairs (${projections.dependency.length} dependency links). The unified 7-dimension structural risk score is ${overallRiskScore}/100 (${overallRiskLevel}), with ${analysis.spofs.filter((s) => s.is_spof).length} Single Point(s) of Failure and ${comp.cycles_count} circular dependency loop(s).`;

  const sections: ReportSectionBlock[] = [
    {
      number: 1,
      id: 'executive-summary',
      title: 'Executive Summary',
      status: entities.length > 0 ? 'available' : 'partial',
      summary: plainLanguageSummary,
      keyPoints: [...topFindings, ...majorRisks.slice(0, 2)],
      limitations: limitations.slice(0, 2),
    },
    {
      number: 2,
      id: 'project-profile',
      title: 'Project Profile and Analysis Scope',
      status: entities.length > 0 ? 'available' : 'partial',
      summary: `Input source: ${model.inputType.toUpperCase()} (${model.inputIdentity?.filename || model.systemName}); scope: ${(model.scope || 'complete').toUpperCase()}; languages observed: ${detectedLanguages.length > 0 ? detectedLanguages.join(', ') : 'Not determinable from metadata'}.`,
      keyPoints: [
        `Files inventoried: ${model.inventory?.total_files ?? 'N/A (blueprint/demo)'}`,
        `Components extracted: ${entities.length}`,
      ],
    },
    {
      number: 3,
      id: 'analysis-methodology',
      title: 'Analysis Methodology',
      status: 'available',
      summary: 'Explains the deterministic 6-stage pipeline (Architecture Reconstruction -> Dependency Graph -> Structural Analysis -> Risk Analysis -> Blast Radius -> Change Simulation) and static evidence classification boundaries.',
      keyPoints: [
        'Static source/manifest analysis only — no runtime telemetry.',
        'CONFIRMED, INFERRED, and UNRESOLVED evidence states preserved end to end.',
      ],
    },
    {
      number: 4,
      id: 'architecture-overview',
      title: 'Architecture Overview',
      status: entities.length > 0 ? 'available' : 'unavailable',
      summary: `Reconstructed topology spans ${Object.entries(componentTypeCounts).map(([k, v]) => `${v} ${k}`).join(', ') || '0 components'} across ${Object.keys(protocolCounts).length} protocol classification(s).`,
      keyPoints: importantChains.slice(0, 3).map((c) => `Chain: ${c.join(' -> ')}`),
    },
    {
      number: 5,
      id: 'component-inventory',
      title: 'Component and Service Inventory',
      status: componentRows.length > 0 ? 'available' : 'unavailable',
      summary: `${componentRows.length} component(s) inventoried with types, technologies, source locations, degree metrics, and evidence-backed responsibilities.`,
      keyPoints: componentRows.slice(0, 4).map((c) => `${c.name} (${c.type}, ${c.technology})`),
    },
    {
      number: 6,
      id: 'dependency-analysis',
      title: 'Dependency Relationship Analysis',
      status: relationshipRows.length > 0 ? 'available' : 'partial',
      summary: `${relationships.length} total edges (${projections.dependency.length} dependency projection links, ${comp.edge_count} unique pairs): ${confirmedCount} CONFIRMED, ${inferredCount} INFERRED, ${unresolvedCount} UNRESOLVED.`,
      keyPoints: importantChains.slice(0, 3).map((c) => c.join(' -> ')),
    },
    {
      number: 7,
      id: 'execution-flow-analysis',
      title: 'Execution Flow Analysis',
      status: executionPaths.length > 0 ? 'available' : 'partial',
      summary: `${executionPaths.length} static execution path(s) reconstructed (${STATIC_FLOW_DISCLAIMER}).`,
      keyPoints: executionPaths.slice(0, 3).map((p) => `${p.entryPointName} (${p.steps.length} steps, ${p.completionStatus})`),
    },
    {
      number: 8,
      id: 'structural-metrics',
      title: 'Structural Metrics and Complexity',
      status: 'available',
      summary: `V=${comp.node_count}, E_dir=${comp.edge_count}, Density=${densityVal}, Avg Total Degree=${avgTotalDeg}, Avg Out-Degree=${avgOutDeg}, Cycles=${comp.cycles_count}, Cycle Rank=${cycleRank}, Connected Components=${comp.weakly_connected_components}.`,
      keyPoints: metricItems.slice(0, 4).map((m) => `${m.label}: ${m.value}`),
    },
    {
      number: 9,
      id: 'risk-assessment',
      title: 'Risk Assessment',
      status: 'available',
      summary: `Unified 7-dimension structural risk score: ${overallRiskScore}/100 (${overallRiskLevel}) with ${riskFindings.length} finding(s) across ${analysis.system_risk?.dimensions.length || 7} weighted dimensions.`,
      keyPoints: majorRisks,
    },
    {
      number: 10,
      id: 'critical-components-spofs',
      title: 'Critical Components and Single Points of Failure',
      status: criticalRows.length > 0 ? 'available' : 'partial',
      summary: `${analysis.spofs.filter((s) => s.is_spof).length} Single Point(s) of Failure and ${criticalRows.length} priority component(s) identified.`,
      keyPoints: criticalRows.slice(0, 3).map((c) => `#${c.rank} ${c.componentName}: Risk ${c.riskScore}/100 (${c.isSpof ? 'SPOF' : 'High priority'})`),
    },
    {
      number: 11,
      id: 'blast-radius-impact',
      title: 'Blast Radius and Impact Analysis',
      status: blastRadiusSection.available ? 'available' : 'unavailable',
      summary: blastRadiusSection.available
        ? `Target "${blastRadiusSection.selectedComponentName}": ${blastRadiusSection.directDependents.length} direct caller(s), ${blastRadiusSection.transitiveDependents.length} total transitive caller(s), ${blastRadiusSection.downstreamDependencies.length} downstream dependency(s).`
        : 'No target component available for blast radius calculation.',
      keyPoints: blastRadiusSection.scopeAndLimitations,
    },
    {
      number: 12,
      id: 'change-simulation-recommendations',
      title: 'Change Simulation and Recommendations',
      status: simulationSection.available ? 'available' : 'partial',
      summary: simulationSection.available
        ? `${simulationSection.scenarioTitle}: Baseline ${simulationSection.baselineRiskScore} -> Projected ${simulationSection.projectedRiskScore} (delta ${simulationSection.riskDelta >= 0 ? '+' : ''}${simulationSection.riskDelta}).`
        : simulationSection.disclaimer,
      keyPoints: keyRecommendations.slice(0, 3),
    },
    {
      number: 13,
      id: 'evidence-limitations-conclusion',
      title: 'Evidence, Limitations, and Conclusion',
      status: 'available',
      summary: `${sourceCitations.length} source citations (${confirmedCount} CONFIRMED, ${inferredCount} INFERRED, ${unresolvedCount} UNRESOLVED relationships), ${limitations.length} documented analysis limitation(s).`,
      keyPoints: limitations.slice(0, 3),
    },
  ];

  const sourceFilesSample = (model.inventory?.files || [])
    .slice(0, 15)
    .map((f) => f.path || f.name);

  return {
    reportSchemaVersion: TRACEIQ_REPORT_SCHEMA_VERSION,
    metadata: {
      reportId: `rep_${Date.now()}`,
      reportSchemaVersion: TRACEIQ_REPORT_SCHEMA_VERSION,
      reportTitle: `${model.systemName} — Architecture & Change Intelligence Report`,
      generatedAt,
      analyzedAt: model.extractedAt || generatedAt,
      systemName: model.systemName,
      architectureVersion: model.version || '1.0.0',
      engineVersion: analysis.system_risk?.formula_version || 'phase2-unified-7dim-v1',
      inputType: model.inputType,
      analysisScope: model.scope || (model.isLimitedArchitecture ? 'partial' : 'complete'),
      completionStatus: model.isLimitedArchitecture ? 'Partial / Limited Extraction' : 'Complete Static Analysis',
      sourceFilename: model.inputIdentity?.filename,
    },
    sections,
    executiveSummary: {
      plainLanguageSummary,
      topFindings,
      majorRisks,
      keyRecommendations,
      limitations,
      overallRiskScore,
      overallRiskLevel,
      evidenceCompleteness,
    },
    projectProfile: {
      detectedLanguages,
      filesCount: model.inventory?.total_files ?? null,
      foldersCount: model.inventory?.total_folders ?? null,
      analyzedFilesSample: sourceFilesSample,
      componentCount: entities.length,
      relationshipCount: relationships.length,
      dependencyPairsCount: comp.edge_count,
      userProvidedMetadata: [
        `System Name: ${model.systemName}`,
        `Version: ${model.version || '1.0.0'}`,
        `Input Type: ${model.inputType}`,
        ...(model.inputIdentity?.filename ? [`Input Artifact: ${model.inputIdentity.filename}`] : []),
      ],
      detectedMetadata: [
        `Detected Components: ${entities.length} (${entities.filter((e) => e.source === 'Detected').length} detected, ${entities.filter((e) => e.source === 'User-provided').length} user-provided)`,
        `Detected Languages: ${detectedLanguages.length > 0 ? detectedLanguages.join(', ') : 'Not determinable from static sources'}`,
        ...(model.inventory ? [`Scanned Inventory: ${model.inventory.total_files} files across ${model.inventory.total_folders} folders`] : []),
      ],
      exclusionsAndScopeNotes: [
        ...(model.inventory?.categories_breakdown?.ignored || model.inventory?.categories_breakdown?.unsupported
          ? [
              `Non-analyzed / asset artifacts in inventory: ${(model.inventory.categories_breakdown.ignored || 0) + (model.inventory.categories_breakdown.unsupported || 0)} item(s)`,
            ]
          : []),
        'Language support in current baseline covers Go (net/http, Gin, Echo, GORM), C# / .NET (ASP.NET Core, EF Core), Java/Spring Boot, Python/Celery/FastAPI, TypeScript/JavaScript, and declarative JSON blueprints.',
      ],
      isLimitedArchitecture: Boolean(model.isLimitedArchitecture),
      limitedArchitectureReason: model.limitedArchitectureReason,
    },
    methodology: {
      pipelineStages: [
        { stage: '1. Architecture Reconstruction', description: 'Parses repository manifests, AST imports, routes, DI bindings, and blueprint specs into a unified IR.' },
        { stage: '2. Dependency Graph Projection', description: 'Separates inter-component dependencies from API exposure and structural containment edges.' },
        { stage: '3. Structural Complexity Analysis', description: 'Computes directed density, unique directed/undirected edge counts, cycle rank, and connected components.' },
        { stage: '4. Seven-Dimension Risk Analysis', description: 'Evaluates coupling, criticality, SPOFs, cycles, external exposure, depth/propagation, and broken/fragile signals.' },
        { stage: '5. Blast Radius Analysis', description: 'Computes direct and transitive upstream callers impacted by changes to or failure of any target component.' },
        { stage: '6. Change Simulation', description: 'Executes ordered in-memory mutations across cloned architecture snapshots with deterministic risk attribution.' },
      ],
      evidenceClassificationModel: [
        { state: 'CONFIRMED', definition: 'Directly corroborated by physical source file AST syntax, route decorators, import statements, or manifest entries with file/line evidence.' },
        { state: 'INFERRED', definition: 'Derived from naming conventions, configuration properties, blueprint structure, or partial type hints without full direct call-site resolution.' },
        { state: 'UNRESOLVED', definition: 'Dynamic target, interpolated URL, variable task name, or ambiguous overload where exact static binding could not be proven.' },
      ],
      staticAnalysisBoundary:
        'TRACEIQ operates strictly on static source code, configuration manifests, and architecture blueprints. It does NOT claim runtime APM monitoring, live network packet tracing, or production log telemetry.',
    },
    architectureOverview: {
      narrative:
        entities.length > 0
          ? `The "${model.systemName}" architecture consists of ${entities.length} components across ${Object.keys(componentTypeCounts).length} entity categories (${Object.entries(componentTypeCounts).map(([k, v]) => `${v} ${k}`).join(', ')}). Structural projection contains ${projections.dependency.length} inter-component dependency edges, ${projections.apiExposure.length} API exposure edges, and ${projections.containment.length} containment edges.`
          : 'No architectural entities present in the active model.',
      componentTypeCounts,
      protocolCounts,
      architecturalBoundaries: [
        `API Boundary: ${componentTypeCounts.API || 0} exposed endpoint(s) and ${projections.apiExposure.length} exposure relationship(s).`,
        `Persistence Boundary: ${componentTypeCounts.Database || 0} database/store component(s).`,
        `External System Boundary: ${componentTypeCounts['External System'] || 0} third-party integration target(s).`,
      ],
      keyObservations: [
        `Weakly connected components: ${comp.weakly_connected_components}.`,
        `Simple dependency cycles detected: ${comp.cycles_count}.`,
        ...(importantChains.length > 0
          ? [`Representative dependency chain: ${importantChains[0].join(' -> ')}`]
          : []),
      ],
    },
    components: componentRows,
    relationships: {
      totalEdges: relationships.length,
      dependencyEdgesCount: projections.dependency.length,
      uniqueDependencyPairsCount: comp.edge_count,
      apiExposureEdgesCount: projections.apiExposure.length,
      containmentEdgesCount: projections.containment.length,
      confirmedCount,
      inferredCount,
      unresolvedCount,
      importantChains,
      rows: relationshipRows,
    },
    executionFlows: {
      disclaimer: STATIC_FLOW_DISCLAIMER,
      entryPointsCount: entryPoints.length,
      paths: executionPaths,
    },
    metrics: {
      formulaVersion: analysis.system_risk?.formula_version || 'phase2-unified-7dim-v1',
      items: metricItems,
      simpleCycles: comp.simple_cycles || [],
    },
    riskAssessment: {
      overallScore: overallRiskScore,
      riskLevel: overallRiskLevel,
      assessmentStatus: analysis.system_risk?.assessment_status || 'DETERMINISTIC',
      evidenceCompleteness,
      dimensions: analysis.system_risk?.dimensions || [],
      findings: riskFindings,
    },
    criticalComponents: {
      spofCount: (analysis.spofs || []).filter((s) => s.is_spof).length,
      rankedRows: criticalRows,
    },
    blastRadius: blastRadiusSection,
    simulationAndRecommendations: simulationSection,
    evidenceAndLimitations: {
      totalCitedRelationships: lineCitedCount,
      confirmedCount,
      inferredCount,
      unresolvedCount,
      sourceCitations: sourceCitations.slice(0, 150),
      unresolvedRelationships,
      limitations,
      knownBlindSpots: [
        'Dynamic reflection, runtime dependency injection wiring from external registries, and dynamic HTTP/queue targets cannot be statically guaranteed.',
        'Cross-repository microservice boundaries outside the uploaded archive remain external unless modeled in a shared workspace.',
      ],
      conclusion:
        entities.length > 0
          ? `"${model.systemName}" exhibits an overall structural risk score of ${overallRiskScore}/100 (${overallRiskLevel}). Prioritizing remediation around the top critical/SPOF nodes and resolving ${unresolvedCount} unresolved dependency link(s) will strengthen static certainty and architectural resilience.`
          : `Analysis finished with empty component topology for "${model.systemName}". Supply source files or a valid blueprint to evaluate risk and dependencies.`,
      nextSteps: keyRecommendations,
    },
    comparison,
  };
}
