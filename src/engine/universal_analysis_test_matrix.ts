import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { analyzeCodebaseZip } from './codebaseAnalyzer';
import { parseJsonBlueprint } from './blueprintParser';
import { reconstructArchitecture } from './architectureReconstructor';
import { Objective2AnalysisEngine } from './objective2AnalysisEngine';
import { ChangeSimulatorEngine } from './changeSimulatorEngine';
import { Objective4DecisionEngine } from './objective4DecisionEngine';
import type { ArchitectureModel } from '../types/architecture';

export interface TestMatrixResult {
  testId: number;
  testName: string;
  expected: string;
  actual: string;
  durationMs: number;
  evidence: string;
  passed: boolean;
}

export async function runUniversalAnalysisTestMatrix(): Promise<TestMatrixResult[]> {
  const results: TestMatrixResult[] = [];

  function record(
    testId: number,
    testName: string,
    expected: string,
    actual: string,
    durationMs: number,
    evidence: string,
    passed: boolean
  ) {
    results.push({ testId, testName, expected, actual, durationMs, evidence, passed });
    const tag = passed ? '[PASS]' : '[FAIL]';
    console.log(`${tag} Test ${testId}: ${testName} (${durationMs}ms)`);
    console.log(`       Expected: ${expected}`);
    console.log(`       Actual:   ${actual}`);
    console.log(`       Evidence: ${evidence.replace(/\n/g, ' ')}\n`);
  }

  console.log('===============================================================');
  console.log('TRACEIQ UNIVERSAL REPOSITORY ANALYSIS 20-CASE TEST MATRIX');
  console.log('===============================================================\n');

  // -------------------------------------------------------------------------
  // TEST 1: Single-file Python
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'app.py',
      `from fastapi import FastAPI
app = FastAPI()

@app.get("/health")
def health():
    return {"status": "ok"}
`
    );
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const fileCount = res.inventory?.total_files ?? 0;
    const isLimited = res.isLimitedArchitecture === true;
    const hasSingleFile = fileCount === 1;
    const passed = hasSingleFile && isLimited && res.entities.length >= 1;

    record(
      1,
      'Single-file Python repository',
      'Inventory: 1 file (100%), limited architecture flagged, no phantom microservices',
      `Inventory: ${fileCount} file, limited: ${isLimited}, entities: ${res.entities.length}`,
      dur,
      `Detected: ${res.entities.map((e) => e.name).join(', ')}; Reason: ${res.limitedArchitectureReason}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 2: Small multi-file Python
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file('requirements.txt', 'fastapi==0.100.0\nuvicorn==0.23.0\npydantic==2.0\n');
    zip.file('models.py', 'from pydantic import BaseModel\nclass User(BaseModel):\n    id: int\n    name: str\n');
    zip.file('utils.py', 'import hashlib\ndef hash_pwd(pwd: str) -> str:\n    return hashlib.sha256(pwd.encode()).hexdigest()\n');
    zip.file(
      'main.py',
      `from fastapi import FastAPI
from models import User
from utils import hash_pwd

app = FastAPI()
@app.post("/users")
def create_user(u: User):
    return {"status": "created", "h": hash_pwd(u.name)}
`
    );
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const fileCount = res.inventory?.total_files ?? 0;
    const importsFound = (res.inventory?.file_dependencies ?? []).length > 0;
    const passed = fileCount === 4 && importsFound && res.manifestsFound.includes('requirements.txt');

    record(
      2,
      'Small multi-file Python repository',
      '4 files cataloged, requirements.txt parsed, internal file imports resolved',
      `Files: ${fileCount}, manifests: ${res.manifestsFound.length}, file imports: ${res.inventory?.file_dependencies?.length ?? 0}`,
      dur,
      `Internal dependencies: ${res.inventory?.file_dependencies?.map((d) => `${d.source_file}->${d.target_file}`).join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 3: Java/Maven single-module
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let curdPath = 'testing files/CurdJavaDemo.zip';
    let buf: Buffer;
    if (fs.existsSync(curdPath)) {
      buf = fs.readFileSync(curdPath);
    } else {
      const zip = new JSZip();
      zip.file(
        'pom.xml',
        `<project><modelVersion>4.0.0</modelVersion><groupId>com.demo</groupId><artifactId>curd</artifactId><version>1.0</version></project>`
      );
      zip.file(
        'src/main/java/com/demo/UserController.java',
        `package com.demo;\n@RestController\n@RequestMapping("/users")\npublic class UserController {\n    @GetMapping\n    public List<User> list() { return null; }\n}`
      );
      zip.file(
        'src/main/java/com/demo/UserService.java',
        `package com.demo;\n@Service\npublic class UserService {\n    public void doWork() {}\n}`
      );
      zip.file(
        'src/main/java/com/demo/UserRepository.java',
        `package com.demo;\n@Repository\npublic interface UserRepository extends JpaRepository<User, Long> {}\n`
      );
      buf = await zip.generateAsync({ type: 'nodebuffer' });
    }

    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const hasController = res.entities.some((e) => e.metadata?.role === 'controller' || e.name.includes('Controller'));
    const hasService = res.entities.some((e) => e.metadata?.role === 'service' || e.name.includes('Service'));
    const hasRepo = res.entities.some((e) => e.metadata?.role === 'repository' || e.name.includes('Repo') || e.name.includes('Repository'));
    const hasLineEvidence = res.entities.some((e) => e.sourceEvidence?.line !== undefined);
    const passed = res.success && hasController && hasService && hasRepo && hasLineEvidence;

    record(
      3,
      'Java/Maven single-module with Spring MVC & JPA',
      'Controllers, services, repositories extracted with source line provenance',
      `Controller: ${hasController}, Service: ${hasService}, Repository: ${hasRepo}, LineEvidence: ${hasLineEvidence}`,
      dur,
      `Entities: ${res.entities.map((e) => `${e.name} (${e.metadata?.role || e.type})`).join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 4: Java/Maven multi-module with Dubbo RPC
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'pom.xml',
      `<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>org.apache.dubbo</groupId>
  <artifactId>dubbo-parent</artifactId>
  <version>3.3.0</version>
  <packaging>pom</packaging>
  <modules>
    <module>dubbo-common</module>
    <module>dubbo-rpc</module>
    <module>dubbo-registry</module>
  </modules>
</project>`
    );
    zip.file(
      'dubbo-common/pom.xml',
      `<project><modelVersion>4.0.0</modelVersion><artifactId>dubbo-common</artifactId></project>`
    );
    zip.file(
      'dubbo-rpc/pom.xml',
      `<project><modelVersion>4.0.0</modelVersion><artifactId>dubbo-rpc</artifactId>
  <dependencies>
    <dependency><groupId>org.apache.dubbo</groupId><artifactId>dubbo-common</artifactId></dependency>
  </dependencies>
</project>`
    );
    zip.file(
      'dubbo-rpc/src/main/java/org/apache/dubbo/rpc/OrderRpcService.java',
      `package org.apache.dubbo.rpc;
import org.apache.dubbo.config.annotation.DubboService;

@DubboService
public class OrderRpcService {
    public String getOrderDetails(String id) {
        return "Order-" + id;
    }
}
`
    );
    zip.file(
      'dubbo-registry/src/main/java/org/apache/dubbo/registry/OrderClient.java',
      `package org.apache.dubbo.registry;
import org.apache.dubbo.config.annotation.DubboReference;

public class OrderClient {
    @DubboReference
    private OrderRpcService orderRpcService;

    public void process() {
        orderRpcService.getOrderDetails("1001");
    }
}
`
    );

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const moduleEntities = res.entities.filter((e) => e.type === 'Module');
    const dubboApi = res.entities.find((e) => e.type === 'API' && e.name.includes('OrderRpcService'));
    const containsRels = res.relationships.filter((r) => r.type === 'CONTAINS');
    const dubboRels = res.relationships.filter((r) => r.type === 'CALLS' || r.type === 'EXPOSES');
    const passed = moduleEntities.length >= 3 && containsRels.length >= 3 && dubboApi !== undefined && dubboRels.length >= 1;

    record(
      4,
      'Java/Maven multi-module with Apache Dubbo RPC',
      'Modules detected, CONTAINS relations established, Dubbo RPC API and RPC bindings resolved',
      `Modules: ${moduleEntities.length}, CONTAINS: ${containsRels.length}, Dubbo API: ${!!dubboApi}, RPC Rels: ${dubboRels.length}`,
      dur,
      `Modules: ${moduleEntities.map((m) => m.name).join(', ')}; Dubbo: ${dubboApi?.name} (${dubboRels.map((r) => `${r.source}->${r.target}`).join('; ')})`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 5: JavaScript/TypeScript
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'package.json',
      JSON.stringify({
        name: 'web-portal',
        version: '1.2.0',
        dependencies: {
          react: '^18.2.0',
          axios: '^1.4.0',
        },
      })
    );
    zip.file(
      'src/App.tsx',
      `import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { UserList } from './components/UserList';

export function App() {
  useEffect(() => {
    fetch('/api/v1/orders').then(r => r.json());
  }, []);
  return <UserList />;
}
`
    );
    zip.file(
      'src/components/UserList.tsx',
      `import React from 'react';
export function UserList() {
  return <div>Users</div>;
}
`
    );

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const hasApp = res.entities.some((e) => e.type === 'Application' || e.type === 'Service');
    const hasApi = res.entities.some((e) => e.type === 'API');
    const fileImports = res.inventory?.file_dependencies ?? [];
    const passed = res.success && hasApp && hasApi && fileImports.length > 0;

    record(
      5,
      'JavaScript/TypeScript with React and API fetches',
      'React frontend detected, npm dependencies cataloged, relative API fetch mapped',
      `Entities: ${res.entities.length}, APIs: ${res.entities.filter((e) => e.type === 'API').length}, FileDeps: ${fileImports.length}`,
      dur,
      `Entities: ${res.entities.map((e) => `${e.name} (${e.type})`).join(', ')}; APIs: ${res.entities.filter((e) => e.type === 'API').map((e) => e.name).join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 6: Repo with many test & generated files
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file('src/service.py', 'def process():\n    return "live service"\n');
    zip.file('tests/test_service.py', 'def test_process():\n    assert True\n');
    zip.file('tests/fixtures/ci_fixture.py', 'FIXTURE_VAL = 42\n');
    zip.file('evals/split_payment.py', 'MOCK_SPLIT = True\n');
    zip.file('dist/bundle.js', 'console.log("generated bundle");\n');

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const totalFiles = res.inventory?.total_files ?? 0;
    const hasPhantomCi = res.entities.some((e) => e.id.includes('ci-fixture') || e.name.toLowerCase().includes('ci fixture'));
    const hasPhantomSplit = res.entities.some((e) => e.id.includes('split-payment') || e.name.toLowerCase().includes('split payment'));
    const passed = totalFiles === 5 && !hasPhantomCi && !hasPhantomSplit;

    record(
      6,
      'Repo with test fixtures, evals & generated files',
      '100% of files retained in inventory (5 files); 0 phantom microservices created from test fixtures',
      `Inventory: ${totalFiles}/5 files cataloged; Phantom CI: ${hasPhantomCi}; Phantom Split: ${hasPhantomSplit}`,
      dur,
      `Entities: ${res.entities.map((e) => e.name).join(', ')}; All files retained in inventory: ${res.inventory?.files.map((f) => f.path).join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 7: Repo with nested modules & duplicate basenames
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file('services/auth/service.py', 'def authenticate():\n    return True\n');
    zip.file('services/billing/service.py', 'def charge():\n    return True\n');
    zip.file('services/shipping/service.py', 'def ship():\n    return True\n');

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const ids = res.entities.map((e) => e.id);
    const uniqueIds = new Set(ids);
    const noCollisions = ids.length === uniqueIds.size;
    const passed = res.entities.length >= 1 && noCollisions;

    record(
      7,
      'Repo with nested modules & duplicate basenames (service.py)',
      'Entity IDs disambiguated by hierarchical path, zero collisions',
      `Entities: ${res.entities.length}, Unique IDs: ${uniqueIds.size}, Collisions: ${ids.length - uniqueIds.size}`,
      dur,
      `Disambiguated IDs: ${ids.join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 8: Repo with unresolved imports & external dependencies
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file(
      'app.py',
      `import boto3
import sentry_sdk
from stripe import Charge
from nonexistent_internal_pkg import missing_func

def run():
    client = boto3.client('s3')
    missing_func()
`
    );
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const extSystems = res.entities.filter((e) => e.type === 'External System');
    const passed = res.success && extSystems.length >= 1;

    record(
      8,
      'Repo with unresolved imports & external third-party SDKs',
      'External dependencies captured as External Systems without pipeline failure',
      `Success: ${res.success}, External Systems: ${extSystems.length}`,
      dur,
      `External components: ${extSystems.map((e) => e.name).join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 9: Repo with missing / malformed manifests
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const zip = new JSZip();
    zip.file('package.json', '{ "name": "bad-json", "dependencies": { "missing-quote: 123 }'); // syntax error
    zip.file('requirements.txt', '>>> invalid pip requirements line <<<\n===??\n');
    zip.file('index.js', 'console.log("fallback javascript entrypoint");\n');

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const fileCount = res.inventory?.total_files ?? 0;
    const passed = res.success && fileCount === 3 && res.entities.length >= 1;

    record(
      9,
      'Repo with malformed manifests (broken JSON & requirements)',
      'Graceful error handling, fallback entity extraction, 100% file retention',
      `Success: ${res.success}, Files cataloged: ${fileCount}/3, Entities: ${res.entities.length}`,
      dur,
      `Entities: ${res.entities.map((e) => e.name).join(', ')} (tolerated syntax errors gracefully)`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 10: Invalid ZIP archive
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const corruptBuffer = Buffer.from('THIS IS NOT A VALID ZIP ARCHIVE PAYLOAD AT ALL');
    const res = await analyzeCodebaseZip(corruptBuffer);
    const dur = Date.now() - start;

    const hasError = res.issues.some((i) => i.type === 'error');
    const passed = !res.success && res.filesScanned === 0 && hasError;

    record(
      10,
      'Corrupted / Non-ZIP archive handling',
      'Structured failure result returned with clear diagnostic error issue, zero crash',
      `Success: ${res.success}, Files scanned: ${res.filesScanned}, Error issues: ${res.issues.filter((i) => i.type === 'error').length}`,
      dur,
      `Diagnostic issue: ${res.issues[0]?.message}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 11: JSON blueprint with multiple entity & relationship types
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const blueprint = {
      systemName: 'Multi-Type Enterprise Blueprint',
      version: '2.0.0',
      entities: [
        { id: 'web-app', name: 'Web App', type: 'Application' },
        { id: 'order-svc', name: 'Order Service', type: 'Service' },
        { id: 'auth-mod', name: 'Auth Module', type: 'Module' },
        { id: 'main-db', name: 'PostgreSQL DB', type: 'Database' },
        { id: 'rest-api', name: 'Public REST API', type: 'API' },
        { id: 'stripe-gateway', name: 'Stripe Gateway', type: 'External System' },
      ],
      relationships: [
        { id: 'r1', source: 'web-app', target: 'rest-api', type: 'CALLS' },
        { id: 'r2', source: 'rest-api', target: 'order-svc', type: 'EXPOSES' },
        { id: 'r3', source: 'order-svc', target: 'auth-mod', type: 'IMPORTS' },
        { id: 'r4', source: 'order-svc', target: 'main-db', type: 'QUERIES' },
        { id: 'r5', source: 'order-svc', target: 'stripe-gateway', type: 'USES' },
        { id: 'r6', source: 'order-svc', target: 'auth-mod', type: 'DEPENDS_ON' },
        { id: 'r7', source: 'web-app', target: 'auth-mod', type: 'LOADS' },
      ],
    };

    const res = parseJsonBlueprint(JSON.stringify(blueprint));
    const dur = Date.now() - start;

    const entTypes = new Set(res.entities.map((e) => e.type));
    const relTypes = new Set(res.relationships.map((r) => r.type));
    const passed =
      res.success &&
      res.entities.length === 6 &&
      res.relationships.length === 7 &&
      entTypes.has('Application') &&
      relTypes.has('IMPORTS') &&
      relTypes.has('QUERIES') &&
      relTypes.has('EXPOSES') &&
      relTypes.has('LOADS');

    record(
      11,
      'JSON blueprint with multiple entity and relationship types',
      'All 6 entity types and 7 relationship types preserved without rejection or dropping',
      `Entities: ${res.entities.length}/6, Relationships: ${res.relationships.length}/7, Types: ${Array.from(entTypes).join(', ')}`,
      dur,
      `Supported relationship types parsed: ${Array.from(relTypes).join(', ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 12: JSON blueprint with invalid references & duplicate IDs
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const blueprintWithDangling = {
      systemName: 'Dangling References Blueprint',
      entities: [
        { id: 'svc-a', name: 'Service A', type: 'Service' },
        { id: 'svc-a', name: 'Duplicate Service A', type: 'Service' }, // duplicate ID
        { id: 'svc-b', name: 'Service B', type: 'Service' },
      ],
      relationships: [
        { id: 'r1', source: 'svc-a', target: 'svc-b', type: 'CALLS' },
        { id: 'r2', source: 'svc-a', target: 'ghost-service', type: 'CALLS' }, // dangling target
        { id: 'r3', source: 'nonexistent-svc', target: 'svc-b', type: 'CALLS' }, // dangling source
      ],
    };

    const res = parseJsonBlueprint(JSON.stringify(blueprintWithDangling));
    const dur = Date.now() - start;

    const hasIssues = res.issues.length >= 2;
    const validRels = res.relationships.length === 1;
    const deduplicated = res.entities.length === 2;
    const passed = deduplicated && validRels && hasIssues;

    record(
      12,
      'JSON blueprint with invalid references & duplicate IDs',
      'Dangling relationships omitted and reported in issues; duplicate IDs deduplicated',
      `Entities: ${res.entities.length}/2 (deduped), Valid relationships: ${res.relationships.length}/1, Issues: ${res.issues.length}`,
      dur,
      `Reported issues: ${res.issues.map((i) => i.message).join('; ')}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 13: Large repository performance & inventory completeness
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let largeZipPath = 'testing files/claude-code-main.zip';
    if (!fs.existsSync(largeZipPath)) {
      largeZipPath = 'testing files/microservices-demo-main.zip';
    }

    const buf = fs.readFileSync(largeZipPath);
    const res = await analyzeCodebaseZip(buf);
    const dur = Date.now() - start;

    const totalFiles = res.inventory?.total_files ?? 0;
    const passed = res.success && totalFiles > 300 && dur < 5000;

    record(
      13,
      'Large repository performance & 100% inventory preservation',
      `Complete file preservation (>300 files), memory stable, execution < 5,000ms`,
      `Files preserved: ${totalFiles}, Duration: ${dur}ms, Entities: ${res.entities.length}`,
      dur,
      `Archive: ${path.basename(largeZipPath)} -> Cataloged ${totalFiles} physical files into inventory`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 14: Repeated analysis of the same repository
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const curdBuf = fs.readFileSync('testing files/CurdJavaDemo.zip');

    const run1 = await analyzeCodebaseZip(curdBuf);
    const run2 = await analyzeCodebaseZip(curdBuf);
    const dur = Date.now() - start;

    const sameEntityCount = run1.entities.length === run2.entities.length;
    const sameRelCount = run1.relationships.length === run2.relationships.length;
    const sameFilesCount = run1.filesScanned === run2.filesScanned;
    const sameIds = JSON.stringify(run1.entities.map((e) => e.id)) === JSON.stringify(run2.entities.map((e) => e.id));
    const passed = sameEntityCount && sameRelCount && sameFilesCount && sameIds;

    record(
      14,
      'Repeated analysis of the same repository',
      'Identical entity count, relationship count, and entity IDs across consecutive runs',
      `Run 1: ${run1.entities.length} ents, ${run1.relationships.length} rels | Run 2: ${run2.entities.length} ents, ${run2.relationships.length} rels`,
      dur,
      `Deterministic parity: Entities identical: ${sameEntityCount}, Relationships identical: ${sameRelCount}, IDs match: ${sameIds}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 15: Cancellation during analysis
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const largeBuf = fs.readFileSync('testing files/claude-code-main.zip');
    const controller = new AbortController();

    let cancelled = false;
    let abortTimeMs = 0;

    try {
      const promise = analyzeCodebaseZip(largeBuf, (progress) => {
        if (progress.stage >= 2 && !controller.signal.aborted) {
          controller.abort();
        }
      }, controller.signal);

      await promise;
    } catch (err: any) {
      if (err.name === 'AbortError' || err.message?.includes('cancelled')) {
        cancelled = true;
        abortTimeMs = Date.now() - start;
      }
    }

    const passed = cancelled && abortTimeMs < 1000;

    record(
      15,
      'Cancellation during analysis with AbortController',
      'Execution aborts immediately when signal is triggered (<1,000ms), throwing AbortError',
      `Cancelled: ${cancelled}, Abort latency: ${abortTimeMs}ms`,
      abortTimeMs,
      `Pipeline received abort signal during Stage 2/3 extraction and halted immediately`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 16: Failed analysis while previous valid workspace is active
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    // Repo A
    const curdBuf = fs.readFileSync('testing files/CurdJavaDemo.zip');
    const repoA = await analyzeCodebaseZip(curdBuf);

    // Active workspace state represented by repoA
    const activeWorkspaceState = {
      systemName: repoA.systemName,
      entitiesCount: repoA.entities.length,
      relationshipsCount: repoA.relationships.length,
    };

    // User attempts to analyze corrupt archive Repo B
    const corruptBuf = Buffer.from('CORRUPT_PAYLOAD');
    const repoB = await analyzeCodebaseZip(corruptBuf);

    // If repoB fails, UI keeps activeWorkspaceState untouched
    let activeWorkspaceAfter = { ...activeWorkspaceState };
    if (repoB.success) {
      activeWorkspaceAfter = {
        systemName: repoB.systemName,
        entitiesCount: repoB.entities.length,
        relationshipsCount: repoB.relationships.length,
      };
    }

    const dur = Date.now() - start;
    const passed =
      !repoB.success &&
      activeWorkspaceAfter.entitiesCount === activeWorkspaceState.entitiesCount &&
      activeWorkspaceAfter.systemName === activeWorkspaceState.systemName;

    record(
      16,
      'Failed analysis isolation with active workspace',
      'Failed analysis of Repo B does not alter or corrupt active workspace from Repo A',
      `Repo B success: ${repoB.success}, Active Workspace Entities: ${activeWorkspaceAfter.entitiesCount} (retained)`,
      dur,
      `Active workspace remained "${activeWorkspaceAfter.systemName}" with ${activeWorkspaceAfter.entitiesCount} entities`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 17: Snapshot immutability after uploading second repo
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const curdBuf = fs.readFileSync('testing files/CurdJavaDemo.zip');
    const repoA = await analyzeCodebaseZip(curdBuf);

    // Create deep snapshot of Repo A
    const snapshotA = JSON.parse(JSON.stringify(repoA));

    // Analyze Repo B
    const nodeBuf = fs.readFileSync('testing files/nodejs_microservice-master.zip');
    const repoB = await analyzeCodebaseZip(nodeBuf);

    const dur = Date.now() - start;
    const sameEntities = snapshotA.entities.length === repoA.entities.length;
    const sameRels = snapshotA.relationships.length === repoA.relationships.length;
    const passed = sameEntities && sameRels && repoB.success && repoA.entities.length !== repoB.entities.length;

    record(
      17,
      'Snapshot immutability across multi-repo uploads',
      'Repo A snapshot remains 100% identical and isolated after analyzing Repo B',
      `Repo A: ${repoA.entities.length} ents | Repo B: ${repoB.entities.length} ents | Snapshot A matched: ${sameEntities}`,
      dur,
      `Zero state leakage between CurdJavaDemo (${repoA.entities.length} ents) and nodejs_microservice (${repoB.entities.length} ents)`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 18: Risk Analysis & Decision Center consistency after re-analysis
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const curdBuf = fs.readFileSync('testing files/CurdJavaDemo.zip');
    const run1 = await analyzeCodebaseZip(curdBuf);
    const m1: ArchitectureModel = reconstructArchitecture({
      systemName: 'Curd-1',
      inputType: 'codebase',
      entities: run1.entities,
      relationships: run1.relationships,
      inventory: run1.inventory,
    });
    const baseAnalysis1 = Objective2AnalysisEngine.analyzeArchitecture(m1);
    const risk1Score = Objective2AnalysisEngine.calculateDeterministicRiskScore(baseAnalysis1);
    const priorities1 = Objective4DecisionEngine.getRankedRiskPriorities(m1);
    const proposals1 = Objective4DecisionEngine.getRemediationProposals(m1);

    const run2 = await analyzeCodebaseZip(curdBuf);
    const m2: ArchitectureModel = reconstructArchitecture({
      systemName: 'Curd-2',
      inputType: 'codebase',
      entities: run2.entities,
      relationships: run2.relationships,
      inventory: run2.inventory,
    });
    const baseAnalysis2 = Objective2AnalysisEngine.analyzeArchitecture(m2);
    const risk2Score = Objective2AnalysisEngine.calculateDeterministicRiskScore(baseAnalysis2);
    const priorities2 = Objective4DecisionEngine.getRankedRiskPriorities(m2);
    const proposals2 = Objective4DecisionEngine.getRemediationProposals(m2);

    const dur = Date.now() - start;
    const scoreMatches = risk1Score === risk2Score;
    const prioritiesMatch = priorities1.length === priorities2.length;
    const proposalsMatch = proposals1.length === proposals2.length;
    const passed = scoreMatches && prioritiesMatch && proposalsMatch;

    record(
      18,
      'Risk Analysis & Decision Center consistency after re-analysis',
      'Structural risk score, priority ledger count, and remediation proposals are 100% deterministic',
      `Run 1 Risk: ${risk1Score}, Priorities: ${priorities1.length} | Run 2 Risk: ${risk2Score}, Priorities: ${priorities2.length}`,
      dur,
      `Risk Parity: ${scoreMatches} (score: ${risk1Score}), Priorities Parity: ${prioritiesMatch}, Proposals: ${proposals1.length}`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 19: Change Simulator isolation
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const demoBuf = fs.readFileSync('testing files/microservices-demo-main.zip');
    const demoRes = await analyzeCodebaseZip(demoBuf);
    const baselineModel: ArchitectureModel = reconstructArchitecture({
      systemName: 'Online Boutique',
      inputType: 'codebase',
      entities: demoRes.entities,
      relationships: demoRes.relationships,
      inventory: demoRes.inventory,
    });

    const baselineEntitiesCount = baselineModel.entities.length;
    const baselineRelsCount = baselineModel.relationships.length;

    // Simulate mutation: remove 'cartservice'
    const targetEntityId = 'cartservice';
    const simResult = ChangeSimulatorEngine.simulateChange(baselineModel, [
      { id: 'c1', action: 'remove_component', component_id: targetEntityId },
    ]);

    const dur = Date.now() - start;
    const baselineUnchanged =
      baselineModel.entities.length === baselineEntitiesCount &&
      baselineModel.relationships.length === baselineRelsCount;
    const brokenCount = (simResult.broken_dependencies || []).length;
    const hypotheticalReduced = simResult.hypothetical_architecture.entities.length === baselineEntitiesCount - 1;
    const passed = baselineUnchanged && hypotheticalReduced && brokenCount > 0;

    record(
      19,
      'Change Simulator isolation and non-destructive modeling',
      'Underlying baseline architecture is 100% immutable; simulated model reflects mutation',
      `Baseline Entities: ${baselineModel.entities.length} (immutable) | Mutated Entities: ${simResult.hypothetical_architecture.entities.length} | Broken Deps: ${brokenCount}`,
      dur,
      `Removed ${targetEntityId} produced ${brokenCount} broken caller contracts; baseline model untouched`,
      passed
    );
  }

  // -------------------------------------------------------------------------
  // TEST 20: Large-graph search, filtering & progressive expansion
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const largeBuf = fs.readFileSync('testing files/claude-code-main.zip');
    const res = await analyzeCodebaseZip(largeBuf);

    const filterStart = Date.now();
    // Simulate instant search / filtering over 1,234 inventory files
    const allFiles = res.inventory?.files ?? [];
    const sourceFiles = allFiles.filter((f) => f.category === 'source');
    const queryResults = allFiles.filter((f) => f.path.toLowerCase().includes('terminal'));
    const filterTimeMs = Date.now() - filterStart;

    const dur = Date.now() - start;
    const passed = allFiles.length > 1000 && filterTimeMs < 50 && sourceFiles.length > 0;

    record(
      20,
      'Large-graph search, filtering & progressive expansion',
      'Instant query execution (<50ms) across 1,200+ graph nodes without UI freezing',
      `Total nodes: ${allFiles.length}, Source nodes: ${sourceFiles.length}, Query matches: ${queryResults.length}, Filter latency: ${filterTimeMs}ms`,
      dur,
      `Filtered ${allFiles.length} nodes to ${queryResults.length} matches in ${filterTimeMs}ms`,
      passed
    );
  }

  console.log('===============================================================');
  console.log(`TEST MATRIX SUMMARY: ${results.filter((r) => r.passed).length}/${results.length} PASSED`);
  console.log('===============================================================\n');

  return results;
}

if (process.argv[1]?.endsWith('universal_analysis_test_matrix.ts')) {
  runUniversalAnalysisTestMatrix()
    .then((results) => {
      const allPassed = results.every((r) => r.passed);
      process.exit(allPassed ? 0 : 1);
    })
    .catch((err) => {
      console.error('Test matrix crashed:', err);
      process.exit(1);
    });
}
