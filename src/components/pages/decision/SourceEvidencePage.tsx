import React, { useState, useMemo, useEffect } from 'react';
import {
  FileCode,
  FileCheck2,
  Info,
} from 'lucide-react';
import type { ArchitectureModel } from '../../../types/architecture';
import { Objective4DecisionEngine } from '../../../engine/objective4DecisionEngine';
import { redactString } from '../../../utils/secretRedactor';

interface SourceEvidencePageProps {
  model: ArchitectureModel;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
}

export const SourceEvidencePage: React.FC<SourceEvidencePageProps> = ({
  model,
  selectedEntityId = null,
  onSelectEntity,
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
              <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                <FileCode className="w-4 h-4 text-blue-600" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Source Evidence
              </h1>
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Code provenance, manifest declarations, and AST dependency extraction citations with complete line-numbered source blocks and confidence ratings.
            </p>
          </div>

          {/* Component Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500">Target Service:</span>
            <select
              data-testid="dc-evidence-select"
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
            {/* Service Evidence Overview Banner */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-extrabold text-slate-900">{decisionSummary.name}</h2>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                    {decisionSummary.type}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-violet-100 text-violet-800 font-medium">
                    {decisionSummary.technology}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 font-mono">
                  Primary Declaration: {decisionSummary.filePath || 'Declared in root blueprint / manifest'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-bold px-3 py-1 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                  {decisionSummary.evidenceItems.length} Physical Citation(s)
                </span>
              </div>
            </div>

            {/* List of Evidence Citations with Line-Numbered Source Blocks */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Physical Citations & Provenance ({decisionSummary.evidenceItems.length})
              </h3>

              {decisionSummary.evidenceItems.length > 0 ? (
                decisionSummary.evidenceItems.map((ev, idx) => {
                  const rangeMatch = ev.lineRange ? ev.lineRange.match(/(\d+)(?:[–-](\d+))?/) : null;
                  const startLine = rangeMatch ? parseInt(rangeMatch[1], 10) : 1;
                  const safeSnippet = redactString(ev.snippet);
                  const snippetLines = safeSnippet ? safeSnippet.split('\n') : [];

                  return (
                    <div
                      key={idx}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-2">
                          <FileCheck2 className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-mono text-xs font-bold text-slate-900">{ev.file}</span>
                          {ev.lineRange && (
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                              Lines {ev.lineRange}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800 font-medium">
                            {ev.extractionMethod || 'AST Dependency Detection'}
                          </span>
                          <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                            Confidence: {ev.confidence || 'HIGH'}
                          </span>
                        </div>
                      </div>

                      {ev.description && (
                        <p className="text-xs text-slate-700 font-medium leading-relaxed">
                          {ev.description}
                        </p>
                      )}

                      {/* Complete Relevant Source Code Block with Line Numbers */}
                      {safeSnippet && snippetLines.length > 0 ? (
                        <div className="rounded-xl bg-slate-900 border border-slate-800 font-mono text-[11px] overflow-x-auto shadow-inner">
                          <table className="w-full border-collapse">
                            <tbody>
                              {snippetLines.map((line, lIdx) => (
                                <tr key={lIdx} className="hover:bg-slate-800/60 leading-relaxed">
                                  <td className="py-1 px-3 text-right select-none text-slate-500 border-r border-slate-800 w-12 text-[10px]">
                                    {startLine + lIdx}
                                  </td>
                                  <td className="py-1 px-3 text-slate-200 whitespace-pre">
                                    {line}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
                          <Info className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-semibold text-slate-700">Source provenance note: </span>
                            <span>
                              {ev.file.includes('package.json')
                                ? 'No source-code block is available because this evidence came from package.json dependency declarations.'
                                : ev.file.includes('blueprint')
                                ? 'No source-code block is available because this evidence comes from the uploaded architecture blueprint rather than raw source code.'
                                : 'No source-code block is available because this relationship was inferred from project manifest / deployment configuration.'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-500 space-y-1.5 shadow-xs">
                  <p className="font-bold text-slate-800 text-sm">No Physical Source Evidence Citations Found</p>
                  <p className="max-w-md mx-auto text-slate-500">
                    This component was defined within a declarative blueprint or architectural envelope without directly resolved physical source lines.
                  </p>
                </div>
              )}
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
