import fs from 'fs';
import path from 'path';
import { analyzePythonCodebase, parsePythonSource, normalizePythonLines } from '../src/engine/pythonAnalyzer';

interface TestCaseResult {
  testId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  expected: string;
  actual: string;
  details?: any;
}

async function runPhase3PythonTests() {
  console.log('===================================================================');
  console.log('TRACEIQ ARCHITECTURE RECONSTRUCTION — PHASE 3: PYTHON TESTS');
  console.log('===================================================================\n');

  const results: TestCaseResult[] = [];

  // -------------------------------------------------------------------------
  // PY-01: Multi-line import resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'services/order.py',
        content: `from services.inventory import (
    check_stock,
    reserve_items,
    release_items
)

def create_order():
    check_stock()
`,
      },
      {
        path: 'services/inventory.py',
        content: `def check_stock(): pass
def reserve_items(): pass
def release_items(): pass
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('order') && r.target.includes('inventory') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'PY-01',
      name: 'Multi-line import resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'order -> inventory CALLS edge extracted from multi-line parenthesized import',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-01: Multi-line import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-02: Aliased import resolution (import numpy as np, from s import OS as OrderS)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/billing.py',
        content: `from app.payment import PaymentProcessor as PP

def charge():
    PP.process()
`,
      },
      {
        path: 'app/payment.py',
        content: `class PaymentProcessor:
    @staticmethod
    def process(): pass
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('billing') && r.target.includes('payment') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'PY-02',
      name: 'Aliased import resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'billing -> payment CALLS edge resolved via alias PP',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-02: Aliased import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-03: Relative import resolution (from .models import User)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/api/users.py',
        content: `from .models import UserModel

def get_user():
    return UserModel()
`,
      },
      {
        path: 'app/api/models.py',
        content: `class UserModel: pass`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('users') && r.target.includes('models') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'PY-03',
      name: 'Relative import resolution (single dot)',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'users -> models edge resolved via relative import from .models',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-03: Relative import resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-04: Multi-level relative import (from ..common.utils import helper)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/features/checkout/handler.py',
        content: `from ..common.utils import sanitize_input

def handle():
    sanitize_input()
`,
      },
      {
        path: 'app/features/common/utils.py',
        content: `def sanitize_input(): pass`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const hasCall = out.relationships.some(
      (r) => r.source.includes('handler') && r.target.includes('utils') && r.type === 'CALLS'
    );
    const dur = Date.now() - start;
    const passed = hasCall;
    results.push({
      testId: 'PY-04',
      name: 'Multi-level relative import (double dot)',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'handler -> utils edge resolved via from ..common.utils',
      actual: `Resolved edge: ${hasCall}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-04: Multi-level relative import (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-05: FastAPI endpoint extraction
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/routers/items.py',
        content: `from fastapi import APIRouter
router = APIRouter()

@router.get("/items/list")
async def list_items():
    return []

@router.post("/items/create")
async def create_item():
    return {}
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const getApi = out.entities.find((e) => e.type === 'API' && e.name === 'GET /items/list');
    const postApi = out.entities.find((e) => e.type === 'API' && e.name === 'POST /items/create');
    const exposesCount = out.relationships.filter((r) => r.type === 'EXPOSES').length;

    const dur = Date.now() - start;
    const passed = !!getApi && !!postApi && exposesCount === 2;
    results.push({
      testId: 'PY-05',
      name: 'FastAPI route decorator extraction',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Both GET /items/list and POST /items/create extracted as API entities with EXPOSES edges',
      actual: `getApi: ${!!getApi}, postApi: ${!!postApi}, exposesCount: ${exposesCount}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-05: FastAPI endpoint extraction (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-06: Flask endpoint extraction
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/server.py',
        content: `from flask import Flask
app = Flask(__name__)

@app.route("/api/health", methods=["GET"])
def health():
    return "OK"

@app.route("/api/data", methods=["POST"])
def post_data():
    return "Saved"
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const healthApi = out.entities.find((e) => e.type === 'API' && e.name === 'GET /api/health');
    const dataApi = out.entities.find((e) => e.type === 'API' && e.name === 'POST /api/data');
    const exposesCount = out.relationships.filter((r) => r.type === 'EXPOSES').length;

    const dur = Date.now() - start;
    const passed = !!healthApi && !!dataApi && exposesCount === 2;
    results.push({
      testId: 'PY-06',
      name: 'Flask route decorator extraction',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Flask GET /api/health and POST /api/data extracted with EXPOSES edges',
      actual: `health: ${!!healthApi}, data: ${!!dataApi}, exposesCount: ${exposesCount}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-06: Flask endpoint extraction (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-07: SQLAlchemy model and query relationship extraction
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/models/user.py',
        content: `from sqlalchemy.ext.declarative import declarative_base
Base = declarative_base()

class User(Base):
    __tablename__ = 'users'
    id = 1
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const tableEnt = out.entities.find((e) => e.type === 'Database' && e.id.includes('users'));
    const queriesRel = out.relationships.find((r) => r.type === 'QUERIES' && r.target.includes('users'));

    const dur = Date.now() - start;
    const passed = !!tableEnt && !!queriesRel;
    results.push({
      testId: 'PY-07',
      name: 'SQLAlchemy model extraction',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'SQLAlchemy table "users" registered as Database entity with QUERIES edge',
      actual: `tableEnt: ${!!tableEnt}, queriesRel: ${!!queriesRel}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-07: SQLAlchemy model extraction (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-08: Celery task queue extraction (task.delay())
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/tasks.py',
        content: `from celery import Celery
app = Celery('tasks')

@app.task
def send_email(): pass
`,
      },
      {
        path: 'app/worker_caller.py',
        content: `from app.tasks import send_email

def notify():
    send_email.delay()
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const queueEnt = out.entities.find((e) => e.id === 'celery-queue-celery');
    const publishesRel = out.relationships.find(
      (r) => r.source === 'worker_caller-service' && r.type === 'PUBLISHES' && r.target === 'celery-queue-celery'
    );
    const syncCalls = out.relationships.filter((r) => r.source === 'worker_caller-service' && r.type === 'CALLS');
    const falseSubscribes = out.relationships.filter((r) => r.type === 'SUBSCRIBES');

    const dur = Date.now() - start;
    const passed =
      !!queueEnt &&
      queueEnt.type === 'Module' &&
      queueEnt.operational_spof_eligible === false &&
      !!publishesRel &&
      syncCalls.length === 0 &&
      falseSubscribes.length === 0;
    results.push({
      testId: 'PY-08',
      name: 'Celery task queue producer extraction',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Logical default queue (celery-queue-celery) linked via PUBLISHES from delay() site with 0 false CALLS/SUBSCRIBES',
      actual: `queueEnt: ${!!queueEnt}, publishesRel: ${!!publishesRel}, syncCalls: ${syncCalls.length}, falseSubscribes: ${falseSubscribes.length}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-08: Celery task queue extraction (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-09: External package vs internal package disambiguation
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'requirements.txt',
        content: `requests==2.28.1\npandas>=1.5.0\n`,
      },
      {
        path: 'app/main.py',
        content: `import os
import sys
import requests
import pandas as pd
from app.internal_logic import do_calc

def run():
    do_calc()
`,
      },
      {
        path: 'app/internal_logic.py',
        content: `def do_calc(): pass`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const fakeNodes = out.entities.filter((e) =>
      ['os', 'sys', 'requests', 'pandas'].includes(e.name.toLowerCase().split(' ')[0])
    );
    const internalRel = out.relationships.some(
      (r) => r.source.includes('main') && r.target.includes('internal_logic') && r.type === 'CALLS'
    );

    const dur = Date.now() - start;
    const passed = fakeNodes.length === 0 && internalRel;
    results.push({
      testId: 'PY-09',
      name: 'External vs internal package disambiguation',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Standard library (os, sys) and pip dependencies (requests, pandas) ignored for internal entities; internal_logic resolved',
      actual: `fakeNodes count: ${fakeNodes.length}, internalRel: ${internalRel}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-09: External vs internal disambiguation (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-10: __init__.py re-export resolution
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/services/__init__.py',
        content: `from .sub_service import SubServiceHelper`,
      },
      {
        path: 'app/services/sub_service.py',
        content: `class SubServiceHelper: pass`,
      },
      {
        path: 'app/caller.py',
        content: `from app.services import SubServiceHelper

def call():
    SubServiceHelper()
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const linksToSubService = out.relationships.some(
      (r) => r.source.includes('caller') && r.target.includes('sub_service') && r.type === 'CALLS'
    );

    const dur = Date.now() - start;
    const passed = linksToSubService;
    results.push({
      testId: 'PY-10',
      name: '__init__.py re-export resolution',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'caller links directly to sub_service.py through __init__.py re-export',
      actual: `Resolved to sub_service: ${linksToSubService}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-10: __init__.py re-export resolution (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-11: Dynamic getattr / importlib call handled gracefully
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/plugin_loader.py',
        content: `import importlib

def load_plugin(name: str):
    return importlib.import_module(f"plugins.{name}")
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const dynUnresolved = out.unresolvedSymbols.find((u) => u.symbol === 'dynamic_import');
    const fakeNodes = out.entities.filter((e) => e.name.toLowerCase().includes('plugin'));

    const dur = Date.now() - start;
    const passed = !!dynUnresolved && fakeNodes.length <= 1; // only plugin_loader itself
    results.push({
      testId: 'PY-11',
      name: 'Dynamic importlib resilience',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Recorded in unresolvedSymbols with explanation, 0 hallucinated target nodes',
      actual: `Recorded: ${!!dynUnresolved}, reason: ${dynUnresolved?.reason}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-11: Dynamic import resilience (${dur}ms)`);
  }

  // -------------------------------------------------------------------------
  // PY-12: Circular import between two Python modules
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const files = [
      {
        path: 'app/module_a.py',
        content: `from app.module_b import func_b

def func_a():
    func_b()
`,
      },
      {
        path: 'app/module_b.py',
        content: `from app.module_a import func_a

def func_b():
    func_a()
`,
      },
    ];

    const out = analyzePythonCodebase(files);
    const aCallsB = out.relationships.some((r) => r.source.includes('module_a') && r.target.includes('module_b') && r.type === 'CALLS');
    const bCallsA = out.relationships.some((r) => r.source.includes('module_b') && r.target.includes('module_a') && r.type === 'CALLS');

    const dur = Date.now() - start;
    const passed = aCallsB && bCallsA;
    results.push({
      testId: 'PY-12',
      name: 'Circular import detection',
      status: passed ? 'PASS' : 'FAIL',
      durationMs: dur,
      expected: 'Both module_a -> module_b and module_b -> module_a edges extracted',
      actual: `aCallsB: ${aCallsB}, bCallsA: ${bCallsA}`,
    });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] PY-12: Circular import detection (${dur}ms)`);
  }

  // Write Phase 3 test report
  const allPassed = results.every((r) => r.status === 'PASS');
  console.log(`\n===================================================================`);
  console.log(`PHASE 3 SUMMARY: ${results.filter((r) => r.status === 'PASS').length}/${results.length} PASSED`);
  console.log(`ALL TESTS PASSED: ${allPassed}`);
  console.log(`===================================================================\n`);

  const reportPath = path.join(process.cwd(), 'reports', 'reconstruction-python-tests.json');
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`Results saved to: ${reportPath}`);
}

runPhase3PythonTests().catch(console.error);
