import type { TraceIQReportDocument } from './reportTypes';
import type { RenderedDiagramPng } from './diagramRenderer';

export interface DocxExportResult {
  uint8Array: Uint8Array;
  blob: Blob | null;
  filename: string;
}

function makeWordWrappable(text: string): string {
  // Insert soft wrap opportunities only after path separators inside long unspaced tokens (> 28 chars) so filenames stay intact
  return String(text ?? '').replace(/\S{29,}/g, (tok) =>
    tok.replace(/([/\\])/g, '$1\u200B')
  );
}

function safeSlug(text: string): string {
  return (text || 'traceiq')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'traceiq';
}

export async function generateReportDocx(
  report: TraceIQReportDocument,
  options?: {
    diagram?: RenderedDiagramPng | null;
  }
): Promise<DocxExportResult> {
  const docx = await import('docx');
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    HeadingLevel,
    ImageRun,
    Packer,
    PageBreak,
    PageNumber,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableOfContents,
    TableRow,
    TextRun,
    WidthType,
  } = docx;

  const makeHeading = (text: string, level: typeof HeadingLevel.HEADING_1 | typeof HeadingLevel.HEADING_2) =>
    new Paragraph({
      text,
      heading: level,
      keepNext: true,
      spacing: { before: 280, after: 120 },
    });

  const makePara = (text: string, boldPrefix?: string) =>
    new Paragraph({
      spacing: { after: 110 },
      children: [
        ...(boldPrefix
          ? [new TextRun({ text: boldPrefix, bold: true, size: 21, color: '0F172A' })]
          : []),
        new TextRun({ text, size: 21, color: '1E293B' }),
      ],
    });

  const makeBullet = (text: string) =>
    new Paragraph({
      text,
      bullet: { level: 0 },
      spacing: { after: 70 },
    });

  const cellBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  const makeTable = (headers: string[], rows: Array<Array<string | number>>) => {
    const colCount = Math.max(1, headers.length);
    const pctWidth = Math.floor(100 / colCount);
    const headerRow = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: headers.map(
        (h) =>
          new TableCell({
            width: { size: pctWidth, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: '5B21B6' },
            borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
            children: [
              new Paragraph({
                spacing: { before: 60, after: 60 },
                children: [new TextRun({ text: h, bold: true, size: 18, color: 'FFFFFF' })],
              }),
            ],
          })
      ),
    });

    const dataRows = rows.map(
      (r, idx) =>
        new TableRow({
          cantSplit: true,
          children: r.map(
            (val) =>
              new TableCell({
                width: { size: pctWidth, type: WidthType.PERCENTAGE },
                shading:
                  idx % 2 === 1
                    ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' }
                    : undefined,
                borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
                children: [
                  new Paragraph({
                    spacing: { before: 50, after: 50 },
                    children: [new TextRun({ text: makeWordWrappable(String(val ?? '')), size: 18, color: '1E293B' })],
                  }),
                ],
              })
          ),
        })
    );

    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [headerRow, ...dataRows],
    });
  };

  const children: any[] = [];

  // Cover & Metadata Block
  children.push(
    new Paragraph({
      spacing: { before: 400, after: 120 },
      children: [
        new TextRun({
          text: 'TRACEIQ ARCHITECTURE & CHANGE INTELLIGENCE',
          bold: true,
          size: 20,
          color: '6D28D9',
        }),
      ],
    }),
    new Paragraph({
      text: report.metadata.systemName,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
    makePara('Comprehensive Architecture, Risk, Execution & Evidence Report'),
    makeTable(
      ['Report Metadata', 'Value'],
      [
        ['Project / System', report.metadata.systemName],
        ['Architecture Version', report.metadata.architectureVersion],
        ['Schema Version', report.metadata.reportSchemaVersion],
        ['Engine Identifier', report.metadata.engineVersion],
        ['Analysis Date', report.metadata.analyzedAt],
        ['Generated At', report.metadata.generatedAt],
        ['Input Type / Scope', `${report.metadata.inputType.toUpperCase()} / ${report.metadata.analysisScope.toUpperCase()}`],
        ['Modeled Risk Score', `${report.executiveSummary.overallRiskScore} / 100 (${report.executiveSummary.overallRiskLevel})`],
      ]
    ),
    makePara(report.methodology.staticAnalysisBoundary, 'Static Analysis Boundary: '),
    new Paragraph({ children: [new PageBreak()] })
  );

  // Table of Contents & Section Directory
  children.push(
    makeHeading('Table of Contents', HeadingLevel.HEADING_1),
    new TableOfContents('Report Contents', {
      hyperlink: true,
      headingStyleRange: '1-2',
    }),
    makeTable(
      ['#', 'Section Title', 'Status', 'Summary'],
      report.sections.map((s) => [s.number, s.title, s.status.toUpperCase(), s.summary])
    ),
    new Paragraph({ children: [new PageBreak()] })
  );

  // 1. Executive Summary
  children.push(
    makeHeading('1. Executive Summary', HeadingLevel.HEADING_1),
    makePara(report.executiveSummary.plainLanguageSummary),
    makeHeading('Most Important Findings', HeadingLevel.HEADING_2),
    ...report.executiveSummary.topFindings.map((f) => makeBullet(f)),
    makeHeading('Major Risks', HeadingLevel.HEADING_2),
    ...report.executiveSummary.majorRisks.map((r) => makeBullet(r)),
    makeHeading('Key Recommendations', HeadingLevel.HEADING_2),
    ...report.executiveSummary.keyRecommendations.map((r) => makeBullet(r)),
    makeHeading('Analysis Limitations', HeadingLevel.HEADING_2),
    ...report.executiveSummary.limitations.map((l) => makeBullet(l))
  );

  // 2. Project Profile and Analysis Scope
  children.push(
    makeHeading('2. Project Profile and Analysis Scope', HeadingLevel.HEADING_1),
    makeTable(
      ['Attribute', 'Value'],
      [
        ['Detected Languages', report.projectProfile.detectedLanguages.join(', ') || 'Not determinable'],
        ['Files Inventoried', report.projectProfile.filesCount !== null ? String(report.projectProfile.filesCount) : 'N/A'],
        ['Folders Inventoried', report.projectProfile.foldersCount !== null ? String(report.projectProfile.foldersCount) : 'N/A'],
        ['Components', String(report.projectProfile.componentCount)],
        ['Relationships', String(report.projectProfile.relationshipCount)],
        ['Unique Dependency Pairs', String(report.projectProfile.dependencyPairsCount)],
      ]
    ),
    ...report.projectProfile.userProvidedMetadata.map((m) => makeBullet(`[User-Provided] ${m}`)),
    ...report.projectProfile.detectedMetadata.map((m) => makeBullet(`[Detected] ${m}`)),
    ...report.projectProfile.exclusionsAndScopeNotes.map((n) => makeBullet(n))
  );

  // 3. Analysis Methodology
  children.push(
    makeHeading('3. Analysis Methodology', HeadingLevel.HEADING_1),
    makeTable(
      ['Pipeline Stage', 'Description'],
      report.methodology.pipelineStages.map((s) => [s.stage, s.description])
    ),
    makeTable(
      ['Evidence Classification', 'Meaning'],
      report.methodology.evidenceClassificationModel.map((e) => [e.state, e.definition])
    ),
    makePara(report.methodology.staticAnalysisBoundary)
  );

  // 4. Architecture Overview
  children.push(
    makeHeading('4. Architecture Overview', HeadingLevel.HEADING_1),
    makePara(report.architectureOverview.narrative)
  );
  if (options?.diagram?.uint8Array) {
    const ratio = options.diagram.height / options.diagram.width;
    const widthPx = 560;
    const heightPx = Math.round(widthPx * ratio);
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 120 },
        children: [
          new ImageRun({
            data: options.diagram.uint8Array,
            transformation: { width: widthPx, height: heightPx },
            type: 'png',
          }),
        ],
      })
    );
  }
  children.push(
    ...report.architectureOverview.architecturalBoundaries.map((b) => makeBullet(b)),
    ...report.architectureOverview.keyObservations.map((o) => makeBullet(o))
  );

  // 5. Component and Service Inventory
  children.push(makeHeading('5. Component and Service Inventory', HeadingLevel.HEADING_1));
  if (report.components.length > 0) {
    children.push(
      makeTable(
        ['Name', 'Type', 'Technology', 'Source Location', 'In/Out', 'Risk'],
        report.components.slice(0, 100).map((c) => [
          c.name,
          c.type,
          c.technology,
          c.lineRange ? `${c.sourceLocation}:${c.lineRange}` : c.sourceLocation,
          `${c.inDegree}/${c.outDegree}`,
          c.riskScore !== null ? `${c.riskScore} (${c.riskLevel})` : 'UNRATED',
        ])
      )
    );
  } else {
    children.push(makePara('No architectural components present in active model.'));
  }

  // 6. Dependency Relationship Analysis
  children.push(
    makeHeading('6. Dependency Relationship Analysis', HeadingLevel.HEADING_1),
    makePara(
      `Total Edges: ${report.relationships.totalEdges} | Dependency Projection Edges: ${report.relationships.dependencyEdgesCount} | Unique Pairs: ${report.relationships.uniqueDependencyPairsCount} | CONFIRMED: ${report.relationships.confirmedCount}, INFERRED: ${report.relationships.inferredCount}, UNRESOLVED: ${report.relationships.unresolvedCount}.`
    )
  );
  if (report.relationships.rows.length > 0) {
    children.push(
      makeTable(
        ['Source', 'Type', 'Target', 'Classification', 'File & Lines'],
        report.relationships.rows.slice(0, 120).map((r) => [
          r.sourceName,
          r.type,
          r.targetName,
          r.classification,
          r.file ? `${r.file}${r.lineRange ? `:${r.lineRange}` : ''}` : 'Inferred / manifest',
        ])
      )
    );
  }

  // 7. Execution Flow Analysis
  children.push(
    makeHeading('7. Execution Flow Analysis', HeadingLevel.HEADING_1),
    makePara(`${report.executionFlows.disclaimer}. Entry points detected: ${report.executionFlows.entryPointsCount}.`)
  );
  if (report.executionFlows.paths.length > 0) {
    for (const ep of report.executionFlows.paths.slice(0, 6)) {
      children.push(
        makeHeading(`${ep.entryPointName} (${ep.completionStatus})`, HeadingLevel.HEADING_2),
        makeTable(
          ['Step', 'Component', 'Operation', 'Classification', 'Source'],
          ep.steps.slice(0, 20).map((st) => [
            st.order,
            st.componentName,
            st.operationType,
            st.relationshipState,
            st.sourceFile ? `${st.sourceFile}${st.lineRange ? `:${st.lineRange}` : ''}` : 'Not recorded',
          ])
        )
      );
    }
  } else {
    children.push(makePara('No static execution entry points reconstructed.'));
  }

  // 8. Structural Metrics and Complexity
  children.push(
    makeHeading('8. Structural Metrics and Complexity', HeadingLevel.HEADING_1),
    makeTable(
      ['Metric', 'Value', 'Measures', 'Why It Matters'],
      report.metrics.items.map((m) => [
        m.label,
        m.unit ? `${m.value} ${m.unit}` : String(m.value),
        m.measures,
        m.whyItMatters,
      ])
    )
  );

  // 9. Risk Assessment
  children.push(
    makeHeading('9. Risk Assessment', HeadingLevel.HEADING_1),
    makePara(
      `Overall Structural Risk Score: ${report.riskAssessment.overallScore}/100 (${report.riskAssessment.riskLevel}) | Evidence Completeness: ${Math.round(report.riskAssessment.evidenceCompleteness * 100)}%.`
    ),
    makeTable(
      ['Dimension', 'Weight', 'Normalized', 'Weighted', 'Severity'],
      report.riskAssessment.dimensions.map((d) => [
        d.label,
        `${d.weight}%`,
        d.normalized_score.toFixed(1),
        d.weighted_score.toFixed(1),
        d.severity,
      ])
    )
  );
  if (report.riskAssessment.findings.length > 0) {
    children.push(
      makeTable(
        ['Severity', 'Finding', 'Component', 'Explanation & Consequence'],
        report.riskAssessment.findings.map((f) => [
          f.severity,
          f.title,
          f.componentName,
          `${f.explanation} ${f.consequence}`,
        ])
      )
    );
  }

  // 10. Critical Components and Single Points of Failure
  children.push(
    makeHeading('10. Critical Components and Single Points of Failure', HeadingLevel.HEADING_1),
    makePara(`Identified SPOFs: ${report.criticalComponents.spofCount}.`)
  );
  if (report.criticalComponents.rankedRows.length > 0) {
    children.push(
      makeTable(
        ['Rank', 'Component', 'SPOF', 'Risk', 'Callers / Blast', 'Failure Consequence'],
        report.criticalComponents.rankedRows.map((c) => [
          `#${c.rank}`,
          `${c.componentName} (${c.type})`,
          c.isSpof ? 'YES' : 'No',
          `${c.riskScore} (${c.riskLevel})`,
          `${c.distinctCallers} / ${c.blastRadiusCount}`,
          c.failureConsequence,
        ])
      )
    );
  }

  // 11. Blast Radius and Impact Analysis
  children.push(makeHeading('11. Blast Radius and Impact Analysis', HeadingLevel.HEADING_1));
  if (report.blastRadius.available) {
    children.push(
      makePara(
        `Target Component: ${report.blastRadius.selectedComponentName} (${report.blastRadius.selectedComponentType}). Direct Callers: ${report.blastRadius.directDependents.length}. Total Transitive Dependents: ${report.blastRadius.transitiveDependents.length}. Downstream Dependencies: ${report.blastRadius.downstreamDependencies.length}.`
      ),
      ...report.blastRadius.scopeAndLimitations.map((s) => makeBullet(s))
    );
  } else {
    children.push(makePara('Blast radius analysis unavailable for empty topology.'));
  }

  // 12. Change Simulation and Recommendations
  children.push(
    makeHeading('12. Change Simulation and Recommendations', HeadingLevel.HEADING_1),
    makePara(
      report.simulationAndRecommendations.available
        ? `${report.simulationAndRecommendations.scenarioTitle} (Baseline ${report.simulationAndRecommendations.baselineRiskScore} -> Projected ${report.simulationAndRecommendations.projectedRiskScore})`
        : report.simulationAndRecommendations.disclaimer
    ),
    makePara(report.simulationAndRecommendations.disclaimer)
  );
  if (report.simulationAndRecommendations.recommendations.length > 0) {
    children.push(
      makeTable(
        ['Recommendation', 'Evidence-Backed Rationale'],
        report.simulationAndRecommendations.recommendations.map((r) => [
          r.title,
          `${r.rationale}${r.traceableFinding ? ` (${r.traceableFinding})` : ''}`,
        ])
      )
    );
  }

  // 13. Evidence, Limitations, and Conclusion (+ Historical Comparison)
  children.push(
    makeHeading('13. Evidence, Limitations, and Conclusion', HeadingLevel.HEADING_1),
    makePara(report.evidenceAndLimitations.conclusion),
    ...report.evidenceAndLimitations.limitations.map((l) => makeBullet(l)),
    ...report.evidenceAndLimitations.knownBlindSpots.map((b) => makeBullet(b))
  );
  if (report.evidenceAndLimitations.sourceCitations.length > 0) {
    children.push(
      makeTable(
        ['Subject', 'Classification', 'Source File & Lines', 'Extraction Method'],
        report.evidenceAndLimitations.sourceCitations.slice(0, 80).map((ev) => [
          ev.subject,
          ev.classification,
          ev.lineRange ? `${ev.file}:${ev.lineRange}` : ev.file,
          ev.method,
        ])
      )
    );
  }

  const document = new Document({
    creator: 'TRACEIQ Architecture Intelligence',
    title: report.metadata.reportTitle,
    description: `TRACEIQ report (${report.metadata.reportSchemaVersion}) for ${report.metadata.systemName}`,
    features: {
      updateFields: true,
    },
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${report.metadata.systemName} — TRACEIQ Architecture Report (${report.metadata.reportSchemaVersion})`,
                    size: 16,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: 'TRACEIQ Static Analysis Report • Page ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                  new TextRun({ text: ' of ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const uint8Array = await Packer.pack(document, 'uint8array');
  const copyBytes = new Uint8Array(uint8Array);
  const blob =
    typeof Blob !== 'undefined'
      ? new Blob([copyBytes], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      : null;
  const filename = `traceiq_report_${safeSlug(report.metadata.systemName)}_v${safeSlug(report.metadata.architectureVersion)}.docx`;

  return {
    uint8Array,
    blob,
    filename,
  };
}
