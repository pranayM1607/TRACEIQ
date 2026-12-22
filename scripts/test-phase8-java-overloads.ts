import assert from 'node:assert/strict';
import {
  analyzeJavaMavenCodebase,
  parseJavaSource,
  splitJavaArguments,
  JavaSymbolResolver,
} from '../src/engine/javaMavenAnalyzer';

console.log('=== PHASE 8 WORKSTREAM A: JAVA OVERLOAD RESOLUTION REGRESSION SUITE (A-01..A-24) ===\n');

// ---------------------------------------------------------------------------
// A-01: Same method name, different parameter types
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Processor.java',
      content: `package com.acme;
public class Processor {
    public void handle(int count) {}
    public void handle(String payload) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/CallerInt.java',
      content: `package com.acme;
public class CallerInt {
    private Processor processor;
    public void run() {
        processor.handle(42);
    }
}`,
    },
    {
      path: 'src/main/java/com/acme/CallerStr.java',
      content: `package com.acme;
public class CallerStr {
    private Processor processor;
    public void run() {
        processor.handle("abc");
    }
}`,
    },
  ]);

  const callInt = out.callResolutions?.find((r) => r.sourceClass === 'CallerInt' && r.methodName === 'handle');
  const callStr = out.callResolutions?.find((r) => r.sourceClass === 'CallerStr' && r.methodName === 'handle');
  assert.equal(callInt?.resolvedSignature, 'Processor.handle(int)');
  assert.equal(callInt?.confidence, 'HIGH');
  assert.equal(callStr?.resolvedSignature, 'Processor.handle(String)');
  assert.equal(callStr?.confidence, 'HIGH');
  console.log('[PASS] A-01: Same-arity overloads resolved by parameter type (int vs String)');
}

// ---------------------------------------------------------------------------
// A-02: Primitive widening versus boxing + primitive widening specificity
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/WideningVsBoxing.java',
      content: `package com.acme;
public class WideningVsBoxing {
    public void process(long value) {}
    public void process(Integer value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/LongVsDouble.java',
      content: `package com.acme;
public class LongVsDouble {
    public void compute(double value) {}
    public void compute(long value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/BoxedOnly.java',
      content: `package com.acme;
public class BoxedOnly {
    public void box(Integer value) {}
    public void box(String value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Runner.java',
      content: `package com.acme;
public class Runner {
    private WideningVsBoxing wb;
    private LongVsDouble ld;
    private BoxedOnly bo;
    public void execute() {
        wb.process(10);
        ld.compute(10);
        bo.box(10);
    }
}`,
    },
  ]);

  const wbCall = out.callResolutions?.find((r) => r.targetClass === 'WideningVsBoxing' && r.methodName === 'process');
  assert.equal(wbCall?.resolvedSignature, 'WideningVsBoxing.process(long)');
  assert.equal(wbCall?.applicabilityPhase, 1);
  assert.equal(wbCall?.confidence, 'HIGH');

  const ldCall = out.callResolutions?.find((r) => r.targetClass === 'LongVsDouble' && r.methodName === 'compute');
  assert.equal(ldCall?.resolvedSignature, 'LongVsDouble.compute(long)');
  assert.equal(ldCall?.applicabilityPhase, 1);
  assert.equal(ldCall?.confidence, 'HIGH');

  const boCall = out.callResolutions?.find((r) => r.targetClass === 'BoxedOnly' && r.methodName === 'box');
  assert.equal(boCall?.resolvedSignature, 'BoxedOnly.box(Integer)');
  assert.equal(boCall?.applicabilityPhase, 2);
  assert.equal(boCall?.confidence, 'HIGH');

  console.log('[PASS] A-02: Primitive widening (Phase 1) wins over boxing (Phase 2), and long wins over double');
}

