import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { analyzePythonCodebase } from '../src/engine/pythonAnalyzer';
import { analyzeCodebaseFiles } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { GraphProjectionService } from '../src/engine/graphProjectionService';
import { classifyComponent } from '../src/engine/componentClassifier';

console.log('=== PHASE 8 WORKSTREAM B: CELERY QUEUE-TO-WORKER TRACING SUITE (B-01..B-23) ===\n');

// ---------------------------------------------------------------------------
// B-01: Task definition module without worker evidence (PUBLISHES only, 0 SUBSCRIBES, 0 CALLS)
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task
def send_email():
    pass
`,
    },
    {
      path: 'app/api.py',
      content: `from app.tasks import send_email

def handle_signup():
    send_email.delay()
`,
    },
  ]);

  const queue = out.entities.find((e) => e.id === 'celery-queue-celery');
  assert.ok(queue, 'Default logical queue created');
  assert.equal(queue?.type, 'Module');
  assert.equal(queue?.component_category, 'SOURCE_MODULE');
  assert.equal(queue?.is_runtime_component, false);
  assert.equal(queue?.operational_spof_eligible, false);
  assert.equal(queue?.metadata?.role, 'queue');
  assert.equal(queue?.technology, 'Message Queue Channel');

  assert.equal(out.entities.some((e) => e.id === 'celery-broker'), false, 'No shared celery-broker transit hub');
  assert.ok(
    out.relationships.some((r) => r.source === 'api-service' && r.target === 'celery-queue-celery' && r.type === 'PUBLISHES')
  );
  assert.equal(
    out.relationships.some((r) => r.type === 'SUBSCRIBES'),
    false,
    'Task-definition module must not receive SUBSCRIBES without worker evidence'
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'api-service' && r.target === 'tasks-service' && r.type === 'CALLS'),
    false,
    'Async .delay() dispatch and task-only import must not emit synchronous CALLS'
  );
  console.log('[PASS] B-01: Task module without worker evidence emits PUBLISHES only (0 false SUBSCRIBES, 0 false CALLS)');
}

// ---------------------------------------------------------------------------
// B-02: Task registration (include / autodiscover_tasks) vs worker subscription
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'proj/celery_app.py',
      content: `from celery import Celery
app = Celery('proj', include=['proj.email_tasks'])
app.autodiscover_tasks(['orders'])
`,
    },
    {
      path: 'proj/email_tasks.py',
      content: `from celery import shared_task

@shared_task(queue='emails')
def send_welcome():
    pass
`,
    },
    {
      path: 'orders/tasks.py',
      content: `from celery import shared_task

@shared_task(queue='orders')
def process_order():
    pass
`,
    },
  ]);

  assert.ok(out.celeryRegistrations && out.celeryRegistrations.length === 1);
  const reg = out.celeryRegistrations[0];
  assert.deepEqual(reg.includeModules, ['proj.email_tasks']);
  assert.deepEqual(reg.autodiscoverPackages, ['orders']);
  assert.ok(reg.registeredTaskNames.includes('proj.email_tasks.send_welcome'));
  assert.ok(reg.registeredTaskNames.includes('orders.tasks.process_order'));

  assert.equal(
    out.relationships.some((r) => r.type === 'SUBSCRIBES'),
    false,
    'include/autodiscover_tasks establishes registration metadata only, never SUBSCRIBES'
  );
  console.log('[PASS] B-02: Task registration captured separately without fabricating SUBSCRIBES edges');
}

// ---------------------------------------------------------------------------
// B-03: Explicit worker CLI subscription across Compose, Dockerfile, Procfile, Supervisord, shell, worker_main
// ---------------------------------------------------------------------------
{
  const res = analyzePythonCodebase([
    {
      path: 'proj/app.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task(queue='emails')
def send_mail():
    pass
`,
    },
    {
      path: 'docker-compose.yml',
      content: `services:
  email_worker:
    image: proj:latest
    command: celery -A proj.app worker -Q emails --loglevel=info
`,
    },
    {
      path: 'services/pdf/Dockerfile',
      content: `FROM python:3.12
CMD ["celery", "-A", "proj.app", "worker", "--queues=pdfs,reports"]
`,
    },
    {
      path: 'Procfile',
      content: `billing_worker: celery -A proj.app worker -Q billing
`,
    },
    {
      path: 'supervisord.conf',
      content: `[program:audit_consumer]
command=celery -A proj.app worker --queues audit
`,
    },
    {
      path: 'scripts/run_ops.sh',
      content: `#!/usr/bin/env bash
celery -A proj.app worker -Q ops
`,
    },
    {
      path: 'proj/embedded_worker.py',
      content: `from proj.app import app
if __name__ == '__main__':
    app.worker_main(['worker', '-Q', 'embedded'])
`,
    },
  ]);

  const checkSub = (q: string, workerIdContains: string) => {
    const qId = `celery-queue-${q}`;
    const rel = res.relationships.find(
      (r) => r.source === qId && r.target.includes(workerIdContains) && r.type === 'SUBSCRIBES'
    );
    assert.ok(rel, `Expected ${qId} -[SUBSCRIBES]-> *${workerIdContains}*`);
    assert.equal(rel?.confidence, 'HIGH');
  };

  checkSub('emails', 'email_worker');
  checkSub('pdfs', 'celery-worker-pdf-dockerfile');
  checkSub('reports', 'celery-worker-pdf-dockerfile');
  checkSub('billing', 'celery-worker-billing_worker');
  checkSub('audit', 'celery-worker-audit_consumer');
  checkSub('ops', 'celery-worker-run_ops');
  checkSub('embedded', 'embedded_worker-service');
  console.log('[PASS] B-03: Explicit worker CLI & programmatic subscriptions emit HIGH-confidence SUBSCRIBES edges');
}

