import React, { useState } from 'react';
import {
  X,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  FileCode,
  Zap,
  ShieldAlert,
  ArrowLeft,
  RotateCcw,
} from 'lucide-react';
import type {
  ExecutionPath,
  ExecutionStep,
  RelationshipState,
} from '../../types/architecture';
import type { ExecutionFlowEntryOption } from '../../engine/executionFlowEngine';

interface ExecutionPathInspectorProps {
  executionPath: ExecutionPath;
  entryOptions: ExecutionFlowEntryOption[];
  activeStepIndex: number;
  onSelectStepIndex: (index: number) => void;
  onSelectEntry: (entryId: string) => void;
  onSelectEntity: (entityId: string) => void;
  onBackToDetails: () => void;
  onCloseTrace: () => void;
  fillContainer?: boolean;
  onResetWidth?: () => void;
  isCustomWidth?: boolean;
}

const STATE_BADGE: Record<RelationshipState, { label: string; cls: string }> = {
  CONFIRMED: {
    label: 'Confirmed',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  INFERRED: {
    label: 'Inferred',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  UNRESOLVED: {
    label: 'Unresolved',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const ExecutionPathInspector: React.FC<ExecutionPathInspectorProps> = ({
  executionPath,
  entryOptions,
  activeStepIndex,
  onSelectStepIndex,
  onSelectEntry,
  onSelectEntity,
  onBackToDetails,
  onCloseTrace,
  fillContainer = false,
  onResetWidth,
  isCustomWidth = false,
}) => {
  const [expandedEvidenceSteps, setExpandedEvidenceSteps] = useState<Set<string>>(new Set());
  const [expandedBranches, setExpandedBranches] = useState<Set<string>>(new Set());

  const toggleEvidence = (stepId: string) => {
    setExpandedEvidenceSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  };

  const toggleBranch = (branchId: string) => {
    setExpandedBranches((prev) => {
      const next = new Set(prev);
      if (next.has(branchId)) next.delete(branchId);
      else next.add(branchId);
      return next;
    });
  };

  const dbSteps = executionPath.steps.filter((s) => s.operationType === 'DATABASE_QUERY');
  const extSteps = executionPath.steps.filter((s) => s.operationType === 'EXTERNAL_API_CALL');
  const totalSteps = executionPath.steps.length;

  const renderStepCard = (step: ExecutionStep, idx: number) => {
    const isActive = idx === activeStepIndex;
    const stateBadge = STATE_BADGE[step.relationshipState] || STATE_BADGE.INFERRED;
    const primaryEv = step.evidenceReferences[0];
    const isEvidenceOpen = expandedEvidenceSteps.has(step.stepId) || isActive;

    return (
      <div
        key={step.stepId}
        onClick={() => {
          onSelectStepIndex(idx);
          if (step.componentId && !step.componentId.includes('-unresolved-')) {
            onSelectEntity(step.componentId);
          }
        }}
        className={`rounded-xl border p-3 transition-all cursor-pointer ${
          isActive
            ? 'border-sky-500 bg-sky-50/50 ring-2 ring-sky-500/20 shadow-xs'
            : step.relationshipState === 'UNRESOLVED'
            ? 'border-rose-200 bg-rose-50/30 hover:border-rose-300'
            : 'border-slate-200 bg-white hover:border-sky-300'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold shrink-0 ${
                step.isAsync
                  ? 'bg-purple-600 text-white'
                  : step.relationshipState === 'UNRESOLVED'
                  ? 'bg-rose-600 text-white'
                  : isActive
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {step.order}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-slate-900 truncate">
                Step {step.order} — {step.title}
              </div>
              <div className="text-[10px] text-slate-500 font-mono truncate">
                {step.symbol || step.componentName}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {step.isAsync && (
              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-100 text-purple-700 border border-purple-200 uppercase">
                Async
              </span>
            )}
            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded border uppercase ${stateBadge.cls}`}>
              {stateBadge.label}
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-700 mt-2 leading-relaxed">{step.explanation}</p>

        {/* Source Location Line */}
        {(step.sourceFile || primaryEv?.file) && (
          <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span className="font-mono truncate text-slate-600">
              {step.sourceFile || primaryEv?.file}
              {step.startLine ? `:${step.startLine}` : primaryEv?.line ? `:${primaryEv.line}` : ''}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleEvidence(step.stepId);
              }}
              className="text-sky-700 hover:underline font-medium shrink-0 cursor-pointer"
            >
              {isEvidenceOpen ? 'Hide evidence' : 'Evidence'}
            </button>
          </div>
        )}

        {isEvidenceOpen && primaryEv && (
          <div className="mt-2 p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] space-y-1 border border-slate-800">
            <div className="flex items-center justify-between text-[9px] text-slate-400">
              <span>{primaryEv.method || 'Static Analyzer'}</span>
              <span>Confidence: {step.confidence}</span>
            </div>
            {primaryEv.snippet && (
              <div className="text-sky-200 whitespace-pre-wrap break-all leading-snug">
                {primaryEv.snippet}
              </div>
            )}
            {step.unresolvedReason && (
              <div className="text-rose-300 text-[10px] pt-1 border-t border-slate-800">
                Reason: {step.unresolvedReason}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className={`${fillContainer ? 'w-full' : 'w-80 lg:w-96'} bg-white border-l border-slate-200 flex flex-col h-full shadow-lg z-20 overflow-hidden`}>
      {/* Header */}
      <div className="p-3.5 border-b border-slate-200 bg-sky-50/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="p-1.5 rounded-lg bg-sky-600 text-white shrink-0">
              <GitBranch className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider truncate">
                Execution Path Inspector
              </h2>
              <p className="text-[10px] text-slate-500 truncate">
                {executionPath.analysisDisclaimer}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onResetWidth && (
              <button
                type="button"
                onClick={onResetWidth}
                data-testid="reset-inspector-width"
                aria-label="Reset inspector width to default"
                title={isCustomWidth ? 'Reset inspector width to default' : 'Default inspector width'}
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  isCustomWidth
                    ? 'text-sky-700 hover:text-sky-900 hover:bg-white/80'
                    : 'text-slate-400 hover:text-slate-700 hover:bg-white/80'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onBackToDetails}
              className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-white/80 transition-colors cursor-pointer"
              title="Back to Component Details"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              onClick={onCloseTrace}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white/80 transition-colors cursor-pointer"
              title="Exit Execution Trace"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Static Disclaimer Banner */}
        <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-900 flex items-center gap-1.5 font-medium">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>{executionPath.analysisDisclaimer}</span>
        </div>

        {/* Entry Point Selector */}
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
            Entry Point
          </label>
          <select
            value={executionPath.entryPointId}
            onChange={(e) => onSelectEntry(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/25 focus:border-sky-500"
          >
            {entryOptions.map((opt) => (
              <option key={opt.entryPointId} value={opt.entryPointId}>
                [{opt.kind}] {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Entry HTTP Summary & Coverage Metrics */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          {executionPath.httpMethod && executionPath.route && (
            <span className="font-mono font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-200">
              {executionPath.httpMethod} {executionPath.route}
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold">
            {executionPath.evidenceCoverage}% evidence
          </span>
          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
            {executionPath.confirmedCount} confirmed
          </span>
          {executionPath.inferredCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
              {executionPath.inferredCount} inferred
            </span>
          )}
          {executionPath.unresolvedCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {executionPath.unresolvedCount} unresolved
            </span>
          )}
        </div>
      </div>

      {/* Step Navigation Bar */}
      {totalSteps > 0 && (
        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700">
            Step {Math.min(activeStepIndex + 1, totalSteps)} of {totalSteps}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onSelectStepIndex(Math.max(0, activeStepIndex - 1))}
              disabled={activeStepIndex <= 0}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              onClick={() => onSelectStepIndex(Math.min(totalSteps - 1, activeStepIndex + 1))}
              disabled={activeStepIndex >= totalSteps - 1}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Execution Sequence */}
        <div className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Execution Sequence
          </h3>
          {executionPath.steps.map((s, idx) => renderStepCard(s, idx))}
        </div>

        {/* Database & External Interactions Summary */}
        {(dbSteps.length > 0 || extSteps.length > 0) && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Data & External Interactions
            </h3>
            <div className="space-y-1.5">
              {dbSteps.map((s) => (
                <div
                  key={`sum-${s.stepId}`}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Database className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="font-semibold text-emerald-950 truncate">{s.componentName}</span>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-700 shrink-0">DB Query</span>
                </div>
              ))}
              {extSteps.map((s) => (
                <div
                  key={`sum-${s.stepId}`}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-amber-50/70 border border-amber-200 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ExternalLink className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span className="font-semibold text-amber-950 truncate">{s.componentName}</span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-700 shrink-0">External HTTP</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Branches (Conditional, Error, Async Event Consumers, Cycle Guards) */}
        {executionPath.branches.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Conditional & Asynchronous Branches ({executionPath.branches.length})
            </h3>
            <div className="space-y-2">
              {executionPath.branches.map((br) => {
                const isOpen = expandedBranches.has(br.branchId);
                return (
                  <div
                    key={br.branchId}
                    className={`rounded-lg border p-2.5 text-xs ${
                      br.isAsync
                        ? 'border-purple-200 bg-purple-50/40'
                        : br.kind === 'CYCLE_GUARD'
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleBranch(br.branchId)}
                      className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {br.isAsync ? (
                          <Zap className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                        ) : (
                          <GitBranch className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-800 truncate">{br.label}</span>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 space-y-1.5">
                        {br.conditionOrTrigger && (
                          <div className="font-mono text-[10px] text-slate-600 bg-white px-2 py-1 rounded border border-slate-200 break-all">
                            {br.conditionOrTrigger}
                          </div>
                        )}
                        {br.sourceFile && (
                          <div className="text-[10px] font-mono text-slate-500">
                            {br.sourceFile}{br.startLine ? `:${br.startLine}` : ''}
                          </div>
                        )}
                        {br.steps.map((bs) => (
                          <div
                            key={bs.stepId}
                            onClick={() => onSelectEntity(bs.componentId)}
                            className="p-2 rounded bg-white border border-purple-200/70 hover:border-purple-400 cursor-pointer space-y-0.5"
                          >
                            <div className="font-semibold text-[11px] text-slate-900">
                              {bs.title}: {bs.componentName}
                            </div>
                            <p className="text-[11px] text-slate-600">{bs.explanation}</p>
                            {bs.sourceFile && (
                              <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                                <FileCode className="w-3 h-3" />
                                {bs.sourceFile}{bs.startLine ? `:${bs.startLine}` : ''}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Final Response Section */}
        <div className="pt-2 border-t border-slate-200 space-y-1.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Final Response / Output
          </h3>
          {executionPath.finalResponseSummary ? (
            <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{executionPath.finalResponseSummary}</span>
            </div>
          ) : (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
              <HelpCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span>
                Final response payload could not be statically determined from the available source evidence.
              </span>
            </div>
          )}
        </div>

        {/* Unresolved Steps & Limitations */}
        {executionPath.unresolvedSteps.length > 0 && (
          <div className="pt-2 border-t border-slate-200 space-y-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Unresolved Steps & Limitations ({executionPath.unresolvedSteps.length})
            </h3>
            <div className="space-y-1.5">
              {executionPath.unresolvedSteps.map((u) => (
                <div
                  key={`unres-${u.stepId}`}
                  className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200 text-xs text-rose-950 space-y-1"
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span className="font-mono truncate">{u.symbol}</span>
                  </div>
                  <p className="text-[11px] text-rose-800">{u.reason}</p>
                  {u.sourceFile && (
                    <div className="text-[10px] font-mono text-rose-600">
                      {u.sourceFile}{u.line ? `:${u.line}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
