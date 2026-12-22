import React, { useState, useMemo } from 'react';
import {
  Search,
  Network,
} from 'lucide-react';
import type {
  ArchitectureModel,
  RiskDimensionKey,
  RiskDimensionScore,
  RiskSourceLocation,
  SupportingEvidenceObservation,
} from '../../types/architecture';
import type { DecisionSubSection, NavRoute } from '../layout/Sidebar';
import { Objective2AnalysisEngine } from '../../engine/objective2AnalysisEngine';

interface RiskFinding {
  id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  category:
    | 'SPOF'
    | 'Coupling'
    | 'Criticality'
    | 'Cycles'
    | 'External Exposure'
    | 'Depth & Propagation'
    | 'Broken / Fragile'
    | 'Data Isolation';
  dimensionKey?: RiskDimensionKey;
  riskContribution?: number | null;
  dimensionWeightedScore?: number;
  dimensionWeight?: number;
  triggeringCondition?: string;
  confidence?: string;
  evidenceCompleteness?: number;
  limitations?: string;
  supportingRelationshipIds?: string[];
  sourceLocations?: RiskSourceLocation[];
  componentId: string;
  componentName: string;
  componentType: string;
  description: string;
  evidenceFile: string;
  blastRadius: number;
  remediation: string;
  inDegree: number;
  outDegree: number;
  incomingRelationshipCount?: number;
  betweenness: number;
  pagerank: number;
  isSpof: boolean;
  maxDepth: number;
  longestPath: string[];
  supportingEvidence?: SupportingEvidenceObservation[];
}

interface RiskAnalysisPageProps {
  model: ArchitectureModel;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
  onSelectEntity: (id: string) => void;
}

const DIM_TO_CATEGORY: Record<RiskDimensionKey, RiskFinding['category']> = {
  coupling: 'Coupling',
  criticality: 'Criticality',
  spof: 'SPOF',
  cycles: 'Cycles',
  external_exposure: 'External Exposure',
  depth_propagation: 'Depth & Propagation',
  broken_fragile: 'Broken / Fragile',
};

const DIM_REMEDIATION: Record<RiskDimensionKey, string> = {
  coupling: 'Split tightly coupled modules behind stable interfaces or asynchronous boundaries to reduce excess edges.',
  criticality: 'Decompose central hub responsibilities or introduce façade/gateway separation to lower traffic concentration.',
  spof: 'Introduce redundant routing paths, replicate stateful instances, or add circuit breakers and fallback queues.',
  cycles: 'Break circular dependency loops via dependency inversion, shared domain abstractions, or event-driven decoupling.',
  external_exposure: 'Enforce timeout budgets, retry backoff policies, circuit breakers, and contract adapters around external systems.',
  depth_propagation: 'Flatten deep synchronous call chains using asynchronous messaging, bulkheads, or coarse-grained caching.',
  broken_fragile: 'Resolve missing entity targets, disambiguate unresolved static symbols, and verify low-confidence dependency links.',
};

