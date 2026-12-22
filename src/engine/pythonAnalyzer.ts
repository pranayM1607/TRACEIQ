import type {
  ArchitectureEntity,
  ArchitectureRelationship,
  EntityType,
  RelationshipType,
  SourceEvidence,
  EvidenceConfidence,
  SymbolResolutionStatus,
  ExternalDependencyItem,
  ExecutionFlowMethodHint,
} from '../types/architecture';
import {
  sanitizeId,
  canonicalApiEndpointId,
  appendEntityEvidence,
} from './entityIdentity';
import { ensureEntityClassification } from './componentClassifier';
import { extractPythonControlFlowHints } from './executionFlowEngine';

// ============================================================================
// 1. DATA STRUCTURES & INTERFACES FOR PYTHON STATIC ANALYSIS
// ============================================================================

export interface PythonImportItem {
  name: string;
  alias?: string;
}

export interface PythonImportDecl {
  rawStatement: string;
  module: string;
  items: PythonImportItem[];
  isFromImport: boolean;
  level: number; // 0 = absolute, 1 = ., 2 = .., etc.
  line: number;
}

export interface PythonFunctionDecl {
  name: string;
  decorators: string[];
  parameters: string[];
  startLine: number;
  endLine: number;
  lineRange: string;
  snippet: string;
  isAsync: boolean;
}

export interface PythonClassDecl {
  name: string;
  superClasses: string[];
  decorators: string[];
  startLine: number;
  endLine: number;
  lineRange: string;
  snippet: string;
  methods: PythonFunctionDecl[];
  fields: string[];
  tableName?: string; // SQLAlchemy __tablename__
}

export interface CeleryTaskDecl {
  functionName: string;
  taskName: string;
  hasExplicitName: boolean;
  decoratorKind: 'app.task' | 'shared_task';
  appVar?: string;
  bind: boolean;
  queue?: string;
  hasDynamicQueue?: boolean;
  filePath: string;
  line: number;
  endLine: number;
  snippet: string;
}

export interface CeleryRouteRule {
  pattern: string;
  queue?: string;
  hasDynamicQueue?: boolean;
  line: number;
}

export interface CeleryRouteConfig {
  kind: 'ordered' | 'dict';
  rules: CeleryRouteRule[];
  filePath: string;
  line: number;
}

export interface CeleryAppDecl {
  appVar: string;
  appName?: string;
  brokerUrl?: string;
  brokerConfigStatus: 'STATIC' | 'DYNAMIC_OR_ENV' | 'MISSING';
  includeModules: string[];
  autodiscoverPackages: string[];
  importsModules: string[];
  defaultQueue?: string;
  defaultQueueDynamic?: boolean;
  routeConfigs: CeleryRouteConfig[];
  hasDynamicRouter?: boolean;
  hasDynamicDiscovery?: boolean;
  declaredQueues: string[];
  filePath: string;
  line: number;
  snippet: string;
}

export interface CeleryDispatchSite {
  kind: 'delay' | 'apply_async' | 'send_task';
  taskRef: string;
  appVar?: string;
  receiverPath?: string;
  explicitQueue?: string;
  hasDynamicQueue?: boolean;
  hasDynamicTaskName?: boolean;
  line: number;
  endLine: number;
  snippet: string;
}

export interface CeleryWorkerConfigSite {
  workerId: string;
  workerName: string;
  appSpec?: string;
  queues: string[];
  hasExplicitQueuesFlag: boolean;
  hasDynamicQueues?: boolean;
  composeServiceId?: string;
  envDefaultQueue?: string;
  envDefaultQueueDynamic?: boolean;
  envBrokerUrl?: string;
  envBrokerDynamic?: boolean;
  filePath: string;
  line: number;
  snippet: string;
  extractionMethod: string;
}

export interface CeleryRegistrationRecord {
  appVar: string;
  appName?: string;
  filePath: string;
  includeModules: string[];
  autodiscoverPackages: string[];
  importsModules: string[];
  registeredTaskNames: string[];
  brokerConfigStatus: 'STATIC' | 'DYNAMIC_OR_ENV' | 'MISSING';
  brokerUrl?: string;
}

export interface ParsedPythonFile {
  filePath: string;
  moduleName: string;
  imports: PythonImportDecl[];
  classes: PythonClassDecl[];
  functions: PythonFunctionDecl[];
  callSites: Array<{ target: string; method?: string; line: number; snippet: string; isDelay?: boolean; callType?: 'delay' | 'apply_async' | 'send_task' }>;
  endpoints: Array<{ verb: string; path: string; handlerName: string; line: number; snippet: string }>;
  unresolvedDynamicImports: Array<{ line: number; snippet: string; reason: string }>;
  celeryApps: CeleryAppDecl[];
  celeryTasks: CeleryTaskDecl[];
  celeryDispatches: CeleryDispatchSite[];
  celeryStandaloneConfigs: {
    brokerUrl?: string;
    brokerConfigStatus?: 'STATIC' | 'DYNAMIC_OR_ENV';
    defaultQueue?: string;
    defaultQueueDynamic?: boolean;
    routeConfigs: CeleryRouteConfig[];
    hasDynamicRouter?: boolean;
    importsModules: string[];
    declaredQueues: string[];
    configObjects: string[];
    hasDynamicConfigObject?: boolean;
  };
  celeryConfigObjects: Array<{ appVar: string; moduleName?: string; isDynamic?: boolean; line: number }>;
  celeryWorkerMains: Array<{
    argsText: string;
    hasDynamicArgs?: boolean;
    appVar?: string;
    line: number;
    snippet: string;
  }>;
}

export interface PythonAnalysisOutput {
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  externalDependencies: ExternalDependencyItem[];
  unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }>;
  celeryRegistrations?: CeleryRegistrationRecord[];
  executionHints?: ExecutionFlowMethodHint[];
}

// ============================================================================
// 2. STANDARD LIBRARY & EXTERNAL PACKAGE REGISTRIES
// ============================================================================

export const PYTHON_STDLIB = new Set([
  'abc', 'aifc', 'argparse', 'array', 'ast', 'asynchat', 'asyncio', 'asyncore',
  'atexit', 'audioop', 'base64', 'bdb', 'binascii', 'binhex', 'bisect', 'builtins',
  'bz2', 'calendar', 'cgi', 'cgitb', 'chunk', 'cmath', 'cmd', 'code', 'codecs',
  'codeop', 'collections', 'colorsys', 'compileall', 'concurrent', 'configparser',
  'contextlib', 'contextvars', 'copy', 'copyreg', 'cProfile', 'crypt', 'csv',
  'ctypes', 'curses', 'dataclasses', 'datetime', 'dbm', 'decimal', 'difflib',
  'dis', 'distutils', 'doctest', 'email', 'encodings', 'enum', 'errno', 'faulthandler',
  'fcntl', 'filecmp', 'fileinput', 'fnmatch', 'fractions', 'ftplib', 'functools',
  'gc', 'getopt', 'getpass', 'gettext', 'glob', 'graphlib', 'grp', 'gzip',
  'hashlib', 'heapq', 'hmac', 'html', 'http', 'imaplib', 'imghdr', 'imp',
  'importlib', 'inspect', 'io', 'ipaddress', 'itertools', 'json', 'keyword',
  'linecache', 'locale', 'logging', 'lzma', 'mailbox', 'mailcap', 'marshal',
  'math', 'mimetypes', 'mmap', 'modulefinder', 'msilib', 'msvcrt', 'multiprocessing',
  'netrc', 'nis', 'nntplib', 'numbers', 'operator', 'optparse', 'os', 'ossaudiodev',
  'parser', 'pathlib', 'pdb', 'pickle', 'pickletools', 'pipes', 'pkgutil', 'platform',
  'plistlib', 'poplib', 'posix', 'posixpath', 'pprint', 'profile', 'pstats', 'pty',
  'pwd', 'py_compile', 'pyclbr', 'pydoc', 'queue', 'quopri', 'random', 're',
  'readline', 'reprlib', 'resource', 'rlcompleter', 'runpy', 'sched', 'secrets',
  'select', 'selectors', 'shelve', 'shlex', 'shutil', 'signal', 'site', 'smtpd',
  'smtplib', 'sndhdr', 'socket', 'socketserver', 'spwd', 'sqlite3', 'ssl', 'stat',
  'statistics', 'string', 'stringprep', 'struct', 'subprocess', 'sunau', 'symbol',
  'symtable', 'sys', 'sysconfig', 'syslog', 'tabnanny', 'tarfile', 'telnetlib',
  'tempfile', 'termios', 'test', 'textwrap', 'threading', 'time', 'timeit', 'tkinter',
  'token', 'tokenize', 'trace', 'traceback', 'tracemalloc', 'tty', 'turtle', 'turtledemo',
  'types', 'typing', 'unicodedata', 'unittest', 'urllib', 'uu', 'uuid', 'venv',
  'warnings', 'wave', 'weakref', 'webbrowser', 'winreg', 'winsound', 'wsgiref',
  'xdrlib', 'xml', 'xmlrpc', 'zipapp', 'zipfile', 'zipimport', 'zlib', '_thread'
]);

function formatComponentName(name: string): string {
  return name
    .replace(/[-_.]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

// ============================================================================
// 3. PYTHON SOURCE PARSER (MULTI-LINE IMPORTS, CLASSES, FUNCTIONS, CALLS)
// ============================================================================

/**
 * Normalizes multi-line Python imports (e.g. from x import (a, b))
 * into single logical import lines with line mappings.
 */
export function normalizePythonLines(content: string): Array<{ line: string; originalLineNum: number }> {
  const rawLines = content.split('\n');
  const normalized: Array<{ line: string; originalLineNum: number }> = [];

  let i = 0;
  while (i < rawLines.length) {
    let currentLine = rawLines[i];
    const originalLineNum = i + 1;
    const trimmed = currentLine.trim();

    // Check for multi-line parenthesized import: from foo import (
    if ((trimmed.startsWith('from ') || trimmed.startsWith('import ')) && trimmed.includes('(') && !trimmed.includes(')')) {
      let combined = currentLine;
      let j = i + 1;
      while (j < rawLines.length) {
        combined += ' ' + rawLines[j].trim();
        if (rawLines[j].includes(')')) {
          break;
        }
        j++;
      }
      normalized.push({ line: combined.replace(/[()]/g, ''), originalLineNum });
      i = j + 1;
      continue;
    }

    // Check for line continuation with backslash \
    if (trimmed.endsWith('\\')) {
      let combined = currentLine.slice(0, currentLine.lastIndexOf('\\'));
      let j = i + 1;
      while (j < rawLines.length) {
        const nextTrimmed = rawLines[j].trim();
        if (nextTrimmed.endsWith('\\')) {
          combined += ' ' + nextTrimmed.slice(0, nextTrimmed.lastIndexOf('\\'));
          j++;
        } else {
          combined += ' ' + nextTrimmed;
          break;
        }
      }
      normalized.push({ line: combined, originalLineNum });
      i = j + 1;
      continue;
    }

    normalized.push({ line: currentLine, originalLineNum });
    i++;
  }

  return normalized;
}

function stripPythonComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
    } else if (!inSingle && ch === '"') {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble && ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * Masks triple-quoted strings and docstrings with spaces while preserving line
 * breaks and character offsets so non-executable examples never emit edges.
 */
function stripTripleQuotedPythonContent(content: string): string {
  const out: string[] = [];
  let inTriple: '"""' | "'''" | null = null;
  let inSingle = false;
  let inDouble = false;
  let inComment = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inComment) {
      out.push(ch);
      if (ch === '\n') inComment = false;
      continue;
    }
    if (inTriple) {
      if (ch === '\\' && i + 1 < content.length) {
        out.push(' ');
        i++;
        out.push(content[i] === '\n' ? '\n' : ' ');
        continue;
      }
      if (content.startsWith(inTriple, i)) {
        out.push(inTriple);
        i += 2;
        inTriple = null;
        continue;
      }
      out.push(ch === '\n' ? '\n' : ' ');
      continue;
    }
    if (inSingle || inDouble) {
      out.push(ch);
      if (ch === '\\' && i + 1 < content.length) {
        i++;
        out.push(content[i]);
        continue;
      }
      if (ch === '\n') {
        inSingle = false;
        inDouble = false;
      } else if (inSingle && ch === "'") {
        inSingle = false;
      } else if (inDouble && ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === '#') {
      inComment = true;
      out.push(ch);
      continue;
    }
    if (content.startsWith('"""', i)) {
      inTriple = '"""';
      out.push('"""');
      i += 2;
      continue;
    }
    if (content.startsWith("'''", i)) {
      inTriple = "'''";
      out.push("'''");
      i += 2;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    out.push(ch);
  }
  return out.join('');
}

/**
 * Masks single-line string literal contents with spaces of identical length so
 * regex matching targets executable code without shifting argument indices.
 */
function maskInlinePythonStringLiterals(line: string): string {
  const out: string[] = [];
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if ((inSingle || inDouble) && ch === '\\' && i + 1 < line.length) {
      out.push(' ', ' ');
      i++;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      out.push(ch);
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      out.push(ch);
      continue;
    }
    out.push(inSingle || inDouble ? ' ' : ch);
  }
  return out.join('');
}

/**
 * Scans a stripped Python logical line (with triple-quoted blocks and comments
 * already removed) and extracts every dotted call expression outside string
 * literals in left-to-right token order.
 */
function scanPythonLineCalls(noComment: string): {
  dispatches: Array<{ receiverPath: string; method: 'delay' | 'apply_async' | 'send_task'; openPos: number }>;
  standardCalls: Array<{ target: string; method: string; openPos: number }>;
} {
  const dispatches: Array<{ receiverPath: string; method: 'delay' | 'apply_async' | 'send_task'; openPos: number }> = [];
  const standardCalls: Array<{ target: string; method: string; openPos: number }> = [];
  const n = noComment.length;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < n; i++) {
    const ch = noComment[i];
    if ((inSingle || inDouble) && ch === '\\') {
      i++;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle || inDouble) continue;

    const prev = i > 0 ? noComment[i - 1] : '';
    if (/[a-zA-Z_]/.test(ch) && !/[a-zA-Z0-9_.]/.test(prev)) {
      let end = i;
      const segments: string[] = [];
      while (end < n) {
        const segMatch = noComment.slice(end).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
        if (!segMatch) break;
        segments.push(segMatch[0]);
        end += segMatch[0].length;
        if (end < n && noComment[end] === '.') {
          end++;
          continue;
        }
        break;
      }

      let wsEnd = end;
      while (wsEnd < n && (noComment[wsEnd] === ' ' || noComment[wsEnd] === '\t')) {
        wsEnd++;
      }

      if (segments.length >= 2 && wsEnd < n && noComment[wsEnd] === '(' && noComment[end - 1] !== '.') {
        const method = segments[segments.length - 1];
        const receiverPath = segments.slice(0, -1).join('.');
        if (method === 'delay' || method === 'apply_async' || method === 'send_task') {
          dispatches.push({ receiverPath, method, openPos: wsEnd });
        } else {
          const directTarget = segments[segments.length - 2];
          standardCalls.push({ target: directTarget, method, openPos: wsEnd });
        }
      }

      i = Math.max(i, end - 1);
    }
  }

  return { dispatches, standardCalls };
}

function collectBalancedPythonSpan(
  normLines: Array<{ line: string; originalLineNum: number }>,
  startIdx: number,
  openPosInLine: number,
  maxLookaheadLines = 30
): { text: string; endIdx: number; endLineNum: number } | null {
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let inSingle = false;
  let inDouble = false;
  let started = false;
  const chunks: string[] = [];

  const limit = Math.min(normLines.length, startIdx + maxLookaheadLines);
  for (let li = startIdx; li < limit; li++) {
    const raw = stripPythonComment(normLines[li].line);
    const segment = li === startIdx ? raw.slice(openPosInLine) : raw;
    chunks.push(segment.trim());

    for (let i = 0; i < segment.length; i++) {
      const ch = segment[i];
      if ((inSingle || inDouble) && ch === '\\') {
        i++;
        continue;
      }
      if (!inDouble && ch === "'") {
        inSingle = !inSingle;
        continue;
      }
      if (!inSingle && ch === '"') {
        inDouble = !inDouble;
        continue;
      }
      if (inSingle || inDouble) continue;

      if (ch === '(') {
        parenDepth++;
        started = true;
      } else if (ch === ')') {
        parenDepth--;
      } else if (ch === '[') {
        bracketDepth++;
        started = true;
      } else if (ch === ']') {
        bracketDepth--;
      } else if (ch === '{') {
        braceDepth++;
        started = true;
      } else if (ch === '}') {
        braceDepth--;
      }

      if (started && parenDepth <= 0 && bracketDepth <= 0 && braceDepth <= 0) {
        const joined = chunks.join(' ');
        // Trim any trailing characters on the closing line after the closing bracket
        const fullPrefixLen = chunks.slice(0, -1).reduce((s, c) => s + c.length + 1, 0);
        const trimmedSeg = segment.trimStart();
        const leadingTrimmed = segment.length - trimmedSeg.length;
        const cutPos = Math.max(0, fullPrefixLen + Math.max(0, i - leadingTrimmed) + 1);
        return {
          text: joined.slice(0, cutPos),
          endIdx: li,
          endLineNum: normLines[li].originalLineNum,
        };
      }
    }
  }
  return null;
}

