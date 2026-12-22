import React, { useState, useMemo, useEffect } from 'react';
import {
  SearchCode,
  Info,
  ShieldCheck,
  Zap,
  FileCheck2,
  Sliders,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import { Objective4DecisionEngine } from '../../../engine/objective4DecisionEngine';

interface ServiceInsightsPageProps {
  model: ArchitectureModel;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

export const ServiceInsightsPage: React.FC<ServiceInsightsPageProps> = ({
  model,
  selectedEntityId = null,
  onSelectEntity,
  onNavigate,
}) => {
  const entities = model.entities || [];

  const rankedPriorities = useMemo(() => {
    return Objective4DecisionEngine.getRankedRiskPriorities(model);
  }, [model]);

  const [activeComponentId, setActiveComponentId] = useState<string>(
    selectedEntityId || (rankedPriorities[0]?.componentId || entities[0]?.id || '')
  );

  useEffect(() => {
    if (selectedEntityId && entities.some((e) => e.id === selectedEntityId)) {
      setActiveComponentId(selectedEntityId);
    } else if (!entities.some((e) => e.id === activeComponentId) && entities.length > 0) {
      setActiveComponentId(rankedPriorities[0]?.componentId || entities[0]?.id || '');
    }
  }, [selectedEntityId, entities, rankedPriorities, activeComponentId]);

  const handleSelectComponent = (id: string) => {
    setActiveComponentId(id);
    if (onSelectEntity) {
      onSelectEntity(id);
    }
  };

  const decisionSummary = useMemo(() => {
    if (!activeComponentId) return null;
    return Objective4DecisionEngine.getComponentDecisionSummary(model, activeComponentId);
  }, [model, activeComponentId]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                <SearchCode className="w-4 h-4 text-indigo-600" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Service Insights & Decision Panel
              </h1>
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Component-level architectural dossier: incoming and outgoing dependency telemetry, articulation status, pre-deployment checklists, and risk explanations.
            </p>
          </div>

          {/* Component Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500">Service:</span>
            <select
              data-testid="dc-insights-select"
              value={activeComponentId}
              onChange={(e) => handleSelectComponent(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden focus:border-violet-500 cursor-pointer shadow-2xs"
            >
              {entities.map((e, idx) => (
                <option key={`${e.id}-${idx}`} value={e.id}>
                  {e.name} ({e.type})
                </option>
              ))}
            </select>
          </div>
        </div>

        {decisionSummary ? (
          <div className="space-y-6">
            {/* Component Dossier Header Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-extrabold text-slate-900">{decisionSummary.name}</h2>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                      {decisionSummary.type}
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800 font-medium">
                      {decisionSummary.technology}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-mono">
                    Source: {decisionSummary.filePath || 'Declared in active architecture manifest'}
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <span
                    className={`text-xs font-bold px-3 py-1.5 rounded-xl border ${
                      decisionSummary.riskLevel === 'CRITICAL' || decisionSummary.riskLevel === 'HIGH'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : decisionSummary.riskLevel === 'MEDIUM'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    Risk Priority: {decisionSummary.riskScore} / 100 [{decisionSummary.riskLevel}]
                  </span>
                </div>
              </div>

              {/* Technical "Why?" Risk Explanation Callout */}
              <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-violet-900 flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-violet-700" />
                    <span>Technical Risk Explanation (&quot;Why?&quot;):</span>
                  </h3>
                  {decisionSummary.evidenceCompleteness !== undefined && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white/80 text-violet-800 border border-violet-200">
                      Evidence Completeness: {Math.round(decisionSummary.evidenceCompleteness * 100)}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-violet-900 font-medium leading-relaxed">
                  {decisionSummary.whyExplanation}
                </p>
                {decisionSummary.dimensionScores && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 pt-1">
                    {Object.entries(decisionSummary.dimensionScores).map(([k, v]) => (
                      <div key={k} className="px-2 py-1 rounded-lg bg-white/90 border border-violet-200/80 text-[10px] flex items-center justify-between">
                        <span className="text-slate-600 capitalize truncate pr-1">{k.replace(/_/g, ' ')}</span>
                        <span className="font-mono font-bold text-slate-900">{v.toFixed(1)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {decisionSummary.attributionLimitations && (
                  <p className="text-[10px] text-violet-700/90 leading-snug">
                    {decisionSummary.attributionLimitations}
                  </p>
                )}
              </div>

              {/* 4 Telemetry Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs pt-1">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Incoming Callers</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-0.5">{decisionSummary.inDegree}</div>
                  <span className="text-[10px] text-slate-400">
                    {decisionSummary.incomingRelationshipCount > decisionSummary.inDegree
                      ? `Distinct (${decisionSummary.incomingRelationshipCount} dep. edges)`
                      : 'Distinct direct consumers'}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Outgoing Dependencies</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-0.5">{decisionSummary.outDegree}</div>
                  <span className="text-[10px] text-slate-400">
                    {decisionSummary.outgoingRelationshipCount > decisionSummary.outDegree
                      ? `Distinct (${decisionSummary.outgoingRelationshipCount} dep. edges)`
                      : 'Downstream targets'}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">SPOF Articulation</div>
                  <div className={`text-xl font-extrabold mt-0.5 ${decisionSummary.isSpof ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {decisionSummary.isSpof ? 'YES' : 'NO'}
                  </div>
                  <span className="text-[10px] text-slate-400">Single Point of Failure</span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Blast Radius</div>
                  <div className="text-xl font-extrabold text-rose-600 mt-0.5">{decisionSummary.blastRadiusCount}</div>
                  <span className="text-[10px] text-slate-400">Reachable components</span>
                </div>
              </div>
            </div>

            {/* Recommended Pre-Deployment Engineering Checks */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Actionable Pre-Deployment Engineering Checklist:</span>
              </h3>
              <ul className="space-y-2 text-xs text-slate-700">
                {decisionSummary.recommendedChecks.map((check, idx) => (
                  <li key={idx} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="w-5 h-5 rounded-md bg-violet-100 text-violet-700 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{check}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Dependency Callers vs Downstream Analysis */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ArrowDownLeft className="w-4 h-4 text-blue-600" />
                  <span>Direct Incoming Callers ({decisionSummary.dependents.length})</span>
                </h4>
                {decisionSummary.dependents.length > 0 ? (
                  <div className="space-y-1.5">
                    {decisionSummary.dependents.map((d) => (
                      <div key={d.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">{d.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-700">{d.type}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No incoming dependencies.</p>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4 text-purple-600" />
                  <span>Outgoing Dependencies ({decisionSummary.dependencies.length})</span>
                </h4>
                {decisionSummary.dependencies.length > 0 ? (
                  <div className="space-y-1.5">
                    {decisionSummary.dependencies.map((d) => (
                      <div key={d.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">{d.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-700">{d.type}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No outgoing dependencies.</p>
                )}
              </div>
            </div>

            {/* Quick Actions Bar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 font-medium">
                Deep Dive Actions for {decisionSummary.name}:
              </span>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onNavigate('decision-propagation', 'propagation')}
                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-600" />
                  <span>Analyze Propagation</span>
                </button>
                <button
                  onClick={() => onNavigate('decision-evidence', 'evidence')}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>View Evidence ({decisionSummary.evidenceCount})</span>
                </button>
                <button
                  onClick={() => onNavigate('simulator')}
                  className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Simulate in Simulator</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
            No component selected.
          </div>
        )}
      </div>
    </div>
  );
};
