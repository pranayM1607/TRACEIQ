import type {
  ArchitectureModel,
  ArchitectureRelationship,
} from '../types/architecture';

export type ProjectionCategory = 'dependency' | 'containment' | 'apiExposure' | 'other';

export interface GraphProjections {
  dependency: ArchitectureRelationship[];
  containment: ArchitectureRelationship[];
  apiExposure: ArchitectureRelationship[];
  other: ArchitectureRelationship[];
  summary: {
    totalCount: number;
    dependencyCount: number;
    containmentCount: number;
    apiExposureCount: number;
    otherCount: number;
    breakdown: Record<string, number>;
  };
}

/**
 * Normalizes relationship type strings for robust case-insensitive comparison.
 */
function normalizeRelType(typeStr?: string): string {
  if (!typeStr) return '';
  return typeStr.trim().toUpperCase();
}

/**
 * Standardized semantic classifications for architectural relationships.
 * 
 * - DEPENDENCY: Represents operational or static dependency where source depends on/calls/uses target.
 * - CONTAINMENT: Represents structural composition (parent module contains child class/module).
 * - API_EXPOSURE: Represents endpoint/route declaration (controller exposes HTTP route).
 * - OTHER: Represents non-dependency metadata, type references, or unrecognized custom relations.
 */
export const DEPENDENCY_RELATIONSHIP_TYPES = new Set<string>([
  'CALLS',
  'USES',
  'DEPENDS_ON',
  'CONNECTS_TO',
  'QUERIES',
  'LOADS',
  'IMPORTS',
  'PUBLISHES',
  'SUBSCRIBES',
]);

export const CONTAINMENT_RELATIONSHIP_TYPES = new Set<string>([
  'CONTAINS',
]);

export const API_EXPOSURE_RELATIONSHIP_TYPES = new Set<string>([
  'EXPOSES',
  'EXPOSES_ROUTE',
]);

/**
 * Service for projecting architectural relationships into semantically distinct graph views
 * without modifying or mutating the original architecture model.
 */
export class GraphProjectionService {
  /**
   * Classifies a single relationship into its primary semantic projection category.
   */
  static classifyRelationship(rel: ArchitectureRelationship | string): ProjectionCategory {
    const rawType = typeof rel === 'string' ? rel : rel.type;
    const norm = normalizeRelType(rawType);

    if (DEPENDENCY_RELATIONSHIP_TYPES.has(norm)) {
      return 'dependency';
    }
    if (CONTAINMENT_RELATIONSHIP_TYPES.has(norm)) {
      return 'containment';
    }
    if (API_EXPOSURE_RELATIONSHIP_TYPES.has(norm)) {
      return 'apiExposure';
    }
    return 'other';
  }

  /**
   * Evaluates all relationships in an architecture model or relationship array
   * and groups them into immutable derived projection views.
   * GUARANTEE: Does not mutate the input array or relationships.
   */
  static projectRelationships(relationships: ArchitectureRelationship[] = []): GraphProjections {
    const dependency: ArchitectureRelationship[] = [];
    const containment: ArchitectureRelationship[] = [];
    const apiExposure: ArchitectureRelationship[] = [];
    const other: ArchitectureRelationship[] = [];
    const breakdown: Record<string, number> = {};

    for (const rel of relationships) {
      const rawType = rel.type || 'UNKNOWN';
      breakdown[rawType] = (breakdown[rawType] || 0) + 1;

      const category = this.classifyRelationship(rel);
      switch (category) {
        case 'dependency':
          dependency.push(rel);
          break;
        case 'containment':
          containment.push(rel);
          break;
        case 'apiExposure':
          apiExposure.push(rel);
          break;
        case 'other':
        default:
          other.push(rel);
          break;
      }
    }

    return {
      dependency,
      containment,
      apiExposure,
      other,
      summary: {
        totalCount: relationships.length,
        dependencyCount: dependency.length,
        containmentCount: containment.length,
        apiExposureCount: apiExposure.length,
        otherCount: other.length,
        breakdown,
      },
    };
  }

  /**
   * Returns only dependency-bearing relationships from an architecture model.
   */
  static getDependencyRelationships(model: ArchitectureModel): ArchitectureRelationship[] {
    return this.projectRelationships(model.relationships || []).dependency;
  }

  /**
   * Returns only structural containment relationships from an architecture model.
   */
  static getContainmentRelationships(model: ArchitectureModel): ArchitectureRelationship[] {
    return this.projectRelationships(model.relationships || []).containment;
  }

  /**
   * Returns only API surface / endpoint exposure relationships from an architecture model.
   */
  static getApiExposureRelationships(model: ArchitectureModel): ArchitectureRelationship[] {
    return this.projectRelationships(model.relationships || []).apiExposure;
  }

  /**
   * Returns unclassified or non-dependency relationships from an architecture model.
   */
  static getOtherRelationships(model: ArchitectureModel): ArchitectureRelationship[] {
    return this.projectRelationships(model.relationships || []).other;
  }

  static isDependencyRelationship(rel: ArchitectureRelationship | string): boolean {
    return this.classifyRelationship(rel) === 'dependency';
  }

  static isContainmentRelationship(rel: ArchitectureRelationship | string): boolean {
    return this.classifyRelationship(rel) === 'containment';
  }

  static isApiExposureRelationship(rel: ArchitectureRelationship | string): boolean {
    return this.classifyRelationship(rel) === 'apiExposure';
  }
}