// ---------------------------------------------------------------------------
// A-03: Most-specific reference overload
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/BaseEntity.java',
      content: `package com.acme;
public class BaseEntity {}`,
    },
    {
      path: 'src/main/java/com/acme/StudentEntity.java',
      content: `package com.acme;
public class StudentEntity extends BaseEntity {}`,
    },
    {
      path: 'src/main/java/com/acme/Displayer.java',
      content: `package com.acme;
public class Displayer {
    public void display(Object value) {}
    public void display(String value) {}
    public void save(BaseEntity e) {}
    public void save(StudentEntity e) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Client.java',
      content: `package com.acme;
public class Client {
    private Displayer disp;
    public void run(StudentEntity st) {
        disp.display("hello");
        disp.save(st);
    }
}`,
    },
  ]);

  const dispCall = out.callResolutions?.find((r) => r.methodName === 'display');
  const saveCall = out.callResolutions?.find((r) => r.methodName === 'save');
  assert.equal(dispCall?.resolvedSignature, 'Displayer.display(String)');
  assert.equal(dispCall?.confidence, 'HIGH');
  assert.equal(saveCall?.resolvedSignature, 'Displayer.save(StudentEntity)');
  assert.equal(saveCall?.confidence, 'HIGH');
  console.log('[PASS] A-03: Most-specific reference overload selected across String/Object and subclass hierarchy');
}

// ---------------------------------------------------------------------------
// A-04: Null argument with related reference overloads
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/NullDisplay.java',
      content: `package com.acme;
public class NullDisplay {
    public void display(Object value) {}
    public void display(String value) {}
    public void testNull() {
        display(null);
    }
}`,
    },
    {
      path: 'src/main/java/com/acme/NullCaller.java',
      content: `package com.acme;
public class NullCaller {
    private NullDisplay nd;
    public void go() {
        nd.display(null);
    }
}`,
    },
  ]);

  const inClassCall = out.callResolutions?.find((r) => r.sourceClass === 'NullDisplay' && r.methodName === 'display');
  const crossClassCall = out.callResolutions?.find((r) => r.sourceClass === 'NullCaller' && r.methodName === 'display');
  assert.equal(inClassCall?.resolvedSignature, 'NullDisplay.display(String)');
  assert.equal(inClassCall?.confidence, 'HIGH');
  assert.equal(crossClassCall?.resolvedSignature, 'NullDisplay.display(String)');
  assert.equal(crossClassCall?.confidence, 'HIGH');
  // Verify in-class unqualified call did not create a spurious self-loop edge
  assert.equal(out.relationships.some((r) => r.source === r.target), false);
  console.log('[PASS] A-04: display(null) selects most-specific display(String) over display(Object)');
}

// ---------------------------------------------------------------------------
// A-05: Null argument with unrelated reference overloads -> AMBIGUOUS
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Order.java',
      content: `package com.acme;
public class Order {}`,
    },
    {
      path: 'src/main/java/com/acme/Notifier.java',
      content: `package com.acme;
public class Notifier {
    public void send(String msg) {}
    public void send(Order order) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
public class Caller {
    private Notifier notifier;
    public void trigger() {
        notifier.send(null);
    }
}`,
    },
  ]);

  const sendRes = out.callResolutions?.find((r) => r.methodName === 'send');
  assert.equal(sendRes?.isAmbiguous, true);
  assert.equal(sendRes?.resolutionStatus, 'AMBIGUOUS');
  assert.equal(sendRes?.confidence, 'LOW');
  assert.equal(sendRes?.resolvedSignature, undefined);
  assert.ok(out.unresolvedSymbols.some((u) => u.symbol.includes('notifier.send(null)')));

  const callRel = out.relationships.find((r) => r.source === 'caller' && r.target === 'notifier' && r.type === 'CALLS');
  assert.equal(callRel?.confidence, 'LOW');
  assert.equal(callRel?.resolutionStatus, 'AMBIGUOUS');
  console.log('[PASS] A-05: Unrelated reference overloads with null reported as AMBIGUOUS (LOW, no arbitrary selection)');
}

// ---------------------------------------------------------------------------
// A-06: Varargs versus applicable fixed-arity method
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/AuditLogger.java',
      content: `package com.acme;
public class AuditLogger {
    public void write(String msg) {}
    public void write(String... msgs) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/FixedCaller.java',
      content: `package com.acme;
public class FixedCaller {
    private AuditLogger auditLogger;
    public void one() {
        auditLogger.write("single");
    }
}`,
    },
    {
      path: 'src/main/java/com/acme/VarargsCaller.java',
      content: `package com.acme;
public class VarargsCaller {
    private AuditLogger auditLogger;
    public void many() {
        auditLogger.write("a", "b");
    }
}`,
    },
  ]);

  const fixedCall = out.callResolutions?.find((r) => r.sourceClass === 'FixedCaller' && r.methodName === 'write');
  const varargsCall = out.callResolutions?.find((r) => r.sourceClass === 'VarargsCaller' && r.methodName === 'write');
  assert.equal(fixedCall?.resolvedSignature, 'AuditLogger.write(String)');
  assert.equal(fixedCall?.applicabilityPhase, 1);
  assert.equal(fixedCall?.confidence, 'HIGH');
  assert.equal(varargsCall?.resolvedSignature, 'AuditLogger.write(String...)');
  assert.equal(varargsCall?.applicabilityPhase, 3);
  assert.equal(varargsCall?.confidence, 'HIGH');
  console.log('[PASS] A-06: Fixed-arity preferred (Phase 1) over varargs (Phase 3); multi-arg selects varargs');
}

