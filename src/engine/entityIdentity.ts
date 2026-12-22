import type { ArchitectureEntity, SourceEvidence } from '../types/architecture';

/**
 * Deterministic ID sanitizer shared across all TraceIQ extractors.
 * Lowercases, converts non-alphanumerics to '-', collapses consecutive hyphens,
 * and trims leading/trailing hyphens.
 */
export function sanitizeId(raw: string): string {
  return (
    (raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'component'
  );
}

/**
 * Deterministic 32-bit FNV-1a hash encoded as 5 lowercase hex chars.
 */
function shortHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 5);
}

/**
 * Normalizes an HTTP route path string:
 * - Trims whitespace and removes duplicate slashes
 * - Ensures leading '/' and strips trailing '/' (except root '/')
 * - Normalizes Express (:param), Flask (<type:param>/<param>), and JAX-RS/Spring ({param}) params cleanly
 */
export function normalizeRoutePath(rawRoute: string): string {
  let route = (rawRoute || '').trim();
  if (!route) return '/';
  route = route.replace(/\/{2,}/g, '/');
  if (!route.startsWith('/')) {
    route = `/${route}`;
  }
  if (route.length > 1 && route.endsWith('/')) {
    route = route.slice(0, -1);
  }
  return route;
}

/**
 * Normalizes HTTP verb into canonical uppercase REST method.
 */
export function normalizeHttpMethod(method?: string): string {
  const raw = (method || 'GET').trim().toUpperCase();
  if (!raw || raw === 'REQUEST' || raw === 'ANY') return 'GET';
  return raw;
}

/**
 * Generates a single canonical deterministic API endpoint identity shared across all analyzers
 * (Java/Maven, Python/FastAPI/Flask, TS/Express/NestJS, generic extractor).
 *
 * Properties:
 * - Identical routes discovered by multiple extractors map to the exact same canonical ID.
 * - Distinct HTTP methods on the same route remain distinct (e.g. GET vs DELETE).
 * - Path parameters ({id}, :id, <int:id>) normalize consistently to 'param-<name>' so they never collide with literal segments (e.g. '/users/{id}' vs '/users/id').
 * - Hyphenated segments and deep nested routes > 60 chars preserve uniqueness via deterministic hash suffix instead of blind prefix truncation.
 */
export function canonicalApiEndpointId(
  method: string,
  rawRoute: string,
): { id: string; method: string; route: string } {
  const normVerb = normalizeHttpMethod(method);
  const normRoute = normalizeRoutePath(rawRoute);

  const rawSegments = normRoute === '/' ? [] : normRoute.slice(1).split('/').filter(Boolean);
  let hasEmbeddedHyphen = false;
  const canonicalPathSegments: string[] = [];

  const slugSegments =
    rawSegments.length === 0
      ? ['root']
      : rawSegments.map((seg) => {
          // Spring/OpenAPI {id}
          const curlyMatch = seg.match(/^\{([A-Za-z0-9_.-]+)(?::[^}]*)?\}$/);
          if (curlyMatch) {
            const pSlug = curlyMatch[1].toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '') || 'param';
            canonicalPathSegments.push(`{${pSlug}}`);
            return `param-${pSlug}`;
          }
          // Express :id
          const colonMatch = seg.match(/^:([A-Za-z0-9_.-]+)$/);
          if (colonMatch) {
            const pSlug = colonMatch[1].toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '') || 'param';
            canonicalPathSegments.push(`{${pSlug}}`);
            return `param-${pSlug}`;
          }
          // Flask <int:id> or <id>
          const angleMatch = seg.match(/^<(?:[A-Za-z0-9_]+:)?([A-Za-z0-9_.-]+)>$/);
          if (angleMatch) {
            const pSlug = angleMatch[1].toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '') || 'param';
            canonicalPathSegments.push(`{${pSlug}}`);
            return `param-${pSlug}`;
          }

          if (seg.includes('-')) {
            hasEmbeddedHyphen = true;
          }
          const litSlug =
            seg
              .toLowerCase()
              .replace(/[^a-z0-9_-]/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-+|-+$/g, '') || 'seg';
          canonicalPathSegments.push(litSlug);
          return litSlug;
        });

  const canonicalRouteKey = canonicalPathSegments.length === 0 ? '/' : `/${canonicalPathSegments.join('/')}`;
  const verbSlug = normVerb.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const baseSlug = `api-${verbSlug}-${slugSegments.join('-')}`
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  // Keep clean compact IDs for simple literal routes while guaranteeing collision-freedom
  // when segments contain internal hyphens (/a-b vs /a/b) or long paths exceed 60 chars.
  const id =
    !hasEmbeddedHyphen && baseSlug.length <= 60
      ? baseSlug
      : `${baseSlug.slice(0, 54).replace(/-+$/, '')}-${shortHash(`${normVerb}:${canonicalRouteKey}`)}`;

  return {
    id,
    method: normVerb,
    route: normRoute,
  };
}

/**
 * Merges an incoming SourceEvidence record into an existing entity's provenance list
 * without losing discovery details from multiple analyzers.
 */
export function appendEntityEvidence(existing: ArchitectureEntity, incoming?: SourceEvidence): void {
  if (!incoming) return;
  if (!existing.evidenceList) {
    existing.evidenceList = existing.sourceEvidence ? [{ ...existing.sourceEvidence }] : [];
  }
  const keyOf = (ev: SourceEvidence) =>
    `${ev.file || ''}::${ev.line || 0}::${ev.method || ev.extractionMethod || ''}`;
  const seen = new Set(existing.evidenceList.map(keyOf));
  if (existing.sourceEvidence && !seen.has(keyOf(existing.sourceEvidence))) {
    existing.evidenceList.unshift({ ...existing.sourceEvidence });
    seen.add(keyOf(existing.sourceEvidence));
  }
  const incKey = keyOf(incoming);
  if (!seen.has(incKey)) {
    existing.evidenceList.push({ ...incoming });
  }
  if (!existing.sourceEvidence) {
    existing.sourceEvidence = incoming;
  }
}
