import type {
  ArchitectureModel,
  ArchitectureEntity,
  ProposedChange,
  ChangeSimulationResult,
  RiskDimensionKey,
  RiskLevel,
  UnifiedRiskFinding,
} from '../types/architecture';
import { Objective2AnalysisEngine } from './objective2AnalysisEngine';
import { ChangeSimulatorEngine } from './changeSimulatorEngine';

export interface ComponentDecisionSummary {
  componentId: string;
  name: string;
  type: string;
  technology: string;
  filePath?: string;
  riskScore: number;
  priorityIndex: number;
  riskLevel: RiskLevel;
  whyExplanation: string;
  inDegree: number;
  outDegree: number;
  incomingRelationshipCount: number;
  outgoingRelationshipCount: number;
  dimensionScores?: Record<RiskDimensionKey, number>;
  evidenceCompleteness?: number;
  attributionBasis?: string;
  attributionLimitations?: string;
  systemFindings?: UnifiedRiskFinding[];
  dependents: Array<{ id: string; name: string; type: string }>;
  dependencies: Array<{ id: string; name: string; type: string }>;
  blastRadiusCount: number;
  blastRadiusComponents: Array<{ id: string; name: string; type: string }>;
  isSpof: boolean;
  isInCycle: boolean;
  evidenceCount: number;
  evidenceItems: Array<{
    file: string;
    lineRange?: string;
    snippet?: string;
    description?: string;
    extractionMethod?: string;
    confidence?: string;
  }>;
  recommendedChecks: string[];
}

export interface RiskPriorityItem {
  rank: number;
  componentId: string;
  name: string;
  type: string;
  technology: string;
  riskScore: number;
  priorityIndex: number;
  riskLevel: RiskLevel;
  dependentsCount: number;
  dependenciesCount: number;
  incomingRelationshipCount: number;
  blastRadius: number;
  isSpof: boolean;
  isInCycle: boolean;
  primaryRiskReason: string;
  evidenceAvailable: boolean;
  evidenceCompleteness?: number;
  dimensionScores?: Record<RiskDimensionKey, number>;
}

export interface RemediationProjectionResult {
  currentRisk: number;
  currentLevel: RiskLevel;
  currentSpofCount: number;
  currentCyclesCount: number;
  currentAvgDegree: number;
  currentDensity: number;

  projectedRisk: number;
  projectedLevel: RiskLevel;
  projectedSpofCount: number;
  projectedCyclesCount: number;
  projectedAvgDegree: number;
  projectedDensity: number;

  riskDelta: number;
  isImprovement: boolean;
  metricChangesSummary: string[];
  simulationResult: ChangeSimulationResult;
}

export interface RemediationPreset {
  id: string;
  title: string;
  category: 'Decouple Hub' | 'Eliminate SPOF' | 'Prune Coupling' | 'Add Redundancy';
  targetComponentName: string;
  description: string;
  projectedImpactSummary: string;
  changes: ProposedChange[];
}

export class Objective4DecisionEngine {
  /**
   * Generates a grounded, comprehensive Decision Support Summary for a specific component.
   */
  static getComponentDecisionSummary(
    model: ArchitectureModel,
    componentId: string
  ): ComponentDecisionSummary | null {
    const entity = (model.entities || []).find((e) => e.id === componentId);
    if (!entity) return null;

    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'decision-summary');
    const metrics = analysis.component_metrics[componentId];
    const riskSummary = analysis.component_risks ? analysis.component_risks[componentId] : undefined;
    const compAttr = analysis.system_risk?.component_attributions?.[componentId];
    const compFindings = (analysis.system_risk?.findings || []).filter(
      (f) => f.component_id === componentId || f.related_component_ids?.includes(componentId)
    );

    const rawScore = compAttr
      ? compAttr.local_score_0_to_100
      : riskSummary
      ? riskSummary.risk_score * 100
      : 0;
    const riskScore = Math.round(rawScore);
    const priorityIndex = Number((rawScore / 100).toFixed(2));
    const riskLevel = compAttr
      ? compAttr.risk_level
      : riskSummary
      ? riskSummary.risk_level
      : Objective2AnalysisEngine.getRiskLevel(riskScore);

    const entitiesMap = new Map<string, ArchitectureEntity>();
    (model.entities || []).forEach((e) => entitiesMap.set(e.id, e));

    const directCallers = (metrics?.direct_callers || []).map((cid) => {
      const ent = entitiesMap.get(cid);
      return { id: cid, name: ent?.name || cid, type: ent?.type || 'Service' };
    });