// ---------------------------------------------------------------------------
// A-07: Nested method calls & string commas preserved via balanced splitter
// ---------------------------------------------------------------------------
{
  const directSplit = splitJavaArguments('calculate(a, b), user.getValue(), new Item(x, y)');
  assert.deepEqual(directSplit, ['calculate(a, b)', 'user.getValue()', 'new Item(x, y)']);

  const commaStrSplit = splitJavaArguments('"a, b", map.get(1, 2), new Pair<String, Integer>("k,1", 2)');
  assert.deepEqual(commaStrSplit, ['"a, b"', 'map.get(1, 2)', 'new Pair<String, Integer>("k,1", 2)']);

  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Item.java',
      content: `package com.acme;
public class Item {
    public Item(int x, int y) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/User.java',
      content: `package com.acme;
public class User {
    public String getValue() { return "v"; }
}`,
    },
    {
      path: 'src/main/java/com/acme/TargetSvc.java',
      content: `package com.acme;
public class TargetSvc {
    public void process(int a, String b, Item c) {}
    public void process(int a) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Controller.java',
      content: `package com.acme;
public class Controller {
    private TargetSvc targetSvc;
    private User user;
    public int calculate(int x, int y) { return x + y; }
    public void run(int a, int b) {
        targetSvc.process(calculate(a, b), user.getValue(), new Item(a, b));
    }
}`,
    },
  ]);

  const procCall = out.callResolutions?.find((r) => r.targetClass === 'TargetSvc' && r.methodName === 'process');
  assert.equal(procCall?.argCount, 3);
  assert.deepEqual(procCall?.argExpressions, ['calculate(a, b)', 'user.getValue()', 'new Item(a, b)']);
  assert.equal(procCall?.resolvedSignature, 'TargetSvc.process(int, String, Item)');
  assert.equal(procCall?.confidence, 'HIGH');
  assert.ok(out.relationships.some((r) => r.source === 'controller' && r.target === 'item' && r.type === 'CONSTRUCTS'));
  assert.ok(out.relationships.some((r) => r.source === 'controller' && r.target === 'user' && r.type === 'CALLS'));
  console.log('[PASS] A-07: Balanced splitter counts 3 args (not 6) across nested calls/constructors/literals');
}

// ---------------------------------------------------------------------------
// A-08: Local variable with explicit type
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Sink.java',
      content: `package com.acme;
public class Sink {
    public void accept(int count) {}
    public void accept(String label) {}
    public void accept(long wideCount) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/LocalVarCaller.java',
      content: `package com.acme;
public class LocalVarCaller {
    private Sink sink;
    public void run() {
        int count = 10;
        String name = "TraceIQ";
        sink.accept(count);
        sink.accept(name);
        sink.accept((long) count);
    }
}`,
    },
  ]);

  const acceptCalls = out.callResolutions?.filter((r) => r.sourceClass === 'LocalVarCaller' && r.methodName === 'accept') || [];
  assert.equal(acceptCalls.length, 3);
  assert.equal(acceptCalls[0].resolvedSignature, 'Sink.accept(int)');
  assert.equal(acceptCalls[1].resolvedSignature, 'Sink.accept(String)');
  assert.equal(acceptCalls[2].resolvedSignature, 'Sink.accept(long)');
  assert.ok(acceptCalls.every((c) => c.confidence === 'HIGH'));
  console.log('[PASS] A-08: Local variables (int, String) & cast expressions resolve overloads cleanly');
}

// ---------------------------------------------------------------------------
// A-09: Unknown argument type -> no unjustified HIGH-confidence selection
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/OverloadedSvc.java',
      content: `package com.acme;