// ---------------------------------------------------------------------------
// B-04: Worker without -Q flag infers deterministic default queue (MEDIUM), never arbitrary queues
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'proj/celery.py',
      content: `from celery import Celery
app = Celery('proj')
app.conf.task_default_queue = 'default_tasks'

@app.task(queue='emails')
def send_email():
    pass
`,
    },
    {
      path: 'Procfile',
      content: `generic_worker: celery -A proj.celery worker --loglevel=info
`,
    },
  ]);

  const subDefault = out.relationships.find(
    (r) => r.source === 'celery-queue-default_tasks' && r.target === 'celery-worker-generic_worker' && r.type === 'SUBSCRIBES'
  );
  assert.ok(subDefault, 'Worker without -Q subscribes only to deterministic task_default_queue');
  assert.equal(subDefault?.confidence, 'MEDIUM');
  assert.equal(
    out.relationships.some((r) => r.source === 'celery-queue-emails' && r.type === 'SUBSCRIBES'),
    false,
    'Worker without -Q must never be assigned unrelated decorator queue "emails"'
  );
  console.log('[PASS] B-04: Omitted -Q worker infers deterministic default queue (MEDIUM) without arbitrary queue leaks');
}

// ---------------------------------------------------------------------------
// B-05a: .apply_async & decorator precedence (call-site queue > @task(queue=) > task_routes > default)
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/celery_cfg.py',
      content: `from celery import Celery
app = Celery('app')
app.conf.task_routes = {'app.tasks.send_email': {'queue': 'bulk'}}
`,
    },
    {
      path: 'app/tasks.py',
      content: `from app.celery_cfg import app

@app.task(queue='emails')
def send_email():
    pass
`,
    },
    {
      path: 'app/caller_default.py',
      content: `from app.tasks import send_email
def run():
    send_email.delay()
`,
    },
    {
      path: 'app/caller_override.py',
      content: `from app.tasks import send_email
def run():
    send_email.apply_async(
        args=(1,),
        queue='urgent'
    )
`,
    },
  ]);

  assert.ok(
    out.relationships.some((r) => r.source === 'caller_default-service' && r.target === 'celery-queue-emails' && r.type === 'PUBLISHES'),
    '@app.task(queue="emails") overrides task_routes on .delay()'
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'caller_default-service' && r.target === 'celery-queue-bulk'),
    false
  );
  assert.ok(
    out.relationships.some((r) => r.source === 'caller_override-service' && r.target === 'celery-queue-urgent' && r.type === 'PUBLISHES'),
    '.apply_async(queue="urgent") overrides both decorator and task_routes'
  );
  console.log('[PASS] B-05a: .apply_async & decorator precedence verified');
}

// ---------------------------------------------------------------------------
// B-05b: send_task() WITH local app registry match
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'svc/celery_app.py',
      content: `from celery import Celery
app = Celery('svc', include=['svc.tasks'])
app.conf.task_routes = {'billing.*': {'queue': 'billing_route_q'}}
`,
    },
    {
      path: 'svc/tasks.py',
      content: `from svc.celery_app import app

@app.task(name='billing.charge', queue='billing_task_q')
def charge():
    pass
`,
    },
    {
      path: 'svc/dispatch_local.py',
      content: `from svc.celery_app import app
def run():
    app.send_task('billing.charge')
`,
    },
    {
      path: 'svc/dispatch_override.py',
      content: `from svc.celery_app import app
def run():
    app.send_task('billing.charge', queue='override_q')
`,
    },
  ]);

  assert.ok(
    out.relationships.some((r) => r.source === 'dispatch_local-service' && r.target === 'celery-queue-billing_task_q' && r.type === 'PUBLISHES'),
    'Locally registered task execution options merged by send_task() win over task_routes'
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'dispatch_local-service' && r.target === 'celery-queue-billing_route_q'),
    false,
    'task_routes must not receive spurious PUBLISHES when local task queue wins'
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'dispatch_local-service' && r.target === 'celery_app-service' && r.type === 'CALLS'),
    false,
    'from svc.celery_app import app used solely for send_task() must suppress false synchronous CALLS'
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'dispatch_override-service' && r.target === 'celery_app-service' && r.type === 'CALLS'),
    false
  );
  assert.ok(
    out.relationships.some((r) => r.source === 'tasks-service' && r.target === 'celery_app-service' && r.type === 'CALLS'),
    'Task definition module using @app.task retains structural CALLS coupling to celery_app'
  );
  assert.ok(
    out.relationships.some((r) => r.source === 'dispatch_override-service' && r.target === 'celery-queue-override_q' && r.type === 'PUBLISHES'),
    'Explicit send_task(queue=...) overrides local task options'
  );
  console.log('[PASS] B-05b: send_task() WITH local registry lookup applies task queue over task_routes, lets explicit queue= win, & suppresses false CALLS');
}

// ---------------------------------------------------------------------------
// B-05c: send_task() WITHOUT local app registry match
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'api/producer.py',
      content: `from celery import Celery
producer_app = Celery('api')
producer_app.conf.task_routes = {'billing.*': {'queue': 'billing_route_q'}}

def trigger():
    producer_app.send_task('billing.charge')
`,
    },
    {
      path: 'api/producer_override.py',
      content: `from celery import Celery
direct_app = Celery('api_direct')
direct_app.conf.task_routes = {'billing.*': {'queue': 'billing_route_q'}}

def trigger():
    direct_app.send_task('billing.charge', queue='direct_q')
`,
    },
    {
      path: 'worker/billing_worker.py',
      content: `from celery import Celery
worker_app = Celery('worker')

@worker_app.task(name='billing.charge', queue='worker_only_q')
def charge():
    pass
`,
    },
  ]);

  assert.ok(
    out.relationships.some((r) => r.source === 'producer-service' && r.target === 'celery-queue-billing_route_q' && r.type === 'PUBLISHES'),
    'Unregistered send_task() ignores separate worker_app decorator queue and uses producer task_routes'
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'producer-service' && r.target === 'celery-queue-worker_only_q'),
    false
  );
  assert.ok(
    out.relationships.some((r) => r.source === 'producer_override-service' && r.target === 'celery-queue-direct_q' && r.type === 'PUBLISHES')
  );
  console.log('[PASS] B-05c: send_task() WITHOUT local registry ignores remote @task(queue=) and uses producer routes / explicit queue=');
}

