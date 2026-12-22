import type { TraceIQReportDocument } from './reportTypes';
import type { RenderedDiagramPng } from './diagramRenderer';

export interface PdfExportResult {
  uint8Array: Uint8Array;
  blob: Blob | null;
  filename: string;
  pageCount: number;
  tocEntries: Array<{ number: number; title: string; page: number }>;
}

function safeSlug(text: string): string {
  return (text || 'traceiq')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'traceiq';
}

// Break only oversized contiguous tokens using exact jsPDF font measurements so tables never overflow column bounds
function wrapTokenToFit(
  doc: any,
  token: string,
  maxInnerW: number
): string[] {
  if (doc.getTextWidth(token) <= maxInnerW) {
    return [token];
  }
  const parts = token.split(/(?<=[/\\._:-])/);
  const lines: string[] = [];
  let current = '';

  const flushChunkByChars = (chunk: string) => {
    for (const ch of chunk) {
      const candidate = current + ch;
      if (current && doc.getTextWidth(candidate) > maxInnerW) {
        lines.push(current);
        current = ch;
      } else {
        current = candidate;
      }
    }
  };

  for (const part of parts) {
    if (!part) continue;
    const candidate = current + part;
    if (doc.getTextWidth(candidate) <= maxInnerW) {
      current = candidate;
    } else if (doc.getTextWidth(part) <= maxInnerW) {
      if (current) lines.push(current);
      current = part;
    } else {
      if (current) {
        lines.push(current);
        current = '';
      }
      flushChunkByChars(part);
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [token];
}

function wrapTextForPdfWidth(
  doc: any,
  text: string,
  maxInnerW: number,
  fontSize: number,
  fontStyle: 'normal' | 'bold' = 'normal'
): string {
  if (!text) return '';
  doc.setFont('helvetica', fontStyle);
  doc.setFontSize(fontSize);
  const paragraphs = String(text).split('\n');
  const outParagraphs: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/(\s+)/);
    const rebuilt: string[] = [];
    for (const seg of words) {
      if (/^\s+$/.test(seg) || seg.length === 0) {
        rebuilt.push(seg);
      } else {
        const wrappedParts = wrapTokenToFit(doc, seg, Math.max(8, maxInnerW));
        rebuilt.push(wrappedParts.join('\n'));
      }
    }
    outParagraphs.push(rebuilt.join(''));
  }
  return outParagraphs.join('\n');
}

