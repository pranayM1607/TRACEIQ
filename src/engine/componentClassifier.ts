import type { ArchitectureEntity, ComponentRoleCategory } from '../types/architecture';

export interface ComponentClassification {
  component_category: ComponentRoleCategory;
  is_runtime_component: boolean;
  operational_spof_eligible: boolean;
  classification_reason: string;
}

const DATA_MODEL_ROLES = new Set(['entity', 'dto', 'model', 'pojo', 'domain', 'schema']);
const LIBRARY_ROLES = new Set(['library', 'generated', 'utility', 'helper']);

/**
 * Evidence-based classifier separating runtime deployable services/datastores/external systems
 * from compile-time or in-process code artifacts (POJOs/DTOs, type files, libraries, UI components, API declarations).
 *
 * Synthetic blueprints or explicit 'Service'/'Database'/'External System' nodes without non-runtime
 * artifact evidence remain eligible runtime components so user-provided models continue working as expected.
 */
export function classifyComponent(entity: ArchitectureEntity): ComponentClassification {
  if (
    entity.component_category &&
    typeof entity.is_runtime_component === 'boolean' &&
    typeof entity.operational_spof_eligible === 'boolean'
  ) {
    return {
      component_category: entity.component_category,
      is_runtime_component: entity.is_runtime_component,
      operational_spof_eligible: entity.operational_spof_eligible,
      classification_reason:
        entity.classification_reason || `Classified as ${entity.component_category}.`,
    };
  }

  const meta = entity.metadata || {};
  const role = String(meta.role || '').trim().toLowerCase();
  const kind = String(meta.kind || '').trim().toLowerCase();
  const filePath = String(meta.filePath || entity.sourceEvidence?.file || '').replace(/\\/g, '/').toLowerCase();
  const stem = (filePath.split('/').pop() || '').replace(/\.[^.]+$/, '');
  const tech = String(entity.technology || '').toLowerCase();
  const annotations: string[] = Array.isArray(meta.annotations)
    ? meta.annotations.map((a: any) => String(a).toLowerCase())
    : [];
  const lowerId = (entity.id || '').toLowerCase();

  // 1. Datastores & External Systems
  if (entity.type === 'Database') {
    return {
      component_category: 'DATASTORE',
      is_runtime_component: true,
      operational_spof_eligible: true,
      classification_reason: `Database resource (${entity.technology || 'Datastore'}).`,
    };
  }
  if (entity.type === 'External System') {
    return {
      component_category: 'EXTERNAL_SYSTEM',
      is_runtime_component: true,
      operational_spof_eligible: true,
      classification_reason: `External runtime dependency (${entity.technology || 'External API'}).`,
    };
  }

  // 2. Declared API Endpoints
  if (entity.type === 'API') {
    return {
      component_category: 'API_ENDPOINT',
      is_runtime_component: false,
      operational_spof_eligible: false,
      classification_reason: 'Declared HTTP/API endpoint contract exposed by a controller or router.',
    };
  }

  // 3. Explicit Runtime Service markers (Spring stereotypes, Docker/K8s/Server/Proxy entrypoints)
  const hasExplicitRuntimeRole =
    Boolean(meta.runtime) ||
    role === 'controller' ||
    role === 'service' ||
    role === 'repository' ||
    role === 'dbcontext' ||
    role === 'middleware' ||
    role === 'consumer' ||
    annotations.some((a) =>
      ['restcontroller', 'controller', 'apicontroller', 'service', 'repository', 'dubboservice', 'springbootapplication'].includes(a),
    ) ||
    tech.includes('asp.net') ||
    tech.includes('.net') ||
    tech.includes('ef core') ||
    tech.includes('entity framework') ||
    tech.includes('masstransit') ||
    tech.includes('mediatr') ||
    tech.includes('gin') ||
    tech.includes('gorm') ||
    tech.includes('go http') ||
    tech.includes('go worker') ||
    tech.includes('go service') ||
    tech.includes('go repository') ||
    tech.includes('fastapi') ||
    tech.includes('flask') ||
    tech.includes('express') ||
    tech.includes('nestjs') ||
    tech.includes('spring boot') ||
    tech.includes('spring data jpa') ||
    tech.includes('dubbo') ||
    tech.includes('celery') ||
    tech.includes('docker') ||
    tech.includes('kubernetes') ||
    tech.includes('envoy') ||
    tech.includes('kong') ||
    tech.includes('proxy') ||
    tech.includes('grpc');

  // 4. Configuration Artifacts (only non-Service/Application artifacts or explicit config role/tech)
  if (
    role === 'config' ||
    tech.includes('configuration') ||
    (/\.(properties|ya?ml|toml|ini|env)$/.test(filePath) &&
      entity.type !== 'Service' &&
      entity.type !== 'Application' &&
      !hasExplicitRuntimeRole)
  ) {
    return {
      component_category: 'CONFIG_ARTIFACT',
      is_runtime_component: false,
      operational_spof_eligible: false,
      classification_reason: `Configuration artifact (${filePath || entity.technology}).`,
    };
  }

  // 5. Data Models, JPA Entities, and DTOs
  const hasEntityAnnotation = annotations.some((a) =>
    ['entity', 'table', 'embeddable', 'mappedsuperclass', 'document', 'data', 'value'].includes(a),
  );
  const inDataModelPath =
    /(?:^|\/)(?:entity|entities|dto|dtos|model|models|pojo|domain|schemas?)(?:\/|$)/.test(filePath);
  if (
    !hasExplicitRuntimeRole &&
    (DATA_MODEL_ROLES.has(role) ||
      hasEntityAnnotation ||
      kind === 'record' ||
      tech.includes('domain entity') ||
      tech.includes('dto') ||
      (inDataModelPath && (tech.includes('java') || tech.includes('c#') || tech.includes('go'))))
  ) {
    return {
      component_category: 'DATA_MODEL_DTO',
      is_runtime_component: false,
      operational_spof_eligible: false,
      classification_reason: `In-process data model / DTO / @Entity artifact (${filePath || entity.name}).`,
    };
  }

  // 6. Generated Code, Libraries, and Utility Helpers (e.g. *_pb2, logger, utils, entity.type === 'Library')
  const isGeneratedProto =
    /(?:_pb2(?:_grpc)?|\.pb)$/.test(stem) ||
    lowerId.includes('_pb2') ||
    tech.includes('protobuf');
  const isLoggerOrUtilStem =
    /^(?:logger|logging|utils?|helpers?|constants?)$/.test(stem) ||
    lowerId === 'logger-service' ||
    /^exportutils/.test(stem);
  if (
    entity.type === 'Library' ||
    LIBRARY_ROLES.has(role) ||
    isGeneratedProto ||
    (isLoggerOrUtilStem && !hasExplicitRuntimeRole)
  ) {
    return {
      component_category: 'LIBRARY_GENERATED',
      is_runtime_component: false,
      operational_spof_eligible: false,
      classification_reason: isGeneratedProto
        ? `Generated gRPC/Protobuf stub module (${filePath || entity.name}).`
        : `Library or shared utility helper (${filePath || entity.name}).`,
    };
  }

  // 7. Frontend / Browser UI Components
  if (
    role === 'ui_component' ||
    tech.includes('react component') ||
    tech.includes('vue component') ||
    tech.includes('angular component')
  ) {
    return {
      component_category: 'UI_COMPONENT',
      is_runtime_component: false,
      operational_spof_eligible: false,
      classification_reason: `Client UI component module (${filePath || entity.name}) bundled into frontend asset.`,
    };
  }

  // 8. Pure Source Modules, Interfaces, and Type Definitions
  const isTypeModule =
    stem === 'types' ||
    stem === 'interfaces' ||
    filePath.endsWith('.d.ts') ||
    tech.includes('type definitions');
  const isJavaInterface = kind === 'interface' && !hasExplicitRuntimeRole;
  if (
    (entity.type === 'Module' && !hasExplicitRuntimeRole) ||
    isTypeModule ||
    isJavaInterface
  ) {
    return {
      component_category: 'SOURCE_MODULE',
      is_runtime_component: false,
      operational_spof_eligible: false,
      classification_reason: isTypeModule
        ? `Compile-time type/interface module (${filePath || entity.name}).`
        : `Source module / interface declaration (${filePath || entity.name}).`,
    };
  }

  // 9. Runtime Service / Process / Application
  return {
    component_category: 'RUNTIME_SERVICE',
    is_runtime_component: true,
    operational_spof_eligible: true,
    classification_reason:
      entity.component_category === 'RUNTIME_SERVICE' && entity.classification_reason
        ? entity.classification_reason
        : `Runtime service/process component (${entity.technology || entity.type}).`,
  };
}

/**
 * Returns a shallow-enriched entity carrying deterministic evidence-based classification fields
 * without removing or altering the entity's identity.
 */
export function ensureEntityClassification(entity: ArchitectureEntity): ArchitectureEntity {
  if (
    entity.component_category &&
    typeof entity.is_runtime_component === 'boolean' &&
    typeof entity.operational_spof_eligible === 'boolean'
  ) {
    return entity;
  }
  const c = classifyComponent(entity);
  return {
    ...entity,
    component_category: c.component_category,
    is_runtime_component: c.is_runtime_component,
    operational_spof_eligible: c.operational_spof_eligible,
    classification_reason: entity.classification_reason || c.classification_reason,
  };
}
