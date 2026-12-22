import React, { useState, useMemo, useEffect } from 'react';
import {
  GitPullRequest,
  ArrowDownLeft,
  ArrowUpRight,
  Sliders,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import { Objective4DecisionEngine } from '../../../engine/objective4DecisionEngine';

interface ChangePropagationPageProps {
  model: ArchitectureModel;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

export const ChangePropagationPage: React.FC<ChangePropagationPageProps> = ({
  model,
  selectedEntityId = null,
  onSelectEntity,
  onNavigate,
}) => {
  const entities = model.entities || [];

  // Ranked priorities to default to highest-risk component
  const rankedPriorities = useMemo(() => {
    return Objective4DecisionEngine.getRankedRiskPriorities(model);
  }, [model]);

  const [activeTargetId, setActiveTargetId] = useState<string>(
    selectedEntityId || (rankedPriorities[0]?.componentId || entities[0]?.id || '')
  );

  useEffect(() => {
    if (selectedEntityId && entities.some((e) => e.id === selectedEntityId)) {
      setActiveTargetId(selectedEntityId);
    } else if (!entities.some((e) => e.id === activeTargetId) && entities.length > 0) {
      setActiveTargetId(rankedPriorities[0]?.componentId || entities[0]?.id || '');
    }
  }, [selectedEntityId, entities, rankedPriorities, activeTargetId]);

  const handleSelectTarget = (id: string) => {
    setActiveTargetId(id);
    if (onSelectEntity) {
      onSelectEntity(id);
    }
  };

  const decisionSummary = useMemo(() => {
    if (!activeTargetId) return null;
    return Objective4DecisionEngine.getComponentDecisionSummary(model, activeTargetId);
  }, [model, activeTargetId]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                <GitPullRequest className="w-4 h-4 text-amber-600" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Change Propagation
              </h1>
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Cascading change reachability and failure propagation: trace direct callers and transitive upstream dependencies that degrade if a component mutates or experiences an outage.
            </p>
          </div>

          {/* Component Target Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500">Target Component:</span>
            <select
              data-testid="dc-propagation-select"
              value={activeTargetId}
              onChange={(e) => handleSelectTarget(e.target.value)}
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
            {/* 3-Step Visual Propagation Cascade Ribbon */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Cascading Failure Ribbon (Target → Direct Callers → Blast Radius)
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Step 1: Changed Component Target */}
                <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 space-y-1.5">
                  <span className="text-[10px] font-bold text-violet-700 uppercase tracking-wider block">
                    1. Target Component
                  </span>
                  <div className="text-base font-extrabold text-slate-900">{decisionSummary.name}</div>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-violet-200 text-violet-800 font-semibold">
                      {decisionSummary.type}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">
                      {decisionSummary.riskScore}/100 [{decisionSummary.riskLevel}]
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 pt-1 leading-relaxed">
                    Source of hypothetical mutation or infrastructure failure event.
                  </p>
                </div>

                {/* Step 2: Directly Affected Callers */}
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                  <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block">
                    2. Distinct Direct Callers ({decisionSummary.dependents.length})
                  </span>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {decisionSummary.dependents.length > 0
                      ? decisionSummary.dependents.map((d) => d.name).join(', ')
                      : 'None (No direct dependent callers)'}
                  </div>
                  <div className="text-[11px] text-amber-800 font-medium">
                    {decisionSummary.incomingRelationshipCount > decisionSummary.dependents.length
                      ? `Across ${decisionSummary.incomingRelationshipCount} incoming dependency relationships.`
                      : 'Immediate consumers whose contracts will break synchronously.'}
                  </div>
                  <p className="text-[11px] text-slate-600 pt-1">
                    Direct incoming RPC/HTTP/gRPC callers requiring this service.
                  </p>
                </div>

                {/* Step 3: Total Transitive Blast Radius */}
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5">
                  <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider block">
                    3. Total Modeled Blast Radius ({decisionSummary.blastRadiusCount})
                  </span>
                  <div className="text-xl font-black text-rose-700">
                    {decisionSummary.blastRadiusCount} component(s) reachable
                  </div>
                  <div className="text-[11px] text-rose-800 font-medium">
                    {( (decisionSummary.blastRadiusCount / Math.max(1, entities.length)) * 100 ).toFixed(0)}% of total system footprint
                  </div>
                  <p className="text-[11px] text-slate-600 pt-1">
                    Transitive upstream services experiencing cascading timeout or functional degradation.
                  </p>
                </div>
              </div>
            </div>

            {/* Direct Callers vs Outgoing Dependencies Analysis */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Direct Callers */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ArrowDownLeft className="w-4 h-4 text-blue-600" />
                    <span>Direct Callers (Depend on {decisionSummary.name})</span>
                  </h3>
                  <span className="text-xs font-mono font-bold text-slate-500">
                    {decisionSummary.dependents.length}
                  </span>
                </div>

                {decisionSummary.dependents.length > 0 ? (
                  <div className="space-y-2">
                    {decisionSummary.dependents.map((dep) => (
                      <div
                        key={dep.id}
                        onClick={() => handleSelectTarget(dep.id)}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-slate-100/70 transition-all cursor-pointer flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-blue-500" />
                          <span className="font-bold text-xs text-slate-900">{dep.name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                            {dep.type}
                          </span>
                        </div>
                        <span className="text-[11px] text-blue-600 font-medium hover:underline">
                          Inspect &rarr;
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-slate-400 italic">
                    No services have incoming dependencies on {decisionSummary.name}.
                  </p>
                )}
              </div>

              {/* Outgoing Dependencies */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ArrowUpRight className="w-4 h-4 text-purple-600" />
                    <span>Outgoing Dependencies ({decisionSummary.name} Requires)</span>
                  </h3>
                  <span className="text-xs font-mono font-bold text-slate-500">
                    {decisionSummary.dependencies.length}
                  </span>
                </div>

                {decisionSummary.dependencies.length > 0 ? (
                  <div className="space-y-2">
                    {decisionSummary.dependencies.map((dep) => (
                      <div
                        key={dep.id}
                        onClick={() => handleSelectTarget(dep.id)}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-slate-100/70 transition-all cursor-pointer flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-purple-500" />
                          <span className="font-bold text-xs text-slate-900">{dep.name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                            {dep.type}
                          </span>
                        </div>
                        <span className="text-[11px] text-purple-600 font-medium hover:underline">
                          Inspect &rarr;
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-slate-400 italic">
                    {decisionSummary.name} does not call any downstream components.
                  </p>
                )}
              </div>
            </div>

            {/* Test in Change Simulator Callout */}
            <div className="p-5 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
              <div className="space-y-1">
                <h4 className="text-sm font-bold flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-violet-400" />
                  <span>Simulate Real Outage in Change Simulator</span>
                </h4>
                <p className="text-xs text-slate-400 max-w-xl">
                  Stage a simulated removal or contract modification of {decisionSummary.name} in an isolated sandbox to test broken contracts and risk shifts without modifying the repository.
                </p>
              </div>

              <button
                onClick={() => onNavigate('simulator')}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                Open Change Simulator
              </button>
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