// ---------------------------------------------------------------------------
// B-05d: Ordered items-format task_routes vs overlapping dictionary pattern safety
// ---------------------------------------------------------------------------
{
  // Ordered tuple sequence: glob first beats exact below it
  const orderedGlobFirst = analyzePythonCodebase([
    {
      path: 'app/c.py',
      content: `from celery import Celery
app = Celery('c')
app.conf.task_routes = ([
    ('jobs.*', {'queue': 'catchall'}),
    ('jobs.critical', {'queue': 'priority'}),
],)

@app.task(name='jobs.critical')
def crit():
    pass

def run():
    crit.delay()
`,
    },
  ]);
  assert.ok(
    orderedGlobFirst.relationships.some((r) => r.target === 'celery-queue-catchall' && r.type === 'PUBLISHES'),
    'Ordered router evaluates rules sequentially (glob before exact)'
  );

  // Ordered tuple sequence: exact first beats glob below it
  const orderedExactFirst = analyzePythonCodebase([
    {
      path: 'app/c.py',
      content: `from celery import Celery
app = Celery('c')
app.conf.task_routes = ([
    ('jobs.critical', {'queue': 'priority'}),
    ('jobs.*', {'queue': 'catchall'}),
],)

@app.task(name='jobs.critical')
def crit():
    pass

def run():
    crit.delay()
`,
    },
  ]);
  assert.ok(
    orderedExactFirst.relationships.some((r) => r.target === 'celery-queue-priority' && r.type === 'PUBLISHES')
  );

  // Overlapping dict patterns: MUST NOT infer precedence from source declaration order
  const overlappingDict = analyzePythonCodebase([
    {
      path: 'app/d.py',
      content: `from celery import Celery
app = Celery('d')
app.conf.task_routes = {
    'jobs.critical': {'queue': 'priority'},
    'jobs.*': {'queue': 'catchall'},
}

@app.task(name='jobs.critical')
def crit():
    pass

def run():
    crit.delay()
`,
    },
  ]);
  assert.equal(
    overlappingDict.relationships.some((r) => r.type === 'PUBLISHES'),
    false,
    'Overlapping dict task_routes must not fabricate a queue edge from declaration order'
  );
  assert.ok(
    overlappingDict.unresolvedSymbols.some((u) => u.reason.includes('Overlapping patterns'))
  );
  console.log('[PASS] B-05d: Ordered items-format routes follow sequence order; overlapping dict patterns remain UNRESOLVED');
}

// ---------------------------------------------------------------------------
// B-05e: Unprovable local registration under dynamic discovery + conflicting task/route queue
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/producer.py',
      content: `import importlib
from celery import Celery
app = Celery('p', include=get_modules())
app.conf.task_routes = {'pkg.run': {'queue': 'q_route'}}

def fire():
    app.send_task('pkg.run')
`,
    },
    {
      path: 'pkg/mod.py',
      content: `from celery import shared_task

@shared_task(name='pkg.run', queue='q_task')
def run():
    pass
`,
    },
  ]);

  assert.equal(
    out.relationships.some((r) => r.type === 'PUBLISHES'),
    false,
    'Indeterminate registration with conflicting task/route queues must emit 0 fabricated PUBLISHES edges'
  );
  assert.ok(out.unresolvedSymbols.some((u) => u.reason.includes('local registry')));
  console.log('[PASS] B-05e: Unprovable registration with conflicting queues records unresolved evidence without inventing edges');
}

// ---------------------------------------------------------------------------
// B-06 & B-07: Multiple workers separating queues vs sharing a queue
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('app')

@app.task(queue='emails')
def send_mail(): pass

@app.task(queue='billing')
def bill(): pass

@app.task(queue='jobs')
def run_job(): pass
`,
    },
    {
      path: 'app/email_api.py',
      content: `from app.tasks import send_mail
def go():
    send_mail.delay()
`,
    },
    {
      path: 'docker-compose.yml',
      content: `services:
  email_worker:
    command: celery -A app.tasks worker -Q emails
  billing_worker:
    command: celery -A app.tasks worker -Q billing
  jobs_worker_a:
    command: celery -A app.tasks worker -Q jobs
  jobs_worker_b:
    command: celery -A app.tasks worker -Q jobs
`,
    },
  ]);

  assert.ok(out.relationships.some((r) => r.source === 'email_api-service' && r.target === 'celery-queue-emails' && r.type === 'PUBLISHES'));
  assert.ok(out.relationships.some((r) => r.source === 'celery-queue-emails' && r.target === 'email_worker' && r.type === 'SUBSCRIBES'));
  assert.equal(
    out.relationships.some((r) => r.source === 'celery-queue-emails' && r.target === 'billing_worker'),
    false,
    'Separate queues never cross-wire to unrelated workers'
  );
  assert.equal(out.entities.some((e) => e.id === 'celery-broker'), false);
  assert.ok(out.relationships.some((r) => r.source === 'celery-queue-jobs' && r.target === 'jobs_worker_a' && r.type === 'SUBSCRIBES'));
  assert.ok(out.relationships.some((r) => r.source === 'celery-queue-jobs' && r.target === 'jobs_worker_b' && r.type === 'SUBSCRIBES'));
  console.log('[PASS] B-06 & B-07: Disjoint queues isolated; shared queue connects cleanly to multiple workers');
}

// ---------------------------------------------------------------------------
// B-08: Dynamic queues, dynamic task names, dynamic CLI flags -> unresolved, zero fabricated edges
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/dyn.py',
      content: `from celery import Celery
app = Celery('dyn')

@app.task
def work(): pass

def trigger(q_name, t_name):
    work.apply_async(args=(1,), queue=q_name)
    app.send_task(t_name, queue='fixed')
`,
    },
    {
      path: 'scripts/start.sh',
      content: `#!/bin/sh
