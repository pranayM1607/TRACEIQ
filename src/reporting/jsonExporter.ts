import {
  TRACEIQ_REPORT_SCHEMA_VERSION,
  type TraceIQReportDocument,
} from './reportTypes';

export interface JsonValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Serializes a normalized 13-section TraceIQReportDocument to formatted JSON.
 */
export function exportReportToJsonString(report: TraceIQReportDocument): string {
  return JSON.stringify(report, null, 2);
}

/**
 * Validates that an exported JSON string conforms cleanly to the canonical versioned
 * TraceIQ report schema (`traceiq-report-v1.0`) with all 13 sections present.
 */
export function validateExportedReportJson(jsonString: string): JsonValidationResult {
  const errors: string[] = [];
  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err: any) {
    return { valid: false, errors: [`Invalid JSON syntax: ${err?.message || 'parse error'}`] };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, errors: ['Report root must be a JSON object'] };
  }

  if (parsed.reportSchemaVersion !== TRACEIQ_REPORT_SCHEMA_VERSION) {
    errors.push(
      `Invalid or missing reportSchemaVersion: expected "${TRACEIQ_REPORT_SCHEMA_VERSION}", got "${String(parsed.reportSchemaVersion)}"`
    );
  }

  const requiredKeys: Array<keyof TraceIQReportDocument> = [
    'metadata',
    'sections',
    'executiveSummary',
    'projectProfile',
    'methodology',
    'architectureOverview',
    'components',
    'relationships',
    'executionFlows',
    'metrics',
    'riskAssessment',
    'criticalComponents',
    'blastRadius',
    'simulationAndRecommendations',
    'evidenceAndLimitations',
    'comparison',
  ];

  for (const key of requiredKeys) {
    if (!(key in parsed) || parsed[key] === null || parsed[key] === undefined) {
      errors.push(`Missing required report section/key: "${key}"`);
    }
  }

  if (!Array.isArray(parsed.sections) || parsed.sections.length !== 13) {
    errors.push(
      `Expected exactly 13 sections in report.sections, found ${Array.isArray(parsed.sections) ? parsed.sections.length : 'non-array'}`
    );
  } else {
    for (let i = 0; i < 13; i++) {
      if (parsed.sections[i]?.number !== i + 1) {
        errors.push(`Section index ${i} expected number ${i + 1}, got ${parsed.sections[i]?.number}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
