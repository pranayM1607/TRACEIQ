import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  AlertTriangle,
  RotateCcw,
  Network,
  HelpCircle,
  ChevronDown,
  ChevronRight,
  HardDrive,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import { Objective2AnalysisEngine } from '../../../engine/objective2AnalysisEngine';
import { Objective4DecisionEngine, type RiskPriorityItem } from '../../../engine/objective4DecisionEngine';
import { GraphProjectionService } from '../../../engine/graphProjectionService';
import { listExecutionEntryPoints } from '../../../engine/executionFlowEngine';
import { summarizeModelEvidence } from './decisionSections';

interface ExecutiveOverviewPageProps {
  model: ArchitectureModel;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

export const ExecutiveOverviewPage: React.FC<ExecutiveOverviewPageProps> = ({
  model,
  onNavigate,
}) => {
  const [showMetricGlossary, setShowMetricGlossary] = useState(true);

  const entities = model.entities || [];
  const relationships = model.relationships || [];
  const projections = useMemo(
    () => GraphProjectionService.projectRelationships(relationships),
    [relationships]
  );

  // Health analysis from Objective 2 engine
  const healthAnalysis = useMemo(() => {
    return Objective2AnalysisEngine.analyzeArchitecture(model, 'decision-center');
  }, [model]);

  const overallRiskScore = useMemo(() => {
    return Objective2AnalysisEngine.calculateDeterministicRiskScore(healthAnalysis);
  }, [healthAnalysis]);

  const overallRiskLevel = useMemo(() => {
    return healthAnalysis.system_risk?.risk_level ?? Objective2AnalysisEngine.getRiskLevel(overallRiskScore);
  }, [healthAnalysis, overallRiskScore]);

  const rankedPriorities = useMemo<RiskPriorityItem[]>(() => {
    return Objective4DecisionEngine.getRankedRiskPriorities(model);
  }, [model]);

  const spofsCount = healthAnalysis.spofs.filter((s) => s.is_spof).length;
  const cyclesCount = healthAnalysis.complexity.cycles_count;
  const densityPercent = (healthAnalysis.complexity.density * 100).toFixed(1);
  const avgTotalDegree = (
    healthAnalysis.complexity.average_total_degree ?? healthAnalysis.complexity.average_degree
  ).toFixed(2);
  const avgOutDegree = (
    healthAnalysis.complexity.average_out_degree ??
    (healthAnalysis.complexity.node_count > 0
      ? healthAnalysis.complexity.edge_count / healthAnalysis.complexity.node_count
      : 0)
  ).toFixed(2);

  const metricExplanations = useMemo(() => {
    return Objective4DecisionEngine.getMetricExplanations();
  }, []);

  const evidenceSummary = useMemo(() => summarizeModelEvidence(model), [model]);
  const executionEntriesCount = useMemo(() => listExecutionEntryPoints(model).length, [model]);
  const pendingDecisionsCount = useMemo(
    () =>
      rankedPriorities.filter(
        (p) => p.riskLevel === 'CRITICAL' || p.riskLevel === 'HIGH' || p.isSpof
      ).length,
    [rankedPriorities]
  );

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center font-bold">
                <LayoutDashboard className="w-4 h-4 text-violet-600" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Executive Architecture Overview
              </h1>
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Executive Overview: project status, structural health profile, risk indicators, and pending architectural decisions for {model.systemName}.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
              {entities.length} Services / Nodes
            </span>
            <span
              className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200"
              title={`${healthAnalysis.complexity.edge_count} unique dependency pairs (${projections.dependency.length} dependency links, ${projections.apiExposure.length} API exposures, ${relationships.length} total edges)`}
            >
              {projections.dependency.length} Dependencies ({healthAnalysis.complexity.edge_count} pairs)
            </span>
          </div>
        </div>

        {/* 4 Health KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span className="uppercase tracking-wider text-[10px]">Modeled Risk Score</span>
              <ShieldAlert className="w-4 h-4 text-violet-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-slate-900">{overallRiskScore}</span>
              <span className="text-xs font-semibold text-slate-400">/ 100</span>
              <span
                className={`ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  overallRiskLevel === 'CRITICAL' || overallRiskLevel === 'HIGH'
                    ? 'bg-rose-100 text-rose-700'
                    : overallRiskLevel === 'MEDIUM'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {overallRiskLevel}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-tight">
              Deterministic aggregate score combining coupling density, SPOFs, cycles, and critical dependency paths.
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span className="uppercase tracking-wider text-[10px]">Single Points of Failure</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-slate-900">{spofsCount}</span>
              <span className="text-xs text-slate-400 font-medium">articulation bottlenecks</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-tight">
              Components whose failure isolates dependent subsystems with zero alternate redundant routing.
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span className="uppercase tracking-wider text-[10px]">Circular Dependency Cycles</span>
              <RotateCcw className="w-4 h-4 text-rose-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-slate-900">{cyclesCount}</span>
              <span className="text-xs text-slate-400 font-medium">recursive loops</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-tight">
              Bidirectional loops create deployment synchronization deadlocks and cascading timeouts.
            </p>
          </div>

          <div
            className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2"
            title={`Directed density E_dir / (V*(V-1)) = ${densityPercent}%; Average Total Degree (2*E_dir/V) = ${avgTotalDegree}; Average Out-Degree (E_dir/V) = ${avgOutDegree}`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span className="uppercase tracking-wider text-[10px]">Dependency Density</span>
              <Network className="w-4 h-4 text-blue-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-slate-900">{densityPercent}%</span>
              <span className="text-xs text-slate-400 font-medium">({avgTotalDegree} avg total deg)</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-tight">
              Ratio of unique directed dependency pairs (E_dir) to max links; avg out-deg: {avgOutDegree}/node.
            </p>
          </div>
        </div>

        {/* Quick Section Cards & Repository / Pending Decisions Context */}
        <div
          data-testid="dc-overview-context-grid"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4"
        >
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
              Repository & Analysis Status
            </h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-[10px] text-slate-500 font-semibold">Input Artifact</div>
                <div className="font-bold text-slate-900 truncate mt-0.5">
                  {model.inputIdentity?.filename || 'Default Demo Workspace'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-[10px] text-slate-500 font-semibold">Analysis Scope</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {model.inputIdentity?.scope
                    ? model.inputIdentity.scope.toUpperCase()
                    : model.isLimitedArchitecture
                    ? 'PARTIAL'
                    : 'COMPLETE'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-[10px] text-slate-500 font-semibold">Execution Entry Points</div>
                <div className="font-bold text-slate-900 mt-0.5 font-mono">
                  {executionEntriesCount} detected
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-[10px] text-slate-500 font-semibold">Evidence Coverage</div>
                <div className="font-bold text-slate-900 mt-0.5 font-mono">
                  {evidenceSummary.confirmed}C / {evidenceSummary.inferred}I / {evidenceSummary.unresolved}U
                </div>
              </div>
            </div>
            {model.isLimitedArchitecture && model.limitedArchitectureReason && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                {model.limitedArchitectureReason}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Decision Center Sections & Pending Reviews ({pendingDecisionsCount} priority items)
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('decision-architecture')}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-violet-50 hover:border-violet-200 text-left transition-colors cursor-pointer"
              >
                <div className="text-xs font-extrabold text-slate-900">2. Architecture</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Interactive graph, execution path & topology telemetry
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('decision-priorities', 'priorities')}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-violet-50 hover:border-violet-200 text-left transition-colors cursor-pointer"
              >
                <div className="text-xs font-extrabold text-slate-900">3. Risk & Decisions</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {pendingDecisionsCount} high/SPOF review items, simulator & remediation
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('decision-evidence', 'evidence')}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-violet-50 hover:border-violet-200 text-left transition-colors cursor-pointer"
              >
                <div className="text-xs font-extrabold text-slate-900">4. Evidence</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {evidenceSummary.withLineCitations} cited links, source snippets & flow traces
                </p>
              </button>
            </div>
          </div>
        </div>