    const directDeps = (metrics?.direct_dependencies || []).map((cid) => {
      const ent = entitiesMap.get(cid);
      return { id: cid, name: ent?.name || cid, type: ent?.type || 'Dependency' };
    });

    const blastRadiusList = (metrics?.upstream_callers || []).map((cid) => {
      const ent = entitiesMap.get(cid);
      return { id: cid, name: ent?.name || cid, type: ent?.type || 'Service' };
    });

    const isSpof = analysis.spofs.some((s) => s.component_id === componentId && s.is_spof);
    const isInCycle = analysis.complexity.simple_cycles.some((c) => c.includes(componentId));

    // Formulate deterministic "Why?" explanation
    const whyFactors: string[] = [];
    if (directCallers.length >= 3) {
      whyFactors.push(`${directCallers.length} distinct services depend directly on it`);
    } else if (directCallers.length > 0) {
      const incomingRelCnt = metrics?.incoming_relationship_count ?? directCallers.length;
      const edgeNote = incomingRelCnt > directCallers.length ? ` (across ${incomingRelCnt} dependency relationships)` : '';
      whyFactors.push(`${directCallers.length} distinct direct caller(s)${edgeNote} require it`);
    }

    if (isSpof) {
      whyFactors.push('it represents an architectural Single Point of Failure (SPOF)');
    }

    if (metrics && metrics.betweenness_centrality > 0.15) {
      whyFactors.push(`elevated betweenness centrality (${metrics.betweenness_centrality}) places it on key communication paths`);
    }

    if (isInCycle) {
      whyFactors.push('it is involved in a circular dependency loop');
    }

    if (directDeps.length >= 4) {
      whyFactors.push(`high fan-out with ${directDeps.length} outgoing dependencies`);
    }

    const systemRiskScore = Objective2AnalysisEngine.calculateDeterministicRiskScore(analysis);
    const whyExplanation = whyFactors.length > 0
      ? `${entity.name} has a component risk priority score of ${riskScore}/100 [${riskLevel}] (Priority Index: ${priorityIndex.toFixed(2)}) because ${whyFactors.join(', ')}. (System Structural Risk: ${systemRiskScore}/100).`
      : `${entity.name} maintains a balanced structural coupling posture with a component risk priority score of ${riskScore}/100 [${riskLevel}]. (System Structural Risk: ${systemRiskScore}/100).`;

    // Extract code evidence citations
    const evidenceItems: Array<{
      file: string;
      lineRange?: string;
      snippet?: string;
      description?: string;
      extractionMethod?: string;
      confidence?: string;
    }> = [];

    // Relationship evidence
    (model.relationships || []).forEach((rel) => {
      if ((rel.source === componentId || rel.target === componentId) && rel.sourceEvidence) {
        const line = rel.sourceEvidence.line;
        const lineEnd = rel.sourceEvidence.lineEnd;
        const lineRange = rel.sourceEvidence.lineRange || (line ? (lineEnd && lineEnd !== line ? `${line}–${lineEnd}` : `${line}`) : undefined);
        evidenceItems.push({
          file: rel.sourceEvidence.file || 'manifest',
          lineRange,
          snippet: rel.sourceEvidence.snippet,
          description: rel.sourceEvidence.description || `${rel.source} ${rel.type} ${rel.target}`,
          extractionMethod: rel.sourceEvidence.method || (rel.sourceEvidence as any).extractionMethod || 'AST Dependency Detection',
          confidence:
            typeof rel.sourceEvidence.confidence === 'number'
              ? `${Math.round(rel.sourceEvidence.confidence * 100)}%`
              : rel.sourceEvidence.confidence || 'HIGH (95%+)',
        });
      }
    });

    // Entity metadata evidence
    if (entity.metadata?.filePath) {
      const line = entity.metadata.line;
      const endLine = entity.metadata.endLine;
      const lineRange = line ? (endLine && endLine !== line ? `${line}–${endLine}` : `${line}`) : undefined;
      evidenceItems.push({
        file: entity.metadata.filePath,
        lineRange,
        snippet: entity.metadata.snippet || entity.metadata.sourceCode,
        description: `Component declaration in ${entity.metadata.filePath}`,
        extractionMethod: 'Source AST Entity Extraction',
        confidence: 'HIGH (98%+)',
      });
    }

