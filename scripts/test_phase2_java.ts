import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { analyzeCodebaseZip, analyzeCodebaseFiles } from '../src/engine/codebaseAnalyzer';
import { analyzeJavaMavenCodebase, parseJavaSource, parseMavenPom, JavaSymbolResolver } from '../src/engine/javaMavenAnalyzer';

interface TestCaseResult {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  expected: string;
  actual: string;
  details?: any;
}

async function runPhase2JavaTests() {
  console.log('===================================================================');
  console.log('TRACEIQ ARCHITECTURE RECONSTRUCTION — PHASE 2: JAVA + MAVEN TESTS');
  console.log('===================================================================\n');

  const results: TestCaseResult[] = [];

  // -------------------------------------------------------------------------
  // JAVA-01: Multi-module parent/child Maven pom.xml dependency resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const parentPom = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.example</groupId>
  <artifactId>parent-project</artifactId>
  <version>1.0.0</version>
  <packaging>pom</packaging>
  <modules>
    <module>core-service</module>
    <module>api-gateway</module>
  </modules>
</project>`;

    const childPom1 = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <parent>
    <groupId>com.example</groupId>
    <artifactId>parent-project</artifactId>
    <version>1.0.0</version>
  </parent>
  <artifactId>core-service</artifactId>
</project>`;

    const childPom2 = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <parent>
    <groupId>com.example</groupId>
    <artifactId>parent-project</artifactId>
    <version>1.0.0</version>
  </parent>
  <artifactId>api-gateway</artifactId>
  <dependencies>
    <dependency>
      <groupId>com.example</groupId>
      <artifactId>core-service</artifactId>
      <version>1.0.0</version>
    </dependency>
  </dependencies>
</project>`;

    const files = [
      { path: 'pom.xml', content: parentPom },
      { path: 'core-service/pom.xml', content: childPom1 },
      { path: 'api-gateway/pom.xml', content: childPom2 },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const parentContainsCore = out.relationships.some(
      (r) => r.source === 'parent-project' && r.target === 'core-service' && r.type === 'CONTAINS'
    );
    const gatewayDependsCore = out.relationships.some(
      (r) => r.source === 'api-gateway' && r.target === 'core-service' && (r.type === 'DEPENDS_ON_MODULE' || r.type === 'DEPENDS_ON')
    );

    const passed = parentContainsCore && gatewayDependsCore;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-01',
      name: 'Multi-module parent/child Maven pom.xml dependency resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'parent CONTAINS core-service, api-gateway DEPENDS_ON core-service',
      actual: `parentContainsCore: ${parentContainsCore}, gatewayDependsCore: ${gatewayDependsCore}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-01: Multi-module Maven POM resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-02: Explicit single-class import resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/controller/OrderController.java',
        content: `package com.example.controller;
import com.example.service.OrderService;
import org.springframework.web.bind.annotation.RestController;
@RestController
public class OrderController {
    private OrderService orderService;
    public void create() {
        orderService.processOrder();
    }
}`,
      },
      {
        path: 'src/main/java/com/example/service/OrderService.java',
        content: `package com.example.service;
import org.springframework.stereotype.Service;
@Service
public class OrderService {
    public void processOrder() {}
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source === 'ordercontroller' && r.target === 'orderservice' && r.type === 'CALLS'
    );

    const passed = hasCall;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-02',
      name: 'Explicit single-class import resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'ordercontroller -[CALLS]-> orderservice resolved via explicit import',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-02: Explicit single-class import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-03: Wildcard import resolution within same package / module
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/controller/ProductController.java',
        content: `package com.example.controller;
import com.example.service.*;
import org.springframework.web.bind.annotation.RestController;
@RestController
public class ProductController {
    private ProductService productService;
    public void list() {
        productService.findAll();
    }
}`,
      },
      {
        path: 'src/main/java/com/example/service/ProductService.java',
        content: `package com.example.service;
import org.springframework.stereotype.Service;
@Service
public class ProductService {
    public void findAll() {}
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source === 'productcontroller' && r.target === 'productservice' && r.type === 'CALLS'
    );

    const passed = hasCall;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-03',
      name: 'Wildcard import resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'productcontroller -[CALLS]-> productservice resolved via wildcard import com.example.service.*',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-03: Wildcard import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-04: Interface implementation (class A implements B)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/PaymentProcessor.java',
        content: `package com.example;
public interface PaymentProcessor {
    void pay(double amount);
}`,
      },
      {
        path: 'src/main/java/com/example/StripePaymentProcessor.java',
        content: `package com.example;
public class StripePaymentProcessor implements PaymentProcessor {
    public void pay(double amount) {}
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasImplements = out.relationships.some(
      (r) => r.source === 'stripepaymentprocessor' && r.target === 'paymentprocessor' && r.type === 'IMPLEMENTS'
    );

    const passed = hasImplements;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-04',
      name: 'Interface implementation (implements)',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'stripepaymentprocessor -[IMPLEMENTS]-> paymentprocessor',
      actual: `Resolved IMPLEMENTS edge: ${hasImplements}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-04: Interface implementation (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-05: Abstract class inheritance (class A extends B)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/BaseService.java',
        content: `package com.example;
public abstract class BaseService {
    public void logAction() {}
}`,
      },
      {
        path: 'src/main/java/com/example/CustomerService.java',
        content: `package com.example;
public class CustomerService extends BaseService {
    public void register() {}
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasExtends = out.relationships.some(
      (r) => r.source === 'customerservice' && r.target === 'baseservice' && r.type === 'EXTENDS'
    );

    const passed = hasExtends;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-05',
      name: 'Class inheritance (extends)',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'customerservice -[EXTENDS]-> baseservice',
      actual: `Resolved EXTENDS edge: ${hasExtends}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-05: Class inheritance (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-06: Spring @Autowired / constructor injection
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/service/InvoiceService.java',
        content: `package com.example.service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import com.example.repository.InvoiceRepository;
@Service
public class InvoiceService {
    @Autowired
    private InvoiceRepository invoiceRepository;
}`,
      },
      {
        path: 'src/main/java/com/example/repository/InvoiceRepository.java',
        content: `package com.example.repository;
import org.springframework.stereotype.Repository;
@Repository
public class InvoiceRepository {}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasInjectedRel = out.relationships.some(
      (r) => r.source === 'invoiceservice' && r.target === 'invoicerepository' && (r.type === 'CALLS' || r.type === 'USES')
    );

    const passed = hasInjectedRel;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-06',
      name: 'Spring @Autowired injection',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'invoiceservice linked to invoicerepository via @Autowired field injection',
      actual: `Found relationship: ${hasInjectedRel}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-06: Spring @Autowired injection (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-07: Class name collision across different packages (com.a.Service vs com.b.Service)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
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
    const authServiceEnt = out.entities.find((e) => e.id === 'auth-userservice');
    const billingServiceEnt = out.entities.find((e) => e.id === 'billing-userservice');
    const authControllerCallsAuthService = out.relationships.some(
      (r) => r.source === 'authcontroller' && r.target === 'auth-userservice' && r.type === 'CALLS'
    );
    const authControllerDoesNotCallBilling = !out.relationships.some(
      (r) => r.source === 'authcontroller' && r.target === 'billing-userservice'
    );

    const passed = !!authServiceEnt && !!billingServiceEnt && authControllerCallsAuthService && authControllerDoesNotCallBilling;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-07',
      name: 'Class name collision across packages',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: '2 distinct UserService entities (auth-userservice, billing-userservice), caller links to auth-userservice only',
      actual: `auth: ${!!authServiceEnt}, billing: ${!!billingServiceEnt}, correct edge: ${authControllerCallsAuthService}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-07: Class name collision disambiguation (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-08: Method overload call-site resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/CalculatorService.java',
        content: `package com.example;
public class CalculatorService {
    public int compute(int a) { return a; }
    public int compute(int a, int b) { return a + b; }
}`,
      },
      {
        path: 'src/main/java/com/example/App.java',
        content: `package com.example;
public class App {
    private CalculatorService calc;
    public void run() {
        calc.compute(10, 20);
    }
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const callRel = out.relationships.find((r) => r.source === 'app' && r.target === 'calculatorservice' && r.type === 'CALLS');
    const passed = !!callRel && callRel.confidence === 'HIGH';
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-08',
      name: 'Method overload call-site resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'App calls CalculatorService with exact overload matched by 2 arguments, confidence HIGH',
      actual: `Call rel: ${!!callRel}, confidence: ${callRel?.confidence}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-08: Method overload resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-09: Static method call resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/MathUtils.java',
        content: `package com.example;
public class MathUtils {
    public static int add(int a, int b) { return a + b; }
}`,
      },
      {
        path: 'src/main/java/com/example/Processor.java',
        content: `package com.example;
public class Processor {
    public void process() {
        MathUtils.add(5, 10);
    }
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const staticCall = out.relationships.find((r) => r.source === 'processor' && r.target === 'mathutils' && r.type === 'CALLS');
    const passed = !!staticCall && staticCall.protocol === 'Java Static Method Call';
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-09',
      name: 'Static method call resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'processor calls mathutils with protocol "Java Static Method Call"',
      actual: `Found: ${!!staticCall}, protocol: ${staticCall?.protocol}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-09: Static method call resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-10: Spring @GetMapping, @PostMapping endpoint extraction
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/StudentController.java',
        content: `package com.example;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/students")
public class StudentController {
    @GetMapping("/all")
    public void getAll() {}

    @PostMapping("/create")
    public void create() {}
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const getApi = out.entities.find((e) => e.type === 'API' && e.name === 'GET /api/students/all');
    const postApi = out.entities.find((e) => e.type === 'API' && e.name === 'POST /api/students/create');
    const exposesGet = out.relationships.some((r) => r.source === 'studentcontroller' && r.target === 'api-get-api-students-all' && r.type === 'EXPOSES');
    const exposesPost = out.relationships.some((r) => r.source === 'studentcontroller' && r.target === 'api-post-api-students-create' && r.type === 'EXPOSES');

    const passed = !!getApi && !!postApi && exposesGet && exposesPost;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-10',
      name: 'Spring REST endpoint extraction',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Extracted GET and POST endpoints with EXPOSES edges',
      actual: `getApi: ${!!getApi}, postApi: ${!!postApi}, exposesGet: ${exposesGet}, exposesPost: ${exposesPost}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-10: Spring REST endpoint extraction (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-11: External third-party dependency recorded without fake internal nodes
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const pomContent = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.example</groupId>
  <artifactId>demo-app</artifactId>
  <version>1.0.0</version>
  <dependencies>
    <dependency>
      <groupId>com.google.guava</groupId>
      <artifactId>guava</artifactId>
      <version>31.1-jre</version>
    </dependency>
  </dependencies>
</project>`;

    const files = [
      { path: 'pom.xml', content: pomContent },
      {
        path: 'src/main/java/com/example/App.java',
        content: `package com.example;
import com.google.common.collect.Lists;
public class App {
    public void test() {
        Lists.newArrayList();
    }
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasExternalDep = out.externalDependencies.some((e) => e.name === 'com.google.guava:guava');
    const fakeInternalNode = out.entities.find((e) => e.name.toLowerCase().includes('guava') || e.name.toLowerCase().includes('lists'));

    const passed = hasExternalDep && !fakeInternalNode;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-11',
      name: 'External third-party dependency separation',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Guava in externalDependencies, 0 fake internal nodes',
      actual: `hasExternalDep: ${hasExternalDep}, fakeInternalNode: ${fakeInternalNode ? fakeInternalNode.name : 'none'}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-11: External third-party dependency (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-12: Spring Data JPA repository interface detection
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/UserRepository.java',
        content: `package com.example;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
@Repository
public interface UserRepository extends JpaRepository<User, Long> {}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const repoEnt = out.entities.find((e) => e.id === 'userrepository');
    const isRepoRole = repoEnt?.metadata?.role === 'repository';

    const passed = !!repoEnt && isRepoRole;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-12',
      name: 'Spring Data JPA repository interface detection',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'userrepository detected with role "repository"',
      actual: `repoEnt: ${!!repoEnt}, role: ${repoEnt?.metadata?.role}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-12: Spring Data JPA repository (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-13: Nested inner class resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/Container.java',
        content: `package com.example;
public class Container {
    public static class InnerItem {
        public void doItem() {}
    }
}`,
      },
      {
        path: 'src/main/java/com/example/Client.java',
        content: `package com.example;
public class Client {
    private Container.InnerItem item;
    public void run() {
        item.doItem();
    }
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const hasInner = out.entities.some((e) => e.name === 'InnerItem');
    const clientCallsInner = out.relationships.some((r) => r.source === 'client' && r.target === 'inneritem');

    const passed = hasInner && clientCallsInner;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-13',
      name: 'Nested inner class resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'InnerItem recognized and linked by Client',
      actual: `hasInner: ${hasInner}, clientCallsInner: ${clientCallsInner}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-13: Nested inner class resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-14: Lombok-generated getter/setter/builder references
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/UserDto.java',
        content: `package com.example;
import lombok.Data;
@Data
public class UserDto {
    private String name;
}`,
      },
      {
        path: 'src/main/java/com/example/UserService.java',
        content: `package com.example;
import org.springframework.stereotype.Service;
@Service
public class UserService {
    public void print(UserDto dto) {
        dto.getName();
    }
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const callRel = out.relationships.find((r) => r.source === 'userservice' && r.target === 'userdto' && r.type === 'CALLS');
    const passed = !!callRel && callRel.confidence === 'HIGH';
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-14',
      name: 'Lombok-generated method references',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'userservice calls userdto.getName() resolved with HIGH confidence via @Data Lombok',
      actual: `Call rel: ${!!callRel}, confidence: ${callRel?.confidence}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-14: Lombok references (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // JAVA-15: Circular dependency detection between two Java services
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/ServiceA.java',
        content: `package com.example;
import org.springframework.stereotype.Service;
@Service
public class ServiceA {
    private ServiceB serviceB;
    public void callB() { serviceB.execute(); }
}`,
      },
      {
        path: 'src/main/java/com/example/ServiceB.java',
        content: `package com.example;
import org.springframework.stereotype.Service;
@Service
public class ServiceB {
    private ServiceA serviceA;
    public void callA() { serviceA.execute(); }
}`,
      },
    ];

    const out = analyzeJavaMavenCodebase(files);
    const aCallsB = out.relationships.some((r) => r.source === 'servicea' && r.target === 'serviceb' && r.type === 'CALLS');
    const bCallsA = out.relationships.some((r) => r.source === 'serviceb' && r.target === 'servicea' && r.type === 'CALLS');

    const passed = aCallsB && bCallsA;
    const dur = Date.now() - start;
    results.push({
      testId: 'JAVA-15',
      name: 'Circular dependency between services',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Both servicea -> serviceb and serviceb -> servicea CALLS edges reconstructed',
      actual: `aCallsB: ${aCallsB}, bCallsA: ${bCallsA}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] JAVA-15: Circular dependency (${dur}ms)`);
  }

  // =========================================================================
  // NEGATIVE TESTS (NEG-01 to NEG-08)
  // =========================================================================

  // NEG-01: Same class name in different packages does not merge into one node
  {
    const start = Date.now();
    const files = [
      { path: 'src/main/java/com/pkg1/Manager.java', content: 'package com.pkg1; public class Manager {}' },
      { path: 'src/main/java/com/pkg2/Manager.java', content: 'package com.pkg2; public class Manager {}' },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const managers = out.entities.filter((e) => e.metadata?.className === 'Manager');
    const passed = managers.length === 2 && managers[0].id !== managers[1].id;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-01',
      name: 'Same class name in different packages does not merge',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: '2 separate entities with distinct IDs (e.g. pkg1-manager, pkg2-manager)',
      actual: `Found ${managers.length} entities: ${managers.map((m) => m.id).join(', ')}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-01: Package collision separation (${dur}ms)`);
  }

  // NEG-02: External library class does not become an internal microservice node
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/MyService.java',
        content: `package com.example;
import org.apache.commons.lang3.StringUtils;
public class MyService {
    public void test() { StringUtils.isBlank("a"); }
}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const fakeNode = out.entities.find((e) => e.name.toLowerCase().includes('stringutils'));
    const passed = !fakeNode;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-02',
      name: 'External library class does not become an internal node',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'StringUtils not registered as internal ArchitectureEntity',
      actual: `fakeNode: ${fakeNode ? fakeNode.name : 'none'}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-02: External library not made into node (${dur}ms)`);
  }

  // NEG-03: String literal containing class name does not produce an edge
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/ServiceA.java',
        content: `package com.example;
public class ServiceA {
    public void logMessage() {
        String msg = "TargetService is starting now";
    }
}`,
      },
      {
        path: 'src/main/java/com/example/TargetService.java',
        content: `package com.example;
public class TargetService {}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const edge = out.relationships.find((r) => r.source === 'servicea' && r.target === 'targetservice');
    const passed = !edge;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-03',
      name: 'String literal containing class name does not produce an edge',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: '0 relationships between ServiceA and TargetService',
      actual: `Edge found: ${!!edge}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-03: String literal protection (${dur}ms)`);
  }

  // NEG-04: Comment containing class name does not produce an edge
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/ServiceA.java',
        content: `package com.example;
public class ServiceA {
    // TargetService should be called here in the future
    /* TargetService.doSomething() */
    public void run() {}
}`,
      },
      {
        path: 'src/main/java/com/example/TargetService.java',
        content: `package com.example;
public class TargetService {}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const edge = out.relationships.find((r) => r.source === 'servicea' && r.target === 'targetservice');
    const passed = !edge;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-04',
      name: 'Comment containing class name does not produce an edge',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: '0 relationships between ServiceA and TargetService',
      actual: `Edge found: ${!!edge}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-04: Comment protection (${dur}ms)`);
  }

  // NEG-05: Dead / unused import does not create a CALLS edge
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/ServiceA.java',
        content: `package com.example;
import com.example.TargetService;
public class ServiceA {
    public void run() {}
}`,
      },
      {
        path: 'src/main/java/com/example/TargetService.java',
        content: `package com.example;
public class TargetService {}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const callEdge = out.relationships.find((r) => r.source === 'servicea' && r.target === 'targetservice' && r.type === 'CALLS');
    const passed = !callEdge;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-05',
      name: 'Dead / unused import does not create a CALLS edge',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'No CALLS edge generated from unused import',
      actual: `CALLS edge found: ${!!callEdge}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-05: Unused import does not create CALLS edge (${dur}ms)`);
  }

  // NEG-06: Subpackage does not automatically inherit parent package symbols
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/parent/ParentService.java',
        content: `package com.example.parent;
public class ParentService {
    public void run() {
        ChildService svc;
    }
}`,
      },
      {
        path: 'src/main/java/com/example/parent/sub/ChildService.java',
        content: `package com.example.parent.sub;
public class ChildService {}`,
      },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const edge = out.relationships.find((r) => r.source === 'parentservice' && r.target.includes('childservice'));
    const passed = !edge;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-06',
      name: 'Subpackage does not automatically inherit symbols',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'No relationship without explicit import across subpackages',
      actual: `Edge found: ${!!edge}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-06: Package isolation (${dur}ms)`);
  }

  // NEG-07: Broken / invalid import does not crash analysis and does not produce a fake node
  {
    const start = Date.now();
    const files = [
      {
        path: 'src/main/java/com/example/BrokenService.java',
        content: `package com.example;
import com.nonexistent.fake.GhostService;
public class BrokenService {
    public void run() {}
}`,
      },
    ];
    let crashed = false;
    let out: any;
    try {
      out = analyzeJavaMavenCodebase(files);
    } catch {
      crashed = true;
    }
    const fakeNode = out?.entities.find((e: any) => e.name.toLowerCase().includes('ghost'));
    const passed = !crashed && !fakeNode && out.entities.length === 1;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-07',
      name: 'Broken / invalid import does not crash or create fake node',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'No crash, 0 fake nodes for GhostService',
      actual: `crashed: ${crashed}, fakeNode: ${fakeNode ? fakeNode.name : 'none'}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-07: Broken import resilience (${dur}ms)`);
  }

  // NEG-08: Non-Java files in src/main/java do not produce Java class nodes
  {
    const start = Date.now();
    const files = [
      { path: 'src/main/java/com/example/logback.xml', content: '<configuration></configuration>' },
      { path: 'src/main/java/com/example/messages.properties', content: 'app.name=Demo' },
      { path: 'src/main/java/com/example/App.java', content: 'package com.example; public class App {}' },
    ];
    const out = analyzeJavaMavenCodebase(files);
    const nonJavaNodes = out.entities.filter((e) => ['logback', 'messages'].includes(e.name.toLowerCase()));
    const passed = nonJavaNodes.length === 0 && out.entities.length === 1;
    const dur = Date.now() - start;
    results.push({
      testId: 'NEG-08',
      name: 'Non-Java files in src/main/java do not produce Java class nodes',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Only App recognized as entity, non-Java files excluded',
      actual: `Entities: ${out.entities.map((e) => e.name).join(', ')}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] NEG-08: Non-Java files in src/main/java excluded (${dur}ms)`);
  }

  // Write Phase 2 test report
  const allPassed = results.every((r) => r.status === 'PASS');
  console.log(`\n===================================================================`);
  console.log(`PHASE 2 SUMMARY: ${results.filter((r) => r.status === 'PASS').length}/${results.length} PASSED`);
  console.log(`ALL TESTS PASSED: ${allPassed}`);
  console.log(`===================================================================\n`);

  const reportPath = path.join(process.cwd(), 'reports', 'reconstruction-java-maven-tests.json');
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`Results saved to: ${reportPath}`);
}

runPhase2JavaTests().catch(console.error);