public class OverloadedSvc {
    public void handle(int a) {}
    public void handle(String s) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/UnknownCaller.java',
      content: `package com.acme;
import com.thirdparty.DynamicProvider;
public class UnknownCaller {
    private OverloadedSvc svc;
    public void run() {
        svc.handle(DynamicProvider.fetchUnknown());
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'UnknownCaller' && r.methodName === 'handle');
  assert.equal(res?.resolutionStatus, 'AMBIGUOUS');
  assert.equal(res?.isAmbiguous, true);
  assert.equal(res?.confidence, 'LOW');
  assert.equal(res?.resolvedSignature, undefined);
  assert.ok(out.unresolvedSymbols.some((u) => u.symbol.includes('svc.handle')));

  const callRel = out.relationships.find((r) => r.source === 'unknowncaller' && r.target === 'overloadedsvc' && r.type === 'CALLS');
  assert.equal(callRel?.confidence, 'LOW');
  assert.equal(callRel?.resolutionStatus, 'AMBIGUOUS');
  console.log('[PASS] A-09: Unknown argument type across same-arity overloads stays AMBIGUOUS/LOW (no HIGH upgrade)');
}

// ---------------------------------------------------------------------------
// A-10: Inherited method resolution + child override shadowing (no duplicate edges)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/BaseService.java',
      content: `package com.acme;
public class BaseService {
    public void audit(String event) {}
    public void execute(Object input) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/ChildService.java',
      content: `package com.acme;
public class ChildService extends BaseService {
    public void execute(String text) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Consumer.java',
      content: `package com.acme;
public class Consumer {
    private ChildService child;
    public void go() {
        child.audit("CREATED");
        child.execute("TEXT");
    }
}`,
    },
  ]);

  const auditCall = out.callResolutions?.find((r) => r.sourceClass === 'Consumer' && r.methodName === 'audit');
  assert.equal(auditCall?.resolvedSignature, 'BaseService.audit(String)');
  assert.equal(auditCall?.confidence, 'HIGH');

  const execCall = out.callResolutions?.find((r) => r.sourceClass === 'Consumer' && r.methodName === 'execute');
  assert.equal(execCall?.resolvedSignature, 'ChildService.execute(String)');
  assert.equal(execCall?.confidence, 'HIGH');

  // Verify Consumer has CALLS to ChildService and no spurious CALLS edge duplicated to BaseService
  const callsFromConsumer = out.relationships.filter((r) => r.source === 'consumer' && r.type === 'CALLS');
  assert.equal(callsFromConsumer.every((r) => r.target === 'childservice'), true);
  assert.equal(out.relationships.some((r) => r.source === 'consumer' && r.target === 'baseservice' && r.type === 'CALLS'), false);
  console.log('[PASS] A-10: Inherited method resolved from BaseService with zero duplicate hierarchy CALLS edges');
}

// ---------------------------------------------------------------------------
// A-11: Constructor overload resolution + implicit no-arg + ambiguous constructor
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Customer.java',
      content: `package com.acme;
public class Customer {}`,
    },
    {
      path: 'src/main/java/com/acme/Ticket.java',
      content: `package com.acme;
public class Ticket {
    public Ticket(int id) {}
    public Ticket(String code) {}
    public Ticket(Customer cust) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/SimpleDto.java',
      content: `package com.acme;
public class SimpleDto {}`,
    },
    {
      path: 'src/main/java/com/acme/TicketFactory.java',
      content: `package com.acme;
public class TicketFactory {
    public void build() {
        Ticket t1 = new Ticket("T-100");
        Ticket t2 = new Ticket(7);
        Ticket tNull = new Ticket(null);
        SimpleDto d = new SimpleDto();
    }
}`,
    },
  ]);

  const ctorCalls = out.callResolutions?.filter((r) => r.sourceClass === 'TicketFactory' && r.isConstructor) || [];
  assert.equal(ctorCalls.length, 4);
  assert.equal(ctorCalls[0].resolvedSignature, 'Ticket.<init>(String)');
  assert.equal(ctorCalls[0].confidence, 'HIGH');
  assert.equal(ctorCalls[1].resolvedSignature, 'Ticket.<init>(int)');
  assert.equal(ctorCalls[1].confidence, 'HIGH');
  assert.equal(ctorCalls[2].resolutionStatus, 'AMBIGUOUS');
  assert.equal(ctorCalls[2].confidence, 'LOW');
  assert.equal(ctorCalls[2].resolvedSignature, undefined);
  assert.equal(ctorCalls[3].resolvedSignature, 'SimpleDto.<init>()');
  assert.equal(ctorCalls[3].confidence, 'HIGH');
  console.log('[PASS] A-11: Constructor overload (String vs int), implicit default (), and ambiguous null handled');
}

// ---------------------------------------------------------------------------
// A-12: Existing different-arity overload behavior (JAVA-08 regression)
// ---------------------------------------------------------------------------
{
  const parsed = parseJavaSource('src/main/java/com/example/CalculatorService.java', `package com.example;
public class CalculatorService {
    public int compute(int a) { return a; }
    public int compute(int a, int b) { return a + b; }
}`);
  const resolver = new JavaSymbolResolver(parsed);
  const directRes = resolver.resolveMethod(parsed[0], 'compute', 2, ['10', '20']);
  assert.equal(directRes.resolvedSignature, 'CalculatorService.compute(int, int)');
  assert.equal(directRes.confidence, 'HIGH');

  const out = analyzeJavaMavenCodebase([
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
  ]);
  const callRel = out.relationships.find((r) => r.source === 'app' && r.target === 'calculatorservice' && r.type === 'CALLS');
  assert.equal(callRel?.confidence, 'HIGH');
  const calcRes = out.callResolutions?.find((r) => r.sourceClass === 'App' && r.methodName === 'compute');
  assert.equal(calcRes?.resolvedSignature, 'CalculatorService.compute(int, int)');
  console.log('[PASS] A-12: Existing different-arity overload behavior preserved cleanly');
}

