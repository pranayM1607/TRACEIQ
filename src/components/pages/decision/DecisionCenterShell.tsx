import React, { useMemo } from 'react';
import {
  LayoutDashboard,
  Network,
  ShieldAlert,
  FileSearch,
  Layers,
  FileBarChart2,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import type { DecisionSubSection, NavRoute } from '../../layout/Sidebar';
import { Objective2AnalysisEngine } from '../../../engine/objective2AnalysisEngine';
import {
  DECISION_PILLARS,
  getDecisionPillarForRoute,
  type DecisionPillar,
} from './decisionSections';

interface DecisionCenterShellProps {
  model: ArchitectureModel;
  currentRoute: NavRoute;
  targetSection?: DecisionSubSection;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
}

const PILLAR_ICONS: Record<DecisionPillar, React.ReactNode> = {
  overview: <LayoutDashboard className="w-4 h-4 shrink-0" />,
  architecture: <Network className="w-4 h-4 shrink-0" />,
  risk_decisions: <ShieldAlert className="w-4 h-4 shrink-0" />,
  evidence: <FileSearch className="w-4 h-4 shrink-0" />,
};

export const DecisionCenterShell: React.FC<DecisionCenterShellProps> = ({
  model,
  currentRoute,
  targetSection,
  onNavigate,
}) => {
  const activePillar = useMemo(
    () => getDecisionPillarForRoute(currentRoute, targetSection),
    [currentRoute, targetSection]
  );

  const activePillarDef = useMemo(
    () => DECISION_PILLARS.find((p) => p.id === activePillar) || DECISION_PILLARS[0],
    [activePillar]
  );

  const summaryStats = useMemo(() => {
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model);
    return {
      entitiesCount: (model.entities || []).length,
      relationshipsCount: (model.relationships || []).length,
      riskScore: Math.round(analysis.system_risk?.score ?? 0),
      riskLevel: analysis.system_risk?.risk_level ?? 'LOW',
      spofCount: (analysis.spofs || []).filter((s) => s.is_spof).length,
    };
  }, [model]);

  return (
    <div
      data-testid="decision-center-shell"
      className="bg-white border-b border-slate-200 px-4 sm:px-6 pt-3.5 pb-2.5 shrink-0 shadow-2xs z-20"
    >
      {/* Top Row: Decision Center Identity & Project Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-extrabold text-slate-900 tracking-tight">
                Decision Center
              </span>
              <span
                data-testid="dc-project-badge"
                className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 truncate max-w-[220px]"
                title={model.systemName}
              >
                {model.systemName}
              </span>
              <span className="text-[11px] text-slate-500 hidden md:inline truncate">
                {activePillarDef.description}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-semibold shrink-0 flex-wrap">
          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono">
            {summaryStats.entitiesCount} entities
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono">
            {summaryStats.relationshipsCount} links
          </span>
          <span
            className={`px-2.5 py-0.5 rounded-full border font-mono ${
              summaryStats.riskLevel === 'CRITICAL' || summaryStats.riskLevel === 'HIGH'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : summaryStats.riskLevel === 'MEDIUM'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            Risk {summaryStats.riskScore}/100 ({summaryStats.riskLevel})
          </span>
          <button
            type="button"
            data-testid="dc-open-report-btn"
            onClick={() => onNavigate('reports')}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            title="Open comprehensive 13-section Report & Exports (PDF, DOCX, JSON)"
          >
            <FileBarChart2 className="w-3.5 h-3.5 text-violet-300" />
            <span>Full Report & Export</span>
          </button>
        </div>
      </div>

      {/* Primary 4-Section Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Decision Center Sections"
        data-testid="dc-section-tabs"
        className="flex flex-wrap items-center gap-1.5"
      >
        {DECISION_PILLARS.map((pillar) => {
          const isActive = pillar.id === activePillar;
          return (
            <button
              key={pillar.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={pillar.tabTestId}
              onClick={() => onNavigate(pillar.defaultRoute, pillar.defaultSection)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border ${
                isActive
                  ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span
                className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {pillar.numberLabel}
              </span>
              {PILLAR_ICONS[pillar.id]}
              <span>{pillar.title}</span>
            </button>
          );
        })}
      </div>

      {/* Secondary Workspace Sub-Tabs inside active multi-view pillar */}
      {activePillarDef.subTabs.length > 1 && (
        <div
          data-testid="dc-subview-tabs"
          className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            {activePillarDef.shortTitle} Views:
          </span>
          {activePillarDef.subTabs.map((sub) => {
            const isSubActive =
              currentRoute === sub.route ||
              (currentRoute === 'decision' && targetSection && sub.section === targetSection);
            return (
              <button
                key={sub.id}
                type="button"
                data-testid={sub.testId}
                title={sub.description}
                onClick={() => onNavigate(sub.route, sub.section)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                  isSubActive
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {sub.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
