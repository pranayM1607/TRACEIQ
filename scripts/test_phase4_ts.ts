import fs from 'fs';
import path from 'path';
import { analyzeTypeScriptCodebase, parseTsSource } from '../src/engine/typescriptAnalyzer';

interface TestCaseResult {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  expected: string;
  actual: string;
  details?: any;
}

async function runPhase4TypeScriptTests() {
  console.log('===================================================================');
  console.log('TRACEIQ ARCHITECTURE RECONSTRUCTION — PHASE 4: TYPESCRIPT/JS TESTS');
  console.log('===================================================================\n');

  const results: TestCaseResult[] = [];

  // -------------------------------------------------------------------------
  // TS-01: Named import resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/controllers/userController.ts',
        content: `import { UserService } from '../services/userService';

export class UserController {
  private svc: UserService;
  constructor() {
    this.svc = new UserService();
  }
}
`,
      },
      {
        path: 'src/services/userService.ts',
        content: `export class UserService {
  getUser(id: string) { return { id }; }
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('usercontroller') && r.target.includes('userservice') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'TS-01',
      name: 'Named import resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'userController -> userService CALLS edge extracted from named import',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-01: Named import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-02: Default import resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/middleware/authMiddleware.ts',
        content: `import AuthService from '../services/authService';

export function authMiddleware(req: any, res: any, next: any) {
  AuthService.verifyToken(req.token);
  next();
}
`,
      },
      {
        path: 'src/services/authService.ts',
        content: `class AuthService {
  static verifyToken(tok: string) { return true; }
}
export default AuthService;
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('authmiddleware') && r.target.includes('authservice') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'TS-02',
      name: 'Default import resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'authMiddleware -> authService CALLS edge extracted from default import',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-02: Default import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-03: Import alias resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/handlers/calcHandler.ts',
        content: `import { HeavyCalculator as HC } from '../services/heavyCalc';

export function handleCalc(data: any) {
  return HC.compute(data);
}
`,
      },
      {
        path: 'src/services/heavyCalc.ts',
        content: `export class HeavyCalculator {
  static compute(d: any) { return d * 2; }
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('calchandler') && r.target.includes('heavycalc') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'TS-03',
      name: 'Import alias resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'calcHandler -> heavyCalc CALLS edge resolved via alias HC',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-03: Import alias resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-04: Barrel re-export resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/app.ts',
        content: `import { OrderSubService } from './services';

export function runApp() {
  const s = new OrderSubService();
}
`,
      },
      {
        path: 'src/services/index.ts',
        content: `export * from './orderSubService';
`,
      },
      {
        path: 'src/services/orderSubService.ts',
        content: `export class OrderSubService {
  execute() { return 'ok'; }
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const directCall = out.relationships.some(
      (r) => r.source.includes('app') && r.target.includes('ordersubservice') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = directCall;
    results.push({
      testId: 'TS-04',
      name: 'Barrel re-export resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'app -> orderSubService CALLS edge resolved through index barrel',
      actual: `Resolved direct target: ${directCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-04: Barrel re-export resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-05: Dynamic import resolution & non-literal resilience
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/loader.ts',
        content: `export async function loadPlugins() {
  const analytics = await import('./plugins/analytics');
  const dynamicMod = await import(dynamicPluginPath);
}
`,
      },
      {
        path: 'src/plugins/analytics.ts',
        content: `export function trackEvent(name: string) { console.log(name); }
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const hasStaticDynCall = out.relationships.some(
      (r) => r.source.includes('loader') && r.target.includes('analytics') && r.type === 'CALLS' && r.protocol.includes('Dynamic Import')
    );
    const hasUnresolved = out.unresolvedSymbols.some((u) => u.sourceFile.includes('loader.ts'));
    const fakeNodes = out.entities.filter((e) => e.name.toLowerCase().includes('dynamicpluginpath'));

    const dur = Date.now() - start;
    const passed = hasStaticDynCall && hasUnresolved && fakeNodes.length === 0;
    results.push({
      testId: 'TS-05',
      name: 'Dynamic import resolution and resilience',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Static dynamic import creates CALLS edge, dynamic expression recorded in unresolvedSymbols, 0 fake nodes',
      actual: `Static call: ${hasStaticDynCall}, Unresolved recorded: ${hasUnresolved}, Fake nodes: ${fakeNodes.length}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-05: Dynamic import resolution and resilience (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-06: Express.js route endpoint & EXPOSES relationship
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/routes/userRouter.ts',
        content: `import express from 'express';
const router = express.Router();

router.get('/api/users/list', (req, res) => res.json([]));
router.post('/api/users/create', (req, res) => res.json({ id: 1 }));

export default router;
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const getEp = out.entities.find((e) => e.name === 'GET /api/users/list');
    const postEp = out.entities.find((e) => e.name === 'POST /api/users/create');
    const exposes = out.relationships.filter((r) => r.type === 'EXPOSES');

    const dur = Date.now() - start;
    const passed = !!getEp && !!postEp && exposes.length >= 2;
    results.push({
      testId: 'TS-06',
      name: 'Express route and EXPOSES relationship',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Entities for GET and POST endpoints created with EXPOSES edges',
      actual: `Found GET: ${!!getEp}, POST: ${!!postEp}, Exposes edges: ${exposes.length}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-06: Express route and EXPOSES relationship (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-07: NestJS controller & service dependency injection
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/orders/order.controller.ts',
        content: `import { Controller, Get } from '@nestjs/common';
import { OrderService } from './order.service';

@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Get('summary')
  getSummary() {
    return this.orderService.getSummary();
  }
}
`,
      },
      {
        path: 'src/orders/order.service.ts',
        content: `import { Injectable } from '@nestjs/common';

@Injectable()
export class OrderService {
  getSummary() { return { total: 100 }; }
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const diCall = out.relationships.some(
      (r) => r.source.includes('order-controller') && r.target.includes('order-service') && r.type === 'CALLS' && r.protocol.includes('NestJS')
    );
    const dur = Date.now() - start;
    const passed = diCall;
    results.push({
      testId: 'TS-07',
      name: 'NestJS dependency injection resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'orderController -> orderService CALLS edge extracted via NestJS constructor injection',
      actual: `Resolved DI call: ${diCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-07: NestJS dependency injection resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-08: React JSX component hierarchy & USES relationship
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/components/UserCard.tsx',
        content: `import React from 'react';
export function UserCard({ user }: any) {
  return <div className="card">{user.name}</div>;
}
`,
      },
      {
        path: 'src/views/ProfilePage.tsx',
        content: `import React from 'react';
import { UserCard } from '../components/UserCard';

export function ProfilePage() {
  return (
    <div className="profile">
      <h1>Profile</h1>
      <UserCard user={{ name: 'Alice' }} />
    </div>
  );
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const usesRel = out.relationships.some(
      (r) => r.source.includes('profilepage') && r.target.includes('usercard') && r.type === 'USES'
    );
    const dur = Date.now() - start;
    const passed = usesRel;
    results.push({
      testId: 'TS-08',
      name: 'React JSX component hierarchy and USES relationship',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'ProfilePage -> UserCard USES relationship extracted from JSX tree',
      actual: `Resolved USES relationship: ${usesRel}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-08: React JSX component hierarchy and USES relationship (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-09: Monorepo package alias resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'packages/core-utils/package.json',
        content: JSON.stringify({ name: '@acme/core-utils', version: '1.0.0' }),
      },
      {
        path: 'packages/core-utils/src/index.ts',
        content: `export function formatCurrency(n: number) { return '$' + n; }
`,
      },
      {
        path: 'apps/web/package.json',
        content: JSON.stringify({ name: 'web-app', dependencies: { '@acme/core-utils': '1.0.0' } }),
      },
      {
        path: 'apps/web/src/index.ts',
        content: `import { formatCurrency } from '@acme/core-utils';

console.log(formatCurrency(42));
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const monorepoCall = out.relationships.some(
      (r) => r.source.includes('web') && r.target.includes('core-utils') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = monorepoCall;
    results.push({
      testId: 'TS-09',
      name: 'Monorepo workspace package resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'web -> core-utils CALLS edge resolved via @acme/core-utils package specifier',
      actual: `Resolved workspace edge: ${monorepoCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-09: Monorepo workspace package resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-10: Node.js built-ins filtering (no fake internal nodes)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/server.ts',
        content: `import fs from 'fs';
import path from 'path';
import * as http from 'http';
import crypto from 'node:crypto';
import { EventEmitter } from 'events';

export function startServer() {
  const p = path.join(__dirname, 'data');
  const h = crypto.randomUUID();
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const builtins = ['fs', 'path', 'http', 'crypto', 'node:crypto', 'events'];
    const fakeBuiltinNodes = out.entities.filter((e) => builtins.includes(e.name.toLowerCase()));
    const dur = Date.now() - start;
    const passed = fakeBuiltinNodes.length === 0;
    results.push({
      testId: 'TS-10',
      name: 'Node.js built-ins filtering',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: '0 fake internal architecture entities created for Node built-in modules',
      actual: `Fake entities: ${fakeBuiltinNodes.length}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-10: Node.js built-ins filtering (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-11: External npm package filtering
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'package.json',
        content: JSON.stringify({
          dependencies: {
            lodash: '^4.17.21',
            axios: '^1.6.0',
          },
        }),
      },
      {
        path: 'src/client.ts',
        content: `import axios from 'axios';
import _ from 'lodash';

export async function fetchRemote() {
  const res = await axios.get('https://example.com');
  return _.chunk(res.data, 2);
}
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const fakeNpmNodes = out.entities.filter(
      (e) => e.name.toLowerCase().includes('axios') || e.name.toLowerCase().includes('lodash')
    );
    const recordedDeps = out.externalDependencies.map((d) => d.name);
    const dur = Date.now() - start;
    const passed = fakeNpmNodes.length === 0 && recordedDeps.includes('axios') && recordedDeps.includes('lodash');
    results.push({
      testId: 'TS-11',
      name: 'External npm package filtering',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'npm packages cataloged in externalDependencies with 0 fake internal entities',
      actual: `Fake entities: ${fakeNpmNodes.length}, Recorded in dependencies: ${recordedDeps.join(', ')}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-11: External npm package filtering (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // TS-12: Circular dependency resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/moduleA.ts',
        content: `import { doB } from './moduleB';
export function doA() { return doB(); }
`,
      },
      {
        path: 'src/moduleB.ts',
        content: `import { doA } from './moduleA';
export function doB() { return doA(); }
`,
      },
    ];

    const out = analyzeTypeScriptCodebase(files);
    const aCallsB = out.relationships.some(
      (r) => r.source.includes('modulea') && r.target.includes('moduleb') && r.type === 'CALLS'
    );
    const bCallsA = out.relationships.some(
      (r) => r.source.includes('moduleb') && r.target.includes('modulea') && r.type === 'CALLS'
    );

    const dur = Date.now() - start;
    const passed = aCallsB && bCallsA;
    results.push({
      testId: 'TS-12',
      name: 'Circular dependency resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Both moduleA -> moduleB and moduleB -> moduleA CALLS edges extracted without deadlock',
      actual: `aCallsB: ${aCallsB}, bCallsA: ${bCallsA}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] TS-12: Circular dependency resolution (${dur}ms)`);
  }

  // Write Phase 4 test report
  const allPassed = results.every((r) => r.status === 'PASS');
  console.log(`\n===================================================================`);
  console.log(`PHASE 4 SUMMARY: ${results.filter((r) => r.status === 'PASS').length}/${results.length} PASSED`);
  console.log(`ALL TESTS PASSED: ${allPassed}`);
  console.log(`===================================================================\n`);

  const reportPath = path.join(process.cwd(), 'reports', 'reconstruction-typescript-tests.json');
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`Results saved to: ${reportPath}`);
}

runPhase4TypeScriptTests().catch(console.error);
