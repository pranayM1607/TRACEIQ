import React, { useState, useMemo } from 'react';
import {
  Network,
  Zap,
  Boxes,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import { ArchitectureGraph } from '../../graph/ArchitectureGraph';
import { Objective4DecisionEngine } from '../../../engine/objective4DecisionEngine';

interface ArchitectureTopologyPageProps {
  model: ArchitectureModel;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

export const ArchitectureTopologyPage: React.FC<ArchitectureTopologyPageProps> = ({
  model,
  selectedEntityId = null,
  onSelectEntity,
  onNavigate,
}) => {
  const entities = model.entities || [];
  const relationships = model.relationships || [];

  const [localSelectedId, setLocalSelectedId] = useState<string | null>(
    selectedEntityId || (entities[0]?.id ?? null)
  );

  const activeId = selectedEntityId || localSelectedId || (entities[0]?.id ?? null);

  const handleSelect = (id: string | null) => {
    setLocalSelectedId(id);
    if (onSelectEntity) {
      onSelectEntity(id);
    }
  };

  const selectedEntity = useMemo(() => {
    return entities.find((e) => e.id === activeId) || null;
  }, [entities, activeId]);

  const decisionSummary = useMemo(() => {
    if (!activeId) return null;
    return Objective4DecisionEngine.getComponentDecisionSummary(model, activeId);
  }, [model, activeId]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 flex flex-col h-full min-h-0 p-6 space-y-4">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center font-bold">
                <Network className="w-4 h-4 text-violet-600" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Architecture Topology
              </h1>
            </div>
            <p className="text-xs text-slate-500">
              Interactive multi-entity topology canvas rendered from active architecture: {model.systemName}. Click any service to inspect callers and blast radius.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
              {entities.length} Nodes
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
              {relationships.length} Edges
            </span>
          </div>
        </div>

        {/* Main Canvas Area + Selected Component Overlay */}
        <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0">
          {/* ReactFlow Interactive Graph Canvas */}
          <div className="flex-1 h-full min-h-[450px] bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden relative shadow-md">
            <ArchitectureGraph
              entities={entities}
              relationships={relationships}
              selectedEntityId={activeId}
              onSelectEntity={handleSelect}
              diffMode={false}
            />
          </div>

          {/* Side Drawer: Selected Node Detail Panel */}
          <div className="w-full lg:w-80 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4 shrink-0 overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Node Telemetry
                </span>
                {decisionSummary && (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    decisionSummary.riskLevel === 'CRITICAL' || decisionSummary.riskLevel === 'HIGH'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {decisionSummary.riskScore} / 100 [{decisionSummary.riskLevel}]
                  </span>
                )}
              </div>

              {selectedEntity ? (
                <div className="space-y-3 text-xs">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{selectedEntity.name}</h2>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                        {selectedEntity.type}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-800 font-medium text-[10px]">
                        {selectedEntity.technology || 'Generic'}
                      </span>
                    </div>
                  </div>

                  {decisionSummary && (
                    <div className="space-y-2">
                      <p className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
                        {decisionSummary.whyExplanation}
                      </p>

                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                          <div className="text-[9px] uppercase font-bold text-slate-400">Incoming</div>
                          <div className="text-sm font-bold text-slate-900">{decisionSummary.inDegree}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                          <div className="text-[9px] uppercase font-bold text-slate-400">Blast Radius</div>
                          <div className="text-sm font-bold text-rose-600">{decisionSummary.blastRadiusCount}</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-slate-400">
                  Click any node on the topology canvas to inspect dependencies.
                </div>
              )}
            </div>

            {selectedEntity && (
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => onNavigate('decision-propagation', 'propagation')}
                  className="w-full py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-600" />
                  <span>Analyze Propagation</span>
                </button>
                <button
                  onClick={() => onNavigate('decision-insights', 'insights')}
                  className="w-full py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>Full Decision Dossier</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