    // Grounded recommended pre-deployment engineering checks
    const recommendedChecks: string[] = [];
    if (directCallers.length > 0) {
      recommendedChecks.push(
        `Review contract and interface stability for ${directCallers.length} dependent caller service(s): ${directCallers.slice(0, 3).map((c) => c.name).join(', ')}${directCallers.length > 3 ? '...' : ''}.`
      );
    }

    if (isSpof) {
      recommendedChecks.push(
        `Verify failover routing, horizontal replicas, or circuit-breaker policies to mitigate Single Point of Failure vulnerability.`
      );
    }

    if (isInCycle) {
      recommendedChecks.push(
        `Examine cyclic call graph to prevent distributed recursion deadlocks and startup synchronization timeouts.`
      );
    }

    if (directDeps.some((d) => d.type === 'Database')) {
      const db = directDeps.find((d) => d.type === 'Database');
      recommendedChecks.push(
        `Audit database schema migrations, query connection timeouts, and connection pool sizing for ${db?.name || 'datastore'}.`
      );
    }

    if (directDeps.some((d) => d.type === 'External System')) {
      const ext = directDeps.find((d) => d.type === 'External System');
      recommendedChecks.push(
        `Validate external boundary timeout limits, retry backoff algorithms, and fallback SLAs for ${ext?.name || 'third-party gateway'}.`
      );
    }

    recommendedChecks.push(
      `Execute integration test suite across the ${Math.max(1, blastRadiusList.length)} component(s) in the modeled blast radius.`
    );

