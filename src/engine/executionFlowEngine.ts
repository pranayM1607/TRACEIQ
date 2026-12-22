import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureRelationship,
  EvidenceConfidence,
  ExecutionBranch,
  ExecutionBranchHint,
  ExecutionFlowMethodHint,
  ExecutionMethodCallHint,
  ExecutionReturnHint,
  ExecutionStep,
  ExecutionStepOperationType,
  ExecutionPath,
  ExecutionUnresolvedStep,
  RelationshipState,
  SourceEvidence,
} from '../types/architecture';
import { canonicalApiEndpointId, sanitizeId } from './entityIdentity';

export const STATIC_FLOW_DISCLAIMER = 'Static Call-Flow Reconstruction — Not Runtime Telemetry' as const;

function stripLineCommentRespectingStrings(line: string): string {
  let inStr = false;
  let strChar = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === strChar) inStr = false;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = true;
      strChar = ch;
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i);
    }
  }
  return line;
}

export interface ExecutionFlowEntryOption {
  entryPointId: string;
  label: string;
  kind: 'API' | 'CONTROLLER' | 'SERVICE' | 'COMPONENT';
  httpMethod?: string;
  route?: string;
  handlerSymbol?: string;
  componentId: string;
}

// ============================================================================
// 1. LIGHTWEIGHT CONTROL-FLOW & RETURN EXTRACTORS (SHARED ACROSS ANALYZERS)
// ============================================================================

/**
 * Extracts static conditionals (if/switch), error-handling markers (catch/throw),
 * and return statements from a Java/TS method body with real line numbers.
 */
export function extractBraceBodyControlFlow(
  blockSnippet: string,
  startLine: number,
  returnType?: string
): {
  branches: ExecutionBranchHint[];
  returns: ExecutionReturnHint[];
  lineConditionMap: Map<number, { label: string; kind: 'CONDITIONAL' | 'ERROR_HANDLING' }>;
} {
  const lines = blockSnippet.split('\n');
  const branches: ExecutionBranchHint[] = [];
  const returns: ExecutionReturnHint[] = [];
  const lineConditionMap = new Map<number, { label: string; kind: 'CONDITIONAL' | 'ERROR_HANDLING' }>();

  let braceDepth = 0;
  let inBlockComment = false;
  const activeScopes: Array<{ depth: number; label: string; kind: 'CONDITIONAL' | 'ERROR_HANDLING' }> = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNum = startLine + i;
    let trimmed = raw.trim();

    if (inBlockComment) {
      if (trimmed.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true;
      continue;
    }
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
    trimmed = stripLineCommentRespectingStrings(trimmed).trim();

    // Detect branch headers before adjusting brace depth for this line
    const ifMatch = trimmed.match(/^(?:}\s*)?(else\s+if|if)\s*\(([^)]+)\)/);
    const elseMatch = !ifMatch && /^(?:}\s*)?else\b/.test(trimmed);
    const switchMatch = trimmed.match(/^switch\s*\(([^)]+)\)/);
    const catchMatch = trimmed.match(/^(?:}\s*)?catch\s*\(([^)]+)\)/);
    const throwMatch = trimmed.match(/^throw\s+(?:new\s+)?(.+?);?$/);

    let opens = 0;
    let closes = 0;
    let inStr = false;
    let strChar = '';
    for (let c = 0; c < trimmed.length; c++) {
      const ch = trimmed[c];
      if (inStr) {
        if (ch === '\\') { c++; continue; }
        if (ch === strChar) inStr = false;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = true;
        strChar = ch;
        continue;
      }
      if (ch === '{') opens++;
      else if (ch === '}') closes++;
    }

    if (closes > 0) {
      braceDepth = Math.max(0, braceDepth - closes);
      while (activeScopes.length > 0 && activeScopes[activeScopes.length - 1].depth > braceDepth) {
        activeScopes.pop();
      }
    }

    if (activeScopes.length > 0) {
      const top = activeScopes[activeScopes.length - 1];
      lineConditionMap.set(lineNum, { label: top.label, kind: top.kind });
    }

    if (ifMatch) {
      const label = `${ifMatch[1].trim()} (${ifMatch[2].trim()})`;
      branches.push({ kind: 'CONDITIONAL', label, line: lineNum, snippet: trimmed });
      if (opens > 0) activeScopes.push({ depth: braceDepth + opens, label, kind: 'CONDITIONAL' });
    } else if (elseMatch) {
      const label = 'else branch';
      branches.push({ kind: 'CONDITIONAL', label, line: lineNum, snippet: trimmed });
      if (opens > 0) activeScopes.push({ depth: braceDepth + opens, label, kind: 'CONDITIONAL' });
    } else if (switchMatch) {
      const label = `switch (${switchMatch[1].trim()})`;
      branches.push({ kind: 'CONDITIONAL', label, line: lineNum, snippet: trimmed });
      if (opens > 0) activeScopes.push({ depth: braceDepth + opens, label, kind: 'CONDITIONAL' });
    } else if (catchMatch) {
      const label = `catch (${catchMatch[1].trim()})`;
      branches.push({ kind: 'ERROR_HANDLING', label, line: lineNum, snippet: trimmed });
      if (opens > 0) activeScopes.push({ depth: braceDepth + opens, label, kind: 'ERROR_HANDLING' });
    } else if (throwMatch) {
      branches.push({
        kind: 'ERROR_HANDLING',
        label: `throw ${throwMatch[1].trim().slice(0, 60)}`,
        line: lineNum,
        snippet: trimmed,
      });
    }

    if (opens > 0 && !ifMatch && !elseMatch && !switchMatch && !catchMatch) {
      braceDepth += opens;
    } else if (opens > 0) {
      braceDepth += opens;
    }

    const retMatch = trimmed.match(/^return\b(?:\s+([\s\S]+?))?;?\s*$/);
    if (retMatch && i > 0) {
      const expr = (retMatch[1] || 'void').replace(/;$/, '').trim();
      returns.push({
        line: lineNum,
        snippet: trimmed,
        expression: expr || 'void',
        returnType,
        isErrorReturn: /ResponseEntity\.badRequest|ResponseEntity\.status\((?:4|5)|HttpStatus\.(?:BAD_REQUEST|NOT_FOUND|INTERNAL_SERVER_ERROR)/i.test(expr),
      });
    }
  }

  return { branches, returns, lineConditionMap };
}

/**
 * Extracts static execution hints for Python modules, FastAPI/Flask routes,
 * functions, conditionals, error handlers, external HTTP calls, and returns.
 */