celery -A app.dyn worker -Q $DYNAMIC_QUEUE
`,
    },
  ]);

  assert.equal(out.relationships.some((r) => r.type === 'PUBLISHES' || r.type === 'SUBSCRIBES'), false);
  assert.ok(out.unresolvedSymbols.length >= 3);
  console.log('[PASS] B-08: Dynamic queue/task/CLI expressions emit 0 fabricated edges and log unresolvedSymbols');
}

// ---------------------------------------------------------------------------
// B-09: Custom task name (name=..., bind=True), qualified dispatch, & multi-line apply_async
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'billing/handlers.py',
      content: `from celery import Celery
app = Celery('billing')

@app.task(
    name='billing.charge_card',
    bind=True,
    queue='payments'
)
def execute(self, order_id):
    pass
`,
    },
    {
      path: 'billing/web.py',
      content: `from billing import handlers
from billing.handlers import app

def pay():
    handlers.execute.delay(99)
    app.send_task(
        'billing.charge_card',
        args=[99]
    )
`,
    },
  ]);

  assert.ok(
    out.relationships.some((r) => r.source === 'web-service' && r.target === 'celery-queue-payments' && r.type === 'PUBLISHES')
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'web-service' && r.target === 'handlers-service' && r.type === 'CALLS'),
    false,
    'Async-only `from billing import handlers` and `from billing.handlers import app` must not emit synchronous CALLS'
  );
  console.log('[PASS] B-09: Custom task names (bind=True), qualified dispatch, multiline calls, & async CALLS suppression resolved');
}

// ---------------------------------------------------------------------------
// B-10: Mixed sync+async preserves CALLS vs async-only suppresses CALLS; broker metadata honesty
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `import os
from celery import Celery
app = Celery('app', broker=os.environ['CELERY_BROKER_URL'])

@app.task(queue='mail')
def notify(): pass

def format_body(x):
    return str(x)
`,
    },
    {
      path: 'app/async_only.py',
      content: `from app.tasks import notify
def run():
    notify.delay()
`,
    },
    {
      path: 'app/mixed_caller.py',
      content: `from app.tasks import notify, format_body
def run():
    msg = format_body("hi")
    notify.delay()
`,
    },
  ]);

  assert.ok(out.relationships.some((r) => r.source === 'async_only-service' && r.target === 'celery-queue-mail' && r.type === 'PUBLISHES'));
  assert.equal(
    out.relationships.some((r) => r.source === 'async_only-service' && r.target === 'tasks-service' && r.type === 'CALLS'),
    false,
    'Async-only task import must suppress synchronous CALLS'
  );
  assert.ok(out.relationships.some((r) => r.source === 'mixed_caller-service' && r.target === 'celery-queue-mail' && r.type === 'PUBLISHES'));
  assert.ok(
    out.relationships.some((r) => r.source === 'mixed_caller-service' && r.target === 'tasks-service' && r.type === 'CALLS'),
    'Mixed sync helper + async task import preserves genuine synchronous CALLS'
  );
  const mailQueue = out.entities.find((e) => e.id === 'celery-queue-mail');
  assert.equal(mailQueue?.metadata?.brokerConfigStatus, 'DYNAMIC_OR_ENV');
  console.log('[PASS] B-10: Mixed vs async-only CALLS semantics and dynamic broker metadata honesty verified');
}

// ---------------------------------------------------------------------------
// B-11: Queue Classification, TS & Python SPOF Safety, & Non-Celery Codebase Regression
// ---------------------------------------------------------------------------
{
  // Part 1: Non-Celery module calling `.delay()` on non-Celery helper emits 0 Celery artifacts
  const nonCelery = analyzePythonCodebase([
    {
      path: 'utils/timer.py',
      content: `class Animator:
    def delay(self, ms): pass
`,
    },
    {
      path: 'app/view.py',
      content: `from utils.timer import Animator
def render(anim):
    anim.delay(100)
`,
    },
  ]);
  assert.equal(nonCelery.entities.some((e) => e.id.startsWith('celery-')), false);
  assert.equal(nonCelery.relationships.some((r) => r.type === 'PUBLISHES' || r.type === 'SUBSCRIBES'), false);

  // Part 2: Compose + Python integration + TS/Python Queue Classification & SPOF safety check
  const analyzed = await analyzeCodebaseFiles([
    {
      path: 'api.py',
      content: `from tasks import send_email
def signup():
    send_email.delay()
`,
    },
    {
      path: 'api_two.py',
      content: `from tasks import send_email
def resend():
    send_email.delay()