        {/* System Profile & Architecture Ledger Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-violet-600" />
              Active System Architecture Profile
            </h3>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 font-medium">System Name</span>
                <span className="font-bold text-slate-900">{model.systemName}</span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 font-medium">Architecture Version</span>
                <span className="font-mono font-semibold text-slate-700">v{model.version || '1.0.0'}</span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 font-medium">Input Extraction Method</span>
                <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-700 font-semibold uppercase text-[10px]">
                  {model.inputType === 'codebase' ? 'AST Codebase Ingestion' : 'Architecture Blueprint'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 font-medium">Total Physical Files Scanned</span>
                <span className="font-bold text-slate-900">{model.inventory?.total_files ?? 'N/A'}</span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 font-medium">Critical Risk Components</span>
                <span className="font-bold text-rose-600">
                  {rankedPriorities.filter((p) => p.riskLevel === 'CRITICAL').length} Services
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 font-medium">Deterministic Graph Score</span>
                <span className="font-bold text-slate-900">
                  {overallRiskScore} / 100
                  {healthAnalysis.system_risk && (
                    <span className="ml-2 text-[10px] font-mono text-slate-500">
                      ({healthAnalysis.system_risk.assessment_status} • {Math.round(healthAnalysis.system_risk.evidence_completeness * 100)}% evidence)
                    </span>
                  )}
                </span>
              </div>
              {healthAnalysis.system_risk && (
                <div className="pt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {healthAnalysis.system_risk.dimensions.map((d) => (
                    <div key={d.key} className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between text-[10px]">
                      <span className="text-slate-600 truncate pr-1">{d.label}</span>
                      <span className="font-mono font-bold text-slate-900">
                        {d.weighted_score.toFixed(1)}/{d.weight}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Top Bottlenecks Preview */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                Critical Architecture Bottlenecks
              </h3>
              <button
                onClick={() => onNavigate('decision-priorities', 'priorities')}
                className="text-xs font-semibold text-violet-600 hover:text-violet-700 flex items-center gap-1 cursor-pointer"
              >
                <span>View All ({rankedPriorities.length})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {rankedPriorities.slice(0, 4).map((p) => (
                <div
                  key={p.componentId}
                  onClick={() => onNavigate('decision-priorities', 'priorities')}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-slate-100/70 transition-all cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-slate-200 text-slate-700 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                      #{p.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 truncate">{p.name}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 font-medium">
                          {p.type}
                        </span>
                        {p.isSpof && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            SPOF
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{p.primaryRiskReason}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs font-extrabold text-slate-900">{p.riskScore} / 100</div>
                    <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                      p.riskLevel === 'CRITICAL' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {p.riskLevel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible Architecture Metric Explanations (Requirement 20) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <button
            onClick={() => setShowMetricGlossary((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-violet-600" />
              <span>Understanding Architecture Metrics & Deterministic Scoring ("Why?" Explanations)</span>
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showMetricGlossary ? 'rotate-180' : ''}`} />
          </button>

          {showMetricGlossary && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100 text-xs">
              {Object.entries(metricExplanations).map(([k, v]) => (
                <div key={k} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="font-bold text-slate-800 uppercase text-[10px] tracking-wider mb-1">
                    {k.replace(/_/g, ' ')}
                  </div>
                  <p className="text-slate-600 text-[11px] leading-relaxed">{v}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
