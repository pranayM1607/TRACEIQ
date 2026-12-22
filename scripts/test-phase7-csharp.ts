import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import {
  analyzeCSharpCodebase,
  maskCSharpCommentsAndStrings,
  parseCSharpSourceFile,
  parseDotNetProjectFile,
  parseDotNetSolutionFile,
} from '../src/engine/csharpAnalyzer';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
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
      if (['bin', 'obj'].includes(entry.name.toLowerCase())) continue;
      out.push(...readFixtureFiles(full, rel));
    } else {
      out.push({ path: rel, content: fs.readFileSync(full, 'utf-8') });
    }
  }
  return out;
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ PHASE 7: C# / .NET / ASP.NET CORE TEST SUITE');
  console.log('===================================================================\n');

  const results: TestResult[] = [];
  const baseUrl = process.env.TRACEIQ_TEST_URL || 'http://127.0.0.1:5173';
  const fixtureRoot = path.join(process.cwd(), 'tests', 'fixtures', 'csharp', 'TraceIQCSharpDemo');
  const fixtureFiles = readFixtureFiles(fixtureRoot);

  // Build zip buffer for end-to-end ZIP & live browser upload testing
  const zip = new JSZip();
  for (const f of fixtureFiles) {
    zip.file(`TraceIQCSharpDemo/${f.path}`, f.content);
  }
  const fixtureZipBuffer = await zip.generateAsync({ type: 'uint8array' });

  const csOutput = analyzeCSharpCodebase(fixtureFiles);

  // 1..5: File detection, namespaces, classes, interfaces, struct/enum/record
  await runCase(results, 'CS-01..05', '.cs detection, namespaces, classes, interfaces, struct, enum & records', () => {
    const names = new Set(csOutput.parsedTypes.map((t) => t.name));
    assert.ok(names.has('OrdersController'));
    assert.ok(names.has('OrderService'));
    assert.ok(names.has('IOrderService'));
    assert.ok(names.has('OrderRepository'));
    assert.ok(names.has('IOrderRepository'));
    assert.ok(names.has('OrderDbContext'));
    assert.ok(names.has('PaymentGatewayClient'));
    assert.ok(names.has('OrderCreatedConsumer'));
    assert.ok(names.has('RequestAuditMiddleware'));

    const orderStatus = csOutput.parsedTypes.find((t) => t.name === 'OrderStatus');
    const moneyStruct = csOutput.parsedTypes.find((t) => t.name === 'Money');
    const createReqRec = csOutput.parsedTypes.find((t) => t.name === 'CreateOrderRequest');
    const orderDtoRec = csOutput.parsedTypes.find((t) => t.name === 'OrderDto');
    assert.equal(orderStatus?.kind, 'enum');
    assert.equal(moneyStruct?.kind, 'struct');
    assert.equal(createReqRec?.kind, 'record');
    assert.equal(orderDtoRec?.kind, 'record');
    assert.equal(orderStatus?.namespace, 'TraceIQCSharpDemo.Models');
    assert.equal(orderDtoRec?.namespace, 'TraceIQCSharpDemo.DTOs');

    // Also verify block-scoped namespace handling cleanly
    const blockNsParsed = parseCSharpSourceFile(
      'BlockNs.cs',
      `namespace Legacy.Billing {\n  public class InvoiceEngine { public void Run() {} }\n}`
    );
    assert.equal(blockNsParsed.types[0]?.fqcn, 'Legacy.Billing.InvoiceEngine');

    return `Parsed ${csOutput.parsedTypes.length} C# types across namespaces (classes, interfaces, structs, enums, records)`;
  });

  // 6 & 7: Generics, inheritance & interface implementation
  await runCase(results, 'CS-06/07', 'Generic types, inheritance (EXTENDS) & interface implementation (IMPLEMENTS)', () => {
    const paged = csOutput.parsedTypes.find((t) => t.name === 'PagedResult');
    const iRepo = csOutput.parsedTypes.find((t) => t.name === 'IRepository');
    assert.deepEqual(paged?.genericParams, ['T']);
    assert.equal(iRepo?.genericParams.length, 2);

    const implRels = csOutput.relationships.filter((r) => r.type === 'IMPLEMENTS');
    assert.ok(implRels.some((r) => r.source === 'orderservice' && r.target === 'iorderservice'));
    assert.ok(implRels.some((r) => r.source === 'orderrepository' && r.target === 'iorderrepository'));
    assert.ok(
      csOutput.relationships.some((r) => r.type === 'EXTENDS' && r.source === 'orderdbcontext' && r.target === 'dbcontext')
    );
    return `Verified generics & ${implRels.length} IMPLEMENTS + EXTENDS relationships`;
  });

  // 8 & 12: Dependency Injection & Constructor Injection (including open generics, ambiguous & unresolved)
  await runCase(results, 'CS-08/12', 'Constructor injection & ASP.NET Core DI registrations', () => {
    assert.ok(
      csOutput.relationships.some(
        (r) =>
          r.source === 'orderscontroller' &&
          r.target === 'orderservice' &&
          r.type === 'USES' &&
          r.relationshipState === 'CONFIRMED'
      ),
      'OrdersController constructor DI to OrderService (via IOrderService Scoped registration) must be CONFIRMED'
    );
    assert.ok(
      csOutput.relationships.some(
        (r) => r.source === 'orderservice' && r.target === 'orderrepository' && r.type === 'USES'
      )
    );
    assert.ok(csOutput.diRegistrations.some((d) => d.lifetime === 'Scoped' && d.serviceType === 'IOrderService'));
    assert.ok(csOutput.diRegistrations.some((d) => d.lifetime === 'DbContext' && d.dbProvider === 'PostgreSQL'));
    assert.ok(csOutput.diRegistrations.some((d) => d.lifetime === 'HttpClient' && d.baseAddressLiteral?.includes('billing.internal.example.com')));

    // Synthetic check: open generic DI registration & unresolved interface DI
    const synthOut = analyzeCSharpCodebase([
      {
        path: 'Startup.cs',
        content: `
          builder.Services.AddScoped(typeof(IRepo<>), typeof(EfRepo<>));
          builder.Services.AddTransient(typeof(UnknownDynamicFactory));
        `,
      },
      {
        path: 'Repo.cs',
        content: `
          public interface IRepo<T> {}
          public class EfRepo<T> : IRepo<T> {}
          public interface IMissingService {}
          public class ConsumerSvc {
            private readonly IMissingService _missing;
            public ConsumerSvc(IMissingService missing) { _missing = missing; }
          }
        `,
      },
    ]);
    assert.ok(synthOut.diRegistrations.some((d) => d.isGenericOpen && d.serviceType === 'IRepo'));
    assert.ok(synthOut.diRegistrations.some((d) => d.resolutionStatus === 'UNRESOLVED'));
    assert.ok(synthOut.unresolvedSymbols.some((u) => u.symbol.includes('IMissingService')));

    return `DI resolved (${csOutput.diRegistrations.length} registrations) + open generics & unresolved interface guard verified`;
  });

  // 9, 10, 11, 13: Controllers, Routes, Minimal APIs & Middleware ordering
  await runCase(results, 'CS-09/10/11/13', 'ASP.NET Core controllers, routes, Minimal APIs & Middleware order', () => {
    const apiNames = new Set(csOutput.entities.filter((e) => e.type === 'API').map((e) => e.name));
    assert.ok(apiNames.has('GET /api/orders/{id:guid}'), `Missing controller GET route in ${Array.from(apiNames).join(', ')}`);
    assert.ok(apiNames.has('POST /api/orders'), 'Missing controller POST route');
    assert.ok(apiNames.has('GET /health'), 'Missing Minimal API /health');
    assert.ok(apiNames.has('POST /api/minimal/orders'), 'Missing Minimal API /api/minimal/orders');

    assert.deepEqual(
      csOutput.middlewarePipeline.map((m) => `${m.order}:${m.name}`),
      [
        '1:UseHttpsRedirection',
        '2:UseRouting',
        '3:UseAuthentication',
        '4:UseAuthorization',
        '5:RequestAuditMiddleware',
      ]
    );
    assert.ok(
      csOutput.relationships.some(
        (r) => r.target === 'requestauditmiddleware' && r.type === 'USES' && r.protocol?.includes('#5')
      )
    );
    return `4 API routes (2 Controller + 2 Minimal API) + 5 ordered middleware stages verified`;
  });

  // 14, 15, 16: EF Core DbContext, DbSet, Fluent API, LINQ & Database provider neutrality
  await runCase(results, 'CS-14/15/16', 'EF Core DbContext, DbSet, Fluent API & LINQ SaveChanges', () => {
    const pgDb = csOutput.entities.find((e) => e.type === 'Database');
    assert.ok(pgDb && pgDb.technology === 'PostgreSQL');
    assert.ok(csOutput.relationships.some((r) => r.source === 'orderrepository' && r.target === 'orderdbcontext' && r.type === 'USES'));
    assert.ok(csOutput.relationships.some((r) => r.source === 'orderdbcontext' && r.target === pgDb.id && r.type === 'QUERIES'));
    assert.ok(csOutput.relationships.some((r) => r.source === 'order' && r.target === 'orderitem' && r.type === 'REFERENCES_TYPE' && r.protocol?.includes('Fluent API')));

    // Do NOT fabricate a DB vendor when no provider (UseNpgsql/UseSqlServer/etc.) is configured
    const noProvider = analyzeCSharpCodebase([
      {
        path: 'GenericContext.cs',
        content: `
          public class Widget {}
          public class GenericDbContext : DbContext {
            public DbSet<Widget> Widgets { get; set; }
          }
        `,
      },
    ]);
    const genericDb = noProvider.entities.find((e) => e.type === 'Database');
    assert.ok(genericDb);
    assert.ok(!/postgres|mysql|sql server/i.test(genericDb.technology), `Must not invent DB vendor: ${genericDb.technology}`);
    return `PostgreSQL (OrderDbContext) & neutral EF Core fallback ("${genericDb.technology}") verified`;
  });

  // 17, 18, 19: HttpClient (literal & dynamic unresolved), Async await & Messaging PUBLISHES/SUBSCRIBES
  await runCase(results, 'CS-17/18/19', 'HttpClient external/dynamic, async/await calls & MassTransit PUBLISHES/SUBSCRIBES', () => {
    const extStripeLike = csOutput.entities.find((e) => e.type === 'External System' && e.name === 'api.payments.example.com');
    assert.ok(extStripeLike, 'Expected external system api.payments.example.com');
    assert.ok(
      csOutput.relationships.some(
        (r) => r.source === 'paymentgatewayclient' && r.target === extStripeLike.id && r.type === 'CONNECTS_TO' && r.relationshipState === 'CONFIRMED'
      )
    );
    assert.ok(
      csOutput.relationships.some(
        (r) => r.source === 'paymentgatewayclient' && r.type === 'CONNECTS_TO' && r.relationshipState === 'UNRESOLVED'
      ),
      'Dynamic webhook URL must produce UNRESOLVED relationship'
    );

    const asyncCalls = csOutput.relationships.filter((r) => r.protocol?.includes('await'));
    assert.ok(asyncCalls.length >= 2);

    const channel = csOutput.entities.find((e) => e.id === 'topic-ordercreatedevent');
    assert.ok(channel, 'Expected OrderCreatedEvent Channel');
    assert.ok(csOutput.relationships.some((r) => r.source === 'orderservice' && r.target === channel.id && r.type === 'PUBLISHES'));
    assert.ok(csOutput.relationships.some((r) => r.source === channel.id && r.target === 'ordercreatedconsumer' && r.type === 'SUBSCRIBES'));
    return `External HTTP + dynamic URL UNRESOLVED + async await + MassTransit PUBLISHES/SUBSCRIBES verified`;
  });

  // 20, 21, 22: Source line evidence, Comment & String trap immunity, Nested classes & multiline signatures
  await runCase(results, 'CS-20/21/22', 'Line evidence, comment/string immunity, nested classes & multiline signatures', () => {
    assert.ok(!csOutput.parsedTypes.some((t) => t.name === 'CommentedOutDecoyController'));
    assert.ok(!csOutput.parsedTypes.some((t) => t.name === 'StringLiteralFakeService'));
    assert.ok(!csOutput.entities.some((e) => e.name.includes('never-exposed') || e.name.includes('ignored-comment-trap') || e.name.includes('not-an-endpoint')));
    assert.ok(csOutput.parsedTypes.some((t) => t.name === 'AuditEntry' && t.parentTypeName === 'Order'));

    const postActionHint = csOutput.executionHints.find(
      (h) => h.symbol === 'CreateOrder' && h.httpMethod === 'POST'
    );
    assert.ok(postActionHint && postActionHint.startLine > 35);

    const maskedCheck = maskCSharpCommentsAndStrings('// class Fake {}\nvar x = @"public class Nope {}";\npublic class Real {}');
    assert.ok(!maskedCheck.includes('Fake') && !maskedCheck.includes('Nope') && maskedCheck.includes('public class Real {}'));
    return `Nested Order.AuditEntry, multiline CreateOrder, line citations & 0 comment/string false positives`;
  });

  // 23 & 24: Execution-flow reconstruction & Evidence classifications
  await runCase(results, 'CS-23/24', 'Execution-flow reconstruction (Controller->Service->Repo->DbContext & async branch)', () => {
    const model = reconstructArchitecture({
      systemName: 'TraceIQCSharpDemo',
      inputType: 'codebase',
      entities: csOutput.entities,
      relationships: csOutput.relationships,
      executionHints: csOutput.executionHints,
    });
    const entryOpts = listExecutionEntryPoints(model);
    const postEp = entryOpts.find((o) => o.label === 'POST /api/orders');
    assert.ok(postEp, 'POST /api/orders entry point missing');

    const traced = traceExecutionPath(model, postEp.entryPointId);
    assert.equal(traced.analysisType, 'STATIC_CALL_FLOW');
    const stepComponents = traced.steps.map((s) => s.componentId);
    assert.ok(stepComponents.includes('orderscontroller'), 'Missing OrdersController step');
    assert.ok(stepComponents.includes('orderservice'), 'Missing OrderService step');
    assert.ok(stepComponents.includes('orderrepository'), 'Missing OrderRepository step');
    assert.ok(stepComponents.includes('orderdbcontext'), 'Missing OrderDbContext step');
    assert.ok(
      traced.branches.some((b) => b.isAsync && b.label.includes('OrderCreatedConsumer')),
      'Missing async OrderCreatedConsumer event branch in execution trace'
    );
    assert.ok(traced.confirmedCount >= 3);
    return `POST /api/orders traced ${traced.steps.length} steps + async consumer branch (${traced.confirmedCount}C/${traced.inferredCount}I/${traced.unresolvedCount}U)`;
  });

  // 25 & 26: End-to-end codebaseAnalyzer ZIP ingestion + .sln/.slnx/.csproj metadata + Objective 2 + Phase 6 Report
  await runCase(results, 'CS-25/26', 'End-to-end ZIP pipeline, .csproj/.sln/.slnx parsing, Risk & Phase 6 Report integration', async () => {
    const zipResult = await analyzeCodebaseZip(fixtureZipBuffer);
    assert.equal(zipResult.success, true);
    assert.ok(zipResult.manifestsFound.some((m) => m.endsWith('TraceIQCSharpDemo.csproj')));
    assert.ok(zipResult.manifestsFound.some((m) => m.endsWith('TraceIQCSharpDemo.sln')));

    const reconstructed = reconstructArchitecture({
      systemName: zipResult.systemName,
      inputType: 'codebase',
      entities: zipResult.entities,
      relationships: zipResult.relationships,
      inventory: zipResult.inventory,
      executionHints: zipResult.executionHints,
      sourceArtifacts: zipResult.manifestsFound,
    });
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(reconstructed);
    assert.ok(analysis.system_risk && analysis.system_risk.score >= 0);

    const report = buildComprehensiveReport({ model: reconstructed });
    assert.ok(report.projectProfile.detectedLanguages.includes('C#'), `Report must list C#, got ${report.projectProfile.detectedLanguages.join(', ')}`);
    assert.equal(report.sections.length, 13);
    assert.ok(report.executionFlows.entryPointsCount >= 4);

    // Multi-project .slnx & ProjectReference test
    const slnxProjs = parseDotNetSolutionFile(
      'App.slnx',
      `<Solution><Project Path="src/Api/Api.csproj" /><Project Path="src/Core/Core.csproj" /></Solution>`
    );
    assert.equal(slnxProjs.length, 2);
    const apiProj = parseDotNetProjectFile(
      'src/Api/Api.csproj',
      `<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup><ItemGroup><ProjectReference Include="..\\Core\\Core.csproj" /><PackageReference Include="MassTransit" Version="8.2.0" /></ItemGroup></Project>`
    );
    assert.deepEqual(apiProj.targetFrameworks, ['net10.0']);
    assert.equal(apiProj.projectReferences.length, 1);

    return `ZIP entities=${reconstructed.entities.length}, rels=${reconstructed.relationships.length}, risk=${analysis.system_risk.score}/100, report languages=[${report.projectProfile.detectedLanguages.join(', ')}]`;
  });

  // Live Browser Upload & Visualization Test
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    await runCase(results, 'CS-BROWSER', 'Live browser C# ZIP upload -> Graph, Execution Path, Decision Center & Phase 6 Report', async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 900 });
      const runtimeErrors: string[] = [];
      page.on('pageerror', (e) => runtimeErrors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') runtimeErrors.push(m.text());
      });

      const tmpZipPath = path.join(process.env.TEMP || '/tmp', 'traceiq-csharp-demo-upload.zip');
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
          () => document.body.innerText.includes('OrdersController') && document.body.innerText.includes('OrderService'),
          { timeout: 10000 }
        );

        // Open Decision Center -> Overview -> Full Report
        await page.click('[data-testid="sidebar-decision-overview"]');
        await page.waitForSelector('[data-testid="dc-open-report-btn"]', { timeout: 10000 });
        await page.click('[data-testid="dc-open-report-btn"]');
        await page.waitForSelector('[data-testid="report-section-2"]', { timeout: 10000 });
        const sec2Text = await page.$eval('[data-testid="report-section-2"]', (el) => el.textContent || '');
        assert.ok(sec2Text.includes('C#'), `Expected C# in Report Section 2, got: ${sec2Text}`);
        assert.equal(runtimeErrors.length, 0, `Runtime errors: ${runtimeErrors.join('; ')}`);
        return 'Live browser uploaded C# ZIP, rendered OrdersController/OrderService graph & Report Section 2 C# profile with 0 errors';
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
