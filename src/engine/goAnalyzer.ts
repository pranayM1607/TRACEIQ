import type {
  ArchitectureEntity,
  ArchitectureRelationship,
  EvidenceConfidence,
  ExecutionBranchHint,
  ExecutionFlowMethodHint,
  ExecutionMethodCallHint,
  ExecutionReturnHint,
  ExternalDependencyItem,
  RelationshipState,
  RelationshipType,
  SourceEvidence,
  SymbolResolutionStatus,
} from '../types/architecture';
import {
  sanitizeId,
  canonicalApiEndpointId,
  appendEntityEvidence,
} from './entityIdentity';
import { ensureEntityClassification } from './componentClassifier';

// ============================================================================
// 1. GO / MODULE IR DATA STRUCTURES
// ============================================================================

export interface GoModuleManifest {
  filePath: string;
  modulePath: string;
  goVersion?: string;
  requires: Array<{ path: string; version: string; indirect: boolean; line: number }>;
  replaces: Array<{ oldPath: string; newPath: string; line: number }>;
  isMalformed?: boolean;
}

export interface GoWorkspaceManifest {
  filePath: string;
  goVersion?: string;
  useDirs: string[];
  replaces: Array<{ oldPath: string; newPath: string }>;
}

export interface GoImportDecl {
  alias?: string;
  importPath: string;
  packageName: string;
  isBlank: boolean;
  isDot: boolean;
  line: number;
}

export interface GoStructFieldDecl {
  name: string;
  rawType: string;
  baseType: string;
  isEmbedded: boolean;
  isPointer: boolean;
  isSlice: boolean;
  isChannel: boolean;
  channelElemType?: string;
  rawTag?: string;
  gormTag?: string;
  line: number;
  snippet: string;
}

export interface GoInterfaceMethodSig {
  name: string;
  paramCount: number;
  returnCount: number;
  rawSig: string;
  line: number;
}

export interface GoTypeDecl {
  kind: 'struct' | 'interface' | 'alias' | 'defined';
  name: string;
  packageName: string;
  packageDir: string;
  fqName: string;
  filePath: string;
  genericParams: string[];
  isExported: boolean;
  aliasTarget?: string;
  fields: GoStructFieldDecl[];
  embeddedTypes: string[];
  interfaceMethods: GoInterfaceMethodSig[];
  startLine: number;
  endLine: number;
  lineRange: string;
  snippet: string;
}

export interface GoParamDecl {
  name: string;
  rawType: string;
  baseType: string;
  isPointer: boolean;
  isChannel: boolean;
  channelDir?: 'send' | 'recv' | 'bidi';
  channelElemType?: string;
  isContext: boolean;
  isVariadic: boolean;
}

export interface GoChannelOp {
  kind: 'make' | 'send' | 'recv';
  channelVar: string;
  elemType?: string;
  isBuffered?: boolean;
  bufferExpr?: string;
  line: number;
  snippet: string;
}

export interface GoSpawnOp {
  line: number;
  snippet: string;
  targetReceiver?: string;
  targetFunc?: string;
  isAnonymousFunc: boolean;
  innerCalls: Array<{ receiver?: string; methodName: string; rawArgs: string; line: number; snippet: string }>;
}

export interface GoCallSite {
  receiver?: string;
  methodName: string;
  rawArgs: string;
  line: number;
  snippet: string;
  category:
    | 'call'
    | 'constructor'
    | 'http_client'
    | 'gorm_open'
    | 'gorm_op'
    | 'sql_open'
    | 'sql_op'
    | 'messaging_publish'
    | 'messaging_consume'
    | 'di_wire'
    | 'sync_op'
    | 'context_op';
  isDynamicUrl?: boolean;
  literalUrl?: string;
  topicName?: string;
  isDynamicTopic?: boolean;
  dbDriverHint?: string;
  gormTargetModel?: string;
}

export interface GoFuncDecl {
  name: string;
  packageName: string;
  packageDir: string;
  filePath: string;
  receiverName?: string;
  receiverType?: string;
  isPointerReceiver: boolean;
  isExported: boolean;
  isConstructor: boolean;
  genericParams: string[];
  parameters: GoParamDecl[];
  returnTypes: string[];
  startLine: number;
  endLine: number;
  lineRange: string;
  rawBody: string;
  maskedBody: string;
  snippet: string;
  calls: GoCallSite[];
  channelOps: GoChannelOp[];
  goroutines: GoSpawnOp[];
  branches: ExecutionBranchHint[];
  returns: ExecutionReturnHint[];
  hasSelect: boolean;
  usesWaitGroup: boolean;
  usesMutex: boolean;
  usesContextCancel: boolean;
}

export interface GoHttpRouteDecl {
  framework: 'net/http' | 'Gin' | 'Echo';
  httpMethod: string;
  route: string;
  groupPrefix: string;
  handlerReceiver?: string;
  handlerSymbol: string;
  middlewares: string[];
  filePath: string;
  startLine: number;
  endLine: number;
  snippet: string;
}

export interface GoParsedFile {
  filePath: string;
  packageName: string;
  packageDir: string;
  imports: GoImportDecl[];
  constants: Array<{ name: string; line: number }>;
  variables: Array<{ name: string; rawType: string; isChannel: boolean; channelElemType?: string; isBuffered?: boolean; line: number }>;
  types: GoTypeDecl[];
  functions: GoFuncDecl[];
  routes: GoHttpRouteDecl[];
  middlewares: Array<{ framework: string; name: string; filePath: string; line: number; order: number }>;
  localVarTypes: Map<string, string>;
}

export interface GoAnalysisOutput {
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  externalDependencies: ExternalDependencyItem[];
  unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }>;
  executionHints: ExecutionFlowMethodHint[];
  parsedFiles: GoParsedFile[];
  goMods: GoModuleManifest[];
  goWorks: GoWorkspaceManifest[];
  goSumPackagesCount: number;
  routes: GoHttpRouteDecl[];
  limitations: string[];
}

// ============================================================================
// 2. INDEX-PRESERVING LEXICAL COMMENT & STRING MASKER FOR GO
// ============================================================================

/**
 * Replaces Go line comments (//...), block comments (/*...* /), raw backtick literals (`...`),
 * double-quoted strings ("..."), and rune literals ('...') with spaces while preserving `\n`
 * and exact byte/character offsets so every extracted symbol retains true line numbers.
 */
export function maskGoCommentsAndStrings(src: string): string {
  const len = src.length;
  const out = new Array<string>(len);
  let i = 0;

  const maskChar = (c: string) => (c === '\n' ? '\n' : c === '\r' ? '\r' : ' ');

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];

    // Line comment // ...
    if (ch === '/' && next === '/') {
      while (i < len && src[i] !== '\n') {
        out[i] = maskChar(src[i]);
        i++;
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < len) {
        if (src[i] === '*' && src[i + 1] === '/') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          break;
        }
        out[i] = maskChar(src[i]);
        i++;
      }
      continue;
    }

    // Raw string literal `...` (Go raw strings have no escape sequences)
    if (ch === '`') {
      out[i] = ' ';
      i++;
      while (i < len) {
        const cur = src[i];
        out[i] = maskChar(cur);
        i++;
        if (cur === '`') break;
      }
      continue;
    }

    // Interpreted string literal "..."
    if (ch === '"') {
      out[i] = ' ';
      i++;
      while (i < len) {
        const cur = src[i];
        if (cur === '\\') {
          out[i] = ' ';
          if (i + 1 < len) {
            out[i + 1] = maskChar(src[i + 1]);
            i += 2;
          } else {
            i++;
          }
          continue;
        }
        if (cur === '"') {
          out[i] = ' ';
          i++;
          break;
        }
        out[i] = maskChar(cur);
        i++;
      }
      continue;
    }

    // Rune literal '...'
    if (ch === '\'') {
      out[i] = ' ';
      i++;
      while (i < len) {
        const cur = src[i];
        if (cur === '\\') {
          out[i] = ' ';
          if (i + 1 < len) {
            out[i + 1] = maskChar(src[i + 1]);
            i += 2;
          } else {
            i++;
          }
          continue;
        }
        if (cur === '\'') {
          out[i] = ' ';
          i++;
          break;
        }
        if (cur === '\n') {
          out[i] = '\n';
          i++;
          break;
        }
        out[i] = ' ';
        i++;
      }
      continue;
    }

    out[i] = ch;
    i++;
  }

  return out.join('');
}

// ============================================================================
// 3. BALANCED DELIMITERS & TYPE NORMALIZATION HELPERS
// ============================================================================

function computeLineOffsets(text: string): number[] {
  const offsets = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') offsets.push(i + 1);
  }
  return offsets;
}

function offsetToLine(offsets: number[], offset: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(1, hi + 1);
}

function findMatchingDelimiter(text: string, openIdx: number, openChar: string, closeChar: string): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === openChar) depth++;
    else if (text[i] === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelCommas(str: string): string[] {
  const parts: string[] = [];
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (c === '[') bracket++;
    else if (c === ']') bracket = Math.max(0, bracket - 1);
    else if (c === '{') brace++;
    else if (c === '}') brace = Math.max(0, brace - 1);
    else if (c === ',' && paren === 0 && bracket === 0 && brace === 0) {
      const piece = str.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function normalizeGoTypeRef(rawType: string): {
  baseType: string;
  isPointer: boolean;
  isSlice: boolean;
  isChannel: boolean;
  channelDir?: 'send' | 'recv' | 'bidi';
  channelElemType?: string;
  genericArgs: string[];
} {
  let clean = rawType.trim().replace(/\s+/g, ' ');
  let isPointer = false;
  let isSlice = false;
  let isChannel = false;
  let channelDir: 'send' | 'recv' | 'bidi' | undefined;
  let channelElemType: string | undefined;

  if (clean.startsWith('...')) clean = clean.slice(3).trim();

  // Channel prefix: chan T, chan<- T, <-chan T
  const chanMatch = clean.match(/^(<-)?\s*chan(?:\s*(<-))?\s+(.+)$/);
  if (chanMatch) {
    isChannel = true;
    channelDir = chanMatch[1] ? 'recv' : chanMatch[2] ? 'send' : 'bidi';
    channelElemType = normalizeGoTypeRef(chanMatch[3]).baseType;
    clean = chanMatch[3].trim();
  }

  while (clean.startsWith('[]') || clean.startsWith('*')) {
    if (clean.startsWith('[]')) {
      isSlice = true;
      clean = clean.slice(2).trim();
    } else if (clean.startsWith('*')) {
      isPointer = true;
      clean = clean.slice(1).trim();
    }
  }

  // map[K]V
  const mapMatch = clean.match(/^map\[[^\]]+\](.+)$/);
  if (mapMatch) {
    return {
      ...normalizeGoTypeRef(mapMatch[1]),
      isPointer,
      isSlice,
      isChannel,
      channelDir,
      channelElemType,
    };
  }

  // Generic args T[A, B]
  let genericArgs: string[] = [];
  const brIdx = clean.indexOf('[');
  if (brIdx > 0 && clean.endsWith(']')) {
    const inner = clean.slice(brIdx + 1, -1);
    genericArgs = splitTopLevelCommas(inner);
    clean = clean.slice(0, brIdx).trim();
  }

  const baseType = clean.split('.').pop()?.trim() || clean;
  return {
    baseType,
    isPointer,
    isSlice,
    isChannel,
    channelDir,
    channelElemType,
    genericArgs,
  };
}

function getPackageDir(filePath: string): string {
  const norm = filePath.replace(/\\/g, '/');
  const lastSlash = norm.lastIndexOf('/');
  return lastSlash >= 0 ? norm.slice(0, lastSlash) : '.';
}

function extractFirstStringLiteral(raw: string): string | null {
  const dq = raw.match(/"((?:[^"\\]|\\.)*)"/);
  if (dq) return dq[1];
  const bt = raw.match(/`([^`]*)`/);
  if (bt) return bt[1];
  return null;
}

function extractGoTag(rawTag: string, key: string): string | undefined {
  const re = new RegExp(`\\b${key}:"([^"]*)"`);
  return rawTag.match(re)?.[1];
}

function joinGoRoute(prefix: string, suffix: string): string {
  const p = (prefix || '').trim();
  const s = (suffix || '').trim();
  if (!p && !s) return '/';
  if (s.startsWith('/') && !p) return s;
  const combined = [p.replace(/^\/+|\/+$/g, ''), s.replace(/^\/+|\/+$/g, '')]
    .filter(Boolean)
    .join('/');
  return combined ? `/${combined}` : '/';
}

const GO_BUILTIN_TYPES = new Set([
  'bool', 'string', 'int', 'int8', 'int16', 'int32', 'int64',
  'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'uintptr',
  'byte', 'rune', 'float32', 'float64', 'complex64', 'complex128',
  'error', 'any', 'comparable', 'Context', 'Time', 'Duration', 'UUID', 'DeletedAt',
]);

const GO_BUILTIN_CALL_IGNORE = new Set([
  'if', 'for', 'switch', 'select', 'case', 'default', 'return', 'func',
  'len', 'cap', 'make', 'new', 'append', 'copy', 'delete', 'close',
  'panic', 'recover', 'print', 'println', 'complex', 'real', 'imag',
  'fmt', 'strings', 'strconv', 'errors', 'time', 'json', 'log', 'slog', 'os',
  'context', 'sync', 'sort', 'slices', 'maps', 'math', 'bytes', 'io', 'filepath', 'path', 'url',
]);

// ============================================================================
// 4. GO MANIFEST PARSERS (go.mod, go.sum, go.work)
// ============================================================================

export function parseGoModFile(filePath: string, content: string): GoModuleManifest {
  const lines = content.split('\n');
  let modulePath = '';
  let goVersion: string | undefined;
  const requires: GoModuleManifest['requires'] = [];
  const replaces: GoModuleManifest['replaces'] = [];

  let inBlock: 'require' | 'replace' | null = null;
  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const lineNum = idx + 1;
    const isIndirect = /\/\/\s*indirect\b/.test(rawLine);
    const noComment = rawLine.replace(/\/\/.*$/, '').trim();
    if (!noComment) continue;

    if (noComment === ')') {
      inBlock = null;
      continue;
    }

    const modM = noComment.match(/^module\s+(\S+)$/);
    if (modM) {
      modulePath = modM[1];
      continue;
    }

    const goM = noComment.match(/^go\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)$/);
    if (goM) {
      goVersion = goM[1];
      continue;
    }

    if (/^require\s*\($/.test(noComment)) {
      inBlock = 'require';
      continue;
    }
    if (/^replace\s*\($/.test(noComment)) {
      inBlock = 'replace';
      continue;
    }

    const singleReq = noComment.match(/^require\s+(\S+)\s+(\S+)$/);
    if (singleReq) {
      requires.push({ path: singleReq[1], version: singleReq[2], indirect: isIndirect, line: lineNum });
      continue;
    }

    if (inBlock === 'require') {
      const m = noComment.match(/^(\S+)\s+(\S+)$/);
      if (m) {
        requires.push({ path: m[1], version: m[2], indirect: isIndirect, line: lineNum });
      }
      continue;
    }

    const singleRep = noComment.match(/^(?:replace\s+)?(\S+)(?:\s+\S+)?\s*=>\s*(\S+)/);
    if ((noComment.startsWith('replace ') || inBlock === 'replace') && singleRep) {
      replaces.push({ oldPath: singleRep[1], newPath: singleRep[2], line: lineNum });
    }
  }

  return {
    filePath,
    modulePath,
    goVersion,
    requires,
    replaces,
    isMalformed: !modulePath,
  };
}

export function parseGoSumFile(_filePath: string, content: string): number {
  const uniqueMods = new Set<string>();
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2) {
      uniqueMods.add(`${parts[0]}@${parts[1].replace(/\/go\.mod$/, '')}`);
    }
  }
  return uniqueMods.size;
}