// ---------------------------------------------------------------------------
// A-13: Single method, incompatible argument -> no resolved invocation, never HIGH
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Processor.java',
      content: `package com.acme;
class Processor {
    void process(int value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
class Caller {
    void run(Processor p) {
        p.process("hello");
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'Caller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'UNRESOLVED');
  assert.equal(res?.resolvedSignature, undefined);
  assert.notEqual(res?.confidence, 'HIGH');
  assert.equal(res?.confidence, 'LOW');
  assert.ok(out.unresolvedSymbols.some((u) => u.symbol.includes('p.process')));
  const rel = out.relationships.find((r) => r.source === 'caller' && r.target === 'processor' && r.type === 'CALLS');
  assert.equal(rel?.confidence, 'LOW');
  assert.equal(rel?.resolutionStatus, 'UNRESOLVED');
  console.log('[PASS] A-13: Single method incompatible argument rejected (UNRESOLVED, LOW, never HIGH)');
}

// ---------------------------------------------------------------------------
// A-14: Unique arity candidate, incompatible argument -> UNRESOLVED
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Processor.java',
      content: `package com.acme;
class Processor {
    void process(int value) {}
    void process(String value, int count) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
class Caller {
    void run(Processor p) {
        p.process("hello");
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'Caller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'UNRESOLVED');
  assert.equal(res?.resolvedSignature, undefined);
  assert.equal(res?.confidence, 'LOW');
  assert.ok(out.unresolvedSymbols.some((u) => u.symbol.includes('p.process')));
  const rel = out.relationships.find((r) => r.source === 'caller' && r.target === 'processor' && r.type === 'CALLS');
  assert.equal(rel?.confidence, 'LOW');
  assert.equal(rel?.resolutionStatus, 'UNRESOLVED');
  console.log('[PASS] A-14: Unique-arity overload incompatible argument rejected (process(int) NOT selected)');
}

// ---------------------------------------------------------------------------
// A-15: Single constructor, incompatible argument -> UNRESOLVED, never HIGH
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Ticket.java',
      content: `package com.acme;
class Ticket {
    Ticket(int id) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Factory.java',
      content: `package com.acme;
class Factory {
    void build() {
        Ticket t = new Ticket("wrong");
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'Factory' && r.isConstructor);
  assert.equal(res?.resolutionStatus, 'UNRESOLVED');
  assert.equal(res?.resolvedSignature, undefined);
  assert.notEqual(res?.confidence, 'HIGH');
  assert.equal(res?.confidence, 'LOW');
  assert.ok(out.unresolvedSymbols.some((u) => u.symbol.includes('new Ticket')));
  const rel = out.relationships.find((r) => r.source === 'factory' && r.target === 'ticket' && r.type === 'CONSTRUCTS');
  assert.equal(rel?.confidence, 'LOW');
  assert.equal(rel?.resolutionStatus, 'UNRESOLVED');
  console.log('[PASS] A-15: Single constructor incompatible argument rejected (UNRESOLVED, LOW, never HIGH)');
}

// ---------------------------------------------------------------------------
// A-16: Single candidate with compatible primitive widening (int -> long)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Processor.java',
      content: `package com.acme;
class Processor {
    void process(long value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
class Caller {
    void run(Processor p) {
        p.process(10);
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'Caller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(res?.resolvedSignature, 'Processor.process(long)');
  assert.equal(res?.applicabilityPhase, 1);
  assert.equal(res?.confidence, 'HIGH');
  console.log('[PASS] A-16: Single candidate primitive widening (int -> long) resolved via Phase 1 HIGH');
}

// ---------------------------------------------------------------------------
// A-17: Single candidate with compatible reference widening (Child -> Base)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Base.java',
      content: `package com.acme;
class Base {}`,
    },
    {
      path: 'src/main/java/com/acme/Child.java',
      content: `package com.acme;
class Child extends Base {}`,
    },
    {
      path: 'src/main/java/com/acme/Processor.java',
      content: `package com.acme;
class Processor {
    void process(Base value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
class Caller {
    void run(Processor p, Child child) {
        p.process(child);
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'Caller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(res?.resolvedSignature, 'Processor.process(Base)');
  assert.equal(res?.applicabilityPhase, 1);
  assert.equal(res?.confidence, 'HIGH');
  console.log('[PASS] A-17: Single candidate reference widening (Child -> Base) resolved via Phase 1 HIGH');
}

// ---------------------------------------------------------------------------
// A-18: Single candidate with unknown argument type -> never HIGH, unproven applicability
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Processor.java',
      content: `package com.acme;
class Processor {
    void process(int value) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
import com.external.ExternalProvider;
class Caller {
    void run(Processor p) {
        p.process(ExternalProvider.getValue());
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'Caller' && r.methodName === 'process');
  assert.notEqual(res?.confidence, 'HIGH');
  assert.equal(res?.confidence, 'LOW');
  assert.equal(res?.resolutionStatus, 'UNRESOLVED');
  assert.equal(res?.resolvedSignature, undefined);
  const rel = out.relationships.find((r) => r.source === 'caller' && r.target === 'processor' && r.type === 'CALLS');
  assert.notEqual(rel?.confidence, 'HIGH');
  console.log('[PASS] A-18: Single candidate with unknown argument type does not claim HIGH or proven applicability');
}

// ---------------------------------------------------------------------------
// A-19: Varargs declaration used as fixed arity (Phase 1, most-specific String[] over Object/Object...)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Handler.java',
      content: `package com.acme;
class Handler {
    void process(Object value) {}
    void process(String... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/CovariantVarargsHandler.java',
      content: `package com.acme;
class CovariantVarargsHandler {
    void dispatch(Object... values) {}
    void dispatch(String... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/VarargsArrayCaller.java',
      content: `package com.acme;
class VarargsArrayCaller {
    void run(Handler handler, CovariantVarargsHandler ch) {
        handler.process(new String[]{"A", "B"});
        ch.dispatch(new String[]{"A", "B"});
    }
}`,
    },
  ]);

  const procRes = out.callResolutions?.find((r) => r.targetClass === 'Handler' && r.methodName === 'process');
  assert.equal(procRes?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(procRes?.resolvedSignature, 'Handler.process(String...)');
  assert.equal(procRes?.applicabilityPhase, 1);
  assert.equal(procRes?.confidence, 'HIGH');

  const covRes = out.callResolutions?.find((r) => r.targetClass === 'CovariantVarargsHandler' && r.methodName === 'dispatch');
  assert.equal(covRes?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(covRes?.resolvedSignature, 'CovariantVarargsHandler.dispatch(String...)');
  assert.equal(covRes?.applicabilityPhase, 1);
  assert.equal(covRes?.confidence, 'HIGH');
  console.log('[PASS] A-19: Varargs declaration acts as fixed-arity array in Phase 1 (String[] beats Object & Object[])');
}

// ---------------------------------------------------------------------------
// A-20: Array argument incompatible with varargs array type -> UNRESOLVED
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/StringVarargsTarget.java',
      content: `package com.acme;
class StringVarargsTarget {
    void process(String... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/BadArrayCaller.java',
      content: `package com.acme;
class BadArrayCaller {
    void run(StringVarargsTarget t) {
        t.process(new Integer[]{1, 2});
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'BadArrayCaller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'UNRESOLVED');
  assert.equal(res?.resolvedSignature, undefined);
  assert.equal(res?.confidence, 'LOW');
  const rel = out.relationships.find((r) => r.source === 'badarraycaller' && r.target === 'stringvarargstarget' && r.type === 'CALLS');
  assert.equal(rel?.confidence, 'LOW');
  assert.equal(rel?.resolutionStatus, 'UNRESOLVED');
  console.log('[PASS] A-20: Incompatible Integer[] against String... produces no false resolution (UNRESOLVED, LOW)');
}

// ---------------------------------------------------------------------------
// A-21: Ordinary variable-arity invocation remains valid (Phase 3, HIGH)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/VarargsOnly.java',
      content: `package com.acme;
class VarargsOnly {
    void process(String... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/MultiStringCaller.java',
      content: `package com.acme;
class MultiStringCaller {
    void run(VarargsOnly target) {
        target.process("A", "B");
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'MultiStringCaller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(res?.resolvedSignature, 'VarargsOnly.process(String...)');
  assert.equal(res?.applicabilityPhase, 3);
  assert.equal(res?.confidence, 'HIGH');
  console.log('[PASS] A-21: Two String arguments resolve String... in Phase 3 with HIGH confidence');
}

// ---------------------------------------------------------------------------
// A-22: Fixed-arity overload remains preferred over varargs for single element (Phase 1, HIGH)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/FixedVsVarargs.java',
      content: `package com.acme;
class FixedVsVarargs {
    void process(String value) {}
    void process(String... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/SingleStringCaller.java',
      content: `package com.acme;
class SingleStringCaller {
    void run(FixedVsVarargs target) {
        target.process("one");
    }
}`,
    },
  ]);

  const res = out.callResolutions?.find((r) => r.sourceClass === 'SingleStringCaller' && r.methodName === 'process');
  assert.equal(res?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(res?.resolvedSignature, 'FixedVsVarargs.process(String)');
  assert.equal(res?.applicabilityPhase, 1);
  assert.equal(res?.confidence, 'HIGH');
  console.log('[PASS] A-22: Fixed-arity process(String) preferred in Phase 1 over varargs process(String...)');
}

// ---------------------------------------------------------------------------
// A-23: Zero-argument varargs overload resolution (most-specific vs unrelated ambiguous)
// ---------------------------------------------------------------------------
{
  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/Handler.java',
      content: `package com.acme;
class Handler {
    void process(Object... values) {}
    void process(String... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/TagWriter.java',
      content: `package com.acme;
class TagWriter {
    void write(String tag, Object... args) {}
    void write(String tag, String... args) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/UnrelatedHandler.java',
      content: `package com.acme;
class UnrelatedHandler {
    void process(String... values) {}
    void process(Integer... values) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/Caller.java',
      content: `package com.acme;
class Caller {
    void run(Handler handler, TagWriter writer, UnrelatedHandler unrelated) {
        handler.process();
        writer.write("INFO");
        unrelated.process();
    }
}`,
    },
  ]);

  const zeroArgWin = out.callResolutions?.find(
    (r) => r.sourceClass === 'Caller' && r.targetClass === 'Handler' && r.methodName === 'process'
  );
  assert.equal(zeroArgWin?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(zeroArgWin?.resolvedSignature, 'Handler.process(String...)');
  assert.equal(zeroArgWin?.applicabilityPhase, 3);
  assert.equal(zeroArgWin?.confidence, 'HIGH');

  const prefixedZeroTrailing = out.callResolutions?.find(
    (r) => r.sourceClass === 'Caller' && r.targetClass === 'TagWriter' && r.methodName === 'write'
  );
  assert.equal(prefixedZeroTrailing?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(prefixedZeroTrailing?.resolvedSignature, 'TagWriter.write(String, String...)');
  assert.equal(prefixedZeroTrailing?.applicabilityPhase, 3);
  assert.equal(prefixedZeroTrailing?.confidence, 'HIGH');

  const zeroArgAmbig = out.callResolutions?.find(
    (r) => r.sourceClass === 'Caller' && r.targetClass === 'UnrelatedHandler' && r.methodName === 'process'
  );
  assert.equal(zeroArgAmbig?.resolutionStatus, 'AMBIGUOUS');
  assert.equal(zeroArgAmbig?.resolvedSignature, undefined);
  assert.equal(zeroArgAmbig?.applicabilityPhase, 3);
  assert.equal(zeroArgAmbig?.confidence, 'LOW');
  assert.equal(zeroArgAmbig?.isAmbiguous, true);
  assert.ok(out.unresolvedSymbols.some((u) => u.symbol.includes('unrelated.process')));
  console.log('[PASS] A-23: Zero-argument varargs selects String... over Object... (Phase 3, HIGH) & marks String... vs Integer... AMBIGUOUS (LOW)');
}

// ---------------------------------------------------------------------------
// A-24: Java array supertypes (Object, Cloneable, Serializable), covariance, & primitive invariance
// ---------------------------------------------------------------------------
{
  const parsedBase = parseJavaSource('src/main/java/com/acme/Base.java', 'package com.acme;\nclass Base {}');
  const parsedChild = parseJavaSource('src/main/java/com/acme/Child.java', 'package com.acme;\nclass Child extends Base {}');
  const resolver = new JavaSymbolResolver([...parsedBase, ...parsedChild]);

  // Any array is a subtype of Object, Cloneable, and Serializable
  for (const arr of ['String[]', 'int[]', 'Child[]', 'int[][]', 'String[][]']) {
    assert.equal(resolver.isReferenceSubtype(arr, 'Object'), true, `${arr} <: Object`);
    assert.equal(resolver.isReferenceSubtype(arr, 'Cloneable'), true, `${arr} <: Cloneable`);
    assert.equal(resolver.isReferenceSubtype(arr, 'Serializable'), true, `${arr} <: Serializable`);
    assert.equal(resolver.isReferenceSubtype(arr, 'java.io.Serializable'), true, `${arr} <: java.io.Serializable`);
  }

  // Reference-array covariance (including nested arrays of primitive arrays)
  assert.equal(resolver.isReferenceSubtype('String[]', 'Object[]'), true);
  assert.equal(resolver.isReferenceSubtype('String[]', 'CharSequence[]'), true);
  assert.equal(resolver.isReferenceSubtype('Child[]', 'Base[]'), true);
  assert.equal(resolver.isReferenceSubtype('String[][]', 'Object[][]'), true);
  assert.equal(resolver.isReferenceSubtype('String[][]', 'Cloneable[]'), true);
  assert.equal(resolver.isReferenceSubtype('String[][]', 'Serializable[]'), true);
  assert.equal(resolver.isReferenceSubtype('int[][]', 'Object[]'), true);
  assert.equal(resolver.isReferenceSubtype('int[][]', 'Cloneable[]'), true);
  assert.equal(resolver.isReferenceSubtype('int[][]', 'Serializable[]'), true);

  // Primitive-array invariance & negative checks
  assert.equal(resolver.isReferenceSubtype('int[]', 'long[]'), false);
  assert.equal(resolver.isReferenceSubtype('int[]', 'double[]'), false);
  assert.equal(resolver.isReferenceSubtype('int[]', 'Object[]'), false);
  assert.equal(resolver.isReferenceSubtype('int[]', 'Integer[]'), false);
  assert.equal(resolver.isReferenceSubtype('String[]', 'Iterable'), false);
  assert.equal(resolver.isReferenceSubtype('String[]', 'CharSequence'), false);
  assert.equal(resolver.isReferenceSubtype('int[]', 'Number'), false);
  assert.equal(resolver.isReferenceSubtype('Object[]', 'String[]'), false);
  assert.equal(resolver.isReferenceSubtype('Base[]', 'Child[]'), false);

  const out = analyzeJavaMavenCodebase([
    {
      path: 'src/main/java/com/acme/SerialConsumer.java',
      content: `package com.acme;
import java.io.Serializable;
class SerialConsumer {
    void accept(Serializable s) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/CloneConsumer.java',
      content: `package com.acme;
class CloneConsumer {
    void cloneIt(Cloneable c) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/SpecificityConsumer.java',
      content: `package com.acme;
import java.io.Serializable;
class SpecificityConsumer {
    void handle(Object[] o) {}
    void handle(Serializable s) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/AmbigArrayConsumer.java',
      content: `package com.acme;
import java.io.Serializable;
class AmbigArrayConsumer {
    void store(Cloneable c) {}
    void store(Serializable s) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/BadPrimConsumer.java',
      content: `package com.acme;
class BadPrimConsumer {
    void takeLongs(long[] arr) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/BadObjArrConsumer.java',
      content: `package com.acme;
class BadObjArrConsumer {
    void takeObjs(Object[] arr) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/BadIfaceConsumer.java',
      content: `package com.acme;
class BadIfaceConsumer {
    void takeIterable(Iterable it) {}
}`,
    },
    {
      path: 'src/main/java/com/acme/ArrayCaller.java',
      content: `package com.acme;
class ArrayCaller {
    void run(SerialConsumer sc, CloneConsumer cc, SpecificityConsumer sp, AmbigArrayConsumer amb, BadPrimConsumer bp, BadObjArrConsumer bo, BadIfaceConsumer bi) {
        sc.accept(new int[]{1, 2});
        cc.cloneIt(new String[]{"a"});
        sp.handle(new String[]{"a"});
        amb.store(new int[]{1, 2});
        bp.takeLongs(new int[]{1, 2});
        bo.takeObjs(new int[]{1, 2});
        bi.takeIterable(new String[]{"a"});
    }
}`,
    },
  ]);

  const scRes = out.callResolutions?.find((r) => r.targetClass === 'SerialConsumer' && r.methodName === 'accept');
  assert.equal(scRes?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(scRes?.resolvedSignature, 'SerialConsumer.accept(Serializable)');
  assert.equal(scRes?.applicabilityPhase, 1);
  assert.equal(scRes?.confidence, 'HIGH');

  const ccRes = out.callResolutions?.find((r) => r.targetClass === 'CloneConsumer' && r.methodName === 'cloneIt');
  assert.equal(ccRes?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(ccRes?.resolvedSignature, 'CloneConsumer.cloneIt(Cloneable)');
  assert.equal(ccRes?.applicabilityPhase, 1);
  assert.equal(ccRes?.confidence, 'HIGH');

  const spRes = out.callResolutions?.find((r) => r.targetClass === 'SpecificityConsumer' && r.methodName === 'handle');
  assert.equal(spRes?.resolutionStatus, 'RESOLVED_INTERNAL');
  assert.equal(spRes?.resolvedSignature, 'SpecificityConsumer.handle(Object[])');
  assert.equal(spRes?.applicabilityPhase, 1);
  assert.equal(spRes?.confidence, 'HIGH');

  const ambRes = out.callResolutions?.find((r) => r.targetClass === 'AmbigArrayConsumer' && r.methodName === 'store');
  assert.equal(ambRes?.resolutionStatus, 'AMBIGUOUS');
  assert.equal(ambRes?.confidence, 'LOW');

  const bpRes = out.callResolutions?.find((r) => r.targetClass === 'BadPrimConsumer' && r.methodName === 'takeLongs');
  assert.equal(bpRes?.resolutionStatus, 'UNRESOLVED');
  assert.equal(bpRes?.confidence, 'LOW');

  const boRes = out.callResolutions?.find((r) => r.targetClass === 'BadObjArrConsumer' && r.methodName === 'takeObjs');
  assert.equal(boRes?.resolutionStatus, 'UNRESOLVED');
  assert.equal(boRes?.confidence, 'LOW');

  const biRes = out.callResolutions?.find((r) => r.targetClass === 'BadIfaceConsumer' && r.methodName === 'takeIterable');
  assert.equal(biRes?.resolutionStatus, 'UNRESOLVED');
  assert.equal(biRes?.confidence, 'LOW');

  console.log('[PASS] A-24: Array supertypes (Object/Cloneable/Serializable), reference covariance, & primitive-array invariance verified');
}

console.log('\n>>> ALL 24/24 PHASE 8 WORKSTREAM A JAVA OVERLOAD TESTS PASSED <<<');
