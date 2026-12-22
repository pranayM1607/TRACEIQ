import * as fs from 'fs';
import * as path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { analyzeJavaMavenCodebase } from '../src/engine/javaMavenAnalyzer';
import { canonicalApiEndpointId } from '../src/engine/entityIdentity';
import { classifyComponent } from '../src/engine/componentClassifier';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function run() {
  console.log('=== PHASE 1.2 ARCHITECTURE SEMANTICS & METRICS TEST SUITE ===\n');

  // -------------------------------------------------------------------------
  // 1. P0-3 Route Normalization & Canonical Endpoint Identities
  // -------------------------------------------------------------------------
  const hyphen1 = canonicalApiEndpointId('PATCH', '/api/student/soft-delete/{id}');
  const hyphen2 = canonicalApiEndpointId('PATCH', '/api/student/soft-delete/:id/');
  assert(hyphen1.id === hyphen2.id, `Hyphenated route with {id} vs :id must canonicalize cleanly (${hyphen1.id} vs ${hyphen2.id})`);
  assert(!hyphen1.id.includes('--'), `Canonical endpoint ID must not contain double hyphens: ${hyphen1.id}`);

  const nestedA = canonicalApiEndpointId('GET', '/api/users/orders');
  const nestedB = canonicalApiEndpointId('GET', '/api/users-orders');
  assert(nestedA.id !== nestedB.id, `Nested path /users/orders must not collide with hyphenated /users-orders (${nestedA.id} vs ${nestedB.id})`);

  const paramRoute = canonicalApiEndpointId('GET', '/api/users/{id}/profile');
  const literalRoute = canonicalApiEndpointId('GET', '/api/users/id/profile');
  assert(paramRoute.id !== literalRoute.id, `Parameterized route {id} must not collide with literal segment 'id' (${paramRoute.id} vs ${literalRoute.id})`);

  const getMethod = canonicalApiEndpointId('GET', '/api/items/{id}');
  const delMethod = canonicalApiEndpointId('DELETE', '/api/items/{id}');
  assert(getMethod.id !== delMethod.id, `Different HTTP methods on same route must remain distinct (${getMethod.id} vs ${delMethod.id})`);

  const longNestedA = canonicalApiEndpointId('GET', '/api/v1/organizations/{orgId}/workspaces/{wsId}/deployments/active');
  const longNestedB = canonicalApiEndpointId('GET', '/api/v1/organizations/{orgId}/workspaces/{wsId}/deployments/archived');
  assert(longNestedA.id !== longNestedB.id, `Long nested routes must not collide on prefix truncation (${longNestedA.id} vs ${longNestedB.id})`);

  console.log('[PASS] P0-3 Canonical API endpoint normalization tests (hyphenated, nested, params, methods, long paths)');

  // -------------------------------------------------------------------------
  // 2. P0-2 Java Relationship Extraction (CONSTRUCTS / USES / CALLS / REFERENCES_TYPE)
  // -------------------------------------------------------------------------
  const syntheticJavaOut = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/dto/OrderDTO.java',
      content: `package com.acme.dto;
public class OrderDTO {
    private String orderId;
}`,
    },
    {
      path: 'src/main/java/com/acme/repo/OrderRepo.java',
      content: `package com.acme.repo;
import com.acme.dto.OrderDTO;
import org.springframework.data.jpa.repository.JpaRepository;
public interface OrderRepo extends JpaRepository<OrderDTO, Long> {}`,
    },
    {
      path: 'src/main/java/com/acme/controller/OrderController.java',
      content: `package com.acme.controller;
import com.acme.dto.OrderDTO;
import com.acme.repo.OrderRepo;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/v1/order-items")
public class OrderController {
    private OrderRepo orderRepo;

    @PostMapping("/create/{id}")
    public OrderDTO createOrder(@PathVariable Long id, @RequestBody OrderDTO req) {
        OrderDTO fresh = new OrderDTO();
        return orderRepo.save(fresh);
    }
}`,
    },
  ]);

  const dtoEnt = syntheticJavaOut.entities.find((e) => e.id === 'orderdto');
  assert(!!dtoEnt && dtoEnt.type !== 'Service', `OrderDTO must not be classified as runtime Service (got type=${dtoEnt?.type})`);
  assert(dtoEnt?.component_category === 'DATA_MODEL_DTO' && dtoEnt.operational_spof_eligible === false, 'OrderDTO must be classified as DATA_MODEL_DTO');

  assert(
    syntheticJavaOut.relationships.some((r) => r.source === 'ordercontroller' && r.target === 'orderrepo' && r.type === 'USES'),
    'OrderController field OrderRepo must be USES',
  );
  assert(
    syntheticJavaOut.relationships.some((r) => r.source === 'ordercontroller' && r.target === 'orderrepo' && r.type === 'CALLS'),
    'OrderController invocation orderRepo.save(...) must be CALLS',
  );
  assert(
    syntheticJavaOut.relationships.some((r) => r.source === 'ordercontroller' && r.target === 'orderdto' && r.type === 'CONSTRUCTS'),
    'new OrderDTO() must be CONSTRUCTS',
  );
  assert(
    syntheticJavaOut.relationships.some((r) => r.source === 'orderrepo' && r.target === 'orderdto' && r.type === 'REFERENCES_TYPE'),
    'JpaRepository<OrderDTO, Long> must be REFERENCES_TYPE',
  );
  assert(
    !syntheticJavaOut.relationships.some((r) => r.source === 'orderrepo' && r.target === 'orderdto' && r.type === 'CALLS'),
    'Generic type arg must NEVER be labeled CALLS',
  );

  console.log('[PASS] P0-2 Java AST relationship classification (USES, CALLS, CONSTRUCTS, REFERENCES_TYPE, DTO classification)');

  // -------------------------------------------------------------------------
  // 3. Real CurdJavaDemo Validation (P0-1, P0-2, P0-3, P0-4)
  // -------------------------------------------------------------------------
  const curdZip = fs.readFileSync(path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip'));
  const curdExt = await analyzeCodebaseZip(curdZip);
  const curdModel = reconstructArchitecture({
    systemName: 'CurdJavaDemo',
    version: '1.0.0',
    inputType: 'codebase',
    entities: curdExt.entities,
    relationships: curdExt.relationships,
    inventory: curdExt.inventory,
  });

  const curdApis = curdModel.entities.filter((e) => e.type === 'API');
  assert(curdApis.length === 7, `CurdJavaDemo must have exactly 7 canonical API entities, got ${curdApis.length}`);
  const mergedCreateApi = curdApis.find((a) => a.name === 'POST /api/student/create');
  assert(!!mergedCreateApi && (mergedCreateApi.evidenceList?.length || 0) >= 2, 'Canonical API entity must preserve provenance evidenceList from multiple extractors');

  const studentEnt = curdModel.entities.find((e) => e.id === 'student');
  assert(!!studentEnt && studentEnt.component_category === 'DATA_MODEL_DTO' && studentEnt.operational_spof_eligible === false, 'CurdJavaDemo Student entity must be DATA_MODEL_DTO and non-operational');

  const hasCtrlUses = curdModel.relationships.some((r) => r.source === 'studentcontroller' && r.target === 'studentservice' && r.type === 'USES');
  const hasCtrlCalls = curdModel.relationships.some((r) => r.source === 'studentcontroller' && r.target === 'studentservice' && r.type === 'CALLS');
  const hasSvcUsesRepo = curdModel.relationships.some((r) => r.source === 'studentservice' && r.target === 'studentrepo' && r.type === 'USES');
  const hasSvcCallsRepo = curdModel.relationships.some((r) => r.source === 'studentservice' && r.target === 'studentrepo' && r.type === 'CALLS');
  const hasRepoRefStudent = curdModel.relationships.some((r) => r.source === 'studentrepo' && r.target === 'student' && r.type === 'REFERENCES_TYPE');
  const hasCtrlRefStudent = curdModel.relationships.some((r) => r.source === 'studentcontroller' && r.target === 'student' && r.type === 'REFERENCES_TYPE');
  const hasFalseRepoCall = curdModel.relationships.some((r) => r.source === 'studentrepo' && r.target === 'student' && r.type === 'CALLS');
  const hasFalseCtrlCall = curdModel.relationships.some((r) => r.source === 'studentcontroller' && r.target === 'student' && r.type === 'CALLS');
  assert(hasCtrlUses && hasCtrlCalls && hasSvcUsesRepo && hasSvcCallsRepo && hasRepoRefStudent && hasCtrlRefStudent, 'Missing expected CurdJavaDemo relationship types');
  assert(!hasFalseRepoCall && !hasFalseCtrlCall, 'CurdJavaDemo must not label StudentRepo->Student or StudentController->Student as CALLS');

  const curdObj2 = Objective2AnalysisEngine.analyzeArchitecture(curdModel, 'CurdJavaDemo');
  assert(curdObj2.complexity.cycle_rank === 0, `CurdJavaDemo dependency graph is an acyclic tree so cycle_rank must be 0 (got ${curdObj2.complexity.cycle_rank}; E_undir - V + P = ${(curdObj2.complexity.undirected_edge_count || 0)} - ${curdObj2.complexity.node_count} + ${curdObj2.complexity.weakly_connected_components})`);
  const curdOpSpofs = curdObj2.spofs.filter((s) => s.is_spof).map((s) => s.component_id).sort();
  assert(JSON.stringify(curdOpSpofs) === JSON.stringify(['studentrepo', 'studentservice']), `CurdJavaDemo operational SPOFs should be ['studentrepo', 'studentservice'], got ${JSON.stringify(curdOpSpofs)}`);

  console.log('[PASS] CurdJavaDemo end-to-end validation (7 APIs, exact Java rel types, cycle_rank, Student excluded from operational SPOFs)');
  console.log('>>> ALL PHASE 1.2 SEMANTIC & METRIC TESTS PASSED <<<');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