export function parseGoWorkFile(filePath: string, content: string): GoWorkspaceManifest {
  const useDirs: string[] = [];
  const replaces: GoWorkspaceManifest['replaces'] = [];
  let goVersion: string | undefined;
  let inBlock: 'use' | 'replace' | null = null;

  for (const rawLine of content.split('\n')) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    if (line === ')') {
      inBlock = null;
      continue;
    }
    const gv = line.match(/^go\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)$/);
    if (gv) {
      goVersion = gv[1];
      continue;
    }
    if (/^use\s*\($/.test(line)) {
      inBlock = 'use';
      continue;
    }
    if (/^replace\s*\($/.test(line)) {
      inBlock = 'replace';
      continue;
    }
    const singleUse = line.match(/^use\s+(\S+)$/);
    if (singleUse) {
      useDirs.push(singleUse[1].replace(/^\.\//, ''));
      continue;
    }
    if (inBlock === 'use') {
      useDirs.push(line.replace(/^\.\//, ''));
      continue;
    }
    const rep = line.match(/^(?:replace\s+)?(\S+)\s*=>\s*(\S+)/);
    if (rep && (line.startsWith('replace ') || inBlock === 'replace')) {
      replaces.push({ oldPath: rep[1], newPath: rep[2] });
    }
  }
  return { filePath, goVersion, useDirs, replaces };
}

// ============================================================================
// 5. STRUCTURAL GO PARSER (PACKAGE, IMPORTS, TYPES, FUNCS, ROUTES, CONCURRENCY)
// ============================================================================

function parseGoParamList(rawParams: string, maskedParams: string): GoParamDecl[] {
  const trimmed = maskedParams.trim();
  if (!trimmed) return [];
  const rawParts = splitTopLevelCommas(rawParams);
  const maskedParts = splitTopLevelCommas(trimmed);

  // In Go, grouped params like `a, b string, ctx context.Context` propagate type rightward
  const parsedRawGroups: Array<{ names: string[]; rawType: string; isVariadic: boolean }> = [];
  let pendingNames: string[] = [];

  for (let i = 0; i < maskedParts.length; i++) {
    const mp = maskedParts[i].trim();
    const rp = (rawParts[i] ?? mp).trim();
    if (!mp) continue;

    // Single identifier means grouped name sharing the next parameter's type
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(mp)) {
      pendingNames.push(mp);
      continue;
    }

    const spIdx = mp.search(/\s/);
    if (spIdx > 0) {
      const name = mp.slice(0, spIdx).trim();
      const rawType = rp.slice(spIdx).trim().replace(/^=\s*/, '');
      parsedRawGroups.push({
        names: [...pendingNames, name],
        rawType,
        isVariadic: rawType.startsWith('...'),
      });
      pendingNames = [];
    } else {
      // Unnamed parameter type (common in interface signatures: `FindByID(context.Context, string) (*Order, error)`)
      parsedRawGroups.push({
        names: pendingNames.length > 0 ? pendingNames : [`arg${i}`],
        rawType: rp,
        isVariadic: rp.startsWith('...'),
      });
      pendingNames = [];
    }
  }

  // If all tokens were single identifiers (e.g. interface method unnamed params `(string, error)`), treat each as a type
  for (const lone of pendingNames) {
    parsedRawGroups.push({ names: [lone], rawType: lone, isVariadic: false });
  }

  const out: GoParamDecl[] = [];
  for (const grp of parsedRawGroups) {
    const norm = normalizeGoTypeRef(grp.rawType);
    for (const nm of grp.names) {
      out.push({
        name: nm,
        rawType: grp.rawType,
        baseType: norm.baseType,
        isPointer: norm.isPointer,
        isChannel: norm.isChannel,
        channelDir: norm.channelDir,
        channelElemType: norm.channelElemType,
        isContext: grp.rawType.includes('context.Context') || norm.baseType === 'Context',
        isVariadic: grp.isVariadic,
      });
    }
  }
  return out;
}

function parseGoReturnList(rawRet: string): string[] {
  let clean = rawRet.trim();
  if (!clean) return [];
  if (clean.startsWith('(') && clean.endsWith(')')) {
    clean = clean.slice(1, -1).trim();
  }
  if (!clean) return [];
  return splitTopLevelCommas(clean).map((part) => {
    const pieces = part.trim().split(/\s+/);
    return pieces.length > 1 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(pieces[0])
      ? pieces.slice(1).join(' ')
      : part.trim();
  });
}

function detectDbDriverFromExpr(raw: string): string | undefined {
  if (/gorm\.io\/driver\/postgres|\bpostgres\.Open\b|["'](?:postgres|pgx)["']/i.test(raw)) return 'PostgreSQL';
  if (/gorm\.io\/driver\/mysql|\bmysql\.Open\b|["']mysql["']/i.test(raw)) return 'MySQL';
  if (/gorm\.io\/driver\/sqlite|\bsqlite\.Open\b|["']sqlite3?["']/i.test(raw)) return 'SQLite';
  if (/gorm\.io\/driver\/sqlserver|\bsqlserver\.Open\b|["'](?:sqlserver|mssql)["']/i.test(raw)) return 'SQL Server';
  return undefined;
}

function classifyGoCallSite(
  receiver: string | undefined,
  methodName: string,
  rawArgs: string,
  maskedLine: string,
  importsByAlias: Map<string, GoImportDecl>
): Pick<
  GoCallSite,
  'category' | 'isDynamicUrl' | 'literalUrl' | 'topicName' | 'isDynamicTopic' | 'dbDriverHint' | 'gormTargetModel'
> {
  const imp = receiver ? importsByAlias.get(receiver) : undefined;
  const impPath = imp?.importPath || '';

  // 1. GORM open & ORM operations
  if (receiver === 'gorm' && methodName === 'Open') {
    return { category: 'gorm_open', dbDriverHint: detectDbDriverFromExpr(rawArgs) };
  }
  if (
    ['AutoMigrate', 'Create', 'Save', 'Find', 'First', 'Last', 'Take', 'Where', 'Preload', 'Joins', 'Updates', 'Delete', 'Model'].includes(methodName) &&
    (receiver?.toLowerCase().includes('db') || receiver === 'tx' || receiver === 'gorm' || /^\.[A-Za-z]/.test(maskedLine) || rawArgs.length > 0)
  ) {
    // Only treat chained `.Where` / `.Find` / etc. as GORM if receiver looks DB-like or arg is `&Model{}` or string SQL
    if (
      receiver?.toLowerCase().includes('db') ||
      receiver === 'tx' ||
      methodName === 'AutoMigrate' ||
      methodName === 'Preload'
    ) {
      const mMatch = rawArgs.match(/&\s*([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
      return { category: 'gorm_op', gormTargetModel: mMatch?.[1] };
    }
  }

  // 2. database/sql
  if (receiver === 'sql' && methodName === 'Open') {
    return { category: 'sql_open', dbDriverHint: detectDbDriverFromExpr(rawArgs) };
  }
  if (
    ['Query', 'QueryContext', 'QueryRow', 'QueryRowContext', 'Exec', 'ExecContext', 'BeginTx'].includes(methodName) &&
    (receiver?.toLowerCase().includes('db') || receiver === 'tx' || impPath === 'database/sql')
  ) {
    return { category: 'sql_op' };
  }

  // 3. HTTP Client calls
  if (
    (receiver === 'http' && ['Get', 'Post', 'PostForm', 'Head', 'NewRequest', 'NewRequestWithContext'].includes(methodName)) ||
    (methodName === 'Do' && (receiver?.toLowerCase().includes('client') || receiver?.toLowerCase().includes('http')))
  ) {
    const litUrl = extractFirstStringLiteral(rawArgs);
    const hasHttpUrl = Boolean(litUrl && /^https?:\/\//i.test(litUrl));
    const isDyn = Boolean(rawArgs && (!litUrl || rawArgs.includes('fmt.Sprintf') || /\+\s*[A-Za-z_]/.test(rawArgs)));
    return {
      category: 'http_client',
      literalUrl: hasHttpUrl ? litUrl! : undefined,
      isDynamicUrl: !hasHttpUrl && (isDyn || methodName === 'Do' || methodName === 'NewRequest' || methodName === 'NewRequestWithContext'),
    };
  }

  // 4. Messaging (Kafka, RabbitMQ, NATS, GCP Pub/Sub, AWS SQS/SNS)
  const hasMsgImport = Array.from(importsByAlias.values()).some((i) =>
    /kafka|sarama|amqp|rabbitmq|nats|pubsub|sqs|sns/i.test(i.importPath)
  );
  const isMsgLib =
    /kafka|sarama|amqp|rabbitmq|nats|pubsub|sqs|sns/i.test(impPath) ||
    /producer|publisher|writer|broker|bus|nats|amqp|kafka|sqs|sns|pubsub|topic/i.test(receiver || '') ||
    (hasMsgImport && /^(?:Publish|PublishWithContext|WriteMessages|Produce|ProduceAsync|Subscribe|QueueSubscribe|Consume|ConsumeClaim|ReadMessage|Receive|ReceiveMessage)$/.test(methodName));
  if (isMsgLib && ['Publish', 'PublishWithContext', 'WriteMessages', 'SendMessage', 'Produce', 'ProduceAsync'].includes(methodName)) {
    const argParts = splitTopLevelCommas(rawArgs);
    const topicFieldLit = rawArgs.match(/\bTopic\s*:\s*"([^"]+)"/)?.[1];
    const litTopic =
      topicFieldLit ||
      (methodName === 'Publish' || methodName === 'Subscribe' || methodName === 'QueueSubscribe'
        ? extractFirstStringLiteral(argParts[0] || '')
        : argParts.map((a) => extractFirstStringLiteral(a)).find(Boolean) || null);
    return {
      category: 'messaging_publish',
      topicName: litTopic || undefined,
      isDynamicTopic: !litTopic && Boolean(rawArgs),
    };
  }
  if (isMsgLib && ['Subscribe', 'QueueSubscribe', 'Consume', 'ConsumeClaim', 'ReadMessage', 'Receive', 'ReceiveMessage'].includes(methodName)) {
    const argParts = splitTopLevelCommas(rawArgs);
    const topicFieldLit = rawArgs.match(/\bTopic\s*:\s*"([^"]+)"/)?.[1];
    const litTopic =
      topicFieldLit ||
      (methodName === 'Subscribe' || methodName === 'QueueSubscribe'
        ? extractFirstStringLiteral(argParts[0] || '')
        : argParts.map((a) => extractFirstStringLiteral(a)).find(Boolean) || null);
    return {
      category: 'messaging_consume',
      topicName: litTopic || undefined,
      isDynamicTopic: !litTopic && Boolean(rawArgs),
    };
  }

  // 5. DI frameworks (`wire.Build`, `fx.Provide`, `dig.New`)
  if ((receiver === 'wire' && methodName === 'Build') || (receiver === 'fx' && ['New', 'Provide', 'Invoke'].includes(methodName)) || (receiver === 'dig' && methodName === 'New')) {
    return { category: 'di_wire' };
  }

  // 6. Context & sync
  if (receiver === 'context' && ['WithCancel', 'WithTimeout', 'WithDeadline'].includes(methodName)) {
    return { category: 'context_op' };
  }
  if (receiver && /^(?:wg|mu|mutex|sync)$/i.test(receiver) && ['Add', 'Done', 'Wait', 'Lock', 'Unlock', 'RLock', 'RUnlock'].includes(methodName)) {
    return { category: 'sync_op' };
  }

  // 7. Constructor calls
  if (/^New[A-Z]/.test(methodName)) {
    return { category: 'constructor' };
  }

  return { category: 'call' };
}

function scanGoBody(
  rawBody: string,
  maskedBody: string,
  bodyStartLine: number,
  importsByAlias: Map<string, GoImportDecl>,
  localVarTypes: Map<string, string>,
  filePath: string
): {
  calls: GoCallSite[];
  channelOps: GoChannelOp[];
  goroutines: GoSpawnOp[];
  branches: ExecutionBranchHint[];
  returns: ExecutionReturnHint[];
  routes: GoHttpRouteDecl[];
  middlewares: Array<{ framework: string; name: string; filePath: string; line: number; order: number }>;
  hasSelect: boolean;
  usesWaitGroup: boolean;
  usesMutex: boolean;
  usesContextCancel: boolean;
} {
  const calls: GoCallSite[] = [];
  const channelOps: GoChannelOp[] = [];
  const goroutines: GoSpawnOp[] = [];
  const branches: ExecutionBranchHint[] = [];
  const returns: ExecutionReturnHint[] = [];
  const routes: GoHttpRouteDecl[] = [];
  const middlewares: Array<{ framework: string; name: string; filePath: string; line: number; order: number }> = [];

  const bodyOffsets = computeLineOffsets(rawBody);
  const rawLines = rawBody.split('\n');
  const maskedLines = maskedBody.split('\n');

  let hasSelect = false;
  let usesWaitGroup = false;
  let usesMutex = false;
  let usesContextCancel = false;
  let mwOrder = 0;

  // Track router variables & group prefixes: varName -> { framework, prefix, middlewares }
  const routerVars = new Map<
    string,
    { framework: 'net/http' | 'Gin' | 'Echo'; prefix: string; middlewares: string[] }
  >();
  for (const [vName, vType] of localVarTypes.entries()) {
    if (/\becho\.(?:Echo|Group)\b/.test(vType)) {
      routerVars.set(vName, { framework: 'Echo', prefix: '', middlewares: [] });
    } else if (/\bgin\.(?:Engine|RouterGroup)\b/.test(vType)) {
      routerVars.set(vName, { framework: 'Gin', prefix: '', middlewares: [] });
    } else if (/\bhttp\.ServeMux\b/.test(vType)) {
      routerVars.set(vName, { framework: 'net/http', prefix: '', middlewares: [] });
    }
  }

  // First scan line-by-line for local var declarations, channels, branches, returns, select, router vars, go statements
  for (let li = 0; li < maskedLines.length; li++) {
    const mLine = maskedLines[li];
    const rLine = rawLines[li] || '';
    const lineNum = bodyStartLine + li;
    const trimmedM = mLine.trim();
    const trimmedR = rLine.trim();
    if (!trimmedM) continue;

    // Track router/client/DB local variable assignments
    const assignM = mLine.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::=|=)\s*(.+)$/);
    if (assignM) {
      const lhs = assignM[1];
      const rhsM = assignM[2].trim();
      const rhsR = rLine.slice(rLine.indexOf('=') + 1).trim();

      if (/\bgin\.(?:Default|New|DefaultRouter)\s*\(/.test(rhsM)) {
        routerVars.set(lhs, { framework: 'Gin', prefix: '', middlewares: [] });
      } else if (/\becho\.New\s*\(/.test(rhsM)) {
        routerVars.set(lhs, { framework: 'Echo', prefix: '', middlewares: [] });
      } else if (/\bhttp\.NewServeMux\s*\(/.test(rhsM)) {
        routerVars.set(lhs, { framework: 'net/http', prefix: '', middlewares: [] });
      }

      // Group assignment: v1 := r.Group("/api/v1", mw...)
      const grpM = rhsM.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*Group\s*\(/);
      if (grpM && routerVars.has(grpM[1])) {
        const parent = routerVars.get(grpM[1])!;
        const prefixLit = extractFirstStringLiteral(rhsR) || '';
        const grpArgs = rhsR.slice(rhsR.indexOf('(') + 1).replace(/\)\s*$/, '');
        const grpParts = splitTopLevelCommas(grpArgs).slice(1).map((p) => p.trim()).filter(Boolean);
        routerVars.set(lhs, {
          framework: parent.framework,
          prefix: joinGoRoute(parent.prefix, prefixLit),
          middlewares: [...parent.middlewares, ...grpParts],
        });
      }

      // make(chan T) or make(chan T, N)
      const makeChanM = rhsM.match(/\bmake\s*\(\s*chan\s+([^,)]+)(?:\s*,\s*([^)]+))?\)/);
      if (makeChanM) {
        const elem = normalizeGoTypeRef(makeChanM[1]).baseType;
        const bufExpr = makeChanM[2]?.trim();
        channelOps.push({
          kind: 'make',
          channelVar: lhs,
          elemType: elem,
          isBuffered: Boolean(bufExpr && bufExpr !== '0'),
          bufferExpr: bufExpr,
          line: lineNum,
          snippet: trimmedR,
        });
        localVarTypes.set(lhs, `chan ${elem}`);
      }

      // `&http.Client{...}`
      if (/&\s*http\.Client\s*\{/.test(rhsM)) {
        localVarTypes.set(lhs, 'http.Client');
      }

      // Local composite struct literal or constructor result: `repo := NewOrderRepo(db)` or `svc := NewOrderService(repo)`
      const compLitM = rhsM.match(/^&?\s*(?:[A-Za-z_][A-Za-z0-9_]*\.)?([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
      if (compLitM) {
        localVarTypes.set(lhs, compLitM[1]);
      } else {
        const ctorCallM = rhsM.match(/^(?:[A-Za-z_][A-Za-z0-9_]*\.)?New([A-Z][A-Za-z0-9_]*)\s*\(/);
        if (ctorCallM) {
          localVarTypes.set(lhs, ctorCallM[1]);
        }
      }
    }

    // Also track comma-err assignments: `db, err := gorm.Open(...)` or `client, err := ...`
    const multiAssignM = mLine.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*[A-Za-z_][A-Za-z0-9_]*\s*(?::=|=)\s*(.+)$/);
    if (multiAssignM) {
      const firstVar = multiAssignM[1];
      const rhs = multiAssignM[2].trim();
      if (/\bgorm\.Open\b/.test(rhs)) localVarTypes.set(firstVar, 'gorm.DB');
      else if (/\bsql\.Open\b/.test(rhs)) localVarTypes.set(firstVar, 'sql.DB');
      else {
        const ctorCallM = rhs.match(/^(?:[A-Za-z_][A-Za-z0-9_]*\.)?New([A-Z][A-Za-z0-9_]*)\s*\(/);
        if (ctorCallM) localVarTypes.set(firstVar, ctorCallM[1]);
      }
    }

    // Channel send `ch <- val` (ignore `case ch <-` handled below or still capture!)
    const sendM = mLine.match(/(?:^|[;\s{])([A-Za-z_][A-Za-z0-9_.]*)\s*<-\s*[^<\s]/);
    if (sendM && !/\bchan\s*<-/.test(mLine)) {
      const chName = sendM[1].split('.').pop()!;
      channelOps.push({ kind: 'send', channelVar: chName, line: lineNum, snippet: trimmedR });
    }

    // Channel receive `<-ch` or `for msg := range ch`
    const rangeChanM = mLine.match(/\bfor\s+[A-Za-z_][A-Za-z0-9_,\s]*:=\s*range\s+([A-Za-z_][A-Za-z0-9_.]*)/);
    if (rangeChanM) {
      const targetVar = rangeChanM[1].split('.').pop()!;
      if (/chan|ch$|events|jobs|queue|stream/i.test(targetVar) || localVarTypes.get(targetVar)?.startsWith('chan ')) {
        channelOps.push({ kind: 'recv', channelVar: targetVar, line: lineNum, snippet: trimmedR });
      }
    }
    const recvM = mLine.match(/<-\s*([A-Za-z_][A-Za-z0-9_.]*)/);
    if (recvM && !/\b<-\s*chan\b/.test(mLine)) {
      const chRef = recvM[1];
      if (/\.Done\(\)$/.test(chRef) || chRef.endsWith('Done')) {
        usesContextCancel = true;
      } else {
        const chName = chRef.split('.').pop()!;
        channelOps.push({ kind: 'recv', channelVar: chName, line: lineNum, snippet: trimmedR });
      }
    }

    // Sync / context flags
    if (/\bselect\s*\{/.test(trimmedM)) {
      hasSelect = true;
      branches.push({ kind: 'CONDITIONAL', label: 'select (channel multiplex)', line: lineNum, snippet: trimmedR });
    }
    if (/\bsync\.(?:WaitGroup|Mutex|RWMutex)\b/.test(mLine) || /\.\s*(?:Lock|RLock)\s*\(/.test(mLine)) {
      if (/WaitGroup/.test(mLine)) usesWaitGroup = true;
      if (/Mutex|Lock/.test(mLine)) usesMutex = true;
    }
    if (/\.\s*(?:Add|Done|Wait)\s*\(/.test(mLine) && /wg/i.test(mLine)) {
      usesWaitGroup = true;
    }
    if (/\bcontext\.(?:WithCancel|WithTimeout|WithDeadline)\b/.test(mLine)) {
      usesContextCancel = true;
    }

    // Error / conditional branches
    const errIf = trimmedM.match(/^if\s+.*?\berr\s*!=\s*nil\b/);
    const genIf = trimmedM.match(/^if\s+(.+?)\s*\{$/);
    if (errIf) {
      branches.push({ kind: 'ERROR_HANDLING', label: 'if err != nil', line: lineNum, snippet: trimmedR });
    } else if (genIf) {
      branches.push({ kind: 'CONDITIONAL', label: `if ${genIf[1].slice(0, 60)}`, line: lineNum, snippet: trimmedR });
    } else if (/^\}\s*else\b/.test(trimmedM)) {
      branches.push({ kind: 'CONDITIONAL', label: 'else', line: lineNum, snippet: trimmedR });
    } else if (/^defer\b/.test(trimmedM)) {
      if (/\bcancel\s*\(\)/.test(trimmedM)) usesContextCancel = true;
    }

    const retM = trimmedM.match(/^return\b(.*)$/);
    if (retM) {
      returns.push({
        line: lineNum,
        snippet: trimmedR,
        expression: (retM[1] || 'return').trim() || 'return',
        isErrorReturn: /\berr\b|StatusBadRequest|StatusInternalServerError|StatusNotFound|http\.Status(?:4|5)/.test(trimmedR),
      });
    }
  }

  // Full-body pass: goroutines (`go fn(...)` / `go func(...) { ... }(...)`), routes, middleware, and multiline calls
  const goStmtRe = /(?:^|[\s;{])go\s+/g;
  let gm: RegExpExecArray | null;
  while ((gm = goStmtRe.exec(maskedBody)) !== null) {
    const startAfterGo = gm.index + gm[0].length;
    const relLine = offsetToLine(bodyOffsets, startAfterGo);
    const lineNum = bodyStartLine + relLine - 1;
    const lineSnippet = (rawLines[relLine - 1] || '').trim();
    const restM = maskedBody.slice(startAfterGo);
    const restR = rawBody.slice(startAfterGo);

    if (/^func\s*\(/.test(restM)) {
      const braceOpen = restM.indexOf('{');
      const braceClose = braceOpen >= 0 ? findMatchingDelimiter(restM, braceOpen, '{', '}') : -1;
      const closureRaw = braceOpen >= 0 && braceClose > braceOpen ? restR.slice(braceOpen + 1, braceClose) : '';
      const closureMasked = braceOpen >= 0 && braceClose > braceOpen ? restM.slice(braceOpen + 1, braceClose) : '';
      const innerCalls: GoSpawnOp['innerCalls'] = [];
      const innerRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
      let im: RegExpExecArray | null;
      while ((im = innerRe.exec(closureMasked)) !== null) {
        if (GO_BUILTIN_CALL_IGNORE.has(im[1])) continue;
        innerCalls.push({
          receiver: im[1],
          methodName: im[2],
          rawArgs: '',
          line: lineNum + offsetToLine(computeLineOffsets(closureRaw), im.index) - 1,
          snippet: lineSnippet,
        });
      }
      goroutines.push({ line: lineNum, snippet: lineSnippet, isAnonymousFunc: true, innerCalls });
    } else {
      const callM = restM.match(/^(?:([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
      goroutines.push({
        line: lineNum,
        snippet: lineSnippet,
        targetReceiver: callM?.[1],
        targetFunc: callM?.[2],
        isAnonymousFunc: false,
        innerCalls: [],
      });
    }
  }

  // Full-body router registrations & middleware (.Use, .GET/.POST..., http.HandleFunc, etc.)
  const memberRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  let mm: RegExpExecArray | null;
  while ((mm = memberRe.exec(maskedBody)) !== null) {
    const receiver = mm[1];
    const methodName = mm[2];
    const openIdx = maskedBody.indexOf('(', mm.index + mm[0].length - 1);
    const closeIdx = openIdx >= 0 ? findMatchingDelimiter(maskedBody, openIdx, '(', ')') : -1;
    const rawArgs = closeIdx > openIdx ? rawBody.slice(openIdx + 1, closeIdx).trim() : '';
    const relLine = offsetToLine(bodyOffsets, mm.index);
    const lineNum = bodyStartLine + relLine - 1;
    const endLineNum = closeIdx > openIdx ? bodyStartLine + offsetToLine(bodyOffsets, closeIdx) - 1 : lineNum;
    const fullSnippet = rawBody.slice(mm.index, closeIdx > openIdx ? closeIdx + 1 : mm.index + 80).trim();

    if (GO_BUILTIN_CALL_IGNORE.has(receiver)) continue;

    // Middleware detection: `r.Use(mw1, mw2)` or `g.Use(...)`
    if (methodName === 'Use' && (routerVars.has(receiver) || /router|gin|echo|mux|api|v\d/i.test(receiver))) {
      const fw = routerVars.get(receiver)?.framework || (/echo/i.test(receiver) ? 'Echo' : 'Gin');
      for (const arg of splitTopLevelCommas(rawArgs)) {
        const cleanMw = arg.replace(/\(\)$/, '').split('.').pop()?.trim() || arg;
        mwOrder++;
        middlewares.push({ framework: fw, name: cleanMw, filePath, line: lineNum, order: mwOrder });
        const rv = routerVars.get(receiver);
        if (rv) rv.middlewares.push(cleanMw);
      }
      continue;
    }

    // Route registration: Gin / Echo / net/http
    const routerInfo = routerVars.get(receiver);
    if (
      (routerInfo && ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'Any', 'Handle', 'Add'].includes(methodName)) ||
      (receiver === 'http' && (methodName === 'HandleFunc' || methodName === 'Handle')) ||
      (routerInfo?.framework === 'net/http' && (methodName === 'HandleFunc' || methodName === 'Handle'))
    ) {
      const args = splitTopLevelCommas(rawArgs);
      let httpVerb = methodName.toUpperCase();
      let routeLit = '';
      let handlerTokens: string[] = [];

      if ((methodName === 'Handle' || methodName === 'Add') && args.length >= 3 && routerInfo && routerInfo.framework !== 'net/http') {
        httpVerb = (extractFirstStringLiteral(args[0]) || 'GET').toUpperCase();
        routeLit = extractFirstStringLiteral(args[1]) || args[1];
        handlerTokens = args.slice(2);
      } else if (args.length >= 2) {
        routeLit = extractFirstStringLiteral(args[0]) || args[0];
        if (methodName === 'HandleFunc' || methodName === 'Handle') httpVerb = 'GET';
        if (methodName === 'Any') httpVerb = 'ANY';
        // Support Go 1.22 `http.HandleFunc("POST /orders", h)`
        const verbRoute = routeLit.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\/.*)$/i);
        if (verbRoute) {
          httpVerb = verbRoute[1].toUpperCase();
          routeLit = verbRoute[2];
        }
        handlerTokens = args.slice(1);
      }

      if (routeLit) {
        const prefix = routerInfo?.prefix || '';
        const fullRoute = joinGoRoute(prefix, routeLit);
        const lastHandler = (handlerTokens[handlerTokens.length - 1] || '').trim();
        const extraMws = handlerTokens.slice(0, -1).map((x) => x.replace(/\(\)$/, '').trim());
        const dotIdx = lastHandler.lastIndexOf('.');
        const handlerRecv = dotIdx > 0 ? lastHandler.slice(0, dotIdx).trim() : undefined;
        let handlerSym = dotIdx > 0 ? lastHandler.slice(dotIdx + 1).trim() : lastHandler;

        // Extract inner call when handler is wrapped in middleware `AuthMiddleware(h.CreateOrder)`
        const wrapMatch = lastHandler.match(/^([A-Za-z_][A-Za-z0-9_.]*)\s*\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\)$/);
        let finalRecv = handlerRecv;
        if (wrapMatch) {
          extraMws.push(wrapMatch[1].split('.').pop()!);
          const innerDot = wrapMatch[2].lastIndexOf('.');
          finalRecv = innerDot > 0 ? wrapMatch[2].slice(0, innerDot) : undefined;
          handlerSym = innerDot > 0 ? wrapMatch[2].slice(innerDot + 1) : wrapMatch[2];
        }

        routes.push({
          framework: routerInfo?.framework || (receiver === 'http' ? 'net/http' : 'Gin'),
          httpMethod: httpVerb,
          route: fullRoute,
          groupPrefix: prefix,
          handlerReceiver: finalRecv,
          handlerSymbol: handlerSym || fullRoute,
          middlewares: [...(routerInfo?.middlewares || []), ...extraMws].filter(Boolean),
          filePath,
          startLine: lineNum,
          endLine: endLineNum,
          snippet: fullSnippet,
        });
      }
      continue;
    }

    const meta = classifyGoCallSite(receiver, methodName, rawArgs, maskedBody.slice(mm.index, mm.index + 80), importsByAlias);
    calls.push({
      receiver,
      methodName,
      rawArgs,
      line: lineNum,
      snippet: (rawLines[relLine - 1] || '').trim(),
      ...meta,
    });
  }

  // Direct top-level package calls: `FuncName(...)`
  const bareRe = /(?<![.\w])([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  while ((mm = bareRe.exec(maskedBody)) !== null) {
    const fn = mm[1];
    if (GO_BUILTIN_CALL_IGNORE.has(fn)) continue;
    const prevSlice = maskedBody.slice(Math.max(0, mm.index - 6), mm.index).trimEnd();
    if (prevSlice.endsWith('.') || prevSlice.endsWith('func')) continue;
    const openIdx = maskedBody.indexOf('(', mm.index);
    const closeIdx = openIdx >= 0 ? findMatchingDelimiter(maskedBody, openIdx, '(', ')') : -1;
    const rawArgs = closeIdx > openIdx ? rawBody.slice(openIdx + 1, closeIdx).trim() : '';
    const relLine = offsetToLine(bodyOffsets, mm.index);
    const lineNum = bodyStartLine + relLine - 1;
    calls.push({
      methodName: fn,
      rawArgs,
      line: lineNum,
      snippet: (rawLines[relLine - 1] || '').trim(),
      category: /^New[A-Z]/.test(fn) ? 'constructor' : 'call',
    });
  }

  calls.sort((a, b) => a.line - b.line);
  return {
    calls,
    channelOps,
    goroutines,
    branches,
    returns,
    routes,
    middlewares,
    hasSelect,
    usesWaitGroup,
    usesMutex,
    usesContextCancel,
  };
}

export function parseGoSourceFile(filePath: string, content: string): GoParsedFile {
  const raw = content;
  const masked = maskGoCommentsAndStrings(raw);
  const lineOffsets = computeLineOffsets(raw);
  const packageDir = getPackageDir(filePath);

  let packageName = 'main';
  const pkgMatch = masked.match(/^\s*package\s+([A-Za-z_][A-Za-z0-9_]*)\b/m);
  if (pkgMatch?.[1]) packageName = pkgMatch[1];

  // Parse imports (grouped `import ( ... )` and single `import "..."`)
  const imports: GoImportDecl[] = [];
  const importsByAlias = new Map<string, GoImportDecl>();

  const registerImportLine = (rawImpLine: string, lineNum: number) => {
    const cleaned = rawImpLine.replace(/\/\/.*$/, '').trim();
    if (!cleaned) return;
    const m = cleaned.match(/^(?:([A-Za-z_][A-Za-z0-9_]*|\.|_)\s+)?["`]([^"`]+)["`]/);
    if (!m) return;
    const alias = m[1];
    const impPath = m[2];
    const pkgName = impPath.split('/').pop() || impPath;
    const decl: GoImportDecl = {
      alias: alias && alias !== '.' && alias !== '_' ? alias : undefined,
      importPath: impPath,
      packageName: pkgName,
      isBlank: alias === '_',
      isDot: alias === '.',
      line: lineNum,
    };
    imports.push(decl);
    if (!decl.isBlank && !decl.isDot) {
      importsByAlias.set(decl.alias || decl.packageName, decl);
    }
  };

  // Scan top-level statements cleanly
  const constants: GoParsedFile['constants'] = [];
  const variables: GoParsedFile['variables'] = [];
  const types: GoTypeDecl[] = [];
  const functions: GoFuncDecl[] = [];
  const routes: GoHttpRouteDecl[] = [];
  const middlewares: GoParsedFile['middlewares'] = [];
  const localVarTypes = new Map<string, string>();

  const parseStructBody = (
    typeDecl: GoTypeDecl,
    rawBody: string,
    maskedBody: string,
    bodyStartLine: number
  ) => {
    const rLines = rawBody.split('\n');
    const mLines = maskedBody.split('\n');
    for (let li = 0; li < mLines.length; li++) {
      const mLine = mLines[li].trim();
      const rLine = (rLines[li] || '').trim();
      if (!mLine) continue;
      const lineNum = bodyStartLine + li;
      const tagMatch = rLine.match(/`([^`]+)`\s*(?:\/\/.*)?$/);
      const rawTag = tagMatch?.[1];
      const gormTag = rawTag ? extractGoTag(rawTag, 'gorm') : undefined;

      // Single identifier or pkg.Type without separate field name -> embedded struct/interface!
      const embeddedM = mLine.match(/^(\*?\s*(?:[A-Za-z_][A-Za-z0-9_]*\.)?[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?)$/);
      if (embeddedM) {
        const norm = normalizeGoTypeRef(embeddedM[1]);
        typeDecl.embeddedTypes.push(norm.baseType);
        typeDecl.fields.push({
          name: norm.baseType,
          rawType: embeddedM[1].trim(),
          baseType: norm.baseType,
          isEmbedded: true,
          isPointer: norm.isPointer,
          isSlice: false,
          isChannel: false,
          rawTag,
          gormTag,
          line: lineNum,
          snippet: rLine,
        });
        continue;
      }

      const fieldM = mLine.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/);
      if (fieldM) {
        const fName = fieldM[1];
        const rFieldType = rLine.replace(/`[^`]*`\s*(?:\/\/.*)?$/, '').slice(fieldM[1].length).trim().replace(/\/\/.*$/, '').trim();
        const norm = normalizeGoTypeRef(rFieldType);
        typeDecl.fields.push({
          name: fName,
          rawType: rFieldType,
          baseType: norm.baseType,
          isEmbedded: false,
          isPointer: norm.isPointer,
          isSlice: norm.isSlice,
          isChannel: norm.isChannel,
          channelElemType: norm.channelElemType,
          rawTag,
          gormTag,
          line: lineNum,
          snippet: rLine,
        });
      }
    }
  };

  const parseInterfaceBody = (
    typeDecl: GoTypeDecl,
    rawBody: string,
    maskedBody: string,
    bodyStartLine: number
  ) => {
    const rLines = rawBody.split('\n');
    const mLines = maskedBody.split('\n');
    for (let li = 0; li < mLines.length; li++) {
      const mLine = mLines[li].trim();
      const rLine = (rLines[li] || '').trim();
      if (!mLine) continue;
      const lineNum = bodyStartLine + li;

      const sigM = mLine.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]+\])?\s*\(/);
      if (sigM) {
        const pOpen = mLine.indexOf('(');
        const pClose = findMatchingDelimiter(mLine, pOpen, '(', ')');
        const paramsStr = pClose > pOpen ? mLine.slice(pOpen + 1, pClose) : '';
        const retStr = pClose > pOpen ? mLine.slice(pClose + 1).trim() : '';
        const pCount = paramsStr.trim() ? parseGoParamList(paramsStr, paramsStr).length : 0;
        const rCount = parseGoReturnList(retStr).length;
        typeDecl.interfaceMethods.push({
          name: sigM[1],
          paramCount: pCount,
          returnCount: rCount,
          rawSig: rLine,
          line: lineNum,
        });
      } else if (/^(?:[A-Za-z_][A-Za-z0-9_]*\.)?[A-Za-z_][A-Za-z0-9_]*$/.test(mLine)) {
        typeDecl.embeddedTypes.push(normalizeGoTypeRef(mLine).baseType);
      }
    }
  };

  let i = 0;
  const len = masked.length;
  while (i < len) {
    // Skip whitespace/newlines
    while (i < len && /\s/.test(masked[i])) i++;
    if (i >= len) break;

    const lineStart = i;
    const lineNum = offsetToLine(lineOffsets, lineStart);

    // Check top-level keyword
    const slice200 = masked.slice(i, Math.min(len, i + 250));

    // 1. package directive
    if (/^package\b/.test(slice200)) {
      const nl = masked.indexOf('\n', i);
      i = nl >= 0 ? nl + 1 : len;
      continue;
    }

    // 2. import (...) or import "..."
    if (/^import\b/.test(slice200)) {
      const afterKw = masked.slice(i + 6).search(/\S/);
      const nextCharIdx = i + 6 + (afterKw >= 0 ? afterKw : 0);
      if (masked[nextCharIdx] === '(') {
        const closeP = findMatchingDelimiter(masked, nextCharIdx, '(', ')');
        if (closeP > nextCharIdx) {
          const impLines = raw.slice(nextCharIdx + 1, closeP).split('\n');
          const impStartLine = offsetToLine(lineOffsets, nextCharIdx + 1);
          for (let li = 0; li < impLines.length; li++) {
            registerImportLine(impLines[li], impStartLine + li);
          }
          i = closeP + 1;
          continue;
        }
      } else {
        const nl = masked.indexOf('\n', i);
        const end = nl >= 0 ? nl : len;
        registerImportLine(raw.slice(i + 6, end), lineNum);
        i = end + 1;
        continue;
      }
    }

    // 3. const / var declarations
    if (/^(const|var)\b/.test(slice200)) {
      const kw = slice200.startsWith('const') ? 'const' : 'var';
      const afterKw = masked.slice(i + kw.length).search(/\S/);
      const nextCharIdx = i + kw.length + (afterKw >= 0 ? afterKw : 0);
      if (masked[nextCharIdx] === '(') {
        const closeP = findMatchingDelimiter(masked, nextCharIdx, '(', ')');
        if (closeP > nextCharIdx) {
          const innerLines = raw.slice(nextCharIdx + 1, closeP).split('\n');
          const baseL = offsetToLine(lineOffsets, nextCharIdx + 1);
          for (let li = 0; li < innerLines.length; li++) {
            const cleaned = innerLines[li].replace(/\/\/.*$/, '').trim();
            const identM = cleaned.match(/^([A-Za-z_][A-Za-z0-9_]*)\b(?:\s+([^=]+))?/);
            if (identM) {
              if (kw === 'const') constants.push({ name: identM[1], line: baseL + li });
              else {
                const rawT = (identM[2] || '').trim();
                const norm = normalizeGoTypeRef(rawT);
                variables.push({
                  name: identM[1],
                  rawType: rawT,
                  isChannel: norm.isChannel,
                  channelElemType: norm.channelElemType,
                  line: baseL + li,
                });
              }
            }
          }
          i = closeP + 1;
          continue;
        }
      } else {
        const nl = masked.indexOf('\n', i);
        const end = nl >= 0 ? nl : len;
        const single = raw.slice(i + kw.length, end).replace(/\/\/.*$/, '').trim();
        const identM = single.match(/^([A-Za-z_][A-Za-z0-9_]*)\b(?:\s+([^=]+))?/);
        if (identM) {
          if (kw === 'const') constants.push({ name: identM[1], line: lineNum });
          else {
            const rawT = (identM[2] || '').trim();
            const norm = normalizeGoTypeRef(rawT);
            variables.push({
              name: identM[1],
              rawType: rawT,
              isChannel: norm.isChannel,
              channelElemType: norm.channelElemType,
              isBuffered: /make\s*\(\s*chan\s+[^,]+,/.test(single),
              line: lineNum,
            });
          }
        }
        i = end + 1;
        continue;
      }
    }

    // 4. type declarations: struct / interface / alias / defined
    if (/^type\b/.test(slice200)) {
      const rest = masked.slice(i);
      const braceIdxRel = rest.search(/\{|\n/);
      // Check for `type Name[T] struct {` or `type Name[T] interface {`
      const typeStructM = rest.match(/^type\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*\[([^\]]+)\])?\s+(struct|interface)\s*\{/);
      if (typeStructM) {
        const tName = typeStructM[1];
        const genericParams = typeStructM[2] ? splitTopLevelCommas(typeStructM[2]) : [];
        const kind = typeStructM[3] as 'struct' | 'interface';
        const openBrace = i + typeStructM[0].length - 1;
        const closeBrace = findMatchingDelimiter(masked, openBrace, '{', '}');
        if (closeBrace > openBrace) {
          const endLine = offsetToLine(lineOffsets, closeBrace);
          const typeDecl: GoTypeDecl = {
            kind,
            name: tName,
            packageName,
            packageDir,
            fqName: `${packageName}.${tName}`,
            filePath,
            genericParams,
            isExported: /^[A-Z]/.test(tName),
            fields: [],
            embeddedTypes: [],
            interfaceMethods: [],
            startLine: lineNum,
            endLine,
            lineRange: `${lineNum}–${endLine}`,
            snippet: raw.slice(i, Math.min(len, closeBrace + 1)).split('\n').slice(0, 14).join('\n'),
          };
          const innerRaw = raw.slice(openBrace + 1, closeBrace);
          const innerMasked = masked.slice(openBrace + 1, closeBrace);
          const bodyStartL = offsetToLine(lineOffsets, openBrace + 1);
          if (kind === 'struct') parseStructBody(typeDecl, innerRaw, innerMasked, bodyStartL);
          else parseInterfaceBody(typeDecl, innerRaw, innerMasked, bodyStartL);
          types.push(typeDecl);
          i = closeBrace + 1;
          continue;
        }
      }

      // Single-line type alias / defined type `type OrderID string` or `type DTO = OrderDto`
      const nl = masked.indexOf('\n', i);
      const end = nl >= 0 ? nl : len;
      const singleTypeM = masked.slice(i, end).match(/^type\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*\[([^\]]+)\])?\s*(=)?\s*([^\s{]+.*)$/);
      if (singleTypeM && braceIdxRel !== 0) {
        const tName = singleTypeM[1];
        types.push({
          kind: singleTypeM[3] ? 'alias' : 'defined',
          name: tName,
          packageName,
          packageDir,
          fqName: `${packageName}.${tName}`,
          filePath,
          genericParams: singleTypeM[2] ? splitTopLevelCommas(singleTypeM[2]) : [],
          isExported: /^[A-Z]/.test(tName),
          aliasTarget: singleTypeM[4].trim(),
          fields: [],
          embeddedTypes: [],
          interfaceMethods: [],
          startLine: lineNum,
          endLine: lineNum,
          lineRange: `${lineNum}`,
          snippet: raw.slice(i, end).trim(),
        });
      }
      i = end + 1;
      continue;
    }

    // 5. Function or receiver method: `func [(r *Svc)] Name[T](params) [(returns)] { body }`
    if (/^func\b/.test(slice200)) {
      let cur = i + 4;
      while (cur < len && /\s/.test(masked[cur])) cur++;

      let receiverName: string | undefined;
      let receiverType: string | undefined;
      let isPointerReceiver = false;

      // Optional receiver `(s *OrderService)`
      if (masked[cur] === '(') {
        const closeRecv = findMatchingDelimiter(masked, cur, '(', ')');
        if (closeRecv > cur) {
          const recvText = masked.slice(cur + 1, closeRecv).trim();
          const rm = recvText.match(/^(?:([A-Za-z_][A-Za-z0-9_]*)\s+)?(.+)$/);
          if (rm) {
            receiverName = rm[1];
            const normRecv = normalizeGoTypeRef(rm[2]);
            receiverType = normRecv.baseType;
            isPointerReceiver = normRecv.isPointer;
          }
          cur = closeRecv + 1;
          while (cur < len && /\s/.test(masked[cur])) cur++;
        }
      }

      // Function name & optional generics `[T any]`
      const nameM = masked.slice(cur).match(/^([A-Za-z_][A-Za-z0-9_]*)/);
      if (nameM) {
        const fnName = nameM[1];
        cur += fnName.length;
        while (cur < len && /\s/.test(masked[cur])) cur++;

        let genericParams: string[] = [];
        if (masked[cur] === '[') {
          const closeGen = findMatchingDelimiter(masked, cur, '[', ']');
          if (closeGen > cur) {
            genericParams = splitTopLevelCommas(raw.slice(cur + 1, closeGen));
            cur = closeGen + 1;
            while (cur < len && /\s/.test(masked[cur])) cur++;
          }
        }

        if (masked[cur] === '(') {
          const closeParams = findMatchingDelimiter(masked, cur, '(', ')');
          if (closeParams > cur) {
            const rawParams = raw.slice(cur + 1, closeParams);
            const maskedParams = masked.slice(cur + 1, closeParams);
            const params = parseGoParamList(rawParams, maskedParams);
            cur = closeParams + 1;

            // Find opening `{` of function body while preserving return types between `)` and `{`
            let braceOpen = -1;
            let parenBal = 0;
            let k = cur;
            while (k < len) {
              if (masked[k] === '(') parenBal++;
              else if (masked[k] === ')') parenBal = Math.max(0, parenBal - 1);
              else if (masked[k] === '{' && parenBal === 0) {
                braceOpen = k;
                break;
              } else if (masked[k] === '\n' && parenBal === 0 && masked.slice(cur, k).trim() === '') {
                break;
              }
              k++;
            }

            if (braceOpen > cur) {
              const closeBody = findMatchingDelimiter(masked, braceOpen, '{', '}');
              if (closeBody > braceOpen) {
                const returnTypes = parseGoReturnList(raw.slice(cur, braceOpen));
                const endLine = offsetToLine(lineOffsets, closeBody);
                const rawBody = raw.slice(braceOpen + 1, closeBody);
                const maskedBody = masked.slice(braceOpen + 1, closeBody);
                const bodyStartL = offsetToLine(lineOffsets, braceOpen + 1);
                const fnLocalVars = new Map<string, string>();
                for (const p of params) {
                  if (p.name && p.baseType && !GO_BUILTIN_TYPES.has(p.baseType)) {
                    fnLocalVars.set(p.name, p.rawType);
                  }
                }
                const scanned = scanGoBody(rawBody, maskedBody, bodyStartL, importsByAlias, fnLocalVars, filePath);
                for (const [kVar, vType] of fnLocalVars.entries()) {
                  localVarTypes.set(`${fnName}.${kVar}`, vType);
                }

                routes.push(...scanned.routes);
                middlewares.push(...scanned.middlewares);

                functions.push({
                  name: fnName,
                  packageName,
                  packageDir,
                  filePath,
                  receiverName,
                  receiverType,
                  isPointerReceiver,
                  isExported: /^[A-Z]/.test(fnName),
                  isConstructor: !receiverType && /^New[A-Z]/.test(fnName),
                  genericParams,
                  parameters: params,
                  returnTypes,
                  startLine: lineNum,
                  endLine,
                  lineRange: `${lineNum}–${endLine}`,
                  rawBody,
                  maskedBody,
                  snippet: raw.slice(i, Math.min(len, closeBody + 1)).split('\n').slice(0, 18).join('\n'),
                  calls: scanned.calls,
                  channelOps: scanned.channelOps,
                  goroutines: scanned.goroutines,
                  branches: scanned.branches,
                  returns: scanned.returns,
                  hasSelect: scanned.hasSelect,
                  usesWaitGroup: scanned.usesWaitGroup,
                  usesMutex: scanned.usesMutex,
                  usesContextCancel: scanned.usesContextCancel,
                });

                i = closeBody + 1;
                continue;
              }
            }
          }
        }
      }
    }

    // Advance to next line
    const nextNl = masked.indexOf('\n', i);
    i = nextNl >= 0 ? nextNl + 1 : len;
  }

  return {
    filePath,
    packageName,
    packageDir,
    imports,
    constants,
    variables,
    types,
    functions,
    routes,
    middlewares,
    localVarTypes,
  };
}

// ============================================================================
// 6. FULL GO ARCHITECTURE, DEPENDENCY & CONCURRENCY RECONSTRUCTOR
// ============================================================================

export function analyzeGoCodebase(
  files: Array<{ path: string; content: string; isBinary?: boolean }>,
  existingEntityMap?: Map<string, ArchitectureEntity>
): GoAnalysisOutput {
  const entities: ArchitectureEntity[] = [];
  const relationships: ArchitectureRelationship[] = [];
  const externalDependencies: ExternalDependencyItem[] = [];
  const unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }> = [];
  const executionHints: ExecutionFlowMethodHint[] = [];
  const goMods: GoModuleManifest[] = [];
  const goWorks: GoWorkspaceManifest[] = [];
  let goSumPackagesCount = 0;

  const limitations: string[] = [
    'Go static analysis uses deterministic lexical & balanced-brace structural parsing without live go/types compilation.',
    'Dynamic reflect.ValueOf/MethodByName, runtime-computed route strings or queue topics, and unresolvable interface implementations are classified conservatively as INFERRED or UNRESOLVED.',
    'Static execution paths reconstruct handler/service/repository/goroutine/channel relationships from source syntax and do not represent runtime execution telemetry.',
  ];

  const entityMap = new Map<string, ArchitectureEntity>(existingEntityMap || []);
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
      if (classified.component_category) {
        existing.component_category = classified.component_category;
        existing.is_runtime_component = classified.is_runtime_component;
        existing.operational_spof_eligible = classified.operational_spof_eligible;
        existing.classification_reason = classified.classification_reason;
      }
    }
  };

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
    unresolvedReason?: string,
    relationshipState?: RelationshipState,
    symbol?: string
  ): ArchitectureRelationship | undefined => {
    if (!sourceId || !targetId || sourceId === targetId) return undefined;
    const derivedState: RelationshipState =
      relationshipState ||
      (resolutionStatus === 'UNRESOLVED' || resolutionStatus === 'AMBIGUOUS'
        ? 'UNRESOLVED'
        : confidence === 'MEDIUM'
        ? 'INFERRED'
        : confidence === 'LOW'
        ? 'UNRESOLVED'
        : 'CONFIRMED');

    const relId = `rel-${sourceId}-${targetId}-${type}`;
    const existingRel = relationships.find((r) => r.id === relId);
    const refEntry = {
      sourceFile: filePath,
      line,
      lineEnd: lineEnd || line,
      lineRange: lineRange || `${line}`,
      snippet,
      statement: snippet.split('\n')[0].trim().slice(0, 120),
      type,
    };

    if (existingRel) {
      if (!existingRel.contributingReferences) {
        existingRel.contributingReferences = existingRel.sourceEvidence
          ? [
              {
                sourceFile: existingRel.sourceEvidence.file || filePath,
                line: existingRel.sourceEvidence.line,
                lineEnd: existingRel.sourceEvidence.lineEnd,
                lineRange: existingRel.sourceEvidence.lineRange,
                snippet: existingRel.sourceEvidence.snippet,
                statement: existingRel.sourceEvidence.statement,
                type: existingRel.type,
              },
            ]
          : [];
      }
      if (!existingRel.contributingReferences.some((c) => c.sourceFile === filePath && c.line === line)) {
        existingRel.contributingReferences.push(refEntry);
      }
      existingRel.aggregatedCount = existingRel.contributingReferences.length;
      return existingRel;
    }

    const evidence: SourceEvidence = {
      file: filePath,
      line,
      lineEnd: lineEnd || line,
      lineRange: lineRange || `${line}`,
      symbol,
      snippet,
      statement: snippet.split('\n')[0].trim().slice(0, 120),
      method,
      extractionMethod: method,
      confidence,
      resolutionStatus,
      relationshipState: derivedState,
      unresolvedReason,
    };

    const rel: ArchitectureRelationship = {
      id: relId,
      source: sourceId,
      target: targetId,
      type,
      protocol,
      extractionMethod: method,
      confidence,
      resolutionStatus,
      relationshipState: derivedState,
      sourceEvidence: evidence,
      aggregatedCount: 1,
      contributingReferences: [refEntry],
    };
    relationships.push(rel);
    return rel;
  };

  // STEP 1: Parse Go manifests (go.mod, go.sum, go.work)
  for (const f of files) {
    if (f.isBinary) continue;
    const lower = f.path.toLowerCase();
    const baseName = lower.split(/[/\\]/).pop() || '';
    if (baseName === 'go.mod') {
      const mod = parseGoModFile(f.path, f.content);
      goMods.push(mod);
      for (const req of mod.requires) {
        if (!externalDependencies.some((e) => e.name === req.path)) {
          externalDependencies.push({
            name: req.path,
            version: req.version,
            manifest: f.path,
            type: req.indirect ? 'Go Module (indirect)' : 'Go Module',
          });
        }
      }
    } else if (baseName === 'go.sum') {
      goSumPackagesCount += parseGoSumFile(f.path, f.content);
    } else if (baseName === 'go.work') {
      goWorks.push(parseGoWorkFile(f.path, f.content));
    }
  }

  // STEP 2: Parse non-test `.go` source files
  const parsedFiles: GoParsedFile[] = [];
  for (const f of files) {
    if (f.isBinary) continue;
    const lower = f.path.toLowerCase();
    if (!lower.endsWith('.go')) continue;
    // Note: Keep *_test.go files out of production component extraction unless no non-test files exist
    if (lower.endsWith('_test.go') || lower.includes('/testdata/')) continue;
    parsedFiles.push(parseGoSourceFile(f.path, f.content));
  }

  // Aggregate parsed structs, interfaces, functions, routes
  const allTypes: GoTypeDecl[] = parsedFiles.flatMap((pf) => pf.types);
  const allFuncs: GoFuncDecl[] = parsedFiles.flatMap((pf) => pf.functions);
  const allRoutes: GoHttpRouteDecl[] = parsedFiles.flatMap((pf) => pf.routes);
  const allMiddlewares = parsedFiles.flatMap((pf) => pf.middlewares);

  const typesByName = new Map<string, GoTypeDecl[]>();
  const methodsByReceiver = new Map<string, GoFuncDecl[]>();
  for (const t of allTypes) {
    const arr = typesByName.get(t.name) || [];
    arr.push(t);
    typesByName.set(t.name, arr);
  }
  for (const fn of allFuncs) {
    if (fn.receiverType) {
      const arr = methodsByReceiver.get(fn.receiverType) || [];
      arr.push(fn);
      methodsByReceiver.set(fn.receiverType, arr);
    }
  }

  const rootModule = goMods[0];
  const rootModStem = rootModule?.modulePath?.split('/').pop() || 'go-application';

  // Detect GORM / SQL drivers across imports + Open() calls
  const detectedDbDrivers = new Set<string>();
  for (const pf of parsedFiles) {
    for (const imp of pf.imports) {
      const drv = detectDbDriverFromExpr(imp.importPath);
      if (drv) detectedDbDrivers.add(drv);
    }
    for (const fn of pf.functions) {
      for (const cs of fn.calls) {
        if (cs.dbDriverHint) detectedDbDrivers.add(cs.dbDriverHint);
      }
    }
  }
  const hasGorm =
    parsedFiles.some((pf) => pf.imports.some((imp) => imp.importPath.includes('gorm.io/gorm'))) ||
    allFuncs.some((fn) => fn.calls.some((cs) => cs.category === 'gorm_open' || cs.category === 'gorm_op')) ||
    allTypes.some((t) => t.fields.some((fld) => Boolean(fld.gormTag)));
  const hasSqlDb =
    parsedFiles.some((pf) => pf.imports.some((imp) => imp.importPath === 'database/sql')) ||
    allFuncs.some((fn) => fn.calls.some((cs) => cs.category === 'sql_open' || cs.category === 'sql_op'));

  // Determine DB provider strictly from explicit driver evidence
  const primaryDbProvider =
    detectedDbDrivers.size === 1
      ? Array.from(detectedDbDrivers)[0]
      : detectedDbDrivers.size > 1
      ? Array.from(detectedDbDrivers).join(' / ')
      : undefined;

  let sharedDatabaseId: string | null = null;
  const ensureDatabaseEntity = (filePath: string, line: number): string => {
    if (sharedDatabaseId) return sharedDatabaseId;
    const ormLabel = hasGorm && hasSqlDb ? 'GORM / database/sql' : hasGorm ? 'GORM' : hasSqlDb ? 'database/sql' : 'SQL';
    const techLabel =
      primaryDbProvider || (hasGorm ? 'Relational Database (GORM)' : 'Relational Database (database/sql)');
    const dbName = primaryDbProvider
      ? `${primaryDbProvider} Database`
      : hasGorm
      ? 'GORM Database'
      : 'SQL Database';
    sharedDatabaseId = sanitizeId(`db-${techLabel}`);
    registerEntity({
      id: sharedDatabaseId,
      name: dbName,
      type: 'Database',
      technology: techLabel,
      source: 'Detected',
      description: primaryDbProvider
        ? `${primaryDbProvider} datastore accessed via ${ormLabel}`
        : `Database accessed via ${ormLabel} (driver unspecified in analyzed files)`,
      metadata: {
        role: 'database',
        framework: ormLabel,
        language: 'Go',
        filePath,
        line,
      },
      sourceEvidence: {
        file: filePath,
        line,
        lineRange: `${line}`,
        method: hasGorm ? 'GORM Driver Extractor' : 'database/sql Extractor',
        confidence: primaryDbProvider ? 'HIGH' : 'MEDIUM',
        relationshipState: primaryDbProvider ? 'CONFIRMED' : 'INFERRED',
      },
    });
    return sharedDatabaseId;
  };

  // Detect GORM entity struct models (referenced by AutoMigrate or gorm struct tags or models pkg)
  const gormModelNames = new Set<string>();
  for (const fn of allFuncs) {
    for (const cs of fn.calls) {
      if (cs.category === 'gorm_op' && cs.gormTargetModel) {
        gormModelNames.add(cs.gormTargetModel);
      }
      if (cs.methodName === 'AutoMigrate') {
        for (const arg of splitTopLevelCommas(cs.rawArgs)) {
          const m = arg.match(/&\s*([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
          if (m?.[1]) gormModelNames.add(m[1]);
        }
      }
    }
  }
  for (const t of allTypes) {
    if (
      t.kind === 'struct' &&
      (t.fields.some((fld) => Boolean(fld.gormTag) || (fld.isEmbedded && fld.baseType === 'Model')) ||
        /(?:^|\/)(?:model|models|entity|entities|domain)\b/i.test(t.packageDir))
    ) {
      if (!/(?:DTO|Request|Response|Event)$/i.test(t.name)) {
        gormModelNames.add(t.name);
      }
    }
  }

  // STEP 3: Register Go structs, interfaces, and standalone package/middleware/handler/worker functions
  const entityIdByFqName = new Map<string, string>();
  const entityIdBySimpleName = new Map<string, string>();

  const inferGoStructRole = (t: GoTypeDecl): { type: ArchitectureEntity['type']; role: string; tech: string } => {
    const meths = methodsByReceiver.get(t.name) || [];
    const handlesHttp = meths.some((m) =>
      m.parameters.some((p) => p.rawType.includes('gin.Context') || p.rawType.includes('echo.Context') || p.rawType.includes('http.ResponseWriter'))
    ) || allRoutes.some((r) => {
      const fType = parsedFiles.flatMap((pf) => pf.functions).find((fn) => fn.filePath === r.filePath);
      const recvType = fType?.parameters.find((p) => p.name === r.handlerReceiver)?.baseType;
      return recvType === t.name || t.name.endsWith('Handler') || t.name.endsWith('Controller');
    });
    const lowerDir = t.packageDir.toLowerCase();

    if (handlesHttp || /handler|controller/i.test(t.name) || /(?:^|\/)handlers?(?:$|\/)/.test(lowerDir)) {
      return { type: 'Service', role: 'controller', tech: 'Go HTTP Handler' };
    }
    if (/worker|consumer|subscriber/i.test(t.name) || /(?:^|\/)(?:workers?|consumers?)(?:$|\/)/.test(lowerDir)) {
      return { type: 'Service', role: 'consumer', tech: 'Go Worker / Goroutine Consumer' };
    }
    if (/repo|repository|store|dao/i.test(t.name) || /(?:^|\/)(?:repositories|repo|store)(?:$|\/)/.test(lowerDir) || t.fields.some((fld) => fld.baseType === 'DB' && fld.rawType.includes('gorm'))) {
      return { type: 'Service', role: 'repository', tech: hasGorm ? 'Go Repository (GORM)' : 'Go Repository' };
    }
    if (/middleware/i.test(t.name) || /(?:^|\/)middleware(?:$|\/)/.test(lowerDir)) {
      return { type: 'Service', role: 'middleware', tech: 'Go HTTP Middleware' };
    }
    if (/client|gateway/i.test(t.name) || /(?:^|\/)clients?(?:$|\/)/.test(lowerDir)) {
      return { type: 'Service', role: 'client', tech: 'Go HTTP Client Wrapper' };
    }
    if (/service|usecase|manager/i.test(t.name) || /(?:^|\/)services?(?:$|\/)/.test(lowerDir) || t.fields.some((fld) => fld.isChannel)) {
      return { type: 'Service', role: 'service', tech: 'Go Service' };
    }
    if (/config|options|settings/i.test(t.name)) {
      return { type: 'Module', role: 'config', tech: 'Go Configuration Struct' };
    }
    if (gormModelNames.has(t.name)) {
      return { type: 'Module', role: 'entity', tech: hasGorm ? 'GORM Entity Model (Go)' : 'Go Data Model' };
    }
    if (/(?:dto|request|response|event|payload|message)$/i.test(t.name) || /(?:^|\/)(?:models?|dto|dtos|events?)(?:$|\/)/.test(lowerDir)) {
      return { type: 'Module', role: 'dto', tech: 'Go Data Model / DTO' };
    }
    return { type: 'Module', role: 'struct', tech: 'Go Struct' };
  };

  for (const t of allTypes) {
    if (t.kind === 'alias' || t.kind === 'defined') {
      const id = sanitizeId(`${t.packageName}-${t.name}`);
      entityIdByFqName.set(t.fqName, id);
      entityIdBySimpleName.set(t.name, id);
      registerEntity({
        id,
        name: t.name,
        type: 'Module',
        technology: 'Go Type Definition',
        source: 'Detected',
        description: `Go ${t.kind} type ${t.fqName} (${t.aliasTarget || ''}) in ${t.filePath}`,
        metadata: { filePath: t.filePath, language: 'Go', kind: t.kind, role: 'dto', package: t.packageName, line: t.startLine },
        sourceEvidence: {
          file: t.filePath,
          line: t.startLine,
          lineRange: t.lineRange,
          method: 'Go Structural Parser',
          confidence: 'HIGH',
          relationshipState: 'CONFIRMED',
        },
      });
      continue;
    }

    if (t.kind === 'interface') {
      const id = sanitizeId(t.name);
      entityIdByFqName.set(t.fqName, id);
      entityIdBySimpleName.set(t.name, id);
      registerEntity({
        id,
        name: t.name,
        type: 'Module',
        technology: 'Go Interface',
        source: 'Detected',
        description: `Go interface ${t.fqName} (${t.interfaceMethods.length} method contract(s)) in ${t.filePath}`,
        metadata: {
          filePath: t.filePath,
          language: 'Go',
          kind: 'interface',
          role: 'interface',
          package: t.packageName,
          methods: t.interfaceMethods.map((m) => m.name),
          line: t.startLine,
          endLine: t.endLine,
          lineRange: t.lineRange,
        },
        sourceEvidence: {
          file: t.filePath,
          line: t.startLine,
          lineEnd: t.endLine,
          lineRange: t.lineRange,
          symbol: t.fqName,
          snippet: t.snippet.split('\n')[0],
          method: 'Go Structural Parser',
          confidence: 'HIGH',
          relationshipState: 'CONFIRMED',
        },
      });
      continue;
    }

    // Struct declaration
    const roleInfo = inferGoStructRole(t);
    const entId = sanitizeId(t.name);
    entityIdByFqName.set(t.fqName, entId);
    entityIdBySimpleName.set(t.name, entId);
    registerEntity({
      id: entId,
      name: t.name,
      type: roleInfo.type,
      technology: roleInfo.tech,
      source: 'Detected',
      description: `Go struct ${t.fqName} (${roleInfo.role}) defined in ${t.filePath}`,
      metadata: {
        filePath: t.filePath,
        language: 'Go',
        package: t.packageName,
        packageDir: t.packageDir,
        kind: 'struct',
        role: roleInfo.role,
        genericParams: t.genericParams,
        line: t.startLine,
        endLine: t.endLine,
        lineRange: t.lineRange,
      },
      sourceEvidence: {
        file: t.filePath,
        line: t.startLine,
        lineEnd: t.endLine,
        lineRange: t.lineRange,
        symbol: t.fqName,
        snippet: t.snippet.split('\n')[0],
        description: `Go struct "${t.name}" declared in ${t.filePath}`,
        method: 'Go Structural Parser',
        confidence: 'HIGH',
        relationshipState: 'CONFIRMED',
      },
    });
  }

  // Register standalone middleware or route-handler or channel-worker functions when not attached to a struct
  const funcEntityIdByName = new Map<string, string>();
  const mwNames = new Set(allMiddlewares.map((m) => m.name));
  for (const r of allRoutes) mwNames && r.middlewares.forEach((m) => mwNames.add(m));

  for (const fn of allFuncs) {
    if (fn.receiverType) continue;
    const isRouteFn = allRoutes.some((r) => !r.handlerReceiver && r.handlerSymbol === fn.name);
    const isMwFn = mwNames.has(fn.name);
    const hasChannelRecv = fn.channelOps.some((c) => c.kind === 'recv');
    const isMainFn = fn.packageName === 'main' && fn.name === 'main';

    if (isMwFn || isRouteFn || hasChannelRecv) {
      const fId = sanitizeId(`${fn.packageName}-${fn.name}`);
      funcEntityIdByName.set(`${fn.packageName}.${fn.name}`, fId);
      funcEntityIdByName.set(fn.name, fId);
      const role = isMwFn ? 'middleware' : hasChannelRecv ? 'consumer' : 'controller';
      const tech = isMwFn ? 'Go HTTP Middleware' : hasChannelRecv ? 'Go Goroutine Worker' : 'Go HTTP Handler';
      registerEntity({
        id: fId,
        name: `${fn.packageName}.${fn.name}`,
        type: 'Service',
        technology: tech,
        source: 'Detected',
        description: `Go ${role} function ${fn.name} in ${fn.filePath}`,
        metadata: {
          filePath: fn.filePath,
          language: 'Go',
          package: fn.packageName,
          role,
          line: fn.startLine,
          endLine: fn.endLine,
          lineRange: fn.lineRange,
        },
        sourceEvidence: {
          file: fn.filePath,
          line: fn.startLine,
          lineEnd: fn.endLine,
          lineRange: fn.lineRange,
          symbol: fn.name,
          snippet: fn.snippet.split('\n')[0],
          method: 'Go Structural Parser',
          confidence: 'HIGH',
          relationshipState: 'CONFIRMED',
        },
      });
    } else if (!isMainFn && fn.isConstructor) {
      // Constructor wiring targets return type entity when available
      const firstRet = fn.returnTypes[0];
      if (firstRet) {
        const retNorm = normalizeGoTypeRef(firstRet);
        const tgt = typesByName.get(retNorm.baseType)?.[0];
        if (tgt) {
          funcEntityIdByName.set(`${fn.packageName}.${fn.name}`, entityIdByFqName.get(tgt.fqName)!);
          funcEntityIdByName.set(fn.name, entityIdByFqName.get(tgt.fqName)!);
        }
      }
    }
  }

  // Register Host Application entity (`main.go` / `go.mod`) if main or routes exist
  const mainFunc = allFuncs.find((f) => f.packageName === 'main' && f.name === 'main');
  let hostAppId: string | null = null;
  if (mainFunc || allRoutes.length > 0 || rootModule) {
    const appName = rootModStem ? `${rootModStem} Service` : 'Go Web Application';
    hostAppId = sanitizeId(appName);
    const frameworksUsed: string[] = [];
    if (allRoutes.some((r) => r.framework === 'Gin')) frameworksUsed.push('Gin');
    if (allRoutes.some((r) => r.framework === 'Echo')) frameworksUsed.push('Echo');
    if (allRoutes.some((r) => r.framework === 'net/http')) frameworksUsed.push('net/http');
    const tech = frameworksUsed.length > 0 ? `Go (${frameworksUsed.join(', ')})` : 'Go / .go';

    registerEntity({
      id: hostAppId,
      name: appName,
      type: 'Application',
      technology: tech,
      source: 'Detected',
      description: `Go module host application (${rootModule?.modulePath || mainFunc?.filePath || 'main.go'}${rootModule?.goVersion ? `, Go ${rootModule.goVersion}` : ''})`,
      metadata: {
        filePath: mainFunc?.filePath || rootModule?.filePath || 'go.mod',
        language: 'Go',
        modulePath: rootModule?.modulePath,
        goVersion: rootModule?.goVersion,
        role: 'application',
        line: mainFunc?.startLine || 1,
      },
      sourceEvidence: {
        file: mainFunc?.filePath || rootModule?.filePath || 'go.mod',
        line: mainFunc?.startLine || 1,
        lineRange: `${mainFunc?.startLine || 1}`,
        method: 'Go Module & Main Entrypoint Extractor',
        confidence: 'HIGH',
        relationshipState: 'CONFIRMED',
      },
    });
  }

  // STEP 4: Constructor & Main Wiring Resolution + Implicit Go Interface Satisfaction
  // Track concrete struct implementations assigned/returned for interfaces in constructors & main()
  const confirmedImplByInterface = new Map<string, Set<string>>(); // ifaceName -> concreteStructNames

  // Check constructors `func NewX(...) (InterfaceOrPtr)` returning `&ConcreteStruct{...}`
  for (const fn of allFuncs) {
    if (!fn.isConstructor || fn.returnTypes.length === 0) continue;
    const retNorm = normalizeGoTypeRef(fn.returnTypes[0]);
    const retDecl = typesByName.get(retNorm.baseType)?.[0];
    if (retDecl?.kind === 'interface') {
      const litMatch = fn.maskedBody.match(/return\s+&\s*([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
      if (litMatch?.[1] && typesByName.has(litMatch[1])) {
        const set = confirmedImplByInterface.get(retDecl.name) || new Set<string>();
        set.add(litMatch[1]);
        confirmedImplByInterface.set(retDecl.name, set);
      }
    }
  }

  // Also inspect constructor invocations `NewService(repo)` to confirm interface wiring
  const parsedFileByPath = new Map(parsedFiles.map((pf) => [pf.filePath, pf]));
  for (const fn of allFuncs) {
    const pf = parsedFileByPath.get(fn.filePath);
    for (const cs of fn.calls) {
      if (cs.category !== 'constructor') continue;
      const ctorDecl = allFuncs.find((c) => c.isConstructor && c.name === cs.methodName);
      if (!ctorDecl) continue;
      const argTokens = splitTopLevelCommas(cs.rawArgs);
      for (let pi = 0; pi < Math.min(ctorDecl.parameters.length, argTokens.length); pi++) {
        const param = ctorDecl.parameters[pi];
        const ifaceDecl = typesByName.get(param.baseType)?.find((x) => x.kind === 'interface');
        if (!ifaceDecl) continue;
        const argName = argTokens[pi].trim();
        const concreteRaw = pf?.localVarTypes.get(`${fn.name}.${argName}`);
        if (concreteRaw) {
          const concreteBase = normalizeGoTypeRef(concreteRaw).baseType;
          if (typesByName.get(concreteBase)?.some((x) => x.kind === 'struct')) {
            const set = confirmedImplByInterface.get(ifaceDecl.name) || new Set<string>();
            set.add(concreteBase);
            confirmedImplByInterface.set(ifaceDecl.name, set);
          }
        }
      }
    }
  }

  // Evaluate every struct vs interface structurally (full method set matching)
  const structs = allTypes.filter((t) => t.kind === 'struct');
  const interfaces = allTypes.filter((t) => t.kind === 'interface');

  const collectInterfaceMethodRequirements = (iface: GoTypeDecl, visited = new Set<string>()): GoInterfaceMethodSig[] => {
    if (visited.has(iface.fqName)) return [];
    visited.add(iface.fqName);
    const reqs = [...iface.interfaceMethods];
    for (const emb of iface.embeddedTypes) {
      const embIface = typesByName.get(emb)?.find((x) => x.kind === 'interface');
      if (embIface) reqs.push(...collectInterfaceMethodRequirements(embIface, visited));
    }
    return reqs;
  };

  const structuralImplByInterface = new Map<string, GoTypeDecl[]>();
  for (const iface of interfaces) {
    const reqMethods = collectInterfaceMethodRequirements(iface);
    if (reqMethods.length === 0) continue;

    for (const st of structs) {
      const stMethods = methodsByReceiver.get(st.name) || [];
      const matchesAll = reqMethods.every((rm) =>
        stMethods.some(
          (sm) =>
            sm.name === rm.name &&
            (sm.parameters.length === rm.paramCount || rm.paramCount === 0 && sm.parameters.length === 0)
        )
      );
      if (matchesAll) {
        const list = structuralImplByInterface.get(iface.name) || [];
        list.push(st);
        structuralImplByInterface.set(iface.name, list);

        const isConfirmedByCtor = confirmedImplByInterface.get(iface.name)?.has(st.name) || false;
        registerRel(
          entityIdByFqName.get(st.fqName)!,
          entityIdByFqName.get(iface.fqName)!,
          'IMPLEMENTS',
          isConfirmedByCtor ? 'Go Implicit Interface (Constructor-Verified)' : 'Go Structural Method-Set Match',
          st.filePath,
          st.snippet.split('\n')[0],
          st.startLine,
          'Go Interface Satisfaction Analyzer',
          isConfirmedByCtor ? 'HIGH' : 'MEDIUM',
          'RESOLVED_INTERNAL',
          st.startLine,
          `${st.startLine}`,
          isConfirmedByCtor ? undefined : `Implicit Go method-set satisfaction (${reqMethods.length} methods matched without explicit return-interface binding)`,
          isConfirmedByCtor ? 'CONFIRMED' : 'INFERRED',
          `${st.name} -> ${iface.name}`
        );
      }
    }
  }

  // Helper to resolve type symbol (struct directly, interface -> confirmed/unique concrete impl, or unresolved)
  const resolveGoTypeTarget = (
    rawTypeName: string,
    sourceFile: string,
    line: number
  ): {
    targetEntityId?: string;
    targetType?: GoTypeDecl;
    status: SymbolResolutionStatus;
    state: RelationshipState;
    confidence: EvidenceConfidence;
    reason?: string;
  } => {
    const norm = normalizeGoTypeRef(rawTypeName);
    const name = norm.baseType;
    if (!name || GO_BUILTIN_TYPES.has(name) || norm.isChannel) {
      return { status: 'RESOLVED_EXTERNAL', state: 'CONFIRMED', confidence: 'HIGH' };
    }

    const candidates = typesByName.get(name) || [];
    const concrete = candidates.filter((c) => c.kind === 'struct');
    if (concrete.length === 1) {
      return {
        targetEntityId: entityIdByFqName.get(concrete[0].fqName),
        targetType: concrete[0],
        status: 'RESOLVED_INTERNAL',
        state: 'CONFIRMED',
        confidence: 'HIGH',
      };
    }

    const iface = candidates.find((c) => c.kind === 'interface');
    if (iface) {
      const confirmedSet = confirmedImplByInterface.get(iface.name);
      if (confirmedSet && confirmedSet.size === 1) {
        const implName = Array.from(confirmedSet)[0];
        const implDecl = typesByName.get(implName)?.[0];
        if (implDecl) {
          return {
            targetEntityId: entityIdByFqName.get(implDecl.fqName),
            targetType: implDecl,
            status: 'RESOLVED_INTERNAL',
            state: 'CONFIRMED',
            confidence: 'HIGH',
          };
        }
      }

      const structuralImpls = structuralImplByInterface.get(iface.name) || [];
      if (structuralImpls.length === 1) {
        return {
          targetEntityId: entityIdByFqName.get(structuralImpls[0].fqName),
          targetType: structuralImpls[0],
          status: 'RESOLVED_INTERNAL',
          state: 'INFERRED',
          confidence: 'MEDIUM',
          reason: `Implicitly satisfies ${iface.name} via single structural implementation ${structuralImpls[0].name}`,
        };
      }
      if (structuralImpls.length > 1) {
        return {
          targetEntityId: entityIdByFqName.get(iface.fqName),
          targetType: iface,
          status: 'AMBIGUOUS',
          state: 'INFERRED',
          confidence: 'MEDIUM',
          reason: `Multiple Go structs satisfy ${iface.name}: ${structuralImpls.map((s) => s.name).join(', ')}`,
        };
      }

      return {
        targetEntityId: entityIdByFqName.get(iface.fqName),
        targetType: iface,
        status: 'UNRESOLVED',
        state: 'UNRESOLVED',
        confidence: 'LOW',
        reason: `No Go struct found satisfying interface ${iface.name} (line ${line})`,
      };
    }

    const other = candidates[0];
    if (other) {
      return {
        targetEntityId: entityIdByFqName.get(other.fqName),
        targetType: other,
        status: 'RESOLVED_INTERNAL',
        state: 'CONFIRMED',
        confidence: 'HIGH',
      };
    }

    return {
      status: 'UNRESOLVED',
      state: 'UNRESOLVED',
      confidence: 'LOW',
      reason: `Unresolved Go type "${name}" at ${sourceFile}:${line}`,
    };
  };

  // Wire struct fields, embedded structs, GORM associations, and constructor dependencies
  for (const st of structs) {
    const srcId = entityIdByFqName.get(st.fqName)!;

    for (const fld of st.fields) {
      if (fld.rawType.includes('gorm.DB') || fld.baseType === 'DB') {
        const dbId = ensureDatabaseEntity(st.filePath, fld.line);
        registerRel(srcId, dbId, 'QUERIES', hasGorm ? 'GORM' : 'database/sql', st.filePath, fld.snippet, fld.line, 'Go Struct DB Field Extractor', primaryDbProvider ? 'HIGH' : 'MEDIUM', 'RESOLVED_INTERNAL', fld.line, `${fld.line}`, undefined, primaryDbProvider ? 'CONFIRMED' : 'INFERRED', fld.rawType);
        continue;
      }

      if (fld.rawType.includes('http.Client')) {
        continue;
      }

      if (fld.isEmbedded) {
        if (fld.rawType.includes('gorm.Model') || fld.baseType === 'Model') continue;
        const target = typesByName.get(fld.baseType)?.[0];
        if (target) {
          registerRel(
            srcId,
            entityIdByFqName.get(target.fqName)!,
            'EXTENDS',
            'Go Embedded Struct Composition',
            st.filePath,
            fld.snippet,
            fld.line,
            'Go Embedded Struct Analyzer',
            'HIGH',
            'RESOLVED_INTERNAL',
            fld.line,
            `${fld.line}`,
            undefined,
            'CONFIRMED',
            fld.baseType
          );
        }
        continue;
      }

      // GORM model structural associations (HasOne, HasMany, BelongsTo, Many2Many)
      if (gormModelNames.has(st.name)) {
        const tgt = typesByName.get(fld.baseType)?.[0];
        if (tgt && gormModelNames.has(tgt.name) && tgt.fqName !== st.fqName) {
          const assocKind = fld.gormTag?.includes('many2many:')
            ? 'GORM Many2Many'
            : fld.isSlice
            ? 'GORM HasMany'
            : fld.gormTag?.includes('foreignKey:')
            ? 'GORM BelongsTo/HasOne'
            : 'GORM Association';
          registerRel(
            srcId,
            entityIdByFqName.get(tgt.fqName)!,
            'REFERENCES_TYPE',
            assocKind,
            st.filePath,
            fld.snippet,
            fld.line,
            'GORM Struct Tag & Association Analyzer',
            'HIGH',
            'RESOLVED_INTERNAL',
            fld.line,
            `${fld.line}`,
            undefined,
            'CONFIRMED',
            `${fld.name}: ${fld.rawType}`
          );
        }
        continue;
      }

      // Service/Repository/Handler struct field dependency injection
      if (!fld.isChannel && !GO_BUILTIN_TYPES.has(fld.baseType)) {
        const res = resolveGoTypeTarget(fld.rawType, st.filePath, fld.line);
        if (res.targetEntityId && res.targetEntityId !== srcId) {
          registerRel(
            srcId,
            res.targetEntityId,
            'USES',
            'Go Struct Field Dependency',
            st.filePath,
            fld.snippet,
            fld.line,
            'Go Struct Composition Analyzer',
            res.confidence,
            res.status,
            fld.line,
            `${fld.line}`,
            res.reason,
            res.state,
            fld.rawType
          );
        }
        if (res.status === 'UNRESOLVED' && typesByName.has(fld.baseType)) {
          unresolvedSymbols.push({ symbol: fld.rawType, sourceFile: st.filePath, reason: res.reason || 'Unresolved interface field' });
        }
      }
    }
  }

  // Also link main() wiring & constructors (`NewService(repo)`, `NewHandler(svc)`)
  for (const fn of allFuncs) {
    if (!fn.isConstructor) continue;
    const retNorm = fn.returnTypes[0] ? normalizeGoTypeRef(fn.returnTypes[0]) : undefined;
    const ownerDecl = retNorm ? typesByName.get(retNorm.baseType)?.[0] : undefined;
    const ownerId = ownerDecl ? entityIdByFqName.get(ownerDecl.fqName) : undefined;
    if (!ownerId) continue;

    for (const p of fn.parameters) {
      if (p.isContext || p.isChannel || GO_BUILTIN_TYPES.has(p.baseType)) continue;
      if (p.rawType.includes('gorm.DB') || p.rawType.includes('sql.DB')) {
        const dbId = ensureDatabaseEntity(fn.filePath, fn.startLine);
        registerRel(ownerId, dbId, 'QUERIES', hasGorm ? 'GORM' : 'database/sql', fn.filePath, fn.snippet.split('\n')[0], fn.startLine, 'Go Constructor Dependency Wiring', primaryDbProvider ? 'HIGH' : 'MEDIUM', 'RESOLVED_INTERNAL', fn.startLine, `${fn.startLine}`, undefined, primaryDbProvider ? 'CONFIRMED' : 'INFERRED', p.rawType);
        continue;
      }
      const res = resolveGoTypeTarget(p.rawType, fn.filePath, fn.startLine);
      if (res.targetEntityId && res.targetEntityId !== ownerId) {
        registerRel(
          ownerId,
          res.targetEntityId,
          'USES',
          'Go Constructor Dependency Wiring',
          fn.filePath,
          fn.snippet.split('\n')[0],
          fn.startLine,
          'Go Constructor Wiring Analyzer',
          res.confidence,
          res.status,
          fn.startLine,
          `${fn.startLine}`,
          res.reason,
          res.state,
          p.rawType
        );
      }
      if (res.status === 'UNRESOLVED') {
        unresolvedSymbols.push({ symbol: p.rawType, sourceFile: fn.filePath, reason: res.reason || 'Unresolved constructor dependency' });
      }
    }
  }

  // Register Middleware pipeline relationships from Host Application
  if (hostAppId) {
    for (const mw of allMiddlewares) {
      const mwEntId = entityIdBySimpleName.get(mw.name) || funcEntityIdByName.get(mw.name);
      if (mwEntId) {
        registerRel(
          hostAppId,
          mwEntId,
          'USES',
          `${mw.framework} Middleware (#${mw.order})`,
          mw.filePath,
          `Use(${mw.name})`,
          mw.line,
          'Go Middleware Pipeline Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          mw.line,
          `${mw.line}`,
          undefined,
          'CONFIRMED',
          mw.name
        );
      }
    }
  }

  // STEP 5: Go Channels (`make(chan T)`, `ch <-`, `<-ch`) -> Logical Channel Nodes (`role: 'queue'`)
  const channelIdByVar = new Map<string, { id: string; elemType?: string; isBuffered?: boolean }>();
  const ensureGoChannelEntity = (
    varName: string,
    elemType: string | undefined,
    isBuffered: boolean | undefined,
    filePath: string,
    line: number,
    snippet: string
  ): string => {
    const cleanVar = varName.split('.').pop() || varName;
    const chId = sanitizeId(`chan-${cleanVar}`);
    if (!channelIdByVar.has(cleanVar)) {
      channelIdByVar.set(cleanVar, { id: chId, elemType, isBuffered });
    }
    const bufDesc = isBuffered === true ? 'buffered Go channel' : isBuffered === false ? 'unbuffered Go channel' : 'Go channel';
    registerEntity({
      id: chId,
      name: `${cleanVar} Channel`,
      type: 'Service',
      technology: `Go Channel (${elemType || 'chan'})`,
      source: 'Detected',
      description: `Concurrent ${bufDesc} "${cleanVar}"${elemType ? ` carrying ${elemType}` : ''}`,
      metadata: {
        role: 'queue',
        framework: 'Go Goroutine Channel',
        language: 'Go',
        ...(typeof isBuffered === 'boolean' ? { channelBuffered: isBuffered } : {}),
        messageType: elemType || cleanVar,
        filePath,
        line,
      },
      sourceEvidence: {
        file: filePath,
        line,
        lineRange: `${line}`,
        snippet,
        method: 'Go Channel & Concurrency Analyzer',
        confidence: 'HIGH',
        relationshipState: 'CONFIRMED',
      },
    });
    return chId;
  };

  for (const pf of parsedFiles) {
    for (const v of pf.variables) {
      if (v.isChannel) {
        ensureGoChannelEntity(v.name, v.channelElemType, v.isBuffered, pf.filePath, v.line, `var ${v.name} ${v.rawType}`);
      }
    }
    for (const st of pf.types.filter((t) => t.kind === 'struct')) {
      for (const fld of st.fields) {
        if (fld.isChannel) {
          ensureGoChannelEntity(fld.name, fld.channelElemType, undefined, st.filePath, fld.line, fld.snippet);
        }
      }
    }
    for (const fn of pf.functions) {
      for (const p of fn.parameters) {
        if (p.isChannel) {
          ensureGoChannelEntity(p.name, p.channelElemType, undefined, fn.filePath, fn.startLine, `${p.name} ${p.rawType}`);
        }
      }
      for (const op of fn.channelOps) {
        if (op.kind === 'make') {
          ensureGoChannelEntity(op.channelVar, op.elemType, op.isBuffered, fn.filePath, op.line, op.snippet);
        }
      }
    }
  }

  // Track which Go functions own which logical entity ID
  const resolveOwningEntityForFunc = (fn: GoFuncDecl): string | undefined => {
    if (fn.receiverType) {
      const decl = typesByName.get(fn.receiverType)?.[0];
      if (decl) return entityIdByFqName.get(decl.fqName);
    }
    if (funcEntityIdByName.has(`${fn.packageName}.${fn.name}`)) {
      return funcEntityIdByName.get(`${fn.packageName}.${fn.name}`);
    }
    if (fn.packageName === 'main' && fn.name === 'main' && hostAppId) {
      return hostAppId;
    }
    return undefined;
  };

  // Resolve HTTP Routes (`API` entities + `EXPOSES` + map route -> owning handler function)
  const routeByFuncKey = new Map<string, { apiId: string; method: string; route: string }>();
  for (const rt of allRoutes) {
    const can = canonicalApiEndpointId(rt.httpMethod, rt.route);
    let ownerId: string | undefined;

    if (rt.handlerReceiver) {
      // Find receiver var type in the file where route was registered
      const regPf = parsedFiles.find((pf) => pf.filePath === rt.filePath);
      let recvTypeName: string | undefined;
      for (const [k, v] of regPf?.localVarTypes.entries() || []) {
        if (k.endsWith(`.${rt.handlerReceiver}`)) {
          recvTypeName = normalizeGoTypeRef(v).baseType;
          break;
        }
      }
      if (!recvTypeName) {
        // Fallback match across main() constructors/structs by name hint
        const hitStruct = structs.find((s) => s.name.toLowerCase().includes(rt.handlerReceiver!.toLowerCase()));
        recvTypeName = hitStruct?.name;
      }
      if (recvTypeName) {
        const decl = typesByName.get(recvTypeName)?.[0];
        if (decl) {
          ownerId = entityIdByFqName.get(decl.fqName);
          routeByFuncKey.set(`${decl.name}.${rt.handlerSymbol}`, { apiId: can.id, method: can.method, route: can.route });
        }
      }
    } else {
      ownerId = funcEntityIdByName.get(rt.handlerSymbol) || hostAppId || undefined;
      const fnMatch = allFuncs.find((f) => !f.receiverType && f.name === rt.handlerSymbol);
      if (fnMatch) {
        routeByFuncKey.set(`${fnMatch.packageName}.${fnMatch.name}`, { apiId: can.id, method: can.method, route: can.route });
      }
    }

    registerEntity({
      id: can.id,
      name: `${can.method} ${can.route}`,
      type: 'API',
      technology: `Go ${rt.framework}`,
      source: 'Detected',
      description: `Go ${rt.framework} endpoint ${can.method} ${can.route}${rt.middlewares.length > 0 ? ` [middleware: ${rt.middlewares.join(', ')}]` : ''}`,
      metadata: {
        httpMethod: can.method,
        endpoint: can.route,
        framework: rt.framework,
        groupPrefix: rt.groupPrefix,
        handlerSymbol: rt.handlerSymbol,
        middlewares: rt.middlewares,
        filePath: rt.filePath,
        line: rt.startLine,
      },
      sourceEvidence: {
        file: rt.filePath,
        line: rt.startLine,
        lineEnd: rt.endLine,
        lineRange: `${rt.startLine}–${rt.endLine}`,
        symbol: rt.handlerSymbol,
        snippet: rt.snippet.split('\n').slice(0, 4).join('\n'),
        method: `Go ${rt.framework} Route Extractor`,
        confidence: 'HIGH',
        relationshipState: 'CONFIRMED',
      },
    });

    if (ownerId) {
      registerRel(
        ownerId,
        can.id,
        'EXPOSES',
        `HTTP/REST (${rt.framework})`,
        rt.filePath,
        rt.snippet,
        rt.startLine,
        `Go ${rt.framework} Route Extractor`,
        'HIGH',
        'RESOLVED_INTERNAL',
        rt.endLine,
        `${rt.startLine}–${rt.endLine}`,
        undefined,
        'CONFIRMED',
        can.route
      );
    }
  }

  // STEP 6: Analyze function/method bodies for calls, DB, HTTP clients, messaging, channels, goroutines, Execution Hints
  for (const pf of parsedFiles) {
    const impAliasMap = new Map<string, GoImportDecl>();
    for (const imp of pf.imports) {
      if (!imp.isBlank && !imp.isDot) impAliasMap.set(imp.alias || imp.packageName, imp);
    }

    for (const fn of pf.functions) {
      const sourceEntityId = resolveOwningEntityForFunc(fn);
      if (!sourceEntityId) continue;

      const receiverStruct = fn.receiverType ? typesByName.get(fn.receiverType)?.[0] : undefined;
      const fnVarToType = new Map<string, string>();
      if (receiverStruct) {
        for (const fld of receiverStruct.fields) {
          fnVarToType.set(fld.name, fld.rawType);
        }
      }
      for (const p of fn.parameters) {
        fnVarToType.set(p.name, p.rawType);
      }
      for (const [k, v] of pf.localVarTypes.entries()) {
        if (k.startsWith(`${fn.name}.`)) {
          fnVarToType.set(k.slice(fn.name.length + 1), v);
        }
      }

      const hintCalls: ExecutionMethodCallHint[] = [];
      const extraBranches: ExecutionBranchHint[] = [...fn.branches];
      const listenerTopics: string[] = [];

      // Check channel sends (`PUBLISHES`) and receives (`SUBSCRIBES`)
      for (const op of fn.channelOps) {
        if (op.kind === 'send') {
          const chMeta = channelIdByVar.get(op.channelVar);
          const chId =
            chMeta?.id ||
            ensureGoChannelEntity(op.channelVar, undefined, undefined, fn.filePath, op.line, op.snippet);
          registerRel(
            sourceEntityId,
            chId,
            'PUBLISHES',
            'Go Channel Send (ch <-)',
            fn.filePath,
            op.snippet,
            op.line,
            'Go Channel & Concurrency Analyzer',
            'HIGH',
            'RESOLVED_INTERNAL',
            op.line,
            `${op.line}`,
            undefined,
            'CONFIRMED',
            op.channelVar
          );
          hintCalls.push({
            line: op.line,
            snippet: op.snippet,
            kind: 'EVENT_PUBLISH',
            sourceSymbol: fn.name,
            targetEntityId: chId,
            targetSymbol: op.channelVar,
            relationshipType: 'PUBLISHES',
            isAsync: true,
            confidence: 'HIGH',
            resolutionStatus: 'RESOLVED_INTERNAL',
            relationshipState: 'CONFIRMED',
          });
        } else if (op.kind === 'recv') {
          const chMeta = channelIdByVar.get(op.channelVar);
          if (chMeta) {
            listenerTopics.push(op.channelVar);
            registerRel(
              chMeta.id,
              sourceEntityId,
              'SUBSCRIBES',
              'Go Channel Receive (<-ch)',
              fn.filePath,
              op.snippet,
              op.line,
              'Go Channel & Concurrency Analyzer',
              'HIGH',
              'RESOLVED_INTERNAL',
              op.line,
              `${op.line}`,
              undefined,
              'CONFIRMED',
              `${fn.receiverType || fn.packageName}.${fn.name}`
            );
          }
        }
      }

      // Goroutine launches (`go worker.Run(...)` or `go func() { ... }()`)
      for (const goSpawn of fn.goroutines) {
        extraBranches.push({
          kind: 'CONDITIONAL',
          label: `go ${goSpawn.isAnonymousFunc ? 'func() (goroutine)' : `${goSpawn.targetReceiver ? goSpawn.targetReceiver + '.' : ''}${goSpawn.targetFunc || 'worker'}()`}`,
          line: goSpawn.line,
          snippet: goSpawn.snippet,
        });

        if (!goSpawn.isAnonymousFunc && goSpawn.targetReceiver) {
          const rawFldT = fnVarToType.get(goSpawn.targetReceiver) || (fn.receiverName === goSpawn.targetReceiver ? fn.receiverType : undefined);
          if (rawFldT) {
            const res = resolveGoTypeTarget(rawFldT, fn.filePath, goSpawn.line);
            if (res.targetEntityId && res.targetEntityId !== sourceEntityId) {
              registerRel(
                sourceEntityId,
                res.targetEntityId,
                'CALLS',
                'Go Goroutine (go func)',
                fn.filePath,
                goSpawn.snippet,
                goSpawn.line,
                'Go Goroutine Extractor',
                res.confidence,
                res.status,
                goSpawn.line,
                `${goSpawn.line}`,
                res.reason,
                res.state,
                `${res.targetType?.name || goSpawn.targetReceiver}.${goSpawn.targetFunc}`
              );
              hintCalls.push({
                line: goSpawn.line,
                snippet: goSpawn.snippet,
                kind: 'ASYNC_DISPATCH',
                sourceSymbol: fn.name,
                targetEntityId: res.targetEntityId,
                targetSymbol: goSpawn.targetFunc,
                relationshipType: 'CALLS',
                isAsync: true,
                confidence: res.confidence,
                resolutionStatus: res.status,
                relationshipState: res.state,
                unresolvedReason: res.reason,
              });
            }
          }
        } else if (!goSpawn.isAnonymousFunc && goSpawn.targetFunc) {
          const fnTgtId = funcEntityIdByName.get(goSpawn.targetFunc) || funcEntityIdByName.get(`${fn.packageName}.${goSpawn.targetFunc}`);
          if (fnTgtId && fnTgtId !== sourceEntityId) {
            registerRel(
              sourceEntityId,
              fnTgtId,
              'CALLS',
              'Go Goroutine (go func)',
              fn.filePath,
              goSpawn.snippet,
              goSpawn.line,
              'Go Goroutine Extractor',
              'HIGH',
              'RESOLVED_INTERNAL',
              goSpawn.line,
              `${goSpawn.line}`,
              undefined,
              'CONFIRMED',
              goSpawn.targetFunc
            );
            hintCalls.push({
              line: goSpawn.line,
              snippet: goSpawn.snippet,
              kind: 'ASYNC_DISPATCH',
              sourceSymbol: fn.name,
              targetEntityId: fnTgtId,
              targetSymbol: goSpawn.targetFunc,
              relationshipType: 'CALLS',
              isAsync: true,
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_INTERNAL',
              relationshipState: 'CONFIRMED',
            });
          }
        } else if (goSpawn.isAnonymousFunc) {
          for (const ic of goSpawn.innerCalls) {
            const rawFldT = ic.receiver ? fnVarToType.get(ic.receiver) : undefined;
            if (rawFldT) {
              const res = resolveGoTypeTarget(rawFldT, fn.filePath, ic.line);
              if (res.targetEntityId && res.targetEntityId !== sourceEntityId) {
                registerRel(
                  sourceEntityId,
                  res.targetEntityId,
                  'CALLS',
                  'Go Goroutine Closure Call',
                  fn.filePath,
                  ic.snippet,
                  ic.line,
                  'Go Goroutine Extractor',
                  res.confidence,
                  res.status,
                  ic.line,
                  `${ic.line}`,
                  res.reason,
                  res.state,
                  `${res.targetType?.name || ic.receiver}.${ic.methodName}`
                );
                hintCalls.push({
                  line: ic.line,
                  snippet: ic.snippet,
                  kind: 'ASYNC_DISPATCH',
                  sourceSymbol: fn.name,
                  targetEntityId: res.targetEntityId,
                  targetSymbol: ic.methodName,
                  relationshipType: 'CALLS',
                  isAsync: true,
                  confidence: res.confidence,
                  resolutionStatus: res.status,
                  relationshipState: res.state,
                  unresolvedReason: res.reason,
                });
              }
            }
          }
        }
      }

      // Standard calls inside body
      for (const cs of fn.calls) {
        // Already emitted via goroutine on same line? skip duplicate call emit if matching
        if (fn.goroutines.some((g) => g.line === cs.line && g.targetFunc === cs.methodName)) {
          continue;
        }

        if (cs.category === 'gorm_op' || cs.category === 'sql_op' || cs.category === 'gorm_open' || cs.category === 'sql_open') {
          const dbId = ensureDatabaseEntity(fn.filePath, cs.line);
          const proto = cs.category.startsWith('gorm') ? 'GORM' : 'database/sql';
          registerRel(
            sourceEntityId,
            dbId,
            'QUERIES',
            proto,
            fn.filePath,
            cs.snippet,
            cs.line,
            cs.category.startsWith('gorm') ? 'GORM Query Analyzer' : 'database/sql Query Analyzer',
            primaryDbProvider ? 'HIGH' : 'MEDIUM',
            'RESOLVED_INTERNAL',
            cs.line,
            `${cs.line}`,
            primaryDbProvider ? undefined : 'SQL driver inferred solely from GORM/database/sql call',
            primaryDbProvider ? 'CONFIRMED' : 'INFERRED',
            cs.methodName
          );
          hintCalls.push({
            line: cs.line,
            snippet: cs.snippet,
            kind: 'DATABASE_QUERY',
            sourceSymbol: fn.name,
            targetEntityId: dbId,
            targetSymbol: cs.methodName,
            relationshipType: 'QUERIES',
            confidence: primaryDbProvider ? 'HIGH' : 'MEDIUM',
            resolutionStatus: 'RESOLVED_INTERNAL',
            relationshipState: primaryDbProvider ? 'CONFIRMED' : 'INFERRED',
          });
          continue;
        }

        if (cs.category === 'http_client') {
          if (cs.literalUrl) {
            let host = cs.literalUrl;
            try {
              host = new URL(cs.literalUrl).hostname;
            } catch {
              host = cs.literalUrl;
            }
            const extId = sanitizeId(`ext-${host}`);
            registerEntity({
              id: extId,
              name: host,
              type: 'External System',
              technology: 'External HTTP Service',
              source: 'Detected',
              description: `External HTTP dependency invoked from ${fn.filePath}:${cs.line}`,
              metadata: { url: cs.literalUrl, filePath: fn.filePath, line: cs.line },
            });
            registerRel(
              sourceEntityId,
              extId,
              'CONNECTS_TO',
              'HTTP/REST (net/http)',
              fn.filePath,
              cs.snippet,
              cs.line,
              'Go HTTP Client Extractor',
              'HIGH',
              'RESOLVED_EXTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              'CONFIRMED',
              cs.literalUrl
            );
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'EXTERNAL_API',
              sourceSymbol: fn.name,
              targetEntityId: extId,
              targetSymbol: cs.literalUrl,
              relationshipType: 'CONNECTS_TO',
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_EXTERNAL',
              relationshipState: 'CONFIRMED',
            });
          } else {
            const dynId = sanitizeId(`ext-dynamic-http-${fn.receiverType || fn.name}`);
            registerEntity({
              id: dynId,
              name: `Dynamic HTTP Endpoint (${fn.receiverType || fn.name})`,
              type: 'External System',
              technology: 'net/http Client (Dynamic URL)',
              source: 'Detected',
              description: `Unresolved dynamic HTTP URL in ${fn.filePath}:${cs.line}`,
              metadata: { filePath: fn.filePath, line: cs.line },
            });
            const reason = `Dynamic Go HTTP client URL expression "${cs.rawArgs.slice(0, 60)}" cannot be resolved statically`;
            registerRel(
              sourceEntityId,
              dynId,
              'CONNECTS_TO',
              'HTTP/REST (Dynamic URL)',
              fn.filePath,
              cs.snippet,
              cs.line,
              'Go HTTP Client Extractor',
              'LOW',
              'UNRESOLVED',
              cs.line,
              `${cs.line}`,
              reason,
              'UNRESOLVED'
            );
            unresolvedSymbols.push({ symbol: cs.rawArgs || cs.methodName, sourceFile: fn.filePath, reason });
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'UNRESOLVED',
              sourceSymbol: fn.name,
              targetEntityId: dynId,
              targetSymbol: cs.rawArgs || cs.methodName,
              confidence: 'LOW',
              resolutionStatus: 'UNRESOLVED',
              relationshipState: 'UNRESOLVED',
              unresolvedReason: reason,
            });
          }
          continue;
        }

        if (cs.category === 'messaging_publish' || cs.category === 'messaging_consume') {
          const isPub = cs.category === 'messaging_publish';
          const fw = impAliasMap.get(cs.receiver || '')?.importPath || 'Go Message Broker';
          if (cs.topicName) {
            const topicId = sanitizeId(`topic-${cs.topicName}`);
            registerEntity({
              id: topicId,
              name: `${cs.topicName} Topic`,
              type: 'Service',
              technology: fw,
              source: 'Detected',
              description: `Messaging topic/queue "${cs.topicName}" referenced in ${fn.filePath}:${cs.line}`,
              metadata: { role: 'queue', framework: fw, messageType: cs.topicName, filePath: fn.filePath },
            });
            if (isPub) {
              registerRel(sourceEntityId, topicId, 'PUBLISHES', fw, fn.filePath, cs.snippet, cs.line, 'Go Messaging Extractor', 'HIGH', 'RESOLVED_INTERNAL', cs.line, `${cs.line}`, undefined, 'CONFIRMED', cs.topicName);
              hintCalls.push({
                line: cs.line,
                snippet: cs.snippet,
                kind: 'EVENT_PUBLISH',
                sourceSymbol: fn.name,
                targetEntityId: topicId,
                targetSymbol: cs.topicName,
                relationshipType: 'PUBLISHES',
                isAsync: true,
                confidence: 'HIGH',
                resolutionStatus: 'RESOLVED_INTERNAL',
                relationshipState: 'CONFIRMED',
              });
            } else {
              listenerTopics.push(cs.topicName);
              registerRel(topicId, sourceEntityId, 'SUBSCRIBES', fw, fn.filePath, cs.snippet, cs.line, 'Go Messaging Extractor', 'HIGH', 'RESOLVED_INTERNAL', cs.line, `${cs.line}`, undefined, 'CONFIRMED', cs.topicName);
            }
          } else {
            const unresId = sanitizeId(`topic-unresolved-${fn.receiverType || fn.name}`);
            registerEntity({
              id: unresId,
              name: `Unresolved Topic (${fn.receiverType || fn.name})`,
              type: 'Service',
              technology: 'Go Messaging (Dynamic Topic)',
              source: 'Detected',
              description: `Dynamic topic/queue target at ${fn.filePath}:${cs.line}`,
              metadata: { role: 'queue', filePath: fn.filePath },
            });
            const reason = `Dynamic Go messaging topic "${cs.rawArgs.slice(0, 60)}" cannot be resolved statically`;
            registerRel(sourceEntityId, unresId, isPub ? 'PUBLISHES' : 'USES', fw, fn.filePath, cs.snippet, cs.line, 'Go Messaging Extractor', 'LOW', 'UNRESOLVED', cs.line, `${cs.line}`, reason, 'UNRESOLVED');
            unresolvedSymbols.push({ symbol: cs.rawArgs || cs.methodName, sourceFile: fn.filePath, reason });
          }
          continue;
        }

        // Standard method / internal / receiver calls
        if (!cs.receiver) {
          if (allFuncs.some((other) => other.packageName === fn.packageName && other.name === cs.methodName && other.name !== fn.name)) {
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'INTERNAL_METHOD',
              sourceSymbol: fn.name,
              targetEntityId: sourceEntityId,
              targetSymbol: cs.methodName,
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_INTERNAL',
              relationshipState: 'CONFIRMED',
            });
          } else {
            const pkgFnId = funcEntityIdByName.get(cs.methodName);
            if (pkgFnId && pkgFnId !== sourceEntityId) {
              registerRel(sourceEntityId, pkgFnId, 'CALLS', 'Go Function Call', fn.filePath, cs.snippet, cs.line, 'Go Call Analyzer', 'HIGH', 'RESOLVED_INTERNAL', cs.line, `${cs.line}`, undefined, 'CONFIRMED', cs.methodName);
              hintCalls.push({
                line: cs.line,
                snippet: cs.snippet,
                kind: 'COMPONENT_CALL',
                sourceSymbol: fn.name,
                targetEntityId: pkgFnId,
                targetSymbol: cs.methodName,
                relationshipType: 'CALLS',
                confidence: 'HIGH',
                resolutionStatus: 'RESOLVED_INTERNAL',
                relationshipState: 'CONFIRMED',
              });
            }
          }
          continue;
        }

        if (fn.receiverName && cs.receiver === fn.receiverName) {
          hintCalls.push({
            line: cs.line,
            snippet: cs.snippet,
            kind: 'INTERNAL_METHOD',
            sourceSymbol: fn.name,
            targetEntityId: sourceEntityId,
            targetSymbol: cs.methodName,
            confidence: 'HIGH',
            resolutionStatus: 'RESOLVED_INTERNAL',
            relationshipState: 'CONFIRMED',
          });
          continue;
        }

        const recvRawType = fnVarToType.get(cs.receiver);
        if (recvRawType) {
          const res = resolveGoTypeTarget(recvRawType, fn.filePath, cs.line);
          if (res.targetEntityId && res.targetEntityId !== sourceEntityId) {
            registerRel(
              sourceEntityId,
              res.targetEntityId,
              'CALLS',
              'Go Method Call',
              fn.filePath,
              cs.snippet,
              cs.line,
              'Go Method Call Analyzer',
              res.confidence,
              res.status,
              cs.line,
              `${cs.line}`,
              res.reason,
              res.state,
              `${res.targetType?.name || cs.receiver}.${cs.methodName}`
            );
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'COMPONENT_CALL',
              sourceSymbol: fn.name,
              targetEntityId: res.targetEntityId,
              targetSymbol: cs.methodName,
              relationshipType: 'CALLS',
              confidence: res.confidence,
              resolutionStatus: res.status,
              relationshipState: res.state,
              unresolvedReason: res.reason,
            });
          }
        }
      }

      const routeKey = fn.receiverType ? `${fn.receiverType}.${fn.name}` : `${fn.packageName}.${fn.name}`;
      const rInfo = routeByFuncKey.get(routeKey);
      executionHints.push({
        entityId: sourceEntityId,
        symbol: fn.name,
        language: 'Go',
        filePath: fn.filePath,
        startLine: fn.startLine,
        endLine: fn.endLine,
        lineRange: fn.lineRange,
        returnType: fn.returnTypes.join(', ') || undefined,
        httpMethod: rInfo?.method,
        route: rInfo?.route,
        exposedApiId: rInfo?.apiId,
        isAsyncMethod: fn.goroutines.length > 0 || fn.channelOps.some((c) => c.kind === 'recv'),
        listenerTopics: listenerTopics.length > 0 ? Array.from(new Set(listenerTopics)) : undefined,
        calls: hintCalls,
        branches: extraBranches,
        returns: fn.returns,
      });
    }
  }

  return {
    entities,
    relationships,
    externalDependencies,
    unresolvedSymbols,
    executionHints,
    parsedFiles,
    goMods,
    goWorks,
    goSumPackagesCount,
    routes: allRoutes,
    limitations,
  };
}
