import React, { useState, useMemo } from 'react';
import {
  Compass,
  LayoutDashboard,
  Network,
  ShieldAlert,
  GitPullRequest,
  Wrench,
  SearchCode,
  FileCode,
  AlertTriangle,
  RotateCcw,
  HelpCircle,
  ChevronDown,
  ArrowRight,
  HardDrive,
  Bot,
  Sparkles,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../../layout/Sidebar';
import { Objective2AnalysisEngine } from '../../../engine/objective2AnalysisEngine';
import { Objective4DecisionEngine } from '../../../engine/objective4DecisionEngine';

interface DecisionCenterLandingPageProps {
  model: ArchitectureModel;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
  onOpenAssistant?: () => void;
}

export const DecisionCenterLandingPage: React.FC<DecisionCenterLandingPageProps> = ({
  model,
  onNavigate,
  onOpenAssistant,
}) => {
  const [showMetricGlossary, setShowMetricGlossary] = useState(false);

  const entities = model.entities || [];
  const relationships = model.relationships || [];

  // Health and Risk Metrics from deterministic Objective 2 Analysis Engine
  const healthAnalysis = useMemo(() => {
    return Objective2AnalysisEngine.analyzeArchitecture(model, 'decision-center');
  }, [model]);

  const overallRiskScore = useMemo(() => {
    return Objective2AnalysisEngine.calculateDeterministicRiskScore(healthAnalysis);
  }, [healthAnalysis]);

  const overallRiskLevel = useMemo(() => {
    return healthAnalysis.system_risk?.risk_level ?? Objective2AnalysisEngine.getRiskLevel(overallRiskScore);
  }, [healthAnalysis, overallRiskScore]);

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

  const featureCards = [
    {
      id: 'decision-overview' as NavRoute,
      section: 'overview' as DecisionSubSection,
      title: 'Executive Overview',
      icon: LayoutDashboard,
      description: 'Deterministic health indicators, structural risk scores, and architectural bottleneck telemetry.',
      badge: `${overallRiskScore}/100 [${overallRiskLevel}]`,
      badgeColor: overallRiskLevel === 'HIGH' || overallRiskLevel === 'CRITICAL' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700',
    },
    {
      id: 'decision-topology' as NavRoute,
      section: 'topology' as DecisionSubSection,
      title: 'Architecture Topology',
      icon: Network,
      description: 'Interactive multi-entity layout: visualize and inspect component relationships and dependencies.',
      badge: `${entities.length} Nodes • ${relationships.length} Edges`,
      badgeColor: 'bg-purple-100 text-purple-700',
    },
    {
      id: 'decision-priorities' as NavRoute,
      section: 'priorities' as DecisionSubSection,
      title: 'Risk Priorities',
      icon: ShieldAlert,
      description: 'Components deterministically ranked by modeled risk, fan-in, betweenness, and blast radius.',
      badge: '0–100 Scale',
      badgeColor: 'bg-rose-100 text-rose-700',
    },
    {
      id: 'decision-propagation' as NavRoute,
      section: 'propagation' as DecisionSubSection,
      title: 'Change Propagation',
      icon: GitPullRequest,
      description: 'Cascading failure reachability: inspect direct callers, transitive propagation, and blast radius.',
      badge: 'Transitive Blast Radius',
      badgeColor: 'bg-amber-100 text-amber-700',
    },
    {
      id: 'decision-remediation' as NavRoute,
      section: 'remediation' as DecisionSubSection,
      title: 'Remediation Projection',
      icon: Wrench,
      description: 'Isolated sandbox simulation: evaluate risk deltas and metric shifts with zero disk mutation.',
      badge: 'Zero Disk Mutation',
      badgeColor: 'bg-emerald-100 text-emerald-700',
    },
    {
      id: 'decision-insights' as NavRoute,
      section: 'insights' as DecisionSubSection,
      title: 'Service Insights & Decision Panel',
      icon: SearchCode,
      description: 'Component decision dossiers, "Why?" risk rationale, and actionable pre-deployment checks.',
      badge: 'Component Dossier',
      badgeColor: 'bg-blue-100 text-blue-700',
    },
    {
      id: 'decision-evidence' as NavRoute,
      section: 'evidence' as DecisionSubSection,
      title: 'Source Evidence',
      icon: FileCode,
      description: 'Physical file citations, line numbers, AST declarations, and code snippets with confidence ratings.',
      badge: 'Code Provenance',
      badgeColor: 'bg-slate-200 text-slate-700',
    },
  ];

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 overflow-hidden select-none">
      {/* Scrollable Document Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Landing Page Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center font-bold">
                  <Compass className="w-5 h-5 text-violet-600" />
                </div>
                <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                  TraceIQ Decision Center
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">
                  Decision Support
                </span>
              </div>
              <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
                Dedicated decision-support workspace integrating architectural topology, deterministic risk priorities, cascading failure propagation, remediation projections, and source-level evidence.
              </p>
            </div>

            {/* Active Model Pill */}
            <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 shrink-0">
              <HardDrive className="w-4 h-4 text-violet-600" />
              <div className="text-left text-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                  Active Model
                </span>
                <span className="font-bold text-slate-900 truncate block max-w-xs" title={model.systemName}>
                  {model.systemName}
                </span>
              </div>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span className="uppercase tracking-wider text-[10px]">Modeled Risk</span>
                <ShieldAlert className="w-4 h-4 text-violet-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900">{overallRiskScore}</span>
                <span className="text-xs font-semibold text-slate-400">/ 100</span>
                <span className={`ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  overallRiskLevel === 'CRITICAL' || overallRiskLevel === 'HIGH'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}>
                  {overallRiskLevel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">Deterministic aggregate risk</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span className="uppercase tracking-wider text-[10px]">Single Points of Failure</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900">{spofsCount}</span>
                <span className="text-xs font-medium text-slate-500">bottlenecks</span>
              </div>
              <p className="text-[11px] text-slate-500">Articulation points in graph</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span className="uppercase tracking-wider text-[10px]">Cyclical Loops</span>
                <RotateCcw className="w-4 h-4 text-rose-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900">{cyclesCount}</span>
                <span className="text-xs font-medium text-slate-500">cycles</span>
              </div>
              <p className="text-[11px] text-slate-500">Recursive dependency cycles</p>
            </div>

            <div
              className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1"
              title={`Directed density E_dir / (V*(V-1)) = ${densityPercent}%; Average Total Degree (2*E_dir/V) = ${avgTotalDegree}; Average Out-Degree (E_dir/V) = ${avgOutDegree}`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span className="uppercase tracking-wider text-[10px]">Coupling Density</span>
                <Network className="w-4 h-4 text-blue-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900">{densityPercent}%</span>
                <span className="text-xs font-medium text-slate-500">({avgTotalDegree} avg total deg)</span>
              </div>
              <p className="text-[11px] text-slate-500">Total degree (2E_dir/V); out-deg {avgOutDegree}/node</p>
            </div>
          </div>
        </div>

        {/* TraceIQ AI Decision Copilot Card */}
        <div className="bg-gradient-to-r from-violet-950 via-indigo-900 to-slate-900 rounded-2xl p-5 text-white shadow-md border border-violet-800/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-violet-600/40 border border-violet-400/30 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-violet-200" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-tight text-white">TraceIQ AI Decision Copilot</h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/30 text-violet-200 border border-violet-400/30 font-medium">
                  Google Gemini Powered
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                Objective 4 integrates live-screen AI reasoning. Ask the AI Copilot to analyze your live architecture risk, evaluate single points of failure, simulate changes, and provide natural-language decision recommendations grounded in source code evidence.
              </p>
            </div>
          </div>
          {onOpenAssistant && (
            <button
              onClick={onOpenAssistant}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs shadow-md transition-all cursor-pointer shrink-0 border border-violet-400/30 hover:scale-[1.02]"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Consult AI Copilot</span>
            </button>
          )}
        </div>

        {/* Seven Dedicated Decision Center Functions Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider text-[11px]">
              Decision Center Capabilities & Pages
            </h2>
            <span className="text-xs text-slate-400 font-medium">7 Dedicated Workspaces</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {featureCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.id}
                  onClick={() => onNavigate(card.id, card.section)}
                  className="bg-white rounded-2xl border border-slate-200 hover:border-violet-300 p-5 shadow-xs hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center group-hover:bg-violet-600 group-hover:text-white transition-colors">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${card.badgeColor}`}>
                        {card.badge}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-violet-700 transition-colors">
                        {card.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {card.description}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-violet-600 group-hover:text-violet-700">
                    <span>Open Workspace</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Collapsible Architecture Metric Glossary Card (Requirement 20) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <button
            onClick={() => setShowMetricGlossary((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-violet-600" />
              <span>Architecture Health & Scoring Glossary ("Why?" Explanations)</span>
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
