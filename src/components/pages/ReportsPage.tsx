import React, { useMemo, useState } from 'react';
import {
  FileText,
  FileDown,
  FileCode2,
  Printer,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Loader2,
  Info,
} from 'lucide-react';
import type {
  ArchitectureModel,
  RelationshipState,
} from '../../types/architecture';
import type { DecisionSubSection, NavRoute } from '../layout/Sidebar';
import { buildComprehensiveReport } from '../../reporting/reportBuilder';
import { exportReportToJsonString, validateExportedReportJson } from '../../reporting/jsonExporter';
import { renderArchitectureDiagramPng } from '../../reporting/diagramRenderer';

interface ReportsPageProps {
  model: ArchitectureModel;
  selectedEntityId?: string | null;
  onNavigate?: (route: NavRoute, section?: DecisionSubSection) => void;
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STATE_PILL: Record<RelationshipState, string> = {
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  INFERRED: 'bg-amber-50 text-amber-700 border-amber-200',
  UNRESOLVED: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const ReportsPage: React.FC<ReportsPageProps> = ({
  model,
  selectedEntityId = null,
  onNavigate,
}) => {
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'docx' | 'json' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [activeTocSection, setActiveTocSection] = useState<number>(1);
  const [expandedEvidenceIdx, setExpandedEvidenceIdx] = useState<number | null>(null);

  const report = useMemo(() => {
    return buildComprehensiveReport({
      model,
      selectedComponentId: selectedEntityId || null,
      baseline: null,
    });
  }, [model, selectedEntityId]);

  const diagramPreview = useMemo(() => renderArchitectureDiagramPng(model), [model]);

  const handleExportPdf = async () => {
    setExportingFormat('pdf');
    setExportError(null);
    setExportStatus(null);
    try {
      const { generateReportPdf } = await import('../../reporting/pdfExporter');
      const res = await generateReportPdf(report, { diagram: diagramPreview });
      if (!res.blob) throw new Error('PDF blob creation unavailable in this environment.');
      triggerBrowserDownload(res.blob, res.filename);
      setExportStatus(`Exported ${res.filename} (${res.pageCount} pages).`);
    } catch (err: any) {
      setExportError(`PDF export failed: ${err?.message || String(err)}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportDocx = async () => {
    setExportingFormat('docx');
    setExportError(null);
    setExportStatus(null);
    try {
      const { generateReportDocx } = await import('../../reporting/docxExporter');
      const res = await generateReportDocx(report, { diagram: diagramPreview });
      if (!res.blob) throw new Error('DOCX blob creation unavailable in this environment.');
      triggerBrowserDownload(res.blob, res.filename);
      setExportStatus(`Exported ${res.filename}.`);
    } catch (err: any) {
      setExportError(`DOCX export failed: ${err?.message || String(err)}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportJson = () => {
    setExportingFormat('json');
    setExportError(null);
    setExportStatus(null);
    try {
      const jsonStr = exportReportToJsonString(report);
      const check = validateExportedReportJson(jsonStr);
      if (!check.valid) {
        throw new Error(`Report schema validation failed: ${check.errors.join('; ')}`);
      }
      const slug = (report.metadata.systemName || 'traceiq').toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const filename = `traceiq_report_${slug}_v${report.metadata.architectureVersion}.json`;
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      triggerBrowserDownload(blob, filename);
      setExportStatus(`Exported ${filename} (schema ${report.reportSchemaVersion}).`);
    } catch (err: any) {
      setExportError(`JSON export failed: ${err?.message || String(err)}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const scrollToSection = (num: number) => {
    setActiveTocSection(num);
    const el = document.getElementById(`traceiq-report-section-${num}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      data-testid="reports-page"
      className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-50"
    >
      {/* Top Action & Export Control Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shrink-0 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <FileText className="w-4 h-4 text-violet-600 shrink-0" />
            <span className="text-sm font-bold text-slate-900">
              {report.metadata.systemName}
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200">
              {report.reportSchemaVersion}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="report-section-jump">
              Jump to Section
            </label>
            <select
              id="report-section-jump"
              data-testid="report-section-jump"
              value={activeTocSection}
              onChange={(e) => scrollToSection(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer max-w-[220px]"
            >
              {report.sections.map((s) => (
                <option key={s.id} value={s.number}>
                  {s.number}. {s.title}
                </option>
              ))}
            </select>

            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('decision-overview', 'overview')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Decision Center</span>
              </button>
            )}

            <button
              type="button"
              data-testid="report-export-json-btn"
              disabled={exportingFormat !== null}
              onClick={handleExportJson}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exportingFormat === 'json' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileCode2 className="w-3.5 h-3.5 text-slate-600" />}
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              data-testid="report-export-docx-btn"
              disabled={exportingFormat !== null}
              onClick={handleExportDocx}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exportingFormat === 'docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5 text-indigo-700" />}
              <span>Export DOCX</span>
            </button>

            <button
              type="button"
              data-testid="report-export-pdf-btn"
              disabled={exportingFormat !== null}
              onClick={handleExportPdf}
              className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
            >
              {exportingFormat === 'pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              title="Browser Print View"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {exportError && (
          <div
            data-testid="report-export-error"
            className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{exportError}</span>
          </div>
        )}
        {exportStatus && (
          <div
            data-testid="report-export-status"
            className="mt-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{exportStatus}</span>
          </div>
        )}
      </div>

      {/* Main Full-Width Report Canvas (TOC preserved inside exported PDF & DOCX) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Scrollable 13-Section Report Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 print:p-0">
          <div className="max-w-6xl mx-auto space-y-6">

            {/* Section 1 — Executive Summary */}
            <section
              id="traceiq-report-section-1"
              data-testid="report-section-1"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-600">
                    Section 1 • Executive Summary
                  </span>
                  <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
                    {report.metadata.systemName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Analyzed: {new Date(report.metadata.analyzedAt).toLocaleString()} • Version {report.metadata.architectureVersion} • Engine {report.metadata.engineVersion}
                  </p>
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-right">
                  <div className="text-[10px] uppercase text-slate-300 font-bold">Modeled Structural Risk</div>
                  <div className="text-lg font-extrabold font-mono">
                    {report.executiveSummary.overallRiskScore}/100 ({report.executiveSummary.overallRiskLevel})
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                {report.executiveSummary.plainLanguageSummary}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <h3 className="font-bold text-slate-900">Key Findings & Major Risks</h3>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {report.executiveSummary.topFindings.map((f, i) => <li key={i}>{f}</li>)}
                    {report.executiveSummary.majorRisks.map((r, i) => <li key={`r-${i}`}>{r}</li>)}
                  </ul>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <h3 className="font-bold text-slate-900">Key Recommendations & Limitations</h3>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {report.executiveSummary.keyRecommendations.map((r, i) => <li key={i}>{r}</li>)}
                    {report.executiveSummary.limitations.slice(0, 2).map((l, i) => (
                      <li key={`l-${i}`} className="text-amber-800">{l}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* Section 2 — Project Profile & Analysis Scope */}
            <section
              id="traceiq-report-section-2"
              data-testid="report-section-2"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">
                2. Project Profile and Analysis Scope
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-800 uppercase text-[10px]">User-Provided Metadata</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {report.projectProfile.userProvidedMetadata.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-800 uppercase text-[10px]">Detected Repository & Language Profile</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {report.projectProfile.detectedMetadata.map((m, i) => <li key={i}>{m}</li>)}
                    {report.projectProfile.exclusionsAndScopeNotes.map((n, i) => <li key={`e-${i}`}>{n}</li>)}
                  </ul>
                </div>
              </div>
            </section>

            {/* Section 3 — Analysis Methodology */}
            <section
              id="traceiq-report-section-3"
              data-testid="report-section-3"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">3. Analysis Methodology</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {report.methodology.pipelineStages.map((st) => (
                  <div key={st.stage} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="font-bold text-slate-900">{st.stage}</div>
                    <p className="text-slate-600 text-[11px]">{st.description}</p>
                  </div>
                ))}
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{report.methodology.staticAnalysisBoundary}</span>
              </div>
            </section>

            {/* Section 4 — Architecture Overview */}
            <section
              id="traceiq-report-section-4"
              data-testid="report-section-4"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">4. Architecture Overview</h2>
              <p className="text-xs text-slate-700 leading-relaxed">{report.architectureOverview.narrative}</p>
              {diagramPreview?.dataUrl && (
                <div className="rounded-xl border border-slate-200 bg-white p-2 overflow-hidden">
                  <img
                    src={diagramPreview.dataUrl}
                    alt={`${report.metadata.systemName} reconstructed topology diagram`}
                    className="w-full h-auto max-h-[420px] object-contain mx-auto"
                  />
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {report.architectureOverview.architecturalBoundaries.map((b, i) => <li key={i}>{b}</li>)}
                </ul>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {report.architectureOverview.keyObservations.map((o, i) => <li key={i}>{o}</li>)}
                </ul>
              </div>
            </section>

            {/* Section 5 — Component and Service Inventory */}
            <section
              id="traceiq-report-section-5"
              data-testid="report-section-5"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">
                5. Component and Service Inventory ({report.components.length})
              </h2>
              {report.components.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Component</th>
                        <th className="py-2 px-3">Type / Tech</th>
                        <th className="py-2 px-3">Source Location</th>
                        <th className="py-2 px-3">Evidence-Backed Role & Connections</th>
                        <th className="py-2 px-3">Deg / Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.components.map((c) => (
                        <tr key={c.id} className="align-top">
                          <td className="py-2 px-3 font-bold text-slate-900">{c.name}</td>
                          <td className="py-2 px-3 text-slate-600">{c.type} • {c.technology}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600 break-all max-w-[220px]">
                            {c.lineRange ? `${c.sourceLocation}:${c.lineRange}` : c.sourceLocation}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-slate-600">
                            {c.evidenceBackedResponsibilities[0] || `${c.connectedComponents.length} connected component(s)`}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px]">
                            {c.inDegree}/{c.outDegree} • {c.riskScore !== null ? `${c.riskScore}` : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500">No components detected.</p>
              )}
            </section>

            {/* Section 6 — Dependency Relationship Analysis */}
            <section
              id="traceiq-report-section-6"
              data-testid="report-section-6"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  6. Dependency Relationship Analysis ({report.relationships.totalEdges} edges)
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {report.relationships.confirmedCount} CONFIRMED
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                    {report.relationships.inferredCount} INFERRED
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                    {report.relationships.unresolvedCount} UNRESOLVED
                  </span>
                </div>
              </div>
              {report.relationships.rows.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Source → Target</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Classification</th>
                        <th className="py-2 px-3">Evidence Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.relationships.rows.slice(0, 80).map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 px-3 font-semibold text-slate-900">
                            {r.sourceName} → {r.targetName}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{r.type}</td>
                          <td className="py-2 px-3">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATE_PILL[r.classification]}`}>
                              {r.classification}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600 break-all max-w-[260px]">
                            {r.file ? `${r.file}${r.lineRange ? `:${r.lineRange}` : ''}` : 'Inferred / manifest'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Section 7 — Execution Flow Analysis */}
            <section
              id="traceiq-report-section-7"
              data-testid="report-section-7"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  7. Execution Flow Analysis ({report.executionFlows.entryPointsCount} entry points)
                </h2>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  {report.executionFlows.disclaimer}
                </span>
              </div>
              {report.executionFlows.paths.length > 0 ? (
                <div className="space-y-3">
                  {report.executionFlows.paths.slice(0, 5).map((ep) => (
                    <div key={ep.pathId} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900">
                        <span>{ep.entryPointName}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-slate-200">
                          {ep.completionStatus} • {ep.confirmedCount}C/{ep.inferredCount}I/{ep.unresolvedCount}U
                        </span>
                      </div>
                      <div className="space-y-1 text-[11px]">
                        {ep.steps.slice(0, 12).map((st) => (
                          <div key={st.order} className="flex flex-wrap items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/80">
                            <span>
                              <strong>{st.order}.</strong> {st.componentName} ({st.operationType})
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {st.relationshipState}{st.sourceFile ? ` • ${st.sourceFile}${st.lineRange ? `:${st.lineRange}` : ''}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No static execution paths available.</p>
              )}
            </section>

            {/* Section 8 — Structural Metrics and Complexity */}
            <section
              id="traceiq-report-section-8"
              data-testid="report-section-8"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">8. Structural Metrics and Complexity</h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Metric</th>
                      <th className="py-2 px-3">Value</th>
                      <th className="py-2 px-3">What It Measures</th>
                      <th className="py-2 px-3">Why It Matters</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.metrics.items.map((m) => (
                      <tr key={m.key}>
                        <td className="py-2 px-3 font-bold text-slate-900">{m.label}</td>
                        <td className="py-2 px-3 font-mono font-bold text-violet-700">
                          {m.value}{m.unit ? ` ${m.unit}` : ''}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{m.measures}</td>
                        <td className="py-2 px-3 text-slate-600">{m.whyItMatters}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 9 — Risk Assessment */}
            <section
              id="traceiq-report-section-9"
              data-testid="report-section-9"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">
                9. Risk Assessment ({report.riskAssessment.overallScore}/100 • {report.riskAssessment.riskLevel})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {report.riskAssessment.dimensions.map((d) => (
                  <div key={d.key} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold truncate">{d.label}</div>
                    <div className="font-mono font-extrabold text-slate-900 mt-1">
                      {d.weighted_score.toFixed(1)} / {d.weight}
                    </div>
                    <div className="text-[10px] font-bold text-violet-700">{d.severity}</div>
                  </div>
                ))}
              </div>
              {report.riskAssessment.findings.length > 0 && (
                <div className="space-y-2 text-xs">
                  {report.riskAssessment.findings.map((f) => (
                    <div key={f.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <span>[{f.severity}] {f.title}</span>
                        <span className="text-[11px] font-mono text-slate-600">{f.componentName}</span>
                      </div>
                      <p className="text-slate-600">{f.explanation}</p>
                      <p className="text-[11px] text-slate-500">Consequence: {f.consequence}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Section 10 — Critical Components and Single Points of Failure */}
            <section
              id="traceiq-report-section-10"
              data-testid="report-section-10"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">
                10. Critical Components and Single Points of Failure ({report.criticalComponents.spofCount} SPOFs)
              </h2>
              {report.criticalComponents.rankedRows.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Rank</th>
                        <th className="py-2 px-3">Component</th>
                        <th className="py-2 px-3">SPOF</th>
                        <th className="py-2 px-3">Risk</th>
                        <th className="py-2 px-3">Blast Radius</th>
                        <th className="py-2 px-3">Failure Consequence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.criticalComponents.rankedRows.map((c) => (
                        <tr key={c.componentId}>
                          <td className="py-2 px-3 font-mono font-bold">#{c.rank}</td>
                          <td className="py-2 px-3 font-bold text-slate-900">{c.componentName}</td>
                          <td className="py-2 px-3 font-bold">{c.isSpof ? 'YES' : 'No'}</td>
                          <td className="py-2 px-3 font-mono">{c.riskScore} ({c.riskLevel})</td>
                          <td className="py-2 px-3 font-mono">{c.blastRadiusCount}</td>
                          <td className="py-2 px-3 text-slate-600">{c.failureConsequence}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500">No elevated critical components or SPOFs detected.</p>
              )}
            </section>

            {/* Section 11 — Blast Radius and Impact Analysis */}
            <section
              id="traceiq-report-section-11"
              data-testid="report-section-11"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3"
            >
              <h2 className="text-base font-extrabold text-slate-900">11. Blast Radius and Impact Analysis</h2>
              {report.blastRadius.available ? (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-700">
                    Focus: <strong>{report.blastRadius.selectedComponentName}</strong> ({report.blastRadius.selectedComponentType}) — Risk {report.blastRadius.riskScore}/100 ({report.blastRadius.riskLevel}). Direct Dependents: {report.blastRadius.directDependents.length}; Total Transitive Dependents: {report.blastRadius.transitiveDependents.length}; Downstream Dependencies: {report.blastRadius.downstreamDependencies.length}.
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {report.blastRadius.scopeAndLimitations.map((l, i) => <li key={i}>{l}</li>)}
                  </ul>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Unavailable for empty architecture.</p>
              )}
            </section>

            {/* Section 12 — Change Simulation and Recommendations */}
            <section
              id="traceiq-report-section-12"
              data-testid="report-section-12"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">12. Change Simulation and Recommendations</h2>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="font-bold text-slate-900">{report.simulationAndRecommendations.scenarioTitle}</div>
                {report.simulationAndRecommendations.available && (
                  <div className="font-mono text-violet-800 font-bold">
                    Baseline Risk: {report.simulationAndRecommendations.baselineRiskScore} → Projected Risk: {report.simulationAndRecommendations.projectedRiskScore} (Delta {report.simulationAndRecommendations.riskDelta >= 0 ? '+' : ''}{report.simulationAndRecommendations.riskDelta})
                  </div>
                )}
                <p className="text-[11px] text-slate-500">{report.simulationAndRecommendations.disclaimer}</p>
              </div>
              {report.simulationAndRecommendations.recommendations.length > 0 && (
                <ul className="space-y-2 text-xs">
                  {report.simulationAndRecommendations.recommendations.map((r, i) => (
                    <li key={i} className="p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="font-bold text-slate-900">{r.title}</div>
                      <p className="text-slate-600 mt-0.5">{r.rationale}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Section 13 — Evidence, Limitations, and Conclusion */}
            <section
              id="traceiq-report-section-13"
              data-testid="report-section-13"
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold text-slate-900">13. Evidence, Limitations, and Conclusion</h2>
              <p className="text-xs text-slate-700 leading-relaxed">{report.evidenceAndLimitations.conclusion}</p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
                {report.evidenceAndLimitations.limitations.map((l, i) => <li key={i}>{l}</li>)}
                {report.evidenceAndLimitations.knownBlindSpots.map((b, i) => <li key={`b-${i}`}>{b}</li>)}
              </ul>

              {report.evidenceAndLimitations.sourceCitations.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Expandable Source Evidence Traceability ({report.evidenceAndLimitations.sourceCitations.length})
                  </h3>
                  {report.evidenceAndLimitations.sourceCitations.slice(0, 40).map((ev, idx) => {
                    const expanded = expandedEvidenceIdx === idx;
                    return (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setExpandedEvidenceIdx(expanded ? null : idx)}
                          className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {expanded ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                            <span className="font-bold text-slate-900 truncate">{ev.subject}</span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-600 break-all">
                            {ev.file}{ev.lineRange ? `:${ev.lineRange}` : ''} ({ev.classification})
                          </span>
                        </button>
                        {expanded && (
                          <div className="mt-2 pt-2 border-t border-slate-200 space-y-1.5 text-[11px]">
                            <div className="text-slate-600">Method: {ev.method} • Confidence: {ev.confidence}</div>
                            {ev.snippet ? (
                              <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono overflow-x-auto">
                                {ev.snippet}
                              </pre>
                            ) : (
                              <div className="text-slate-500 italic">No source snippet recorded for this item.</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
