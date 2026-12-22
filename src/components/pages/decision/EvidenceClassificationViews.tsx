import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  Filter,
  GitBranch,
  ShieldAlert,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import type {
  ArchitectureModel,
  ArchitectureRelationship,
  RelationshipState,
} from '../../../types/architecture';
import type { DecisionSubSection, NavRoute } from '../../layout/Sidebar';
import {
  listExecutionEntryPoints,
  traceExecutionPath,
} from '../../../engine/executionFlowEngine';
import { Objective2AnalysisEngine } from '../../../engine/objective2AnalysisEngine';
import {
  classifyRelationshipState,
  summarizeModelEvidence,
} from './decisionSections';
import { redactString } from '../../../utils/secretRedactor';

interface RelationshipClassificationsViewProps {
  model: ArchitectureModel;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
  onSelectEntity: (id: string) => void;
  onSelectEdge: (id: string) => void;
}

const STATE_BADGES: Record<RelationshipState, { bg: string; text: string; border: string }> = {
  CONFIRMED: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
  INFERRED: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
  },
  UNRESOLVED: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
  },
};

export const RelationshipClassificationsView: React.FC<RelationshipClassificationsViewProps> = ({
  model,
  onNavigate,
  onSelectEntity,
  onSelectEdge,
}) => {
  const [stateFilter, setStateFilter] = useState<'ALL' | RelationshipState>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const summary = useMemo(() => summarizeModelEvidence(model), [model]);
  const entityMap = useMemo(() => {
    const map = new Map<string, string>();
    (model.entities || []).forEach((e) => map.set(e.id, e.name));
    return map;
  }, [model.entities]);

  const rows = useMemo(() => {
    const rels = model.relationships || [];
    return rels
      .map((rel: ArchitectureRelationship) => {
        const state = classifyRelationshipState(rel);
        const sourceName = entityMap.get(rel.source) || rel.source;
        const targetName = entityMap.get(rel.target) || rel.target;
        const file = rel.sourceEvidence?.file || '';
        const line = rel.sourceEvidence?.lineRange || (rel.sourceEvidence?.line ? `${rel.sourceEvidence.line}` : '');
        const method = rel.sourceEvidence?.extractionMethod || rel.sourceEvidence?.method || rel.extractionMethod || 'Static Scanner';
        const snippet = redactString(rel.sourceEvidence?.snippet || rel.sourceEvidence?.statement || '') || '';
        const reason = rel.sourceEvidence?.unresolvedReason || '';
        return {
          rel,
          state,
          sourceName,
          targetName,
          file,
          line,
          method,
          snippet,
          reason,
        };
      })
      .filter((row) => {
        if (stateFilter !== 'ALL' && row.state !== stateFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          return (
            row.sourceName.toLowerCase().includes(q) ||
            row.targetName.toLowerCase().includes(q) ||
            row.rel.type.toLowerCase().includes(q) ||
            row.file.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [model.relationships, entityMap, stateFilter, searchQuery]);

  return (
    <div
      data-testid="dc-relationship-classifications-view"
      className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/70"
    >
      {/* Header & Summary Counts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 tracking-tight">
              Relationship Evidence & Confidence Classifications
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Static verification state (`CONFIRMED`, `INFERRED`, `UNRESOLVED`), physical file citations, and extraction methods across all reconstructed dependencies.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span
              data-testid="ev-count-confirmed"
              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {summary.confirmed} CONFIRMED
            </span>
            <span
              data-testid="ev-count-inferred"
              className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              {summary.inferred} INFERRED
            </span>
            <span
              data-testid="ev-count-unresolved"
              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              {summary.unresolved} UNRESOLVED
            </span>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
            {(['ALL', 'CONFIRMED', 'INFERRED', 'UNRESOLVED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                data-testid={`ev-filter-${st.toLowerCase()}`}
                onClick={() => setStateFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  stateFilter === st
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by service, relationship or file..."
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 w-full sm:w-72 focus:outline-hidden focus:border-violet-500"
          />
        </div>
      </div>

      {/* Relationship Rows */}
      <div className="space-y-3">
        {rows.length > 0 ? (
          rows.slice(0, 120).map((row) => {
            const badge = STATE_BADGES[row.state];
            return (
              <div
                key={row.rel.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEntity(row.rel.source);
                        onNavigate('decision-architecture');
                      }}
                      className="font-bold text-slate-900 hover:text-violet-700 cursor-pointer"
                    >
                      {row.sourceName}
                    </button>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                      {row.rel.type}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEntity(row.rel.target);
                        onNavigate('decision-architecture');
                      }}
                      className="font-bold text-slate-900 hover:text-violet-700 cursor-pointer"
                    >
                      {row.targetName}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badge.bg} ${badge.text} ${badge.border}`}
                    >
                      {row.state}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {row.method}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEdge(row.rel.id);
                        onNavigate('decision-architecture');
                      }}
                      className="text-[11px] font-semibold text-violet-700 hover:text-violet-900 flex items-center gap-1 cursor-pointer"
                    >
                      <span>Inspect edge</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 font-mono flex flex-wrap items-center gap-2">
                  <FileCheck2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{row.file || 'No source file path recorded'}</span>
                  {row.line && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                      Lines {row.line}
                    </span>
                  )}
                  {row.reason && (
                    <span className="font-sans text-rose-700 bg-rose-50 px-2 py-0.5 rounded">
                      {row.reason}
                    </span>
                  )}
                </div>

                {row.snippet && (
                  <pre className="p-2.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                    {row.snippet}
                  </pre>
                )}
              </div>
            );
          })
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No dependency relationships match the selected classification filter.
          </div>
        )}
      </div>
    </div>
  );
};

interface ExecutionAndRiskTraceabilityViewProps {
  model: ArchitectureModel;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
  onSelectEntity: (id: string) => void;
}

export const ExecutionAndRiskTraceabilityView: React.FC<ExecutionAndRiskTraceabilityViewProps> = ({
  model,
  onNavigate,
  onSelectEntity,
}) => {
  const entryOptions = useMemo(() => listExecutionEntryPoints(model), [model]);
  const [selectedEntryId, setSelectedEntryId] = useState<string>(
    entryOptions[0]?.entryPointId || ''
  );

  const activeEntryId = useMemo(() => {
    if (entryOptions.some((o) => o.entryPointId === selectedEntryId)) {
      return selectedEntryId;
    }
    return entryOptions[0]?.entryPointId || '';
  }, [entryOptions, selectedEntryId]);

  const executionPath = useMemo(() => {
    if (!activeEntryId) return null;
    return traceExecutionPath(model, activeEntryId);
  }, [model, activeEntryId]);

  const riskFindings = useMemo(() => {
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model);
    return analysis.system_risk?.findings || [];
  }, [model]);

  return (
    <div
      data-testid="dc-traceability-evidence-view"
      className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/70"
    >
      {/* Execution Flow Step Evidence */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-violet-600" />
              <h2 className="text-sm font-extrabold text-slate-900 tracking-tight">
                Execution-Path & Risk-Finding Source Traceability
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Inspect exact file paths, line numbers, and resolution status supporting static execution flows and structural risk findings.
            </p>
          </div>

          {entryOptions.length > 0 && (
            <select
              data-testid="ev-execution-entry-select"
              value={activeEntryId}
              onChange={(e) => setSelectedEntryId(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
            >
              {entryOptions.map((opt) => (
                <option key={opt.entryPointId} value={opt.entryPointId}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {executionPath ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                {executionPath.steps.length} step(s)
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {executionPath.confirmedCount} confirmed
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                {executionPath.inferredCount} inferred
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                {executionPath.unresolvedCount} unresolved
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectEntity(executionPath.entryPointId);
                  onNavigate('decision-architecture');
                }}
                className="ml-auto text-violet-700 hover:text-violet-900 flex items-center gap-1 cursor-pointer"
              >
                <span>Open in Architecture Graph</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {executionPath.steps.map((step) => {
                const badge = STATE_BADGES[step.relationshipState] || STATE_BADGES.INFERRED;
                return (
                  <div key={step.stepId} className="p-3 bg-white flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                          {step.order}
                        </span>
                        <span className="font-bold text-slate-900">{step.title}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                          {step.operationType}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.bg} ${badge.text} ${badge.border}`}
                      >
                        {step.relationshipState} • {step.confidence}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-600">
                      {step.sourceFile
                        ? `${step.sourceFile}${step.lineRange ? ` (Lines ${step.lineRange})` : step.startLine ? ` (Line ${step.startLine})` : ''}`
                        : 'No source file line citation recorded for this step'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
            No execution entry points were detected for the active model.
          </div>
        )}
      </div>

      {/* Structural Risk Finding Provenance */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-extrabold text-slate-900">
              Structural Risk Findings Provenance ({riskFindings.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('decision-priorities', 'priorities')}
            className="text-xs font-semibold text-violet-700 hover:text-violet-900 flex items-center gap-1 cursor-pointer"
          >
            <span>Open Risk & Decisions</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {riskFindings.length > 0 ? (
          <div className="space-y-2.5">
            {riskFindings.map((finding) => (
              <div
                key={finding.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900">{finding.title}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                    {finding.dimension} • {finding.severity}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">{finding.explanation || finding.description}</p>
                {finding.source_locations && finding.source_locations.length > 0 ? (
                  <div className="text-[11px] font-mono text-slate-700 flex flex-wrap gap-2">
                    {finding.source_locations.slice(0, 4).map((loc, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200"
                      >
                        {loc.file || 'manifest'}
                        {loc.line_range ? `:${loc.line_range}` : loc.line_start ? `:${loc.line_start}` : ''}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 italic">
                    Derived from structural graph metrics across reconstructed dependencies.
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-500">
            No elevated structural risk findings triggered for this architecture.
          </div>
        )}
      </div>
    </div>
  );
};