function splitTopLevelPythonItems(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const items: string[] = [];
  let cur = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if ((inSingle || inDouble) && ch === '\\') {
      cur += ch;
      if (i + 1 < trimmed.length) {
        i++;
        cur += trimmed[i];
      }
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      cur += ch;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      cur += ch;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === '[') bracketDepth++;
      else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === ',' && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
        if (cur.trim()) items.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}

function extractStaticPythonString(expr: string): string | null {
  const t = expr.trim();
  const m = t.match(/^(?:[rRuUbB])?(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")$/);
  if (!m) return null;
  if (/^[fF]/.test(t)) return null;
  return m[1] !== undefined ? m[1] : m[2] ?? null;
}

function extractStaticPythonStringList(expr: string): { items: string[]; isDynamic: boolean } {
  const t = expr.trim();
  if (!((t.startsWith('[') && t.endsWith(']')) || (t.startsWith('(') && t.endsWith(')')))) {
    return { items: [], isDynamic: true };
  }
  const inner = t.slice(1, -1).trim();
  if (!inner) return { items: [], isDynamic: false };
  const parts = splitTopLevelPythonItems(inner);
  const items: string[] = [];
  let isDynamic = false;
  for (const part of parts) {
    const str = extractStaticPythonString(part);
    if (str !== null) {
      items.push(str);
    } else {
      isDynamic = true;
    }
  }
  return { items, isDynamic };
}

function parsePythonKwargs(argsList: string[]): { positional: string[]; kwargs: Map<string, string> } {
  const positional: string[] = [];
  const kwargs = new Map<string, string>();
  for (const item of argsList) {
    const eqMatch = item.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\s\S]+)$/);
    if (eqMatch) {
      kwargs.set(eqMatch[1], eqMatch[2].trim());
    } else {
      positional.push(item);
    }
  }
  return { positional, kwargs };
}

function parseCeleryRouteTarget(targetExpr: string): { queue?: string; hasDynamicQueue?: boolean } {
  const t = targetExpr.trim();
  const str = extractStaticPythonString(t);
  if (str !== null) {
    return { queue: str };
  }
  if (t.startsWith('{') && t.endsWith('}')) {
    const entries = splitTopLevelPythonItems(t.slice(1, -1));
    for (const entry of entries) {
      const colonIdx = entry.indexOf(':');
      if (colonIdx === -1) continue;
      const key = extractStaticPythonString(entry.slice(0, colonIdx));
      if (key === 'queue') {
        const valExpr = entry.slice(colonIdx + 1).trim();
        const qVal = extractStaticPythonString(valExpr);
        if (qVal !== null) return { queue: qVal };
        return { hasDynamicQueue: true };
      }
    }
    return {};
  }
  return { hasDynamicQueue: true };
}

function parseCeleryTaskRoutesExpr(
  rhsExpr: string,
  filePath: string,
  line: number
): { config?: CeleryRouteConfig; isDynamic: boolean } {
  let t = rhsExpr.trim();
  // Unwrap outer single-element tuple syntax: ([('a', {'queue': 'q'})],) -> [('a', {'queue': 'q'})]
  if (t.startsWith('(') && t.endsWith(')')) {
    const inner = t.slice(1, -1).trim();
    const top = splitTopLevelPythonItems(inner);
    if (top.length === 1 && (top[0].startsWith('[') || top[0].startsWith('('))) {
      t = top[0];
    }
  }

  if (t.startsWith('{') && t.endsWith('}')) {
    const rules: CeleryRouteRule[] = [];
    let hasDynamic = false;
    const entries = splitTopLevelPythonItems(t.slice(1, -1));
    for (const entry of entries) {
      const colonIdx = entry.indexOf(':');
      if (colonIdx === -1) {
        hasDynamic = true;
        continue;
      }
      const pat = extractStaticPythonString(entry.slice(0, colonIdx));
      if (pat === null) {
        hasDynamic = true;
        continue;
      }
      const targetInfo = parseCeleryRouteTarget(entry.slice(colonIdx + 1));
      if (targetInfo.queue || targetInfo.hasDynamicQueue) {
        rules.push({ pattern: pat, ...targetInfo, line });
      }
    }
    return { config: { kind: 'dict', rules, filePath, line }, isDynamic: hasDynamic };
  }

  if ((t.startsWith('[') && t.endsWith(']')) || (t.startsWith('(') && t.endsWith(')'))) {
    const rules: CeleryRouteRule[] = [];
    let hasDynamic = false;
    const seqItems = splitTopLevelPythonItems(t.slice(1, -1));
    for (const item of seqItems) {
      const s = item.trim();
      if (s.startsWith('(') && s.endsWith(')')) {
        const pair = splitTopLevelPythonItems(s.slice(1, -1));
        if (pair.length >= 2) {
          const pat = extractStaticPythonString(pair[0]);
          if (pat !== null) {
            const targetInfo = parseCeleryRouteTarget(pair[1]);
            rules.push({ pattern: pat, ...targetInfo, line });
          } else {
            hasDynamic = true;
          }
        } else {
          hasDynamic = true;
        }
      } else if (s.startsWith('{') && s.endsWith('}')) {
        const dictEntries = splitTopLevelPythonItems(s.slice(1, -1));
        for (const entry of dictEntries) {
          const colonIdx = entry.indexOf(':');
          if (colonIdx === -1) {
            hasDynamic = true;
            continue;
          }
          const pat = extractStaticPythonString(entry.slice(0, colonIdx));
          if (pat === null) {
            hasDynamic = true;
            continue;
          }
          const targetInfo = parseCeleryRouteTarget(entry.slice(colonIdx + 1));
          rules.push({ pattern: pat, ...targetInfo, line });
        }
      } else {
        hasDynamic = true;
      }
    }
    return { config: { kind: 'ordered', rules, filePath, line }, isDynamic: hasDynamic };
  }

  return { isDynamic: true };
}

function matchCeleryRoutePattern(pattern: string, candidates: string[]): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  const regex = new RegExp(`^${escaped}$`);
  return candidates.some((c) => regex.test(c));
}

/**
 * Parses Python source content into structured representations.
 */
