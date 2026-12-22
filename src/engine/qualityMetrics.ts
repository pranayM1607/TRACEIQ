import type { ArchitectureEntity, ArchitectureRelationship } from '../types/architecture';

export interface GroundTruthEntity {
  id: string;
  name: string;
  type: string;
}

export interface GroundTruthRelationship {
  source: string;
  target: string;
  type: string;
}

export interface MetricScore {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number; // 0.0 to 1.0 (or percentage 0 to 100)
  recall: number; // 0.0 to 1.0 (or percentage 0 to 100)
  f1: number; // 0.0 to 1.0 (or percentage 0 to 100)
  precisionPercent: string;
  recallPercent: string;
  f1Percent: string;
  matchedItems: string[];
  falsePositiveItems: string[];
  falseNegativeItems: string[];
}

export interface ArchitectureQualityReport {
  fixtureName: string;
  entities: MetricScore;
  relationships: MetricScore;
  unresolvedRelationshipsCount: number;
  coverageByRelationshipType: Record<string, { expected: number; detected: number; tp: number }>;
}

function sanitizeKey(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '-');
}

/**
 * Calculates Precision, Recall, and F1 score with explicit zero-denominator handling.
 */
export function calculateMetricScore(
  expectedSet: Set<string>,
  detectedSet: Set<string>
): MetricScore {
  const matchedItems: string[] = [];
  const falsePositiveItems: string[] = [];
  const falseNegativeItems: string[] = [];

  for (const item of detectedSet) {
    if (expectedSet.has(item)) {
      matchedItems.push(item);
    } else {
      falsePositiveItems.push(item);
    }
  }

  for (const item of expectedSet) {
    if (!detectedSet.has(item)) {
      falseNegativeItems.push(item);
    }
  }

  const tp = matchedItems.length;
  const fp = falsePositiveItems.length;
  const fn = falseNegativeItems.length;

  // Zero denominator protection
  let precision = 0;
  if (tp + fp > 0) {
    precision = tp / (tp + fp);
  } else if (expectedSet.size === 0 && detectedSet.size === 0) {
    precision = 1.0;
  }

  let recall = 0;
  if (tp + fn > 0) {
    recall = tp / (tp + fn);
  } else if (expectedSet.size === 0) {
    recall = 1.0;
  }

  let f1 = 0;
  if (precision + recall > 0) {
    f1 = (2 * precision * recall) / (precision + recall);
  } else if (expectedSet.size === 0 && detectedSet.size === 0) {
    f1 = 1.0;
  }

  return {
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    precision,
    recall,
    f1,
    precisionPercent: (precision * 100).toFixed(1) + '%',
    recallPercent: (recall * 100).toFixed(1) + '%',
    f1Percent: (f1 * 100).toFixed(1) + '%',
    matchedItems,
    falsePositiveItems,
    falseNegativeItems,
  };
}

/**
 * Computes an ArchitectureQualityReport evaluating detected entities and relationships
 * against independently verified ground truth references.
 */
export function evaluateArchitectureAccuracy(
  fixtureName: string,
  expectedEntities: GroundTruthEntity[],
  expectedRelationships: GroundTruthRelationship[],
  detectedEntities: ArchitectureEntity[],
  detectedRelationships: ArchitectureRelationship[]
): ArchitectureQualityReport {
  // Normalize entity keys: id:type
  const expectedEntityKeys = new Set(
    expectedEntities.map((e) => `${sanitizeKey(e.id)}:${e.type.toUpperCase()}`)
  );
  const detectedEntityKeys = new Set(
    detectedEntities.map((e) => `${sanitizeKey(e.id)}:${e.type.toUpperCase()}`)
  );

  const entityScore = calculateMetricScore(expectedEntityKeys, detectedEntityKeys);

  // Normalize relationship keys: source->target:type
  const expectedRelKeys = new Set(
    expectedRelationships.map(
      (r) => `${sanitizeKey(r.source)}->${sanitizeKey(r.target)}:${r.type.toUpperCase()}`
    )
  );
  const detectedRelKeys = new Set(
    detectedRelationships.map(
      (r) => `${sanitizeKey(r.source)}->${sanitizeKey(r.target)}:${r.type.toUpperCase()}`
    )
  );

  const relScore = calculateMetricScore(expectedRelKeys, detectedRelKeys);

  // Coverage by relationship type
  const coverageByRelationshipType: Record<string, { expected: number; detected: number; tp: number }> = {};
  for (const er of expectedRelationships) {
    const t = er.type.toUpperCase();
    if (!coverageByRelationshipType[t]) coverageByRelationshipType[t] = { expected: 0, detected: 0, tp: 0 };
    coverageByRelationshipType[t].expected++;
  }
  for (const dr of detectedRelationships) {
    const t = dr.type.toUpperCase();
    if (!coverageByRelationshipType[t]) coverageByRelationshipType[t] = { expected: 0, detected: 0, tp: 0 };
    coverageByRelationshipType[t].detected++;
    const key = `${sanitizeKey(dr.source)}->${sanitizeKey(dr.target)}:${t}`;
    if (expectedRelKeys.has(key)) {
      coverageByRelationshipType[t].tp++;
    }
  }

  const unresolvedCount = detectedRelationships.filter(
    (r) => r.resolutionStatus === 'UNRESOLVED' || r.resolutionStatus === 'AMBIGUOUS'
  ).length;

  return {
    fixtureName,
    entities: entityScore,
    relationships: relScore,
    unresolvedRelationshipsCount: unresolvedCount,
    coverageByRelationshipType,
  };
}
