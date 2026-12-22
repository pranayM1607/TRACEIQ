import React, { useState, useMemo } from 'react';
import {
  ShieldAlert,
  Search,
  Info,
  ChevronDown,
  HelpCircle,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import { Objective2AnalysisEngine } from '../../../engine/objective2AnalysisEngine';
import { Objective4DecisionEngine, type RiskPriorityItem } from '../../../engine/objective4DecisionEngine';

interface RiskPrioritiesPageProps {
  model: ArchitectureModel;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

export const RiskPrioritiesPage: React.FC<RiskPrioritiesPageProps> = ({
  model,
  selectedEntityId = null,
  onSelectEntity,
  onNavigate,
}) => {
  const [prioritySearch, setPrioritySearch] = useState('');
  const [showMethodology, setShowMethodology] = useState(false);

  // Ranked priorities from deterministic Objective 4 / Objective 2 engine
  const rankedPriorities = useMemo<RiskPriorityItem[]>(() => {
    return Objective4DecisionEngine.getRankedRiskPriorities(model);
  }, [model]);

  // System-level health analysis
  const healthAnalysis = useMemo(() => {
    return Objective2AnalysisEngine.analyzeArchitecture(model, 'decision-center');
  }, [model]);

  const overallRiskScore = useMemo(() => {
    return Objective2AnalysisEngine.calculateDeterministicRiskScore(healthAnalysis);
  }, [healthAnalysis]);

  const overallRiskLevel = useMemo(() => {
    return healthAnalysis.system_risk?.risk_level ?? Objective2AnalysisEngine.getRiskLevel(overallRiskScore);
  }, [healthAnalysis, overallRiskScore]);

  const filteredPriorities = useMemo(() => {
    if (!prioritySearch.trim()) return rankedPriorities;
    const term = prioritySearch.toLowerCase();
    return rankedPriorities.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.type.toLowerCase().includes(term) ||
        p.primaryRiskReason.toLowerCase().includes(term)
    );
  }, [rankedPriorities, prioritySearch]);

  const handleSelectComponent = (componentId: string) => {
    if (onSelectEntity) {
      onSelectEntity(componentId);
    }
  };

  const handleInspectOnGraph = (componentId: string) => {
    handleSelectComponent(componentId);
    onNavigate('decision-topology', 'topology');
  };

  const handleAnalyzeImpact = (componentId: string) => {
    handleSelectComponent(componentId);
    onNavigate('decision-propagation', 'propagation');
  };

  const handleViewDossier = (componentId: string) => {
    handleSelectComponent(componentId);
    onNavigate('decision-insights', 'insights');
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Risk Priorities
              </h1>
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Architectural services deterministically ranked by modeled risk. Higher score signifies greater systemic criticality based on fan-in, betweenness, and blast radius.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search components or risks..."
              value={prioritySearch}
              onChange={(e) => setPrioritySearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:border-violet-500 shadow-2xs"
            />
          </div>
        </div>

        {/* Semantics & Scoring Disambiguation Banner */}
        <div className="p-4 rounded-2xl bg-violet-50 border border-violet-200 text-xs text-violet-900 flex items-start gap-3">
          <Info className="w-4 h-4 text-violet-700 mt-0.5 shrink-0" />
          <div className="space-y-1">
            <div className="font-bold">Understanding Component Risk Priority vs Aggregate System Structural Risk:</div>
            <p className="text-[11px] text-violet-800 leading-relaxed">
              Every service below displays an individualized <strong>Component Risk Priority Score (0–100 scale)</strong>, reflecting its structural leverage across caller fan-in, betweenness centrality, and SPOF bottleneck status. 
              The aggregate <strong>System Structural Risk is {overallRiskScore}/100 [{overallRiskLevel}]</strong> across the entire architecture.
            </p>
          </div>
        </div>

        {/* Structural Risk Priorities Ledger Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Prioritized Components Ledger ({filteredPriorities.length})
            </h2>
            <span className="text-xs text-slate-400 font-medium">Deterministic Ordering</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 uppercase text-[10px] tracking-wider font-semibold">
                  <th className="py-3 px-4">Rank</th>
                  <th className="py-3 px-4">Component</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Risk Priority Score</th>
                  <th className="py-3 px-4">Direct Dependents</th>
                  <th className="py-3 px-4">Dependencies</th>
                  <th className="py-3 px-4">Blast Radius</th>
                  <th className="py-3 px-4">Primary Risk Reason</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPriorities.map((item) => {
                  const isSelected = item.componentId === selectedEntityId;
                  return (
                    <tr
                      key={item.componentId}
                      className={`hover:bg-slate-50 transition-colors ${
                        isSelected ? 'bg-violet-50/70 font-semibold' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-500">#{item.rank}</td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        <button
                          onClick={() => handleViewDossier(item.componentId)}
                          className="hover:underline text-left cursor-pointer"
                        >
                          {item.name}
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 font-medium">
                          {item.type}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              item.riskLevel === 'CRITICAL' || item.riskLevel === 'HIGH'
                                ? 'bg-rose-100 text-rose-700'
                                : item.riskLevel === 'MEDIUM'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {item.riskScore} / 100 [{item.riskLevel}]
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            (idx: {item.priorityIndex.toFixed(2)})
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        {item.dependentsCount}
                        {item.incomingRelationshipCount > item.dependentsCount && (
                          <span className="text-[10px] text-slate-400 ml-1">
                            ({item.incomingRelationshipCount} links)
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono">{item.dependenciesCount}</td>
                      <td className="py-3.5 px-4 font-mono text-rose-600 font-bold">{item.blastRadius}</td>
                      <td className="py-3.5 px-4 text-slate-600 text-[11px] max-w-xs truncate" title={item.primaryRiskReason}>
                        {item.primaryRiskReason}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleInspectOnGraph(item.componentId)}
                          className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold cursor-pointer transition-colors"
                          title="Inspect on Graph"
                        >
                          Inspect
                        </button>
                        <button
                          onClick={() => handleAnalyzeImpact(item.componentId)}
                          className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-semibold cursor-pointer transition-colors"
                          title="Analyze Propagation"
                        >
                          Propagation
                        </button>
                        <button
                          onClick={() => handleViewDossier(item.componentId)}
                          className="px-2 py-1 rounded bg-violet-50 hover:bg-violet-100 text-violet-700 text-[10px] font-semibold cursor-pointer transition-colors"
                          title="View Decision Dossier"
                        >
                          Dossier
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Collapsible Methodology Card (Requirement 20) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <button
            onClick={() => setShowMethodology((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-violet-600" />
              <span>Risk Priority Scoring Methodology & Mathematical Formulation</span>
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showMethodology ? 'rotate-180' : ''}`} />
          </button>

          {showMethodology && (
            <div className="space-y-3 mt-4 pt-4 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
              <p>
                The <strong>Component Structural Exposure Score (0–100)</strong> evaluates each component deterministically using the canonical Phase 2 seven-dimension model (<code>phase2-unified-7dim-v1</code>) scoped to component topology and incident dependency evidence:
              </p>
              <div className="p-3 bg-slate-900 text-slate-200 rounded-xl font-mono text-[11px] overflow-x-auto">
                LocalScore(v) = min(100, 16*coupling(v) + 16*criticality_hub(v) + 20*op_spof(v) + 16*cyclic(v) + 8*external(v) + 10*depth_prop(v) + 14*broken_fragile(v))
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[11px]">
                <li><strong>Operational SPOF (20%):</strong> Counterfactual disconnection or shared terminal sink exposure (runtime-eligible components only; DTOs/APIs excluded).</li>
                <li><strong>Dependency Coupling (16%) &amp; Criticality Hub (16%):</strong> Incident degree density, Brandes betweenness centrality, and transitive caller reach.</li>
                <li><strong>Cyclic Dependencies (16%):</strong> Tarjan SCC and self-loop membership on the dependency projection.</li>
                <li><strong>Broken / Fragile Evidence (14%):</strong> Dangling targets, unresolved/ambiguous references, low-confidence edges, and limited coverage flags.</li>
                <li><strong>Depth &amp; External Exposure (10% + 8%):</strong> Longest incident chain depth, blast radius, and external system boundary crossings.</li>
              </ul>
              <p className="text-[11px] text-slate-500 italic">
                Note: Thresholds are CRITICAL &ge; 70, HIGH &ge; 50, MEDIUM &ge; 25, LOW &lt; 25. Because system-level density, peak hubs, and max depth are nonlinear, component scores do not linearly sum to the system-level risk score.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
