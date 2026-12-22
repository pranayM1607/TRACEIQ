import fs from 'fs';
import path from 'path';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import type { ArchitectureEntity, ArchitectureRelationship } from '../src/types/architecture';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { analyzeJavaMavenCodebase } from '../src/engine/javaMavenAnalyzer';
import { analyzePythonCodebase } from '../src/engine/pythonAnalyzer';
import { analyzeTypeScriptCodebase } from '../src/engine/typescriptAnalyzer';
import { classifyComponent } from '../src/engine/componentClassifier';
import { canonicalApiEndpointId } from '../src/engine/entityIdentity';

interface GroundTruthComponent {
  id: string;
  name: string;
  type: string;
}

interface GroundTruthRelationship {
  source: string;
  target: string;
  type: string;
}

interface GroundTruth {
  repository: string;
  language: string;
  framework: string;
  archive: string;
  components: GroundTruthComponent[];
  relationships: GroundTruthRelationship[];
}

export interface IrConfusionMetrics {
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface GranularityBreakdown {
  groundTruthGranularityTier: string;
  extractedTotal: number;
  byCategory: Record<string, number>;
  matchedStrictCount: number;
  matchedAliasAwareCount: number;
  unmatchedTotal: number;
  unmatchedByCategory: Record<string, number>;
  fineGrainedExtrasCount: number;
  residualUngroundedCount: number;
  residualUngroundedIds: string[];
  notes: string;
}

export interface DirectionMetrics {
  forwardMatched: number;
  reversedOnlyMatched: number;
  evaluablePairs: number;
  directionAccuracy: number | null;
  unmatchedMissingBoth: number;
}

export interface TypeMetrics {
  matchedForwardPairs: number;
  exactTypeMatched: number;
  typeMismatchCount: number;
  typeAccuracy: number | null;
  mismatches: Array<{
    source: string;
    target: string;
    expectedType: string;
    extractedTypes: string[];
  }>;
}

export interface EvidenceLocalizationSummary {
  totalExtractedRelationships: number;
  withSourceEvidence: number;
  fileExistsInArchiveCount: number;
  fileExistsInArchiveRate: number;
  positiveSourceLineCount: number;
  manifestOrDatasetWithoutLineCount: number;
  sourceCodeMissingLineCount: number;
  nonEmptySnippetCount: number;
  nonEmptyMethodCount: number;
  groundTruthEvidenceReferenceAvailable: boolean;
  groundTruthEvidenceComparisonStatus: string;
}

export interface ConfidenceCalibrationSummary {
  measurable: boolean;
  status: string;
  observedDistribution: Record<string, number>;
  rationale: string;
}

export interface RepositoryEvaluationResult {
  repository: string;
  archive: string;
  granularityTier: string;
  strictEntityMatching: IrConfusionMetrics;
  aliasAwareEntityMatching: IrConfusionMetrics;
  granularityBreakdown: GranularityBreakdown;
  relationshipPairEvaluation: {
    strict: IrConfusionMetrics;
    aliasAware: IrConfusionMetrics;
    uniqueExtractedPairsCount: number;
    rawExtractedRelationshipsCount: number;
    groundTruthPairsCount: number;
    aliasAwareExtrasTouchingFineGrainedEntitiesCount: number;
    aliasAwareCoarseCorePairPrecision: number | null;
  };
  exactTypedRelationshipEvaluation: {
    strict: IrConfusionMetrics;
    aliasAware: IrConfusionMetrics;
    uniqueExtractedTypedTriplesCount: number;
    groundTruthTypedTriplesCount: number;
  };
  directionEvaluation: DirectionMetrics;
  typeEvaluation: TypeMetrics;
  evidenceLocalization: EvidenceLocalizationSummary;
  confidenceCalibration: ConfidenceCalibrationSummary;
  details: {
    strictMissedGtEntities: string[];
    aliasAwareMissedGtEntities: string[];
    aliasMatchedEntities: Array<{ gtId: string; extractedId: string; rule: string }>;
    aliasAwareMissedGtRelationships: string[];
    aliasAwareExtraPairsSample: string[];
  };
  durationMs: number;
}

interface NegativeTestResult {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  expected: string;
  actual: string;
  durationMs: number;
}

interface SelfTestResult {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

interface RepoGroundTruthProfile {
  granularityTier: string;
  fineGrainedOmittedCategories: Set<string>;
  treatUnmatchedServicesAsCoarseExtras?: boolean;
  explicitAliases: Record<string, string[]>;
  notes: string;
}

const DEFAULT_GT_PROFILE: RepoGroundTruthProfile = {
  granularityTier: 'CLASS_AND_COMPONENT',
  fineGrainedOmittedCategories: new Set<string>(),
  explicitAliases: {},
  notes: 'Ground truth enumerates architectural components and endpoints directly.',
};

const GROUND_TRUTH_PROFILES: Record<string, RepoGroundTruthProfile> = {
  CurdJavaDemo: {
    granularityTier: 'CLASS_AND_ROUTE',
    fineGrainedOmittedCategories: new Set<string>(),
    explicitAliases: {},
    notes:
      'Ground truth includes controller/service/repository/entity/application classes, datastore, and 7 Spring MVC REST endpoints; extra AST relationships arise from Phase 1.2 separation of USES/REFERENCES_TYPE from CALLS.',
  },
  'AI-Customer-Feedback-Analyzer': {
    granularityTier: 'MODULE_AND_BOUNDARY',
    fineGrainedOmittedCategories: new Set<string>(),
    explicitAliases: {},
    notes:
      'Ground truth lists 3 macro components (Streamlit App, Gemini API, CSV dataset). Analyzer also extracts app-service as a separate Python service node and classifies the Gemini SDK invocation as CALLS rather than CONNECTS_TO.',
  },
  nodejs_microservice: {
    granularityTier: 'MACRO_SERVICE_AND_INFRA',
    fineGrainedOmittedCategories: new Set<string>([
      'API_ENDPOINT',
      'DATA_MODEL_DTO',
      'SOURCE_MODULE',
      'LIBRARY_GENERATED',
      'RUNTIME_SERVICE',
    ]),
    treatUnmatchedServicesAsCoarseExtras: true,
    // Verified directly in nodejs_microservice-master/nginx.conf & docker-compose.yml (nginx-proxy service).
    explicitAliases: {
      proxy: ['nginx-proxy'],
    },
    notes:
      'Ground truth contains only 7 coarse services/datastores/brokers (identifying nginx-proxy as "proxy"). Full AST extraction emits internal Express route endpoints, Mongoose schema models, and granular service/handler modules not enumerated in the coarse 7-node ground truth.',
  },
};

/**
 * Deterministic IR confusion-matrix arithmetic.
 * Zero-denominator convention:
 * - If tp + fp === 0: precision = 1.0 when tp + fn === 0 (empty predicted & empty expected), else 0.0.
 * - If tp + fn === 0: recall = 1.0 when tp + fp === 0, else 0.0.
 * - If precision + recall === 0: f1 = 0.0 (when tp=fp=fn=0, precision=1, recall=1 -> f1=1.0).
 */
export function computeIrMetrics(tp: number, fp: number, fn: number): IrConfusionMetrics {
  const precision = tp + fp > 0 ? tp / (tp + fp) : fn === 0 ? 1.0 : 0.0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : fp === 0 ? 1.0 : 0.0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0.0;
  return {
    tp,
    fp,
    fn,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
  };
}

function normIdSlug(str: string): string {
  return (str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normExactName(str: string): string {
  return (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseHttpVerbAndRouteFromText(text: string): { method: string; route: string } | null {
  const m = (text || '').trim().match(/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+(\/.*)$/i);
  if (!m) return null;
  return { method: m[1].toUpperCase(), route: m[2].trim() };
}

/**
 * Normalizes API route identifiers only under explicit HTTP method + path pattern syntax.
 * Never performs arbitrary substring matching on entity names.
 */
function resolveCanonicalApiIdFromGt(gtComp: GroundTruthComponent): string | null {
  if (gtComp.type.toUpperCase() !== 'API') return null;
  const parsed = parseHttpVerbAndRouteFromText(gtComp.name);
  if (!parsed) return null;
  return canonicalApiEndpointId(parsed.method, parsed.route).id;
}

function routeEquivalenceKey(entity: Pick<ArchitectureEntity, 'id' | 'name' | 'type' | 'metadata'>): string | null {
  if ((entity.type || '').toUpperCase() !== 'API') return null;
  const fromName = parseHttpVerbAndRouteFromText(entity.name);
  if (fromName) {
    return canonicalApiEndpointId(fromName.method, fromName.route).id;
  }
  const firstEp = Array.isArray(entity.metadata?.endpoints) ? entity.metadata?.endpoints[0] : undefined;
  if (typeof firstEp === 'string') {
    const parsed = parseHttpVerbAndRouteFromText(firstEp);
    if (parsed) return canonicalApiEndpointId(parsed.method, parsed.route).id;
  }
  return null;
}

function isManifestOrDatasetSource(ev?: ArchitectureRelationship['sourceEvidence']): boolean {
  const file = (ev?.file || '').toLowerCase();
  const method = (ev?.method || ev?.extractionMethod || '').toLowerCase();
  return (
    file.endsWith('package.json') ||
    file.endsWith('pom.xml') ||
    file.endsWith('requirements.txt') ||
    file.endsWith('pyproject.toml') ||
    file.endsWith('.csv') ||
    file.endsWith('.tsv') ||
    file.endsWith('.json') ||
    file.endsWith('docker-compose.yml') ||
    file.endsWith('docker-compose.yaml') ||
    method.includes('package.json') ||
    method.includes('manifest') ||
    method.includes('dataset reader')
  );
}

export function evaluateAgainstGroundTruth(
  gt: GroundTruth,
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  zipFileList?: string[],
  durationMs: number = 0,
): RepositoryEvaluationResult {
  const profile = GROUND_TRUTH_PROFILES[gt.repository] || DEFAULT_GT_PROFILE;

  // -------------------------------------------------------------------------
  // 1. Entity Matching (1-to-1 deterministic matching; zero unrestricted substrings)
  // -------------------------------------------------------------------------
  const strictGtToExtracted = new Map<string, string>();
  const strictUsedExtracted = new Set<string>();
  const strictMissedGt: string[] = [];

  for (const gtComp of gt.components) {
    const gtSlug = normIdSlug(gtComp.id);
    const gtName = normExactName(gtComp.name);
    const matched = entities.find((e) => {
      if (strictUsedExtracted.has(e.id)) return false;
      return normIdSlug(e.id) === gtSlug || normExactName(e.name) === gtName;
    });
    if (matched) {
      strictGtToExtracted.set(gtComp.id, matched.id);
      strictUsedExtracted.add(matched.id);
    } else {
      strictMissedGt.push(gtComp.id);
    }
  }

  const strictEntityMatching = computeIrMetrics(
    strictGtToExtracted.size,
    entities.length - strictUsedExtracted.size,
    strictMissedGt.length,
  );

  // Alias-aware + documented HTTP route canonical matching (strictly bounded)
  const aliasGtToExtracted = new Map<string, string>(strictGtToExtracted);
  const aliasUsedExtracted = new Set<string>(strictUsedExtracted);
  const aliasMatchedEntities: Array<{ gtId: string; extractedId: string; rule: string }> = [];
  const aliasMissedGt: string[] = [];

  for (const gtComp of gt.components) {
    if (aliasGtToExtracted.has(gtComp.id)) continue;

    // Rule A: Canonical HTTP method + normalized route parameter equivalence
    const canonApiId = resolveCanonicalApiIdFromGt(gtComp);
    if (canonApiId) {
      const routeMatch = entities.find(
        (e) =>
          !aliasUsedExtracted.has(e.id) &&
          (normIdSlug(e.id) === normIdSlug(canonApiId) || routeEquivalenceKey(e) === canonApiId),
      );
      if (routeMatch) {
        aliasGtToExtracted.set(gtComp.id, routeMatch.id);
        aliasUsedExtracted.add(routeMatch.id);
        aliasMatchedEntities.push({
          gtId: gtComp.id,
          extractedId: routeMatch.id,
          rule: 'CANONICAL_HTTP_ROUTE_EQUIVALENCE',
        });
        continue;
      }
    }

    // Rule B: Explicit ground-truth profile aliases (no heuristic substring guessing)
    const explicitCandidates = profile.explicitAliases[gtComp.id] || [];
    const aliasMatch = entities.find(
      (e) =>
        !aliasUsedExtracted.has(e.id) &&
        explicitCandidates.some((cand) => normIdSlug(cand) === normIdSlug(e.id)),
    );
    if (aliasMatch) {
      aliasGtToExtracted.set(gtComp.id, aliasMatch.id);
      aliasUsedExtracted.add(aliasMatch.id);
      aliasMatchedEntities.push({
        gtId: gtComp.id,
        extractedId: aliasMatch.id,
        rule: 'DOCUMENTED_GROUND_TRUTH_ALIAS',
      });
      continue;
    }

    aliasMissedGt.push(gtComp.id);
  }

  const aliasAwareEntityMatching = computeIrMetrics(
    aliasGtToExtracted.size,
    entities.length - aliasUsedExtracted.size,
    aliasMissedGt.length,
  );

  // Granularity stratification across extracted entities
  const byCategory: Record<string, number> = {};
  const unmatchedByCategory: Record<string, number> = {};
  const residualUngroundedIds: string[] = [];
  let fineGrainedExtrasCount = 0;

  for (const ent of entities) {
    const cls = classifyComponent(ent);
    const cat = cls.component_category;
    byCategory[cat] = (byCategory[cat] || 0) + 1;
    if (!aliasUsedExtracted.has(ent.id)) {
      unmatchedByCategory[cat] = (unmatchedByCategory[cat] || 0) + 1;
      if (profile.fineGrainedOmittedCategories.has(cat)) {
        fineGrainedExtrasCount++;
      } else {
        residualUngroundedIds.push(ent.id);
      }
    }
  }

  const granularityBreakdown: GranularityBreakdown = {
    groundTruthGranularityTier: profile.granularityTier,
    extractedTotal: entities.length,
    byCategory,
    matchedStrictCount: strictUsedExtracted.size,
    matchedAliasAwareCount: aliasUsedExtracted.size,
    unmatchedTotal: entities.length - aliasUsedExtracted.size,
    unmatchedByCategory,
    fineGrainedExtrasCount,
    residualUngroundedCount: residualUngroundedIds.length,
    residualUngroundedIds,
    notes: profile.notes,
  };

  // Also allow resolving GT endpoint IDs referenced inside gt.relationships via GT component map
  const gtCompById = new Map(gt.components.map((c) => [c.id, c]));
  const resolveEndpointId = (gtEntityId: string, useAliasMap: boolean): string | null => {
    const map = useAliasMap ? aliasGtToExtracted : strictGtToExtracted;
    if (map.has(gtEntityId)) return map.get(gtEntityId)!;
    // In strict mode only match sanitized GT ID directly against extracted entity ID
    const slug = normIdSlug(gtEntityId);
    const direct = entities.find((e) => normIdSlug(e.id) === slug);
    if (direct) return direct.id;
    // If alias/canonical-route enabled, check canonicalized API id derived from GT component definition
    if (useAliasMap && gtCompById.has(gtEntityId)) {
      const apiId = resolveCanonicalApiIdFromGt(gtCompById.get(gtEntityId)!);
      if (apiId) {
        const hit = entities.find((e) => normIdSlug(e.id) === normIdSlug(apiId));
        if (hit) return hit.id;
      }
    }
    return null;
  };

  // -------------------------------------------------------------------------
  // 2. Relationship Evaluation:
  //    A) Directed Pair Evaluation (source, target, direction; ignores type)
  //    B) Exact Typed Relationship Evaluation (source, target, direction, type)
  //    C) Direction Accuracy
  //    D) Type Accuracy
  // -------------------------------------------------------------------------
  const evaluatePairsAndTypes = (useAliasMap: boolean) => {
    const extractedPairs = new Set<string>();
    const extractedPairToTypes = new Map<string, Set<string>>();
    const extractedTyped = new Set<string>();

    for (const r of relationships) {
      const pKey = `${r.source}=>${r.target}`;
      const tNorm = (r.type || '').trim().toUpperCase();
      extractedPairs.add(pKey);
      if (!extractedPairToTypes.has(pKey)) extractedPairToTypes.set(pKey, new Set());
      if (tNorm) extractedPairToTypes.get(pKey)!.add(tNorm);
      extractedTyped.add(`${r.source}=>${r.target}::${tNorm}`);
    }

    // Deduplicate ground-truth directed pairs and typed triples AFTER endpoint resolution
    // so duplicate GT or duplicate unresolved records never inflate TP, FP, FN, direction, or type accuracy.
    const gtPairRecords = new Map<
      string,
      {
        resolvedSrc: string | null;
        resolvedTgt: string | null;
        revKey: string | null;
        label: string;
      }
    >();
    const gtTypedRecords = new Map<
      string,
      {
        resolvedSrc: string | null;
        resolvedTgt: string | null;
        fwdKey: string | null;
        expType: string;
        label: string;
      }
    >();

    for (const gtRel of gt.relationships) {
      const resolvedSrc = resolveEndpointId(gtRel.source, useAliasMap);
      const resolvedTgt = resolveEndpointId(gtRel.target, useAliasMap);
      const expType = (gtRel.type || '').trim().toUpperCase();

      if (!resolvedSrc || !resolvedTgt) {
        const unresPairKey = `__UNRESOLVED__:${gtRel.source}=>${gtRel.target}`;
        if (!gtPairRecords.has(unresPairKey)) {
          gtPairRecords.set(unresPairKey, {
            resolvedSrc: null,
            resolvedTgt: null,
            revKey: null,
            label: `${gtRel.source} -> ${gtRel.target} (endpoint unresolved)`,
          });
        }
        const unresTypedKey = `__UNRESOLVED__:${gtRel.source}=>${gtRel.target}::${expType}`;
        if (!gtTypedRecords.has(unresTypedKey)) {
          gtTypedRecords.set(unresTypedKey, {
            resolvedSrc: null,
            resolvedTgt: null,
            fwdKey: null,
            expType,
            label: `${gtRel.source} -[${expType}]-> ${gtRel.target} (endpoint unresolved)`,
          });
        }
        continue;
      }

      const fwdKey = `${resolvedSrc}=>${resolvedTgt}`;
      const revKey = `${resolvedTgt}=>${resolvedSrc}`;
      const typedKey = `${resolvedSrc}=>${resolvedTgt}::${expType}`;

      if (!gtPairRecords.has(fwdKey)) {
        gtPairRecords.set(fwdKey, {
          resolvedSrc,
          resolvedTgt,
          revKey,
          label: `${gtRel.source} -> ${gtRel.target}`,
        });
      }
      if (!gtTypedRecords.has(typedKey)) {
        gtTypedRecords.set(typedKey, {
          resolvedSrc,
          resolvedTgt,
          fwdKey,
          expType,
          label: `${gtRel.source} -[${expType}]-> ${gtRel.target}`,
        });
      }
    }

    // Standard set-intersection TP, FP, FN across unique sets
    let pairTP = 0;
    let forwardMatched = 0;
    let reversedOnlyMatched = 0;
    let unmatchedMissingBoth = 0;
    const missedGtRels: string[] = [];

    for (const [pKey, rec] of gtPairRecords.entries()) {
      if (!rec.resolvedSrc || !rec.resolvedTgt) {
        unmatchedMissingBoth++;
        missedGtRels.push(rec.label);
        continue;
      }
      if (extractedPairs.has(pKey)) {
        pairTP++;
        forwardMatched++;
      } else {
        missedGtRels.push(rec.label);
        if (rec.revKey && extractedPairs.has(rec.revKey)) {
          reversedOnlyMatched++;
        } else {
          unmatchedMissingBoth++;
        }
      }
    }

    let typedTP = 0;
    let matchedForwardTypedExpectations = 0;
    let exactTypeMatched = 0;
    const typeMismatches: TypeMetrics['mismatches'] = [];

    for (const [tKey, rec] of gtTypedRecords.entries()) {
      if (!rec.resolvedSrc || !rec.resolvedTgt || !rec.fwdKey) continue;
      if (extractedTyped.has(tKey)) {
        typedTP++;
      }
      if (extractedPairs.has(rec.fwdKey)) {
        matchedForwardTypedExpectations++;
        const extTypes = extractedPairToTypes.get(rec.fwdKey) || new Set<string>();
        if (rec.expType && extTypes.has(rec.expType)) {
          exactTypeMatched++;
        } else {
          typeMismatches.push({
            source: rec.resolvedSrc,
            target: rec.resolvedTgt,
            expectedType: rec.expType,
            extractedTypes: Array.from(extTypes).sort(),
          });
        }
      }
    }

    const pairMetrics = computeIrMetrics(
      pairTP,
      Math.max(0, extractedPairs.size - pairTP),
      Math.max(0, gtPairRecords.size - pairTP),
    );
    const typedMetrics = computeIrMetrics(
      typedTP,
      Math.max(0, extractedTyped.size - typedTP),
      Math.max(0, gtTypedRecords.size - typedTP),
    );

    const evaluableDirection = forwardMatched + reversedOnlyMatched;
    const directionMetrics: DirectionMetrics = {
      forwardMatched,
      reversedOnlyMatched,
      evaluablePairs: evaluableDirection,
      directionAccuracy:
        evaluableDirection > 0 ? Number((forwardMatched / evaluableDirection).toFixed(4)) : null,
      unmatchedMissingBoth,
    };

    const typeMetrics: TypeMetrics = {
      matchedForwardPairs: matchedForwardTypedExpectations,
      exactTypeMatched,
      typeMismatchCount: matchedForwardTypedExpectations - exactTypeMatched,
      typeAccuracy:
        matchedForwardTypedExpectations > 0
          ? Number((exactTypeMatched / matchedForwardTypedExpectations).toFixed(4))
          : null,
      mismatches: typeMismatches,
    };

    const extraPairs = Array.from(extractedPairs).filter((k) => !gtPairRecords.has(k));
    const coarseNodeIds = aliasUsedExtracted;
    const extraPairsTouchingFineGrained = extraPairs.filter((k) => {
      const [s, t] = k.split('=>');
      return !coarseNodeIds.has(s) || !coarseNodeIds.has(t);
    }).length;
    const coarseOnlyExtraPairs = extraPairs.length - extraPairsTouchingFineGrained;
    const coarseCorePairPrecision =
      pairTP + coarseOnlyExtraPairs > 0
        ? Number((pairTP / (pairTP + coarseOnlyExtraPairs)).toFixed(4))
        : null;

    return {
      pairMetrics,
      typedMetrics,
      directionMetrics,
      typeMetrics,
      uniqueExtractedPairsCount: extractedPairs.size,
      uniqueExtractedTypedTriplesCount: extractedTyped.size,
      gtPairCount: gtPairRecords.size,
      gtTypedCount: gtTypedRecords.size,
      missedGtRels,
      extraPairs,
      extraPairsTouchingFineGrained,
      coarseCorePairPrecision,
    };
  };

  const strictRels = evaluatePairsAndTypes(false);
  const aliasRels = evaluatePairsAndTypes(true);

  // -------------------------------------------------------------------------
  // 3. Evidence Localization (evaluated independently of GT correctness)
  // -------------------------------------------------------------------------
  let withSourceEvidence = 0;
  let fileExistsInArchiveCount = 0;
  let positiveSourceLineCount = 0;
  let manifestOrDatasetWithoutLineCount = 0;
  let sourceCodeMissingLineCount = 0;
  let nonEmptySnippetCount = 0;
  let nonEmptyMethodCount = 0;

  const zipSet = zipFileList || [];
  for (const rel of relationships) {
    const ev = rel.sourceEvidence;
    if (!ev) continue;
    withSourceEvidence++;

    if (ev.file && zipSet.length > 0) {
      const normEvFile = ev.file.replace(/\\/g, '/').replace(/^\//, '');
      const inZip = zipSet.some(
        (zf) => zf === normEvFile || zf.endsWith(`/${normEvFile}`) || normEvFile.endsWith(zf),
      );
      if (inZip) fileExistsInArchiveCount++;
    } else if (ev.file && zipSet.length === 0) {
      // No archive manifest supplied (e.g. synthetic unit test)
      fileExistsInArchiveCount++;
    }

    if (typeof ev.line === 'number' && ev.line > 0) {
      positiveSourceLineCount++;
    } else if (isManifestOrDatasetSource(ev)) {
      manifestOrDatasetWithoutLineCount++;
    } else {
      sourceCodeMissingLineCount++;
    }

    if (typeof ev.snippet === 'string' && ev.snippet.trim().length > 0) {
      nonEmptySnippetCount++;
    }
    const meth = ev.method || ev.extractionMethod || rel.extractionMethod;
    if (typeof meth === 'string' && meth.trim().length > 0) {
      nonEmptyMethodCount++;
    }
  }

  const totalRels = relationships.length;
  const evidenceLocalization: EvidenceLocalizationSummary = {
    totalExtractedRelationships: totalRels,
    withSourceEvidence,
    fileExistsInArchiveCount,
    fileExistsInArchiveRate: totalRels > 0 ? Number((fileExistsInArchiveCount / totalRels).toFixed(4)) : 1.0,
    positiveSourceLineCount,
    manifestOrDatasetWithoutLineCount,
    sourceCodeMissingLineCount,
    nonEmptySnippetCount,
    nonEmptyMethodCount,
    groundTruthEvidenceReferenceAvailable: false,
    groundTruthEvidenceComparisonStatus:
      'UNAVAILABLE: evaluation/ground_truth/*.json contains no expected source file/line annotations; archive presence, non-empty snippet/method presence, and manifest/source line separation are reported honestly instead.',
  };

  // -------------------------------------------------------------------------
  // 4. Confidence Calibration Assessment
  // -------------------------------------------------------------------------
  const observedDistribution: Record<string, number> = {};
  for (const rel of relationships) {
    const rawConf =
      rel.confidence_label ||
      (typeof rel.confidence === 'string' ? rel.confidence.toUpperCase() : undefined) ||
      rel.sourceEvidence?.confidence_label ||
      (typeof rel.sourceEvidence?.confidence === 'string'
        ? rel.sourceEvidence.confidence.toUpperCase()
        : undefined) ||
      'UNLABELED';
    observedDistribution[rawConf] = (observedDistribution[rawConf] || 0) + 1;
  }

  const confidenceCalibration: ConfidenceCalibrationSummary = {
    measurable: false,
    status: 'NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES',
    observedDistribution,
    rationale:
      'Ground-truth benchmarks lack probability-calibrated truth outcomes and contain coarse entity omissions rather than labeled negative probabilities; ordinal confidence labels (HIGH/MEDIUM/LOW) cannot be interpreted as calibrated probabilities.',
  };

  return {
    repository: gt.repository,
    archive: gt.archive,
    granularityTier: profile.granularityTier,
    strictEntityMatching,
    aliasAwareEntityMatching,
    granularityBreakdown,
    relationshipPairEvaluation: {
      strict: strictRels.pairMetrics,
      aliasAware: aliasRels.pairMetrics,
      uniqueExtractedPairsCount: aliasRels.uniqueExtractedPairsCount,
      rawExtractedRelationshipsCount: relationships.length,
      groundTruthPairsCount: aliasRels.gtPairCount,
      aliasAwareExtrasTouchingFineGrainedEntitiesCount: aliasRels.extraPairsTouchingFineGrained,
      aliasAwareCoarseCorePairPrecision: aliasRels.coarseCorePairPrecision,
    },
    exactTypedRelationshipEvaluation: {
      strict: strictRels.typedMetrics,
      aliasAware: aliasRels.typedMetrics,
      uniqueExtractedTypedTriplesCount: aliasRels.uniqueExtractedTypedTriplesCount,
      groundTruthTypedTriplesCount: aliasRels.gtTypedCount,
    },
    directionEvaluation: aliasRels.directionMetrics,
    typeEvaluation: aliasRels.typeMetrics,
    evidenceLocalization,
    confidenceCalibration,
    details: {
      strictMissedGtEntities: strictMissedGt,
      aliasAwareMissedGtEntities: aliasMissedGt,
      aliasMatchedEntities,
      aliasAwareMissedGtRelationships: aliasRels.missedGtRels,
      aliasAwareExtraPairsSample: aliasRels.extraPairs.slice(0, 20),
    },
    durationMs,
  };
}

/**
 * Deterministic self-tests verifying Phase 7 evaluator math and regression fixes
 * (no dependency on external files, ground truth untouched).
 */
export function runEvaluatorSelfTests(): SelfTestResult[] {
  const results: SelfTestResult[] = [];

  // EVAL-01: Substring collision bug reproduction from Phase 7 audit
  {
    const gt: GroundTruth = {
      repository: 'CurdJavaDemo',
      language: 'Java',
      framework: 'Spring Boot',
      archive: 'CurdJavaDemo.zip',
      components: [
        { id: 'studentcontroller', name: 'StudentController', type: 'Service' },
        { id: 'student', name: 'Student', type: 'Service' },
        { id: 'api-put-api-student-update-id', name: 'PUT /api/student/update/{id}', type: 'API' },
        { id: 'api-delete-api-student-delete-id', name: 'DELETE /api/student/delete/{id}', type: 'API' },
        { id: 'api-patch-api-student-soft-delete-id', name: 'PATCH /api/student/soft-delete/{id}', type: 'API' },
      ],
      relationships: [
        { source: 'studentcontroller', target: 'api-put-api-student-update-id', type: 'EXPOSES' },
        { source: 'studentcontroller', target: 'api-delete-api-student-delete-id', type: 'EXPOSES' },
        { source: 'studentcontroller', target: 'api-patch-api-student-soft-delete-id', type: 'EXPOSES' },
      ],
    };
    const fakeExtractedEntities: ArchitectureEntity[] = [
      { id: 'studentcontroller', name: 'StudentController', type: 'Service', technology: 'Java', source: 'Detected' },
      { id: 'student', name: 'Student', type: 'Module', technology: 'Java', source: 'Detected' },
    ];
    const fakeExtractedRels: ArchitectureRelationship[] = [
      {
        id: 'rel-sc-student-reftype',
        source: 'studentcontroller',
        target: 'student',
        type: 'REFERENCES_TYPE',
      },
    ];
    const out = evaluateAgainstGroundTruth(gt, fakeExtractedEntities, fakeExtractedRels);
    assert.equal(out.strictEntityMatching.tp, 2);
    assert.equal(out.strictEntityMatching.fn, 3);
    assert.equal(out.aliasAwareEntityMatching.tp, 2);
    assert.equal(out.aliasAwareEntityMatching.fn, 3);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 0);
    assert.equal(out.relationshipPairEvaluation.aliasAware.tp, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.aliasAware.tp, 0);
    assert.equal(out.details.aliasAwareMissedGtEntities.length, 3);
    results.push({
      testId: 'EVAL-01',
      name: 'Substring FP regression (api-*-student-*-id never matches student)',
      status: 'PASS',
      detail: '3 parameterized GT endpoints did NOT match studentcontroller -> student (tp=0, fn=3).',
    });
  }

  // EVAL-02: Remove non-standard readme/.png/unknown FP filter & check IR confusion arithmetic
  {
    const gt: GroundTruth = {
      repository: 'SyntheticIR',
      language: 'TS',
      framework: 'Custom',
      archive: 'synth.zip',
      components: [
        { id: 'svc-a', name: 'ServiceA', type: 'Service' },
        { id: 'svc-b', name: 'ServiceB', type: 'Service' },
        { id: 'db-1', name: 'PrimaryDB', type: 'Database' },
      ],
      relationships: [
        { source: 'svc-a', target: 'svc-b', type: 'CALLS' },
        { source: 'svc-b', target: 'db-1', type: 'QUERIES' },
      ],
    };
    // Extracted misses db-1 (FN=1), includes 2 extra valid-looking services (FP=2) -> TP=2, FP=2, FN=1
    const extEntities: ArchitectureEntity[] = [
      { id: 'svc-a', name: 'ServiceA', type: 'Service', technology: 'TS', source: 'Detected' },
      { id: 'svc-b', name: 'ServiceB', type: 'Service', technology: 'TS', source: 'Detected' },
      { id: 'helper-x', name: 'HelperX', type: 'Service', technology: 'TS', source: 'Detected' },
      { id: 'worker-y', name: 'WorkerY', type: 'Service', technology: 'TS', source: 'Detected' },
    ];
    const extRels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
      { id: 'r2', source: 'svc-a', target: 'helper-x', type: 'CALLS' },
    ];
    const out = evaluateAgainstGroundTruth(gt, extEntities, extRels);
    assert.equal(out.strictEntityMatching.tp, 2);
    assert.equal(out.strictEntityMatching.fp, 2);
    assert.equal(out.strictEntityMatching.fn, 1);
    assert.equal(out.strictEntityMatching.precision, 0.5);
    assert.equal(out.strictEntityMatching.recall, 0.6667);
    assert.equal(out.strictEntityMatching.f1, 0.5714);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 1);
    assert.equal(out.relationshipPairEvaluation.strict.fp, 1);
    assert.equal(out.relationshipPairEvaluation.strict.fn, 1);
    assert.equal(out.relationshipPairEvaluation.strict.precision, 0.5);
    assert.equal(out.relationshipPairEvaluation.strict.recall, 0.5);

    // Zero-denominator handling
    assert.deepEqual(computeIrMetrics(0, 0, 0), { tp: 0, fp: 0, fn: 0, precision: 1, recall: 1, f1: 1 });
    assert.deepEqual(computeIrMetrics(0, 0, 2), { tp: 0, fp: 0, fn: 2, precision: 0, recall: 0, f1: 0 });
    assert.deepEqual(computeIrMetrics(0, 2, 0), { tp: 0, fp: 2, fn: 0, precision: 0, recall: 0, f1: 0 });
    results.push({
      testId: 'EVAL-02',
      name: 'Standard set-based IR math & zero-denominator handling',
      status: 'PASS',
      detail: 'Unmatched non-readme entities count as FP (P=0.50, R=0.6667, F1=0.5714); zero denominators verified.',
    });
  }

  // EVAL-03: Direction reversal & relationship type mismatch evaluated independently
  {
    const gt: GroundTruth = {
      repository: 'SyntheticDirType',
      language: 'Python',
      framework: 'FastAPI',
      archive: 'synth2.zip',
      components: [
        { id: 'app', name: 'App', type: 'Application' },
        { id: 'api', name: 'Gemini', type: 'External System' },
        { id: 'db', name: 'Store', type: 'Database' },
      ],
      relationships: [
        { source: 'app', target: 'api', type: 'CONNECTS_TO' }, // forward pair matched, wrong type
        { source: 'app', target: 'db', type: 'QUERIES' },      // reversed direction in extraction
      ],
    };
    const extEntities: ArchitectureEntity[] = [
      { id: 'app', name: 'App', type: 'Application', technology: 'Python', source: 'Detected' },
      { id: 'api', name: 'Gemini', type: 'External System', technology: 'HTTP', source: 'Detected' },
      { id: 'db', name: 'Store', type: 'Database', technology: 'SQL', source: 'Detected' },
    ];
    const extRels: ArchitectureRelationship[] = [
      {
        id: 'r1',
        source: 'app',
        target: 'api',
        type: 'CALLS',
        confidence: 'HIGH',
        sourceEvidence: { file: 'app.py', line: 10, snippet: 'genai.call()', method: 'Python AST' },
      },
      {
        id: 'r2',
        source: 'db',
        target: 'app', // Reversed direction!
        type: 'QUERIES',
        confidence: 'HIGH',
        sourceEvidence: { file: 'package.json', snippet: 'manifest edge', method: 'Package.json Parser' },
      },
    ];
    const out = evaluateAgainstGroundTruth(gt, extEntities, extRels, ['app.py', 'package.json']);
    assert.equal(out.directionEvaluation.forwardMatched, 1);
    assert.equal(out.directionEvaluation.reversedOnlyMatched, 1);
    assert.equal(out.directionEvaluation.directionAccuracy, 0.5);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 1);
    assert.equal(out.typeEvaluation.matchedForwardPairs, 1);
    assert.equal(out.typeEvaluation.exactTypeMatched, 0);
    assert.equal(out.typeEvaluation.typeAccuracy, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.tp, 0);
    assert.equal(out.evidenceLocalization.positiveSourceLineCount, 1);
    assert.equal(out.evidenceLocalization.manifestOrDatasetWithoutLineCount, 1);
    assert.equal(out.evidenceLocalization.sourceCodeMissingLineCount, 0);
    assert.equal(out.evidenceLocalization.nonEmptySnippetCount, 2);
    assert.equal(out.evidenceLocalization.nonEmptyMethodCount, 2);
    assert.equal(out.confidenceCalibration.measurable, false);
    results.push({
      testId: 'EVAL-03',
      name: 'Direction accuracy, type mismatch separation & manifest evidence classification',
      status: 'PASS',
      detail: 'Reversed edge lowered directionAccuracy to 0.50; CALLS vs CONNECTS_TO set typeAccuracy to 0.00; nonEmptySnippetCount/nonEmptyMethodCount & manifest line omission tracked.',
    });
  }

  // Shared 2-node synthetic GT base for Duplicate & Multi-Type Relationship Regression Tests A–D
  const twoNodeEntities: ArchitectureEntity[] = [
    { id: 'svc-a', name: 'ServiceA', type: 'Service', technology: 'TS', source: 'Detected' },
    { id: 'svc-b', name: 'ServiceB', type: 'Service', technology: 'TS', source: 'Detected' },
  ];
  const twoNodeComps: GroundTruthComponent[] = [
    { id: 'svc-a', name: 'ServiceA', type: 'Service' },
    { id: 'svc-b', name: 'ServiceB', type: 'Service' },
  ];

  // EVAL-04 / Test A: Duplicate ground-truth pair & duplicate unresolved GT protection
  {
    const gt: GroundTruth = {
      repository: 'DupGtPair',
      language: 'TS',
      framework: 'Custom',
      archive: 'dup-pair.zip',
      components: twoNodeComps,
      relationships: [
        { source: 'svc-a', target: 'svc-b', type: 'CALLS' },
        { source: 'svc-a', target: 'svc-b', type: 'USES' }, // same directed pair, different type
        { source: 'svc-a', target: 'svc-b', type: 'CALLS' }, // exact duplicate GT record
      ],
    };
    const extRels: ArchitectureRelationship[] = [
      { id: 'e1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
    ];
    const out = evaluateAgainstGroundTruth(gt, twoNodeEntities, extRels);
    assert.equal(out.relationshipPairEvaluation.groundTruthPairsCount, 1);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 1);
    assert.equal(out.relationshipPairEvaluation.strict.fp, 0);
    assert.equal(out.relationshipPairEvaluation.strict.fn, 0);
    assert.equal(out.directionEvaluation.forwardMatched, 1);
    assert.equal(out.directionEvaluation.directionAccuracy, 1.0);
    results.push({
      testId: 'EVAL-04',
      name: 'Test A — Duplicate ground-truth pair does not inflate pair TP or direction accuracy',
      status: 'PASS',
      detail: 'Unique pair TP=1, FP=0, FN=0, forwardMatched=1, directionAccuracy=1.0 across duplicate GT pair records.',
    });
  }

  // EVAL-05 / Test B: Duplicate ground-truth typed triple + duplicate unresolved GT
  {
    const gt: GroundTruth = {
      repository: 'DupGtTyped',
      language: 'TS',
      framework: 'Custom',
      archive: 'dup-typed.zip',
      components: twoNodeComps,
      relationships: [
        { source: 'svc-a', target: 'svc-b', type: 'CALLS' },
        { source: 'svc-a', target: 'svc-b', type: 'CALLS' },
      ],
    };
    const extRels: ArchitectureRelationship[] = [
      { id: 'e1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
    ];
    const out = evaluateAgainstGroundTruth(gt, twoNodeEntities, extRels);
    assert.equal(out.exactTypedRelationshipEvaluation.groundTruthTypedTriplesCount, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.tp, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fp, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fn, 0);
    assert.equal(out.typeEvaluation.matchedForwardPairs, 1);
    assert.equal(out.typeEvaluation.exactTypeMatched, 1);
    assert.equal(out.typeEvaluation.typeAccuracy, 1.0);

    // Also verify duplicate unresolved GT relationships count once rather than inflating FN
    const gtUnres: GroundTruth = {
      ...gt,
      relationships: [
        { source: 'missing-x', target: 'missing-y', type: 'CALLS' },
        { source: 'missing-x', target: 'missing-y', type: 'CALLS' },
      ],
    };
    const outUnres = evaluateAgainstGroundTruth(gtUnres, twoNodeEntities, []);
    assert.equal(outUnres.relationshipPairEvaluation.strict.fn, 1);
    assert.equal(outUnres.exactTypedRelationshipEvaluation.strict.fn, 1);
    assert.equal(outUnres.details.aliasAwareMissedGtRelationships.length, 1);

    results.push({
      testId: 'EVAL-05',
      name: 'Test B — Duplicate ground-truth typed triple (and unresolved duplicate) deduplicated',
      status: 'PASS',
      detail: 'Typed TP=1, FP=0, FN=0, typeAccuracy=1.0; duplicate unresolved GT collapsed to FN=1.',
    });
  }

  // EVAL-06 / Test C: Duplicate extracted relationship
  {
    const gt: GroundTruth = {
      repository: 'DupExtRel',
      language: 'TS',
      framework: 'Custom',
      archive: 'dup-ext.zip',
      components: twoNodeComps,
      relationships: [{ source: 'svc-a', target: 'svc-b', type: 'CALLS' }],
    };
    const extRels: ArchitectureRelationship[] = [
      { id: 'e1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
      { id: 'e2', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
    ];
    const out = evaluateAgainstGroundTruth(gt, twoNodeEntities, extRels);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 1);
    assert.equal(out.relationshipPairEvaluation.strict.fp, 0);
    assert.equal(out.relationshipPairEvaluation.strict.fn, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.tp, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fp, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fn, 0);
    results.push({
      testId: 'EVAL-06',
      name: 'Test C — Duplicate extracted relationships do not inflate pair or typed metrics',
      status: 'PASS',
      detail: 'Pair TP=1/FP=0/FN=0 and Typed TP=1/FP=0/FN=0 across 2 identical extracted CALLS records.',
    });
  }

  // EVAL-07 / Test D: Additional incorrect type alongside expected type on same directed pair
  {
    const gt: GroundTruth = {
      repository: 'AdditionalTypeOnPair',
      language: 'TS',
      framework: 'Custom',
      archive: 'add-type.zip',
      components: twoNodeComps,
      relationships: [{ source: 'svc-a', target: 'svc-b', type: 'CALLS' }],
    };
    const extRels: ArchitectureRelationship[] = [
      { id: 'e1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
      { id: 'e2', source: 'svc-a', target: 'svc-b', type: 'USES' },
    ];
    const out = evaluateAgainstGroundTruth(gt, twoNodeEntities, extRels);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 1);
    assert.equal(out.relationshipPairEvaluation.strict.fp, 0);
    assert.equal(out.relationshipPairEvaluation.strict.fn, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.tp, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fp, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fn, 0);
    assert.equal(out.typeEvaluation.typeAccuracy, 1.0);
    results.push({
      testId: 'EVAL-07',
      name: 'Test D — Expected type + extra type on same directed pair',
      status: 'PASS',
      detail: 'Pair TP=1/FP=0/FN=0, Typed TP=1/FP=1/FN=0, and typeAccuracy=1.0 verified.',
    });
  }

  // EVAL-08: Preserve wrong-extracted-type mismatch behavior (AI-Customer-Feedback-Analyzer pattern)
  {
    const gt: GroundTruth = {
      repository: 'WrongTypeMismatch',
      language: 'Python',
      framework: 'Streamlit',
      archive: 'wrong-type.zip',
      components: [
        { id: 'streamlit-app', name: 'Streamlit App', type: 'Application' },
        { id: 'google-gemini-api', name: 'Google Gemini API', type: 'External System' },
      ],
      relationships: [
        { source: 'streamlit-app', target: 'google-gemini-api', type: 'CONNECTS_TO' },
      ],
    };
    const extEntities: ArchitectureEntity[] = [
      { id: 'streamlit-app', name: 'Streamlit App', type: 'Application', technology: 'Python', source: 'Detected' },
      { id: 'google-gemini-api', name: 'Google Gemini API', type: 'External System', technology: 'HTTP', source: 'Detected' },
    ];
    const extRels: ArchitectureRelationship[] = [
      { id: 'r1', source: 'streamlit-app', target: 'google-gemini-api', type: 'CALLS' },
    ];
    const out = evaluateAgainstGroundTruth(gt, extEntities, extRels);
    assert.equal(out.relationshipPairEvaluation.strict.tp, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.tp, 0);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fp, 1);
    assert.equal(out.exactTypedRelationshipEvaluation.strict.fn, 1);
    assert.equal(out.typeEvaluation.typeAccuracy, 0.0);
    results.push({
      testId: 'EVAL-08',
      name: 'Wrong extracted type yields Typed TP=0/FP=1/FN=1 and typeAccuracy=0.0',
      status: 'PASS',
      detail: 'CONNECTS_TO vs CALLS preserves Typed TP=0, FP=1, FN=1 and typeAccuracy=0.0.',
    });
  }

  return results;
}

function assertIrBounds(label: string, m: IrConfusionMetrics, expectedCount: number, predictedCount: number): void {
  assert.ok(m.tp >= 0 && m.fp >= 0 && m.fn >= 0, `${label}: negative confusion count`);
  assert.ok(m.tp <= expectedCount, `${label}: TP (${m.tp}) > uniqueExpected (${expectedCount})`);
  assert.ok(m.tp <= predictedCount, `${label}: TP (${m.tp}) > uniquePredicted (${predictedCount})`);
  assert.ok(m.precision >= 0 && m.precision <= 1, `${label}: precision out of [0,1]`);
  assert.ok(m.recall >= 0 && m.recall <= 1, `${label}: recall out of [0,1]`);
  assert.ok(m.f1 >= 0 && m.f1 <= 1, `${label}: f1 out of [0,1]`);
}

async function runEvaluation() {
  console.log('===================================================================');
  console.log('TRACEIQ ARCHITECTURE RECONSTRUCTION — PHASE 7: ACCURACY BENCHMARK');
  console.log('===================================================================\n');

  console.log('--- Running Evaluator Integrity Self-Tests (EVAL-01 to EVAL-08) ---');
  const selfTests = runEvaluatorSelfTests();
  for (const t of selfTests) {
    console.log(`[${t.status}] ${t.testId}: ${t.name} — ${t.detail}`);
  }
  console.log('');

  if (process.env.EVALUATE_SELF_TEST_ONLY === '1') {
    console.log('Self-test only mode complete. Skipping corpus evaluation and file write.');
    return;
  }

  const gtDir = path.join(process.cwd(), 'evaluation', 'ground_truth');
  const testFilesDir = path.join(process.cwd(), 'testing files');
  const gtFiles = ['CurdJavaDemo.json', 'AI-Customer-Feedback-Analyzer.json', 'nodejs_microservice.json'];

  const evaluationResults: RepositoryEvaluationResult[] = [];

  for (const gtf of gtFiles) {
    const gtPath = path.join(gtDir, gtf);
    if (!fs.existsSync(gtPath)) {
      console.warn(`[WARN] Ground truth file not found: ${gtPath}`);
      continue;
    }

    const gt: GroundTruth = JSON.parse(fs.readFileSync(gtPath, 'utf-8'));
    const archivePath = path.join(testFilesDir, gt.archive);
    if (!fs.existsSync(archivePath)) {
      console.warn(`[WARN] Test archive not found: ${archivePath}`);
      continue;
    }

    const start = Date.now();
    const buf = fs.readFileSync(archivePath);
    const zip = await JSZip.loadAsync(buf);
    const zipFileList = Object.keys(zip.files).filter((k) => !zip.files[k].dir);
    const analysis = await analyzeCodebaseZip(buf as any);
    const durationMs = Date.now() - start;

    const repoResult = evaluateAgainstGroundTruth(
      gt,
      analysis.entities,
      analysis.relationships,
      zipFileList,
      durationMs,
    );

    assertIrBounds(
      `${gt.repository}.strictEntity`,
      repoResult.strictEntityMatching,
      gt.components.length,
      new Set(analysis.entities.map((e) => e.id)).size,
    );
    assertIrBounds(
      `${gt.repository}.aliasEntity`,
      repoResult.aliasAwareEntityMatching,
      gt.components.length,
      new Set(analysis.entities.map((e) => e.id)).size,
    );
    assertIrBounds(
      `${gt.repository}.relPair`,
      repoResult.relationshipPairEvaluation.aliasAware,
      repoResult.relationshipPairEvaluation.groundTruthPairsCount,
      repoResult.relationshipPairEvaluation.uniqueExtractedPairsCount,
    );
    assertIrBounds(
      `${gt.repository}.relTyped`,
      repoResult.exactTypedRelationshipEvaluation.aliasAware,
      repoResult.exactTypedRelationshipEvaluation.groundTruthTypedTriplesCount,
      repoResult.exactTypedRelationshipEvaluation.uniqueExtractedTypedTriplesCount,
    );

    evaluationResults.push(repoResult);

    console.log(`Evaluated: ${gt.repository} [Granularity: ${repoResult.granularityTier}] (${durationMs}ms)`);
    console.log(
      `  Entities (Strict):      TP=${repoResult.strictEntityMatching.tp} FP=${repoResult.strictEntityMatching.fp} FN=${repoResult.strictEntityMatching.fn} | P=${(repoResult.strictEntityMatching.precision * 100).toFixed(1)}% R=${(repoResult.strictEntityMatching.recall * 100).toFixed(1)}% F1=${(repoResult.strictEntityMatching.f1 * 100).toFixed(1)}%`,
    );
    console.log(
      `  Entities (Alias/Route): TP=${repoResult.aliasAwareEntityMatching.tp} FP=${repoResult.aliasAwareEntityMatching.fp} FN=${repoResult.aliasAwareEntityMatching.fn} | P=${(repoResult.aliasAwareEntityMatching.precision * 100).toFixed(1)}% R=${(repoResult.aliasAwareEntityMatching.recall * 100).toFixed(1)}% F1=${(repoResult.aliasAwareEntityMatching.f1 * 100).toFixed(1)}%`,
    );
    console.log(
      `  Granularity Split:      Extracted=${repoResult.granularityBreakdown.extractedTotal}, FineGrainedOmittedFromGT=${repoResult.granularityBreakdown.fineGrainedExtrasCount}, ResidualUngrounded=${repoResult.granularityBreakdown.residualUngroundedCount}`,
    );
    console.log(
      `  Rel Pairs (Alias/Rt):   TP=${repoResult.relationshipPairEvaluation.aliasAware.tp} FP=${repoResult.relationshipPairEvaluation.aliasAware.fp} FN=${repoResult.relationshipPairEvaluation.aliasAware.fn} | P=${(repoResult.relationshipPairEvaluation.aliasAware.precision * 100).toFixed(1)}% R=${(repoResult.relationshipPairEvaluation.aliasAware.recall * 100).toFixed(1)}% F1=${(repoResult.relationshipPairEvaluation.aliasAware.f1 * 100).toFixed(1)}%`,
    );
    console.log(
      `  Rel Typed (Exact):      TP=${repoResult.exactTypedRelationshipEvaluation.aliasAware.tp} FP=${repoResult.exactTypedRelationshipEvaluation.aliasAware.fp} FN=${repoResult.exactTypedRelationshipEvaluation.aliasAware.fn} | P=${(repoResult.exactTypedRelationshipEvaluation.aliasAware.precision * 100).toFixed(1)}% R=${(repoResult.exactTypedRelationshipEvaluation.aliasAware.recall * 100).toFixed(1)}% F1=${(repoResult.exactTypedRelationshipEvaluation.aliasAware.f1 * 100).toFixed(1)}%`,
    );
    console.log(
      `  Direction & Type Acc:   DirAcc=${repoResult.directionEvaluation.directionAccuracy !== null ? (repoResult.directionEvaluation.directionAccuracy * 100).toFixed(1) + '%' : 'N/A'} (${repoResult.directionEvaluation.forwardMatched}/${repoResult.directionEvaluation.evaluablePairs}), TypeAcc=${repoResult.typeEvaluation.typeAccuracy !== null ? (repoResult.typeEvaluation.typeAccuracy * 100).toFixed(1) + '%' : 'N/A'} (${repoResult.typeEvaluation.exactTypeMatched}/${repoResult.typeEvaluation.matchedForwardPairs})`,
    );
    console.log(
      `  Evidence Localization:  FileInZip=${repoResult.evidenceLocalization.fileExistsInArchiveCount}/${repoResult.evidenceLocalization.totalExtractedRelationships}, PositiveLine=${repoResult.evidenceLocalization.positiveSourceLineCount}, ManifestNoLine=${repoResult.evidenceLocalization.manifestOrDatasetWithoutLineCount}, SourceMissingLine=${repoResult.evidenceLocalization.sourceCodeMissingLineCount}`,
    );
    console.log(`  Confidence Calibration: ${repoResult.confidenceCalibration.status}\n`);
  }

  // -------------------------------------------------------------------------
  // EXECUTE CRITICAL NEGATIVE TEST SUITE (NEG-01 to NEG-08)
  // -------------------------------------------------------------------------
  console.log('--- Executing Critical Negative Verification Suite (NEG-01 to NEG-08) ---');
  const negResults: NegativeTestResult[] = [];

  // NEG-01: Package collision isolation
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/auth/UserService.java',
        content: `package com.example.auth;\npublic class UserService { public void login() {} }`,
      },
      {
        path: 'src/main/java/com/example/billing/UserService.java',
        content: `package com.example.billing;\npublic class UserService { public void charge() {} }`,
      },
      {
        path: 'src/main/java/com/example/auth/AuthController.java',
        content: `package com.example.auth;\nimport com.example.auth.UserService;\npublic class AuthController {\n    private UserService svc;\n    public void run() { svc.login(); }\n}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const authSvc = out.entities.find((e) => e.name.includes('auth') || e.id.includes('auth'));
    const billingSvc = out.entities.find((e) => e.name.includes('billing') || e.id.includes('billing'));
    const authEdges = out.relationships.filter(
      (r) => r.source.includes('authcontroller') && r.target.includes('billing'),
    );
    const dur = Date.now() - start;
    const passed = !!authSvc && !!billingSvc && authEdges.length === 0;
    negResults.push({
      testId: 'NEG-01',
      name: 'Package collision isolation',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'Two UserService classes remain isolated, AuthController does NOT link to billing UserService',
      actual: `Auth: ${!!authSvc}, Billing: ${!!billingSvc}, False cross edges: ${authEdges.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-01: Package collision isolation (${dur}ms)`);
  }

  // NEG-02: Non-source files never become architecture entities
  {
    const start = Date.now();
    const files = [
      { path: 'README.md', content: '# Documentation\nOrderService -> PaymentService' },
      { path: 'doc/architecture.png', content: 'binary', isBinary: true },
      { path: 'config.json', content: '{"service": "OrderService"}' },
      { path: 'src/App.java', content: 'public class App {}' },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const fakeNodes = out.entities.filter((e) =>
      ['readme', 'architecture', 'config', 'documentation'].includes(e.name.toLowerCase()),
    );
    const dur = Date.now() - start;
    const passed = fakeNodes.length === 0;
    negResults.push({
      testId: 'NEG-02',
      name: 'Non-source file exclusion from architecture entities',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 fake architecture entities created from README, PNG, or JSON files',
      actual: `Fake entities: ${fakeNodes.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-02: Non-source file exclusion (${dur}ms)`);
  }

  // NEG-03: Comments mentioning classes never generate false edges
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/ServiceA.java',
        content: `public class ServiceA {\n    // TODO: In the future, we might call ServiceB.doSomething();\n    /* ServiceB b = null; */\n}`,
      },
      { path: 'src/ServiceB.java', content: `public class ServiceB { public void doSomething() {} }` },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const falseEdges = out.relationships.filter(
      (r) => r.source.includes('servicea') && r.target.includes('serviceb'),
    );
    const dur = Date.now() - start;
    const passed = falseEdges.length === 0;
    negResults.push({
      testId: 'NEG-03',
      name: 'Comment text exclusion from relationships',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 false relationships generated from comments mentioning ServiceB',
      actual: `False edges: ${falseEdges.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-03: Comment text exclusion (${dur}ms)`);
  }

  // NEG-04: String literals containing class names never generate false edges
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/Logger.java',
        content: `public class Logger {\n    public void log() {\n        String msg = "TargetService failed to process payload";\n    }\n}`,
      },
      { path: 'src/TargetService.java', content: `public class TargetService {}` },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const falseEdges = out.relationships.filter(
      (r) => r.source.includes('logger') && r.target.includes('targetservice'),
    );
    const dur = Date.now() - start;
    const passed = falseEdges.length === 0;
    negResults.push({
      testId: 'NEG-04',
      name: 'String literal exclusion from relationships',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 false relationships generated from string literals containing TargetService',
      actual: `False edges: ${falseEdges.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-04: String literal exclusion (${dur}ms)`);
  }

  // NEG-05: External library filtering (Python & TS)
  {
    const start = Date.now();
    const pyFiles = [
      {
        path: 'app.py',
        content: `import os\nimport sys\nimport requests\nimport pandas as pd\ndef run():\n    os.getcwd()\n    requests.get("https://example.com")\n`,
      },
    ];
    const pyOut = analyzePythonCodebase(pyFiles);
    const fakePyNodes = pyOut.entities.filter((e) =>
      ['os', 'sys', 'requests', 'pandas', 'pd'].includes(e.name.toLowerCase()),
    );
    const dur = Date.now() - start;
    const passed = fakePyNodes.length === 0;
    negResults.push({
      testId: 'NEG-05',
      name: 'External library exclusion from architecture entities',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 fake internal service entities created for os, sys, requests, or pandas',
      actual: `Fake entities: ${fakePyNodes.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-05: External library exclusion (${dur}ms)`);
  }

  // NEG-06: Cross-package access without import is rejected
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/alpha/AlphaService.java',
        content: `package com.alpha;\n// Missing import com.beta.BetaService;\npublic class AlphaService {\n    private BetaService b;\n}`,
      },
      {
        path: 'src/main/java/com/beta/BetaService.java',
        content: `package com.beta;\npublic class BetaService {}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const illegalEdges = out.relationships.filter(
      (r) => r.source.includes('alphaservice') && r.target.includes('betaservice'),
    );
    const dur = Date.now() - start;
    const passed = illegalEdges.length === 0;
    negResults.push({
      testId: 'NEG-06',
      name: 'Cross-package access without import rejection',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 relationships generated when import is missing across packages',
      actual: `Illegal edges: ${illegalEdges.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-06: Cross-package unimported access rejection (${dur}ms)`);
  }

  // NEG-07: Subpackage symbols are not visible to parent package
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/ParentService.java',
        content: `package com.example;\npublic class ParentService {\n    private SubService sub;\n}`,
      },
      {
        path: 'src/main/java/com/example/sub/SubService.java',
        content: `package com.example.sub;\npublic class SubService {}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const subEdges = out.relationships.filter(
      (r) => r.source.includes('parentservice') && r.target.includes('subservice'),
    );
    const dur = Date.now() - start;
    const passed = subEdges.length === 0;
    negResults.push({
      testId: 'NEG-07',
      name: 'Subpackage symbol isolation',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 relationships generated between parent package and subpackage without explicit import',
      actual: `Subpackage edges: ${subEdges.length}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-07: Subpackage symbol isolation (${dur}ms)`);
  }

  // NEG-08: Dynamic import resilience without hallucinating fake nodes
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/loader.ts',
        content: `export async function load(dynamicName: string) {\n  const mod = await import(dynamicName);\n}`,
      },
    ];
    const out = analyzeTypeScriptCodebase(files);
    const fakeNodes = out.entities.filter((e) => e.name.toLowerCase().includes('dynamicname'));
    const unres = out.unresolvedSymbols.filter((u) => u.sourceFile.includes('loader.ts'));
    const dur = Date.now() - start;
    const passed = fakeNodes.length === 0 && unres.length > 0;
    negResults.push({
      testId: 'NEG-08',
      name: 'Non-literal dynamic import resilience',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'Dynamic import expression recorded in unresolvedSymbols, 0 fake nodes created',
      actual: `Fake nodes: ${fakeNodes.length}, Unresolved recorded: ${unres.length > 0}`,
      durationMs: dur,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-08: Dynamic import resilience (${dur}ms)`);
  }

  const allNegPassed = negResults.every((r) => r.status === 'PASS');
  console.log(`\n===================================================================`);
  console.log(`NEGATIVE SUITE SUMMARY: ${negResults.filter((r) => r.status === 'PASS').length}/${negResults.length} PASSED`);
  console.log(`ALL NEGATIVE TESTS PASSED: ${allNegPassed}`);
  console.log(`===================================================================\n`);

  const n = Math.max(1, evaluationResults.length);
  const macroAvg = (pick: (r: RepositoryEvaluationResult) => number) =>
    Number((evaluationResults.reduce((acc, r) => acc + pick(r), 0) / n).toFixed(4));

  const outputReport = {
    evaluationTimestamp: new Date().toISOString(),
    methodology: {
      benchmarkVersion: 'phase7-set-based-ir-v1',
      groundTruthIndependenceStatus: 'NOT_INDEPENDENT (internally authored ground truth preserved unchanged)',
      zeroDenominatorConvention:
        'precision = 1.0 when tp+fp===0 and fn===0 else 0.0; recall = 1.0 when tp+fn===0 and fp===0 else 0.0; f1 = (2*P*R)/(P+R) when P+R>0 else 0.0',
      matchingRules: [
        'Strict canonical matching uses exact slugified entity ID or exact normalized name (1-to-1 greedy assignment). Zero unrestricted substring matching.',
        'Alias-aware matching adds (a) canonical HTTP method + normalized route parameter equivalence via canonicalApiEndpointId for API entities and (b) explicit profile aliases (e.g. proxy <-> nginx-proxy for nodejs_microservice).',
        'Relationship pair metrics require matching source, target, and direction over unique directed pairs; exact typed metrics additionally require exact RelationshipType equality.',
      ],
    },
    evaluatorSelfTests: selfTests,
    metricsByRepository: evaluationResults,
    negativeTests: negResults,
    summary: {
      macroStrictEntityPrecision: macroAvg((r) => r.strictEntityMatching.precision),
      macroStrictEntityRecall: macroAvg((r) => r.strictEntityMatching.recall),
      macroStrictEntityF1: macroAvg((r) => r.strictEntityMatching.f1),
      macroAliasAwareEntityPrecision: macroAvg((r) => r.aliasAwareEntityMatching.precision),
      macroAliasAwareEntityRecall: macroAvg((r) => r.aliasAwareEntityMatching.recall),
      macroAliasAwareEntityF1: macroAvg((r) => r.aliasAwareEntityMatching.f1),
      macroAliasAwareRelPairPrecision: macroAvg((r) => r.relationshipPairEvaluation.aliasAware.precision),
      macroAliasAwareRelPairRecall: macroAvg((r) => r.relationshipPairEvaluation.aliasAware.recall),
      macroAliasAwareRelTypedPrecision: macroAvg((r) => r.exactTypedRelationshipEvaluation.aliasAware.precision),
      macroAliasAwareRelTypedRecall: macroAvg((r) => r.exactTypedRelationshipEvaluation.aliasAware.recall),
      negativeTestsPassed: negResults.filter((r) => r.status === 'PASS').length,
      negativeTestsTotal: negResults.length,
    },
  };

  const resultsPath = path.join(process.cwd(), 'reports', 'reconstruction-accuracy-results.json');
  fs.writeFileSync(resultsPath, JSON.stringify(outputReport, null, 2));
  console.log(`Results successfully saved to: ${resultsPath}`);
}

const isEntrypoint = (() => {
  const argv1 = process.argv[1] || '';
  return argv1.endsWith('evaluate_accuracy.ts') || argv1.endsWith('evaluate_accuracy');
})();

if (isEntrypoint) {
  runEvaluation().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
