import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import {
  analyzeGoCodebase,
  maskGoCommentsAndStrings,
  parseGoModFile,
  parseGoSourceFile,
  parseGoSumFile,
  parseGoWorkFile,
} from '../src/engine/goAnalyzer';
import { analyzeCodebaseFiles, analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { listExecutionEntryPoints, traceExecutionPath } from '../src/engine/executionFlowEngine';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { buildComprehensiveReport } from '../src/reporting/reportBuilder';

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  details: string;
}

async function runCase(
  results: TestResult[],
  id: string,
  name: string,
  fn: () => Promise<string> | string
) {
  const start = Date.now();
  try {
    const details = await fn();
    results.push({ id, name, status: 'PASS', durationMs: Date.now() - start, details });
    console.log(`[PASS] ${id}: ${name} (${Date.now() - start}ms) — ${details}`);
  } catch (err: any) {
    const msg = err?.message || String(err);
    results.push({ id, name, status: 'FAIL', durationMs: Date.now() - start, details: msg });
    console.error(`[FAIL] ${id}: ${name} — ${msg}`);
  }
}

function readFixtureFiles(dir: string, prefix = ''): Array<{ path: string; content: string }> {
  const out: Array<{ path: string; content: string }> = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (['vendor', 'bin', '.git'].includes(entry.name.toLowerCase())) continue;
      out.push(...readFixtureFiles(full, rel));
    } else {
      out.push({ path: rel, content: fs.readFileSync(full, 'utf-8') });
    }
  }
  return out;
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ PHASE 8: GO LANGUAGE & FRAMEWORK SUPPORT TEST SUITE');
  console.log('===================================================================\n');

  const results: TestResult[] = [];
  const baseUrl = process.env.TRACEIQ_TEST_URL || 'http://127.0.0.1:5173';
  const fixtureRoot = path.join(process.cwd(), 'tests', 'fixtures', 'go', 'TraceIQGoDemo');
  const fixtureFiles = readFixtureFiles(fixtureRoot);

  const zip = new JSZip();
  for (const f of fixtureFiles) {
    zip.file(`TraceIQGoDemo/${f.path}`, f.content);
  }
  const fixtureZipBuffer = await zip.generateAsync({ type: 'uint8array' });

  const goOut = analyzeGoCodebase(fixtureFiles);

  // Tests 1..4: .go files, package decls, import aliases, go.mod, go.sum, go.work
  await runCase(results, 'GO-01..04', '.go detection, packages, import aliases, go.mod/go.sum/go.work metadata', () => {
    assert.ok(goOut.parsedFiles.length >= 8);
    assert.equal(goOut.goMods.length, 1);
    assert.equal(goOut.goMods[0].modulePath, 'github.com/traceiq/orderdemo');
    assert.equal(goOut.goMods[0].goVersion, '1.22');
    assert.ok(goOut.externalDependencies.some((d) => d.name === 'github.com/gin-gonic/gin'));
    // Third-party module imports must NOT become Service nodes in the graph
    assert.ok(!goOut.entities.some((e) => e.type === 'Service' && e.name.toLowerCase().includes('gin-gonic')));

    const workerPf = goOut.parsedFiles.find((p) => p.filePath.includes('order_worker.go'));
    assert.ok(workerPf?.imports.some((i) => i.alias === 'kafkago' && i.importPath === 'github.com/segmentio/kafka-go'));

    const workParsed = parseGoWorkFile('go.work', 'go 1.22\nuse (\n  ./services/orders\n  ./services/billing\n)\n');
    assert.equal(workParsed.goVersion, '1.22');
    assert.deepEqual(workParsed.useDirs, ['services/orders', 'services/billing']);

    const sumCount = parseGoSumFile('go.sum', 'github.com/gin-gonic/gin v1.10.0 h1:abc=\ngithub.com/gin-gonic/gin v1.10.0/go.mod h1:def=\n');
    assert.equal(sumCount, 1);

    const modParsed = parseGoModFile('go.mod', 'module example.com/app\ngo 1.23\nrequire gorm.io/gorm v1.25.12\n');
    assert.equal(modParsed.modulePath, 'example.com/app');
    assert.equal(modParsed.requires.length, 1);
    return `Parsed ${goOut.parsedFiles.length} .go files, module=${goOut.goMods[0].modulePath} (Go ${goOut.goMods[0].goVersion}), import aliases & go.work/go.sum`;
  });

  // Tests 5..10: Functions, methods/receivers, structs, interfaces, embedded structs, generics
  await runCase(results, 'GO-05..10', 'Functions, pointer receivers, structs, interfaces, embedded structs & generics', () => {
    const allTypes = goOut.parsedFiles.flatMap((p) => p.types);
    const allFuncs = goOut.parsedFiles.flatMap((p) => p.functions);
    assert.ok(allTypes.some((t) => t.name === 'Order' && t.kind === 'struct'));
    assert.ok(allTypes.some((t) => t.name === 'OrderService' && t.kind === 'interface'));
    assert.ok(allTypes.some((t) => t.name === 'OrderDTO' && t.kind === 'alias'));
    assert.ok(allTypes.some((t) => t.name === 'OrderID' && t.kind === 'defined'));
    assert.ok(allTypes.some((t) => t.name === 'Repository' && t.genericParams.length === 1));

    assert.ok(allFuncs.some((f) => f.name === 'CreateOrder' && f.receiverType === 'OrderServiceImpl' && f.isPointerReceiver));
    assert.ok(allFuncs.some((f) => f.name === 'NewOrderService' && f.isConstructor));
    assert.ok(goOut.relationships.some((r) => r.source === 'order' && r.target === 'baseentity' && r.type === 'EXTENDS'));

    // Standalone generic function test
    const genParsed = parseGoSourceFile('util.go', 'package util\nfunc MapSlice[T any, R any](items []T, fn func(T) R) []R {\n  return nil\n}\n');
    assert.deepEqual(genParsed.functions[0]?.genericParams, ['T any', 'R any']);
    return `Verified structs, interfaces, pointer receivers, embedded EXTENDS & generic Repository[T] / MapSlice[T, R]`;
  });

  // Tests 11 & 12: Constructors, wiring & Go implicit interface satisfaction guard
  await runCase(results, 'GO-11/12', 'Constructors, main.go wiring & Go implicit interface satisfaction rules', () => {
    assert.ok(
      goOut.relationships.some(
        (r) => r.source === 'orderserviceimpl' && r.target === 'orderservice' && r.type === 'IMPLEMENTS' && r.relationshipState === 'CONFIRMED'
      ),
      'OrderServiceImpl -> OrderService must be CONFIRMED via NewOrderService'
    );
    assert.ok(
      goOut.relationships.some(
        (r) => r.source === 'gormorderrepository' && r.target === 'orderrepository' && r.type === 'IMPLEMENTS' && r.relationshipState === 'CONFIRMED'
      ),
      'GormOrderRepository -> OrderRepository must be CONFIRMED'
    );
    assert.ok(
      goOut.relationships.some((r) => r.source === 'orderhandler' && r.target === 'orderserviceimpl' && r.type === 'USES')
    );

    // Must NOT emit IMPLEMENTS based solely on 1 matching method name when interface requires 2 methods
    const partialOut = analyzeGoCodebase([
      {
        path: 'partial.go',
        content: `package p
type Store interface {
  Get(id string) error
  Save(v any) error
}
type PartialOnly struct{}
func (p *PartialOnly) Get(id string) error { return nil }
`,
      },
    ]);
    assert.equal(partialOut.relationships.filter((r) => r.type === 'IMPLEMENTS').length, 0);
    return `Confirmed wiring IMPLEMENTS & rejected single-method partial collision cleanly`;
  });

  // Tests 13..17: net/http, Gin, Echo, route groups & middleware
  await runCase(results, 'GO-13..17', 'net/http, Gin, Echo routes, group prefixes & middleware extraction', () => {
    const apiNames = new Set(goOut.entities.filter((e) => e.type === 'API').map((e) => e.name));
    assert.ok(apiNames.has('GET /health'), `Missing GET /health in ${Array.from(apiNames).join(', ')}`);
    assert.ok(apiNames.has('GET /api/v1/orders/:id'), `Missing GET /api/v1/orders/:id`);
    assert.ok(apiNames.has('POST /api/v1/orders'), `Missing POST /api/v1/orders`);

    assert.ok(goOut.relationships.some((r) => r.target === 'middleware-requestauditmiddleware' && r.type === 'USES'));

    // Standard net/http + Go 1.22 verbs + Echo multi-framework test
    const webOut = analyzeGoCodebase([
      {
        path: 'servers.go',
        content: `package web
import (
  "net/http"
  "github.com/labstack/echo/v4"
)
type Handler struct{}
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {}
func AuthWrap(next http.HandlerFunc) http.HandlerFunc { return next }
func SetupEcho(e *echo.Echo, h *Handler) {
  ev1 := e.Group("/v2")
  ev1.Use(EchoAudit)
  ev1.POST("/invoices", InvoiceCreate)
}
func SetupNetHttp(h *Handler) {
  mux := http.NewServeMux()
  mux.HandleFunc("GET /ping", AuthWrap(h.List))
  http.HandleFunc("/legacy", LegacyHandler)
}
func EchoAudit(next echo.HandlerFunc) echo.HandlerFunc { return next }
func InvoiceCreate(c echo.Context) error { return nil }
func LegacyHandler(w http.ResponseWriter, r *http.Request) {}
`,
      },
    ]);
    const webApis = new Set(webOut.entities.filter((e) => e.type === 'API').map((e) => e.name));
    assert.ok(webApis.has('GET /ping'), 'Missing net/http mux GET /ping');
    assert.ok(webApis.has('GET /legacy'), 'Missing net/http /legacy');
    assert.ok(webApis.has('POST /v2/invoices'), 'Missing Echo /v2/invoices');
    return `Verified Gin grouped routes + net/http ServeMux + Echo Group + middleware wrapping`;
  });

  // Tests 18..20: GORM models, associations, database/sql & driver neutrality
  await runCase(results, 'GO-18..20', 'GORM models, associations, database/sql & driver neutrality guard', () => {
    const dbEnt = goOut.entities.find((e) => e.type === 'Database');
    assert.ok(dbEnt && dbEnt.technology === 'PostgreSQL', `Expected PostgreSQL DB, got ${dbEnt?.technology}`);
    assert.ok(goOut.relationships.some((r) => r.source === 'gormorderrepository' && r.target === dbEnt.id && r.type === 'QUERIES'));
    assert.ok(goOut.relationships.some((r) => r.source === 'order' && r.target === 'orderitem' && r.type === 'REFERENCES_TYPE' && r.protocol?.includes('GORM')));

    // Driver neutrality when gorm.DB is used without postgres/mysql/sqlite import
    const neutralOut = analyzeGoCodebase([
      {
        path: 'repo.go',
        content: `package repo
import "gorm.io/gorm"
type ItemRepo struct { db *gorm.DB }
func (r *ItemRepo) List() { r.db.Find(nil) }
`,
      },
    ]);
    const neutralDb = neutralOut.entities.find((e) => e.type === 'Database');
    assert.ok(neutralDb && !/postgres|mysql|sqlite/i.test(neutralDb.technology), `Must not invent SQL dialect: ${neutralDb?.technology}`);

    // database/sql detection
    const sqlOut = analyzeGoCodebase([
      {
        path: 'sqlrepo.go',
        content: `package sqlrepo
import "database/sql"
type SqlRepo struct { db *sql.DB }
func (r *SqlRepo) Ping(ctx any) {
  d, _ := sql.Open("mysql", "dsn")
  _ = d.ExecContext(ctx, "SELECT 1")
}
`,
      },
    ]);
    const mySqlDb = sqlOut.entities.find((e) => e.type === 'Database');
    assert.equal(mySqlDb?.technology, 'MySQL');
    assert.ok(sqlOut.relationships.some((r) => r.protocol === 'database/sql' && r.type === 'QUERIES'));
    return `GORM PostgreSQL + associations + database/sql MySQL + neutral driver guard verified`;
  });

  // Tests 21 & 22: External HTTP client & Messaging (Kafka/NATS literal & dynamic UNRESOLVED)
  await runCase(results, 'GO-21/22', 'External HTTP client & messaging (literal vs dynamic UNRESOLVED)', () => {
    const extPay = goOut.entities.find((e) => e.type === 'External System' && e.name === 'payments.example.com');
    assert.ok(extPay, 'Expected payments.example.com external system');
    assert.ok(goOut.relationships.some((r) => r.source === 'httppaymentclient' && r.target === extPay.id && r.type === 'CONNECTS_TO' && r.relationshipState === 'CONFIRMED'));
    assert.ok(goOut.relationships.some((r) => r.source === 'httppaymentclient' && r.type === 'CONNECTS_TO' && r.relationshipState === 'UNRESOLVED'));

    const kafkaTopic = goOut.entities.find((e) => e.id === 'topic-orders-notifications');
    assert.ok(kafkaTopic, 'Expected Kafka orders.notifications topic');
    assert.ok(goOut.relationships.some((r) => r.source === 'ordernotificationworker' && r.target === kafkaTopic.id && r.type === 'PUBLISHES'));

    const dynMsg = analyzeGoCodebase([
      {
        path: 'msg.go',
        content: `package msg
import "github.com/nats-io/nats.go"
type Pub struct { nc *nats.Conn }
func (p *Pub) Send(subj string) { _ = p.nc.Publish(subj, []byte("hi")) }
`,
      },
    ]);
    assert.ok(dynMsg.relationships.some((r) => r.type === 'PUBLISHES' && r.relationshipState === 'UNRESOLVED'));
    return `External HTTP (CONFIRMED + dynamic UNRESOLVED) & Kafka/NATS messaging verified`;
  });

  // Tests 23..25: Goroutines, buffered channels, select, WaitGroup & context cancellation
  await runCase(results, 'GO-23..25', 'Goroutines, buffered channels, select, WaitGroup & context cancellation', () => {
    const chEnt = goOut.entities.find((e) => e.id === 'chan-eventsch');
    assert.ok(chEnt && chEnt.metadata?.channelBuffered === true, 'Expected buffered eventsCh channel node');
    assert.ok(goOut.relationships.some((r) => r.source === 'orderserviceimpl' && r.target === chEnt.id && r.type === 'PUBLISHES'));
    assert.ok(goOut.relationships.some((r) => r.source === chEnt.id && r.target === 'ordernotificationworker' && r.type === 'SUBSCRIBES'));

    const workerPf = goOut.parsedFiles.find((p) => p.filePath.includes('order_worker.go'));
    const startFn = workerPf?.functions.find((f) => f.name === 'Start');
    assert.ok(startFn?.hasSelect && startFn?.usesWaitGroup && startFn?.usesContextCancel);

    const svcPf = goOut.parsedFiles.find((p) => p.filePath.includes('order_service.go'));
    const createFn = svcPf?.functions.find((f) => f.name === 'CreateOrder');
    assert.ok(createFn?.hasSelect && createFn?.usesContextCancel);
    return `Buffered channel PUBLISHES/SUBSCRIBES + select/WaitGroup/context cancellation verified`;
  });

  // Tests 26..28: Execution flow, line evidence, comment & raw string trap immunity
  await runCase(results, 'GO-26..28', 'Execution flow (Controller->Service->Repo->DB + async goroutine/channel) & trap immunity', () => {
    assert.ok(!goOut.entities.some((e) => e.name.includes('CommentFake') || e.name.includes('StringLiteralFake') || e.name.includes('ignored-go-comment-trap') || e.name.includes('string-trap')));

    const masked = maskGoCommentsAndStrings('// type Fake struct{}\nx := `type Trap struct{}`\ntype Real struct{}');
    assert.ok(!masked.includes('Fake') && !masked.includes('Trap') && masked.includes('type Real struct{}'));

    const model = reconstructArchitecture({
      systemName: 'TraceIQGoDemo',
      inputType: 'codebase',
      entities: goOut.entities,
      relationships: goOut.relationships,
      executionHints: goOut.executionHints,
    });
    const postEp = listExecutionEntryPoints(model).find((o) => o.label === 'POST /api/v1/orders');
    assert.ok(postEp, 'POST /api/v1/orders entry point missing');

    const traced = traceExecutionPath(model, postEp.entryPointId);
    assert.equal(traced.analysisType, 'STATIC_CALL_FLOW');
    const stepIds = traced.steps.map((s) => s.componentId);
    assert.ok(stepIds.includes('orderhandler'), 'Missing OrderHandler step');
    assert.ok(stepIds.includes('orderserviceimpl'), 'Missing OrderServiceImpl step');
    assert.ok(stepIds.includes('gormorderrepository'), 'Missing GormOrderRepository step');
    assert.ok(traced.branches.some((b) => b.isAsync && b.label.includes('OrderNotificationWorker')), 'Missing async OrderNotificationWorker branch');
    assert.ok(traced.steps.every((s) => !s.sourceFile || typeof s.startLine === 'number'));
    return `POST /api/v1/orders traced ${traced.steps.length} steps + async goroutine worker branch (${traced.confirmedCount}C/${traced.inferredCount}I/${traced.unresolvedCount}U)`;
  });

  // Test 29: Mixed-language polyglot verification (Go + Spring Boot Java)
  await runCase(results, 'GO-29', 'Mixed-language (Go + Java Spring Boot) preserves both language graphs cleanly', async () => {
    const polyFiles = [
      ...fixtureFiles.map((f) => ({ path: `go-service/${f.path}`, content: f.content, isBinary: false })),
      {
        path: 'java-billing/pom.xml',
        content: `<project><groupId>com.example</groupId><artifactId>billing</artifactId><version>1.0.0</version><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency></dependencies></project>`,
        isBinary: false,
      },
      {
        path: 'java-billing/src/main/java/com/example/BillingController.java',
        content: `package com.example;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/billing")
public class BillingController {
  private final BillingService svc;
  public BillingController(BillingService svc) { this.svc = svc; }
  @GetMapping("/status")
  public String status() { return svc.check(); }
}
`,
        isBinary: false,
      },
      {
        path: 'java-billing/src/main/java/com/example/BillingService.java',
        content: `package com.example;
import org.springframework.stereotype.Service;
@Service
public class BillingService { public String check() { return "ok"; } }
`,
        isBinary: false,
      },
    ];
    const polyOut = await analyzeCodebaseFiles(polyFiles);
    assert.equal(polyOut.success, true);
    assert.ok(polyOut.entities.some((e) => e.id === 'orderhandler'), 'Go OrderHandler missing in polyglot output');
    assert.ok(polyOut.entities.some((e) => e.id === 'billingcontroller'), 'Java BillingController missing in polyglot output');
    assert.ok(polyOut.entities.some((e) => e.id === 'api-get-api-billing-status'), 'Java endpoint lost in polyglot output');
    assert.ok(polyOut.entities.some((e) => e.id === 'api-post-api-v1-orders'), 'Go endpoint lost in polyglot output');

    const report = buildComprehensiveReport({
      model: reconstructArchitecture({
        systemName: 'PolyglotGoJava',
        inputType: 'codebase',
        entities: polyOut.entities,
        relationships: polyOut.relationships,
        inventory: polyOut.inventory,
        executionHints: polyOut.executionHints,
      }),
    });
    assert.ok(report.projectProfile.detectedLanguages.includes('Go'));
    assert.ok(report.projectProfile.detectedLanguages.includes('Java'));
    return `Polyglot Go+Java preserved (${report.projectProfile.detectedLanguages.join(' + ')}, ${polyOut.entities.length} entities)`;
  });

  // Tests 30 & 31: Live browser ZIP upload -> Graph -> Decision Center -> Report
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    await runCase(results, 'GO-30/31', 'Live browser Go ZIP upload -> Graph, Execution Path, Decision Center & Phase 6 Report', async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 900 });
      const runtimeErrors: string[] = [];
      page.on('pageerror', (e) => runtimeErrors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') runtimeErrors.push(m.text());
      });

      const tmpZipPath = path.join(process.env.TEMP || '/tmp', 'traceiq-go-demo-upload.zip');
      fs.writeFileSync(tmpZipPath, fixtureZipBuffer);

      try {
        await page.goto(`${baseUrl}/#/analyze`, { waitUntil: 'networkidle0', timeout: 25000 });
        await page.evaluate(() => {
          const h = Array.from(document.querySelectorAll('h3, button, div')).find(
            (el) => el.textContent?.trim() === 'Upload Codebase (ZIP)'
          );
          (h as HTMLElement | undefined)?.click();
        });
        const input = await page.waitForSelector('input[type="file"][accept=".zip"]', { timeout: 8000 });
        await input!.uploadFile(tmpZipPath);
        await page.waitForFunction(() => document.body.innerText.includes('Analysis Complete:'), { timeout: 20000 });
        await page.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Reconstruct Architecture')
          );
          (btn as HTMLButtonElement | undefined)?.click();
        });

        await page.waitForSelector('.react-flow__node', { timeout: 15000 });
        await page.waitForFunction(
          () => document.body.innerText.includes('OrderHandler') && document.body.innerText.includes('OrderServiceImpl'),
          { timeout: 10000 }
        );

        await page.click('[data-testid="sidebar-decision-overview"]');
        await page.waitForSelector('[data-testid="dc-open-report-btn"]', { timeout: 10000 });
        await page.click('[data-testid="dc-open-report-btn"]');
        await page.waitForSelector('[data-testid="report-section-2"]', { timeout: 10000 });
        const sec2Text = await page.$eval('[data-testid="report-section-2"]', (el) => el.textContent || '');
        assert.ok(sec2Text.includes('Go'), `Expected Go in Report Section 2, got: ${sec2Text}`);
        assert.equal(runtimeErrors.length, 0, `Runtime errors: ${runtimeErrors.join('; ')}`);

        // Verify ZIP analysis report metadata offline too
        const zipRes = await analyzeCodebaseZip(fixtureZipBuffer);
        const mod = reconstructArchitecture({
          systemName: zipRes.systemName,
          inputType: 'codebase',
          entities: zipRes.entities,
          relationships: zipRes.relationships,
          inventory: zipRes.inventory,
          executionHints: zipRes.executionHints,
        });
        const obj2 = Objective2AnalysisEngine.analyzeArchitecture(mod);
        assert.ok(obj2.system_risk.score >= 0);

        return `Live browser uploaded Go ZIP (risk=${obj2.system_risk.score}/100), rendered OrderHandler/OrderServiceImpl graph & Report Section 2 Go profile with 0 errors`;
      } finally {
        if (fs.existsSync(tmpZipPath)) fs.unlinkSync(tmpZipPath);
      }
    });
  } finally {
    await browser.close();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