`,
    },
    {
      path: 'tasks.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task(queue='emails')
def send_email(): pass
`,
    },
    {
      path: 'docker-compose.yml',
      content: `services:
  email_worker:
    image: proj
    command: celery -A tasks worker -Q emails
`,
    },
  ]);

  const model = reconstructArchitecture({
    systemName: 'CelerySpofCheck',
    inputType: 'codebase',
    entities: analyzed.entities,
    relationships: analyzed.relationships,
  });

  const proj = GraphProjectionService.projectRelationships(model.relationships);
  assert.equal(
    proj.dependency.some((r) => r.type === 'PUBLISHES') && proj.dependency.some((r) => r.type === 'SUBSCRIBES'),
    true,
    'PUBLISHES and SUBSCRIBES project cleanly into dependency view'
  );

  const queueEntity = model.entities.find((e) => e.id === 'celery-queue-emails')!;
  assert.ok(queueEntity);
  const tsCls = classifyComponent(queueEntity);
  assert.equal(tsCls.component_category, 'SOURCE_MODULE');
  assert.equal(tsCls.is_runtime_component, false);
  assert.equal(tsCls.operational_spof_eligible, false);

  const tsAnalysis = Objective2AnalysisEngine.analyzeArchitecture(model, 'celery-spof-check');
  const queueTsSpof = tsAnalysis.spofs.find((s) => s.component_id === 'celery-queue-emails');
  assert.equal(queueTsSpof?.is_operational_spof_candidate, false);
  assert.equal(queueTsSpof?.is_spof, false);
  assert.equal(queueTsSpof?.spof_classification, 'STRUCTURAL_ARTICULATION_ONLY');

  // Verify Python backend SpofService & classifier_service match TS exactly on both populated & stripped queue entities
  const pyCheckScript = `
import json, sys
from app.models.schemas import ArchitectureModel, ArchitectureEntity
from app.services.classifier_service import classify_component
from app.services.pipeline_service import AnalysisPipeline

payload = json.loads(sys.stdin.read())
model = ArchitectureModel(**payload)
q_ent = next(e for e in model.entities if e.id == "celery-queue-emails")
cls_pop = classify_component(q_ent)
q_raw = ArchitectureEntity(**{k: v for k, v in q_ent.model_dump().items() if k not in ("component_category", "is_runtime_component", "operational_spof_eligible")})
cls_raw = classify_component(q_raw)
res = AnalysisPipeline.execute_analysis(model, project_id="celery-spof-check")
q_spof = next((s for s in res.spofs if s.component_id == "celery-queue-emails"), None)
print(json.dumps({
  "py_cls": cls_pop,
  "py_cls_raw": cls_raw,
  "py_spof_class": q_spof.spof_classification if q_spof else None,
  "py_is_spof": q_spof.is_spof if q_spof else None,
  "py_is_op": q_spof.is_operational_spof_candidate if q_spof else None,
  "py_dim3": next(d.weighted_score for d in res.system_risk.dimensions if d.key == "spof")
}))
`;
  const pyExe = path.join(process.cwd(), 'objective2', 'backend', '.venv', 'Scripts', 'python.exe');
  const pyOutRaw = execFileSync(pyExe, ['-c', pyCheckScript], {
    cwd: path.join(process.cwd(), 'objective2', 'backend'),
    input: JSON.stringify(model),
    encoding: 'utf-8',
  });
  const pyOut = JSON.parse(pyOutRaw.trim());
  assert.equal(pyOut.py_cls.component_category, 'SOURCE_MODULE');
  assert.equal(pyOut.py_cls.is_runtime_component, false);
  assert.equal(pyOut.py_cls.operational_spof_eligible, false);
  assert.equal(pyOut.py_cls_raw.component_category, 'SOURCE_MODULE');
  assert.equal(pyOut.py_cls_raw.is_runtime_component, false);
  assert.equal(pyOut.py_cls_raw.operational_spof_eligible, false);
  assert.equal(pyOut.py_is_spof, false);
  assert.equal(pyOut.py_is_op, false);
  assert.equal(pyOut.py_spof_class, 'STRUCTURAL_ARTICULATION_ONLY');
  const tsDim3 = tsAnalysis.system_risk?.dimensions.find((d) => d.key === 'spof')?.weighted_score;
  assert.equal(tsDim3, 0);
  assert.equal(pyOut.py_dim3, 0);
  assert.equal(tsDim3, pyOut.py_dim3);

  const tsRawCls = classifyComponent({
    ...queueEntity,
    component_category: undefined,
    is_runtime_component: undefined,
    operational_spof_eligible: undefined,
  });
  assert.equal(tsRawCls.component_category, 'SOURCE_MODULE');
  assert.equal(tsRawCls.is_runtime_component, false);
  assert.equal(tsRawCls.operational_spof_eligible, false);

  console.log('[PASS] B-11: Non-Celery gate & TS/Python Queue classification + operational SPOF parity verified (is_spof=false, category=SOURCE_MODULE)');
}

// ---------------------------------------------------------------------------
// B-12: Async CALLS suppression across `from pkg import mod [as alias]` & `from pkg.app import app` vs sync preservation
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'pkg/tasks_mod.py',
      content: `from celery import Celery
app = Celery('pkg')

@app.task(queue='emails')
def send_receipt():
    pass

def build_subject(x):
    return f"Receipt {x}"
`,
    },
    {
      path: 'pkg/caller_mod_import.py',
      content: `from pkg import tasks_mod as tm
from pkg.tasks_mod import app as celery_app

def trigger():
    tm.send_receipt.delay()
    celery_app.send_task('pkg.tasks_mod.send_receipt', queue='emails')
`,
    },
    {
      path: 'pkg/caller_mixed.py',
      content: `from pkg import tasks_mod
def trigger():
    subj = tasks_mod.build_subject(1)
    tasks_mod.send_receipt.delay()
    return subj
`,
    },
  ]);

  assert.ok(
    out.relationships.some((r) => r.source === 'caller_mod_import-service' && r.target === 'celery-queue-emails' && r.type === 'PUBLISHES')
  );
  assert.equal(
    out.relationships.some((r) => r.source === 'caller_mod_import-service' && r.target === 'tasks_mod-service' && r.type === 'CALLS'),
    false,
    'Module-alias + app send_task async-only imports suppress false CALLS'
  );
  assert.ok(
    out.relationships.some((r) => r.source === 'caller_mixed-service' && r.target === 'tasks_mod-service' && r.type === 'CALLS'),
    'Module import with genuine synchronous helper call preserves synchronous CALLS'
  );
  assert.ok(
    out.relationships.some((r) => r.source === 'caller_mixed-service' && r.target === 'celery-queue-emails' && r.type === 'PUBLISHES')
  );
  console.log('[PASS] B-12: Module & app async-only imports suppress CALLS while mixed sync+async module usage preserves CALLS');
}

