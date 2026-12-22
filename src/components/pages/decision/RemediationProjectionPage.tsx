import React, { useState, useMemo } from 'react';
import {
  Wrench,
  AlertTriangle,
  TrendingDown,
  CheckCircle2,
  HelpCircle,
  ChevronDown,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import {
  Objective4DecisionEngine,
  type RemediationPreset,
  type RemediationProjectionResult,
} from '../../../engine/objective4DecisionEngine';

interface RemediationProjectionPageProps {
  model: ArchitectureModel;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

export const RemediationProjectionPage: React.FC<RemediationProjectionPageProps> = ({
  model,
  onNavigate,
}) => {
  const [showSandboxDetails, setShowSandboxDetails] = useState(false);

  // Available remediation proposals generated deterministically from bottlenecks
  const remediationPresets = useMemo<RemediationPreset[]>(() => {
    return Objective4DecisionEngine.getRemediationProposals(model);
  }, [model]);

  const [activePresetId, setActivePresetId] = useState<string>(
    remediationPresets[0]?.id || ''
  );

  const activePreset = useMemo(() => {
    return remediationPresets.find((p) => p.id === activePresetId) || remediationPresets[0] || null;
  }, [remediationPresets, activePresetId]);

  // Run in-memory deep-copy simulation projection
  const remediationResult = useMemo<RemediationProjectionResult | null>(() => {
    if (!activePreset || !activePreset.changes || activePreset.changes.length === 0) return null;
    return Objective4DecisionEngine.projectRemediation(model, activePreset.changes);
  }, [model, activePreset]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <Wrench className="w-4 h-4 text-emerald-700" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Remediation Projection
              </h1>
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Evaluate potential architectural improvements and project structural risk shifts before code deployment using the in-memory simulation sandbox.
            </p>
          </div>

          {/* Proposal Strategy Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500">Proposal:</span>
            <select
              data-testid="dc-remediation-preset-select"
              value={activePresetId}
              onChange={(e) => setActivePresetId(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden focus:border-violet-500 cursor-pointer shadow-2xs"
            >
              {remediationPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.category})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Selected Proposal Strategy Card */}
        {activePreset && (
          <div className="p-5 rounded-2xl bg-violet-50/80 border border-violet-200 text-xs space-y-2 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-violet-950 flex items-center gap-2">
                <span>{activePreset.title}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-200 text-violet-800 uppercase font-bold">
                  {activePreset.category}
                </span>
              </h2>
              <span className="text-[11px] font-semibold text-violet-700">
                Changes: {activePreset.changes.length} staged
              </span>
            </div>
            <p className="text-violet-900 leading-relaxed font-medium">{activePreset.description}</p>
            <div className="text-[11px] text-slate-600 bg-white/70 p-2.5 rounded-xl border border-violet-100">
              <strong>Anticipated Structural Impact:</strong> {activePreset.projectedImpactSummary}
            </div>
          </div>
        )}

        {/* 3-Box Flow Visualization (Current State -> Proposed Remediation -> Projected Architecture) */}
        {remediationResult && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              3-Box Quantitative Projection Flow
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Box 1: Current State */}
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  1. Current Baseline State
                </span>
                <div className="text-3xl font-black text-slate-900">
                  {remediationResult.currentRisk} <span className="text-sm text-slate-400 font-semibold">/ 100</span>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                    {remediationResult.currentLevel}
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">Active Graph</span>
                </div>
              </div>

              {/* Box 2: Proposed Remediation */}
              <div className="p-5 rounded-2xl bg-violet-50 border border-violet-200 text-center space-y-2 flex flex-col justify-center">
                <span className="text-[10px] font-bold text-violet-700 uppercase tracking-wider block">
                  2. Proposed Architectural Mutation
                </span>
                <div className="text-sm font-bold text-violet-950 truncate px-2" title={activePreset?.title}>
                  {activePreset?.title || 'Architecture Decoupling'}
                </div>
                <div className="text-[11px] text-violet-800 font-medium">
                  {remediationResult.isImprovement ? (
                    <span className="text-emerald-700 font-bold flex items-center justify-center gap-1">
                      <TrendingDown className="w-3.5 h-3.5" />
                      Risk Reduction: {remediationResult.riskDelta} pts
                    </span>
                  ) : (
                    <span className="text-slate-600 font-bold">Neutral Shift</span>
                  )}
                </div>
              </div>

              {/* Box 3: Projected Architecture */}
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
                  3. Projected Outcome
                </span>
                <div className="text-3xl font-black text-emerald-700">
                  {remediationResult.projectedRisk} <span className="text-sm text-emerald-600 font-semibold">/ 100</span>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-800">
                    {remediationResult.projectedLevel}
                  </span>
                  <span className="text-[11px] text-emerald-800 font-medium">Simulated Graph</span>
                </div>
              </div>
            </div>

            {/* Projected Metric Shift Breakdown */}
            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Projected Topology Metric Shifts
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                {remediationResult.metricChangesSummary.map((summary, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-slate-900">Shift #{idx + 1}</div>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{summary}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Isolated Simulation Sandbox Guarantee Banner */}
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <div className="font-bold">Isolated In-Memory Sandbox Guarantee:</div>
                  <p className="text-[11px] text-amber-800">
                    Projections are simulated on isolated deep-copies in memory. The active uploaded repository, architecture models, and disk files remain 100% immutable.
                  </p>
                </div>
              </div>

              <button
                onClick={() => onNavigate('simulator')}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                Open in Change Simulator
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Sandbox Technical Details Card (Requirement 20) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <button
            onClick={() => setShowSandboxDetails((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-violet-600" />
              <span>Remediation Projection Simulation Mathematics & Isolation Architecture</span>
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showSandboxDetails ? 'rotate-180' : ''}`} />
          </button>

          {showSandboxDetails && (
            <div className="space-y-3 mt-4 pt-4 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
              <p>
                When a remediation proposal is selected, the engine executes a deep clone of graph G(current) = (V, E), applies the simulated structural mutation ΔM, and executes full graph analysis:
              </p>
              <div className="p-3 bg-slate-900 text-slate-200 rounded-xl font-mono text-[11px]">
                G_projected = clone(G_current) + mutation(ΔM)
                <br />
                ΔRisk = R(G_projected) - R(G_current)
              </div>
              <p className="text-[11px]">
                A negative ΔRisk certifies a deterministic reduction in structural coupling density, elimination of articulation points (SPOFs), or reduction in circular dependencies without risking production regression.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
