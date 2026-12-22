import type { ArchitectureModel, ChangeSimulationResult } from '../types/architecture';
import { Objective2AnalysisEngine } from '../engine/objective2AnalysisEngine';
import { cloneArchitectureModel } from '../engine/architectureDiffEngine';
import {
  TRACEIQ_REPORT_SCHEMA_VERSION,
  type StoredAnalysisRecord,
} from './reportTypes';

const HISTORY_STORAGE_KEY = 'traceiq.report.history.v1';
const MAX_HISTORY_RECORDS = 15;

let memoryFallbackStore: StoredAnalysisRecord[] = [];

export function computeModelFingerprint(model: ArchitectureModel): string {
  const entKeys = (model.entities || [])
    .map((e) => `${e.id}:${e.name}:${e.type}`)
    .sort()
    .join('|');
  const relKeys = (model.relationships || [])
    .map((r) => `${r.source}->${r.target}:${r.type}`)
    .sort()
    .join('|');
  const raw = `${model.systemName || ''}::${model.version || ''}::${entKeys}::${relKeys}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16)}`;
}

function readRawHistory(): StoredAnalysisRecord[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [...memoryFallbackStore];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item) =>
            item &&
            typeof item.recordId === 'string' &&
            item.model &&
            Array.isArray(item.model.entities) &&
            Array.isArray(item.model.relationships)
        );
      }
    }
  } catch {
    // Fallback to memory store if localStorage blocked or malformed
  }
  return [...memoryFallbackStore];
}

function writeRawHistory(records: StoredAnalysisRecord[]): void {
  const trimmed = records.slice(0, MAX_HISTORY_RECORDS);
  memoryFallbackStore = trimmed;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore storage quota errors cleanly; memoryFallbackStore still holds records
  }
}

export function listAnalysisHistory(): StoredAnalysisRecord[] {
  return readRawHistory();
}

export function saveAnalysisSnapshot(
  model: ArchitectureModel,
  options?: {
    label?: string;
    simulationResult?: ChangeSimulationResult | null;
  }
): StoredAnalysisRecord {
  const existing = readRawHistory();
  const cloned = cloneArchitectureModel(model);
  // Keep snapshot compact for localStorage without altering entities/relationships/metadata
  if (cloned.rawJsonString && cloned.rawJsonString.length > 50000) {
    cloned.rawJsonString = undefined;
  }
  if (cloned.originalJsonPayload) {
    cloned.originalJsonPayload = undefined;
  }
  if (cloned.inventory && cloned.inventory.files && cloned.inventory.files.length > 250) {
    cloned.inventory = {
      ...cloned.inventory,
      files: cloned.inventory.files.slice(0, 250),
    };
  }

  const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'history-snapshot');
  const riskScore = Math.round(analysis.system_risk?.score ?? 0);
  const riskLevel = analysis.system_risk?.risk_level ?? 'LOW';
  const fingerprint = computeModelFingerprint(model);
  const nowIso = new Date().toISOString();

  const record: StoredAnalysisRecord = {
    recordId: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    schemaVersion: TRACEIQ_REPORT_SCHEMA_VERSION,
    label:
      options?.label ||
      `${model.systemName} (v${model.version || '1.0.0'} • ${model.entities.length} nodes, Risk ${riskScore})`,
    savedAt: nowIso,
    fingerprint,
    model: cloned,
    simulationResult: options?.simulationResult || null,
    overallRiskScore: riskScore,
    riskLevel,
  };

  // Deduplicate if top entry has identical inputIdentity ID
  const filtered = existing.filter((r) => {
    const curId = model.inputIdentity?.id;
    if (curId && r.model?.inputIdentity?.id === curId) {
      return false;
    }
    return true;
  });

  writeRawHistory([record, ...filtered]);
  return record;
}

export function getSelectablePreviousBaselines(currentModel: ArchitectureModel): StoredAnalysisRecord[] {
  const currentIdentityId = currentModel.inputIdentity?.id;
  const currentFingerprint = computeModelFingerprint(currentModel);

  return readRawHistory().filter((rec) => {
    // Never silently present the identical current snapshot as a prior version
    if (currentIdentityId && rec.model?.inputIdentity?.id === currentIdentityId) {
      return false;
    }
    if (
      rec.fingerprint === currentFingerprint &&
      rec.model?.extractedAt === currentModel.extractedAt
    ) {
      return false;
    }
    return true;
  });
}

export function deleteAnalysisSnapshot(recordId: string): void {
  const remaining = readRawHistory().filter((r) => r.recordId !== recordId);
  writeRawHistory(remaining);
}

export function clearAnalysisHistory(): void {
  writeRawHistory([]);
}