// ---------------------------------------------------------------------------
// B-13: Relationship deduplication (no duplicate rel IDs) & distinct type preservation
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'billing/handlers.py',
      content: `from celery import Celery
app = Celery('billing')

@app.task(queue='pay_q')
def charge(): pass

def helper_a(): return 1
def helper_b(): return 2
`,
    },
    {
      path: 'billing/two_async_imports.py',
      content: `from billing import handlers
from billing.handlers import app, charge

def fire():
    handlers.charge.delay()
    charge.delay()
    app.send_task('billing.handlers.charge')
`,
    },
    {
      path: 'billing/two_sync_imports.py',
      content: `from billing.handlers import helper_a
from billing.handlers import helper_b, charge

def run():
    charge.delay()
    return helper_a() + helper_b()
`,
    },
  ]);

  assert.equal(
    out.relationships.some((r) => r.source === 'two_async_imports-service' && r.target === 'handlers-service' && r.type === 'CALLS'),
    false,
    'Two async-only imports referencing the same module emit 0 CALLS'
  );
  const pubRels = out.relationships.filter(
    (r) => r.source === 'two_async_imports-service' && r.target === 'celery-queue-pay_q' && r.type === 'PUBLISHES'
  );
  assert.equal(pubRels.length, 1, 'Repeated PUBLISHES edges to same queue deduplicate by relId');
  assert.ok((pubRels[0].contributingReferences?.length || 0) >= 2, 'Deduplicated relationship preserves contributing evidence');

  const syncCalls = out.relationships.filter(
    (r) => r.source === 'two_sync_imports-service' && r.target === 'handlers-service' && r.type === 'CALLS'
  );
  assert.equal(syncCalls.length, 1, 'Duplicate CALLS between same source/target collapse to 1 record');
  assert.ok((syncCalls[0].contributingReferences?.length || 0) >= 2);
  assert.ok(
    out.relationships.some((r) => r.source === 'two_sync_imports-service' && r.target === 'celery-queue-pay_q' && r.type === 'PUBLISHES'),
    'Distinct relationship types (CALLS vs PUBLISHES) remain preserved separately'
  );
  console.log('[PASS] B-13: Duplicate relIds deduplicated while preserving multi-site evidence and distinct relationship types');
}

// ---------------------------------------------------------------------------
// B-14: Multi-app @shared_task conflict detection vs unanimous agreement
// ---------------------------------------------------------------------------
{
  const conflictOut = analyzePythonCodebase([
    {
      path: 'pkg/shared.py',
      content: `from celery import shared_task
@shared_task
def work(): pass
`,
    },
    {
      path: 'pkg/app_a.py',
      content: `from celery import Celery
app_a = Celery('a', include=['pkg.shared'])
app_a.conf.task_routes = {'pkg.shared.work': {'queue': 'q_a'}}
`,
    },
    {
      path: 'pkg/app_b.py',
      content: `from celery import Celery
app_b = Celery('b', include=['pkg.shared'])
app_b.conf.task_routes = {'pkg.shared.work': {'queue': 'q_b'}}
`,
    },
    {
      path: 'pkg/caller.py',
      content: `from pkg.shared import work
def go():
    work.delay()
`,
    },
  ]);

  assert.equal(
    conflictOut.relationships.some((r) => r.type === 'PUBLISHES'),
    false,
    'Conflicting multi-app @shared_task routing must emit 0 arbitrary PUBLISHES edges'
  );
  assert.ok(
    conflictOut.unresolvedSymbols.some((u) => u.reason.includes('Ambiguous multi-app @shared_task routing'))
  );

  const unanimousOut = analyzePythonCodebase([
    {
      path: 'pkg/shared.py',
      content: `from celery import shared_task
@shared_task
def sync_user(): pass
`,
    },
    {
      path: 'pkg/app_a.py',
      content: `from celery import Celery
app_a = Celery('a', include=['pkg.shared'])
app_a.conf.task_routes = {'pkg.shared.sync_user': {'queue': 'shared_q'}}
`,
    },
    {
      path: 'pkg/app_b.py',
      content: `from celery import Celery
app_b = Celery('b', include=['pkg.shared'])
app_b.conf.task_routes = {'pkg.shared.sync_user': {'queue': 'shared_q'}}
`,
    },
    {
      path: 'pkg/caller.py',
      content: `from pkg.shared import sync_user
def go():
    sync_user.delay()
`,
    },
  ]);
  assert.ok(
    unanimousOut.relationships.some((r) => r.source === 'caller-service' && r.target === 'celery-queue-shared_q' && r.type === 'PUBLISHES'),
    'Unanimous multi-app @shared_task routing emits expected PUBLISHES edge'
  );
  console.log('[PASS] B-14: Multi-app @shared_task conflicts report unresolvedSymbols; unanimous routing emits PUBLISHES');
}

// ---------------------------------------------------------------------------
// B-15: Non-Celery `.send_task(..., queue=...)` receiver negative test
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'jobs/celery_app.py',
      content: `from celery import Celery
app = Celery('jobs')
`,
    },
    {
      path: 'other/scheduler.py',
      content: `class LocalScheduler:
    def send_task(self, name, queue=None):
        return (name, queue)

def dispatch(sched):
    sched.send_task('nightly_cleanup', queue='fake_q')
`,
    },
  ]);

  assert.equal(out.entities.some((e) => e.id.startsWith('celery-queue-')), false, 'Non-Celery send_task must create 0 queue entities');
  assert.equal(
    out.relationships.some((r) => r.type === 'PUBLISHES'),
    false,
    'Non-Celery send_task with queue= must emit 0 PUBLISHES relationships'
  );
  console.log('[PASS] B-15: Non-Celery .send_task(..., queue=...) receiver emits 0 queue entities and 0 PUBLISHES');
}

// ---------------------------------------------------------------------------
// B-16: Executable-code filtering (comments, triple-quoted docstrings, and string literals ignored)
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('a')

@app.task(queue='real_q')
def ok(): pass
`,
    },
    {
      path: 'app/docs_and_strings.py',
      content: `"""
Module docstring example:
    ok.delay()
    app.send_task('app.tasks.ok', queue='doc_q')
"""
from app.tasks import ok, app

def describe():
    doc = '''
    ok.apply_async(queue='single_triple_q')
    '''
    msg = "ok.delay()"
    # ok.delay()
    return doc + msg + str(ok) + str(app)

def execute_real():
    print("ignored: ok.delay()"); ok.delay()
