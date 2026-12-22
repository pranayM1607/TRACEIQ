import { analyzeJavaMavenCodebase } from '../src/engine/javaMavenAnalyzer';
import { analyzePythonCodebase } from '../src/engine/pythonAnalyzer';
import { analyzeTypeScriptCodebase } from '../src/engine/typescriptAnalyzer';

interface DifficultCaseResult {
  caseId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  expected: string;
  actual: string;
  evidence: any;
}

export function runDifficultValidationCases(): DifficultCaseResult[] {
  const results: DifficultCaseResult[] = [];

  // -------------------------------------------------------------------------
  // Case A: Same class name in different packages
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/main/java/com/example/auth/UserService.java',
        content: `package com.example.auth;
import org.springframework.stereotype.Service;
@Service
public class UserService {
    public void authenticate() {}
}`,
      },
      {
        path: 'src/main/java/com/example/billing/UserService.java',
        content: `package com.example.billing;
import org.springframework.stereotype.Service;
@Service
public class UserService {
    public void billUser() {}
}`,
      },
      {
        path: 'src/main/java/com/example/auth/AuthController.java',
        content: `package com.example.auth;
import org.springframework.web.bind.annotation.RestController;
@RestController
public class AuthController {
    private UserService userService;
    public void login() {
        userService.authenticate();
    }
}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const authSvc = out.entities.find((e) => e.id === 'auth-userservice');
    const billingSvc = out.entities.find((e) => e.id === 'billing-userservice');
    const authEdges = out.relationships.filter((r) => r.source === 'authcontroller' && r.target === 'auth-userservice' && r.type === 'CALLS');
    const falseBillingEdges = out.relationships.filter((r) => r.source === 'authcontroller' && r.target === 'billing-userservice');
    const passed = !!authSvc && !!billingSvc && authEdges.length > 0 && falseBillingEdges.length === 0;
    results.push({
      caseId: 'CASE-A',
      name: 'Same class name in different packages',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'AuthController links to auth-userservice only; no edge to billing-userservice',
      actual: `auth-userservice: ${!!authSvc}, billing-userservice: ${!!billingSvc}, correct call: ${authEdges.length}, false call: ${falseBillingEdges.length}`,
      evidence: { authSvcId: authSvc?.id, billingSvcId: billingSvc?.id, edges: out.relationships.map((r) => `${r.source} -> ${r.target}`) },
    });
  }

  // -------------------------------------------------------------------------
  // Case B: Same method name in unrelated classes
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/main/java/com/example/OrderService.java',
        content: `package com.example;
import org.springframework.stereotype.Service;
@Service
public class OrderService {
    public void process() {}
}`,
      },
      {
        path: 'src/main/java/com/example/PaymentService.java',
        content: `package com.example;
import org.springframework.stereotype.Service;
@Service
public class PaymentService {
    public void process() {}
}`,
      },
      {
        path: 'src/main/java/com/example/OrderController.java',
        content: `package com.example;
import org.springframework.web.bind.annotation.RestController;
@RestController
public class OrderController {
    private OrderService orderService;
    public void run() {
        orderService.process();
    }
}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const orderEdge = out.relationships.some((r) => r.source.includes('ordercontroller') && r.target.includes('orderservice'));
    const paymentEdge = out.relationships.some((r) => r.source.includes('ordercontroller') && r.target.includes('paymentservice'));
    const passed = orderEdge && !paymentEdge;
    results.push({
      caseId: 'CASE-B',
      name: 'Same method name in unrelated classes',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'OrderController links to OrderService; does not link to PaymentService even though both have process()',
      actual: `Order edge: ${orderEdge}, False payment edge: ${paymentEdge}`,
      evidence: { edges: out.relationships.map((r) => `${r.source} -> ${r.target}`) },
    });
  }

  // -------------------------------------------------------------------------
  // Case C: Comment mention
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/main/java/com/example/Client.java',
        content: `package com.example; public class Client { // UserService.create(); /* UserService.create(); */ }`,
      },
      {
        path: 'src/main/java/com/example/UserService.java',
        content: `package com.example; public class UserService { public static void create() {} }`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const hasEdge = out.relationships.some((r) => r.source.includes('client') && r.target.includes('userservice'));
    const passed = !hasEdge;
    results.push({
      caseId: 'CASE-C',
      name: 'Comment mention of class/method',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 architecture relationships created from comments mentioning UserService',
      actual: `False edges: ${hasEdge ? 1 : 0}`,
      evidence: { edgesCount: out.relationships.length },
    });
  }

  // -------------------------------------------------------------------------
  // Case D: String mention
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/main/java/com/example/AuditLogger.java',
        content: `package com.example; public class AuditLogger { public void log() { String msg = "UserService.create() failed with timeout"; } }`,
      },
      {
        path: 'src/main/java/com/example/UserService.java',
        content: `package com.example; public class UserService { public static void create() {} }`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const hasEdge = out.relationships.some((r) => r.source.includes('auditlogger') && r.target.includes('userservice'));
    const passed = !hasEdge;
    results.push({
      caseId: 'CASE-D',
      name: 'String literal mention of class/method',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 architecture relationships created from string literals containing UserService',
      actual: `False edges: ${hasEdge ? 1 : 0}`,
      evidence: { edgesCount: out.relationships.length },
    });
  }

  // -------------------------------------------------------------------------
  // Case E: External library
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'app.py',
        content: `import requests\nimport os\n\ndef run():\n    return requests.get("https://api.github.com")\n`,
      },
    ];
    const out = analyzePythonCodebase(files);
    const fakeNodes = out.entities.filter((e) => ['requests', 'os'].includes(e.name.toLowerCase()));
    const passed = fakeNodes.length === 0;
    results.push({
      caseId: 'CASE-E',
      name: 'External library import',
      status: passed ? 'PASS' : 'FAIL',
      expected: '0 internal architecture entities created for requests or os',
      actual: `Fake internal nodes: ${fakeNodes.length}`,
      evidence: { entities: out.entities.map((e) => e.name) },
    });
  }

  // -------------------------------------------------------------------------
  // Case F: Unresolved target
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/main/java/com/example/Consumer.java',
        content: `package com.example; public class Consumer { private NonExistentService nes; }`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const fakeNodes = out.entities.filter((e) => e.name.toLowerCase().includes('nonexistent'));
    const highConfEdges = out.relationships.filter((r) => r.confidence === 'HIGH' && r.target.toLowerCase().includes('nonexistent'));
    const passed = fakeNodes.length === 0 && highConfEdges.length === 0;
    results.push({
      caseId: 'CASE-F',
      name: 'Unresolved target symbol',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'No fabricated node created for NonExistentService, no high-confidence edge',
      actual: `Fake nodes: ${fakeNodes.length}, High confidence edges: ${highConfEdges.length}`,
      evidence: { entities: out.entities.map((e) => e.name) },
    });
  }

  // -------------------------------------------------------------------------
  // Case G: Re-export / barrel resolution
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/app.ts',
        content: `import { UserSubService } from './services';\nexport function run() { const s = new UserSubService(); }`,
      },
      {
        path: 'src/services/index.ts',
        content: `export * from './userSubService';`,
      },
      {
        path: 'src/services/userSubService.ts',
        content: `export class UserSubService { execute() {} }`,
      },
    ];
    const out = analyzeTypeScriptCodebase(files);
    const barrelTargetResolved = out.relationships.some((r) => r.source.includes('app') && r.target.includes('usersubservice'));
    const passed = barrelTargetResolved;
    results.push({
      caseId: 'CASE-G',
      name: 'Re-export / barrel resolution',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'app calls userSubService directly through barrel index.ts',
      actual: `Target resolved directly: ${barrelTargetResolved}`,
      evidence: { edges: out.relationships.map((r) => `${r.source} -> ${r.target}`) },
    });
  }

  // -------------------------------------------------------------------------
  // Case H: Framework route
  // -------------------------------------------------------------------------
  {
    const files = [
      {
        path: 'src/routes/api.ts',
        content: `import express from 'express';\nconst router = express.Router();\nrouter.get('/api/v1/health', (req, res) => res.send('ok'));\nexport default router;`,
      },
    ];
    const out = analyzeTypeScriptCodebase(files);
    const apiNode = out.entities.find((e) => e.type === 'API' && e.name === 'GET /api/v1/health');
    const exposesEdge = out.relationships.find((r) => r.type === 'EXPOSES' && r.target.includes('health'));
    const passed = !!apiNode && !!exposesEdge;
    results.push({
      caseId: 'CASE-H',
      name: 'Framework route exposure',
      status: passed ? 'PASS' : 'FAIL',
      expected: 'API entity created for GET /api/v1/health and EXPOSES relationship linked from service',
      actual: `API node: ${!!apiNode}, EXPOSES edge: ${!!exposesEdge}`,
      evidence: { apiNode: apiNode?.name, edge: exposesEdge?.id },
    });
  }

  return results;
}

if (process.argv[1] && process.argv[1].includes('validate_difficult_cases')) {
  const res = runDifficultValidationCases();
  console.log('Difficult Cases Results:');
  res.forEach((r) => console.log(`[${r.status}] ${r.caseId}: ${r.name} - ${r.actual}`));
}