export const RiskAnalysisPage: React.FC<RiskAnalysisPageProps> = ({
  model,
  onNavigate,
  onSelectEntity,
}) => {
  const [selectedSeverity, setSelectedSeverity] = useState<string>('ALL');
  const [selectedDimension, setSelectedDimension] = useState<RiskDimensionKey | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFinding, setActiveFinding] = useState<RiskFinding | null>(null);

  // Compute full Objective 2 graph metrics deterministically
  const analysisResult = useMemo(() => {
    return Objective2AnalysisEngine.analyzeArchitecture(model);
  }, [model]);

  // Overall Structural Risk Score (0 - 100)
  const overallRiskScore = useMemo(() => {
    return Objective2AnalysisEngine.calculateDeterministicRiskScore(analysisResult);
  }, [analysisResult]);

  // Build comprehensive evidence-linked architectural risk findings from canonical Phase 2 assessment + pair risks
  const findings = useMemo<RiskFinding[]>(() => {
    const list: RiskFinding[] = [];
    const metrics = analysisResult.component_metrics;
    const spofs = analysisResult.spofs;
    const highRiskDeps = analysisResult.high_risk_dependencies;
    const entities = model.entities || [];
    const spofMap = new Map(spofs.map((s) => [s.component_id, s]));

    // 1. Canonical 7-dimension findings (with full source location, relationship, contribution & completeness lineage)
    (analysisResult.system_risk?.findings || []).forEach((uf) => {
      const primaryCompId = uf.component_id || uf.related_component_ids?.[0] || entities[0]?.id || 'system';
      const ent = entities.find((e) => e.id === primaryCompId);
      const m = metrics[primaryCompId];
      const spofMeta = spofMap.get(primaryCompId);

      const fileRefs = (uf.source_locations || [])
        .filter((l) => l.file)
        .map((l) => `${l.file}${l.line_range ? `:${l.line_range}` : l.line_start ? `:${l.line_start}` : ''}`);
      const uniqueFiles = Array.from(new Set(fileRefs));

      list.push({
        id: uf.id,
        title: uf.title,
        severity: uf.severity,
        category: DIM_TO_CATEGORY[uf.dimension],
        dimensionKey: uf.dimension,
        riskContribution: uf.risk_contribution,
        dimensionWeightedScore: uf.dimension_weighted_score,
        dimensionWeight: uf.dimension_weight,
        triggeringCondition: uf.triggering_condition,
        confidence: uf.confidence,
        evidenceCompleteness: uf.evidence_completeness,
        limitations: uf.limitations,
        supportingRelationshipIds: uf.supporting_relationship_ids,
        sourceLocations: uf.source_locations,
        componentId: primaryCompId,
        componentName: uf.component_name || ent?.name || model.systemName,
        componentType: ent?.type || 'System',
        description: uf.description,
        evidenceFile:
          uniqueFiles.length > 0
            ? uniqueFiles.slice(0, 3).join(', ')
            : 'No physical source location recorded',
        blastRadius:
          uf.dimension === 'spof'
            ? spofMeta?.affected_components_count ?? uf.related_component_ids?.length ?? 0
            : m?.upstream_callers_count ?? uf.related_component_ids?.length ?? 0,
        remediation: DIM_REMEDIATION[uf.dimension],
        inDegree: m?.in_degree || 0,
        outDegree: m?.out_degree || 0,
        incomingRelationshipCount: spofMeta?.incoming_relationship_count ?? m?.incoming_relationship_count,
        betweenness: m?.betweenness_centrality || 0,
        pagerank: m?.pagerank || 0,
        isSpof: Boolean(spofMeta?.is_spof),
        maxDepth: m?.max_dependency_depth || analysisResult.complexity.max_dependency_depth || 0,
        longestPath:
          uf.dimension === 'cycles' && uf.evidence_refs.length > 0
            ? uf.evidence_refs
            : spofMeta?.severed_paths?.[0] || m?.longest_downstream_path || [],
      });
    });

    // 2. High-Risk Dependency Pairs (aggregated per unique source -> target pair, preserving supporting observations)
    highRiskDeps
      .filter((d) => d.risk_level === 'CRITICAL' || d.risk_level === 'HIGH')
      .forEach((dep) => {
        const srcEnt = entities.find((e) => e.id === dep.source_id);
        const tgtEnt = entities.find((e) => e.id === dep.target_id);
        const m = metrics[dep.source_id];
        const mechanismTypes =
          dep.supporting_relationship_types && dep.supporting_relationship_types.length > 0
            ? dep.supporting_relationship_types
            : [dep.type];
        const mechanismLabel = mechanismTypes.join(' + ');
        const obsCount = dep.supporting_relationship_count ?? dep.supporting_evidence?.length ?? 1;
        const obsSummary =
          obsCount > 1
            ? ` [Supported by ${obsCount} observations: ${mechanismTypes.join(', ')}]`
            : '';

        const evidenceRefs = (dep.supporting_evidence || [])
          .filter((ev) => ev.file)
          .map((ev) => `${ev.file}${ev.lineRange ? `:${ev.lineRange}` : ev.line ? `:${ev.line}` : ''}`);
        const relFallback = (model.relationships || []).find((r) => r.id === dep.relationship_id);
        const fallbackRef = relFallback?.sourceEvidence?.file
          ? `${relFallback.sourceEvidence.file}${
              relFallback.sourceEvidence.lineRange
                ? `:${relFallback.sourceEvidence.lineRange}`
                : relFallback.sourceEvidence.line
                ? `:${relFallback.sourceEvidence.line}`
                : ''
            }`
          : 'No physical source location recorded';

        const pairLocations: RiskSourceLocation[] = (dep.supporting_evidence || []).map((obs) => ({
          relationship_id: obs.relationship_id,
          file: obs.file,
          line_start: obs.line,
          line_range: obs.lineRange,
          snippet: obs.snippet,
          extraction_method: obs.method,
          confidence: obs.confidence,
        }));

        list.push({
          id: `dep-${dep.source_id}->${dep.target_id}`,
          title: `High-Risk Dependency: ${srcEnt?.name || dep.source_id} → ${tgtEnt?.name || dep.target_id} (${mechanismLabel})`,
          severity: dep.risk_level === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
          category: 'Coupling',
          dimensionKey: 'coupling',
          supportingRelationshipIds: dep.supporting_relationship_ids,
          sourceLocations: pairLocations,
          componentId: dep.source_id,
          componentName: srcEnt?.name || dep.source_id,
          componentType: srcEnt?.type || 'Service',
          description: `${dep.risk_factors.join(' ')}${obsSummary}`,
          evidenceFile: evidenceRefs.length > 0 ? Array.from(new Set(evidenceRefs)).join(', ') : fallbackRef,
          blastRadius: m?.upstream_callers_count ?? 0,
          remediation: 'Add resilience timeout or circuit breaker on outbound dependency.',
          inDegree: m?.in_degree || 0,
          outDegree: m?.out_degree || 0,
          incomingRelationshipCount: m?.incoming_relationship_count,
          betweenness: m?.betweenness_centrality || 0,
          pagerank: m?.pagerank || 0,
          isSpof: dep.is_target_spof,
          maxDepth: 1,
          longestPath: dep.propagation_path,
          supportingEvidence: dep.supporting_evidence,
        });
      });

    // Default Informational if zero findings and topology is clean
    if (list.length === 0) {
      list.push({
        id: 'clean-arch',
        title: 'Zero Structural Risk Findings Detected',
        severity: 'LOW',
        category: 'Coupling',
        componentId: entities[0]?.id || 'root',
        componentName: entities[0]?.name || 'Baseline',
        componentType: 'System',
        description: 'No operational SPOFs, circular cycles, coupling concentrations, or evidence gaps detected across the 7 canonical dimensions.',
        evidenceFile: 'No risk edges detected',
        blastRadius: 0,
        remediation: 'Maintain current separation of concerns.',
        inDegree: 0,
        outDegree: 0,
        betweenness: 0,
        pagerank: 0,
        isSpof: false,
        maxDepth: 0,
        longestPath: [],
      });
    }

    return list;
  }, [analysisResult, model]);

  // Counts
  const critCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  const highCount = findings.filter((f) => f.severity === 'HIGH').length;
  const medCount = findings.filter((f) => f.severity === 'MEDIUM').length;
  const lowCount = findings.filter((f) => f.severity === 'LOW').length;

  // Filtered findings
  const filteredFindings = useMemo(() => {
    return findings.filter((f) => {
      if (selectedSeverity !== 'ALL' && f.severity !== selectedSeverity) {
        return false;
      }
      if (selectedDimension && f.dimensionKey !== selectedDimension) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          f.title.toLowerCase().includes(q) ||
          f.componentName.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [findings, selectedSeverity, selectedDimension, searchQuery]);

  const activeDimObj: RiskDimensionScore | undefined = useMemo(
    () => analysisResult.system_risk?.dimensions.find((d) => d.key === selectedDimension),
    [analysisResult, selectedDimension]
  );

  const handleInspectFinding = (finding: RiskFinding) => {
    onSelectEntity(finding.componentId);
    onNavigate('architecture');
  };

  const handleViewFindingEvidence = (finding: RiskFinding) => {
    onSelectEntity(finding.componentId);
    onNavigate('decision-evidence', 'evidence');
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
      {/* Top Banner: Risk Ledger & Objective 2 System Risk Score */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-800">
            {model.systemName}
          </div>

          {/* Overall System Risk Badge */}
          <div className="flex items-center gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="text-right">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Structural Risk Score
              </div>
              <div className="text-xl font-extrabold text-slate-900 font-mono leading-none mt-0.5">
                {overallRiskScore}
                <span className="text-xs text-slate-400 font-normal"> / 100</span>
              </div>
            </div>
            {(() => {
              const overallRiskLevel =
                analysisResult.system_risk?.risk_level ??
                Objective2AnalysisEngine.getRiskLevel(overallRiskScore);
              const badgeColor =
                overallRiskLevel === 'CRITICAL'
                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                  : overallRiskLevel === 'HIGH'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : overallRiskLevel === 'MEDIUM'
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
              return (
                <div className={`px-2.5 h-10 rounded-xl flex items-center justify-center font-bold text-xs ${badgeColor}`}>
                  {overallRiskLevel}
                </div>
              );
            })()}
          </div>
        </div>

        {analysisResult.system_risk && (
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-700 uppercase tracking-wider">
                Canonical 7-Dimension Risk Breakdown
              </span>
              <span className="text-slate-500 font-mono">
                Status: {analysisResult.system_risk.assessment_status} • Evidence Completeness:{' '}
                {Math.round(analysisResult.system_risk.evidence_completeness * 100)}%
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {analysisResult.system_risk.dimensions.map((dim) => {
                const isSelected = selectedDimension === dim.key;
                return (
                  <button
                    key={dim.key}
                    type="button"
                    onClick={() => setSelectedDimension((prev) => (prev === dim.key ? null : dim.key))}
                    className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-violet-50 border-violet-400 ring-1 ring-violet-300'
                        : 'bg-slate-50 border-slate-200/80 hover:border-slate-300'
                    }`}
                    title={`Click to inspect ${dim.label} formula, inputs & filter findings`}
                  >
                    <div className="text-[10px] font-semibold text-slate-500 truncate">{dim.label}</div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span className="text-xs font-mono font-bold text-slate-900">
                        {dim.weighted_score.toFixed(1)}
                        <span className="text-[10px] font-normal text-slate-400">/{dim.weight}</span>
                      </span>
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                          dim.severity === 'CRITICAL' || dim.severity === 'HIGH'
                            ? 'bg-rose-100 text-rose-700'
                            : dim.severity === 'MEDIUM'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {dim.severity}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            {activeDimObj && (
              <div className="p-3 rounded-lg bg-slate-50 border border-violet-200/80 text-[11px] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {activeDimObj.label} — {activeDimObj.weighted_score.toFixed(2)} / {activeDimObj.weight} pts (Normalized: {(activeDimObj.normalized_score * 100).toFixed(1)}/100)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDimension(null)}
                    className="text-[10px] font-semibold text-violet-700 hover:underline cursor-pointer"
                  >
                    Clear dimension filter
                  </button>
                </div>
                <div className="font-mono text-[10px] bg-slate-900 text-slate-100 p-2 rounded overflow-x-auto">
                  {activeDimObj.formula}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(activeDimObj.inputs).map(([k, v]) => (
                    <span key={k} className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700">
                      {k}: {String(v)}
                    </span>
                  ))}
                </div>
                {activeDimObj.evidence.length > 0 && (
                  <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                    {activeDimObj.evidence.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
                {activeDimObj.limitations && (
                  <div className="text-[10px] text-slate-500 italic">Limitation: {activeDimObj.limitations}</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 5 Summary Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {/* Critical Components */}
          <div
            className="bg-white p-3.5 rounded-xl border border-rose-200 shadow-2xs"
            title="Services with high central traffic whose disruption impacts numerous dependent components."
          >
            <div className="text-[11px] text-rose-700 font-bold uppercase tracking-wider">
              Critical Services
            </div>
            <div className="text-2xl font-extrabold text-rose-900 mt-1 font-mono">
              {analysisResult.critical_components.filter((c) => c.criticality_tier === 'CRITICAL').length}
            </div>
            <div className="text-[10px] text-rose-600 mt-0.5 truncate">Most depended-upon services</div>
          </div>

          {/* High Risk Dependencies */}
          <div
            className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs"
            title="Direct connections pointing toward critical nodes with high blast radius."
          >
            <div className="text-[11px] text-amber-700 font-bold uppercase tracking-wider">
              High-Risk Links
            </div>
            <div className="text-2xl font-extrabold text-amber-900 mt-1 font-mono">
              {analysisResult.high_risk_dependencies.filter((d) => d.risk_level === 'CRITICAL' || d.risk_level === 'HIGH').length}
            </div>
            <div className="text-[10px] text-amber-600 mt-0.5 truncate">Links to critical targets</div>
          </div>

          {/* Single Points of Failure */}
          <div
            className="bg-white p-3.5 rounded-xl border border-purple-200 shadow-2xs"
            title="Components without redundant backup routes whose failure would isolate parts of the system."
          >
            <div className="text-[11px] text-purple-700 font-bold uppercase tracking-wider">
              Single Points of Failure
            </div>
            <div className="text-2xl font-extrabold text-purple-900 mt-1 font-mono">
              {analysisResult.spofs.filter((s) => s.is_spof).length}
            </div>
            <div className="text-[10px] text-purple-600 mt-0.5 truncate">Failure isolates system parts</div>
          </div>

          {/* Cycles Detected */}
          <div
            className="bg-white p-3.5 rounded-xl border border-indigo-200 shadow-2xs"
            title="Recursive loops where components depend on each other, creating deadlock and cascading failure risks."
          >
            <div className="text-[11px] text-indigo-700 font-bold uppercase tracking-wider">
              Circular Loops
            </div>
            <div className="text-2xl font-extrabold text-indigo-900 mt-1 font-mono">
              {analysisResult.complexity.cycles_count}
            </div>
            <div className="text-[10px] text-indigo-600 mt-0.5 truncate">Circular dependency chains</div>
          </div>

          {/* Graph Cycle Rank (Undirected Projection) */}
          <div
            className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs"
            title="Dependency Graph Cycle Rank on the undirected dependency projection: cycle_rank = E_undir - V + P (E_undir = unique unordered dependency pairs, V = vertices, P = connected components)."
          >
            <div className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">
              Cycle Rank
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 font-mono">
              {analysisResult.complexity.cycle_rank ?? analysisResult.complexity.cyclomatic_complexity}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 truncate">Undirected cycle rank (E_undir - V + P)</div>
          </div>
        </div>
      </div>

      {/* Findings Table Section */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Controls */}
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/50">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search findings, components, categories..."
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 outline-hidden focus:border-violet-500"
            />
          </div>

          {/* Severity Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto text-xs">
            {[
              { id: 'ALL', label: `All (${findings.length})` },
              { id: 'CRITICAL', label: `Critical (${critCount})` },
              { id: 'HIGH', label: `High (${highCount})` },
              { id: 'MEDIUM', label: `Medium (${medCount})` },
              { id: 'LOW', label: `Low (${lowCount})` },
            ].map((chip) => (
              <button
                key={chip.id}
                onClick={() => setSelectedSeverity(chip.id)}
                className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer shrink-0 ${
                  selectedSeverity === chip.id
                    ? 'bg-violet-100 text-violet-800'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Findings Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Architectural Finding</th>
                <th className="py-3 px-3">Severity</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-4">Affected Component</th>
                <th className="py-3 px-3 text-center">Callers / Affected</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredFindings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No findings match your filter criteria.
                  </td>
                </tr>
              ) : (
                filteredFindings.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setActiveFinding(item)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 group-hover:text-violet-700 flex items-center gap-1.5">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 max-w-md truncate">
                        {item.description}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          item.severity === 'CRITICAL'
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : item.severity === 'HIGH'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : item.severity === 'MEDIUM'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {item.severity}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600 font-medium text-[11px]">
                      {item.category}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                      {item.componentName}
                    </td>
                    <td className="py-3 px-3 text-center text-slate-600 font-mono">
                      <span className="font-bold text-slate-900">{item.blastRadius}</span>{' '}
                      {item.category === 'SPOF' ? 'affected' : 'callers'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleInspectFinding(item);
                        }}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-violet-700 hover:bg-violet-50 border border-violet-200 transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Network className="w-3 h-3" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between">
          <span>Showing {filteredFindings.length} architectural findings</span>
          <span>Click any finding for progressive disclosure of graph metrics and paths</span>
        </div>
      </div>

      {/* Progressive Disclosure Modal */}
      {activeFinding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150 max-h-[88vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    activeFinding.severity === 'CRITICAL'
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : activeFinding.severity === 'HIGH'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : activeFinding.severity === 'MEDIUM'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  {activeFinding.severity} SEVERITY • {activeFinding.category}
                </span>
                <h3 className="text-sm font-bold text-slate-900 mt-2">{activeFinding.title}</h3>
              </div>
              <button
                onClick={() => setActiveFinding(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="space-y-4 text-xs">
              {/* Contribution & Triggering Condition */}
              {(activeFinding.dimensionWeightedScore !== undefined || activeFinding.triggeringCondition) && (
                <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-200/80 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-violet-900">
                      {activeFinding.riskContribution !== undefined && activeFinding.riskContribution !== null
                        ? `Attributed Score Contribution: ${activeFinding.riskContribution.toFixed(2)} pts (of ${activeFinding.dimensionWeight ?? '-'} max)`
                        : `Shared Dimension Score: ${(activeFinding.dimensionWeightedScore ?? 0).toFixed(2)} / ${activeFinding.dimensionWeight ?? '-'} pts`}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      {activeFinding.confidence && (
                        <span className="px-2 py-0.5 rounded bg-white border border-violet-200 text-violet-800">
                          Confidence: {activeFinding.confidence}
                        </span>
                      )}
                      {activeFinding.evidenceCompleteness !== undefined && (
                        <span className="px-2 py-0.5 rounded bg-white border border-violet-200 text-violet-800">
                          Completeness: {Math.round(activeFinding.evidenceCompleteness * 100)}%
                        </span>
                      )}
                    </div>
                  </div>
                  {activeFinding.triggeringCondition && (
                    <div className="font-mono text-[10px] text-violet-800 bg-white/80 px-2 py-1 rounded border border-violet-100">
                      Trigger: {activeFinding.triggeringCondition}
                    </div>
                  )}
                </div>
              )}

              {/* Description & Remediation */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div>
                  <div className="text-slate-500 text-[10px] uppercase font-semibold">
                    Structural Root Cause
                  </div>
                  <div className="text-slate-800 leading-relaxed mt-0.5">{activeFinding.description}</div>
                </div>
                {activeFinding.limitations && (
                  <div>
                    <div className="text-slate-500 text-[10px] uppercase font-semibold">
                      Analysis Limitations
                    </div>
                    <div className="text-amber-800 bg-amber-50/70 p-2 rounded-lg border border-amber-100 mt-0.5 text-[11px]">
                      {activeFinding.limitations}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-slate-500 text-[10px] uppercase font-semibold">
                    Remediation Recommendation
                  </div>
                  <div className="text-emerald-800 font-medium leading-relaxed bg-emerald-50/70 p-2 rounded-lg border border-emerald-100 mt-0.5">
                    {activeFinding.remediation}
                  </div>
                </div>
              </div>

              {/* Exact Graph Metrics Grid (Objective 2 Progressive Disclosure) */}
              <div>
                <div className="text-slate-500 text-[10px] uppercase font-bold tracking-wider mb-1.5">
                  Topology & Centrality Metrics
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Fan-In (In-Degree)</div>
                    <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">{activeFinding.inDegree}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Fan-Out (Out-Degree)</div>
                    <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">{activeFinding.outDegree}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Betweenness</div>
                    <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">{activeFinding.betweenness}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">PageRank</div>
                    <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">{activeFinding.pagerank}</div>
                  </div>
                </div>
              </div>

              {/* Concrete Dependency Path */}
              {activeFinding.longestPath && activeFinding.longestPath.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-slate-500 text-[10px] uppercase font-semibold">
                    Concrete Dependency Propagation Path
                  </div>
                  <div className="font-mono text-xs text-violet-800 font-semibold flex items-center flex-wrap gap-1">
                    {activeFinding.longestPath.join('  →  ')}
                  </div>
                </div>
              )}

              {/* Verified Source Evidence Locations */}
              {activeFinding.sourceLocations && activeFinding.sourceLocations.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-slate-500 text-[10px] uppercase font-semibold">
                    Verified Source &amp; Relationship Evidence ({activeFinding.sourceLocations.length} citation{activeFinding.sourceLocations.length === 1 ? '' : 's'})
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {activeFinding.sourceLocations.map((loc, idx) => (
                      <div key={loc.relationship_id || `${loc.file}-${idx}`} className="p-2 rounded-lg bg-white border border-slate-200/80 text-[11px] space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {loc.file || 'Manifest / Model Metadata'}
                            {loc.line_range ? `:${loc.line_range}` : loc.line_start ? `:${loc.line_start}` : ''}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] font-mono">
                            {loc.extraction_method && (
                              <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700">{loc.extraction_method}</span>
                            )}
                            {loc.confidence !== undefined && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">{String(loc.confidence)}</span>
                            )}
                            {loc.resolution_status && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">{loc.resolution_status}</span>
                            )}
                          </div>
                        </div>
                        {loc.snippet && (
                          <div className="font-mono text-[10px] text-slate-700 bg-slate-50 p-1.5 rounded border border-slate-100 overflow-x-auto whitespace-pre">
                            {loc.snippet}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Evidence Location Summary */}
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                <span>Source Artifact Summary:</span>
                <span className="font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded max-w-md truncate">
                  {activeFinding.evidenceFile}
                </span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setActiveFinding(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => {
                  handleViewFindingEvidence(activeFinding);
                  setActiveFinding(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
              >
                View Source Evidence
              </button>
              <button
                onClick={() => {
                  handleInspectFinding(activeFinding);
                  setActiveFinding(null);
                }}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Network className="w-3.5 h-3.5" />
                <span>Inspect in Graph</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