`,
    },
  ]);

  assert.equal(out.entities.some((e) => e.id === 'celery-queue-doc_q' || e.id === 'celery-queue-single_triple_q'), false);
  const pub = out.relationships.filter((r) => r.source === 'docs_and_strings-service' && r.type === 'PUBLISHES');
  assert.equal(pub.length, 1);
  assert.equal(pub[0].target, 'celery-queue-real_q');
  assert.equal(pub[0].sourceEvidence?.line, 17, 'Only real executable ok.delay() on line 17 emits PUBLISHES');
  console.log('[PASS] B-16: Comments, triple-quoted docstrings, and string literals ignored while executable dispatches extract accurately');
}

// ---------------------------------------------------------------------------
// B-17: Multi-service Docker Compose environment default queue scoping
// ---------------------------------------------------------------------------
{
  // Case 1: Static Python task_default_queue preserved despite multiple worker service env defaults
  const scopedOut = analyzePythonCodebase([
    {
      path: 'a.py',
      content: `from celery import Celery
app = Celery('a')
app.conf.task_default_queue = 'app_static_q'

@app.task
def work(): pass

def trigger():
    work.delay()
`,
    },
    {
      path: 'docker-compose.yml',
      content: `services:
  w1:
    environment:
      - CELERY_TASK_DEFAULT_QUEUE=q1
    command: celery -A a worker
  w2:
    environment:
      - CELERY_TASK_DEFAULT_QUEUE=q2
    command: celery -A a worker
`,
    },
  ]);

  assert.ok(
    scopedOut.relationships.some((r) => r.source === 'a-service' && r.target === 'celery-queue-app_static_q' && r.type === 'PUBLISHES'),
    'Static Python task_default_queue is NOT clobbered by Compose worker environment variables'
  );
  assert.ok(scopedOut.relationships.some((r) => r.source === 'celery-queue-q1' && r.target === 'w1' && r.type === 'SUBSCRIBES'));
  assert.ok(scopedOut.relationships.some((r) => r.source === 'celery-queue-q2' && r.target === 'w2' && r.type === 'SUBSCRIBES'));

  // Case 2: App WITHOUT Python task_default_queue associated with two conflicting Compose worker env defaults remains conservative
  const ambigOut = analyzePythonCodebase([
    {
      path: 'a.py',
      content: `from celery import Celery
app = Celery('a')

@app.task
def work(): pass

def trigger():
    work.delay()
`,
    },
    {
      path: 'docker-compose.yml',
      content: `services:
  w1:
    command: celery -A a worker
    environment:
      CELERY_TASK_DEFAULT_QUEUE: q1
  w2:
    command: celery -A a worker
    environment:
      CELERY_TASK_DEFAULT_QUEUE: q2
`,
    },
  ]);
  assert.equal(
    ambigOut.relationships.some((r) => r.source === 'a-service' && r.type === 'PUBLISHES'),
    false,
    'Ambiguous associated env defaults without Python static default remain unresolved'
  );
  assert.ok(ambigOut.relationships.some((r) => r.source === 'celery-queue-q1' && r.target === 'w1' && r.type === 'SUBSCRIBES'));
  assert.ok(ambigOut.relationships.some((r) => r.source === 'celery-queue-q2' && r.target === 'w2' && r.type === 'SUBSCRIBES'));
  console.log('[PASS] B-17: Multi-service Compose env scoping preserves Python static defaults and keeps unassociated conflicts unresolved');
}

// ---------------------------------------------------------------------------
// B-18: UNKNOWN registration with statically absent dynamically discoverable task refuses implicit `celery` fallback
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/producer.py',
      content: `from celery import Celery
app = Celery('p', include=get_modules())

def fire():
    app.send_task('pkg.missing_task')
`,
    },
  ]);

  assert.equal(
    out.relationships.some((r) => r.type === 'PUBLISHES'),
    false,
    'Absent dynamically discoverable task must NOT silently fall back to implicit `celery` queue'
  );
  assert.equal(out.entities.some((e) => e.id === 'celery-queue-celery'), false);
  assert.ok(
    out.unresolvedSymbols.some((u) => u.reason.includes('statically absent') && u.reason.includes('refusing implicit queue fallback'))
  );
  console.log('[PASS] B-18: UNKNOWN dynamic registration with statically absent task records unresolvedSymbols without implicit queue fallback');
}

// ---------------------------------------------------------------------------
// B-19: Two .delay() calls on the same line produce both expected PUBLISHES relationships
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task(queue='emails')
def send_email():
    pass

@app.task(queue='reports')
def build_report():
    pass
`,
    },
    {
      path: 'app/api.py',
      content: `from app.tasks import send_email, build_report

def trigger_both():
    send_email.delay(); build_report.delay()
`,
    },
  ]);

  const pubs = out.relationships.filter((r) => r.source === 'api-service' && r.type === 'PUBLISHES');
  assert.equal(pubs.length, 2, 'Two same-line .delay() calls emit both distinct PUBLISHES relationships');
  assert.ok(pubs.some((r) => r.target === 'celery-queue-emails'));
  assert.ok(pubs.some((r) => r.target === 'celery-queue-reports'));
  assert.equal(
    out.relationships.some((r) => r.source === 'api-service' && r.type === 'CALLS'),
    false,
    'Async-only same-line .delay() calls emit 0 false CALLS'
  );
  assert.equal(out.relationships.some((r) => r.type === 'SUBSCRIBES'), false);
  console.log('[PASS] B-19: Two .delay() calls on one line emit both expected PUBLISHES relationships');
}

// ---------------------------------------------------------------------------
// B-20: Two .apply_async() calls on the same line preserve separate explicit queue= arguments
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task(queue='default_email_q')
def send_email(x):
    pass

@app.task(queue='default_report_q')
def build_report(y):
    pass
`,
    },
    {
      path: 'app/dispatcher.py',
      content: `from app.tasks import send_email, build_report

def fire():
    send_email.apply_async(args=(1,), queue='q_alpha'); build_report.apply_async(args=(2,), queue='q_beta')