export function extractPythonControlFlowHints(
  functions: Array<{
    name: string;
    decorators: string[];
    startLine: number;
    endLine: number;
    lineRange: string;
    snippet: string;
    isAsync: boolean;
  }>,
  endpoints: Array<{ verb: string; path: string; handlerName: string; line: number; snippet: string }>,
  filePath: string,
  sourceEntityId: string,
  symbolToTargetEntity: Map<string, string>,
  callSites: Array<{ target: string; method?: string; line: number; snippet: string; isDelay?: boolean; callType?: 'delay' | 'apply_async' | 'send_task' }>,
  dispatches: Array<{ kind: 'delay' | 'apply_async' | 'send_task'; taskRef: string; explicitQueue?: string; line: number; snippet: string; resolvedQueue?: string; hasDynamicQueue?: boolean; hasDynamicTaskName?: boolean }>,
  entityMap: Map<string, ArchitectureEntity>
): ExecutionFlowMethodHint[] {
  const hints: ExecutionFlowMethodHint[] = [];
  const endpointByHandler = new Map<string, { verb: string; path: string; apiId: string }>();
  for (const ep of endpoints) {
    const can = canonicalApiEndpointId(ep.verb, ep.path);
    endpointByHandler.set(ep.handlerName, { verb: can.method, path: can.route, apiId: can.id });
  }

  for (const fn of functions) {
    const epInfo = endpointByHandler.get(fn.name);
    const bodyLines = fn.snippet.split('\n');
    const branches: ExecutionBranchHint[] = [];
    const returns: ExecutionReturnHint[] = [];
    const calls: ExecutionMethodCallHint[] = [];

    for (let li = 0; li < bodyLines.length; li++) {
      const lineNum = fn.startLine + li;
      const trimmed = bodyLines[li].replace(/#.*$/, '').trim();
      if (!trimmed || li === 0 && trimmed.startsWith('def ') || li === 0 && trimmed.startsWith('async def ')) continue;

      const ifM = trimmed.match(/^(elif|if)\s+(.+?):$/);
      const exceptM = trimmed.match(/^except(?:\s+([^:]+))?:$/);
      const raiseM = trimmed.match(/^raise\s+(.+)$/);
      const retM = trimmed.match(/^return\b(?:\s+(.+))?$/);

      if (ifM) {
        branches.push({ kind: 'CONDITIONAL', label: `${ifM[1]} ${ifM[2].trim()}`, line: lineNum, snippet: trimmed });
      } else if (exceptM) {
        branches.push({ kind: 'ERROR_HANDLING', label: `except ${exceptM[1]?.trim() || 'Exception'}`, line: lineNum, snippet: trimmed });
      } else if (raiseM) {
        branches.push({ kind: 'ERROR_HANDLING', label: `raise ${raiseM[1].trim().slice(0, 60)}`, line: lineNum, snippet: trimmed });
      }

      if (retM) {
        returns.push({
          line: lineNum,
          snippet: trimmed,
          expression: (retM[1] || 'None').trim(),
        });
      }

      // Direct imported function calls inside Python function body (e.g. from mod import fn; fn(x))
      const barePyCalls = trimmed.matchAll(/(?<![.\w])([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g);
      for (const bpm of barePyCalls) {
        const fnSym = bpm[1];
        if (['if', 'elif', 'while', 'for', 'return', 'raise', 'print', 'len', 'str', 'int', 'float', 'dict', 'list', 'set'].includes(fnSym)) {
          continue;
        }
        const targetEntityId = symbolToTargetEntity.get(fnSym);
        if (targetEntityId && !trimmed.includes(`${fnSym}.delay`) && !trimmed.includes(`${fnSym}.apply_async`)) {
          calls.push({
            line: lineNum,
            snippet: trimmed,
            kind: targetEntityId === sourceEntityId ? 'INTERNAL_METHOD' : 'COMPONENT_CALL',
            sourceSymbol: fn.name,
            targetEntityId,
            targetSymbol: fnSym,
            relationshipType: 'CALLS',
            resolutionStatus: 'RESOLVED_INTERNAL',
            relationshipState: 'CONFIRMED',
            confidence: 'HIGH',
          });
        }
      }

      // External HTTP library call heuristics (requests / httpx)
      const httpM = trimmed.match(/\b(requests|httpx)\.(get|post|put|delete|patch|request)\s*\(\s*([^,)]+)/);
      if (httpM) {
        const arg = httpM[3].trim();
        const litM = arg.match(/^['"](https?:\/\/[^'"]+)['"]$/);
        if (litM) {
          const host = litM[1].replace(/^https?:\/\//i, '').split(/[/:?]/)[0];
          const extId = sanitizeId(`ext-${host}`);
          calls.push({
            line: lineNum,
            snippet: trimmed,
            kind: 'EXTERNAL_API',
            sourceSymbol: `${fn.name}`,
            targetEntityId: entityMap.has(extId) ? extId : undefined,
            targetSymbol: `${httpM[1]}.${httpM[2]}(${litM[1]})`,
            relationshipType: 'CONNECTS_TO',
            branchKind: 'EXTERNAL_CALL',
            resolutionStatus: 'RESOLVED_EXTERNAL',
            relationshipState: 'CONFIRMED',
            confidence: 'HIGH',
          });
        } else {
          calls.push({
            line: lineNum,
            snippet: trimmed,
            kind: 'UNRESOLVED',
            sourceSymbol: `${fn.name}`,
            targetSymbol: `${httpM[1]}.${httpM[2]}(${arg})`,
            resolutionStatus: 'UNRESOLVED',
            relationshipState: 'UNRESOLVED',
            confidence: 'LOW',
            unresolvedReason: `Dynamic Python HTTP target "${arg}" cannot be statically resolved`,
          });
        }
      }
    }

    // Include resolved Python module/service call sites within this function's line span
    for (const cs of callSites) {
      if (cs.line < fn.startLine || cs.line > fn.endLine) continue;
      if (cs.isDelay) continue;
      const targetEntityId = symbolToTargetEntity.get(cs.target);
      if (targetEntityId) {
        calls.push({
          line: cs.line,
          snippet: cs.snippet,
          kind: targetEntityId === sourceEntityId ? 'INTERNAL_METHOD' : 'COMPONENT_CALL',
          sourceSymbol: fn.name,
          targetEntityId,
          targetSymbol: cs.method ? `${cs.target}.${cs.method}` : cs.target,
          relationshipType: 'CALLS',
          resolutionStatus: 'RESOLVED_INTERNAL',
          relationshipState: 'CONFIRMED',
          confidence: 'HIGH',
        });
      }
    }

    // Include Celery async dispatches inside function span
    for (const d of dispatches) {
      if (d.line < fn.startLine || d.line > fn.endLine) continue;
      if (d.hasDynamicQueue || d.hasDynamicTaskName) {
        calls.push({
          line: d.line,
          snippet: d.snippet,
          kind: 'UNRESOLVED',
          sourceSymbol: fn.name,
          targetSymbol: d.taskRef,
          isAsync: true,
          branchKind: 'ASYNC_OP',
          resolutionStatus: 'UNRESOLVED',
          relationshipState: 'UNRESOLVED',
          confidence: 'LOW',
          unresolvedReason: `Dynamic Celery task or queue in "${d.taskRef}" cannot be statically resolved`,
        });
      } else if (d.resolvedQueue) {
        const queueId = d.resolvedQueue.startsWith('celery-queue-') ? d.resolvedQueue : `celery-queue-${sanitizeId(d.resolvedQueue)}`;
        calls.push({
          line: d.line,
          snippet: d.snippet,
          kind: 'EVENT_PUBLISH',
          sourceSymbol: fn.name,
          targetEntityId: queueId,
          targetSymbol: `${d.taskRef}.${d.kind}(queue=${d.resolvedQueue})`,
          relationshipType: 'PUBLISHES',
          branchKind: 'EVENT_PUBLISH',
          isAsync: true,
          resolutionStatus: 'RESOLVED_INTERNAL',
          relationshipState: 'CONFIRMED',
          confidence: 'HIGH',
        });
      }
    }

    calls.sort((a, b) => a.line - b.line);
    hints.push({
      entityId: sourceEntityId,
      symbol: fn.name,
      language: 'Python',
      filePath,
      startLine: fn.startLine,
      endLine: fn.endLine,
      lineRange: fn.lineRange,
      httpMethod: epInfo?.verb,
      route: epInfo?.path,
      exposedApiId: epInfo?.apiId,
      isAsyncMethod: fn.isAsync || fn.decorators.some((d) => /task\b/.test(d)),
      calls,
      branches,
      returns,
    });
  }

  return hints;
}

/**
 * Extracts static execution hints for TypeScript/JavaScript route handlers,
 * NestJS controller methods, and functions (Express/Nest/fetch/axios/conditionals/returns).
 */
export function extractTsControlFlowHints(
  filePath: string,
  content: string,
  sourceEntityId: string,
  endpoints: Array<{ verb: string; path: string; line: number; snippet: string; framework: string }>,
  importSymbolTargets: Map<string, string>,
  entityMap: Map<string, ArchitectureEntity>
): ExecutionFlowMethodHint[] {
  const hints: ExecutionFlowMethodHint[] = [];
  const lines = content.split('\n');

  // Scan named functions & arrow functions (`function foo(...) {` / `async foo(...) {` / `const foo = async (...) => {`)
  const fnDecls: Array<{ name: string; startLine: number; endLine: number; block: string; isAsync: boolean }> = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) continue;

    const fnMatch =
      trimmed.match(/^(?:export\s+)?(?:(async)\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^)]*\)/) ||
      trimmed.match(/^(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(async\s*)?\([^)]*\)\s*(?::[^=]+)?=>\s*\{?/) ||
      trimmed.match(/^(?:public|private|protected)?\s*(?:(async)\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^)]*\)\s*(?::[^{;]+)?\s*\{$/);

    if (fnMatch) {
      const isArrow = trimmed.startsWith('const ') || trimmed.startsWith('export const ');
      const fnName = isArrow ? fnMatch[1] : fnMatch[2];
      const isAsync = Boolean(isArrow ? fnMatch[2] : fnMatch[1]);
      if (['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(fnName)) continue;

      let depth = 0;
      let started = false;
      let endIdx = i;
      for (let j = i; j < Math.min(lines.length, i + 250); j++) {
        for (const ch of lines[j]) {
          if (ch === '{') { depth++; started = true; }
          else if (ch === '}') depth--;
        }
        if (started && depth <= 0) {
          endIdx = j;
          break;
        }
      }
      if (started) {
        fnDecls.push({
          name: fnName,
          startLine: i + 1,
          endLine: endIdx + 1,
          block: lines.slice(i, endIdx + 1).join('\n'),
          isAsync,
        });
        i = Math.max(i, endIdx);
      }
    }
  }

  const analyzeBody = (block: string, startLine: number, symName: string) => {
    const cf = extractBraceBodyControlFlow(block, startLine);
    const calls: ExecutionMethodCallHint[] = [];
    const blockLines = block.split('\n');

    for (let bi = 1; bi < blockLines.length; bi++) {
      const lnNum = startLine + bi;
      const t = stripLineCommentRespectingStrings(blockLines[bi]).trim();
      if (!t) continue;
      const cond = cf.lineConditionMap.get(lnNum);

      // fetch("...") / axios.get("...")
      const httpCall = t.match(/\b(?:fetch|axios\.(?:get|post|put|delete|patch))\s*\(\s*([^,)]+)/);
      if (httpCall) {
        const arg = httpCall[1].trim();
        const lit = arg.match(/^['"`](https?:\/\/[^'"`$]+)['"`]$/);
        if (lit) {
          const host = lit[1].replace(/^https?:\/\//i, '').split(/[/:?]/)[0];
          const extId = sanitizeId(`ext-${host}`);
          calls.push({
            line: lnNum,
            snippet: t,
            kind: 'EXTERNAL_API',
            sourceSymbol: symName,
            targetEntityId: entityMap.has(extId) ? extId : undefined,
            targetSymbol: lit[1],
            relationshipType: 'CONNECTS_TO',
            conditionLabel: cond?.label,
            branchKind: cond ? cond.kind : 'EXTERNAL_CALL',
            resolutionStatus: 'RESOLVED_EXTERNAL',
            relationshipState: 'CONFIRMED',
            confidence: 'HIGH',
          });
        } else {
          calls.push({
            line: lnNum,
            snippet: t,
            kind: 'UNRESOLVED',
            sourceSymbol: symName,
            targetSymbol: arg,
            conditionLabel: cond?.label,
            branchKind: cond?.kind,
            resolutionStatus: 'UNRESOLVED',
            relationshipState: 'UNRESOLVED',
            confidence: 'LOW',
            unresolvedReason: `Dynamic TypeScript HTTP expression "${arg}" cannot be statically resolved`,
          });
        }
      }

      // Imported symbol / service method call: symbol.method(...) or this.service.method(...)
      const qualCalls = t.matchAll(/\b(?:this\.)?([A-Za-z_$][A-Za-z0-9_$]*)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g);
      for (const qm of qualCalls) {
        const recv = qm[1];
        const mName = qm[2];
        if (['console', 'Math', 'JSON', 'Object', 'Array', 'Promise', 'res', 'req', 'response', 'request', 'app', 'router', 'axios'].includes(recv)) {
          continue;
        }
        const targetId = importSymbolTargets.get(recv) || importSymbolTargets.get(recv.toLowerCase());
        if (targetId) {
          calls.push({
            line: lnNum,
            snippet: t,
            kind: targetId === sourceEntityId ? 'INTERNAL_METHOD' : 'COMPONENT_CALL',
            sourceSymbol: symName,
            targetEntityId: targetId,
            targetSymbol: `${recv}.${mName}`,
            relationshipType: 'CALLS',
            conditionLabel: cond?.label,
            branchKind: cond?.kind,
            resolutionStatus: 'RESOLVED_INTERNAL',
            relationshipState: 'CONFIRMED',
            confidence: 'HIGH',
          });
        }
      }

      // Direct imported function calls: await chargeCard(100)
      const bareCalls = t.matchAll(/(?<![.\w])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g);
      for (const bm of bareCalls) {
        const fnSym = bm[1];
        if (['if', 'else', 'for', 'while', 'switch', 'catch', 'return', 'throw', 'await', 'new', 'fetch', 'import'].includes(fnSym)) {
          continue;
        }
        const targetId = importSymbolTargets.get(fnSym) || importSymbolTargets.get(fnSym.toLowerCase());
        if (targetId) {
          calls.push({
            line: lnNum,
            snippet: t,
            kind: targetId === sourceEntityId ? 'INTERNAL_METHOD' : 'COMPONENT_CALL',
            sourceSymbol: symName,
            targetEntityId: targetId,
            targetSymbol: fnSym,
            relationshipType: 'CALLS',
            conditionLabel: cond?.label,
            branchKind: cond?.kind,
            resolutionStatus: 'RESOLVED_INTERNAL',
            relationshipState: 'CONFIRMED',
            confidence: 'HIGH',
          });
        }
      }

      // Res.json(...) / res.send(...) express response mapping
      const expressResp = t.match(/\bres(?:\.status\(\d+\))?\.(json|send|end)\s*\(([^)]*)\)/);
      if (expressResp) {
        cf.returns.push({
          line: lnNum,
          snippet: t,
          expression: `res.${expressResp[1]}(${expressResp[2].trim()})`,
        });
      }
    }

    calls.sort((a, b) => a.line - b.line);
    return { calls, branches: cf.branches, returns: cf.returns };
  };

  for (const fn of fnDecls) {
    const analyzed = analyzeBody(fn.block, fn.startLine, fn.name);
    // Match NestJS decorator endpoint immediately preceding this method
    const matchingEp = endpoints.find((ep) => ep.line < fn.startLine && fn.startLine - ep.line <= 3);
    const can = matchingEp ? canonicalApiEndpointId(matchingEp.verb, matchingEp.path) : undefined;
    hints.push({
      entityId: sourceEntityId,
      symbol: fn.name,
      language: 'TypeScript',
      filePath,
      startLine: fn.startLine,
      endLine: fn.endLine,
      lineRange: `${fn.startLine}–${fn.endLine}`,
      httpMethod: can?.method,
      route: can?.route,
      exposedApiId: can?.id,
      isAsyncMethod: fn.isAsync,
      ...analyzed,
    });
  }

  // Express inline route callbacks: app.get('/path', async (req, res) => { ... })
  for (const ep of endpoints) {
    const can = canonicalApiEndpointId(ep.verb, ep.path);
    if (hints.some((h) => h.exposedApiId === can.id)) continue;
    const epIdx = Math.max(0, ep.line - 1);
    let depth = 0;
    let started = false;
    let endIdx = epIdx;
    for (let j = epIdx; j < Math.min(lines.length, epIdx + 120); j++) {
      for (const ch of lines[j]) {
        if (ch === '{') { depth++; started = true; }
        else if (ch === '}') depth--;
      }
      if (started && depth <= 0) {
        endIdx = j;
        break;
      }
    }
    if (started) {
      const sym = `${can.method} ${can.route} handler`;
      const block = lines.slice(epIdx, endIdx + 1).join('\n');
      const analyzed = analyzeBody(block, ep.line, sym);
      hints.push({
        entityId: sourceEntityId,
        symbol: sym,
        language: 'TypeScript',
        filePath,
        startLine: ep.line,
        endLine: endIdx + 1,
        lineRange: `${ep.line}–${endIdx + 1}`,
        httpMethod: can.method,
        route: can.route,
        exposedApiId: can.id,
        isAsyncMethod: /\basync\b/.test(lines[epIdx] || ''),
        ...analyzed,
      });
    }
  }

  return hints;
}

// ============================================================================
// 2. ENTRY POINT DISCOVERY & END-TO-END STATIC EXECUTION FLOW RECONSTRUCTION
// ============================================================================

function toConfidence(c?: EvidenceConfidence | number): EvidenceConfidence {
  if (typeof c === 'number') {
    return c >= 0.8 ? 'HIGH' : c >= 0.5 ? 'MEDIUM' : 'LOW';
  }
  return c === 'MEDIUM' || c === 'LOW' ? c : 'HIGH';
}

function deriveRelState(rel?: ArchitectureRelationship): RelationshipState {
  if (!rel) return 'INFERRED';
  if (rel.relationshipState) return rel.relationshipState;
  if (rel.sourceEvidence?.relationshipState) return rel.sourceEvidence.relationshipState;
  if (rel.resolutionStatus === 'UNRESOLVED' || rel.resolutionStatus === 'AMBIGUOUS') return 'UNRESOLVED';
  const conf = toConfidence(rel.confidence ?? rel.sourceEvidence?.confidence);
  return conf === 'HIGH' ? 'CONFIRMED' : 'INFERRED';
}

function roleTitleAndOp(entity?: ArchitectureEntity, fallbackType?: ExecutionStepOperationType): {
  title: string;
  opType: ExecutionStepOperationType;
} {
  if (!entity) return { title: 'External / Unknown Target', opType: fallbackType || 'UNRESOLVED_STEP' };
  const role = String(entity.metadata?.role || '').toLowerCase();
  if (entity.type === 'Database' || role === 'database') {
    return { title: 'Database', opType: 'DATABASE_QUERY' };
  }
  if (entity.type === 'External System') {
    return { title: 'External Service', opType: 'EXTERNAL_API_CALL' };
  }
  if (role === 'repository') {
    return { title: 'Repository', opType: 'REPOSITORY_CALL' };
  }
  if (role === 'controller') {
    return { title: 'Controller', opType: 'CONTROLLER_HANDLER' };
  }
  if (role === 'messaging_channel' || role === 'queue') {
    return { title: 'Message Channel', opType: 'EVENT_PUBLISH' };
  }
  if (entity.type === 'Service' || role === 'service' || role === 'component') {
    return { title: 'Service', opType: 'SERVICE_LOGIC' };
  }
  if (entity.type === 'Application') {
    return { title: 'Application Entry', opType: 'CONTROLLER_HANDLER' };
  }
  return { title: entity.type || 'Module', opType: fallbackType || 'MODULE_CALL' };
}

function describePlainAction(
  entity: ArchitectureEntity | undefined,
  opType: ExecutionStepOperationType,
  symbol?: string
): string {
  const name = entity?.name || 'target component';
  const methodPart = symbol ? ` (${symbol})` : '';
  switch (opType) {
    case 'HTTP_ENTRY':
      return `The application receives the incoming request at ${name}.`;
    case 'CONTROLLER_HANDLER':
      return `${name} handles the incoming request${methodPart}.`;
    case 'SERVICE_LOGIC':
      return `${name} processes the business operation${methodPart}.`;
    case 'INTERNAL_METHOD':
      return `${name} executes internal helper logic${methodPart}.`;
    case 'REPOSITORY_CALL':
      return `${name} handles data access and persistence operations${methodPart}.`;
    case 'DATABASE_QUERY':
      return `The application queries or updates records in ${name}.`;
    case 'EXTERNAL_API_CALL':
      return `The application invokes external dependency ${name}${methodPart}.`;
    case 'EVENT_PUBLISH':
      return `An asynchronous event is published to ${name}${methodPart}.`;
    case 'EVENT_CONSUME':
      return `${name} consumes the asynchronous event${methodPart}.`;
    case 'ASYNC_OPERATION':
      return `${name} runs an asynchronous task${methodPart}.`;
    case 'RESPONSE_MAPPING':
    case 'FINAL_RESPONSE':
      return `The result is mapped to a response and returned to the caller${methodPart}.`;
    case 'UNRESOLVED_STEP':
      return `Static flow reached an unresolved target${methodPart}; missing implementation or dynamic target.`;
    default:
      return `${name} executes${methodPart}.`;
  }
}

export function listExecutionEntryPoints(model: ArchitectureModel): ExecutionFlowEntryOption[] {
  const options: ExecutionFlowEntryOption[] = [];
  const seen = new Set<string>();
  const hintsByApi = new Map<string, ExecutionFlowMethodHint>();
  for (const h of model.executionHints || []) {
    if (h.exposedApiId) hintsByApi.set(h.exposedApiId, h);
  }

  // 1. All API Endpoints first (richest entry points)
  const apis = model.entities.filter((e) => e.type === 'API');
  for (const api of apis) {
    const exposeRel = model.relationships.find((r) => r.target === api.id && r.type === 'EXPOSES');
    const hint = hintsByApi.get(api.id);
    const httpMethod = hint?.httpMethod || api.metadata?.httpMethod || api.metadata?.method || api.name.split(' ')[0];
    const route = hint?.route || api.metadata?.endpoint || api.name.split(' ').slice(1).join(' ');
    const componentId = exposeRel?.source || hint?.entityId || api.id;
    seen.add(api.id);
    options.push({
      entryPointId: api.id,
      label: api.name,
      kind: 'API',
      httpMethod,
      route,
      handlerSymbol: hint?.symbol || exposeRel?.sourceEvidence?.symbol,
      componentId,
    });
  }

  // 2. Controllers, Applications, Services, and Executable Modules
  const priorityOrder = (ent: ArchitectureEntity): number => {
    const role = String(ent.metadata?.role || '').toLowerCase();
    if (role === 'controller') return 1;
    if (ent.type === 'Application') return 2;
    if (ent.type === 'Service' && role !== 'repository') return 3;
    if (role === 'repository') return 4;
    if (ent.type === 'Module' && role !== 'config' && role !== 'entity' && role !== 'dto') return 5;
    return 9;
  };

  const candidates = model.entities
    .filter((e) => e.type !== 'API' && e.type !== 'Database' && e.type !== 'External System' && e.type !== 'Library')
    .sort((a, b) => priorityOrder(a) - priorityOrder(b) || a.name.localeCompare(b.name));

  for (const ent of candidates) {
    if (seen.has(ent.id)) continue;
    seen.add(ent.id);
    const role = String(ent.metadata?.role || '').toLowerCase();
    const kind: ExecutionFlowEntryOption['kind'] =
      role === 'controller' ? 'CONTROLLER' : ent.type === 'Service' || ent.type === 'Application' ? 'SERVICE' : 'COMPONENT';
    options.push({
      entryPointId: ent.id,
      label: ent.name,
      kind,
      componentId: ent.id,
    });
  }

  return options;
}

const NON_FLOW_REL_TYPES = new Set(['EXPOSES', 'EXPOSES_ROUTE', 'REFERENCES_TYPE', 'references_type', 'EXTENDS', 'IMPLEMENTS']);

function isRuntimeFlowRelationship(rel: ArchitectureRelationship, targetEnt?: ArchitectureEntity): boolean {
  const t = String(rel.type).toUpperCase();
  if (NON_FLOW_REL_TYPES.has(t)) return false;
  if (targetEnt && targetEnt.component_category === 'DATA_MODEL_DTO') return false;
  if (targetEnt && targetEnt.component_category === 'CONFIG_ARTIFACT') return false;
  return true;
}

/**
 * Reconstructs one evidence-backed static execution path starting from `entryPointId`
 * (an API endpoint ID, Controller ID, Service ID, or component ID).
 */
export function traceExecutionPath(model: ArchitectureModel, entryPointId: string): ExecutionPath {
  const entityMap = new Map<string, ArchitectureEntity>(model.entities.map((e) => [e.id, e]));
  const hints = model.executionHints || [];

  const hintsByApiId = new Map<string, ExecutionFlowMethodHint>();
  const hintsByEntityId = new Map<string, ExecutionFlowMethodHint[]>();
  const hintByEntityAndSymbol = new Map<string, ExecutionFlowMethodHint>();

  for (const h of hints) {
    if (h.exposedApiId) hintsByApiId.set(h.exposedApiId, h);
    if (!hintsByEntityId.has(h.entityId)) hintsByEntityId.set(h.entityId, []);
    hintsByEntityId.get(h.entityId)!.push(h);
    const cleanSym = h.symbol.includes('.') ? h.symbol.split('.').pop()! : h.symbol;
    hintByEntityAndSymbol.set(`${h.entityId}::${h.symbol}`, h);
    hintByEntityAndSymbol.set(`${h.entityId}::${cleanSym}`, h);
  }

  const targetEntity = entityMap.get(entryPointId);
  const steps: ExecutionStep[] = [];
  const branches: ExecutionBranch[] = [];
  const unresolvedSteps: ExecutionUnresolvedStep[] = [];
  const highlightedNodes = new Set<string>();
  const highlightedEdges = new Set<string>();
  const asyncEdges = new Set<string>();

  let stepSeq = 0;
  let branchSeq = 0;
  let cycleDetected = false;
  let hasUnresolvedBoundary = false;

  const makeEvidence = (ev?: SourceEvidence, fallbackFile?: string, line?: number, snippet?: string, symbol?: string): SourceEvidence[] => {
    if (ev && (ev.file || ev.snippet || ev.line)) {
      return [
        {
          ...ev,
          ...(fallbackFile && !ev.file ? { file: fallbackFile } : {}),
          ...(line && !ev.line ? { line } : {}),
          ...(snippet && !ev.snippet ? { snippet } : {}),
          ...(symbol && !ev.symbol ? { symbol } : {}),
        },
      ];
    }
    if (fallbackFile || line || snippet) {
      return [{ file: fallbackFile, line, snippet, symbol }];
    }
    return [];
  };

  const pushStep = (partial: Omit<ExecutionStep, 'stepId' | 'order'>): ExecutionStep => {
    stepSeq += 1;
    const step: ExecutionStep = {
      stepId: `step-${stepSeq}`,
      order: stepSeq,
      ...partial,
    };
    steps.push(step);
    if (entityMap.has(step.componentId)) highlightedNodes.add(step.componentId);
    for (const rId of [...step.incomingRelationships, ...step.outgoingRelationships]) {
      highlightedEdges.add(rId);
      if (step.isAsync) asyncEdges.add(rId);
    }
    return step;
  };

  const findRelationship = (srcId: string, tgtId: string, preferredTypes?: string[]): ArchitectureRelationship | undefined => {
    const candidates = model.relationships.filter((r) => r.source === srcId && r.target === tgtId);
    if (candidates.length === 0) return undefined;
    if (preferredTypes && preferredTypes.length > 0) {
      for (const pt of preferredTypes) {
        const hit = candidates.find((c) => String(c.type).toUpperCase() === pt);
        if (hit) return hit;
      }
    }
    return candidates[0];
  };

  // Emit branches directly extracted inside a method body (if/else/catch/throw)
  const attachMethodBodyBranches = (hint: ExecutionFlowMethodHint, parentStepId: string) => {
    for (const br of hint.branches) {
      branchSeq += 1;
      branches.push({
        branchId: `branch-${branchSeq}`,
        kind: br.kind,
        label: br.label,
        conditionOrTrigger: br.snippet,
        sourceStepId: parentStepId,
        sourceFile: hint.filePath,
        startLine: br.line,
        endLine: br.endLine || br.line,
        steps: [],
        isAsync: false,
        relationshipState: 'CONFIRMED',
      });
    }
  };

  // Follow async Topic / Queue -> Subscriber Worker/Listener branch
  const traceAsyncSubscribers = (
    channelId: string,
    sourceStepId: string,
    publishRelId?: string
  ) => {
    if (publishRelId) asyncEdges.add(publishRelId);
    const subRels = model.relationships.filter(
      (r) => r.source === channelId && String(r.type).toUpperCase() === 'SUBSCRIBES'
    );
    const channelEnt = entityMap.get(channelId);
    for (const subRel of subRels) {
      asyncEdges.add(subRel.id);
      highlightedEdges.add(subRel.id);
      const consumerEnt = entityMap.get(subRel.target);
      if (consumerEnt) highlightedNodes.add(consumerEnt.id);

      const relState = deriveRelState(subRel);
      const conf = toConfidence(subRel.confidence ?? subRel.sourceEvidence?.confidence);
      const consumerHints = hintsByEntityId.get(subRel.target) || [];
      const listenerHint =
        consumerHints.find((h) => h.listenerTopics?.some((t) => channelEnt?.name.includes(t) || channelId.includes(sanitizeId(t)))) ||
        consumerHints.find((h) => h.symbol === subRel.sourceEvidence?.symbol?.split('.').pop());

      branchSeq += 1;
      const bId = `branch-${branchSeq}`;
      const subStep: ExecutionStep = {
        stepId: `${bId}-step-1`,
        order: 1,
        componentId: subRel.target,
        componentName: consumerEnt?.name || subRel.target,
        componentType: consumerEnt?.type,
        symbol: listenerHint?.symbol || subRel.sourceEvidence?.symbol,
        operationType: 'EVENT_CONSUME',
        title: 'Async Subscriber',
        explanation: describePlainAction(consumerEnt, 'EVENT_CONSUME', listenerHint?.symbol || subRel.sourceEvidence?.symbol),
        sourceFile: listenerHint?.filePath || subRel.sourceEvidence?.file,
        startLine: listenerHint?.startLine || subRel.sourceEvidence?.line,
        endLine: listenerHint?.endLine || subRel.sourceEvidence?.lineEnd,
        lineRange: listenerHint?.lineRange || subRel.sourceEvidence?.lineRange,
        incomingRelationships: [subRel.id],
        outgoingRelationships: [],
        evidenceReferences: makeEvidence(subRel.sourceEvidence),
        confidence: conf,
        resolutionStatus: subRel.resolutionStatus || 'RESOLVED_INTERNAL',
        relationshipState: relState,
        isAsync: true,
        branchId: bId,
      };

      const branchSteps: ExecutionStep[] = [subStep];
      // Trace downstream dependencies of async worker/listener shallowly (including 1 level of internal helper methods)
      if (listenerHint) {
        const expandedCalls: ExecutionMethodCallHint[] = [];
        for (const lc of listenerHint.calls) {
          if (lc.kind === 'INTERNAL_METHOD' && lc.targetSymbol) {
            const helperKey = `${subRel.target}::${lc.targetSymbol.split('.').pop()}`;
            const helperHint = hintByEntityAndSymbol.get(helperKey);
            if (helperHint) expandedCalls.push(...helperHint.calls);
          } else {
            expandedCalls.push(lc);
          }
        }
        for (const lc of expandedCalls) {
          if (lc.targetEntityId && entityMap.has(lc.targetEntityId)) {
            const tgt = entityMap.get(lc.targetEntityId)!;
            const dRel = findRelationship(subRel.target, lc.targetEntityId);
            if (dRel) highlightedEdges.add(dRel.id);
            highlightedNodes.add(tgt.id);
            const { title, opType } = roleTitleAndOp(tgt);
            branchSteps.push({
              stepId: `${bId}-step-${branchSteps.length + 1}`,
              order: branchSteps.length + 1,
              componentId: tgt.id,
              componentName: tgt.name,
              componentType: tgt.type,
              symbol: lc.targetSymbol,
              operationType: opType,
              title,
              explanation: describePlainAction(tgt, opType, lc.targetSymbol),
              sourceFile: listenerHint.filePath,
              startLine: lc.line,
              endLine: lc.line,
              lineRange: `${lc.line}`,
              incomingRelationships: dRel ? [dRel.id] : [],
              outgoingRelationships: [],
              evidenceReferences: makeEvidence(undefined, listenerHint.filePath, lc.line, lc.snippet, lc.targetSymbol),
              confidence: lc.confidence,
              resolutionStatus: lc.resolutionStatus,
              relationshipState: lc.relationshipState,
              isAsync: true,
              branchId: bId,
            });
          }
        }
      }

      branches.push({
        branchId: bId,
        kind: 'EVENT_CONSUME',
        label: `Async Event Consumer: ${channelEnt?.name || channelId} → ${consumerEnt?.name || subRel.target}`,
        conditionOrTrigger: channelEnt?.name,
        sourceStepId,
        sourceFile: subRel.sourceEvidence?.file,
        startLine: subRel.sourceEvidence?.line,
        steps: branchSteps,
        isAsync: true,
        relationshipState: relState,
      });
    }
  };

  // Recursive method-level static traversal
  const activeStack = new Set<string>();
  const visitedMethodDepthGuard = new Set<string>();

  const traverseMethodHint = (
    hint: ExecutionFlowMethodHint,
    parentStepId: string,
    depth: number
  ) => {
    const stackKey = `${hint.entityId}::${hint.symbol}`;
    if (activeStack.has(stackKey)) {
      cycleDetected = true;
      branchSeq += 1;
      branches.push({
        branchId: `branch-${branchSeq}`,
        kind: 'CYCLE_GUARD',
        label: `Circular Dependency Detected at ${hint.symbol}`,
        conditionOrTrigger: `Cycle on ${hint.entityId}.${hint.symbol}; recursive trace halted`,
        sourceStepId: parentStepId,
        sourceFile: hint.filePath,
        startLine: hint.startLine,
        steps: [],
        isAsync: false,
        relationshipState: 'CONFIRMED',
      });
      return;
    }
    if (depth > 8 || visitedMethodDepthGuard.has(stackKey)) return;
    visitedMethodDepthGuard.add(stackKey);
    activeStack.add(stackKey);

    attachMethodBodyBranches(hint, parentStepId);

    const sortedCalls = [...hint.calls].sort((a, b) => a.line - b.line);
    for (const call of sortedCalls) {
      if (call.kind === 'UNRESOLVED' || call.resolutionStatus === 'UNRESOLVED' || call.resolutionStatus === 'AMBIGUOUS') {
        hasUnresolvedBoundary = true;
        const step = pushStep({
          componentId: call.targetEntityId || `${hint.entityId}-unresolved-${call.line}`,
          componentName: call.targetSymbol || 'Unresolved Target',
          symbol: call.targetSymbol,
          operationType: 'UNRESOLVED_STEP',
          title: 'Unresolved Dependency',
          explanation: call.unresolvedReason || `Target "${call.targetSymbol || 'unknown'}" could not be statically resolved.`,
          sourceFile: hint.filePath,
          startLine: call.line,
          endLine: call.line,
          lineRange: `${call.line}`,
          incomingRelationships: [],
          outgoingRelationships: [],
          evidenceReferences: makeEvidence(undefined, hint.filePath, call.line, call.snippet, call.targetSymbol),
          confidence: 'LOW',
          resolutionStatus: call.resolutionStatus,
          relationshipState: 'UNRESOLVED',
          isAsync: call.isAsync,
          unresolvedReason: call.unresolvedReason,
        });
        unresolvedSteps.push({
          stepId: step.stepId,
          afterStepId: parentStepId,
          componentId: hint.entityId,
          symbol: call.targetSymbol || call.sourceSymbol,
          reason: call.unresolvedReason || 'Target symbol or implementation not found in analyzed sources',
          sourceFile: hint.filePath,
          line: call.line,
        });
        continue;
      }

      if (call.kind === 'INTERNAL_METHOD') {
        const cleanSym = call.targetSymbol?.includes('.') ? call.targetSymbol.split('.').pop()! : call.targetSymbol || '';
        const internalTargetKey = `${hint.entityId}::${cleanSym}`;
        if (activeStack.has(internalTargetKey)) {
          cycleDetected = true;
          branchSeq += 1;
          branches.push({
            branchId: `branch-${branchSeq}`,
            kind: 'CYCLE_GUARD',
            label: `Circular Internal Call: ${hint.symbol} → ${cleanSym}`,
            sourceStepId: parentStepId,
            sourceFile: hint.filePath,
            startLine: call.line,
            steps: [],
            isAsync: false,
            relationshipState: 'CONFIRMED',
          });
          continue;
        }
        const ent = entityMap.get(hint.entityId);
        const internalStep = pushStep({
          componentId: hint.entityId,
          componentName: ent?.name || hint.entityId,
          componentType: ent?.type,
          symbol: call.targetSymbol,
          operationType: 'INTERNAL_METHOD',
          title: 'Internal Method',
          explanation: describePlainAction(ent, 'INTERNAL_METHOD', call.targetSymbol),
          sourceFile: hint.filePath,
          startLine: call.line,
          endLine: call.line,
          lineRange: `${call.line}`,
          incomingRelationships: [],
          outgoingRelationships: [],
          evidenceReferences: makeEvidence(undefined, hint.filePath, call.line, call.snippet, call.targetSymbol),
          confidence: call.confidence,
          resolutionStatus: call.resolutionStatus,
          relationshipState: call.relationshipState,
        });
        const nextHint = hintByEntityAndSymbol.get(internalTargetKey);
        if (nextHint) {
          traverseMethodHint(nextHint, internalStep.stepId, depth + 1);
        }
        continue;
      }

      const targetId =
        call.targetEntityId ||
        (call.kind === 'EXTERNAL_API' ? sanitizeId(`ext-${call.targetSymbol || 'external'}`) : undefined);
      if (!targetId) continue;
      const tgtEnt = entityMap.get(targetId);
      // Skip noise DTO constructors unless explicit architectural step
      if (call.kind === 'CONSTRUCTS' && tgtEnt?.component_category === 'DATA_MODEL_DTO') {
        continue;
      }

      const rel = findRelationship(
        hint.entityId,
        targetId,
        call.relationshipType ? [String(call.relationshipType).toUpperCase()] : ['CALLS', 'USES', 'QUERIES', 'CONNECTS_TO', 'PUBLISHES']
      );

      if (call.kind === 'EVENT_PUBLISH' || call.relationshipType === 'PUBLISHES') {
        if (rel) asyncEdges.add(rel.id);
        const pubStep = pushStep({
          componentId: targetId,
          componentName: tgtEnt?.name || targetId,
          componentType: tgtEnt?.type,
          symbol: call.targetSymbol,
          operationType: 'EVENT_PUBLISH',
          title: 'Publish Event',
          explanation: describePlainAction(tgtEnt, 'EVENT_PUBLISH', call.targetSymbol),
          sourceFile: hint.filePath,
          startLine: call.line,
          endLine: call.line,
          lineRange: `${call.line}`,
          incomingRelationships: rel ? [rel.id] : [],
          outgoingRelationships: [],
          evidenceReferences: makeEvidence(rel?.sourceEvidence, hint.filePath, call.line, call.snippet, call.targetSymbol),
          confidence: call.confidence,
          resolutionStatus: call.resolutionStatus,
          relationshipState: call.relationshipState,
          isAsync: true,
        });
        traceAsyncSubscribers(targetId, pubStep.stepId, rel?.id);
        continue;
      }

      if (call.kind === 'EXTERNAL_API' || tgtEnt?.type === 'External System') {
        const extStep = pushStep({
          componentId: targetId,
          componentName: tgtEnt?.name || call.targetSymbol || targetId,
          componentType: tgtEnt?.type || 'External System',
          symbol: call.targetSymbol,
          operationType: 'EXTERNAL_API_CALL',
          title: 'External API',
          explanation: describePlainAction(tgtEnt, 'EXTERNAL_API_CALL', call.targetSymbol),
          sourceFile: hint.filePath,
          startLine: call.line,
          endLine: call.line,
          lineRange: `${call.line}`,
          incomingRelationships: rel ? [rel.id] : [],
          outgoingRelationships: [],
          evidenceReferences: makeEvidence(rel?.sourceEvidence, hint.filePath, call.line, call.snippet, call.targetSymbol),
          confidence: call.confidence,
          resolutionStatus: call.resolutionStatus,
          relationshipState: call.relationshipState,
        });
        branchSeq += 1;
        branches.push({
          branchId: `branch-${branchSeq}`,
          kind: 'EXTERNAL_CALL',
          label: `External Call: ${tgtEnt?.name || call.targetSymbol}`,
          conditionOrTrigger: call.conditionLabel,
          sourceStepId: extStep.stepId,
          sourceFile: hint.filePath,
          startLine: call.line,
          steps: [],
          isAsync: false,
          relationshipState: call.relationshipState,
        });
        continue;
      }

      // Check circular component/method call before descending
      const cleanTgtSym = call.targetSymbol?.includes('.') ? call.targetSymbol.split('.').pop()! : call.targetSymbol || '';
      const nextHint =
        hintByEntityAndSymbol.get(`${targetId}::${cleanTgtSym}`) ||
        (cleanTgtSym ? undefined : hintsByEntityId.get(targetId)?.[0]);
      if (nextHint && activeStack.has(`${nextHint.entityId}::${nextHint.symbol}`)) {
        cycleDetected = true;
        branchSeq += 1;
        branches.push({
          branchId: `branch-${branchSeq}`,
          kind: 'CYCLE_GUARD',
          label: `Circular Dependency: ${hint.entityId} → ${targetId}.${nextHint.symbol}`,
          conditionOrTrigger: `Cycle stopped to prevent infinite loop`,
          sourceStepId: parentStepId,
          sourceFile: hint.filePath,
          startLine: call.line,
          steps: [],
          isAsync: false,
          relationshipState: call.relationshipState,
        });
        if (rel) highlightedEdges.add(rel.id);
        continue;
      }

      const { title, opType } = roleTitleAndOp(tgtEnt);
      const isAsyncStep = Boolean(call.kind === 'ASYNC_DISPATCH' || call.isAsync);
      if (rel && call.kind === 'ASYNC_DISPATCH') {
        asyncEdges.add(rel.id);
      }
      const nextStep = pushStep({
        componentId: targetId,
        componentName: tgtEnt?.name || targetId,
        componentType: tgtEnt?.type,
        symbol: call.targetSymbol,
        operationType: call.kind === 'ASYNC_DISPATCH' ? 'ASYNC_OPERATION' : opType,
        title: call.kind === 'ASYNC_DISPATCH' ? 'Async Goroutine / Dispatch' : title,
        explanation: describePlainAction(tgtEnt, call.kind === 'ASYNC_DISPATCH' ? 'ASYNC_OPERATION' : opType, call.targetSymbol),
        sourceFile: nextHint?.filePath || hint.filePath,
        startLine: nextHint?.startLine || call.line,
        endLine: nextHint?.endLine || call.line,
        lineRange: nextHint?.lineRange || `${call.line}`,
        incomingRelationships: rel ? [rel.id] : [],
        outgoingRelationships: [],
        evidenceReferences: makeEvidence(rel?.sourceEvidence, hint.filePath, call.line, call.snippet, call.targetSymbol),
        confidence: call.confidence,
        resolutionStatus: call.resolutionStatus,
        relationshipState: call.relationshipState,
        isAsync: isAsyncStep,
      });

      if (nextHint) {
        traverseMethodHint(nextHint, nextStep.stepId, depth + 1);
      } else {
        // Check Feign client -> downstream HTTP targets, or Repository -> Database queries
        const tgtRole = String(tgtEnt?.metadata?.role || '').toLowerCase();
        if (tgtRole === 'feign_client') {
          const feignOut = model.relationships.filter(
            (r) => r.source === targetId && (r.type === 'CALLS' || r.type === 'CONNECTS_TO')
          );
          for (const fr of feignOut) {
            const fTarget = entityMap.get(fr.target);
            const fState = deriveRelState(fr);
            const { title: fTitle, opType: fOp } = roleTitleAndOp(fTarget, 'EXTERNAL_API_CALL');
            const fStep = pushStep({
              componentId: fr.target,
              componentName: fTarget?.name || fr.target,
              componentType: fTarget?.type,
              operationType: fOp,
              title: fTitle,
              explanation: describePlainAction(fTarget, fOp),
              sourceFile: fr.sourceEvidence?.file,
              startLine: fr.sourceEvidence?.line,
              endLine: fr.sourceEvidence?.lineEnd,
              lineRange: fr.sourceEvidence?.lineRange,
              incomingRelationships: [fr.id],
              outgoingRelationships: [],
              evidenceReferences: makeEvidence(fr.sourceEvidence),
              confidence: toConfidence(fr.confidence),
              resolutionStatus: fr.resolutionStatus || 'RESOLVED_EXTERNAL',
              relationshipState: fState,
            });
            if (fTarget?.type === 'External System') {
              branchSeq += 1;
              branches.push({
                branchId: `branch-${branchSeq}`,
                kind: 'EXTERNAL_CALL',
                label: `OpenFeign External Call: ${fTarget.name}`,
                sourceStepId: fStep.stepId,
                sourceFile: fr.sourceEvidence?.file,
                startLine: fr.sourceEvidence?.line,
                steps: [],
                isAsync: false,
                relationshipState: fState,
              });
            }
          }
        } else if (tgtRole === 'repository') {
          const dbRels = model.relationships.filter((r) => r.source === targetId && String(r.type).toUpperCase() === 'QUERIES');
          for (const dbRel of dbRels) {
            const dbEnt = entityMap.get(dbRel.target);
            const dbStep = pushStep({
              componentId: dbRel.target,
              componentName: dbEnt?.name || dbRel.target,
              componentType: dbEnt?.type || 'Database',
              operationType: 'DATABASE_QUERY',
              title: 'Database',
              explanation: describePlainAction(dbEnt, 'DATABASE_QUERY'),
              sourceFile: dbRel.sourceEvidence?.file,
              startLine: dbRel.sourceEvidence?.line,
              endLine: dbRel.sourceEvidence?.lineEnd,
              lineRange: dbRel.sourceEvidence?.lineRange,
              incomingRelationships: [dbRel.id],
              outgoingRelationships: [],
              evidenceReferences: makeEvidence(dbRel.sourceEvidence),
              confidence: toConfidence(dbRel.confidence),
              resolutionStatus: dbRel.resolutionStatus || 'RESOLVED_INTERNAL',
              relationshipState: deriveRelState(dbRel),
            });
            branchSeq += 1;
            branches.push({
              branchId: `branch-${branchSeq}`,
              kind: 'DATABASE_OP',
              label: `Database Query: ${dbEnt?.name || dbRel.target}`,
              sourceStepId: dbStep.stepId,
              sourceFile: dbRel.sourceEvidence?.file,
              startLine: dbRel.sourceEvidence?.line,
              steps: [],
              isAsync: false,
              relationshipState: deriveRelState(dbRel),
            });
          }
        } else if (tgtEnt && depth < 6) {
          // Follow component's direct runtime outgoing edges if target method wasn't resolved by name
          const directOut = model.relationships.filter(
            (r) =>
              r.source === targetId &&
              isRuntimeFlowRelationship(r, entityMap.get(r.target)) &&
              String(r.type).toUpperCase() !== 'USES'
          );
          if (directOut.length === 1 && !activeStack.has(`${directOut[0].target}::*`)) {
            const single = directOut[0];
            if (single.target === hint.entityId) {
              cycleDetected = true;
              branchSeq += 1;
              branches.push({
                branchId: `branch-${branchSeq}`,
                kind: 'CYCLE_GUARD',
                label: `Circular Dependency: ${targetId} → ${hint.entityId}`,
                sourceStepId: nextStep.stepId,
                sourceFile: single.sourceEvidence?.file,
                startLine: single.sourceEvidence?.line,
                steps: [],
                isAsync: false,
                relationshipState: deriveRelState(single),
              });
            }
          }
        }
      }
    }

    activeStack.delete(stackKey);
  };

  // Component-graph fallback traversal (when no method-level AST hints exist for the entry)
  const visitedGraphNodes = new Set<string>();
  const traverseGraphFallback = (currId: string, parentStepId: string, depth: number) => {
    if (depth > 8) return;
    visitedGraphNodes.add(currId);

    const outRels = model.relationships
      .filter((r) => r.source === currId && isRuntimeFlowRelationship(r, entityMap.get(r.target)))
      .sort((a, b) => {
        const lineA = a.contributingReferences?.[0]?.line ?? a.sourceEvidence?.line ?? Number.MAX_SAFE_INTEGER;
        const lineB = b.contributingReferences?.[0]?.line ?? b.sourceEvidence?.line ?? Number.MAX_SAFE_INTEGER;
        return lineA - lineB;
      });

    // Prefer concrete call/query/connect/publish edges over structural USES when an identical target has both
    const bestRelByTarget = new Map<string, ArchitectureRelationship>();
    const rankType = (t: string) =>
      t === 'CALLS' ? 1 : t === 'QUERIES' ? 2 : t === 'CONNECTS_TO' ? 3 : t === 'PUBLISHES' ? 4 : t === 'USES' ? 5 : 6;
    for (const r of outRels) {
      const prev = bestRelByTarget.get(r.target);
      if (!prev || rankType(String(r.type).toUpperCase()) < rankType(String(prev.type).toUpperCase())) {
        bestRelByTarget.set(r.target, r);
      }
    }

    for (const rel of bestRelByTarget.values()) {
      const tgtEnt = entityMap.get(rel.target);
      const rState = deriveRelState(rel);
      const rType = String(rel.type).toUpperCase();

      if (rState === 'UNRESOLVED') {
        hasUnresolvedBoundary = true;
        const unresStep = pushStep({
          componentId: rel.target,
          componentName: tgtEnt?.name || rel.target,
          componentType: tgtEnt?.type,
          symbol: rel.sourceEvidence?.symbol,
          operationType: 'UNRESOLVED_STEP',
          title: 'Unresolved Dependency',
          explanation: rel.sourceEvidence?.unresolvedReason || `Unresolved dependency to ${tgtEnt?.name || rel.target}.`,
          sourceFile: rel.sourceEvidence?.file,
          startLine: rel.sourceEvidence?.line,
          endLine: rel.sourceEvidence?.lineEnd,
          lineRange: rel.sourceEvidence?.lineRange,
          incomingRelationships: [rel.id],
          outgoingRelationships: [],
          evidenceReferences: makeEvidence(rel.sourceEvidence),
          confidence: 'LOW',
          resolutionStatus: rel.resolutionStatus || 'UNRESOLVED',
          relationshipState: 'UNRESOLVED',
          unresolvedReason: rel.sourceEvidence?.unresolvedReason,
        });
        unresolvedSteps.push({
          stepId: unresStep.stepId,
          afterStepId: parentStepId,
          componentId: currId,
          symbol: rel.sourceEvidence?.symbol || rel.target,
          reason: rel.sourceEvidence?.unresolvedReason || 'Unresolved dependency target',
          sourceFile: rel.sourceEvidence?.file,
          line: rel.sourceEvidence?.line,
        });
        continue;
      }

      if (visitedGraphNodes.has(rel.target)) {
        cycleDetected = true;
        highlightedEdges.add(rel.id);
        branchSeq += 1;
        branches.push({
          branchId: `branch-${branchSeq}`,
          kind: 'CYCLE_GUARD',
          label: `Circular Dependency Detected: ${entityMap.get(currId)?.name || currId} → ${tgtEnt?.name || rel.target}`,
          conditionOrTrigger: rel.protocol,
          sourceStepId: parentStepId,
          sourceFile: rel.sourceEvidence?.file,
          startLine: rel.sourceEvidence?.line,
          steps: [],
          isAsync: false,
          relationshipState: rState,
        });
        continue;
      }

      if (rType === 'PUBLISHES') {
        asyncEdges.add(rel.id);
        const pubStep = pushStep({
          componentId: rel.target,
          componentName: tgtEnt?.name || rel.target,
          componentType: tgtEnt?.type,
          symbol: rel.sourceEvidence?.symbol,
          operationType: 'EVENT_PUBLISH',
          title: 'Publish Event',
          explanation: describePlainAction(tgtEnt, 'EVENT_PUBLISH', rel.sourceEvidence?.symbol),
          sourceFile: rel.sourceEvidence?.file,
          startLine: rel.sourceEvidence?.line,
          endLine: rel.sourceEvidence?.lineEnd,
          lineRange: rel.sourceEvidence?.lineRange,
          incomingRelationships: [rel.id],
          outgoingRelationships: [],
          evidenceReferences: makeEvidence(rel.sourceEvidence),
          confidence: toConfidence(rel.confidence ?? rel.sourceEvidence?.confidence),
          resolutionStatus: rel.resolutionStatus || 'RESOLVED_INTERNAL',
          relationshipState: rState,
          isAsync: true,
        });
        traceAsyncSubscribers(rel.target, pubStep.stepId, rel.id);
        continue;
      }

      const { title, opType } = roleTitleAndOp(tgtEnt);
      const nextStep = pushStep({
        componentId: rel.target,
        componentName: tgtEnt?.name || rel.target,
        componentType: tgtEnt?.type,
        symbol: rel.sourceEvidence?.symbol,
        operationType: opType,
        title,
        explanation: describePlainAction(tgtEnt, opType, rel.sourceEvidence?.symbol),
        sourceFile: rel.sourceEvidence?.file,
        startLine: rel.sourceEvidence?.line,
        endLine: rel.sourceEvidence?.lineEnd,
        lineRange: rel.sourceEvidence?.lineRange,
        incomingRelationships: [rel.id],
        outgoingRelationships: [],
        evidenceReferences: makeEvidence(rel.sourceEvidence),
        confidence: toConfidence(rel.confidence ?? rel.sourceEvidence?.confidence),
        resolutionStatus: rel.resolutionStatus || 'RESOLVED_INTERNAL',
        relationshipState: rState === 'CONFIRMED' && rel.sourceEvidence?.line ? 'CONFIRMED' : 'INFERRED',
      });

      if (opType === 'EXTERNAL_API_CALL') {
        branchSeq += 1;
        branches.push({
          branchId: `branch-${branchSeq}`,
          kind: 'EXTERNAL_CALL',
          label: `External Integration: ${tgtEnt?.name || rel.target}`,
          sourceStepId: nextStep.stepId,
          sourceFile: rel.sourceEvidence?.file,
          startLine: rel.sourceEvidence?.line,
          steps: [],
          isAsync: false,
          relationshipState: nextStep.relationshipState,
        });
      } else if (opType === 'DATABASE_QUERY') {
        branchSeq += 1;
        branches.push({
          branchId: `branch-${branchSeq}`,
          kind: 'DATABASE_OP',
          label: `Database Query: ${tgtEnt?.name || rel.target}`,
          sourceStepId: nextStep.stepId,
          sourceFile: rel.sourceEvidence?.file,
          startLine: rel.sourceEvidence?.line,
          steps: [],
          isAsync: false,
          relationshipState: nextStep.relationshipState,
        });
      }

      if (tgtEnt && tgtEnt.type !== 'Database' && tgtEnt.type !== 'External System') {
        traverseGraphFallback(rel.target, nextStep.stepId, depth + 1);
      }
    }
  };

  // --- ENTRY RESOLUTION ---
  let httpMethod: string | undefined;
  let route: string | undefined;
  let handlerSymbol: string | undefined;
  let entryHint: ExecutionFlowMethodHint | undefined;

  if (targetEntity?.type === 'API') {
    const exposeRel = model.relationships.find((r) => r.target === targetEntity.id && r.type === 'EXPOSES');
    entryHint =
      hintsByApiId.get(targetEntity.id) ||
      (exposeRel?.sourceEvidence?.symbol
        ? hintByEntityAndSymbol.get(`${exposeRel.source}::${exposeRel.sourceEvidence.symbol.split('.').pop()}`)
        : undefined);
    httpMethod = entryHint?.httpMethod || targetEntity.metadata?.httpMethod || targetEntity.metadata?.method || targetEntity.name.split(' ')[0];
    route = entryHint?.route || targetEntity.metadata?.endpoint || targetEntity.name.split(' ').slice(1).join(' ');
    handlerSymbol = entryHint?.symbol || exposeRel?.sourceEvidence?.symbol;

    pushStep({
      componentId: targetEntity.id,
      componentName: targetEntity.name,
      componentType: 'API',
      symbol: handlerSymbol,
      operationType: 'HTTP_ENTRY',
      title: 'Request received',
      explanation: `The application receives ${httpMethod ? `${httpMethod} ${route}` : targetEntity.name}.`,
      sourceFile: targetEntity.sourceEvidence?.file || exposeRel?.sourceEvidence?.file,
      startLine: targetEntity.sourceEvidence?.line || exposeRel?.sourceEvidence?.line,
      endLine: targetEntity.sourceEvidence?.lineEnd || exposeRel?.sourceEvidence?.lineEnd,
      lineRange: targetEntity.sourceEvidence?.lineRange || exposeRel?.sourceEvidence?.lineRange,
      incomingRelationships: [],
      outgoingRelationships: exposeRel ? [exposeRel.id] : [],
      evidenceReferences: makeEvidence(targetEntity.sourceEvidence || exposeRel?.sourceEvidence),
      confidence: toConfidence(exposeRel?.confidence ?? targetEntity.sourceEvidence?.confidence),
      resolutionStatus: 'RESOLVED_INTERNAL',
      relationshipState: exposeRel ? deriveRelState(exposeRel) : 'CONFIRMED',
    });

    const controllerId = exposeRel?.source || entryHint?.entityId;
    if (controllerId) {
      const ctrlEnt = entityMap.get(controllerId);
      const { title, opType } = roleTitleAndOp(ctrlEnt, 'CONTROLLER_HANDLER');
      const ctrlStep = pushStep({
        componentId: controllerId,
        componentName: ctrlEnt?.name || controllerId,
        componentType: ctrlEnt?.type,
        symbol: handlerSymbol,
        operationType: opType,
        title,
        explanation: describePlainAction(ctrlEnt, opType, handlerSymbol),
        sourceFile: entryHint?.filePath || exposeRel?.sourceEvidence?.file || ctrlEnt?.sourceEvidence?.file,
        startLine: entryHint?.startLine || exposeRel?.sourceEvidence?.line,
        endLine: entryHint?.endLine || exposeRel?.sourceEvidence?.lineEnd,
        lineRange: entryHint?.lineRange || exposeRel?.sourceEvidence?.lineRange,
        incomingRelationships: exposeRel ? [exposeRel.id] : [],
        outgoingRelationships: [],
        evidenceReferences: makeEvidence(exposeRel?.sourceEvidence || ctrlEnt?.sourceEvidence),
        confidence: toConfidence(exposeRel?.confidence),
        resolutionStatus: 'RESOLVED_INTERNAL',
        relationshipState: exposeRel ? deriveRelState(exposeRel) : 'CONFIRMED',
      });

      if (entryHint) {
        traverseMethodHint(entryHint, ctrlStep.stepId, 0);
      } else {
        traverseGraphFallback(controllerId, ctrlStep.stepId, 0);
      }
    }
  } else {
    const startId = targetEntity?.id || entryPointId;
    const entityHints = hintsByEntityId.get(startId) || [];
    entryHint =
      entityHints.find((h) => Boolean(h.exposedApiId)) ||
      entityHints.find((h) => h.calls.length > 0) ||
      entityHints[0];

    if (entryHint?.httpMethod && entryHint?.route) {
      httpMethod = entryHint.httpMethod;
      route = entryHint.route;
    }
    handlerSymbol = entryHint?.symbol;

    const { title, opType } = roleTitleAndOp(targetEntity);
    const rootStep = pushStep({
      componentId: startId,
      componentName: targetEntity?.name || startId,
      componentType: targetEntity?.type,
      symbol: handlerSymbol,
      operationType: opType,
      title,
      explanation: describePlainAction(targetEntity, opType, handlerSymbol),
      sourceFile: entryHint?.filePath || targetEntity?.sourceEvidence?.file,
      startLine: entryHint?.startLine || targetEntity?.sourceEvidence?.line,
      endLine: entryHint?.endLine || targetEntity?.sourceEvidence?.lineEnd,
      lineRange: entryHint?.lineRange || targetEntity?.sourceEvidence?.lineRange,
      incomingRelationships: [],
      outgoingRelationships: [],
      evidenceReferences: makeEvidence(targetEntity?.sourceEvidence, entryHint?.filePath, entryHint?.startLine),
      confidence: targetEntity ? 'HIGH' : 'LOW',
      resolutionStatus: targetEntity ? 'RESOLVED_INTERNAL' : 'UNRESOLVED',
      relationshipState: entryHint ? 'CONFIRMED' : targetEntity ? 'INFERRED' : 'UNRESOLVED',
    });

    if (entryHint) {
      traverseMethodHint(entryHint, rootStep.stepId, 0);
    } else {
      traverseGraphFallback(startId, rootStep.stepId, 0);
    }
  }

  // Response Mapping / Final Response step (STRICTLY evidence-backed; never invented!)
  let finalResponseSummary: string | undefined;
  if (entryHint && entryHint.returns.length > 0) {
    const primaryRet = entryHint.returns.find((r) => !r.isErrorReturn) || entryHint.returns[entryHint.returns.length - 1];
    const retTypeLabel = entryHint.returnType && entryHint.returnType !== 'void' ? ` (${entryHint.returnType})` : '';
    finalResponseSummary = `Returns \`${primaryRet.expression}\`${retTypeLabel} at ${entryHint.filePath}:${primaryRet.line}.`;
    const ownerEnt = entityMap.get(entryHint.entityId);
    pushStep({
      componentId: entryHint.entityId,
      componentName: ownerEnt?.name || entryHint.entityId,
      componentType: ownerEnt?.type,
      symbol: entryHint.symbol,
      operationType: 'FINAL_RESPONSE',
      title: 'Response',
      explanation: `The result (${primaryRet.expression}) is mapped to the response object${retTypeLabel} and returned.`,
      sourceFile: entryHint.filePath,
      startLine: primaryRet.line,
      endLine: primaryRet.line,
      lineRange: `${primaryRet.line}`,
      incomingRelationships: [],
      outgoingRelationships: [],
      evidenceReferences: makeEvidence(undefined, entryHint.filePath, primaryRet.line, primaryRet.snippet, entryHint.symbol),
      confidence: 'HIGH',
      resolutionStatus: 'RESOLVED_INTERNAL',
      relationshipState: 'CONFIRMED',
    });
  } else if (entryHint?.returnType && entryHint.returnType !== 'void') {
    finalResponseSummary = `Method signature returns \`${entryHint.returnType}\` (inferred from declaration; explicit return statement not isolated).`;
    const ownerEnt = entityMap.get(entryHint.entityId);
    pushStep({
      componentId: entryHint.entityId,
      componentName: ownerEnt?.name || entryHint.entityId,
      componentType: ownerEnt?.type,
      symbol: entryHint.symbol,
      operationType: 'FINAL_RESPONSE',
      title: 'Response (Inferred)',
      explanation: `Declared return type \`${entryHint.returnType}\` indicates a response is returned, though no explicit return line was matched.`,
      sourceFile: entryHint.filePath,
      startLine: entryHint.startLine,
      endLine: entryHint.endLine,
      lineRange: entryHint.lineRange,
      incomingRelationships: [],
      outgoingRelationships: [],
      evidenceReferences: makeEvidence(undefined, entryHint.filePath, entryHint.endLine, undefined, entryHint.symbol),
      confidence: 'MEDIUM',
      resolutionStatus: 'RESOLVED_INTERNAL',
      relationshipState: 'INFERRED',
    });
  }

  // Link outgoingRelationships on consecutive steps cleanly
  for (let i = 0; i < steps.length - 1; i++) {
    const curr = steps[i];
    const next = steps[i + 1];
    for (const rId of next.incomingRelationships) {
      if (!curr.outgoingRelationships.includes(rId)) {
        curr.outgoingRelationships.push(rId);
      }
    }
  }

  // Include file/entity-level unresolved symbols if applicable when no method call captured them
  const seenUnres = new Set(unresolvedSteps.map((u) => `${u.symbol}@${u.line || 0}`));
  const relevantFiles = new Set(steps.map((s) => s.sourceFile).filter(Boolean));
  if (steps.some((s) => s.relationshipState === 'UNRESOLVED')) {
    hasUnresolvedBoundary = true;
  }
  for (const b of branches) {
    for (const bs of b.steps) {
      if (bs.sourceFile) relevantFiles.add(bs.sourceFile);
    }
  }
  void seenUnres;

  const confirmedCount = steps.filter((s) => s.relationshipState === 'CONFIRMED').length;
  const inferredCount = steps.filter((s) => s.relationshipState === 'INFERRED').length;
  const unresolvedCount = steps.filter((s) => s.relationshipState === 'UNRESOLVED').length;
  const groundedSteps = steps.filter((s) => s.evidenceReferences.length > 0 && Boolean(s.sourceFile)).length;
  const evidenceCoverage = steps.length > 0 ? Math.round((groundedSteps / steps.length) * 100) : 0;

  let completionStatus: ExecutionPath['completionStatus'] = 'COMPLETE';
  if (hasUnresolvedBoundary) completionStatus = 'UNRESOLVED_BOUNDARIES';
  else if (cycleDetected) completionStatus = 'CYCLE_BOUNDED';
  else if (steps.length <= 1 && inferredCount > 0) completionStatus = 'PARTIAL';

  return {
    pathId: `flow-${entryPointId}`,
    entryPointId,
    entryPointName: targetEntity?.name || entryPointId,
    entryPointType: targetEntity?.type || 'Service',
    httpMethod,
    route,
    handlerSymbol,
    analysisType: 'STATIC_CALL_FLOW',
    analysisDisclaimer: STATIC_FLOW_DISCLAIMER,
    completionStatus,
    steps,
    branches,
    unresolvedSteps,
    evidenceCoverage,
    confirmedCount,
    inferredCount,
    unresolvedCount,
    highlightedNodeIds: Array.from(highlightedNodes),
    highlightedEdgeIds: Array.from(highlightedEdges),
    asyncEdgeIds: Array.from(asyncEdges),
    finalResponseSummary,
  };
}

export function reconstructAllExecutionPaths(model: ArchitectureModel): ExecutionPath[] {
  const entries = listExecutionEntryPoints(model);
  return entries.map((e) => traceExecutionPath(model, e.entryPointId));
}
