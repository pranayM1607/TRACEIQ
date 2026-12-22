import { GraphProjectionService } from '../src/engine/graphProjectionService';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import type { ArchitectureModel, ArchitectureRelationship } from '../src/types/architecture';

interface TopologyTestCase {
  id: number;
  name: string;
  relationships: ArchitectureRelationship[];
  expected: {
    dependencyCount: number;
    containmentCount: number;
    apiExposureCount: number;
    otherCount: number;
    totalCount: number;
  };
}

const testCases: TopologyTestCase[] = [
  {
    id: 1,
    name: 'CALLS (Dependency)',
    relationships: [
      { id: 'r1', source: 'order-service', target: 'payment-service', type: 'CALLS' },
    ],
    expected: { dependencyCount: 1, containmentCount: 0, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 2,
    name: 'USES (Dependency)',
    relationships: [
      { id: 'r2', source: 'auth-service', target: 'jwt-util', type: 'USES' },
    ],
    expected: { dependencyCount: 1, containmentCount: 0, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 3,
    name: 'DEPENDS_ON (Dependency)',
    relationships: [
      { id: 'r3', source: 'web-frontend', target: 'api-gateway', type: 'DEPENDS_ON' },
    ],
    expected: { dependencyCount: 1, containmentCount: 0, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 4,
    name: 'CONNECTS_TO (Dependency)',
    relationships: [
      { id: 'r4', source: 'worker', target: 'redis-queue', type: 'CONNECTS_TO' },
    ],
    expected: { dependencyCount: 1, containmentCount: 0, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 5,
    name: 'QUERIES (Dependency)',
    relationships: [
      { id: 'r5', source: 'report-service', target: 'analytics-db', type: 'QUERIES' },
    ],
    expected: { dependencyCount: 1, containmentCount: 0, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 6,
    name: 'LOADS (Dependency)',
    relationships: [
      { id: 'r6', source: 'core-app', target: 'plugin-loader', type: 'LOADS' },
    ],
    expected: { dependencyCount: 1, containmentCount: 0, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 7,
    name: 'CONTAINS (Containment)',
    relationships: [
      { id: 'r7', source: 'root-repo', target: 'billing-module', type: 'CONTAINS' },
    ],
    expected: { dependencyCount: 0, containmentCount: 1, apiExposureCount: 0, otherCount: 0, totalCount: 1 },
  },
  {
    id: 8,
    name: 'EXPOSES (API Exposure)',
    relationships: [
      { id: 'r8', source: 'user-service', target: '/api/v1/users', type: 'EXPOSES' },
      { id: 'r8b', source: 'order-service', target: '/api/v1/orders', type: 'EXPOSES_ROUTE' },
    ],
    expected: { dependencyCount: 0, containmentCount: 0, apiExposureCount: 2, otherCount: 0, totalCount: 2 },
  },
  {
    id: 9,
    name: 'Mixed Graph (All Projections)',
    relationships: [
      { id: 'm1', source: 'frontend', target: 'backend', type: 'CALLS' },
      { id: 'm2', source: 'backend', target: 'database', type: 'QUERIES' },
      { id: 'm3', source: 'backend', target: 'config', type: 'IMPORTS' },
      { id: 'm4', source: 'root', target: 'backend', type: 'CONTAINS' },
      { id: 'm5', source: 'backend', target: '/health', type: 'EXPOSES' },
      { id: 'm6', source: 'backend', target: '/metrics', type: 'EXPOSES_ROUTE' },
      { id: 'm7', source: 'backend', target: 'audit-log', type: 'CUSTOM_AUDIT' },
    ],
    expected: { dependencyCount: 3, containmentCount: 1, apiExposureCount: 2, otherCount: 1, totalCount: 7 },
  },
  {
    id: 10,
    name: 'Unknown / Custom Types (Preserved in Other)',
    relationships: [
      { id: 'u1', source: 'nodeA', target: 'nodeB', type: 'NOTIFIES' },
      { id: 'u2', source: 'nodeB', target: 'nodeC', type: 'INHERITS_FROM' },
      { id: 'u3', source: 'nodeC', target: 'nodeD', type: 'RANDOM_CUSTOM_RELATION' },
    ],
    expected: { dependencyCount: 0, containmentCount: 0, apiExposureCount: 0, otherCount: 3, totalCount: 3 },
  },
];

console.log('=== TRACEIQ PHASE 1 GRAPH PROJECTION VERIFICATION SUITE ===\n');

let allPassed = true;

for (const tc of testCases) {
  const result = GraphProjectionService.projectRelationships(tc.relationships);
  const s = result.summary;

  const passed =
    s.dependencyCount === tc.expected.dependencyCount &&
    s.containmentCount === tc.expected.containmentCount &&
    s.apiExposureCount === tc.expected.apiExposureCount &&
    s.otherCount === tc.expected.otherCount &&
    s.totalCount === tc.expected.totalCount &&
    s.totalCount === s.dependencyCount + s.containmentCount + s.apiExposureCount + s.otherCount;

  if (passed) {
    console.log(`[PASS] Case ${tc.id}: ${tc.name}`);
    console.log(`       Counts -> dep: ${s.dependencyCount}, cont: ${s.containmentCount}, api: ${s.apiExposureCount}, other: ${s.otherCount}, total: ${s.totalCount}`);
  } else {
    console.error(`[FAIL] Case ${tc.id}: ${tc.name}`);
    console.error(`       Expected:`, tc.expected);
    console.error(`       Actual:`, s);
    allPassed = false;
  }
}

// Additional test: Metadata and Object Reference Retention
console.log('\n--- Invariance & Metadata Retention Test ---');
const metaRel: ArchitectureRelationship = {
  id: 'rel-meta-1',
  source: 'service-a',
  target: 'service-b',
  type: 'CALLS',
  confidence: 0.95,
  sourceEvidence: {
    file: 'src/main.ts',
    lineRange: '10-25',
    method: 'AST Parser',
    evidenceSnippet: 'apiClient.post("/data")',
  },
};

const metaProjections = GraphProjectionService.projectRelationships([metaRel]);
const preservedRel = metaProjections.dependency[0];

const metaPassed =
  preservedRel.id === metaRel.id &&
  preservedRel.source === metaRel.source &&
  preservedRel.target === metaRel.target &&
  preservedRel.type === metaRel.type &&
  preservedRel.confidence === metaRel.confidence &&
  preservedRel.sourceEvidence?.file === 'src/main.ts' &&
  preservedRel.sourceEvidence?.lineRange === '10-25' &&
  preservedRel.sourceEvidence?.method === 'AST Parser' &&
  preservedRel.sourceEvidence?.evidenceSnippet === 'apiClient.post("/data")';

if (metaPassed) {
  console.log('[PASS] Full metadata, provenance, line numbers, and confidence retained across projection');
} else {
  console.error('[FAIL] Metadata dropped or corrupted during projection');
  allPassed = false;
}

// Additional test: Objective2 Isolation (Containment does not pollute dependency graph)
console.log('\n--- Objective2 Graph Isolation Test ---');
const testModel: ArchitectureModel = {
  id: 'model-test',
  systemName: 'IsolationTestApp',
  version: '1.0.0',
  entities: [
    { id: 'repo', name: 'Repo Root', type: 'Repository' },
    { id: 'svc-a', name: 'Service A', type: 'Service' },
    { id: 'svc-b', name: 'Service B', type: 'Service' },
    { id: 'endpoint', name: '/login', type: 'API' },
  ],
  relationships: [
    { id: 'r-cont-1', source: 'repo', target: 'svc-a', type: 'CONTAINS' },
    { id: 'r-cont-2', source: 'repo', target: 'svc-b', type: 'CONTAINS' },
    { id: 'r-api-1', source: 'svc-a', target: 'endpoint', type: 'EXPOSES' },
    { id: 'r-dep-1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
  ],
};

const analysis = Objective2AnalysisEngine.analyzeArchitecture(testModel);

// In the dependency graph:
// repo should have degree 0 (since it only has CONTAINS edges)
// endpoint should have degree 0 (since it only has EXPOSES edges)
// svc-a has out-degree 1 (CALLS svc-b)
// svc-b has in-degree 1 (called by svc-a)
const repoMetrics = analysis.component_metrics['repo'];
const endpointMetrics = analysis.component_metrics['endpoint'];
const svcA_Metrics = analysis.component_metrics['svc-a'];
const svcB_Metrics = analysis.component_metrics['svc-b'];

const isolationPassed =
  repoMetrics && repoMetrics.in_degree === 0 && repoMetrics.out_degree === 0 &&
  endpointMetrics && endpointMetrics.in_degree === 0 && endpointMetrics.out_degree === 0 &&
  svcA_Metrics && svcA_Metrics.out_degree === 1 && svcA_Metrics.in_degree === 0 &&
  svcB_Metrics && svcB_Metrics.in_degree === 1 && svcB_Metrics.out_degree === 0 &&
  analysis.complexity.edge_count === 1 &&
  analysis.architecture.relationships.length === 4; // Complete architecture retained!

if (isolationPassed) {
  console.log('[PASS] Objective 2 Graph Isolation verified:');
  console.log('       - Edge count in dependency graph: 1 (only CALLS)');
  console.log('       - Repo root isolated in dependency graph (deg=0)');
  console.log('       - Endpoint isolated in dependency graph (deg=0)');
  console.log('       - Full architecture retained in output: 4 entities, 4 relationships');
} else {
  console.error('[FAIL] Objective 2 Graph Isolation failed:');
  console.error('       repoMetrics:', repoMetrics);
  console.error('       svcA_Metrics:', svcA_Metrics);
  console.error('       complexity.edge_count:', analysis.complexity.edge_count);
  console.error('       architecture.relationships.length:', analysis.architecture.relationships.length);
  allPassed = false;
}

if (!allPassed) {
  process.exit(1);
} else {
  console.log('\n>>> ALL TYPESCRIPT GRAPH PROJECTION TESTS PASSED <<<');
}