`,
    },
  ]);

  const pubs = out.relationships.filter((r) => r.source === 'dispatcher-service' && r.type === 'PUBLISHES');
  assert.equal(pubs.length, 2, 'Both same-line .apply_async() dispatches extracted independently');
  assert.ok(pubs.some((r) => r.target === 'celery-queue-q_alpha'));
  assert.ok(pubs.some((r) => r.target === 'celery-queue-q_beta'));
  assert.equal(
    pubs.some((r) => r.target === 'celery-queue-default_email_q' || r.target === 'celery-queue-default_report_q'),
    false,
    'Explicit same-line apply_async(queue=...) overrides task decorator queues'
  );
  assert.equal(out.relationships.some((r) => r.source === 'dispatcher-service' && r.type === 'CALLS'), false);
  console.log('[PASS] B-20: Two .apply_async() calls on one line preserve separate explicit queues');
}

// ---------------------------------------------------------------------------
// B-21: Mixed send_task() and .delay() on one line (both orders) emit all expected relationships
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task(queue='notify_q')
def notify():
    pass
`,
    },
    {
      path: 'app/send_then_delay.py',
      content: `from app.tasks import app, notify

def run():
    app.send_task('external.job', queue='q_send'); notify.delay()
`,
    },
    {
      path: 'app/delay_then_send.py',
      content: `from app.tasks import app, notify

def run():
    notify.delay(); app.send_task('external.job2', queue='q_send2')
`,
    },
  ]);

  const p1 = out.relationships.filter((r) => r.source === 'send_then_delay-service' && r.type === 'PUBLISHES');
  assert.equal(p1.length, 2);
  assert.ok(p1.some((r) => r.target === 'celery-queue-q_send'));
  assert.ok(p1.some((r) => r.target === 'celery-queue-notify_q'));
  assert.equal(out.relationships.some((r) => r.source === 'send_then_delay-service' && r.type === 'CALLS'), false);

  const p2 = out.relationships.filter((r) => r.source === 'delay_then_send-service' && r.type === 'PUBLISHES');
  assert.equal(p2.length, 2);
  assert.ok(p2.some((r) => r.target === 'celery-queue-notify_q'));
  assert.ok(p2.some((r) => r.target === 'celery-queue-q_send2'));
  assert.equal(out.relationships.some((r) => r.source === 'delay_then_send-service' && r.type === 'CALLS'), false);
  console.log('[PASS] B-21: Same-line send_task()+.delay() and .delay()+send_task() both extract all expected relationships');
}

// ---------------------------------------------------------------------------
// B-22: Multiple send_task() calls on one line (distinct queues + same-queue deduplication)
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/celery_cfg.py',
      content: `from celery import Celery
app = Celery('proj')
`,
    },
    {
      path: 'app/multi_distinct.py',
      content: `from app.celery_cfg import app

def dispatch_distinct():
    app.send_task('billing.a', queue='q_one'); app.send_task('billing.b', queue='q_two')
`,
    },
    {
      path: 'app/multi_same_queue.py',
      content: `from app.celery_cfg import app

def dispatch_same():
    app.send_task('billing.a', queue='q_shared'); app.send_task('billing.b', queue='q_shared')
`,
    },
  ]);

  const distinctPubs = out.relationships.filter((r) => r.source === 'multi_distinct-service' && r.type === 'PUBLISHES');
  assert.equal(distinctPubs.length, 2);
  assert.ok(distinctPubs.some((r) => r.target === 'celery-queue-q_one'));
  assert.ok(distinctPubs.some((r) => r.target === 'celery-queue-q_two'));
  assert.equal(out.relationships.some((r) => r.source === 'multi_distinct-service' && r.type === 'CALLS'), false);

  const samePubs = out.relationships.filter((r) => r.source === 'multi_same_queue-service' && r.type === 'PUBLISHES');
  assert.equal(samePubs.length, 1, 'Repeated same-queue send_task calls on one line deduplicate to 1 relationship ID');
  assert.equal(samePubs[0].target, 'celery-queue-q_shared');
  assert.equal(samePubs[0].contributingReferences?.length, 2, 'Deduplicated relationship aggregates both same-line dispatch evidences');
  assert.equal(out.relationships.some((r) => r.source === 'multi_same_queue-service' && r.type === 'CALLS'), false);
  console.log('[PASS] B-22: Multiple same-line send_task() calls extract all distinct queues & deduplicate identical edges');
}

// ---------------------------------------------------------------------------
// B-23: Strings, escaped quotes, docstrings & comments stay ignored alongside same-line dispatches
// ---------------------------------------------------------------------------
{
  const out = analyzePythonCodebase([
    {
      path: 'app/tasks.py',
      content: `from celery import Celery
app = Celery('proj')

@app.task(queue='real_delay_q')
def real_task():
    pass
`,
    },
    {
      path: 'app/mixed_line.py',
      content: `"""
fake_doc.delay()
app.send_task('doc.task', queue='fake_doc_q')
"""
from app.tasks import app, real_task

def execute():
    note = "ignored.delay() and \\"app.send_task('x', queue='fake_str_q')\\""; real_task.delay(); app.send_task('x', queue='real_send_q')  # comment.apply_async(queue='fake_comment_q')
    return note
`,
    },
  ]);

  assert.equal(
    out.entities.some((e) =>
      ['celery-queue-fake_doc_q', 'celery-queue-fake_str_q', 'celery-queue-fake_comment_q', 'celery-queue-celery'].includes(e.id)
    ),
    false,
    'Fake dispatches in docstrings, escaped strings, and comments on executable line create 0 queues'
  );
  const pubs = out.relationships.filter((r) => r.source === 'mixed_line-service' && r.type === 'PUBLISHES');
  assert.equal(pubs.length, 2, 'Only the 2 real dispatches on the mixed line emit PUBLISHES');
  assert.ok(pubs.some((r) => r.target === 'celery-queue-real_delay_q' && r.sourceEvidence?.line === 8));
  assert.ok(pubs.some((r) => r.target === 'celery-queue-real_send_q' && r.sourceEvidence?.line === 8));
  assert.equal(out.relationships.some((r) => r.source === 'mixed_line-service' && r.type === 'CALLS'), false);
  console.log('[PASS] B-23: Same-line strings/escaped quotes/comments ignored while both executable dispatches extract cleanly');
}

console.log('\n>>> ALL PHASE 8 WORKSTREAM B CELERY TESTS PASSED <<<');