export async function generateReportPdf(
  report: TraceIQReportDocument,
  options?: {
    diagram?: RenderedDiagramPng | null;
    compress?: boolean;
  }
): Promise<PdfExportResult> {
  const { jsPDF } = await import('jspdf');
  const autoTableMod = await import('jspdf-autotable');
  const autoTable = autoTableMod.default || (autoTableMod as any).autoTable;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: options?.compress ?? true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const usableW = pageW - margin * 2;
  const headerY = 10;
  const topStartY = 20;
  const bottomLimit = pageH - 16;

  let curY = topStartY;
  const tocRecords: Array<{
    number: number;
    title: string;
    page: number;
    tocY: number;
  }> = [];

  const ensureSpace = (neededMm: number) => {
    if (curY + neededMm > bottomLimit) {
      doc.addPage();
      curY = topStartY;
    }
  };

  const addSectionHeading = (num: number, title: string, pageBreakBefore = false) => {
    if (pageBreakBefore) {
      doc.addPage();
      curY = topStartY;
    } else {
      ensureSpace(18);
    }
    const pageNum = doc.getNumberOfPages();
    tocRecords.push({ number: num, title, page: pageNum, tocY: 0 });

    doc.setFillColor(245, 243, 255);
    doc.roundedRect(margin, curY - 4, usableW, 10, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(91, 33, 182);
    doc.text(`${num}. ${title}`, margin + 3, curY + 2.5);
    curY += 10;
    doc.setTextColor(15, 23, 42);
  };

  const addSubHeading = (title: string) => {
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    doc.text(title, margin, curY);
    curY += 5;
    doc.setTextColor(15, 23, 42);
  };

  const addParagraph = (text: string, fontSize = 9.5) => {
    if (!text) return;
    const safeText = wrapTextForPdfWidth(doc, text, usableW - 1, fontSize, 'normal');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(30, 41, 59);
    const wrapped = doc.splitTextToSize(safeText, usableW);
    const lineH = fontSize * 0.42;
    for (const line of wrapped) {
      ensureSpace(lineH + 1);
      doc.text(line, margin, curY);
      curY += lineH;
    }
    curY += 2.5;
  };

  const addBulletList = (items: string[]) => {
    for (const item of items) {
      const safeItem = wrapTextForPdfWidth(doc, `• ${item}`, usableW - 4, 9, 'normal');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      const wrapped = doc.splitTextToSize(safeItem, usableW - 3);
      const lineH = 4.0;
      ensureSpace(wrapped.length * lineH + 1);
      for (let i = 0; i < wrapped.length; i++) {
        doc.text(wrapped[i], i === 0 ? margin + 1 : margin + 4, curY);
        curY += lineH;
      }
    }
    curY += 2;
  };

  const renderTable = (head: string[], body: Array<Array<string | number>>, colWidths?: number[]) => {
    ensureSpace(18);
    // Normalize exact column widths so sum === usableW and every header word fits inside cell padding
    let resolvedWidths: number[] = colWidths
      ? [...colWidths]
      : head.map(() => usableW / Math.max(1, head.length));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const minHeaderWidths = head.map((h) => {
      const maxWord = String(h)
        .split(/\s+/)
        .reduce((mx, w) => Math.max(mx, doc.getTextWidth(w)), 0);
      return Math.ceil(maxWord + 5.5);
    });

    resolvedWidths = resolvedWidths.map((w, idx) => Math.max(w, minHeaderWidths[idx] || 14));
    const widthSum = resolvedWidths.reduce((acc, w) => acc + w, 0);
    if (Math.abs(widthSum - usableW) > 0.01) {
      // Trim proportionally from flexible wider columns while respecting minHeaderWidths
      let excess = widthSum - usableW;
      if (excess > 0) {
        const slack = resolvedWidths.map((w, idx) => Math.max(0, w - (minHeaderWidths[idx] || 14)));
        const totalSlack = slack.reduce((a, b) => a + b, 0);
        if (totalSlack > 0) {
          resolvedWidths = resolvedWidths.map((w, idx) =>
            Number((w - excess * (slack[idx] / totalSlack)).toFixed(2))
          );
        }
      } else {
        const scale = usableW / widthSum;
        resolvedWidths = resolvedWidths.map((w) => Number((w * scale).toFixed(2)));
      }
    }

    const columnStyles: Record<number, any> = {};
    resolvedWidths.forEach((w, idx) => {
      columnStyles[idx] = { cellWidth: w, overflow: 'linebreak' };
    });

    const formattedBody = body.map((row) =>
      row.map((cell, idx) =>
        wrapTextForPdfWidth(
          doc,
          String(cell ?? ''),
          Math.max(8, (resolvedWidths[idx] || 24) - 4.8),
          8,
          'normal'
        )
      )
    );

    autoTable(doc, {
      startY: curY,
      tableWidth: usableW,
      showHead: 'everyPage',
      head: [head],
      body: formattedBody,
      margin: { top: topStartY, bottom: 18, left: margin, right: margin },
      styles: {
        fontSize: 8,
        cellPadding: 2.0,
        overflow: 'linebreak',
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [91, 33, 182],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
    });
    curY = ((doc as any).lastAutoTable?.finalY || curY) + 5;
  };

  // =========================================================================
  // PAGE 1: COVER / TITLE PAGE
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 68, 'F');
  doc.setFillColor(124, 58, 237);
  doc.rect(0, 68, pageW, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(196, 181, 253);
  doc.text('TRACEIQ ARCHITECTURE & CHANGE INTELLIGENCE', margin, 22);

  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(report.metadata.systemName, usableW);
  doc.text(titleLines, margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  doc.text('Comprehensive Architecture, Risk, Execution & Evidence Report', margin, 56);

  curY = 86;
  renderTable(
    ['Report Attribute', 'Value'],
    [
      ['Project / System', report.metadata.systemName],
      ['Architecture Version', report.metadata.architectureVersion],
      ['Report Schema Version', report.metadata.reportSchemaVersion],
      ['Engine Identifier', report.metadata.engineVersion],
      ['Analysis Timestamp', report.metadata.analyzedAt],
      ['Report Generated At', report.metadata.generatedAt],
      ['Input Source Type', report.metadata.inputType.toUpperCase()],
      ['Analysis Scope / Status', `${report.metadata.analysisScope.toUpperCase()} — ${report.metadata.completionStatus}`],
      ['Modeled Structural Risk Score', `${report.executiveSummary.overallRiskScore} / 100 (${report.executiveSummary.overallRiskLevel})`],
      ['Evidence Completeness', `${Math.round(report.executiveSummary.evidenceCompleteness * 100)}%`],
    ],
    [60, usableW - 60]
  );

  curY += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const discLines = doc.splitTextToSize(report.methodology.staticAnalysisBoundary, usableW - 8);
  const boxH = Math.max(24, 15 + discLines.length * 4.0);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, curY, usableW, boxH, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Static Analysis Scope Disclosure', margin + 4, curY + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(discLines, margin + 4, curY + 13);

  // =========================================================================
  // PAGE 2: TABLE OF CONTENTS (Page numbers stamped dynamically after render)
  // =========================================================================
  doc.addPage();
  const tocPageNum = doc.getNumberOfPages();
  curY = topStartY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Table of Contents', margin, curY);
  curY += 8;

  const tocPlaceholderYBySection = new Map<number, number>();
  for (const sec of report.sections) {
    tocPlaceholderYBySection.set(sec.number, curY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(`${sec.number}. ${sec.title}`, margin, curY);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, curY + 2, pageW - margin, curY + 2);
    curY += 9.5;
  }

  // =========================================================================
  // SECTIONS 1..13
  // =========================================================================

  // Section 1 — Executive Summary
  addSectionHeading(1, 'Executive Summary', true);
  addParagraph(report.executiveSummary.plainLanguageSummary);
  addSubHeading('Most Important Findings');
  addBulletList(report.executiveSummary.topFindings);
  addSubHeading('Major Risks');
  addBulletList(report.executiveSummary.majorRisks);
  addSubHeading('Key Recommendations');
  addBulletList(report.executiveSummary.keyRecommendations);
  addSubHeading('Key Limitations');
  addBulletList(report.executiveSummary.limitations);

  // Section 2 — Project Profile and Analysis Scope
  addSectionHeading(2, 'Project Profile and Analysis Scope');
  renderTable(
    ['Profile Field', 'Observed Value'],
    [
      ['System Name', report.projectProfile.userProvidedMetadata[0] || report.metadata.systemName],
      ['Detected Languages', report.projectProfile.detectedLanguages.join(', ') || 'Not determinable'],
      ['Components Extracted', String(report.projectProfile.componentCount)],
      ['Total Relationships', String(report.projectProfile.relationshipCount)],
      ['Unique Dependency Pairs', String(report.projectProfile.dependencyPairsCount)],
      ['Files Inventoried', report.projectProfile.filesCount !== null ? String(report.projectProfile.filesCount) : 'N/A (blueprint/demo)'],
      ['Folders Inventoried', report.projectProfile.foldersCount !== null ? String(report.projectProfile.foldersCount) : 'N/A'],
    ],
    [55, usableW - 55]
  );
  addSubHeading('Detected vs. User-Provided Metadata & Scope');
  addBulletList([
    ...report.projectProfile.userProvidedMetadata.map((m) => `[User-Provided] ${m}`),
    ...report.projectProfile.detectedMetadata.map((m) => `[Detected] ${m}`),
    ...report.projectProfile.exclusionsAndScopeNotes,
  ]);

  // Section 3 — Analysis Methodology
  addSectionHeading(3, 'Analysis Methodology');
  renderTable(
    ['Pipeline Stage', 'Deterministic Role'],
    report.methodology.pipelineStages.map((s) => [s.stage, s.description]),
    [55, usableW - 55]
  );
  renderTable(
    ['Evidence State', 'Definition'],
    report.methodology.evidenceClassificationModel.map((e) => [e.state, e.definition]),
    [35, usableW - 35]
  );
  addParagraph(report.methodology.staticAnalysisBoundary, 9);

  // Section 4 — Architecture Overview
  addSectionHeading(4, 'Architecture Overview');
  addParagraph(report.architectureOverview.narrative);
  if (options?.diagram?.dataUrl) {
    const ratio = options.diagram.height / options.diagram.width;
    const drawW = usableW;
    const drawH = Math.min(115, drawW * ratio);
    ensureSpace(drawH + 10);
    doc.addImage(options.diagram.dataUrl, 'PNG', margin, curY, drawW, drawH);
    curY += drawH + 5;
  }
  addSubHeading('Architectural Boundaries & Observations');
  addBulletList([
    ...report.architectureOverview.architecturalBoundaries,
    ...report.architectureOverview.keyObservations,
  ]);

  // Section 5 — Component and Service Inventory
  addSectionHeading(5, 'Component and Service Inventory');
  if (report.components.length > 0) {
    renderTable(
      ['Component', 'Type', 'Technology', 'Source Location', 'Deg (In/Out)', 'Risk'],
      report.components.slice(0, 80).map((c) => [
        c.name,
        c.type,
        c.technology,
        c.lineRange ? `${c.sourceLocation}:${c.lineRange}` : c.sourceLocation,
        `${c.inDegree}/${c.outDegree}`,
        c.riskScore !== null ? `${c.riskScore} (${c.riskLevel})` : 'UNRATED',
      ]),
      [32, 22, 24, usableW - 126, 22, 26]
    );
  } else {
    addParagraph('No architectural components were detected in this model.');
  }

  // Section 6 — Dependency Relationship Analysis
  addSectionHeading(6, 'Dependency Relationship Analysis');
  addParagraph(
    `Total Edges: ${report.relationships.totalEdges} | Dependency Projection Edges: ${report.relationships.dependencyEdgesCount} | Unique Pairs (E_dir): ${report.relationships.uniqueDependencyPairsCount} | CONFIRMED: ${report.relationships.confirmedCount}, INFERRED: ${report.relationships.inferredCount}, UNRESOLVED: ${report.relationships.unresolvedCount}.`
  );
  if (report.relationships.importantChains.length > 0) {
    addSubHeading('Representative Dependency Chains');
    addBulletList(report.relationships.importantChains.map((c) => c.join(' -> ')));
  }
  if (report.relationships.rows.length > 0) {
    renderTable(
      ['Source', 'Type', 'Target', 'State', 'Evidence File & Lines'],
      report.relationships.rows.slice(0, 90).map((r) => [
        r.sourceName,
        r.type,
        r.targetName,
        r.classification,
        r.file ? `${r.file}${r.lineRange ? `:${r.lineRange}` : ''}` : 'Inferred / manifest',
      ]),
      [34, 26, 34, 24, usableW - 118]
    );
  }

  // Section 7 — Execution Flow Analysis
  addSectionHeading(7, 'Execution Flow Analysis');
  addParagraph(`${report.executionFlows.disclaimer}. Detected entry points: ${report.executionFlows.entryPointsCount}.`);
  if (report.executionFlows.paths.length > 0) {
    for (const ep of report.executionFlows.paths.slice(0, 6)) {
      addSubHeading(`${ep.entryPointName} (${ep.completionStatus}, ${ep.confirmedCount} confirmed / ${ep.inferredCount} inferred / ${ep.unresolvedCount} unresolved)`);
      renderTable(
        ['#', 'Component', 'Operation', 'Classification', 'Source Location'],
        ep.steps.slice(0, 20).map((st) => [
          st.order,
          st.componentName,
          st.operationType,
          st.relationshipState,
          st.sourceFile ? `${st.sourceFile}${st.lineRange ? `:${st.lineRange}` : ''}` : 'Not recorded',
        ]),
        [12, 42, 34, 28, usableW - 116]
      );
    }
  } else {
    addParagraph('No static execution entry points were detected.');
  }

  // Section 8 — Structural Metrics and Complexity
  addSectionHeading(8, 'Structural Metrics and Complexity');
  renderTable(
    ['Metric', 'Value', 'What It Measures & Why It Matters'],
    report.metrics.items.map((m) => [
      m.label,
      m.unit ? `${m.value} ${m.unit}` : String(m.value),
      `${m.measures} ${m.whyItMatters}`,
    ]),
    [48, 28, usableW - 76]
  );

  // Section 9 — Risk Assessment
  addSectionHeading(9, 'Risk Assessment');
  addParagraph(
    `Modeled 7-Dimension Structural Risk Score: ${report.riskAssessment.overallScore}/100 (${report.riskAssessment.riskLevel}) | Evidence Completeness: ${Math.round(report.riskAssessment.evidenceCompleteness * 100)}%.`
  );
  renderTable(
    ['Dimension', 'Weight', 'Normalized', 'Weighted', 'Severity'],
    report.riskAssessment.dimensions.map((d) => [
      d.label,
      `${d.weight}%`,
      d.normalized_score.toFixed(1),
      d.weighted_score.toFixed(1),
      d.severity,
    ]),
    [52, 20, 26, 24, usableW - 122]
  );
  if (report.riskAssessment.findings.length > 0) {
    renderTable(
      ['Severity', 'Finding', 'Component', 'Explanation'],
      report.riskAssessment.findings.slice(0, 25).map((f) => [
        f.severity,
        f.title,
        f.componentName,
        f.explanation,
      ]),
      [22, 42, 32, usableW - 96]
    );
  }

  // Section 10 — Critical Components and Single Points of Failure
  addSectionHeading(10, 'Critical Components and Single Points of Failure');
  addParagraph(`Detected Single Points of Failure (SPOFs): ${report.criticalComponents.spofCount}.`);
  if (report.criticalComponents.rankedRows.length > 0) {
    renderTable(
      ['Rank', 'Component', 'SPOF', 'Risk', 'Callers / Blast', 'Consequence / Basis'],
      report.criticalComponents.rankedRows.map((c) => [
        `#${c.rank}`,
        `${c.componentName} (${c.type})`,
        c.isSpof ? 'YES' : 'No',
        `${c.riskScore} (${c.riskLevel})`,
        `${c.distinctCallers} / ${c.blastRadiusCount}`,
        c.failureConsequence,
      ]),
      [15, 38, 18, 26, 26, usableW - 123]
    );
  } else {
    addParagraph('No critical components or SPOFs identified.');
  }

  // Section 11 — Blast Radius and Impact Analysis
  addSectionHeading(11, 'Blast Radius and Impact Analysis');
  if (report.blastRadius.available) {
    addParagraph(
      `Focus Component: ${report.blastRadius.selectedComponentName} (${report.blastRadius.selectedComponentType}, Risk ${report.blastRadius.riskScore}/100 ${report.blastRadius.riskLevel}). Direct Dependents: ${report.blastRadius.directDependents.length}. Transitive Dependents: ${report.blastRadius.transitiveDependents.length}. Downstream Dependencies: ${report.blastRadius.downstreamDependencies.length}.`
    );
    addBulletList([
      `Direct Callers: ${report.blastRadius.directDependents.map((d) => d.name).join(', ') || 'None'}`,
      `Transitive Impacted Services: ${report.blastRadius.transitiveDependents.map((d) => d.name).join(', ') || 'None'}`,
      ...report.blastRadius.scopeAndLimitations,
    ]);
  } else {
    addParagraph('Blast radius data is unavailable for an empty component graph.');
  }

  // Section 12 — Change Simulation and Recommendations
  addSectionHeading(12, 'Change Simulation and Recommendations');
  addParagraph(
    report.simulationAndRecommendations.available
      ? `${report.simulationAndRecommendations.scenarioTitle} | Baseline Risk: ${report.simulationAndRecommendations.baselineRiskScore} -> Projected Risk: ${report.simulationAndRecommendations.projectedRiskScore} (Delta ${report.simulationAndRecommendations.riskDelta >= 0 ? '+' : ''}${report.simulationAndRecommendations.riskDelta}).`
      : report.simulationAndRecommendations.disclaimer
  );
  addParagraph(report.simulationAndRecommendations.disclaimer, 8.5);
  if (report.simulationAndRecommendations.recommendations.length > 0) {
    renderTable(
      ['Recommendation', 'Evidence-Backed Rationale'],
      report.simulationAndRecommendations.recommendations.slice(0, 12).map((r) => [
        r.title,
        `${r.rationale}${r.traceableFinding ? ` (${r.traceableFinding})` : ''}`,
      ]),
      [58, usableW - 58]
    );
  }

  // Section 13 — Evidence, Limitations, and Conclusion (+ Historical Comparison if applicable)
  addSectionHeading(13, 'Evidence, Limitations, and Conclusion');
  addParagraph(report.evidenceAndLimitations.conclusion);
  addSubHeading('Analysis Limitations & Known Blind Spots');
  addBulletList([
    ...report.evidenceAndLimitations.limitations,
    ...report.evidenceAndLimitations.knownBlindSpots,
  ]);
  if (report.evidenceAndLimitations.sourceCitations.length > 0) {
    renderTable(
      ['Subject', 'Class', 'Source File & Lines', 'Method'],
      report.evidenceAndLimitations.sourceCitations.slice(0, 60).map((ev) => [
        ev.subject,
        ev.classification,
        ev.lineRange ? `${ev.file}:${ev.lineRange}` : ev.file,
        ev.method,
      ]),
      [48, 22, 66, usableW - 136]
    );
  }

  // =========================================================================
  // POST-PASS: STAMP TOC PAGE NUMBERS + RUNNING HEADERS & FOOTERS
  // =========================================================================
  const totalPages = doc.getNumberOfPages();

  // Fill exact page numbers into Page 2 TOC
  doc.setPage(tocPageNum);
  for (const rec of tocRecords) {
    const y = tocPlaceholderYBySection.get(rec.number);
    if (y !== undefined) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(91, 33, 182);
      doc.text(`Page ${rec.page}`, pageW - margin, y, { align: 'right' });
    }
  }

  // Running headers and footers on pages 2..N
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${report.metadata.systemName} — TRACEIQ Architecture Report`, margin, headerY);
    doc.text(report.metadata.reportSchemaVersion, pageW - margin, headerY, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, headerY + 2, pageW - margin, headerY + 2);

    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.text('Static Source & Structural Architecture Analysis', margin, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, { align: 'right' });
  }

  const arrayBuffer = doc.output('arraybuffer');
  const uint8Array = new Uint8Array(arrayBuffer);
  const blob = typeof Blob !== 'undefined' ? new Blob([uint8Array], { type: 'application/pdf' }) : null;
  const filename = `traceiq_report_${safeSlug(report.metadata.systemName)}_v${safeSlug(report.metadata.architectureVersion)}.pdf`;

  return {
    uint8Array,
    blob,
    filename,
    pageCount: totalPages,
    tocEntries: tocRecords.map((r) => ({ number: r.number, title: r.title, page: r.page })),
  };
}