    return {
      componentId,
      name: entity.name,
      type: entity.type,
      technology: entity.technology || 'Generic',
      filePath: entity.metadata?.filePath,
      riskScore,
      priorityIndex,
      riskLevel,
      whyExplanation,
      inDegree: metrics?.in_degree ?? directCallers.length,
      outDegree: metrics?.out_degree ?? directDeps.length,
      incomingRelationshipCount: metrics?.incoming_relationship_count ?? directCallers.length,
      outgoingRelationshipCount: metrics?.outgoing_relationship_count ?? directDeps.length,
      dimensionScores: compAttr?.dimension_scores ?? riskSummary?.dimension_scores,
      evidenceCompleteness: compAttr?.evidence_completeness ?? riskSummary?.evidence_completeness,
      attributionBasis: compAttr?.attribution_basis ?? riskSummary?.attribution_basis,
      attributionLimitations: compAttr?.limitations,
      systemFindings: compFindings,
      dependents: directCallers,
      dependencies: directDeps,
      blastRadiusCount: metrics?.upstream_callers_count || blastRadiusList.length,
      blastRadiusComponents: blastRadiusList,
      isSpof,
      isInCycle,
      evidenceCount: evidenceItems.length,
      evidenceItems,
      recommendedChecks,
    };
  }

  /**
   * Returns all components ranked by structural risk priority descending.
   */
  static getRankedRiskPriorities(model: ArchitectureModel): RiskPriorityItem[] {
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'risk-priorities');
    const entities = model.entities || [];
    const entitiesMap = new Map<string, ArchitectureEntity>();
    entities.forEach((e) => entitiesMap.set(e.id, e));

    const spofSet = new Set(analysis.spofs.filter((s) => s.is_spof).map((s) => s.component_id));
    const cycleSet = new Set<string>();
    analysis.complexity.simple_cycles.forEach((c) => c.forEach((id) => cycleSet.add(id)));

    const items: RiskPriorityItem[] = entities.map((ent) => {
      const metrics = analysis.component_metrics[ent.id];
      const riskSummary = analysis.component_risks ? analysis.component_risks[ent.id] : undefined;
      const compAttr = analysis.system_risk?.component_attributions?.[ent.id];
      const rawScore = compAttr
        ? compAttr.local_score_0_to_100
        : riskSummary
        ? riskSummary.risk_score * 100
        : 0;
      const riskScore = Math.round(rawScore);
      const priorityIndex = Number((rawScore / 100).toFixed(2));
      const riskLevel = compAttr
        ? compAttr.risk_level
        : riskSummary
        ? riskSummary.risk_level
        : Objective2AnalysisEngine.getRiskLevel(riskScore);

      const isSpof = spofSet.has(ent.id);
      const isInCycle = cycleSet.has(ent.id);
      const inDegree = metrics?.in_degree || 0;
      const outDegree = metrics?.out_degree || 0;
      const blastRadius = metrics?.upstream_callers_count || 0;

      // Primary reason
      let primaryRiskReason = 'Balanced structural coupling';
      if (isSpof) {
        primaryRiskReason = 'Single Point of Failure (SPOF) with high downstream reachability';
      } else if (isInCycle) {
        primaryRiskReason = 'Participates in circular dependency loop';
      } else if (inDegree >= 4) {
        primaryRiskReason = `High fan-in centrality with ${inDegree} direct dependent callers`;
      } else if (outDegree >= 4) {
        primaryRiskReason = `High outbound coupling with ${outDegree} dependencies`;
      } else if (ent.type === 'Database') {
        primaryRiskReason = 'Shared state datastore bottleneck';
      }

      const hasEvidence = !!(
        ent.metadata?.filePath ||
        model.relationships.some((r) => (r.source === ent.id || r.target === ent.id) && !!r.sourceEvidence)
      );

      return {
        rank: 1, // Will be set after sort
        componentId: ent.id,
        name: ent.name,
        type: ent.type,
        technology: ent.technology || 'Generic',
        riskScore,
        priorityIndex,
        riskLevel,
        dependentsCount: inDegree,
        dependenciesCount: outDegree,
        incomingRelationshipCount: metrics?.incoming_relationship_count ?? inDegree,
        blastRadius,
        isSpof,
        isInCycle,
        primaryRiskReason,
        evidenceAvailable: hasEvidence,
        evidenceCompleteness: compAttr?.evidence_completeness ?? riskSummary?.evidence_completeness,
        dimensionScores: compAttr?.dimension_scores ?? riskSummary?.dimension_scores,
      };
    });

    items.sort((a, b) => b.riskScore - a.riskScore || b.blastRadius - a.blastRadius || a.name.localeCompare(b.name));
    items.forEach((item, idx) => {
      item.rank = idx + 1;
    });

    return items;
  }

  /**
   * Generates actionable remediation proposals to improve architecture safety and reduce structural risk.
   */
  static getRemediationProposals(model: ArchitectureModel): RemediationPreset[] {
    const presets: RemediationPreset[] = [];
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'proposals');
    const entities = model.entities || [];

    // 1. Proposal for SPOF Elimination (e.g. databases or critical services with 0 redundancy)
    const spofs = analysis.spofs.filter((s) => s.is_spof);
    if (spofs.length > 0) {
      const topSpof = spofs[0];
      const spofEnt = entities.find((e) => e.id === topSpof.component_id);
      if (spofEnt) {
        const replicaId = `${spofEnt.id}-replica`;
        presets.push({
          id: `remed-spof-${spofEnt.id}`,
          title: `Eliminate SPOF: Replicate ${spofEnt.name}`,
          category: 'Eliminate SPOF',
          targetComponentName: spofEnt.name,
          description: `Introduce a redundant secondary replica (${spofEnt.name} Replica) to eliminate structural articulation bottleneck.`,
          projectedImpactSummary: `Reduces single point of failure exposure; eliminates 1 critical articulation bottleneck across ${topSpof.affected_components_count} dependent service(s).`,
          changes: [
            {
              id: `chg-rep-${Date.now()}`,
              action: 'add_component',
              description: `Add Redundant Replica '${spofEnt.name} Replica' (${spofEnt.type})`,
              component: {
                id: replicaId,
                name: `${spofEnt.name} Replica`,
                type: spofEnt.type,
                technology: spofEnt.technology || 'Failover Cluster',
                source: 'User-provided',
                description: `High-availability secondary replica for ${spofEnt.name}`,
              },
            },
          ],
        });
      }
    }

    // 2. Proposal for Hub Decoupling (High In-Degree or High Betweenness)
    const criticals = analysis.critical_components.filter((c) => c.criticality_tier === 'CRITICAL');
    if (criticals.length > 0) {
      const topCrit = criticals[0];
      const critEnt = entities.find((e) => e.id === topCrit.component_id);
      if (critEnt) {
        const queueId = `comp-event-queue-${Date.now().toString().slice(-4)}`;
        presets.push({
          id: `remed-decouple-${critEnt.id}`,
          title: `Decouple High-Centrality Hub: ${critEnt.name}`,
          category: 'Decouple Hub',
          targetComponentName: critEnt.name,
          description: `Introduce an asynchronous message bus/event buffer to decouple synchronous callers from ${critEnt.name}.`,
          projectedImpactSummary: `Reduces synchronous coupling between ${critEnt.name} and upstream callers, mitigating cascading backpressure.`,
          changes: [
            {
              id: `chg-queue-${Date.now()}`,
              action: 'add_component',
              description: `Add Asynchronous Message Buffer 'Event Broker (${critEnt.name})'`,
              component: {
                id: queueId,
                name: `Event Broker (${critEnt.name})`,
                type: 'Service',
                technology: 'Kafka / PubSub',
                source: 'User-provided',
                description: `Asynchronous decoupling broker for ${critEnt.name}`,
              },
            },
          ],
        });
      }
    }

    // 3. Proposal for Circular Dependency Resolution
    if (analysis.complexity.cycles_count > 0 && analysis.complexity.simple_cycles.length > 0) {
      const cycle = analysis.complexity.simple_cycles[0];
      if (cycle.length >= 2) {
        const c1 = entities.find((e) => e.id === cycle[0]);
        const c2 = entities.find((e) => e.id === cycle[1]);
        presets.push({
          id: `remed-cycle-${cycle[0]}-${cycle[1]}`,
          title: `Break Cyclic Dependency Loop (${cycle.length} nodes)`,
          category: 'Prune Coupling',
          targetComponentName: c1?.name || cycle[0],
          description: `Break recursive circular loop between ${c1?.name || cycle[0]} and ${c2?.name || cycle[1]} by refactoring direct call into unidirectional notification.`,
          projectedImpactSummary: `Eliminates cyclic deadlock hazards and mutual deployment locks.`,
          changes: [
            {
              id: `chg-cycle-break-${Date.now()}`,
              action: 'remove_dependency',
              description: `Remove direct backward call link: ${c2?.name || cycle[1]} → ${c1?.name || cycle[0]}`,
              relationship: {
                id: `rel-${cycle[1]}-${cycle[0]}`,
                source: cycle[1],
                target: cycle[0],
                type: 'CALLS',
              },
            },
          ],
        });
      }
    }

    // 4. Fallback generic decoupling proposal if architecture is already well balanced
    if (presets.length === 0 && entities.length > 2) {
      const firstService = entities.find((e) => e.type === 'Service') || entities[0];
      const secondService = entities.find((e) => e.id !== firstService.id) || entities[1];
      presets.push({
        id: 'remed-cache-proxy',
        title: `Introduce Cache Proxy for ${firstService.name}`,
        category: 'Prune Coupling',
        targetComponentName: firstService.name,
        description: `Add an in-memory cache proxy between ${secondService.name} and ${firstService.name} to buffer repetitive requests.`,
        projectedImpactSummary: `Decreases direct query loads and isolates transient call spikes.`,
        changes: [
          {
            id: `chg-cache-${Date.now()}`,
            action: 'add_component',
            description: `Add Cache Proxy for '${firstService.name}'`,
            component: {
              id: `comp-cache-${Date.now().toString().slice(-4)}`,
              name: `${firstService.name} Cache Proxy`,
              type: 'Service',
              technology: 'Redis Cache',
              source: 'User-provided',
              description: `Caching layer to reduce load on ${firstService.name}`,
            },
          },
        ],
      });
    }

    return presets;
  }

  /**
   * Executes a safe, in-memory deep-copy remediation projection using the ChangeSimulatorEngine.
   * Compares the Current Architecture against the Simulated Improved Architecture.
   */
  static projectRemediation(
    model: ArchitectureModel,
    changes: ProposedChange[]
  ): RemediationProjectionResult {
    // 1. Run isolated simulation via ChangeSimulatorEngine
    const simResult = ChangeSimulatorEngine.simulateChange(model, changes, 'remediation-run');

    // 2. Compute baseline analysis and metrics
    const baseAnalysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'remed-base');
    const baseScore = Objective2AnalysisEngine.calculateDeterministicRiskScore(baseAnalysis);
    const baseLevel = Objective2AnalysisEngine.getRiskLevel(baseScore);
    const baseSpofs = baseAnalysis.spofs.filter((s) => s.is_spof).length;
    const baseCycles = baseAnalysis.complexity.cycles_count;
    const baseAvgDegree = Number(baseAnalysis.complexity.average_degree.toFixed(2));
    const baseDensity = Number(baseAnalysis.complexity.density.toFixed(3));

    // 3. Compute projected hypothetical analysis and metrics
    const hypoAnalysis = Objective2AnalysisEngine.analyzeArchitecture(
      simResult.hypothetical_architecture,
      'remed-hypo'
    );
    const hypoScore = Objective2AnalysisEngine.calculateDeterministicRiskScore(hypoAnalysis);
    const hypoLevel = Objective2AnalysisEngine.getRiskLevel(hypoScore);
    const hypoSpofs = hypoAnalysis.spofs.filter((s) => s.is_spof).length;
    const hypoCycles = hypoAnalysis.complexity.cycles_count;
    const hypoAvgDegree = Number(hypoAnalysis.complexity.average_degree.toFixed(2));
    const hypoDensity = Number(hypoAnalysis.complexity.density.toFixed(3));

    // Risk delta
    const riskDelta = Number((hypoScore - baseScore).toFixed(1));
    const isImprovement = riskDelta < 0;

    // Explain which graph metrics changed
    const metricChangesSummary: string[] = [];
    if (hypoSpofs < baseSpofs) {
      metricChangesSummary.push(`Eliminated ${baseSpofs - hypoSpofs} Single Point(s) of Failure (SPOFs) via redundancy.`);
    } else if (hypoSpofs > baseSpofs) {
      metricChangesSummary.push(`Introduced ${hypoSpofs - baseSpofs} new articulation point(s).`);
    }

    if (hypoCycles < baseCycles) {
      metricChangesSummary.push(`Resolved ${baseCycles - hypoCycles} circular dependency cycle(s).`);
    } else if (hypoCycles > baseCycles) {
      metricChangesSummary.push(`Introduced ${hypoCycles - baseCycles} cyclic dependency loop(s).`);
    }

    if (hypoAvgDegree < baseAvgDegree) {
      metricChangesSummary.push(`Reduced average total degree (2E_dir/V) from ${baseAvgDegree} to ${hypoAvgDegree} incident connections/node.`);
    } else if (hypoAvgDegree > baseAvgDegree) {
      metricChangesSummary.push(`Increased average total degree (2E_dir/V) from ${baseAvgDegree} to ${hypoAvgDegree} incident connections/node.`);
    }

    if (hypoDensity < baseDensity) {
      metricChangesSummary.push(`Lowered overall graph density from ${baseDensity} to ${hypoDensity}.`);
    }

    if (metricChangesSummary.length === 0) {
      metricChangesSummary.push('Structural graph metrics remained stable with zero critical regressions.');
    }

    return {
      currentRisk: baseScore,
      currentLevel: baseLevel,
      currentSpofCount: baseSpofs,
      currentCyclesCount: baseCycles,
      currentAvgDegree: baseAvgDegree,
      currentDensity: baseDensity,

      projectedRisk: hypoScore,
      projectedLevel: hypoLevel,
      projectedSpofCount: hypoSpofs,
      projectedCyclesCount: hypoCycles,
      projectedAvgDegree: hypoAvgDegree,
      projectedDensity: hypoDensity,

      riskDelta,
      isImprovement,
      metricChangesSummary,
      simulationResult: simResult,
    };
  }

  /**
   * Plain-English translations of mathematical graph metrics for engineers.
   */
  static getMetricExplanations(): Record<string, string> {
    return {
      risk_score:
        'Canonical 7-dimension structural risk score (0-100) evaluating dependency coupling (16%), dependency criticality (16%), operational SPOF candidates (20%), cyclic dependencies (16%), external boundary exposure (8%), propagation depth (10%), and broken/fragile/incomplete evidence (14%). Thresholds: CRITICAL >= 70, HIGH >= 50, MEDIUM >= 25, LOW < 25.',
      spofs: 'Single Points of Failure are articulation components whose failure disconnects dependent services with no alternate route.',
      cycles: 'Circular call loops (e.g. A → B → C → A) create bidirectional coupling and raise distributed deadlock and deployment ordering hazards.',
      cycle_rank: 'Topological Cycle Rank (E_undir - V + P): counts independent undirected structural loops in the undirected dependency projection (distinct from McCabe control-flow complexity).',
      density: 'The ratio of unique directed dependency pairs (E_dir) to the maximum possible directed pairs V*(V-1). Lower density reflects a more decoupled architecture.',
      average_degree: 'Average Total Degree (2 * E_dir / V): average total incident dependency pairs (incoming + outgoing) per component in the simple directed dependency projection.',
      average_total_degree: 'Average Total Degree (2 * E_dir / V): average total incident dependency pairs (incoming + outgoing) per component across the system.',
      average_out_degree: 'Average Out-Degree (E_dir / V): average number of unique outgoing dependency pairs per component.',
      betweenness: 'Measures how often a service sits on the shortest communication path between other services. High betweenness indicates a potential traffic bottleneck.',
      pagerank: 'Structural importance score based on incoming call volume and the structural weight of the calling components.',
      blast_radius: 'The total number of upstream services that directly or transitively depend on this component and would be affected by its modification or failure.',
    };
  }
}