export function parsePythonSource(filePath: string, content: string): ParsedPythonFile {
  const sanitizedContent = stripTripleQuotedPythonContent(content);
  const normLines = normalizePythonLines(sanitizedContent);
  const imports: PythonImportDecl[] = [];
  const classes: PythonClassDecl[] = [];
  const functions: PythonFunctionDecl[] = [];
  const callSites: ParsedPythonFile['callSites'] = [];
  const endpoints: Array<{ verb: string; path: string; handlerName: string; line: number; snippet: string }> = [];
  const unresolvedDynamicImports: Array<{ line: number; snippet: string; reason: string }> = [];
  const celeryApps: CeleryAppDecl[] = [];
  const celeryTasks: CeleryTaskDecl[] = [];
  const celeryDispatches: CeleryDispatchSite[] = [];
  const celeryStandaloneConfigs: ParsedPythonFile['celeryStandaloneConfigs'] = {
    routeConfigs: [],
    importsModules: [],
    declaredQueues: [],
    configObjects: [],
  };
  const celeryConfigObjects: ParsedPythonFile['celeryConfigObjects'] = [];
  const celeryWorkerMains: ParsedPythonFile['celeryWorkerMains'] = [];

  const moduleName = filePath.replace(/\.py$/, '').replace(/[\/\\]/g, '.');
  const appByVar = new Map<string, CeleryAppDecl>();

  const getOrEnsureApp = (appVar: string, lineNum: number, snippet: string): CeleryAppDecl => {
    const existing = appByVar.get(appVar);
    if (existing) return existing;
    const created: CeleryAppDecl = {
      appVar,
      brokerConfigStatus: 'MISSING',
      includeModules: [],
      autodiscoverPackages: [],
      importsModules: [],
      routeConfigs: [],
      declaredQueues: [],
      filePath,
      line: lineNum,
      snippet,
    };
    appByVar.set(appVar, created);
    celeryApps.push(created);
    return created;
  };

  for (let idx = 0; idx < normLines.length; idx++) {
    const { line, originalLineNum } = normLines[idx];
    const noComment = stripPythonComment(line);
    const trimmed = noComment.trim();
    const execLine = maskInlinePythonStringLiterals(noComment);
    const execTrimmed = execLine.trim();

    // Ignore blank or comment-only lines
    if (!trimmed) continue;

    // 1. Dynamic import check (PY-11)
    if (
      execTrimmed.includes('importlib.import_module') ||
      execTrimmed.includes('__import__(') ||
      (execTrimmed.includes('getattr(') && (execTrimmed.includes('import') || execTrimmed.includes('module')))
    ) {
      unresolvedDynamicImports.push({
        line: originalLineNum,
        snippet: trimmed,
        reason: 'Dynamic module or symbol resolution via importlib/getattr cannot be statically determined',
      });
    }

    // 2. Parse from ... import ... (PY-01, PY-02, PY-03, PY-04)
    const fromMatch = trimmed.match(/^from\s+([\.a-zA-Z0-9_]+)\s+import\s+([a-zA-Z0-9_,\s\*]+)/);
    if (fromMatch) {
      const rawMod = fromMatch[1];
      const rawItems = fromMatch[2];
      const leadingDots = rawMod.match(/^(\.+)/)?.[1].length || 0;
      const cleanMod = rawMod.replace(/^\.+/, '');

      const items: PythonImportItem[] = [];
      const itemParts = rawItems.split(',');
      for (const part of itemParts) {
        const pTrimmed = part.trim();
        if (!pTrimmed) continue;
        if (pTrimmed.includes(' as ')) {
          const [n, a] = pTrimmed.split(' as ').map((s) => s.trim());
          items.push({ name: n, alias: a });
        } else {
          items.push({ name: pTrimmed });
        }
      }

      imports.push({
        rawStatement: trimmed,
        module: cleanMod,
        items,
        isFromImport: true,
        level: leadingDots,
        line: originalLineNum,
      });
      continue;
    }

    // 3. Parse import ... (PY-02)
    const importMatch = trimmed.match(/^import\s+([a-zA-Z0-9_\.,\s]+)/);
    if (importMatch && !trimmed.startsWith('from ')) {
      const rawMods = importMatch[1].split(',');
      for (const rm of rawMods) {
        const mTrimmed = rm.trim();
        if (!mTrimmed) continue;
        let modName = mTrimmed;
        let alias: string | undefined;
        if (mTrimmed.includes(' as ')) {
          const parts = mTrimmed.split(' as ').map((s) => s.trim());
          modName = parts[0];
          alias = parts[1];
        }
        imports.push({
          rawStatement: trimmed,
          module: modName,
          items: [{ name: modName, alias }],
          isFromImport: false,
          level: 0,
          line: originalLineNum,
        });
      }
      continue;
    }

    // 4. Parse FastAPI / Flask route decorators (PY-05, PY-06)
    const fastapiMatch = trimmed.match(/@(?:app|router|api)\.(get|post|put|delete|patch|options|head)\s*\(\s*['"]([^'"]+)['"]/i);
    if (fastapiMatch) {
      const verb = fastapiMatch[1].toUpperCase();
      const path = fastapiMatch[2];
      let handler = 'endpoint';
      let searchIdx = idx + 1;
      while (searchIdx < normLines.length && searchIdx - idx < 5) {
        const nextL = normLines[searchIdx].line.trim();
        const defMatch = nextL.match(/^(?:async\s+)?def\s+([a-zA-Z0-9_]+)/);
        if (defMatch) {
          handler = defMatch[1];
          break;
        }
        searchIdx++;
      }
      endpoints.push({ verb, path, handlerName: handler, line: originalLineNum, snippet: trimmed });
    }

    const flaskMatch = trimmed.match(/@(?:app|bp|blueprint)\.route\s*\(\s*['"]([^'"]+)['"](?:\s*,\s*methods\s*=\s*\[([^\]]+)\])?/i);
    if (flaskMatch) {
      const path = flaskMatch[1];
      const rawMethods = flaskMatch[2];
      const verb = rawMethods ? (rawMethods.includes('POST') ? 'POST' : 'GET') : 'GET';
      let handler = 'endpoint';
      let searchIdx = idx + 1;
      while (searchIdx < normLines.length && searchIdx - idx < 5) {
        const nextL = normLines[searchIdx].line.trim();
        const defMatch = nextL.match(/^(?:async\s+)?def\s+([a-zA-Z0-9_]+)/);
        if (defMatch) {
          handler = defMatch[1];
          break;
        }
        searchIdx++;
      }
      endpoints.push({ verb, path, handlerName: handler, line: originalLineNum, snippet: trimmed });
    }

    // 4b. Parse Celery task decorators (@app.task, @shared_task)
    const celeryDecMatch = trimmed.match(/^@(?:(shared_task)|([a-zA-Z_][a-zA-Z0-9_]*)\.task)(?:\s*\(|$)/);
    if (celeryDecMatch) {
      const isShared = !!celeryDecMatch[1];
      const appVar = celeryDecMatch[2];
      let endDecIdx = idx;
      let bind = false;
      let explicitTaskName: string | undefined;
      let explicitQueue: string | undefined;
      let hasDynamicQueue = false;
      let decSnippet = trimmed;

      const openParenPos = noComment.indexOf('(');
      if (openParenPos !== -1) {
        const span = collectBalancedPythonSpan(normLines, idx, openParenPos, 15);
        if (span) {
          endDecIdx = span.endIdx;
          decSnippet = `@${isShared ? 'shared_task' : `${appVar}.task`}${span.text}`;
          const innerArgs = splitTopLevelPythonItems(span.text.slice(1, -1));
          const { kwargs } = parsePythonKwargs(innerArgs);
          if (kwargs.get('bind') === 'True') bind = true;
          const nameExpr = kwargs.get('name');
          if (nameExpr) {
            const parsedName = extractStaticPythonString(nameExpr);
            if (parsedName !== null) explicitTaskName = parsedName;
          }
          const qExpr = kwargs.get('queue');
          if (qExpr) {
            const parsedQ = extractStaticPythonString(qExpr);
            if (parsedQ !== null) explicitQueue = parsedQ;
            else hasDynamicQueue = true;
          }
        }
      }

      // Scan forward for the decorated def statement
      for (let di = endDecIdx + 1; di < Math.min(normLines.length, endDecIdx + 12); di++) {
        const dl = stripPythonComment(normLines[di].line).trim();
        if (!dl) continue;
        if (dl.startsWith('@')) continue;
        const defMatch = dl.match(/^(?:async\s+)?def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
        if (defMatch) {
          const fnName = defMatch[1];
          celeryTasks.push({
            functionName: fnName,
            taskName: explicitTaskName || `${moduleName}.${fnName}`,
            hasExplicitName: !!explicitTaskName,
            decoratorKind: isShared ? 'shared_task' : 'app.task',
            appVar: isShared ? undefined : appVar,
            bind,
            queue: explicitQueue,
            hasDynamicQueue,
            filePath,
            line: originalLineNum,
            endLine: normLines[di].originalLineNum,
            snippet: `${decSnippet}\n${dl}`,
          });
        }
        break;
      }
      continue;
    }

    // 4c. Parse Celery(...) app instantiation & autodiscover / conf
    const celeryInitMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*Celery\s*\(/);
    if (celeryInitMatch) {
      const appVar = celeryInitMatch[1];
      const openPos = noComment.indexOf('(', noComment.indexOf('Celery'));
      const span = openPos !== -1 ? collectBalancedPythonSpan(normLines, idx, openPos, 20) : null;
      const app = getOrEnsureApp(appVar, originalLineNum, span ? `${appVar} = Celery${span.text}` : trimmed);
      if (span) {
        const items = splitTopLevelPythonItems(span.text.slice(1, -1));
        const { positional, kwargs } = parsePythonKwargs(items);
        if (positional.length > 0) {
          const appName = extractStaticPythonString(positional[0]);
          if (appName !== null) app.appName = appName;
        }
        const brokerExpr = kwargs.get('broker') || kwargs.get('broker_url');
        if (brokerExpr) {
          const bStr = extractStaticPythonString(brokerExpr);
          if (bStr !== null) {
            app.brokerUrl = bStr;
            app.brokerConfigStatus = 'STATIC';
          } else {
            app.brokerConfigStatus = 'DYNAMIC_OR_ENV';
          }
        }
        const incExpr = kwargs.get('include');
        if (incExpr) {
          const inc = extractStaticPythonStringList(incExpr);
          app.includeModules.push(...inc.items);
          if (inc.isDynamic) app.hasDynamicDiscovery = true;
        }
        idx = span.endIdx;
      }
      continue;
    }

    const autoMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.autodiscover_tasks\s*\(/);
    if (autoMatch) {
      const appVar = autoMatch[1];
      const openPos = noComment.indexOf('(', noComment.indexOf('autodiscover_tasks'));
      const span = openPos !== -1 ? collectBalancedPythonSpan(normLines, idx, openPos, 15) : null;
      const app = getOrEnsureApp(appVar, originalLineNum, trimmed);
      if (span) {
        const items = splitTopLevelPythonItems(span.text.slice(1, -1));
        if (items.length > 0) {
          const pkgList = extractStaticPythonStringList(items[0]);
          app.autodiscoverPackages.push(...pkgList.items);
          if (pkgList.isDynamic) app.hasDynamicDiscovery = true;
        }
        idx = span.endIdx;
      }
      continue;
    }

    const appUpdateMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.conf\.update\s*\(/);
    if (appUpdateMatch) {
      const appVar = appUpdateMatch[1];
      const openPos = noComment.indexOf('(', noComment.indexOf('update'));
      const span = openPos !== -1 ? collectBalancedPythonSpan(normLines, idx, openPos, 25) : null;
      const app = getOrEnsureApp(appVar, originalLineNum, trimmed);
      if (span) {
        const { kwargs } = parsePythonKwargs(splitTopLevelPythonItems(span.text.slice(1, -1)));
        const dqExpr = kwargs.get('task_default_queue') || kwargs.get('CELERY_TASK_DEFAULT_QUEUE');
        if (dqExpr) {
          const dq = extractStaticPythonString(dqExpr);
          if (dq !== null) app.defaultQueue = dq;
          else app.defaultQueueDynamic = true;
        }
        const buExpr = kwargs.get('broker_url') || kwargs.get('CELERY_BROKER_URL');
        if (buExpr) {
          const bu = extractStaticPythonString(buExpr);
          if (bu !== null) {
            app.brokerUrl = bu;
            app.brokerConfigStatus = 'STATIC';
          } else {
            app.brokerConfigStatus = 'DYNAMIC_OR_ENV';
          }
        }
        const trExpr = kwargs.get('task_routes') || kwargs.get('CELERY_ROUTES');
        if (trExpr) {
          const parsedRoutes = parseCeleryTaskRoutesExpr(trExpr, filePath, originalLineNum);
          if (parsedRoutes.config) app.routeConfigs.push(parsedRoutes.config);
          if (parsedRoutes.isDynamic) app.hasDynamicRouter = true;
        }
        const impExpr = kwargs.get('imports') || kwargs.get('include');
        if (impExpr) {
          const impList = extractStaticPythonStringList(impExpr);
          app.importsModules.push(...impList.items);
          if (impList.isDynamic) app.hasDynamicDiscovery = true;
        }
        idx = span.endIdx;
      }
      continue;
    }

    const cfgObjMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.config_from_object\s*\(/);
    if (cfgObjMatch) {
      const appVar = cfgObjMatch[1];
      const openPos = noComment.indexOf('(', noComment.indexOf('config_from_object'));
      const span = openPos !== -1 ? collectBalancedPythonSpan(normLines, idx, openPos, 10) : null;
      getOrEnsureApp(appVar, originalLineNum, trimmed);
      if (span) {
        const { positional } = parsePythonKwargs(splitTopLevelPythonItems(span.text.slice(1, -1)));
        const objExpr = positional[0] || '';
        const staticMod = objExpr ? extractStaticPythonString(objExpr) : null;
        if (staticMod !== null) {
          celeryConfigObjects.push({ appVar, moduleName: staticMod.split(':')[0], line: originalLineNum });
        } else {
          celeryConfigObjects.push({ appVar, isDynamic: true, line: originalLineNum });
        }
        idx = span.endIdx;
      }
      continue;
    }

    const confAssignMatch = trimmed.match(
      /^(?:([a-zA-Z_][a-zA-Z0-9_]*)\.conf\.)?(task_default_queue|CELERY_TASK_DEFAULT_QUEUE|task_routes|CELERY_ROUTES|broker_url|CELERY_BROKER_URL|imports|CELERY_IMPORTS|task_queues|CELERY_TASK_QUEUES)\s*=\s*([\s\S]+)$/
    );
    if (confAssignMatch) {
      const targetAppVar = confAssignMatch[1];
      const key = confAssignMatch[2];
      let rhs = confAssignMatch[3].trim();
      const firstEqBracket = rhs.search(/[([{]/);
      if (firstEqBracket === 0) {
        const eqPos = noComment.indexOf('=');
        const openPos = noComment.indexOf(rhs[0], eqPos);
        const span = openPos !== -1 ? collectBalancedPythonSpan(normLines, idx, openPos, 30) : null;
        if (span) {
          rhs = span.text;
          idx = span.endIdx;
        }
      }

      if (key === 'task_default_queue' || key === 'CELERY_TASK_DEFAULT_QUEUE') {
        const q = extractStaticPythonString(rhs);
        if (targetAppVar) {
          const app = getOrEnsureApp(targetAppVar, originalLineNum, trimmed);
          if (q !== null) app.defaultQueue = q;
          else app.defaultQueueDynamic = true;
        } else {
          if (q !== null) celeryStandaloneConfigs.defaultQueue = q;
          else celeryStandaloneConfigs.defaultQueueDynamic = true;
        }
      } else if (key === 'broker_url' || key === 'CELERY_BROKER_URL') {
        const bu = extractStaticPythonString(rhs);
        if (targetAppVar) {
          const app = getOrEnsureApp(targetAppVar, originalLineNum, trimmed);
          if (bu !== null) {
            app.brokerUrl = bu;
            app.brokerConfigStatus = 'STATIC';
          } else {
            app.brokerConfigStatus = 'DYNAMIC_OR_ENV';
          }
        } else {
          if (bu !== null) {
            celeryStandaloneConfigs.brokerUrl = bu;
            celeryStandaloneConfigs.brokerConfigStatus = 'STATIC';
          } else {
            celeryStandaloneConfigs.brokerConfigStatus = 'DYNAMIC_OR_ENV';
          }
        }
      } else if (key === 'task_routes' || key === 'CELERY_ROUTES') {
        const parsedRoutes = parseCeleryTaskRoutesExpr(rhs, filePath, originalLineNum);
        if (targetAppVar) {
          const app = getOrEnsureApp(targetAppVar, originalLineNum, trimmed);
          if (parsedRoutes.config) app.routeConfigs.push(parsedRoutes.config);
          if (parsedRoutes.isDynamic) app.hasDynamicRouter = true;
        } else {
          if (parsedRoutes.config) celeryStandaloneConfigs.routeConfigs.push(parsedRoutes.config);
          if (parsedRoutes.isDynamic) celeryStandaloneConfigs.hasDynamicRouter = true;
        }
      } else if (key === 'imports' || key === 'CELERY_IMPORTS') {
        const mods = extractStaticPythonStringList(rhs).items;
        if (targetAppVar) {
          const app = getOrEnsureApp(targetAppVar, originalLineNum, trimmed);
          app.importsModules.push(...mods);
        } else {
          celeryStandaloneConfigs.importsModules.push(...mods);
        }
      } else if (key === 'task_queues' || key === 'CELERY_TASK_QUEUES') {
        const qMatches = rhs.matchAll(/\bQueue\s*\(\s*['"]([^'"]+)['"]/g);
        const qNames: string[] = [];
        for (const qm of qMatches) qNames.push(qm[1]);
        if (targetAppVar) {
          getOrEnsureApp(targetAppVar, originalLineNum, trimmed).declaredQueues.push(...qNames);
        } else {
          celeryStandaloneConfigs.declaredQueues.push(...qNames);
        }
      }
      continue;
    }

    // 4d. Parse programmatic worker_main / celery.start
    const workerMainMatch = execLine.match(/([a-zA-Z_][a-zA-Z0-9_]*)\.(?:worker_main|start)\s*\(/);
    if (workerMainMatch) {
      const matchIdx = workerMainMatch.index ?? 0;
      const openPos = noComment.indexOf('(', matchIdx + workerMainMatch[1].length);
      const span = openPos !== -1 ? collectBalancedPythonSpan(normLines, idx, openPos, 10) : null;
      const argsInner = span ? span.text.slice(1, -1).trim() : '';
      const staticList = argsInner ? extractStaticPythonStringList(argsInner) : { items: [], isDynamic: true };
      celeryWorkerMains.push({
        argsText: staticList.items.join(' '),
        hasDynamicArgs: staticList.isDynamic && staticList.items.length === 0,
        appVar: workerMainMatch[1],
        line: originalLineNum,
        snippet: span ? `${workerMainMatch[1]}.${trimmed.includes('worker_main') ? 'worker_main' : 'start'}${span.text}` : trimmed,
      });
    }

    // 5. Parse Class definitions & SQLAlchemy models (PY-07)
    const classMatch = trimmed.match(/^class\s+([a-zA-Z0-9_]+)(?:\(([^)]*)\))?:/);
    if (classMatch) {
      const className = classMatch[1];
      const rawSupers = classMatch[2] ? classMatch[2].split(',').map((s) => s.trim()).filter(Boolean) : [];

      let tableName: string | undefined;
      let endLineNum = originalLineNum;
      for (let ci = idx + 1; ci < normLines.length; ci++) {
        const cl = normLines[ci].line;
        if (cl.trim() && !cl.startsWith(' ') && !cl.startsWith('\t')) {
          break;
        }
        endLineNum = normLines[ci].originalLineNum;
        const tableMatch = cl.match(/__tablename__\s*=\s*['"]([^'"]+)['"]/);
        if (tableMatch) {
          tableName = tableMatch[1];
        }
      }

      classes.push({
        name: className,
        superClasses: rawSupers,
        decorators: [],
        startLine: originalLineNum,
        endLine: endLineNum,
        lineRange: originalLineNum === endLineNum ? `${originalLineNum}` : `${originalLineNum}–${endLineNum}`,
        snippet: trimmed,
        methods: [],
        fields: [],
        tableName,
      });
    }

    // 6. Celery task dispatch: every send_task(), .delay(), and .apply_async() on the line (PY-08 & Workstream B)
    const { dispatches: lineDispatches, standardCalls: lineStandardCalls } = scanPythonLineCalls(noComment);
    for (const disp of lineDispatches) {
      const span = collectBalancedPythonSpan(normLines, idx, disp.openPos, 15);
      if (disp.method === 'send_task') {
        const argsList = span ? splitTopLevelPythonItems(span.text.slice(1, -1)) : [];
        const { positional, kwargs } = parsePythonKwargs(argsList);
        const taskExpr = kwargs.get('name') || positional[0] || '';
        const staticTask = taskExpr ? extractStaticPythonString(taskExpr) : null;
        const qExpr = kwargs.get('queue');
        let explicitQueue: string | undefined;
        let hasDynamicQueue = false;
        if (qExpr) {
          const qVal = extractStaticPythonString(qExpr);
          if (qVal !== null) explicitQueue = qVal;
          else hasDynamicQueue = true;
        }
        const receiverPath = disp.receiverPath;
        const appVar = receiverPath.includes('.') ? receiverPath.split('.').pop()! : receiverPath;
        const dispatchSnippet = span ? `${receiverPath}.send_task${span.text}` : trimmed;
        celeryDispatches.push({
          kind: 'send_task',
          taskRef: staticTask || '',
          appVar,
          receiverPath,
          explicitQueue,
          hasDynamicQueue,
          hasDynamicTaskName: staticTask === null,
          line: originalLineNum,
          endLine: span?.endLineNum || originalLineNum,
          snippet: dispatchSnippet,
        });
        callSites.push({
          target: appVar,
          method: 'send_task',
          line: originalLineNum,
          snippet: dispatchSnippet,
          isDelay: true,
          callType: 'send_task',
        });
      } else {
        const taskRef = disp.receiverPath;
        const kind = disp.method;
        let explicitQueue: string | undefined;
        let hasDynamicQueue = false;
        if (kind === 'apply_async' && span) {
          const argsList = splitTopLevelPythonItems(span.text.slice(1, -1));
          const { kwargs } = parsePythonKwargs(argsList);
          const qExpr = kwargs.get('queue');
          if (qExpr) {
            const qVal = extractStaticPythonString(qExpr);
            if (qVal !== null) explicitQueue = qVal;
            else hasDynamicQueue = true;
          }
        }
        const dispatchSnippet = span ? `${taskRef}.${kind}${span.text}` : trimmed;
        celeryDispatches.push({
          kind,
          taskRef,
          explicitQueue,
          hasDynamicQueue,
          line: originalLineNum,
          endLine: span?.endLineNum || originalLineNum,
          snippet: dispatchSnippet,
        });
        const shortTarget = taskRef.includes('.') ? taskRef.split('.').pop()! : taskRef;
        callSites.push({
          target: shortTarget,
          method: kind,
          line: originalLineNum,
          snippet: dispatchSnippet,
          isDelay: true,
          callType: kind,
        });
      }
    }

    // 7. Standard method / function calls on the same line outside Celery dispatch spans
    for (const sc of lineStandardCalls) {
      if (!['print', 'len', 'str', 'int', 'float', 'list', 'dict', 'set', 'range', 'self', 'cls', 'os', 'sys'].includes(sc.target)) {
        callSites.push({
          target: sc.target,
          method: sc.method,
          line: originalLineNum,
          snippet: trimmed,
        });
      }
    }
  }

  // 8. Extract Python top-level & nested function blocks (using indentation boundaries)
  for (let idx = 0; idx < normLines.length; idx++) {
    const raw = normLines[idx].line;
    const defMatch = raw.match(/^([ \t]*)(?:(async)\s+)?def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/);
    if (!defMatch) continue;
    const baseIndent = defMatch[1].replace(/\t/g, '    ').length;
    const isAsync = Boolean(defMatch[2]);
    const fnName = defMatch[3];
    const params = defMatch[4]
      ? defMatch[4].split(',').map((p) => p.trim()).filter(Boolean)
      : [];

    const decorators: string[] = [];
    for (let di = idx - 1; di >= 0; di--) {
      const dl = stripPythonComment(normLines[di].line).trim();
      if (!dl) continue;
      if (dl.startsWith('@')) {
        decorators.unshift(dl);
      } else {
        break;
      }
    }

    let endIdx = idx;
    const bodyLines: string[] = [raw];
    for (let bi = idx + 1; bi < normLines.length; bi++) {
      const nextRaw = normLines[bi].line;
      const nextTrimmed = stripPythonComment(nextRaw).trim();
      if (!nextTrimmed) {
        bodyLines.push(nextRaw);
        continue;
      }
      const nextIndent = nextRaw.match(/^[ \t]*/)?.[0].replace(/\t/g, '    ').length ?? 0;
      if (nextIndent <= baseIndent) break;
      bodyLines.push(nextRaw);
      endIdx = bi;
    }

    const startLineNum = normLines[idx].originalLineNum;
    const endLineNum = normLines[endIdx].originalLineNum;
    functions.push({
      name: fnName,
      decorators,
      parameters: params,
      startLine: startLineNum,
      endLine: endLineNum,
      lineRange: startLineNum === endLineNum ? `${startLineNum}` : `${startLineNum}–${endLineNum}`,
      snippet: bodyLines.slice(0, endIdx - idx + 1).join('\n'),
      isAsync,
    });
  }

  return {
    filePath,
    moduleName,
    imports,
    classes,
    functions,
    callSites,
    endpoints,
    unresolvedDynamicImports,
    celeryApps,
    celeryTasks,
    celeryDispatches,
    celeryStandaloneConfigs,
    celeryConfigObjects,
    celeryWorkerMains,
  };
}

// ============================================================================
// 4. PYTHON SYMBOL RESOLVER
// ============================================================================

export class PythonSymbolResolver {
  private fileByPath = new Map<string, ParsedPythonFile>();
  private fileByStem = new Map<string, ParsedPythonFile[]>();
  private initFiles = new Map<string, ParsedPythonFile>(); // dir -> __init__.py
  private externalManifestDeps: Set<string>;

  constructor(
    parsedFiles: ParsedPythonFile[],
    manifestDependencies: string[] = []
  ) {
    this.externalManifestDeps = new Set(manifestDependencies.map((d) => d.toLowerCase()));

    for (const f of parsedFiles) {
      this.fileByPath.set(f.filePath, f);

      const stem = f.filePath.split('/').pop()?.replace(/\.py$/, '').toLowerCase() || '';
      const existing = this.fileByStem.get(stem) || [];
      existing.push(f);
      this.fileByStem.set(stem, existing);

      if (f.filePath.endsWith('__init__.py')) {
        const dir = f.filePath.substring(0, f.filePath.lastIndexOf('/')) || '.';
        this.initFiles.set(dir, f);
      }
    }
  }

  /**
   * Resolves an import statement against repository files or standard/external libraries.
   */
  public resolveImport(
    sourceFile: ParsedPythonFile,
    imp: PythonImportDecl
  ): { targetFile?: ParsedPythonFile; isExternal: boolean; externalName?: string; resolvedItem?: string } {
    const rawModule = imp.module;

    // 1. Check Standard Library (PY-09)
    const rootPkg = rawModule.split('.')[0].toLowerCase();
    if (imp.level === 0 && PYTHON_STDLIB.has(rootPkg)) {
      return { isExternal: true, externalName: rootPkg };
    }

    // 2. Check Declared External Manifest Dependencies
    if (imp.level === 0 && (this.externalManifestDeps.has(rootPkg) || this.externalManifestDeps.has(rawModule.toLowerCase()))) {
      return { isExternal: true, externalName: rootPkg };
    }

    // 3. Relative Import Resolution (PY-03, PY-04)
    if (imp.level > 0) {
      const srcDirParts = sourceFile.filePath.split('/');
      srcDirParts.pop(); // remove filename

      // Pop for level (1 dot = current dir, 2 dots = parent dir)
      for (let d = 1; d < imp.level; d++) {
        if (srcDirParts.length > 0) srcDirParts.pop();
      }
      const targetDir = srcDirParts.join('/');
      const modSlash = rawModule.replace(/\./g, '/');

      // Candidate A: targetDir/modSlash.py
      const candA = targetDir ? (modSlash ? `${targetDir}/${modSlash}.py` : '') : `${modSlash}.py`;
      if (candA && this.fileByPath.has(candA)) {
        return { targetFile: this.fileByPath.get(candA), isExternal: false };
      }

      // Candidate B: targetDir/modSlash/__init__.py
      const candB = targetDir ? (modSlash ? `${targetDir}/${modSlash}/__init__.py` : `${targetDir}/__init__.py`) : (modSlash ? `${modSlash}/__init__.py` : '__init__.py');
      if (this.fileByPath.has(candB)) {
        const initFile = this.fileByPath.get(candB)!;
        // Check if __init__.py re-exports the imported item (PY-10)
        if (imp.items.length > 0) {
          const reExport = this.resolveInitReExport(initFile, imp.items[0].name);
          if (reExport) return { targetFile: reExport, isExternal: false, resolvedItem: imp.items[0].name };
        }
        return { targetFile: initFile, isExternal: false };
      }

      // Candidate C: If from . import x -> check targetDir/x.py
      if (!modSlash && imp.items.length > 0) {
        for (const it of imp.items) {
          const itemCand = targetDir ? `${targetDir}/${it.name}.py` : `${it.name}.py`;
          if (this.fileByPath.has(itemCand)) {
            return { targetFile: this.fileByPath.get(itemCand), isExternal: false, resolvedItem: it.name };
          }
        }
      }
    }

    // 4. Absolute Internal Import Resolution
    const modSlash = rawModule.replace(/\./g, '/');
    const directPy = `${modSlash}.py`;
    if (this.fileByPath.has(directPy)) {
      return { targetFile: this.fileByPath.get(directPy), isExternal: false };
    }

    const directInit = `${modSlash}/__init__.py`;
    if (this.fileByPath.has(directInit)) {
      const initFile = this.fileByPath.get(directInit)!;
      if (imp.items.length > 0) {
        const reExport = this.resolveInitReExport(initFile, imp.items[0].name);
        if (reExport) return { targetFile: reExport, isExternal: false, resolvedItem: imp.items[0].name };
      }
      return { targetFile: initFile, isExternal: false };
    }

    // Check suffix match
    for (const [p, pf] of this.fileByPath.entries()) {
      if (p.endsWith('/' + directPy) || p === directPy) {
        return { targetFile: pf, isExternal: false };
      }
    }

    // Check stem match
    const lastStem = rawModule.split('.').pop()?.toLowerCase();
    if (lastStem && this.fileByStem.has(lastStem)) {
      const matches = this.fileByStem.get(lastStem)!;
      if (matches.length === 1) {
        return { targetFile: matches[0], isExternal: false };
      }
    }

    // Check if imported item matches a file stem (e.g. from service import order -> order.py)
    if (imp.items.length > 0) {
      for (const it of imp.items) {
        const itemStem = it.name.toLowerCase();
        if (this.fileByStem.has(itemStem)) {
          const matches = this.fileByStem.get(itemStem)!;
          if (matches.length === 1) {
            return { targetFile: matches[0], isExternal: false, resolvedItem: it.name };
          }
        }
      }
    }

    // 5. Fallback: treat as external third-party library
    return { isExternal: true, externalName: rootPkg };
  }

  /**
   * Resolves a symbol re-exported through __init__.py (PY-10).
   */
  public resolveInitReExport(initFile: ParsedPythonFile, symbolName: string): ParsedPythonFile | undefined {
    const initDir = initFile.filePath.substring(0, initFile.filePath.lastIndexOf('/')) || '.';
    for (const imp of initFile.imports) {
      const hasSymbol = imp.items.some((i) => i.name === symbolName || i.alias === symbolName || i.name === '*');
      if (hasSymbol) {
        const subSlash = imp.module.replace(/\./g, '/');
        const cand = initDir ? `${initDir}/${subSlash}.py` : `${subSlash}.py`;
        if (this.fileByPath.has(cand)) {
          return this.fileByPath.get(cand);
        }
      }
    }
    return undefined;
  }
}

// ============================================================================
// 5. HIGH-FIDELITY PYTHON ARCHITECTURE RECONSTRUCTOR
// ============================================================================

export function analyzePythonCodebase(
  files: Array<{ path: string; content: string; isBinary?: boolean }>,
  existingEntityMap?: Map<string, ArchitectureEntity>
): PythonAnalysisOutput {
  const entities: ArchitectureEntity[] = [];
  const relationships: ArchitectureRelationship[] = [];
  const externalDependencies: ExternalDependencyItem[] = [];
  const unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }> = [];
  const executionHints: ExecutionFlowMethodHint[] = [];
  const celeryPublishTargetsByFileLine = new Map<string, string>();

  const entityMap = new Map<string, ArchitectureEntity>(existingEntityMap || []);
  const fileToEntityId = new Map<string, string>();

  // Extract external dependencies from requirements.txt or pyproject.toml
  const manifestDeps: string[] = [];
  const reqFiles = files.filter((f) => f.path.toLowerCase().endsWith('requirements.txt'));
  for (const rf of reqFiles) {
    const lines = rf.content.split('\n');
    for (const l of lines) {
      const clean = l.split('#')[0].trim().split(/[=><~]/)[0].trim();
      if (clean && !clean.startsWith('-')) {
        manifestDeps.push(clean);
        externalDependencies.push({
          name: clean,
          manifest: rf.path,
          type: 'python-pip',
        });
      }
    }
  }

  const registerEntity = (entity: ArchitectureEntity) => {
    const classified = ensureEntityClassification(entity);
    if (!entityMap.has(classified.id)) {
      if (classified.sourceEvidence && !classified.evidenceList) {
        classified.evidenceList = [{ ...classified.sourceEvidence }];
      }
      entityMap.set(classified.id, classified);
      entities.push(classified);
    } else {
      const existing = entityMap.get(classified.id)!;
      existing.metadata = { ...existing.metadata, ...(classified.metadata || {}) };
      appendEntityEvidence(existing, classified.sourceEvidence);
    }
  };

  const relById = new Map<string, ArchitectureRelationship>();
  const registerRel = (
    sourceId: string,
    targetId: string,
    type: RelationshipType,
    protocol: string,
    filePath: string,
    snippet: string,
    line: number,
    method: string,
    confidence: EvidenceConfidence = 'HIGH',
    resolutionStatus: SymbolResolutionStatus = 'RESOLVED_INTERNAL',
    lineEnd?: number,
    lineRange?: string,
    unresolvedReason?: string
  ) => {
    if (sourceId === targetId) return;

    const relId = `rel-${sourceId}-${targetId}-${type}`;
    const evidence: SourceEvidence = {
      file: filePath,
      line,
      lineEnd: lineEnd || line,
      lineRange: lineRange || `${line}`,
      snippet,
      description: `${sourceId} ${type} ${targetId}`,
      method,
      confidence,
      resolutionStatus,
      unresolvedReason,
    };

    const existing = relById.get(relId);
    if (existing) {
      const refs =
        existing.contributingReferences ||
        (existing.sourceEvidence
          ? [
              {
                sourceFile: existing.sourceEvidence.file || '',
                line: existing.sourceEvidence.line,
                lineEnd: existing.sourceEvidence.lineEnd,
                lineRange: existing.sourceEvidence.lineRange,
                snippet: existing.sourceEvidence.snippet,
                statement: existing.sourceEvidence.snippet,
                type: existing.type,
              },
            ]
          : []);
      const alreadyRecorded = refs.some(
        (r) => r.sourceFile === filePath && r.line === line && r.snippet === snippet
      );
      if (!alreadyRecorded) {
        refs.push({
          sourceFile: filePath,
          line,
          lineEnd: lineEnd || line,
          lineRange: lineRange || `${line}`,
          snippet,
          statement: snippet,
          type,
        });
      }
      existing.contributingReferences = refs;
      existing.aggregatedCount = refs.length;
      if (confidence === 'HIGH' && existing.confidence !== 'HIGH') {
        existing.confidence = 'HIGH';
      }
      return;
    }

    const relObj: ArchitectureRelationship = {
      id: relId,
      source: sourceId,
      target: targetId,
      type,
      protocol,
      sourceEvidence: evidence,
      description: `${sourceId} ${type} ${targetId}`,
      extractionMethod: method,
      confidence,
      resolutionStatus,
    };
    relById.set(relId, relObj);
    relationships.push(relObj);
  };

  // 1. Parse all Python files
  const pyFiles = files.filter((f) => f.path.toLowerCase().endsWith('.py') && !f.isBinary);
  const parsedFiles: ParsedPythonFile[] = [];

  for (const pf of pyFiles) {
    parsedFiles.push(parsePythonSource(pf.path, pf.content));
  }

  // 2. Initialize Symbol Resolver
  const resolver = new PythonSymbolResolver(parsedFiles, manifestDeps);

  const nonTestFiles = files.filter((f) => {
    const low = f.path.toLowerCase().replace(/\\/g, '/');
    return !low.includes('/test/') && !low.includes('/tests/') && !low.includes('test_') && !low.endsWith('_test.py') && !f.isBinary;
  });

  // 2b. Scan non-binary worker & Celery environment configuration files (Dockerfiles, docker-compose, Procfile, scripts, .env, supervisord)
  const parseShellTokens = (cmd: string): string[] => {
    const tokens: string[] = [];
    let cur = '';
    let quote: "'" | '"' | null = null;
    for (let i = 0; i < cmd.length; i++) {
      const ch = cmd[i];
      if (quote) {
        if (ch === '\\' && i + 1 < cmd.length) {
          cur += cmd[++i];
        } else if (ch === quote) {
          quote = null;
        } else {
          cur += ch;
        }
      } else if (ch === "'" || ch === '"') {
        quote = ch;
      } else if (/\s/.test(ch)) {
        if (cur) {
          tokens.push(cur);
          cur = '';
        }
      } else {
        cur += ch;
      }
    }
    if (cur) tokens.push(cur);
    return tokens;
  };

  const extractWorkerCliSpec = (
    rawCmd: string
  ): { isWorkerCmd: boolean; appSpec?: string; queues: string[]; hasExplicitQueuesFlag: boolean; hasDynamicQueues: boolean } => {
    let tokens: string[] = [];
    const t = rawCmd.trim();
    if (t.startsWith('[') && t.endsWith(']')) {
      try {
        const arr = JSON.parse(t.replace(/'/g, '"'));
        if (Array.isArray(arr)) tokens = arr.map((x) => String(x));
      } catch {
        tokens = parseShellTokens(t.slice(1, -1).replace(/,/g, ' '));
      }
    } else {
      tokens = parseShellTokens(t);
    }

    const celeryIdx = tokens.findIndex((tok) => /(?:^|\/)celery$/.test(tok) || tok === 'celery');
    if (celeryIdx === -1) return { isWorkerCmd: false, queues: [], hasExplicitQueuesFlag: false, hasDynamicQueues: false };
    const subTokens = tokens.slice(celeryIdx + 1);
    if (!subTokens.includes('worker')) {
      return { isWorkerCmd: false, queues: [], hasExplicitQueuesFlag: false, hasDynamicQueues: false };
    }

    let appSpec: string | undefined;
    let rawQueues: string | undefined;
    let hasExplicitQueuesFlag = false;

    for (let i = 0; i < subTokens.length; i++) {
      const tok = subTokens[i];
      if ((tok === '-A' || tok === '--app') && i + 1 < subTokens.length) {
        appSpec = subTokens[++i];
      } else if (tok.startsWith('--app=')) {
        appSpec = tok.slice('--app='.length);
      } else if (tok.startsWith('-A') && tok.length > 2) {
        appSpec = tok.slice(2);
      } else if ((tok === '-Q' || tok === '--queues') && i + 1 < subTokens.length) {
        rawQueues = subTokens[++i];
        hasExplicitQueuesFlag = true;
      } else if (tok.startsWith('--queues=')) {
        rawQueues = tok.slice('--queues='.length);
        hasExplicitQueuesFlag = true;
      } else if (tok.startsWith('-Q') && tok.length > 2) {
        rawQueues = tok.slice(2);
        hasExplicitQueuesFlag = true;
      }
    }

    if (hasExplicitQueuesFlag) {
      const qRaw = (rawQueues || '').trim();
      if (!qRaw || /[$`{}*]/.test(qRaw)) {
        return { isWorkerCmd: true, appSpec, queues: [], hasExplicitQueuesFlag: true, hasDynamicQueues: true };
      }
      const queues = qRaw.split(',').map((q) => q.trim()).filter(Boolean);
      return { isWorkerCmd: true, appSpec, queues, hasExplicitQueuesFlag: true, hasDynamicQueues: queues.length === 0 };
    }

    return { isWorkerCmd: true, appSpec, queues: [], hasExplicitQueuesFlag: false, hasDynamicQueues: false };
  };

  const workerConfigs: CeleryWorkerConfigSite[] = [];
  const standaloneEnvBrokerUrls: string[] = [];
  let hasStandaloneEnvDynamicBroker = false;
  const standaloneEnvDefaultQueues: string[] = [];
  let hasStandaloneEnvDynamicDefault = false;

  interface ScopedEnvAccumulator {
    brokerUrls: string[];
    hasDynamicBroker: boolean;
    defaultQueues: string[];
    hasDynamicDefaultQueue: boolean;
  }

  for (const cfgFile of nonTestFiles) {
    const lowerPath = cfgFile.path.toLowerCase().replace(/\\/g, '/');
    const fileName = lowerPath.split('/').pop() || '';
    const isCompose = fileName.startsWith('docker-compose') && (fileName.endsWith('.yml') || fileName.endsWith('.yaml'));
    const isDockerfile = fileName === 'dockerfile' || fileName.startsWith('dockerfile.');
    const isProcfile = fileName === 'procfile' || fileName.endsWith('.procfile');
    const isShell = fileName.endsWith('.sh');
    const isSupervisorOrIni = fileName.includes('supervisor') || fileName.endsWith('.ini') || fileName.endsWith('.cfg') || fileName.endsWith('.conf');
    const isEnv = fileName === '.env' || fileName.startsWith('.env.');

    if (!(isCompose || isDockerfile || isProcfile || isShell || isSupervisorOrIni || isEnv)) continue;

    const lines = cfgFile.content.split('\n');

    if (isEnv) {
      for (const rawL of lines) {
        const trimmedEnv = rawL.trim();
        if (!trimmedEnv || trimmedEnv.startsWith('#')) continue;
        const mBroker = trimmedEnv.match(/^CELERY_BROKER_URL\s*=\s*["']?([^"'\s#]+)["']?/);
        if (mBroker) {
          const val = mBroker[1].trim();
          if (/[$`{}]/.test(val)) hasStandaloneEnvDynamicBroker = true;
          else standaloneEnvBrokerUrls.push(val);
        }
        const mDefQ = trimmedEnv.match(/^CELERY_TASK_DEFAULT_QUEUE\s*=\s*["']?([^"'\s#]+)["']?/);
        if (mDefQ) {
          const val = mDefQ[1].trim();
          if (/[$`{}]/.test(val)) hasStandaloneEnvDynamicDefault = true;
          else standaloneEnvDefaultQueues.push(val);
        }
      }
    }

    if (isCompose) {
      let inServices = false;
      let servicesIndent = -1;
      let currentService: string | null = null;
      let serviceIndent = -1;
      const serviceEnvs = new Map<string, ScopedEnvAccumulator>();
      const ensureSvcEnv = (svcId: string): ScopedEnvAccumulator => {
        let acc = serviceEnvs.get(svcId);
        if (!acc) {
          acc = { brokerUrls: [], hasDynamicBroker: false, defaultQueues: [], hasDynamicDefaultQueue: false };
          serviceEnvs.set(svcId, acc);
        }
        return acc;
      };

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const indent = line.search(/\S/);
        if (trimmed === 'services:') {
          inServices = true;
          servicesIndent = indent;
          currentService = null;
          continue;
        }
        if (inServices && indent <= servicesIndent && !trimmed.startsWith('-')) {
          inServices = false;
          currentService = null;
        }
        if (inServices) {
          const svcMatch = trimmed.match(/^([a-zA-Z0-9_-]+):\s*$/);
          if (svcMatch && (serviceIndent === -1 || indent === serviceIndent || indent === servicesIndent + 2)) {
            currentService = svcMatch[1];
            serviceIndent = indent;
            continue;
          }
          if (currentService && indent > serviceIndent) {
            const composeId = sanitizeId(currentService);
            const mBroker = trimmed.match(/^(?:-\s*)?["']?CELERY_BROKER_URL["']?\s*[:=]\s*["']?([^"'\s#]+)["']?/);
            if (mBroker) {
              const acc = ensureSvcEnv(composeId);
              const val = mBroker[1].trim();
              if (/[$`{}]/.test(val)) acc.hasDynamicBroker = true;
              else acc.brokerUrls.push(val);
            }
            const mDefQ = trimmed.match(/^(?:-\s*)?["']?CELERY_TASK_DEFAULT_QUEUE["']?\s*[:=]\s*["']?([^"'\s#]+)["']?/);
            if (mDefQ) {
              const acc = ensureSvcEnv(composeId);
              const val = mDefQ[1].trim();
              if (/[$`{}]/.test(val)) acc.hasDynamicDefaultQueue = true;
              else acc.defaultQueues.push(val);
            }

            const cmdMatch = trimmed.match(/^(?:command|entrypoint)\s*:\s*(.*)$/);
            if (cmdMatch) {
              let fullCmd = cmdMatch[1].trim();
              if (!fullCmd) {
                const arrTokens: string[] = [];
                for (let j = i + 1; j < lines.length; j++) {
                  const sub = lines[j];
                  const subTrim = sub.trim();
                  if (!subTrim || subTrim.startsWith('#')) continue;
                  if (sub.search(/\S/) <= indent) break;
                  const itemM = subTrim.match(/^-\s*["']?(.+?)["']?$/);
                  if (itemM) arrTokens.push(itemM[1]);
                }
                fullCmd = arrTokens.join(' ');
              }
              const spec = extractWorkerCliSpec(fullCmd);
              if (spec.isWorkerCmd) {
                workerConfigs.push({
                  workerId: composeId,
                  workerName: formatComponentName(currentService),
                  composeServiceId: composeId,
                  appSpec: spec.appSpec,
                  queues: spec.queues,
                  hasExplicitQueuesFlag: spec.hasExplicitQueuesFlag,
                  hasDynamicQueues: spec.hasDynamicQueues,
                  filePath: cfgFile.path,
                  line: i + 1,
                  snippet: trimmed,
                  extractionMethod: 'Docker Compose Celery Worker Command',
                });
              }
            }
          }
        }
      }

      for (const wc of workerConfigs) {
        if (wc.filePath !== cfgFile.path || !wc.composeServiceId) continue;
        const sEnv = serviceEnvs.get(wc.composeServiceId);
        if (!sEnv) continue;
        const distinctQueues = Array.from(new Set(sEnv.defaultQueues));
        if (sEnv.hasDynamicDefaultQueue || distinctQueues.length > 1) {
          wc.envDefaultQueueDynamic = true;
        } else if (distinctQueues.length === 1) {
          wc.envDefaultQueue = distinctQueues[0];
        }
        const distinctBrokers = Array.from(new Set(sEnv.brokerUrls));
        if (sEnv.hasDynamicBroker || distinctBrokers.length > 1) {
          wc.envBrokerDynamic = true;
        } else if (distinctBrokers.length === 1) {
          wc.envBrokerUrl = distinctBrokers[0];
        }
      }
    } else if (isDockerfile) {
      for (let i = 0; i < lines.length; i++) {
        let combined = lines[i].trim();
        const startLine = i + 1;
        while (combined.endsWith('\\') && i + 1 < lines.length) {
          combined = combined.slice(0, -1).trim() + ' ' + lines[++i].trim();
        }
        const dockerCmd = combined.match(/^(?:CMD|ENTRYPOINT)\s+(.+)$/i);
        if (dockerCmd) {
          const spec = extractWorkerCliSpec(dockerCmd[1]);
          if (spec.isWorkerCmd) {
            const stem = fileName.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'dockerfile';
            const dirLabel = cfgFile.path.includes('/') ? cfgFile.path.split('/').slice(-2, -1)[0] : '';
            const workerLabel = dirLabel ? `${dirLabel}-${stem}` : stem;
            workerConfigs.push({
              workerId: sanitizeId(`celery-worker-${workerLabel}`),
              workerName: `Celery Worker (${dirLabel || fileName})`,
              appSpec: spec.appSpec,
              queues: spec.queues,
              hasExplicitQueuesFlag: spec.hasExplicitQueuesFlag,
              hasDynamicQueues: spec.hasDynamicQueues,
              filePath: cfgFile.path,
              line: startLine,
              snippet: combined,
              extractionMethod: 'Dockerfile Celery Worker Command',
            });
          }
        }
      }
    } else if (isProcfile) {
      for (let i = 0; i < lines.length; i++) {
        const pm = lines[i].trim().match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
        if (pm) {
          const spec = extractWorkerCliSpec(pm[2]);
          if (spec.isWorkerCmd) {
            workerConfigs.push({
              workerId: sanitizeId(`celery-worker-${pm[1]}`),
              workerName: `Celery Worker (${pm[1]})`,
              appSpec: spec.appSpec,
              queues: spec.queues,
              hasExplicitQueuesFlag: spec.hasExplicitQueuesFlag,
              hasDynamicQueues: spec.hasDynamicQueues,
              filePath: cfgFile.path,
              line: i + 1,
              snippet: lines[i].trim(),
              extractionMethod: 'Procfile Celery Worker Command',
            });
          }
        }
      }
    } else if (isSupervisorOrIni) {
      let currentProg = 'worker';
      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        const progMatch = trimmed.match(/^\[program:([^\]]+)\]$/i);
        if (progMatch) {
          currentProg = progMatch[1].trim();
          continue;
        }
        const cmdMatch = trimmed.match(/^command\s*=\s*(.+)$/i);
        if (cmdMatch) {
          const spec = extractWorkerCliSpec(cmdMatch[1]);
          if (spec.isWorkerCmd) {
            workerConfigs.push({
              workerId: sanitizeId(`celery-worker-${currentProg}`),
              workerName: `Celery Worker (${currentProg})`,
              appSpec: spec.appSpec,
              queues: spec.queues,
              hasExplicitQueuesFlag: spec.hasExplicitQueuesFlag,
              hasDynamicQueues: spec.hasDynamicQueues,
              filePath: cfgFile.path,
              line: i + 1,
              snippet: trimmed,
              extractionMethod: 'Supervisord Celery Worker Command',
            });
          }
        }
      }
    } else if (isShell) {
      for (let i = 0; i < lines.length; i++) {
        let combined = lines[i].trim();
        if (!combined || combined.startsWith('#')) continue;
        const startLine = i + 1;
        while (combined.endsWith('\\') && i + 1 < lines.length) {
          combined = combined.slice(0, -1).trim() + ' ' + lines[++i].trim();
        }
        const spec = extractWorkerCliSpec(combined);
        if (spec.isWorkerCmd) {
          const stem = fileName.replace(/\.sh$/, '');
          workerConfigs.push({
            workerId: sanitizeId(`celery-worker-${stem}`),
            workerName: `Celery Worker (${stem})`,
            appSpec: spec.appSpec,
            queues: spec.queues,
            hasExplicitQueuesFlag: spec.hasExplicitQueuesFlag,
            hasDynamicQueues: spec.hasDynamicQueues,
            filePath: cfgFile.path,
            line: startLine,
            snippet: combined,
            extractionMethod: 'Shell Script Celery Worker Command',
          });
        }
      }
    }
  }

  // Also include programmatic worker_main / celery.start calls from non-test Python files
  for (const pf of parsedFiles) {
    const isTest = pf.filePath.toLowerCase().includes('/test/') || pf.filePath.toLowerCase().includes('test_') || pf.filePath.toLowerCase().endsWith('_test.py');
    if (isTest) continue;
    const stem = pf.filePath.split('/').pop()?.replace(/\.py$/, '') || 'module';
    const serviceId = sanitizeId(`${stem}-service`);
    for (const wm of pf.celeryWorkerMains) {
      if (wm.hasDynamicArgs) {
        unresolvedSymbols.push({
          symbol: `${wm.appVar || 'celery'}.worker_main`,
          sourceFile: pf.filePath,
          reason: 'Dynamic worker_main/start argument list cannot be statically resolved to queue subscriptions',
        });
        continue;
      }
      const spec = extractWorkerCliSpec(`celery worker ${wm.argsText}`);
      if (spec.isWorkerCmd) {
        workerConfigs.push({
          workerId: serviceId,
          workerName: formatComponentName(stem) + (stem.includes('service') ? '' : ' Service'),
          appSpec: spec.appSpec || wm.appVar,
          queues: spec.queues,
          hasExplicitQueuesFlag: spec.hasExplicitQueuesFlag,
          hasDynamicQueues: spec.hasDynamicQueues,
          filePath: pf.filePath,
          line: wm.line,
          snippet: wm.snippet,
          extractionMethod: 'Python Programmatic Worker Entrypoint',
        });
      }
    }
  }

  const nonTestParsed = parsedFiles.filter((pf) => {
    const low = pf.filePath.toLowerCase();
    return !(low.includes('/test/') || low.includes('test_') || low.endsWith('_test.py'));
  });

  const hasRepoCeleryEvidence =
    manifestDeps.some((d) => d.toLowerCase() === 'celery') ||
    workerConfigs.length > 0 ||
    standaloneEnvBrokerUrls.length > 0 ||
    standaloneEnvDefaultQueues.length > 0 ||
    nonTestParsed.some(
      (pf) =>
        pf.imports.some((i) => i.module === 'celery' || i.module.startsWith('celery.')) ||
        pf.celeryApps.length > 0 ||
        pf.celeryTasks.length > 0 ||
        !!pf.celeryStandaloneConfigs.defaultQueue ||
        pf.celeryStandaloneConfigs.routeConfigs.length > 0 ||
        pf.celeryStandaloneConfigs.declaredQueues.length > 0
    );

  // 3. Register Entities for Python Services, Frameworks, and Models
  for (const pf of nonTestParsed) {
    const stem = pf.filePath.split('/').pop()?.replace(/\.py$/, '') || 'module';
    const serviceId = sanitizeId(`${stem}-service`);
    fileToEntityId.set(pf.filePath, serviceId);

    // Framework and artifact classification for this file
    const lowerStem = stem.toLowerCase();
    const isFastApi = pf.endpoints.length > 0 || pf.imports.some((i) => i.module === 'fastapi');
    const isFlask = pf.imports.some((i) => i.module === 'flask');
    const hasCelery =
      pf.imports.some((i) => i.module === 'celery' || i.module.startsWith('celery.')) ||
      pf.celeryApps.length > 0 ||
      pf.celeryTasks.length > 0 ||
      (hasRepoCeleryEvidence && pf.celeryDispatches.length > 0);
    const hasGrpcServer = pf.imports.some((i) => i.module === 'grpc') && pf.filePath.toLowerCase().includes('server');
    const isProtoStub = /(?:_pb2(?:_grpc)?)$/.test(lowerStem);
    const isUtilityStem = /^(?:logger|logging|utils?|helpers?|constants?)$/.test(lowerStem);

    let entityType: EntityType = 'Service';
    let role = 'service';
    let tech = isFastApi ? 'Python / FastAPI' : isFlask ? 'Python / Flask' : hasCelery ? 'Python / Celery' : hasGrpcServer ? 'Python / gRPC Server' : 'Python';

    if (isProtoStub) {
      entityType = 'Library';
      role = 'generated';
      tech = 'Generated Protobuf / gRPC Stub';
    } else if (isUtilityStem && !isFastApi && !isFlask && !hasCelery && !hasGrpcServer) {
      entityType = 'Library';
      role = 'utility';
      tech = 'Python Utility / Logger';
    }

    const extraMeta: Record<string, any> = { filePath: pf.filePath, language: 'Python', role };
    if (pf.celeryTasks.length > 0) {
      extraMeta.celeryTaskModule = true;
      extraMeta.celeryTasks = pf.celeryTasks.map((t) => ({
        functionName: t.functionName,
        taskName: t.taskName,
        decoratorKind: t.decoratorKind,
        bind: t.bind,
        ...(t.queue ? { queue: t.queue } : {}),
        line: t.line,
      }));
    }

    registerEntity({
      id: serviceId,
      name: formatComponentName(stem) + (stem.includes('service') ? '' : ' Service'),
      type: entityType,
      technology: tech,
      source: 'Detected',
      description: `${tech} component defined in ${pf.filePath}`,
      metadata: extraMeta,
      sourceEvidence: {
        file: pf.filePath,
        line: 1,
        snippet: pf.imports[0]?.rawStatement || `File: ${pf.filePath}`,
        description: `Python Component "${stem}" in ${pf.filePath}`,
        method: 'Python AST File Parser',
        confidence: 'HIGH',
      },
    });

    // Register SQLAlchemy Models as Database tables (PY-07)
    for (const cls of pf.classes) {
      if (cls.tableName) {
        const tableId = sanitizeId(`db-table-${cls.tableName}`);
        registerEntity({
          id: tableId,
          name: `${cls.tableName} Table`,
          type: 'Database',
          technology: 'SQLAlchemy / Relational Table',
          source: 'Detected',
          description: `SQLAlchemy ORM table model for "${cls.tableName}" in ${pf.filePath}`,
          metadata: { filePath: pf.filePath, tableName: cls.tableName },
          sourceEvidence: {
            file: pf.filePath,
            line: cls.startLine,
            lineEnd: cls.endLine,
            lineRange: cls.lineRange,
            snippet: cls.snippet,
            description: `SQLAlchemy Table "${cls.tableName}"`,
            method: 'SQLAlchemy Model Extractor',
            confidence: 'HIGH',
          },
        });
        registerRel(
          serviceId,
          tableId,
          'QUERIES',
          'SQLAlchemy ORM',
          pf.filePath,
          cls.snippet,
          cls.startLine,
          'SQLAlchemy Model Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          cls.endLine,
          cls.lineRange
        );
      }
    }

    // Register REST API Endpoints (PY-05, PY-06)
    for (const ep of pf.endpoints) {
      const canonicalEp = canonicalApiEndpointId(ep.verb, ep.path);
      const apiId = canonicalEp.id;
      registerEntity({
        id: apiId,
        name: `${canonicalEp.method} ${canonicalEp.route}`,
        type: 'API',
        technology: isFastApi ? 'FastAPI Endpoint' : 'Flask Endpoint',
        source: 'Detected',
        description: `HTTP ${canonicalEp.method} route exposed by ${stem} in ${pf.filePath}`,
        metadata: { filePath: pf.filePath, endpoint: canonicalEp.route, method: canonicalEp.method, canonicalKey: `${canonicalEp.method} ${canonicalEp.route}`, handler: ep.handlerName },
        sourceEvidence: {
          file: pf.filePath,
          line: ep.line,
          snippet: ep.snippet,
          description: `HTTP ${canonicalEp.method} route "${canonicalEp.route}" in ${pf.filePath}`,
          method: 'Python Route Decorator Extractor',
          confidence: 'HIGH',
        },
      });
      registerRel(
        serviceId,
        apiId,
        'EXPOSES',
        'HTTP Endpoint',
        pf.filePath,
        ep.snippet,
        ep.line,
        'Python Route Decorator Extractor',
        'HIGH'
      );
    }

    // Log unresolved dynamic imports (PY-11)
    for (const dyn of pf.unresolvedDynamicImports) {
      unresolvedSymbols.push({
        symbol: 'dynamic_import',
        sourceFile: pf.filePath,
        reason: dyn.reason,
      });
    }
  }

  // 3b. Workstream B — Celery Task Registry, Queue Routing, Dispatch (PUBLISHES), & Worker Subscriptions (SUBSCRIBES)
  const celeryRegistrations: CeleryRegistrationRecord[] = [];
  const asyncSuppressedImports = new Map<string, Set<string>>(); // callerFile -> Set<targetFile>
  const verifiedCeleryDispatchSites = new Set<string>(); // `${filePath}#${line}#${kind}#${shortTarget}`
  const celeryDispatchSiteKey = (filePath: string, line: number, kind: string, shortTarget: string) =>
    `${filePath}#${line}#${kind}#${shortTarget}`;
  const getDispatchShortTarget = (ds: CeleryDispatchSite) =>
    ds.kind === 'send_task' ? ds.appVar || '' : ds.taskRef.includes('.') ? ds.taskRef.split('.').pop()! : ds.taskRef;
  const parsedByPath = new Map(nonTestParsed.map((pf) => [pf.filePath, pf]));

  if (hasRepoCeleryEvidence) {
    interface MergedCeleryApp {
      key: string; // `${filePath}#${appVar}`
      decl: CeleryAppDecl;
      ownerFile: ParsedPythonFile;
      defaultQueue?: string;
      defaultQueueDynamic: boolean;
      routeConfigs: CeleryRouteConfig[];
      hasDynamicRouter: boolean;
      hasDynamicDiscovery: boolean;
      declaredQueues: Set<string>;
      registeredTaskKeys: Set<string>; // `${filePath}#${line}#${functionName}`
      registeredModulePaths: Set<string>;
      brokerUrl?: string;
      brokerConfigStatus: 'STATIC' | 'DYNAMIC_OR_ENV' | 'MISSING';
    }

    const taskKey = (t: CeleryTaskDecl) => `${t.filePath}#${t.line}#${t.functionName}`;
    const allTasks = nonTestParsed.flatMap((pf) => pf.celeryTasks);
    const mergedApps: MergedCeleryApp[] = [];
    const appByKey = new Map<string, MergedCeleryApp>();

    const moduleSpecToFile = (refFile: ParsedPythonFile, modSpec: string): ParsedPythonFile | undefined => {
      const cleanMod = modSpec.split(':')[0].trim();
      if (!cleanMod) return undefined;
      const synthImp: PythonImportDecl = {
        rawStatement: cleanMod,
        module: cleanMod,
        items: [],
        isFromImport: false,
        level: 0,
        line: 1,
      };
      const r = resolver.resolveImport(refFile, synthImp);
      if (!r.isExternal && r.targetFile && parsedByPath.has(r.targetFile.filePath)) {
        return r.targetFile;
      }
      return undefined;
    };

    const standaloneCfgFiles = nonTestParsed.filter(
      (pf) =>
        pf.celeryApps.length === 0 &&
        (pf.celeryStandaloneConfigs.defaultQueue ||
          pf.celeryStandaloneConfigs.defaultQueueDynamic ||
          pf.celeryStandaloneConfigs.routeConfigs.length > 0 ||
          pf.celeryStandaloneConfigs.hasDynamicRouter ||
          pf.celeryStandaloneConfigs.brokerUrl ||
          pf.celeryStandaloneConfigs.brokerConfigStatus === 'DYNAMIC_OR_ENV' ||
          pf.celeryStandaloneConfigs.importsModules.length > 0 ||
          pf.celeryStandaloneConfigs.declaredQueues.length > 0)
    );

    for (const pf of nonTestParsed) {
      for (const decl of pf.celeryApps) {
        const key = `${pf.filePath}#${decl.appVar}`;
        const mApp: MergedCeleryApp = {
          key,
          decl,
          ownerFile: pf,
          defaultQueue: decl.defaultQueue ?? pf.celeryStandaloneConfigs.defaultQueue,
          defaultQueueDynamic: Boolean(decl.defaultQueueDynamic || pf.celeryStandaloneConfigs.defaultQueueDynamic),
          routeConfigs: [...decl.routeConfigs, ...pf.celeryStandaloneConfigs.routeConfigs],
          hasDynamicRouter: Boolean(decl.hasDynamicRouter || pf.celeryStandaloneConfigs.hasDynamicRouter),
          hasDynamicDiscovery: Boolean(decl.hasDynamicDiscovery || pf.unresolvedDynamicImports.length > 0),
          declaredQueues: new Set([...decl.declaredQueues, ...pf.celeryStandaloneConfigs.declaredQueues]),
          registeredTaskKeys: new Set(),
          registeredModulePaths: new Set([pf.filePath]),
          brokerUrl: decl.brokerUrl ?? pf.celeryStandaloneConfigs.brokerUrl,
          brokerConfigStatus:
            decl.brokerConfigStatus !== 'MISSING'
              ? decl.brokerConfigStatus
              : pf.celeryStandaloneConfigs.brokerConfigStatus || 'MISSING',
        };

        // Merge static config_from_object modules on this app
        for (const cfgRef of pf.celeryConfigObjects.filter((c) => c.appVar === decl.appVar)) {
          if (cfgRef.isDynamic) {
            mApp.hasDynamicDiscovery = true;
            mApp.hasDynamicRouter = true;
          } else if (cfgRef.moduleName) {
            const cfgTarget = moduleSpecToFile(pf, cfgRef.moduleName);
            if (cfgTarget) {
              const sc = cfgTarget.celeryStandaloneConfigs;
              if (sc.defaultQueue) mApp.defaultQueue = sc.defaultQueue;
              if (sc.defaultQueueDynamic) mApp.defaultQueueDynamic = true;
              mApp.routeConfigs.push(...sc.routeConfigs);
              if (sc.hasDynamicRouter) mApp.hasDynamicRouter = true;
              if (sc.brokerUrl) {
                mApp.brokerUrl = sc.brokerUrl;
                mApp.brokerConfigStatus = 'STATIC';
              } else if (sc.brokerConfigStatus === 'DYNAMIC_OR_ENV') {
                mApp.brokerConfigStatus = 'DYNAMIC_OR_ENV';
              }
              sc.declaredQueues.forEach((q) => mApp.declaredQueues.add(q));
              decl.importsModules.push(...sc.importsModules);
            }
          }
        }

        // Resolve included/imported modules on this Celery app
        for (const modName of [...decl.includeModules, ...decl.importsModules]) {
          const target = moduleSpecToFile(pf, modName);
          if (target) mApp.registeredModulePaths.add(target.filePath);
        }
        for (const pkg of decl.autodiscoverPackages) {
          const pkgSlash = pkg.replace(/\./g, '/').replace(/\/$/, '');
          for (const cand of nonTestParsed) {
            const norm = cand.filePath.replace(/\\/g, '/');
            if (
              norm === `${pkgSlash}/tasks.py` ||
              norm.endsWith(`/${pkgSlash}/tasks.py`) ||
              norm.startsWith(`${pkgSlash}/`) ||
              norm.includes(`/${pkgSlash}/`)
            ) {
              mApp.registeredModulePaths.add(cand.filePath);
            }
          }
        }

        mergedApps.push(mApp);
        appByKey.set(key, mApp);
      }
    }

    // If standalone config exists without explicit Celery(...) app and there is a single app, apply standalone settings
    if (mergedApps.length === 1 && standaloneCfgFiles.length === 1) {
      const onlyApp = mergedApps[0];
      const sc = standaloneCfgFiles[0].celeryStandaloneConfigs;
      if (!onlyApp.defaultQueue && sc.defaultQueue) onlyApp.defaultQueue = sc.defaultQueue;
      if (sc.defaultQueueDynamic) onlyApp.defaultQueueDynamic = true;
      onlyApp.routeConfigs.push(...sc.routeConfigs);
      if (sc.hasDynamicRouter) onlyApp.hasDynamicRouter = true;
      sc.declaredQueues.forEach((q) => onlyApp.declaredQueues.add(q));
    }

    const matchesWorkerAppSpec = (appSpec: string, mApp: MergedCeleryApp): boolean => {
      const cleanSpec = appSpec.trim();
      const modPart = cleanSpec.split(':')[0];
      const attrPart = cleanSpec.includes(':') ? cleanSpec.split(':')[1] : undefined;
      const modMatch =
        mApp.ownerFile.moduleName === modPart ||
        mApp.ownerFile.moduleName.endsWith(`.${modPart}`) ||
        (mApp.decl.appName && mApp.decl.appName === modPart);
      if (!modMatch) return false;
      return attrPart ? mApp.decl.appVar === attrPart : true;
    };

    // Enrich apps using associated Compose worker env or standalone .env ONLY when Python did not statically configure defaultQueue/brokerUrl
    for (const mApp of mergedApps) {
      const associatedWorkers = workerConfigs.filter((wc) => {
        if (!wc.composeServiceId) return false;
        if (wc.appSpec) return matchesWorkerAppSpec(wc.appSpec, mApp);
        return mergedApps.length === 1;
      });

      if (!mApp.brokerUrl && mApp.brokerConfigStatus === 'MISSING') {
        const wBrokers = Array.from(new Set(associatedWorkers.map((w) => w.envBrokerUrl).filter((x): x is string => Boolean(x))));
        const wBrokerDyn = associatedWorkers.some((w) => w.envBrokerDynamic);
        if (wBrokerDyn || wBrokers.length > 1) {
          mApp.brokerConfigStatus = 'DYNAMIC_OR_ENV';
        } else if (wBrokers.length === 1) {
          mApp.brokerUrl = wBrokers[0];
          mApp.brokerConfigStatus = 'STATIC';
        } else if (hasStandaloneEnvDynamicBroker || standaloneEnvBrokerUrls.length > 1) {
          mApp.brokerConfigStatus = 'DYNAMIC_OR_ENV';
        } else if (standaloneEnvBrokerUrls.length === 1) {
          mApp.brokerUrl = standaloneEnvBrokerUrls[0];
          mApp.brokerConfigStatus = 'STATIC';
        }
      }

      if (!mApp.defaultQueue && !mApp.defaultQueueDynamic) {
        const wQueues = Array.from(new Set(associatedWorkers.map((w) => w.envDefaultQueue).filter((x): x is string => Boolean(x))));
        const wQueueDyn = associatedWorkers.some((w) => w.envDefaultQueueDynamic);
        if (wQueueDyn || wQueues.length > 1) {
          mApp.defaultQueueDynamic = true;
        } else if (wQueues.length === 1) {
          mApp.defaultQueue = wQueues[0];
        } else if (hasStandaloneEnvDynamicDefault || standaloneEnvDefaultQueues.length > 1) {
          mApp.defaultQueueDynamic = true;
        } else if (standaloneEnvDefaultQueues.length === 1) {
          mApp.defaultQueue = standaloneEnvDefaultQueues[0];
        }
      }
    }

    // Resolve each file's imported Celery apps & imported task declarations
    const resolveImportedAppInFile = (pf: ParsedPythonFile, receiverExpr: string): MergedCeleryApp | undefined => {
      const local = appByKey.get(`${pf.filePath}#${receiverExpr}`);
      if (local) return local;

      if (receiverExpr.includes('.')) {
        const parts = receiverExpr.split('.');
        const modAlias = parts.slice(0, -1).join('.');
        const attrName = parts[parts.length - 1];
        for (const imp of pf.imports) {
          const matchesAlias = imp.items.some((it) => (it.alias || it.name) === modAlias) || imp.module === modAlias;
          if (!matchesAlias) continue;
          const res = resolver.resolveImport(pf, imp);
          if (res.isExternal || !res.targetFile) continue;
          const exact = appByKey.get(`${res.targetFile.filePath}#${attrName}`);
          if (exact) return exact;
        }
      }

      for (const imp of pf.imports) {
        const res = resolver.resolveImport(pf, imp);
        if (res.isExternal || !res.targetFile) continue;
        const tf = res.targetFile;
        for (const it of imp.items) {
          if ((it.alias || it.name) === receiverExpr) {
            const exact = appByKey.get(`${tf.filePath}#${it.name}`);
            if (exact) return exact;
          }
        }
        if (imp.module === receiverExpr && tf.celeryApps.length === 1) {
          return appByKey.get(`${tf.filePath}#${tf.celeryApps[0].appVar}`);
        }
      }
      return undefined;
    };

    const isCeleryCurrentAppSymbol = (pf: ParsedPythonFile, receiverExpr: string): boolean => {
      if (!receiverExpr || receiverExpr.includes('.')) return false;
      return pf.imports.some(
        (imp) =>
          (imp.module === 'celery' || imp.module.startsWith('celery.')) &&
          imp.items.some((it) => it.name === 'current_app' && (it.alias || it.name) === receiverExpr)
      );
    };

    // Populate each app's static local task registry (_tasks)
    for (const mApp of mergedApps) {
      for (const task of allTasks) {
        const taskFile = parsedByPath.get(task.filePath);
        if (!taskFile) continue;
        if (task.decoratorKind === 'app.task' && task.appVar) {
          const ownerApp = resolveImportedAppInFile(taskFile, task.appVar);
          if (ownerApp?.key === mApp.key) {
            mApp.registeredTaskKeys.add(taskKey(task));
          }
        } else if (task.decoratorKind === 'shared_task') {
          if (mApp.registeredModulePaths.has(task.filePath)) {
            mApp.registeredTaskKeys.add(taskKey(task));
          }
        }
      }
      // Also record tasks imported directly into app's ownerFile
      for (const imp of mApp.ownerFile.imports) {
        const res = resolver.resolveImport(mApp.ownerFile, imp);
        if (!res.isExternal && res.targetFile) {
          for (const task of res.targetFile.celeryTasks) {
            if (
              imp.items.some((it) => it.name === '*' || it.name === task.functionName) ||
              !imp.isFromImport
            ) {
              if (task.decoratorKind === 'shared_task' || !task.appVar) {
                mApp.registeredTaskKeys.add(taskKey(task));
              } else {
                const ownerApp = resolveImportedAppInFile(res.targetFile, task.appVar);
                if (ownerApp?.key === mApp.key) mApp.registeredTaskKeys.add(taskKey(task));
              }
            }
          }
        }
      }

      const regNames = Array.from(mApp.registeredTaskKeys)
        .map((k) => allTasks.find((t) => taskKey(t) === k)?.taskName)
        .filter((x): x is string => Boolean(x));

      const regRecord: CeleryRegistrationRecord = {
        appVar: mApp.decl.appVar,
        appName: mApp.decl.appName,
        filePath: mApp.ownerFile.filePath,
        includeModules: [...mApp.decl.includeModules],
        autodiscoverPackages: [...mApp.decl.autodiscoverPackages],
        importsModules: [...mApp.decl.importsModules],
        registeredTaskNames: regNames,
        brokerConfigStatus: mApp.brokerConfigStatus,
        ...(mApp.brokerUrl ? { brokerUrl: mApp.brokerUrl } : {}),
      };
      celeryRegistrations.push(regRecord);

      const appServiceId = fileToEntityId.get(mApp.ownerFile.filePath);
      if (appServiceId && entityMap.has(appServiceId)) {
        const ent = entityMap.get(appServiceId)!;
        const prevRegs: CeleryRegistrationRecord[] = Array.isArray(ent.metadata?.celeryRegistrations)
          ? ent.metadata!.celeryRegistrations
          : [];
        ent.metadata = {
          ...(ent.metadata || {}),
          celeryRegistrations: [...prevRegs, regRecord],
          brokerConfigStatus: mApp.brokerConfigStatus,
          ...(mApp.brokerUrl ? { brokerUrl: mApp.brokerUrl } : {}),
        };
      }
    }

    const ensureLogicalQueueEntity = (
      queueName: string,
      evidenceFile: string,
      evidenceLine: number,
      evidenceSnippet: string,
      method: string,
      mApp?: MergedCeleryApp
    ): string => {
      const queueId = `celery-queue-${sanitizeId(queueName)}`;
      registerEntity({
        id: queueId,
        name: `Celery Queue (${queueName})`,
        type: 'Module',
        technology: 'Message Queue Channel',
        source: 'Detected',
        description: `Logical Celery message queue "${queueName}"`,
        component_category: 'SOURCE_MODULE',
        is_runtime_component: false,
        operational_spof_eligible: false,
        classification_reason: `Logical asynchronous message queue channel (${queueName}); not an independent runtime process.`,
        metadata: {
          role: 'queue',
          queueName,
          ...(mApp?.brokerUrl ? { brokerUrl: mApp.brokerUrl } : {}),
          ...(mApp?.brokerConfigStatus ? { brokerConfigStatus: mApp.brokerConfigStatus } : {}),
        },
        sourceEvidence: {
          file: evidenceFile,
          line: evidenceLine,
          snippet: evidenceSnippet,
          description: `Celery Queue "${queueName}"`,
          method,
          confidence: 'HIGH',
        },
      });
      return queueId;
    };

    const emitCeleryRel = (
      sourceId: string,
      targetId: string,
      type: 'PUBLISHES' | 'SUBSCRIBES',
      protocol: string,
      filePath: string,
      snippet: string,
      line: number,
      method: string,
      confidence: EvidenceConfidence
    ) => {
      if (type === 'PUBLISHES') {
        celeryPublishTargetsByFileLine.set(`${filePath}:${line}`, targetId);
      }
      registerRel(
        sourceId,
        targetId,
        type,
        protocol,
        filePath,
        snippet,
        line,
        method,
        confidence,
        'RESOLVED_INTERNAL',
        line,
        `${line}`
      );
    };

    const evaluateTaskRoutes = (
      routeConfigs: CeleryRouteConfig[],
      hasDynamicRouter: boolean,
      candidates: string[],
      symbolLabel: string
    ): { status: 'FOUND'; queue: string } | { status: 'NONE' } | { status: 'UNRESOLVED'; reason: string } => {
      const foundQueues = new Set<string>();
      for (const rc of routeConfigs) {
        if (rc.kind === 'ordered') {
          for (const rule of rc.rules) {
            if (matchCeleryRoutePattern(rule.pattern, candidates)) {
              if (rule.hasDynamicQueue || !rule.queue) {
                return {
                  status: 'UNRESOLVED',
                  reason: `Dynamic queue target in ordered task_routes rule "${rule.pattern}" for "${symbolLabel}"`,
                };
              }
              foundQueues.add(rule.queue);
              break; // Ordered router sequence takes the first matching rule
            }
          }
        } else {
          // Dictionary format: never infer precedence from declaration order when >= 2 patterns overlap
          const matches = rc.rules.filter((rule) => matchCeleryRoutePattern(rule.pattern, candidates));
          if (matches.length > 1) {
            return {
              status: 'UNRESOLVED',
              reason: `Overlapping patterns [${matches.map((m) => m.pattern).join(', ')}] in dictionary task_routes for "${symbolLabel}" cannot rely on source declaration order`,
            };
          }
          if (matches.length === 1) {
            if (matches[0].hasDynamicQueue || !matches[0].queue) {
              return {
                status: 'UNRESOLVED',
                reason: `Dynamic queue target in dict task_routes rule "${matches[0].pattern}" for "${symbolLabel}"`,
              };
            }
            foundQueues.add(matches[0].queue);
          }
        }
      }

      if (foundQueues.size > 1) {
        return {
          status: 'UNRESOLVED',
          reason: `Conflicting static task_routes queues [${Array.from(foundQueues).join(', ')}] for "${symbolLabel}"`,
        };
      }
      if (foundQueues.size === 1) {
        return { status: 'FOUND', queue: Array.from(foundQueues)[0] };
      }
      if (hasDynamicRouter) {
        return {
          status: 'UNRESOLVED',
          reason: `Dynamic or non-literal task_routes expression prevents static route resolution for "${symbolLabel}"`,
        };
      }
      return { status: 'NONE' };
    };

    const resolveImportedTaskInFile = (pf: ParsedPythonFile, taskRef: string): { task?: CeleryTaskDecl; ambiguous?: boolean } => {
      // 1. Direct local definition in same file
      if (!taskRef.includes('.')) {
        const localTask = pf.celeryTasks.find((t) => t.functionName === taskRef);
        if (localTask) return { task: localTask };
      }

      // 2. Imported via `from mod import task_fn [as alias]` or `import mod; mod.task_fn`
      if (taskRef.includes('.')) {
        const parts = taskRef.split('.');
        const modAlias = parts.slice(0, -1).join('.');
        const fnName = parts[parts.length - 1];
        for (const imp of pf.imports) {
          const matchesAlias = imp.items.some((it) => (it.alias || it.name) === modAlias) || imp.module === modAlias;
          if (!matchesAlias) continue;
          const res = resolver.resolveImport(pf, imp);
          if (!res.isExternal && res.targetFile) {
            const match = res.targetFile.celeryTasks.find((t) => t.functionName === fnName);
            if (match) return { task: match };
          }
        }
      } else {
        for (const imp of pf.imports) {
          if (!imp.isFromImport) continue;
          const matchedItem = imp.items.find((it) => (it.alias || it.name) === taskRef);
          if (!matchedItem) continue;
          const res = resolver.resolveImport(pf, imp);
          if (!res.isExternal && res.targetFile) {
            const match = res.targetFile.celeryTasks.find((t) => t.functionName === matchedItem.name);
            if (match) return { task: match };
          }
        }
      }
      return {};
    };

    // Build imported module/symbol sets per caller file to check async-only CALLS suppression
    const asyncTaskDispatchedFiles = new Map<string, Map<string, Set<string>>>(); // callerFile -> targetFile -> Set<taskFnNames>
    const asyncAppDispatchedFiles = new Map<string, Set<string>>(); // callerFile -> Set<appOwnerFile>

    const resolveAppQueueForTask = (
      app: MergedCeleryApp,
      candidates: string[],
      symbolLabel: string
    ): { status: 'FOUND'; queue: string; confidence: EvidenceConfidence; method: string } | { status: 'UNRESOLVED'; reason: string } => {
      const routeRes = evaluateTaskRoutes(app.routeConfigs, app.hasDynamicRouter, candidates, symbolLabel);
      if (routeRes.status === 'UNRESOLVED') {
        return { status: 'UNRESOLVED', reason: routeRes.reason };
      }
      if (routeRes.status === 'FOUND') {
        return { status: 'FOUND', queue: routeRes.queue, confidence: 'HIGH', method: 'Celery task_routes Config' };
      }
      if (app.defaultQueueDynamic) {
        return {
          status: 'UNRESOLVED',
          reason: `Dynamic task_default_queue on Celery app "${app.decl.appVar}" prevents static queue resolution`,
        };
      }
      if (app.defaultQueue) {
        return { status: 'FOUND', queue: app.defaultQueue, confidence: 'HIGH', method: 'Celery task_default_queue Config' };
      }
      return { status: 'FOUND', queue: 'celery', confidence: 'MEDIUM', method: 'Celery Implicit Default Queue' };
    };

    // 3b-i. Process all Producer Dispatches (PUBLISHES)
    for (const pf of nonTestParsed) {
      const producerId = fileToEntityId.get(pf.filePath);
      if (!producerId) continue;

      const fileHasCeleryImportsOrApps =
        pf.imports.some((i) => i.module === 'celery' || i.module.startsWith('celery.')) ||
        pf.celeryApps.length > 0 ||
        pf.celeryTasks.length > 0;

      for (const ds of pf.celeryDispatches) {
        if (ds.kind === 'delay' || ds.kind === 'apply_async') {
          if (ds.hasDynamicQueue) {
            verifiedCeleryDispatchSites.add(celeryDispatchSiteKey(pf.filePath, ds.line, ds.kind, getDispatchShortTarget(ds)));
            unresolvedSymbols.push({
              symbol: ds.snippet,
              sourceFile: pf.filePath,
              reason: 'Dynamic queue expression in Celery dispatch cannot be statically resolved',
            });
            continue;
          }

          const { task } = resolveImportedTaskInFile(pf, ds.taskRef);
          let candidateApps: MergedCeleryApp[] = [];
          if (task) {
            const taskFile = parsedByPath.get(task.filePath);
            if (task.decoratorKind === 'app.task' && task.appVar && taskFile) {
              const ownerApp = resolveImportedAppInFile(taskFile, task.appVar);
              if (ownerApp) candidateApps = [ownerApp];
            }
            if (candidateApps.length === 0) {
              candidateApps = mergedApps.filter((a) => a.registeredTaskKeys.has(taskKey(task)));
            }
            if (candidateApps.length === 0 && mergedApps.length === 1) {
              candidateApps = [mergedApps[0]];
            }

            verifiedCeleryDispatchSites.add(celeryDispatchSiteKey(pf.filePath, ds.line, ds.kind, getDispatchShortTarget(ds)));
            if (!asyncTaskDispatchedFiles.has(pf.filePath)) {
              asyncTaskDispatchedFiles.set(pf.filePath, new Map());
            }
            const byTarget = asyncTaskDispatchedFiles.get(pf.filePath)!;
            if (!byTarget.has(task.filePath)) byTarget.set(task.filePath, new Set());
            byTarget.get(task.filePath)!.add(task.functionName);
          } else {
            if (fileHasCeleryImportsOrApps || mergedApps.length === 1) {
              verifiedCeleryDispatchSites.add(celeryDispatchSiteKey(pf.filePath, ds.line, ds.kind, getDispatchShortTarget(ds)));
            }
            if (mergedApps.length === 1) {
              candidateApps = [mergedApps[0]];
            }
          }

          const targetApp: MergedCeleryApp | undefined = candidateApps.length === 1 ? candidateApps[0] : undefined;
          let queueName: string | undefined;
          let confidence: EvidenceConfidence = 'HIGH';
          let method = 'Celery Task Extractor';

          // Verified Path A precedence: explicit queue= > task.queue > task_routes > task_default_queue > implicit 'celery'
          if (ds.explicitQueue) {
            queueName = ds.explicitQueue;
            confidence = 'HIGH';
            method = 'Celery Dispatch Queue Argument';
          } else if (task?.hasDynamicQueue) {
            unresolvedSymbols.push({
              symbol: ds.snippet,
              sourceFile: pf.filePath,
              reason: `Task "${task.taskName}" uses a dynamic decorator queue= argument`,
            });
            continue;
          } else if (task?.queue) {
            queueName = task.queue;
            confidence = 'HIGH';
            method = 'Celery Task Decorator Queue';
          } else {
            const candidates = task
              ? Array.from(new Set([task.taskName, `${parsedByPath.get(task.filePath)?.moduleName}.${task.functionName}`, task.functionName]))
              : [ds.taskRef];

            if (candidateApps.length > 0) {
              const results = candidateApps.map((app) => ({ app, res: resolveAppQueueForTask(app, candidates, ds.taskRef) }));
              const unresolvedHit = results.find((r) => r.res.status === 'UNRESOLVED');
              const distinctQueues = Array.from(
                new Set(results.map((r) => (r.res.status === 'FOUND' ? r.res.queue : '')).filter(Boolean))
              );

              if (candidateApps.length > 1 && (unresolvedHit || distinctQueues.length > 1)) {
                unresolvedSymbols.push({
                  symbol: ds.snippet,
                  sourceFile: pf.filePath,
                  reason: `Ambiguous multi-app @shared_task routing for "${ds.taskRef}": registered across [${candidateApps
                    .map((a) => a.decl.appVar)
                    .join(', ')}] with conflicting or unresolved queues${
                    distinctQueues.length > 1 ? ` [${distinctQueues.join(', ')}]` : ''
                  }`,
                });
                continue;
              }
              if (unresolvedHit && unresolvedHit.res.status === 'UNRESOLVED') {
                unresolvedSymbols.push({ symbol: ds.snippet, sourceFile: pf.filePath, reason: unresolvedHit.res.reason });
                continue;
              }
              const firstFound = results[0].res;
              if (firstFound.status === 'FOUND') {
                queueName = firstFound.queue;
                confidence = firstFound.confidence;
                method = firstFound.method;
              }
            } else if (task && mergedApps.length > 1) {
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: `Cannot determine which Celery app owns @shared_task "${ds.taskRef}" across multiple apps`,
              });
              continue;
            } else if (task) {
              queueName = 'celery';
              confidence = 'MEDIUM';
              method = 'Celery Implicit Default Queue';
            } else {
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: `Unable to resolve Celery task target or queue configuration for "${ds.taskRef}"`,
              });
              continue;
            }
          }

          if (queueName) {
            const queueId = ensureLogicalQueueEntity(queueName, pf.filePath, ds.line, ds.snippet, method, targetApp);
            emitCeleryRel(producerId, queueId, 'PUBLISHES', 'Celery Task Queue', pf.filePath, ds.snippet, ds.line, method, confidence);
          }
        } else if (ds.kind === 'send_task') {
          // Path B: Verify receiver can be associated with a Celery app before treating as Celery dispatch
          const lookupExpr = ds.receiverPath || ds.appVar || '';
          let callerApp = lookupExpr ? resolveImportedAppInFile(pf, lookupExpr) : undefined;
          const isCurrentApp = !callerApp && lookupExpr ? isCeleryCurrentAppSymbol(pf, lookupExpr) : false;

          if (!callerApp && !isCurrentApp) {
            if (fileHasCeleryImportsOrApps || pf.unresolvedDynamicImports.length > 0) {
              verifiedCeleryDispatchSites.add(celeryDispatchSiteKey(pf.filePath, ds.line, ds.kind, getDispatchShortTarget(ds)));
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: `Cannot verify Celery app receiver "${lookupExpr || 'unknown'}" for send_task("${ds.taskRef || '?'}")`,
              });
            }
            continue;
          }

          verifiedCeleryDispatchSites.add(celeryDispatchSiteKey(pf.filePath, ds.line, ds.kind, getDispatchShortTarget(ds)));
          if (callerApp) {
            if (!asyncAppDispatchedFiles.has(pf.filePath)) {
              asyncAppDispatchedFiles.set(pf.filePath, new Set());
            }
            asyncAppDispatchedFiles.get(pf.filePath)!.add(callerApp.ownerFile.filePath);
          }

          if (ds.hasDynamicTaskName) {
            unresolvedSymbols.push({
              symbol: ds.snippet,
              sourceFile: pf.filePath,
              reason: 'Dynamic Celery task name expression in send_task() cannot be statically resolved to a queue',
            });
            continue;
          }
          if (ds.hasDynamicQueue) {
            unresolvedSymbols.push({
              symbol: ds.snippet,
              sourceFile: pf.filePath,
              reason: 'Dynamic queue expression in Celery dispatch cannot be statically resolved',
            });
            continue;
          }

          if (ds.explicitQueue) {
            const queueId = ensureLogicalQueueEntity(
              ds.explicitQueue,
              pf.filePath,
              ds.line,
              ds.snippet,
              'Celery send_task Queue Argument',
              callerApp
            );
            emitCeleryRel(
              producerId,
              queueId,
              'PUBLISHES',
              'Celery Task Queue',
              pf.filePath,
              ds.snippet,
              ds.line,
              'Celery send_task Queue Argument',
              'HIGH'
            );
            continue;
          }

          if (!callerApp && isCurrentApp) {
            if (mergedApps.length === 1) {
              callerApp = mergedApps[0];
            } else {
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: `Celery current_app.send_task("${ds.taskRef}") is ambiguous across ${mergedApps.length} Celery apps`,
              });
              continue;
            }
          }
          if (!callerApp) continue;

          // Check whether taskRef is provably registered in callerApp's local registry
          const matchingTasks = allTasks.filter((t) => t.taskName === ds.taskRef);
          const localRegisteredMatches = matchingTasks.filter((t) => callerApp!.registeredTaskKeys.has(taskKey(t)));
          const registeredStatus: 'YES' | 'NO' | 'UNKNOWN' =
            localRegisteredMatches.length > 0
              ? 'YES'
              : callerApp.hasDynamicDiscovery || pf.unresolvedDynamicImports.length > 0
              ? 'UNKNOWN'
              : 'NO';

          const routeRes = evaluateTaskRoutes(callerApp.routeConfigs, callerApp.hasDynamicRouter, [ds.taskRef], ds.taskRef);

          if (registeredStatus === 'UNKNOWN') {
            const hasConflictingRemoteTaskQueue = matchingTasks.some((t) => t.queue || t.hasDynamicQueue);
            const absentUnderDynamicDiscovery = matchingTasks.length === 0 && routeRes.status !== 'FOUND';
            if (hasConflictingRemoteTaskQueue || absentUnderDynamicDiscovery || routeRes.status === 'UNRESOLVED') {
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: absentUnderDynamicDiscovery
                  ? `Static analysis cannot confirm registration or decorator queue options for statically absent task "${ds.taskRef}" under dynamic discovery/imports on "${callerApp.decl.appVar}"; refusing implicit queue fallback`
                  : `Static analysis cannot prove whether "${ds.taskRef}" is registered in "${callerApp.decl.appVar}" local registry due to dynamic imports/discovery`,
              });
              continue;
            }
          }

          let queueName: string | undefined;
          let confidence: EvidenceConfidence = 'HIGH';
          let method = 'Celery send_task Extractor';

          if (registeredStatus === 'YES') {
            const distinctTaskQueues = Array.from(new Set(localRegisteredMatches.map((t) => t.queue).filter((q): q is string => Boolean(q))));
            if (localRegisteredMatches.some((t) => t.hasDynamicQueue) || distinctTaskQueues.length > 1) {
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: `Ambiguous or dynamic local-registry task queue for send_task("${ds.taskRef}")`,
              });
              continue;
            }
            if (distinctTaskQueues.length === 1) {
              queueName = distinctTaskQueues[0];
              confidence = 'HIGH';
              method = 'Celery send_task Local Registry Task Queue';
            }
          }

          if (!queueName) {
            if (routeRes.status === 'UNRESOLVED') {
              unresolvedSymbols.push({ symbol: ds.snippet, sourceFile: pf.filePath, reason: routeRes.reason });
              continue;
            }
            if (routeRes.status === 'FOUND') {
              queueName = routeRes.queue;
              confidence = 'HIGH';
              method = 'Celery task_routes Config';
            } else if (callerApp.defaultQueueDynamic) {
              unresolvedSymbols.push({
                symbol: ds.snippet,
                sourceFile: pf.filePath,
                reason: `Dynamic task_default_queue on "${callerApp.decl.appVar}" prevents static resolution for send_task("${ds.taskRef}")`,
              });
              continue;
            } else if (callerApp.defaultQueue) {
              queueName = callerApp.defaultQueue;
              confidence = 'HIGH';
              method = 'Celery task_default_queue Config';
            } else {
              queueName = 'celery';
              confidence = 'MEDIUM';
              method = 'Celery Implicit Default Queue';
            }
          }

          if (queueName) {
            const queueId = ensureLogicalQueueEntity(queueName, pf.filePath, ds.line, ds.snippet, method, callerApp);
            emitCeleryRel(producerId, queueId, 'PUBLISHES', 'Celery Task Queue', pf.filePath, ds.snippet, ds.line, method, confidence);
          }
        }
      }
    }

    // Check caller files importing Celery task/app modules strictly for async dispatch
    const allAsyncCallerPaths = new Set([
      ...asyncTaskDispatchedFiles.keys(),
      ...asyncAppDispatchedFiles.keys(),
    ]);

    for (const callerFilePath of allAsyncCallerPaths) {
      const callerFile = parsedByPath.get(callerFilePath);
      if (!callerFile) continue;
      const rawCallerContent = files.find((f) => f.path === callerFilePath)?.content || '';
      const codeLines = normalizePythonLines(stripTripleQuotedPythonContent(rawCallerContent)).map((x) =>
        maskInlinePythonStringLiterals(stripPythonComment(x.line))
      );

      const candidateTargetFiles = new Set<string>([
        ...(asyncTaskDispatchedFiles.get(callerFilePath)?.keys() || []),
        ...(asyncAppDispatchedFiles.get(callerFilePath) || []),
      ]);
      const asyncTaskFnsByTarget = asyncTaskDispatchedFiles.get(callerFilePath);

      for (const targetFilePath of candidateTargetFiles) {
        const targetFile = parsedByPath.get(targetFilePath);
        if (!targetFile) continue;
        const targetTaskFnNames = new Set(targetFile.celeryTasks.map((t) => t.functionName));
        const targetAppVars = new Set(targetFile.celeryApps.map((a) => a.appVar));
        const targetStem = targetFilePath.split('/').pop()?.replace(/\.py$/, '') || '';
        const asyncTaskFns = asyncTaskFnsByTarget?.get(targetFilePath) || new Set<string>();
        const hasSendTaskTarget = asyncAppDispatchedFiles.get(callerFilePath)?.has(targetFilePath) || false;
        if (targetTaskFnNames.size === 0 && !hasSendTaskTarget) continue;

        const importsFromTarget = callerFile.imports.filter((imp) => {
          const res = resolver.resolveImport(callerFile, imp);
          return !res.isExternal && res.targetFile?.filePath === targetFilePath;
        });
        if (importsFromTarget.length === 0) continue;

        const escapedList = (vals: Iterable<string>) =>
          Array.from(vals)
            .filter(Boolean)
            .map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const taskFnAlternation = escapedList(targetTaskFnNames).join('|');
        const appVarAlternation = escapedList(targetAppVars).join('|');

        const isTailAsyncDispatch = (afterText: string, mode: 'task' | 'app' | 'module'): boolean => {
          if (mode === 'task') {
            return /^\.(?:delay|apply_async|si?)\s*\(/.test(afterText);
          }
          if (mode === 'app') {
            return /^\.send_task\s*\(/.test(afterText);
          }
          if (taskFnAlternation && new RegExp(`^\\.(?:${taskFnAlternation})\\.(?:delay|apply_async|si?)\\s*\\(`).test(afterText)) {
            return true;
          }
          if (appVarAlternation && new RegExp(`^\\.(?:${appVarAlternation})\\.send_task\\s*\\(`).test(afterText)) {
            return true;
          }
          return false;
        };

        let allImportedAreAsyncOnly = true;
        for (const imp of importsFromTarget) {
          const res = resolver.resolveImport(callerFile, imp);
          if (imp.isFromImport) {
            for (const it of imp.items) {
              if (it.name === '*') {
                allImportedAreAsyncOnly = false;
                break;
              }
              const localSym = it.alias || it.name;
              let mode: 'task' | 'app' | 'module' | null = null;
              if (targetTaskFnNames.has(it.name) && asyncTaskFns.has(it.name)) {
                mode = 'task';
              } else if (targetAppVars.has(it.name) && hasSendTaskTarget) {
                mode = 'app';
              } else if (
                (it.name === targetStem || res.resolvedItem === it.name) &&
                (asyncTaskFns.size > 0 || hasSendTaskTarget)
              ) {
                mode = 'module';
              }

              if (!mode) {
                allImportedAreAsyncOnly = false;
                break;
              }

              const symRegex = new RegExp(`\\b${localSym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
              let sawUse = false;
              for (let li = 0; li < codeLines.length; li++) {
                const l = codeLines[li].trim();
                if (!l || l.startsWith('from ') || l.startsWith('import ')) continue;
                let m: RegExpExecArray | null;
                symRegex.lastIndex = 0;
                while ((m = symRegex.exec(l)) !== null) {
                  sawUse = true;
                  const after = l.slice(m.index + localSym.length).trimStart();
                  if (!isTailAsyncDispatch(after, mode)) {
                    allImportedAreAsyncOnly = false;
                    break;
                  }
                }
                if (!allImportedAreAsyncOnly) break;
              }
              if (!sawUse || !allImportedAreAsyncOnly) {
                allImportedAreAsyncOnly = false;
                break;
              }
            }
          } else {
            const modLocal = imp.items[0]?.alias || imp.module;
            const modRegex = new RegExp(`\\b${modLocal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
            let sawAsync = false;
            for (const rawLine of codeLines) {
              const l = rawLine.trim();
              if (!l || l.startsWith('from ') || l.startsWith('import ')) continue;
              let m: RegExpExecArray | null;
              modRegex.lastIndex = 0;
              while ((m = modRegex.exec(l)) !== null) {
                const after = l.slice(m.index + modLocal.length).trimStart();
                if (isTailAsyncDispatch(after, 'module')) {
                  sawAsync = true;
                } else {
                  allImportedAreAsyncOnly = false;
                  break;
                }
              }
              if (!allImportedAreAsyncOnly) break;
            }
            if (!sawAsync) allImportedAreAsyncOnly = false;
          }
          if (!allImportedAreAsyncOnly) break;
        }

        if (allImportedAreAsyncOnly) {
          if (!asyncSuppressedImports.has(callerFilePath)) {
            asyncSuppressedImports.set(callerFilePath, new Set());
          }
          asyncSuppressedImports.get(callerFilePath)!.add(targetFilePath);
        }
      }
    }

    // 3b-ii. Process Explicit Worker Subscriptions (SUBSCRIBES)
    for (const wc of workerConfigs) {
      if (wc.hasDynamicQueues) {
        unresolvedSymbols.push({
          symbol: wc.snippet,
          sourceFile: wc.filePath,
          reason: `Dynamic queue flag (-Q / --queues) in Celery worker command "${wc.workerName}" cannot be statically resolved`,
        });
        continue;
      }

      // Resolve worker target app for metadata and omitted-flag default queue inference
      let workerApp: MergedCeleryApp | undefined;
      if (wc.appSpec) {
        const matchedApps = mergedApps.filter((a) => matchesWorkerAppSpec(wc.appSpec!, a));
        if (matchedApps.length === 1) workerApp = matchedApps[0];
      } else if (mergedApps.length === 1) {
        workerApp = mergedApps[0];
      }

      let subscribedQueues = [...wc.queues];
      let subConfidence: EvidenceConfidence = 'HIGH';
      let subMethod = wc.extractionMethod;

      if (!wc.hasExplicitQueuesFlag) {
        // Worker omitted -Q/--queues: prioritize service-scoped env default, else unambiguous app default
        if (wc.envDefaultQueueDynamic) {
          unresolvedSymbols.push({
            symbol: wc.snippet,
            sourceFile: wc.filePath,
            reason: `Worker "${wc.workerName}" omits -Q/--queues and its environment CELERY_TASK_DEFAULT_QUEUE is dynamic or conflicting`,
          });
          continue;
        }
        if (wc.envDefaultQueue) {
          subscribedQueues = [wc.envDefaultQueue];
          subConfidence = 'MEDIUM';
          subMethod = 'Celery Worker Environment Default Queue Inference';
        } else {
          if (wc.appSpec && !workerApp && mergedApps.length > 1) {
            unresolvedSymbols.push({
              symbol: wc.snippet,
              sourceFile: wc.filePath,
              reason: `Worker "${wc.workerName}" omits -Q/--queues and -A "${wc.appSpec}" is ambiguous across multiple Celery apps`,
            });
            continue;
          }
          if (workerApp?.defaultQueueDynamic || workerApp?.hasDynamicDiscovery) {
            unresolvedSymbols.push({
              symbol: wc.snippet,
              sourceFile: wc.filePath,
              reason: `Worker "${wc.workerName}" omits -Q/--queues and app default queue/config is dynamic`,
            });
            continue;
          }
          if (!workerApp && (hasStandaloneEnvDynamicDefault || standaloneEnvDefaultQueues.length > 1)) {
            unresolvedSymbols.push({
              symbol: wc.snippet,
              sourceFile: wc.filePath,
              reason: `Worker "${wc.workerName}" omits -Q/--queues and conflicting default queues exist`,
            });
            continue;
          }
          const distinctStaticDefault =
            workerApp?.defaultQueue || (standaloneEnvDefaultQueues.length === 1 ? standaloneEnvDefaultQueues[0] : 'celery');
          subscribedQueues = [distinctStaticDefault];
          subConfidence = 'MEDIUM';
          subMethod = 'Celery Worker Default Queue Inference';
        }
      }

      // Register or enrich operational Worker Service entity (reusing existing Compose service ID when present)
      registerEntity({
        id: wc.workerId,
        name: wc.workerName,
        type: 'Service',
        technology: 'Python / Celery Worker',
        source: 'Detected',
        description: `Celery worker process subscribing to queue(s): ${subscribedQueues.join(', ')}`,
        metadata: {
          filePath: wc.filePath,
          language: 'Python',
          role: 'worker',
          subscribedQueues,
          ...(wc.appSpec ? { celeryApp: wc.appSpec } : {}),
        },
        sourceEvidence: {
          file: wc.filePath,
          line: wc.line,
          snippet: wc.snippet,
          description: `Celery Worker "${wc.workerName}"`,
          method: subMethod,
          confidence: subConfidence,
        },
      });

      for (const qName of subscribedQueues) {
        const queueId = ensureLogicalQueueEntity(qName, wc.filePath, wc.line, wc.snippet, subMethod, workerApp);
        emitCeleryRel(
          queueId,
          wc.workerId,
          'SUBSCRIBES',
          'Celery Worker Subscription',
          wc.filePath,
          wc.snippet,
          wc.line,
          subMethod,
          subConfidence
        );
      }
    }
  }

  // 4. Resolve Cross-Module Dependencies & Method Calls
  for (const pf of nonTestParsed) {
    const sourceEntityId = fileToEntityId.get(pf.filePath);
    if (!sourceEntityId) continue;

    // Track import aliases for call site resolution (PY-02)
    const symbolToTargetEntity = new Map<string, string>();
    const suppressedTargets = asyncSuppressedImports.get(pf.filePath);

    // 4A. Import Dependencies
    for (const imp of pf.imports) {
      const res = resolver.resolveImport(pf, imp);
      if (!res.isExternal && res.targetFile) {
        const targetEntityId = fileToEntityId.get(res.targetFile.filePath);
        if (targetEntityId && targetEntityId !== sourceEntityId) {
          // Record imported symbols in alias map
          for (const it of imp.items) {
            symbolToTargetEntity.set(it.alias || it.name, targetEntityId);
          }
          if (imp.module) {
            symbolToTargetEntity.set(imp.module, targetEntityId);
          }

          if (suppressedTargets?.has(res.targetFile.filePath)) {
            // Suppress synchronous import-based CALLS when imported symbols are verified Celery tasks used strictly async
            continue;
          }

          registerRel(
            sourceEntityId,
            targetEntityId,
            'CALLS',
            'Python Module Import / Call',
            pf.filePath,
            imp.rawStatement,
            imp.line,
            'Python Import Resolver',
            'HIGH',
            'RESOLVED_INTERNAL',
            imp.line,
            `${imp.line}`
          );
        }
      }
    }

    // 4B. Call Sites (resolving aliased invocations e.g. np.array or OS.process; skipping async Celery dispatches)
    for (const cs of pf.callSites) {
      if (
        cs.isDelay &&
        cs.callType &&
        verifiedCeleryDispatchSites.has(celeryDispatchSiteKey(pf.filePath, cs.line, cs.callType, cs.target))
      ) {
        continue;
      }
      if (symbolToTargetEntity.has(cs.target)) {
        const targetEntityId = symbolToTargetEntity.get(cs.target)!;
        registerRel(
          sourceEntityId,
          targetEntityId,
          'CALLS',
          'Python Method Call',
          pf.filePath,
          cs.snippet,
          cs.line,
          'Python Call Site Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          cs.line,
          `${cs.line}`
        );
      }
    }

    const enrichedDispatches = pf.celeryDispatches.map((d) => ({
      ...d,
      resolvedQueue: d.explicitQueue || celeryPublishTargetsByFileLine.get(`${pf.filePath}:${d.line}`),
    }));
    const allFns = [
      ...pf.functions,
      ...pf.classes.flatMap((c) => c.methods),
    ];
    executionHints.push(
      ...extractPythonControlFlowHints(
        allFns,
        pf.endpoints,
        pf.filePath,
        sourceEntityId,
        symbolToTargetEntity,
        pf.callSites,
        enrichedDispatches,
        entityMap
      )
    );
  }

  return {
    entities,
    relationships,
    externalDependencies,
    unresolvedSymbols,
    ...(celeryRegistrations.length > 0 ? { celeryRegistrations } : {}),
    executionHints,
  };
}
