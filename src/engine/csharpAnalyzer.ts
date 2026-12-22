import type {
  ArchitectureEntity,
  ArchitectureRelationship,
  EvidenceConfidence,
  ExecutionFlowMethodHint,
  ExecutionMethodCallHint,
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
import { extractBraceBodyControlFlow } from './executionFlowEngine';

// ============================================================================
// 1. C# / .NET AST & METADATA DATA STRUCTURES
// ============================================================================

export interface CSharpProjectManifest {
  filePath: string;
  projectName: string;
  rootNamespace?: string;
  targetFrameworks: string[];
  projectReferences: string[];
  packageReferences: Array<{ name: string; version?: string; line?: number }>;
  isSdkWeb?: boolean;
  isMalformed?: boolean;
}

export interface CSharpSolutionProject {
  name: string;
  path: string;
  solutionFile: string;
}

export interface CSharpAttributeDecl {
  name: string;
  rawArgs: string;
  raw: string;
  line: number;
}

export interface CSharpParameterDecl {
  name: string;
  typeName: string;
  rawType: string;
  isNullable: boolean;
  isFromServices: boolean;
  isThisExtension: boolean;
}

export interface CSharpFieldOrPropDecl {
  kind: 'field' | 'property';
  name: string;
  typeName: string;
  rawType: string;
  isNullable: boolean;
  accessibility: string;
  attributes: CSharpAttributeDecl[];
  line: number;
  snippet: string;
  isDbSet?: boolean;
  dbSetEntityType?: string;
}

export interface CSharpCallSite {
  receiver?: string;
  methodName: string;
  genericArgs?: string;
  rawArgs: string;
  line: number;
  snippet: string;
  isAwaited: boolean;
  category:
    | 'method_call'
    | 'http_client'
    | 'ef_save'
    | 'ef_query'
    | 'fluent_api'
    | 'messaging_publish'
    | 'messaging_send'
    | 'config_access';
}

export interface CSharpMethodDecl {
  name: string;
  isConstructor: boolean;
  isStatic: boolean;
  isAsync: boolean;
  isExtensionMethod: boolean;
  accessibility: string;
  returnType: string;
  genericParams: string[];
  parameters: CSharpParameterDecl[];
  attributes: CSharpAttributeDecl[];
  startLine: number;
  endLine: number;
  lineRange: string;
  bodyText: string;
  rawBodyText: string;
  snippet: string;
  calls: CSharpCallSite[];
}

export type CSharpTypeKind = 'class' | 'interface' | 'struct' | 'enum' | 'record';

export interface CSharpTypeDecl {
  name: string;
  fqcn: string;
  kind: CSharpTypeKind;
  namespace: string;
  filePath: string;
  startLine: number;
  endLine: number;
  lineRange: string;
  accessibility: string;
  isAbstract: boolean;
  isStatic: boolean;
  isRecordStruct?: boolean;
  genericParams: string[];
  baseClass?: string;
  implementedInterfaces: string[];
  parentTypeName?: string;
  attributes: CSharpAttributeDecl[];
  fieldsAndProps: CSharpFieldOrPropDecl[];
  methods: CSharpMethodDecl[];
  constructors: CSharpMethodDecl[];
  usings: string[];
  snippet: string;
}

export interface CSharpDiRegistration {
  lifetime: 'Scoped' | 'Transient' | 'Singleton' | 'DbContext' | 'HttpClient' | 'Controllers' | 'Options';
  serviceType: string;
  implementationType?: string;
  isGenericOpen: boolean;
  hasFactoryLambda: boolean;
  namedClient?: string;
  baseAddressLiteral?: string;
  dbProvider?: string;
  filePath: string;
  line: number;
  snippet: string;
  resolutionStatus: SymbolResolutionStatus;
}

export interface CSharpMiddlewareCall {
  name: string;
  customType?: string;
  order: number;
  filePath: string;
  line: number;
  snippet: string;
}

export interface CSharpMinimalApiEndpoint {
  httpMethod: string;
  route: string;
  handlerSymbol?: string;
  injectedServices: string[];
  calledIdentifiers: string[];
  filePath: string;
  startLine: number;
  endLine: number;
  snippet: string;
  rawBody: string;
}

export interface CSharpAnalysisOutput {
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  externalDependencies: ExternalDependencyItem[];
  unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }>;
  parsedProjects: CSharpProjectManifest[];
  parsedSolutions: CSharpSolutionProject[];
  parsedTypes: CSharpTypeDecl[];
  diRegistrations: CSharpDiRegistration[];
  middlewarePipeline: CSharpMiddlewareCall[];
  minimalApis: CSharpMinimalApiEndpoint[];
  executionHints: ExecutionFlowMethodHint[];
  limitations: string[];
}

// ============================================================================
// 2. LEXICAL COMMENT & STRING LITERAL MASKER (LINE-NUMBER PRESERVING)
// ============================================================================

/**
 * Replaces C# comments, strings, verbatim strings (@"..."), interpolated strings ($"..."),
 * raw string literals ("""..."""), and char literals with spaces while preserving `\n`
 * so line numbers and character offsets remain 1-to-1 with the original source text.
 */
export function maskCSharpCommentsAndStrings(src: string): string {
  const len = src.length;
  const out: string[] = new Array(len);
  let i = 0;

  const maskChar = (ch: string) => (ch === '\n' || ch === '\r' ? ch : ' ');

  while (i < len) {
    const ch = src[i];
    const next = i + 1 < len ? src[i + 1] : '';

    // Single-line comment //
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

    // Raw string literals """...""" or $"""...""" / $$"""..."""
    if (ch === '$' || ch === '"') {
      let dollarCount = 0;
      let j = i;
      while (j < len && src[j] === '$') {
        dollarCount++;
        j++;
      }
      if (j + 2 < len && src[j] === '"' && src[j + 1] === '"' && src[j + 2] === '"') {
        let quoteCount = 0;
        while (j + quoteCount < len && src[j + quoteCount] === '"') {
          quoteCount++;
        }
        const closeQuotes = '"'.repeat(quoteCount);
        const endPrefix = j + quoteCount;
        while (i < endPrefix) {
          out[i] = maskChar(src[i]);
          i++;
        }
        while (i < len) {
          if (src.startsWith(closeQuotes, i)) {
            for (let k = 0; k < quoteCount; k++) {
              out[i + k] = ' ';
            }
            i += quoteCount;
            break;
          }
          out[i] = maskChar(src[i]);
          i++;
        }
        continue;
      }
      // If dollarCount > 0 wasn't a raw string or verbatim/normal string, fall through only when applicable
      if (dollarCount > 0 && src[j] !== '"' && src[j] !== '@') {
        out[i] = ch;
        i++;
        continue;
      }
    }

    // Verbatim strings @"..." or $@"..." or @$"..."
    if (
      (ch === '@' && next === '"') ||
      (ch === '$' && next === '@' && src[i + 2] === '"') ||
      (ch === '@' && next === '$' && src[i + 2] === '"')
    ) {
      const startQuoteIdx = ch === '@' && next === '"' ? i + 1 : i + 2;
      while (i <= startQuoteIdx) {
        out[i] = ' ';
        i++;
      }
      while (i < len) {
        if (src[i] === '"') {
          if (src[i + 1] === '"') {
            out[i] = ' ';
            out[i + 1] = ' ';
            i += 2;
            continue;
          }
          out[i] = ' ';
          i++;
          break;
        }
        out[i] = maskChar(src[i]);
        i++;
      }
      continue;
    }

    // Interpolated or normal strings $"..." or "..."
    if ((ch === '$' && next === '"') || ch === '"') {
      const isInterpolated = ch === '$';
      const quoteStart = isInterpolated ? i + 1 : i;
      while (i <= quoteStart) {
        out[i] = ' ';
        i++;
      }
      let interpBraceDepth = 0;
      while (i < len) {
        const cur = src[i];
        if (cur === '\\' && interpBraceDepth === 0) {
          out[i] = ' ';
          if (i + 1 < len) {
            out[i + 1] = maskChar(src[i + 1]);
            i += 2;
          } else {
            i++;
          }
          continue;
        }
        if (isInterpolated && cur === '{') {
          if (src[i + 1] === '{') {
            out[i] = ' ';
            out[i + 1] = ' ';
            i += 2;
            continue;
          }
          interpBraceDepth++;
          out[i] = ' ';
          i++;
          continue;
        }
        if (isInterpolated && cur === '}' && interpBraceDepth > 0) {
          if (src[i + 1] === '}') {
            out[i] = ' ';
            out[i + 1] = ' ';
            i += 2;
            continue;
          }
          interpBraceDepth--;
          out[i] = ' ';
          i++;
          continue;
        }
        if (cur === '"' && interpBraceDepth === 0) {
          out[i] = ' ';
          i++;
          break;
        }
        out[i] = maskChar(cur);
        i++;
      }
      continue;
    }

    // Char literal '...'
    if (ch === '\'') {
      out[i] = ' ';
      i++;
      while (i < len) {
        if (src[i] === '\\') {
          out[i] = ' ';
          if (i + 1 < len) {
            out[i + 1] = maskChar(src[i + 1]);
            i += 2;
          } else {
            i++;
          }
          continue;
        }
        if (src[i] === '\'') {
          out[i] = ' ';
          i++;
          break;
        }
        if (src[i] === '\n') {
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
// 3. BALANCED DELIMITER & TYPE-NAME HELPERS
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

function findMatchingBrace(text: string, openBraceIdx: number): number {
  let depth = 0;
  for (let i = openBraceIdx; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingParen(text: string, openParenIdx: number): number {
  let depth = 0;
  for (let i = openParenIdx; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findFirstParenOutsideBrackets(text: string): number {
  let bracketDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '[') bracketDepth++;
    else if (c === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (c === '(' && bracketDepth === 0) return i;
  }
  return -1;
}

function splitTopLevelCommas(str: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let paren = 0;
  let bracket = 0;
  let start = 0;

  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === '<') angle++;
    else if (c === '>') angle = Math.max(0, angle - 1);
    else if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (c === '[') bracket++;
    else if (c === ']') bracket = Math.max(0, bracket - 1);
    else if (c === ',' && angle === 0 && paren === 0 && bracket === 0) {
      const piece = str.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function stripGenericAndNullable(rawType: string): {
  baseName: string;
  genericArgs: string[];
  isNullable: boolean;
} {
  let clean = rawType.trim().replace(/\s+/g, ' ');
  let isNullable = false;
  if (clean.endsWith('?')) {
    isNullable = true;
    clean = clean.slice(0, -1).trim();
  }
  const ltIdx = clean.indexOf('<');
  if (ltIdx === -1) {
    const simple = clean.split('.').pop() || clean;
    return { baseName: simple, genericArgs: [], isNullable };
  }
  const gtIdx = clean.lastIndexOf('>');
  const outer = clean.slice(0, ltIdx).trim();
  const inner = gtIdx > ltIdx ? clean.slice(ltIdx + 1, gtIdx) : '';
  const genericArgs = inner ? splitTopLevelCommas(inner) : [];
  const simple = outer.split('.').pop() || outer;
  return { baseName: simple, genericArgs, isNullable };
}

function parseAttributesFromSlice(
  rawSlice: string,
  maskedSlice: string,
  baseOffset: number,
  lineOffsets: number[]
): CSharpAttributeDecl[] {
  const attrs: CSharpAttributeDecl[] = [];
  let i = 0;
  while (i < maskedSlice.length) {
    if (maskedSlice[i] === '[') {
      let depth = 0;
      const start = i;
      while (i < maskedSlice.length) {
        if (maskedSlice[i] === '[') depth++;
        else if (maskedSlice[i] === ']') {
          depth--;
          if (depth === 0) {
            const innerRaw = rawSlice.slice(start + 1, i).trim();
            const line = offsetToLine(lineOffsets, baseOffset + start);
            for (const attrSeg of splitTopLevelCommas(innerRaw)) {
              const parenIdx = attrSeg.indexOf('(');
              const rawName = (parenIdx >= 0 ? attrSeg.slice(0, parenIdx) : attrSeg)
                .trim()
                .replace(/^(?:assembly|return|method|field|property):/i, '')
                .trim();
              const shortName = rawName.split('.').pop()?.replace(/Attribute$/i, '') || rawName;
              const rawArgs =
                parenIdx >= 0 && attrSeg.endsWith(')')
                  ? attrSeg.slice(parenIdx + 1, -1).trim()
                  : '';
              if (shortName) {
                attrs.push({
                  name: shortName,
                  rawArgs,
                  raw: `[${attrSeg}]`,
                  line,
                });
              }
            }
            i++;
            break;
          }
        }
        i++;
      }
    } else {
      i++;
    }
  }
  return attrs;
}

function extractStringLiteral(text: string): string | null {
  const m = text.match(/^(?:@|\$@|@\$|\$)?(?:"((?:[^"\\]|\\.)*)"|"([^"]*)")/);
  if (!m) {
    const anyQ = text.match(/"((?:[^"\\]|\\.)*)"/);
    return anyQ ? anyQ[1] : null;
  }
  return (m[1] ?? m[2] ?? '').trim();
}

function extractHttpAttributeInfo(
  attrs: CSharpAttributeDecl[]
): { httpMethod: string; routeTemplate: string; line: number } | null {
  const verbMap: Record<string, string> = {
    HttpGet: 'GET',
    HttpPost: 'POST',
    HttpPut: 'PUT',
    HttpPatch: 'PATCH',
    HttpDelete: 'DELETE',
    HttpHead: 'HEAD',
  };

  for (const attr of attrs) {
    if (verbMap[attr.name]) {
      const lit = extractStringLiteral(attr.rawArgs);
      return {
        httpMethod: verbMap[attr.name],
        routeTemplate: lit ?? '',
        line: attr.line,
      };
    }
    if (attr.name === 'AcceptVerbs' && attr.rawArgs) {
      const verbs = Array.from(attr.rawArgs.matchAll(/"([A-Za-z]+)"/g)).map((m) =>
        m[1].toUpperCase()
      );
      const routeMatch = attr.rawArgs.match(/Route\s*=\s*"([^"]*)"/i);
      if (verbs.length > 0) {
        return {
          httpMethod: verbs[0],
          routeTemplate: routeMatch ? routeMatch[1] : '',
          line: attr.line,
        };
      }
    }
  }
  return null;
}

function composeAspNetRoute(
  controllerRoute: string | undefined,
  actionRoute: string,
  controllerName: string,
  actionName: string
): string {
  const ctrlStem = controllerName.replace(/Controller$/i, '').toLowerCase();
  const normalizeTpl = (tpl: string) =>
    tpl
      .replace(/\[controller\]/gi, ctrlStem)
      .replace(/\[action\]/gi, actionName.toLowerCase())
      .trim();

  const cRoute = controllerRoute ? normalizeTpl(controllerRoute) : '';
  const aRoute = normalizeTpl(actionRoute);

  if (aRoute.startsWith('~/') || aRoute.startsWith('/')) {
    return aRoute.replace(/^~/, '');
  }
  const combined = [cRoute.replace(/^\/+|\/+$/g, ''), aRoute.replace(/^\/+|\/+$/g, '')]
    .filter(Boolean)
    .join('/');
  return combined ? `/${combined}` : `/${ctrlStem}`;
}

// ============================================================================
// 4. .NET PROJECT & SOLUTION MANIFEST PARSERS
// ============================================================================

export function parseDotNetProjectFile(filePath: string, content: string): CSharpProjectManifest {
  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const baseName = fileName.replace(/\.(?:csproj|props|targets)$/i, '');

  if (!content.trim().startsWith('<')) {
    return {
      filePath,
      projectName: baseName,
      targetFrameworks: [],
      projectReferences: [],
      packageReferences: [],
      isMalformed: true,
    };
  }

  const tfSingle = content.match(/<TargetFramework>\s*([^<]+?)\s*<\/TargetFramework>/i)?.[1];
  const tfMulti = content.match(/<TargetFrameworks>\s*([^<]+?)\s*<\/TargetFrameworks>/i)?.[1];
  const targetFrameworks = [
    ...(tfSingle ? [tfSingle.trim()] : []),
    ...(tfMulti ? tfMulti.split(';').map((t) => t.trim()).filter(Boolean) : []),
  ];

  const rootNamespace = content.match(/<RootNamespace>\s*([^<]+?)\s*<\/RootNamespace>/i)?.[1]?.trim();
  const assemblyName = content.match(/<AssemblyName>\s*([^<]+?)\s*<\/AssemblyName>/i)?.[1]?.trim();
  const isSdkWeb = /Sdk\s*=\s*"Microsoft\.NET\.Sdk\.Web"/i.test(content);

  const projectReferences: string[] = [];
  const projRefMatches = content.matchAll(/<ProjectReference\b[^>]*Include\s*=\s*"([^"]+)"/gi);
  for (const m of projRefMatches) {
    if (m[1]) projectReferences.push(m[1].trim());
  }

  const packageReferences: Array<{ name: string; version?: string; line?: number }> = [];
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const pkgM = lines[i].match(/<PackageReference\b[^>]*Include\s*=\s*"([^"]+)"(?:[^>]*Version\s*=\s*"([^"]+)")?/i);
    if (pkgM && pkgM[1]) {
      packageReferences.push({
        name: pkgM[1].trim(),
        version: pkgM[2]?.trim(),
        line: i + 1,
      });
    }
  }

  return {
    filePath,
    projectName: assemblyName || rootNamespace || baseName,
    rootNamespace,
    targetFrameworks,
    projectReferences,
    packageReferences,
    isSdkWeb,
  };
}

export function parseDotNetSolutionFile(filePath: string, content: string): CSharpSolutionProject[] {
  const results: CSharpSolutionProject[] = [];
  const lower = filePath.toLowerCase();

  if (lower.endsWith('.slnx')) {
    const matches = content.matchAll(/<Project\b[^>]*Path\s*=\s*"([^"]+)"/gi);
    for (const m of matches) {
      const p = m[1].trim();
      const name = (p.split(/[/\\]/).pop() || p).replace(/\.csproj$/i, '');
      results.push({ name, path: p, solutionFile: filePath });
    }
    return results;
  }

  // Classic .sln format
  const slnMatches = content.matchAll(
    /Project\("\{[^}]+\}"\)\s*=\s*"([^"]+)"\s*,\s*"([^"]+\.csproj)"/gi
  );
  for (const m of slnMatches) {
    results.push({
      name: m[1].trim(),
      path: m[2].trim(),
      solutionFile: filePath,
    });
  }
  return results;
}

// ============================================================================
// 5. STRUCTURAL C# SOURCE FILE PARSER (BALANCED BRACES)
// ============================================================================

const BUILTIN_CSHARP_CALL_IGNORE = new Set([
  'if', 'for', 'foreach', 'while', 'switch', 'catch', 'using', 'lock', 'nameof',
  'typeof', 'sizeof', 'default', 'return', 'throw', 'new', 'await', 'Task',
  'Console', 'Math', 'String', 'string', 'Enumerable', 'List', 'Dictionary',
  'ArgumentNullException', 'InvalidOperationException', 'Exception', 'Guid',
  'DateTime', 'DateTimeOffset', 'CancellationToken', 'Ok', 'NotFound', 'BadRequest',
  'CreatedAtAction', 'Created', 'NoContent', 'StatusCode', 'Problem', 'Results',
  'TypedResults', 'Json', 'Redirect',
]);

function extractParameters(rawParams: string, maskedParams: string): CSharpParameterDecl[] {
  if (!maskedParams.trim()) return [];
  const out: CSharpParameterDecl[] = [];
  const rawParts = splitTopLevelCommas(rawParams);
  const maskedParts = splitTopLevelCommas(maskedParams);

  for (let i = 0; i < maskedParts.length; i++) {
    let mp = maskedParts[i].trim();
    const rp = (rawParts[i] ?? mp).trim();
    if (!mp) continue;

    // Strip default value `= ...`
    const eqIdx = mp.indexOf('=');
    if (eqIdx >= 0) mp = mp.slice(0, eqIdx).trim();

    const isFromServices = /\[FromServices\]/i.test(rp);
    const isThisExtension = /^\s*this\b/.test(mp);

    // Remove parameter attributes `[...]` and modifiers (`this`, `params`, `ref`, `out`, `in`, `scoped`)
    mp = mp
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\b(?:this|params|ref|out|in|scoped)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const lastSpace = mp.lastIndexOf(' ');
    if (lastSpace <= 0) continue;
    const rawType = mp.slice(0, lastSpace).trim();
    const paramName = mp.slice(lastSpace + 1).trim();
    if (!rawType || !paramName) continue;

    const { baseName, isNullable } = stripGenericAndNullable(rawType);
    out.push({
      name: paramName,
      typeName: baseName,
      rawType,
      isNullable,
      isFromServices,
      isThisExtension,
    });
  }
  return out;
}

function scanCallsInMethodBody(
  rawBody: string,
  maskedBody: string,
  bodyStartLine: number
): CSharpCallSite[] {
  const calls: CSharpCallSite[] = [];
  const bodyOffsets = computeLineOffsets(rawBody);
  const rawLines = rawBody.split('\n');

  const classifyCall = (receiver: string | undefined, methodName: string): CSharpCallSite['category'] => {
    if (
      ['GetAsync', 'GetFromJsonAsync', 'GetStringAsync', 'PostAsync', 'PostAsJsonAsync', 'PutAsync', 'PutAsJsonAsync', 'PatchAsync', 'DeleteAsync', 'SendAsync'].includes(methodName)
    ) {
      return 'http_client';
    }
    if (methodName === 'SaveChanges' || methodName === 'SaveChangesAsync') {
      return 'ef_save';
    }
    if (
      ['FirstOrDefaultAsync', 'SingleOrDefaultAsync', 'ToListAsync', 'AnyAsync', 'CountAsync', 'FindAsync', 'AddAsync', 'Add', 'Update', 'Remove', 'Include', 'Where', 'AsNoTracking', 'FromSqlRaw', 'ExecuteSqlRawAsync'].includes(methodName)
    ) {
      return 'ef_query';
    }
    if (
      ['HasOne', 'HasMany', 'WithOne', 'WithMany', 'HasForeignKey', 'ToTable'].includes(methodName)
    ) {
      return 'fluent_api';
    }
    if (
      ['Publish', 'PublishAsync', 'ProduceAsync', 'BasicPublish', 'SendMessageAsync'].includes(methodName)
    ) {
      return 'messaging_publish';
    }
    if (
      (methodName === 'Send' || methodName === 'SendAsync') &&
      receiver &&
      (receiver.toLowerCase().includes('mediator') ||
        receiver.toLowerCase().includes('bus') ||
        receiver.toLowerCase().includes('endpoint'))
    ) {
      return 'messaging_send';
    }
    if (methodName === 'GetSection' || methodName === 'GetValue' || methodName === 'Bind') {
      return 'config_access';
    }
    return 'method_call';
  };

  // 1. Member or chained invocations across full body (supports multiline args & fluent `.Chain()`)
  const memberRegex = /(?:([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*|\.\s*)([A-Za-z_][A-Za-z0-9_]*)\s*(?:<([^>()]*)>)?\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = memberRegex.exec(maskedBody)) !== null) {
    const receiver = m[1];
    const methodName = m[2];
    const genericArgs = m[3]?.trim();
    const openIdx = maskedBody.indexOf('(', m.index + m[0].length - 1);
    const closeIdx = openIdx >= 0 ? findMatchingParen(maskedBody, openIdx) : -1;
    const rawArgs =
      closeIdx > openIdx ? rawBody.slice(openIdx + 1, closeIdx).trim() : rawBody.slice(openIdx + 1).trim();

    if (receiver && BUILTIN_CSHARP_CALL_IGNORE.has(receiver) && !['Results', 'TypedResults'].includes(receiver)) {
      continue;
    }

    const relLine = offsetToLine(bodyOffsets, m.index);
    const lineNum = bodyStartLine + relLine - 1;
    const lineText = rawLines[relLine - 1] || '';
    const lineBefore = maskedBody.slice(bodyOffsets[relLine - 1] || 0, m.index);
    const isAwaited = /\bawait\b/.test(lineBefore) || /\bawait\b/.test(lineText);

    calls.push({
      receiver,
      methodName,
      genericArgs,
      rawArgs,
      line: lineNum,
      snippet: lineText.trim(),
      isAwaited,
      category: classifyCall(receiver, methodName),
    });
  }

  // 2. Direct internal calls: MethodName(args) across full body
  const bareRegex = /(?<![.\w])([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  while ((m = bareRegex.exec(maskedBody)) !== null) {
    const fn = m[1];
    if (BUILTIN_CSHARP_CALL_IGNORE.has(fn) || /^[A-Z][a-z]+Exception$/.test(fn)) continue;
    const prevNonWs = maskedBody.slice(Math.max(0, m.index - 8), m.index).trimEnd();
    if (prevNonWs.endsWith('.')) continue;

    const openIdx = maskedBody.indexOf('(', m.index);
    const closeIdx = openIdx >= 0 ? findMatchingParen(maskedBody, openIdx) : -1;
    const rawArgs =
      closeIdx > openIdx ? rawBody.slice(openIdx + 1, closeIdx).trim() : '';

    const relLine = offsetToLine(bodyOffsets, m.index);
    const lineNum = bodyStartLine + relLine - 1;
    const lineText = rawLines[relLine - 1] || '';
    const lineBefore = maskedBody.slice(bodyOffsets[relLine - 1] || 0, m.index);
    const isAwaited = /\bawait\b/.test(lineBefore) || /\bawait\b/.test(lineText);

    calls.push({
      methodName: fn,
      rawArgs,
      line: lineNum,
      snippet: lineText.trim(),
      isAwaited,
      category: fn === 'SaveChanges' || fn === 'SaveChangesAsync' ? 'ef_save' : 'method_call',
    });
  }

  calls.sort((a, b) => a.line - b.line);
  return calls;
}

export function parseCSharpSourceFile(
  filePath: string,
  content: string
): {
  types: CSharpTypeDecl[];
  usings: string[];
} {
  const raw = content;
  const masked = maskCSharpCommentsAndStrings(raw);
  const lineOffsets = computeLineOffsets(raw);

  // Extract using directives outside type bodies (file top level)
  const usings: string[] = [];
  const usingMatches = masked.matchAll(/^\s*(?:global\s+)?using\s+(?:static\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*;/gm);
  for (const u of usingMatches) {
    if (u[1]) usings.push(u[1].trim());
  }

  const types: CSharpTypeDecl[] = [];

  // Detect file-scoped namespace `namespace Foo.Bar;`
  let fileNamespace = '';
  const fileNsMatch = masked.match(/^\s*namespace\s+([A-Za-z_][A-Za-z0-9_.]*)\s*;/m);
  if (fileNsMatch?.[1]) {
    fileNamespace = fileNsMatch[1].trim();
  }

  const parseTypeBodyMembers = (
    typeDecl: CSharpTypeDecl,
    bodyStartOffset: number,
    bodyEndOffset: number,
    nestedParentName: string
  ) => {
    const rawBody = raw.slice(bodyStartOffset, bodyEndOffset);
    const maskedBody = masked.slice(bodyStartOffset, bodyEndOffset);

    let i = 0;
    let stmtStart = 0;

    while (i < maskedBody.length) {
      const ch = maskedBody[i];

      if (ch === '{') {
        const closeIdx = findMatchingBrace(maskedBody, i);
        if (closeIdx === -1) break;

        const untrimmedMasked = maskedBody.slice(stmtStart, i);
        const untrimmedRaw = rawBody.slice(stmtStart, i);
        const headerMasked = untrimmedMasked.trim();
        const headerRaw = untrimmedRaw.trim();
        const headerAbsOffset = bodyStartOffset + stmtStart;
        const memberStartLine = offsetToLine(lineOffsets, headerAbsOffset + Math.max(0, untrimmedMasked.search(/\S/)));
        const memberEndLine = offsetToLine(lineOffsets, bodyStartOffset + closeIdx);

        // 1. Check if nested type declaration
        const nestedTypeMatch = headerMasked.match(
          /^(?:(?:\[[^\]]*\]\s*)*(?:public|private|protected|internal|file|abstract|static|sealed|partial|readonly|new)\s+)*(class|interface|struct|enum|record(?:\s+(?:class|struct))?)\s+([A-Za-z_][A-Za-z0-9_]*)(?:<([^>]*)>)?(?:\s*\([^)]*\))?(?:\s*:\s*([\s\S]+?))?(?:\s+where\s+[\s\S]*)?$/
        );
        if (nestedTypeMatch) {
          const kindRaw = nestedTypeMatch[1];
          const kind: CSharpTypeKind = kindRaw.startsWith('record')
            ? 'record'
            : (kindRaw as CSharpTypeKind);
          const name = nestedTypeMatch[2];
          const nestedFqcn = `${typeDecl.fqcn}.${name}`;
          const attrs = parseAttributesFromSlice(untrimmedRaw, untrimmedMasked, headerAbsOffset, lineOffsets);
          const baseList = nestedTypeMatch[4] ? splitTopLevelCommas(nestedTypeMatch[4]) : [];
          const nestedDecl: CSharpTypeDecl = {
            name,
            fqcn: nestedFqcn,
            kind,
            namespace: typeDecl.namespace,
            filePath,
            startLine: memberStartLine,
            endLine: memberEndLine,
            lineRange: `${memberStartLine}–${memberEndLine}`,
            accessibility: (headerMasked.match(/\b(public|private|protected|internal)\b/)?.[1]) || 'private',
            isAbstract: /\babstract\b/.test(headerMasked),
            isStatic: /\bstatic\b/.test(headerMasked),
            genericParams: nestedTypeMatch[3] ? splitTopLevelCommas(nestedTypeMatch[3]) : [],
            baseClass: undefined,
            implementedInterfaces: [],
            parentTypeName: nestedParentName,
            attributes: attrs,
            fieldsAndProps: [],
            methods: [],
            constructors: [],
            usings,
            snippet: raw.slice(headerAbsOffset, Math.min(raw.length, bodyStartOffset + closeIdx + 1)).split('\n').slice(0, 12).join('\n'),
          };
          for (const baseItem of baseList) {
            const cleaned = stripGenericAndNullable(baseItem).baseName;
            if (/^I[A-Z]/.test(cleaned) || kind === 'interface') {
              nestedDecl.implementedInterfaces.push(baseItem.trim());
            } else if (!nestedDecl.baseClass) {
              nestedDecl.baseClass = baseItem.trim();
            } else {
              nestedDecl.implementedInterfaces.push(baseItem.trim());
            }
          }
          types.push(nestedDecl);
          if (kind !== 'enum') {
            parseTypeBodyMembers(nestedDecl, bodyStartOffset + i + 1, bodyStartOffset + closeIdx, nestedDecl.name);
          }
          i = closeIdx + 1;
          stmtStart = i;
          continue;
        }

        // 2. Check if property `{ get; set; }` (no `(` outside `[...]` attributes)
        const parenIdxBeforeBrace = findFirstParenOutsideBrackets(untrimmedMasked);
        if (parenIdxBeforeBrace === -1) {
          // Property declaration `public DbSet<Order> Orders { get; set; }`
          const attrs = parseAttributesFromSlice(untrimmedRaw, untrimmedMasked, headerAbsOffset, lineOffsets);
          const cleanSig = headerMasked.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
          const cleanedNoMod = cleanSig
            .replace(/\b(?:public|private|protected|internal|virtual|override|abstract|static|required|new|readonly)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const lastSp = cleanedNoMod.lastIndexOf(' ');
          if (lastSp > 0) {
            const rawType = cleanedNoMod.slice(0, lastSp).trim();
            const propName = cleanedNoMod.slice(lastSp + 1).trim();
            if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(propName)) {
              const parsedT = stripGenericAndNullable(rawType);
              const isDbSet = parsedT.baseName === 'DbSet' && parsedT.genericArgs.length > 0;
              typeDecl.fieldsAndProps.push({
                kind: 'property',
                name: propName,
                typeName: parsedT.baseName,
                rawType,
                isNullable: parsedT.isNullable,
                accessibility: (headerMasked.match(/\b(public|private|protected|internal)\b/)?.[1]) || 'private',
                attributes: attrs,
                line: memberStartLine,
                snippet: headerRaw.split('\n').slice(-2).join(' ').trim(),
                isDbSet,
                dbSetEntityType: isDbSet ? stripGenericAndNullable(parsedT.genericArgs[0]).baseName : undefined,
              });
            }
          }
          i = closeIdx + 1;
          stmtStart = i;
          continue;
        }

        // 3. Method or Constructor declaration `...(params) { body }`
        const closeParenIdx = findMatchingParen(untrimmedMasked, parenIdxBeforeBrace);
        if (closeParenIdx > parenIdxBeforeBrace) {
          const attrs = parseAttributesFromSlice(untrimmedRaw, untrimmedMasked, headerAbsOffset, lineOffsets);
          const preParenMasked = untrimmedMasked.slice(0, parenIdxBeforeBrace).replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
          const preClean = preParenMasked
            .replace(/\b(?:public|private|protected|internal|virtual|override|abstract|sealed|extern|unsafe|new|partial)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const isStatic = /\bstatic\b/.test(preParenMasked);
          const isAsync = /\basync\b/.test(preParenMasked);
          const sigWithoutSpecifiers = preClean.replace(/\b(?:static|async)\b/g, ' ').replace(/\s+/g, ' ').trim();

          const rawParams = untrimmedRaw.slice(parenIdxBeforeBrace + 1, closeParenIdx);
          const maskedParams = untrimmedMasked.slice(parenIdxBeforeBrace + 1, closeParenIdx);
          const params = extractParameters(rawParams, maskedParams);

          const isCtor = sigWithoutSpecifiers === typeDecl.name;
          let methodName = sigWithoutSpecifiers;
          let returnType = isCtor ? typeDecl.name : 'void';
          let genericParams: string[] = [];

          if (!isCtor) {
            // Handle generic method name e.g. `Task<T> ExecuteAsync<T>`
            let nameEnd = sigWithoutSpecifiers.length;
            if (sigWithoutSpecifiers.endsWith('>')) {
              const ltPos = sigWithoutSpecifiers.lastIndexOf('<');
              const lastSpBeforeLt = sigWithoutSpecifiers.lastIndexOf(' ', ltPos);
              if (lastSpBeforeLt > 0) {
                genericParams = splitTopLevelCommas(sigWithoutSpecifiers.slice(ltPos + 1, -1));
                methodName = sigWithoutSpecifiers.slice(lastSpBeforeLt + 1, ltPos).trim();
                returnType = sigWithoutSpecifiers.slice(0, lastSpBeforeLt).trim();
                nameEnd = -1;
              }
            }
            if (nameEnd >= 0) {
              const sp = sigWithoutSpecifiers.lastIndexOf(' ');
              if (sp > 0) {
                methodName = sigWithoutSpecifiers.slice(sp + 1).trim();
                returnType = sigWithoutSpecifiers.slice(0, sp).trim();
              }
            }
          }

          const rawMethodBody = rawBody.slice(i + 1, closeIdx);
          const maskedMethodBody = maskedBody.slice(i + 1, closeIdx);
          const bodyStartLine = offsetToLine(lineOffsets, bodyStartOffset + i + 1);
          const methodSnippet = rawBody.slice(stmtStart, closeIdx + 1).trim();

          const methodDecl: CSharpMethodDecl = {
            name: methodName,
            isConstructor: isCtor,
            isStatic,
            isAsync,
            isExtensionMethod: params.some((p) => p.isThisExtension),
            accessibility: (headerMasked.match(/\b(public|private|protected|internal)\b/)?.[1]) || 'private',
            returnType,
            genericParams,
            parameters: params,
            attributes: attrs,
            startLine: memberStartLine,
            endLine: memberEndLine,
            lineRange: `${memberStartLine}–${memberEndLine}`,
            bodyText: maskedMethodBody,
            rawBodyText: rawMethodBody,
            snippet: methodSnippet.split('\n').slice(0, 18).join('\n'),
            calls: scanCallsInMethodBody(rawMethodBody, maskedMethodBody, bodyStartLine),
          };

          if (isCtor) typeDecl.constructors.push(methodDecl);
          else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(methodName)) typeDecl.methods.push(methodDecl);
        }

        i = closeIdx + 1;
        stmtStart = i;
        continue;
      }

      if (ch === ';') {
        const untrimmedStmtMasked = maskedBody.slice(stmtStart, i);
        const untrimmedStmtRaw = rawBody.slice(stmtStart, i);
        const stmtMasked = untrimmedStmtMasked.trim();
        const stmtRaw = untrimmedStmtRaw.trim();
        const stmtAbsOffset = bodyStartOffset + stmtStart;
        const lineNum = offsetToLine(lineOffsets, stmtAbsOffset + Math.max(0, untrimmedStmtMasked.search(/\S/)));

        // Expression-bodied method or property `=> ...;` OR field declaration `private readonly IFoo _foo;`
        if (stmtMasked.includes('=>')) {
          const arrowIdx = untrimmedStmtMasked.indexOf('=>');
          const lhsMasked = untrimmedStmtMasked.slice(0, arrowIdx);
          const lhsRaw = untrimmedStmtRaw.slice(0, arrowIdx);
          const pOpen = findFirstParenOutsideBrackets(lhsMasked);
          if (pOpen > 0) {
            const pClose = findMatchingParen(lhsMasked, pOpen);
            if (pClose > pOpen) {
              const attrs = parseAttributesFromSlice(lhsRaw, lhsMasked, stmtAbsOffset, lineOffsets);
              const preClean = lhsMasked
                .slice(0, pOpen)
                .replace(/\[[^\]]*\]/g, ' ')
                .replace(/\b(?:public|private|protected|internal|static|async|virtual|override)\b/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              const sp = preClean.lastIndexOf(' ');
              const mName = sp > 0 ? preClean.slice(sp + 1) : preClean;
              const retType = sp > 0 ? preClean.slice(0, sp) : 'void';
              const params = extractParameters(lhsRaw.slice(pOpen + 1, pClose), lhsMasked.slice(pOpen + 1, pClose));
              const rawExprBody = untrimmedStmtRaw.slice(arrowIdx + 2);
              const maskedExprBody = untrimmedStmtMasked.slice(arrowIdx + 2);
              if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(mName)) {
                typeDecl.methods.push({
                  name: mName,
                  isConstructor: mName === typeDecl.name,
                  isStatic: /\bstatic\b/.test(lhsMasked),
                  isAsync: /\basync\b/.test(lhsMasked),
                  isExtensionMethod: params.some((p) => p.isThisExtension),
                  accessibility: (lhsMasked.match(/\b(public|private|protected|internal)\b/)?.[1]) || 'private',
                  returnType: retType,
                  genericParams: [],
                  parameters: params,
                  attributes: attrs,
                  startLine: lineNum,
                  endLine: lineNum,
                  lineRange: `${lineNum}`,
                  bodyText: maskedExprBody,
                  rawBodyText: rawExprBody,
                  snippet: stmtRaw.trim(),
                  calls: scanCallsInMethodBody(rawExprBody, maskedExprBody, lineNum),
                });
              }
            }
          }
        } else if (findFirstParenOutsideBrackets(stmtMasked) === -1 && stmtMasked.length > 0) {
          // Field declaration `private readonly IOrderService _orderService;`
          const attrs = parseAttributesFromSlice(untrimmedStmtRaw, untrimmedStmtMasked, stmtAbsOffset, lineOffsets);
          const beforeEq = stmtMasked.split('=')[0];
          const cleanField = beforeEq
            .replace(/\[[^\]]*\]/g, ' ')
            .replace(/\b(?:public|private|protected|internal|readonly|static|const|volatile|new)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const lastSp = cleanField.lastIndexOf(' ');
          if (lastSp > 0) {
            const rawType = cleanField.slice(0, lastSp).trim();
            const fName = cleanField.slice(lastSp + 1).trim();
            if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(fName) && !['using', 'namespace'].includes(rawType)) {
              const parsedT = stripGenericAndNullable(rawType);
              typeDecl.fieldsAndProps.push({
                kind: 'field',
                name: fName,
                typeName: parsedT.baseName,
                rawType,
                isNullable: parsedT.isNullable,
                accessibility: (stmtMasked.match(/\b(public|private|protected|internal)\b/)?.[1]) || 'private',
                attributes: attrs,
                line: lineNum,
                snippet: stmtRaw.trim(),
              });
            }
          }
        }

        i++;
        stmtStart = i;
        continue;
      }

      i++;
    }
  };

  // Top-level & namespace walker extracting block namespaces + top-level/namespace types
  const walkNamespaceScope = (scopeStart: number, scopeEnd: number, curNamespace: string) => {
    let i = scopeStart;
    let stmtStart = scopeStart;

    while (i < scopeEnd) {
      const ch = masked[i];
      if (ch === '{') {
        const closeIdx = findMatchingBrace(masked, i);
        if (closeIdx === -1 || closeIdx >= scopeEnd) break;

        const untrimmedHdrMasked = masked.slice(stmtStart, i);
        const untrimmedHdrRaw = raw.slice(stmtStart, i);
        const hdrMasked = untrimmedHdrMasked.trim();
        const hdrRaw = untrimmedHdrRaw.trim();

        // Block-scoped namespace `namespace Foo.Bar { ... }`
        const nsMatch = hdrMasked.match(/^namespace\s+([A-Za-z_][A-Za-z0-9_.]*)$/);
        if (nsMatch) {
          const nextNs = curNamespace ? `${curNamespace}.${nsMatch[1]}` : nsMatch[1];
          walkNamespaceScope(i + 1, closeIdx, nextNs);
          i = closeIdx + 1;
          stmtStart = i;
          continue;
        }

        // Class / Interface / Struct / Enum / Record
        const typeMatch = hdrMasked.match(
          /^(?:(?:\[[^\]]*\]\s*)*(?:public|private|protected|internal|file|abstract|static|sealed|partial|readonly)\s+)*(class|interface|struct|enum|record(?:\s+(?:class|struct))?)\s+([A-Za-z_][A-Za-z0-9_]*)(?:<([^>]*)>)?(?:\s*\(([\s\S]*?)\))?(?:\s*:\s*([\s\S]+?))?(?:\s+where\s+[\s\S]*)?$/
        );
        if (typeMatch) {
          const kindRaw = typeMatch[1];
          const kind: CSharpTypeKind = kindRaw.startsWith('record') ? 'record' : (kindRaw as CSharpTypeKind);
          const name = typeMatch[2];
          const firstNonWs = untrimmedHdrMasked.search(/\S/);
          const declOffset = stmtStart + (firstNonWs >= 0 ? firstNonWs : 0);
          const startLine = offsetToLine(lineOffsets, declOffset);
          const endLine = offsetToLine(lineOffsets, closeIdx);
          const attrs = parseAttributesFromSlice(untrimmedHdrRaw, untrimmedHdrMasked, stmtStart, lineOffsets);
          const fqcn = curNamespace ? `${curNamespace}.${name}` : name;
          const baseList = typeMatch[5] ? splitTopLevelCommas(typeMatch[5]) : [];

          const typeDecl: CSharpTypeDecl = {
            name,
            fqcn,
            kind,
            namespace: curNamespace,
            filePath,
            startLine,
            endLine,
            lineRange: `${startLine}–${endLine}`,
            accessibility: (hdrMasked.match(/\b(public|private|protected|internal|file)\b/)?.[1]) || 'internal',
            isAbstract: /\babstract\b/.test(hdrMasked),
            isStatic: /\bstatic\b/.test(hdrMasked),
            genericParams: typeMatch[3] ? splitTopLevelCommas(typeMatch[3]) : [],
            baseClass: undefined,
            implementedInterfaces: [],
            attributes: attrs,
            fieldsAndProps: [],
            methods: [],
            constructors: [],
            usings,
            snippet: raw.slice(declOffset, Math.min(raw.length, closeIdx + 1)).split('\n').slice(0, 12).join('\n'),
          };

          // Primary constructor parameters (C# 12 primary constructors / positional records)
          if (typeMatch[4] && typeMatch[4].trim()) {
            const pParams = extractParameters(typeMatch[4], typeMatch[4]);
            if (pParams.length > 0) {
              typeDecl.constructors.push({
                name,
                isConstructor: true,
                isStatic: false,
                isAsync: false,
                isExtensionMethod: false,
                accessibility: 'public',
                returnType: name,
                genericParams: [],
                parameters: pParams,
                attributes: [],
                startLine,
                endLine: startLine,
                lineRange: `${startLine}`,
                bodyText: '',
                rawBodyText: '',
                snippet: hdrRaw.trim(),
                calls: [],
              });
            }
          }

          for (const baseItem of baseList) {
            const cleaned = stripGenericAndNullable(baseItem).baseName;
            if (/^I[A-Z]/.test(cleaned) || kind === 'interface') {
              typeDecl.implementedInterfaces.push(baseItem.trim());
            } else if (!typeDecl.baseClass) {
              typeDecl.baseClass = baseItem.trim();
            } else {
              typeDecl.implementedInterfaces.push(baseItem.trim());
            }
          }

          types.push(typeDecl);
          if (kind !== 'enum') {
            parseTypeBodyMembers(typeDecl, i + 1, closeIdx, name);
          }
          i = closeIdx + 1;
          stmtStart = i;
          continue;
        }

        i = closeIdx + 1;
        stmtStart = i;
        continue;
      }

      if (ch === ';') {
        const untrimmedStmtMasked = masked.slice(stmtStart, i);
        const untrimmedStmtRaw = raw.slice(stmtStart, i);
        const stmtMasked = untrimmedStmtMasked.trim();
        const stmtRaw = untrimmedStmtRaw.trim();
        // Semicolon positional record without body braces: `public record OrderDto(int Id, string Name);`
        const semiRecordMatch = stmtMasked.match(
          /^(?:(?:\[[^\]]*\]\s*)*(?:public|private|protected|internal|file|abstract|sealed|partial|readonly)\s+)*record(?:\s+(?:class|struct))?\s+([A-Za-z_][A-Za-z0-9_]*)(?:<([^>]*)>)?(?:\s*\(([\s\S]*?)\))?(?:\s*:\s*([\s\S]+?))?$/
        );
        if (semiRecordMatch) {
          const name = semiRecordMatch[1];
          const firstNonWs = untrimmedStmtMasked.search(/\S/);
          const declOffset = stmtStart + (firstNonWs >= 0 ? firstNonWs : 0);
          const lineNum = offsetToLine(lineOffsets, declOffset);
          types.push({
            name,
            fqcn: curNamespace ? `${curNamespace}.${name}` : name,
            kind: 'record',
            namespace: curNamespace,
            filePath,
            startLine: lineNum,
            endLine: lineNum,
            lineRange: `${lineNum}`,
            accessibility: (stmtMasked.match(/\b(public|private|protected|internal)\b/)?.[1]) || 'internal',
            isAbstract: false,
            isStatic: false,
            genericParams: semiRecordMatch[2] ? splitTopLevelCommas(semiRecordMatch[2]) : [],
            implementedInterfaces: [],
            attributes: parseAttributesFromSlice(untrimmedStmtRaw, untrimmedStmtMasked, stmtStart, lineOffsets),
            fieldsAndProps: [],
            methods: [],
            constructors: [],
            usings,
            snippet: stmtRaw.trim(),
          });
        }
        i++;
        stmtStart = i;
        continue;
      }

      i++;
    }
  };

  walkNamespaceScope(0, masked.length, fileNamespace);
  return { types, usings };
}

// ============================================================================
// 6. ASP.NET CORE DI, MIDDLEWARE & MINIMAL API EXTRACTOR
// ============================================================================

export function extractAspNetStartupPatterns(
  filePath: string,
  content: string
): {
  diRegistrations: CSharpDiRegistration[];
  middlewarePipeline: CSharpMiddlewareCall[];
  minimalApis: CSharpMinimalApiEndpoint[];
} {
  const masked = maskCSharpCommentsAndStrings(content);
  const lineOffsets = computeLineOffsets(content);
  const diRegistrations: CSharpDiRegistration[] = [];
  const middlewarePipeline: CSharpMiddlewareCall[] = [];
  const minimalApis: CSharpMinimalApiEndpoint[] = [];

  // 1. DI Registrations: AddScoped / AddTransient / AddSingleton / AddDbContext / AddHttpClient / AddControllers / Configure
  const diRegex = /\b(?:services|builder\.Services)\s*\.\s*(AddScoped|AddTransient|AddSingleton|AddDbContext|AddHttpClient|AddControllers|AddControllersWithViews|Configure)\s*(?:<([^>()]+)>)?\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = diRegex.exec(masked)) !== null) {
    const method = m[1];
    const genericStr = m[2]?.trim();
    const openParen = masked.indexOf('(', m.index + m[0].length - 1);
    const closeParen = openParen >= 0 ? findMatchingParen(masked, openParen) : -1;
    const rawArgs = closeParen > openParen ? content.slice(openParen + 1, closeParen) : '';
    const maskedArgs = closeParen > openParen ? masked.slice(openParen + 1, closeParen) : '';
    const line = offsetToLine(lineOffsets, m.index);
    const snippet = content.slice(m.index, closeParen > 0 ? closeParen + 1 : m.index + 80).trim();

    if (method === 'AddControllers' || method === 'AddControllersWithViews') {
      diRegistrations.push({
        lifetime: 'Controllers',
        serviceType: 'Controllers',
        isGenericOpen: false,
        hasFactoryLambda: false,
        filePath,
        line,
        snippet,
        resolutionStatus: 'RESOLVED_INTERNAL',
      });
      continue;
    }

    if (method === 'AddDbContext') {
      const dbCtx = genericStr ? stripGenericAndNullable(genericStr).baseName : 'DbContext';
      let provider: string | undefined;
      if (/\bUseSqlServer\b/.test(maskedArgs)) provider = 'SQL Server';
      else if (/\bUseNpgsql\b/.test(maskedArgs)) provider = 'PostgreSQL';
      else if (/\bUseSqlite\b/.test(maskedArgs)) provider = 'SQLite';
      else if (/\bUseMySql\b/.test(maskedArgs)) provider = 'MySQL';
      else if (/\bUseInMemoryDatabase\b/.test(maskedArgs)) provider = 'EF Core InMemory';
      diRegistrations.push({
        lifetime: 'DbContext',
        serviceType: dbCtx,
        implementationType: dbCtx,
        dbProvider: provider,
        isGenericOpen: false,
        hasFactoryLambda: maskedArgs.includes('=>'),
        filePath,
        line,
        snippet,
        resolutionStatus: 'RESOLVED_INTERNAL',
      });
      continue;
    }

    if (method === 'AddHttpClient') {
      const genParts = genericStr ? splitTopLevelCommas(genericStr) : [];
      const svcType = genParts[0] ? stripGenericAndNullable(genParts[0]).baseName : 'HttpClient';
      const implType = genParts[1] ? stripGenericAndNullable(genParts[1]).baseName : genParts[0] ? svcType : undefined;
      const namedMatch = rawArgs.match(/^\s*"([^"]+)"/);
      const baseAddrMatch = rawArgs.match(/BaseAddress\s*=\s*new\s+Uri\s*\(\s*"([^"]+)"/);
      diRegistrations.push({
        lifetime: 'HttpClient',
        serviceType: svcType,
        implementationType: implType,
        namedClient: namedMatch?.[1],
        baseAddressLiteral: baseAddrMatch?.[1],
        isGenericOpen: false,
        hasFactoryLambda: maskedArgs.includes('=>'),
        filePath,
        line,
        snippet,
        resolutionStatus: 'RESOLVED_INTERNAL',
      });
      continue;
    }

    if (method === 'Configure' && genericStr) {
      diRegistrations.push({
        lifetime: 'Options',
        serviceType: stripGenericAndNullable(genericStr).baseName,
        isGenericOpen: false,
        hasFactoryLambda: false,
        filePath,
        line,
        snippet,
        resolutionStatus: 'RESOLVED_INTERNAL',
      });
      continue;
    }

    const lifetime = method.replace('Add', '') as 'Scoped' | 'Transient' | 'Singleton';
    if (genericStr) {
      const genParts = splitTopLevelCommas(genericStr);
      const svcType = stripGenericAndNullable(genParts[0]).baseName;
      const implType = genParts[1]
        ? stripGenericAndNullable(genParts[1]).baseName
        : maskedArgs.includes('=>')
        ? undefined
        : svcType;
      diRegistrations.push({
        lifetime,
        serviceType: svcType,
        implementationType: implType,
        isGenericOpen: false,
        hasFactoryLambda: maskedArgs.includes('=>'),
        filePath,
        line,
        snippet,
        resolutionStatus: implType || maskedArgs.includes('=>') ? 'RESOLVED_INTERNAL' : 'UNRESOLVED',
      });
    } else {
      // typeof(IRepo<>), typeof(EfRepo<>) or typeof(...) dynamic
      const typeofMatches = Array.from(rawArgs.matchAll(/typeof\s*\(\s*([^)]+)\s*\)/g));
      if (typeofMatches.length >= 2) {
        diRegistrations.push({
          lifetime,
          serviceType: stripGenericAndNullable(typeofMatches[0][1].replace(/<,*>/, '')).baseName,
          implementationType: stripGenericAndNullable(typeofMatches[1][1].replace(/<,*>/, '')).baseName,
          isGenericOpen: rawArgs.includes('<>'),
          hasFactoryLambda: false,
          filePath,
          line,
          snippet,
          resolutionStatus: 'RESOLVED_INTERNAL',
        });
      } else {
        diRegistrations.push({
          lifetime,
          serviceType: rawArgs.trim() || 'DynamicService',
          isGenericOpen: false,
          hasFactoryLambda: maskedArgs.includes('=>'),
          filePath,
          line,
          snippet,
          resolutionStatus: 'UNRESOLVED',
        });
      }
    }
  }

  // 2. Middleware Pipeline in exact source order
  const mwRegex = /\bapp\s*\.\s*(UseAuthentication|UseAuthorization|UseRouting|UseCors|UseExceptionHandler|UseHttpsRedirection|UseStaticFiles|UseMiddleware)\s*(?:<([^>()]+)>)?\s*\(/g;
  let mwOrder = 0;
  while ((m = mwRegex.exec(masked)) !== null) {
    mwOrder += 1;
    const mwName = m[1];
    const customType = m[2] ? stripGenericAndNullable(m[2]).baseName : undefined;
    const line = offsetToLine(lineOffsets, m.index);
    const openParen = masked.indexOf('(', m.index + m[0].length - 1);
    const closeParen = openParen >= 0 ? findMatchingParen(masked, openParen) : -1;
    const snippet = content.slice(m.index, closeParen > 0 ? closeParen + 1 : m.index + 60).trim();
    middlewarePipeline.push({
      name: customType || mwName,
      customType,
      order: mwOrder,
      filePath,
      line,
      snippet,
    });
  }

  // 3. Minimal APIs: app.MapGet/MapPost/MapPut/MapPatch/MapDelete/MapMethods
  // Optional prefix tracking from MapGroup("...") if single literal group exists
  const groupPrefixMap = new Map<string, string>();
  const grpRegex = /\b(?:var\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*app\s*\.\s*MapGroup\s*\(\s*/g;
  while ((m = grpRegex.exec(masked)) !== null) {
    const varName = m[1];
    const openParen = masked.indexOf('(', m.index);
    const closeParen = openParen >= 0 ? findMatchingParen(masked, openParen) : -1;
    if (closeParen > openParen) {
      const lit = extractStringLiteral(content.slice(openParen + 1, closeParen));
      if (lit) groupPrefixMap.set(varName, lit);
    }
  }

  const mapVerbRegex = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*(MapGet|MapPost|MapPut|MapPatch|MapDelete|MapMethods)\s*\(/g;
  while ((m = mapVerbRegex.exec(masked)) !== null) {
    const receiver = m[1];
    const mapMethod = m[2];
    const openParen = masked.indexOf('(', m.index);
    const closeParen = openParen >= 0 ? findMatchingParen(masked, openParen) : -1;
    if (closeParen <= openParen) continue;

    const rawArgs = content.slice(openParen + 1, closeParen);
    const maskedArgs = masked.slice(openParen + 1, closeParen);
    const startLine = offsetToLine(lineOffsets, m.index);
    const endLine = offsetToLine(lineOffsets, closeParen);

    const argParts = splitTopLevelCommas(rawArgs);
    const routeLit = argParts[0] ? extractStringLiteral(argParts[0]) : null;
    if (!routeLit) continue;

    let httpMethod = mapMethod.replace('Map', '').toUpperCase();
    let handlerArgIdx = 1;
    if (mapMethod === 'MapMethods' && argParts.length >= 3) {
      const verbLit = extractStringLiteral(argParts[1]);
      httpMethod = (verbLit || 'ANY').toUpperCase();
      handlerArgIdx = 2;
    }

    const prefix = groupPrefixMap.get(receiver) || '';
    const fullRoute = composeAspNetRoute(prefix, routeLit, '', '');

    const handlerRaw = argParts.slice(handlerArgIdx).join(', ').trim();
    const handlerMaskedIdx = maskedArgs.indexOf('=>');
    const injectedServices: string[] = [];
    const calledIdentifiers: string[] = [];
    let handlerSymbol: string | undefined;

    if (handlerMaskedIdx >= 0) {
      // Inline delegate `(IOrderService svc, int id) => { ... }`
      const lambdaHeader = handlerRaw.slice(0, handlerMaskedIdx).trim();
      const lOpen = lambdaHeader.indexOf('(');
      const lClose = lOpen >= 0 ? findMatchingParen(lambdaHeader, lOpen) : -1;
      if (lOpen >= 0 && lClose > lOpen) {
        const lParams = extractParameters(
          lambdaHeader.slice(lOpen + 1, lClose),
          lambdaHeader.slice(lOpen + 1, lClose)
        );
        for (const p of lParams) {
          injectedServices.push(p.typeName);
        }
      }
      const bodyRaw = handlerRaw.slice(handlerMaskedIdx + 2);
      const callMatches = bodyRaw.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g);
      for (const cm of callMatches) {
        calledIdentifiers.push(`${cm[1]}.${cm[2]}`);
      }
    } else if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(handlerRaw)) {
      // Method group e.g. `OrderHandlers.GetOrders`
      handlerSymbol = handlerRaw;
    }

    minimalApis.push({
      httpMethod,
      route: fullRoute,
      handlerSymbol,
      injectedServices,
      calledIdentifiers,
      filePath,
      startLine,
      endLine,
      snippet: content.slice(m.index, closeParen + 1).trim(),
      rawBody: handlerRaw,
    });
  }

  return { diRegistrations, middlewarePipeline, minimalApis };
}

// ============================================================================
// 7. FULL C# ARCHITECTURE & DEPENDENCY ANALYZER ENTRYPOINT
// ============================================================================

export function analyzeCSharpCodebase(
  files: Array<{ path: string; content: string; isBinary?: boolean }>,
  existingEntityMap?: Map<string, ArchitectureEntity>
): CSharpAnalysisOutput {
  const entities: ArchitectureEntity[] = [];
  const relationships: ArchitectureRelationship[] = [];
  const externalDependencies: ExternalDependencyItem[] = [];
  const unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }> = [];
  const executionHints: ExecutionFlowMethodHint[] = [];
  const limitations: string[] = [
    'C# static analysis uses deterministic lexical & balanced-brace scanning without live MSBuild/Roslyn semantic compilation.',
    'Dynamic reflection (Activator.CreateInstance, Assembly.Load), runtime keyed/conditional DI factories, and non-literal URL/queue expressions cannot be resolved statically and are flagged INFERRED or UNRESOLVED.',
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
      ...(symbol ? { symbol } : {}),
      snippet,
      description: `${sourceId} ${type} ${targetId}`,
      method,
      confidence,
      resolutionStatus,
      relationshipState: derivedState,
      unresolvedReason,
    };

    const created: ArchitectureRelationship = {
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
      relationshipState: derivedState,
      contributingReferences: [refEntry],
    };
    relationships.push(created);
    return created;
  };

  // STEP 1: Parse .NET project and solution files (.csproj, .sln, .slnx, Directory.Build.props/.targets)
  const parsedProjects: CSharpProjectManifest[] = [];
  const parsedSolutions: CSharpSolutionProject[] = [];

  for (const f of files) {
    if (f.isBinary) continue;
    const lower = f.path.toLowerCase();
    if (
      lower.endsWith('.csproj') ||
      lower.endsWith('directory.build.props') ||
      lower.endsWith('directory.build.targets')
    ) {
      const manifest = parseDotNetProjectFile(f.path, f.content);
      parsedProjects.push(manifest);
      for (const pkg of manifest.packageReferences) {
        if (!externalDependencies.some((d) => d.name === pkg.name)) {
          externalDependencies.push({
            name: pkg.name,
            version: pkg.version,
            manifest: f.path,
            type: 'NuGet',
          });
        }
      }
    } else if (lower.endsWith('.sln') || lower.endsWith('.slnx')) {
      parsedSolutions.push(...parseDotNetSolutionFile(f.path, f.content));
    }
  }

  // Only register separate project modules when multiple .csproj assemblies reference one another
  if (parsedProjects.filter((p) => p.filePath.toLowerCase().endsWith('.csproj')).length > 1) {
    const projectIdByName = new Map<string, string>();
    for (const proj of parsedProjects) {
      if (!proj.filePath.toLowerCase().endsWith('.csproj')) continue;
      const pid = sanitizeId(`proj-${proj.projectName}`);
      projectIdByName.set(proj.projectName.toLowerCase(), pid);
      registerEntity({
        id: pid,
        name: proj.projectName,
        type: 'Module',
        technology: proj.isSdkWeb ? 'ASP.NET Core Web Project' : '.NET Project',
        source: 'Detected',
        description: `.NET project (${proj.targetFrameworks.join(', ') || '.NET'}) in ${proj.filePath}`,
        metadata: {
          filePath: proj.filePath,
          language: 'C#',
          targetFrameworks: proj.targetFrameworks,
          role: 'project',
        },
        sourceEvidence: {
          file: proj.filePath,
          line: 1,
          lineRange: '1',
          method: '.csproj Manifest Parser',
          confidence: 'HIGH',
          relationshipState: 'CONFIRMED',
        },
      });
    }
    for (const proj of parsedProjects) {
      const srcPid = projectIdByName.get(proj.projectName.toLowerCase());
      if (!srcPid) continue;
      for (const refPath of proj.projectReferences) {
        const refName = (refPath.split(/[/\\]/).pop() || refPath).replace(/\.csproj$/i, '').toLowerCase();
        const tgtPid = projectIdByName.get(refName);
        if (tgtPid) {
          registerRel(
            srcPid,
            tgtPid,
            'DEPENDS_ON_MODULE',
            '.NET ProjectReference',
            proj.filePath,
            `<ProjectReference Include="${refPath}" />`,
            1,
            '.csproj Manifest Parser',
            'HIGH',
            'RESOLVED_INTERNAL',
            1,
            '1',
            undefined,
            'CONFIRMED'
          );
        }
      }
    }
  }

  // STEP 2: Parse all non-test .cs source files
  const csFiles = files.filter((f) => {
    if (f.isBinary) return false;
    const lower = f.path.toLowerCase().replace(/\\/g, '/');
    if (!lower.endsWith('.cs')) return false;
    if (lower.includes('/obj/') || lower.includes('/bin/')) return false;
    return true;
  });

  const parsedTypes: CSharpTypeDecl[] = [];
  const allDiRegs: CSharpDiRegistration[] = [];
  const allMiddleware: CSharpMiddlewareCall[] = [];
  const allMinimalApis: CSharpMinimalApiEndpoint[] = [];

  for (const f of csFiles) {
    const parsed = parseCSharpSourceFile(f.path, f.content);
    parsedTypes.push(...parsed.types);

    const startup = extractAspNetStartupPatterns(f.path, f.content);
    allDiRegs.push(...startup.diRegistrations);
    allMiddleware.push(...startup.middlewarePipeline);
    allMinimalApis.push(...startup.minimalApis);
  }

  // STEP 3: Register primary types & classify architectural roles
  const typesByName = new Map<string, CSharpTypeDecl[]>();
  const typesByFqcn = new Map<string, CSharpTypeDecl>();
  for (const t of parsedTypes) {
    typesByFqcn.set(t.fqcn, t);
    const list = typesByName.get(t.name) || [];
    list.push(t);
    typesByName.set(t.name, list);
  }

  const diImplByService = new Map<string, CSharpDiRegistration[]>();
  for (const reg of allDiRegs) {
    const list = diImplByService.get(reg.serviceType) || [];
    list.push(reg);
    diImplByService.set(reg.serviceType, list);
  }

  // Track which classes implement IConsumer<T> / INotificationHandler<T> / IRequestHandler<T> / Middleware
  const entityIdByTypeFqcn = new Map<string, string>();
  const dbSetEntities = new Set<string>();

  for (const t of parsedTypes) {
    for (const fp of t.fieldsAndProps) {
      if (fp.isDbSet && fp.dbSetEntityType) {
        dbSetEntities.add(fp.dbSetEntityType);
      }
    }
  }

  const isControllerType = (t: CSharpTypeDecl) =>
    t.attributes.some((a) => a.name === 'ApiController' || a.name === 'Controller') ||
    /^(?:ControllerBase|Controller)$/.test(stripGenericAndNullable(t.baseClass || '').baseName) ||
    (t.kind === 'class' && t.name.endsWith('Controller') && t.methods.some((m) => !!extractHttpAttributeInfo(m.attributes)));

  const isDbContextType = (t: CSharpTypeDecl) => {
    const base = stripGenericAndNullable(t.baseClass || '').baseName;
    return (
      base === 'DbContext' ||
      base === 'IdentityDbContext' ||
      t.fieldsAndProps.some((f) => f.isDbSet) ||
      (t.kind === 'class' && t.name.endsWith('DbContext'))
    );
  };

  const isConsumerOrHandlerType = (t: CSharpTypeDecl) =>
    t.implementedInterfaces.some((i) => {
      const b = stripGenericAndNullable(i).baseName;
      return b === 'IConsumer' || b === 'INotificationHandler' || b === 'IRequestHandler' || b === 'BackgroundService';
    });

  const isMiddlewareType = (t: CSharpTypeDecl) =>
    allMiddleware.some((mw) => mw.customType === t.name) ||
    (t.kind === 'class' &&
      t.constructors.some((c) => c.parameters.some((p) => p.typeName === 'RequestDelegate')) &&
      t.methods.some((m) => m.name === 'Invoke' || m.name === 'InvokeAsync'));

  const isDataModelEntityType = (t: CSharpTypeDecl) =>
    dbSetEntities.has(t.name) ||
    t.attributes.some((a) => ['Table', 'Entity', 'Keyless'].includes(a.name)) ||
    t.kind === 'record' ||
    t.kind === 'enum' ||
    t.kind === 'struct' ||
    (/DTO$|Request$|Response$|Entity$|Model$/i.test(t.name) && !isControllerType(t) && !isDbContextType(t));

  // Choose entity ID cleanly for each architectural type
  for (const t of parsedTypes) {
    const isCtrl = isControllerType(t);
    const isDbCtx = isDbContextType(t);
    const isConsumer = isConsumerOrHandlerType(t);
    const isMw = isMiddlewareType(t);
    const isModel = isDataModelEntityType(t);
    const isRepo =
      !isCtrl && !isDbCtx && !isModel && (t.name.endsWith('Repository') || t.name.endsWith('Repo'));
    const isService =
      !isCtrl &&
      !isDbCtx &&
      !isModel &&
      (t.name.endsWith('Service') ||
        t.name.endsWith('Client') ||
        t.name.endsWith('Publisher') ||
        diImplByService.has(t.name) ||
        allDiRegs.some((r) => r.implementationType === t.name));

    let entityType: ArchitectureEntity['type'] = 'Module';
    let role: string = t.kind;
    let technology = 'C# / .NET';

    if (isCtrl) {
      entityType = 'Service';
      role = 'controller';
      technology = 'ASP.NET Core Controller';
    } else if (isDbCtx) {
      entityType = 'Service';
      role = 'dbcontext';
      technology = 'Entity Framework Core DbContext';
    } else if (isConsumer) {
      entityType = 'Service';
      role = 'consumer';
      technology = t.implementedInterfaces.some((i) => i.includes('IConsumer'))
        ? 'MassTransit Consumer (.NET)'
        : t.implementedInterfaces.some((i) => i.includes('Handler'))
        ? 'MediatR Handler (.NET)'
        : '.NET Background Worker';
    } else if (isMw) {
      entityType = 'Service';
      role = 'middleware';
      technology = 'ASP.NET Core Middleware';
    } else if (isRepo) {
      entityType = 'Service';
      role = 'repository';
      technology = 'C# Repository (.NET / EF Core)';
    } else if (isService) {
      entityType = 'Service';
      role = 'service';
      technology = 'ASP.NET Core Service (.NET)';
    } else if (t.kind === 'interface') {
      entityType = 'Module';
      role = 'interface';
      technology = 'C# Interface (.NET)';
    } else if (isModel) {
      entityType = 'Module';
      role = t.kind === 'enum' ? 'enum' : t.kind === 'record' ? 'record' : dbSetEntities.has(t.name) ? 'entity' : 'dto';
      technology = dbSetEntities.has(t.name) ? 'EF Core Entity (C#)' : 'C# Data Model / DTO';
    }

    const entId = sanitizeId(t.parentTypeName ? `${t.parentTypeName}-${t.name}` : t.name);
    entityIdByTypeFqcn.set(t.fqcn, entId);

    registerEntity({
      id: entId,
      name: t.parentTypeName ? `${t.parentTypeName}.${t.name}` : t.name,
      type: entityType,
      technology,
      source: 'Detected',
      description: `C# ${t.kind} ${t.fqcn} defined in ${t.filePath}`,
      metadata: {
        filePath: t.filePath,
        language: 'C#',
        namespace: t.namespace,
        fqcn: t.fqcn,
        kind: t.kind,
        role,
        accessibility: t.accessibility,
        isAbstract: t.isAbstract,
        isStatic: t.isStatic,
        genericParams: t.genericParams,
        annotations: t.attributes.map((a) => a.name),
        line: t.startLine,
        endLine: t.endLine,
        lineRange: t.lineRange,
        snippet: t.snippet,
      },
      sourceEvidence: {
        file: t.filePath,
        line: t.startLine,
        lineEnd: t.endLine,
        lineRange: t.lineRange,
        symbol: t.fqcn,
        snippet: t.snippet.split('\n')[0],
        description: `C# ${t.kind} declaration in ${t.filePath}`,
        method: 'C# Balanced-Brace Structural Parser',
        confidence: 'HIGH',
        resolutionStatus: 'RESOLVED_INTERNAL',
        relationshipState: 'CONFIRMED',
      },
    });
  }

  // Host application node when Minimal APIs or middleware pipeline exist in Program.cs / Startup.cs
  let hostAppId: string | null = null;
  if (allMinimalApis.length > 0 || allMiddleware.length > 0 || allDiRegs.length > 0) {
    const progFile =
      allMinimalApis[0]?.filePath ||
      allMiddleware[0]?.filePath ||
      allDiRegs[0]?.filePath ||
      'Program.cs';
    const projMatch = parsedProjects.find((p) => p.isSdkWeb) || parsedProjects[0];
    const appName = projMatch?.projectName ? `${projMatch.projectName} Host` : 'ASP.NET Core Web Host';
    hostAppId = sanitizeId(appName);
    registerEntity({
      id: hostAppId,
      name: appName,
      type: 'Application',
      technology: 'ASP.NET Core (.NET)',
      source: 'Detected',
      description: `ASP.NET Core application bootstrapper and DI host in ${progFile}`,
      metadata: {
        filePath: progFile,
        language: 'C#',
        role: 'application',
        framework: 'ASP.NET Core',
        middlewareSequence: allMiddleware.map((m) => `${m.order}. ${m.name}`),
        line: 1,
      },
      sourceEvidence: {
        file: progFile,
        line: 1,
        lineRange: '1',
        method: 'ASP.NET Core Host Parser',
        confidence: 'HIGH',
        relationshipState: 'CONFIRMED',
      },
    });
  }

  // Resolve symbol helper (respects DI registrations first, then unique concrete match, then ambiguity/unresolved)
  const resolveSymbolTarget = (
    rawTypeName: string,
    sourceFile: string,
    line: number
  ): {
    targetEntityId?: string;
    targetType?: CSharpTypeDecl;
    status: SymbolResolutionStatus;
    state: RelationshipState;
    confidence: EvidenceConfidence;
    reason?: string;
  } => {
    const { baseName } = stripGenericAndNullable(rawTypeName);
    // Built-in framework abstractions handled specially or skipped
    if (
      ['ILogger', 'CancellationToken', 'IServiceProvider', 'IMemoryCache', 'IDistributedCache'].includes(baseName)
    ) {
      return { status: 'RESOLVED_EXTERNAL', state: 'CONFIRMED', confidence: 'HIGH' };
    }

    // Check DI container registration first (interface -> implementation)
    const regs = diImplByService.get(baseName);
    if (regs && regs.length > 0) {
      const concreteImpls = regs.filter((r) => r.implementationType).map((r) => r.implementationType!);
      if (concreteImpls.length === 1) {
        const matchTypes = typesByName.get(concreteImpls[0]) || [];
        if (matchTypes.length > 0) {
          return {
            targetEntityId: entityIdByTypeFqcn.get(matchTypes[0].fqcn),
            targetType: matchTypes[0],
            status: 'RESOLVED_INTERNAL',
            state: 'CONFIRMED',
            confidence: 'HIGH',
          };
        }
      } else if (concreteImpls.length > 1) {
        const firstMatch = typesByName.get(concreteImpls[0])?.[0];
        return {
          targetEntityId: firstMatch ? entityIdByTypeFqcn.get(firstMatch.fqcn) : undefined,
          targetType: firstMatch,
          status: 'AMBIGUOUS',
          state: 'INFERRED',
          confidence: 'MEDIUM',
          reason: `Multiple DI implementations registered for ${baseName}: ${concreteImpls.join(', ')}`,
        };
      }
    }

    // Direct concrete match
    const directCandidates = typesByName.get(baseName) || [];
    const concreteCandidates = directCandidates.filter((c) => c.kind !== 'interface' && !c.isAbstract);
    if (concreteCandidates.length === 1) {
      return {
        targetEntityId: entityIdByTypeFqcn.get(concreteCandidates[0].fqcn),
        targetType: concreteCandidates[0],
        status: 'RESOLVED_INTERNAL',
        state: 'CONFIRMED',
        confidence: 'HIGH',
      };
    }

    // Interface -> implementing class lookup
    if (directCandidates.some((c) => c.kind === 'interface')) {
      const ifaceDecl = directCandidates.find((c) => c.kind === 'interface')!;
      const impls = parsedTypes.filter(
        (c) =>
          c.kind !== 'interface' &&
          c.implementedInterfaces.some((ii) => stripGenericAndNullable(ii).baseName === baseName)
      );
      if (impls.length === 1) {
        // Not registered explicitly in parsed DI container -> inferred single internal impl
        return {
          targetEntityId: entityIdByTypeFqcn.get(impls[0].fqcn),
          targetType: impls[0],
          status: 'RESOLVED_INTERNAL',
          state: 'INFERRED',
          confidence: 'MEDIUM',
          reason: `Resolved single internal implementation ${impls[0].name} for ${baseName} without explicit Program.cs DI binding`,
        };
      }
      if (impls.length > 1) {
        unresolvedSymbols.push({
          symbol: baseName,
          sourceFile,
          reason: `Ambiguous unkeyed interface ${baseName} implemented by ${impls.map((x) => x.name).join(', ')}`,
        });
        return {
          targetEntityId: entityIdByTypeFqcn.get(ifaceDecl.fqcn),
          targetType: ifaceDecl,
          status: 'AMBIGUOUS',
          state: 'INFERRED',
          confidence: 'MEDIUM',
          reason: `Multiple implementations found for ${baseName}`,
        };
      }
      return {
        targetEntityId: entityIdByTypeFqcn.get(ifaceDecl.fqcn),
        targetType: ifaceDecl,
        status: 'UNRESOLVED',
        state: 'UNRESOLVED',
        confidence: 'LOW',
        reason: `Interface ${baseName} has no concrete implementation or DI registration in analyzed files (line ${line})`,
      };
    }

    return {
      status: 'UNRESOLVED',
      state: 'UNRESOLVED',
      confidence: 'LOW',
      reason: `Unresolved symbol "${baseName}" referenced at line ${line}`,
    };
  };

  // Detect database provider from DbContext/DI registrations
  const dbProviderFromDi = allDiRegs.find((r) => r.lifetime === 'DbContext' && r.dbProvider)?.dbProvider;
  const ensureDatabaseForDbContext = (dbCtxDecl: CSharpTypeDecl): string => {
    const providerLabel = dbProviderFromDi || 'Relational Database (EF Core)';
    const dbId = sanitizeId(`db-${dbCtxDecl.name}-${providerLabel}`);
    registerEntity({
      id: dbId,
      name: dbProviderFromDi ? `${dbProviderFromDi} (${dbCtxDecl.name})` : `EF Core Database (${dbCtxDecl.name})`,
      type: 'Database',
      technology: providerLabel,
      source: 'Detected',
      description: dbProviderFromDi
        ? `${dbProviderFromDi} datastore configured for ${dbCtxDecl.name}`
        : `Entity Framework Core datastore backed by ${dbCtxDecl.name} (exact SQL engine unspecified in analyzed sources)`,
      metadata: {
        role: 'database',
        framework: 'Entity Framework Core',
        filePath: dbCtxDecl.filePath,
        line: dbCtxDecl.startLine,
      },
      sourceEvidence: {
        file: dbCtxDecl.filePath,
        line: dbCtxDecl.startLine,
        lineRange: `${dbCtxDecl.startLine}`,
        method: 'EF Core DbContext Extractor',
        confidence: dbProviderFromDi ? 'HIGH' : 'MEDIUM',
        relationshipState: dbProviderFromDi ? 'CONFIRMED' : 'INFERRED',
      },
    });
    return dbId;
  };

  // STEP 4: Connect DI Registrations, Middleware & Minimal APIs
  for (const reg of allDiRegs) {
    if (reg.lifetime === 'HttpClient' && reg.baseAddressLiteral && hostAppId) {
      const extId = sanitizeId(`ext-${reg.namedClient || reg.serviceType}`);
      registerEntity({
        id: extId,
        name: reg.namedClient || reg.serviceType,
        type: 'External System',
        technology: `HTTP / ${reg.baseAddressLiteral}`,
        source: 'Detected',
        description: `Typed/Named HttpClient endpoint ${reg.baseAddressLiteral}`,
        metadata: { filePath: reg.filePath, line: reg.line, baseAddress: reg.baseAddressLiteral },
      });
      if (reg.implementationType) {
        const implDecl = typesByName.get(reg.implementationType)?.[0];
        if (implDecl) {
          const srcId = entityIdByTypeFqcn.get(implDecl.fqcn)!;
          registerRel(srcId, extId, 'CONNECTS_TO', 'HTTP Client (IHttpClientFactory)', reg.filePath, reg.snippet, reg.line, 'ASP.NET Core HttpClient DI Extractor', 'HIGH', 'RESOLVED_INTERNAL', reg.line, `${reg.line}`, undefined, 'CONFIRMED');
        }
      }
    }

    if (hostAppId && reg.implementationType) {
      const implDecl = typesByName.get(reg.implementationType)?.[0];
      const implId = implDecl ? entityIdByTypeFqcn.get(implDecl.fqcn) : undefined;
      if (implId) {
        registerRel(
          hostAppId,
          implId,
          'USES',
          `ASP.NET Core DI (${reg.lifetime})`,
          reg.filePath,
          reg.snippet,
          reg.line,
          'ASP.NET Core DI Container Parser',
          'HIGH',
          'RESOLVED_INTERNAL',
          reg.line,
          `${reg.line}`,
          undefined,
          'CONFIRMED',
          reg.serviceType
        );
      }
    }

    if (reg.resolutionStatus === 'UNRESOLVED') {
      unresolvedSymbols.push({
        symbol: reg.serviceType,
        sourceFile: reg.filePath,
        reason: `Unresolved DI registration in ${reg.filePath}:${reg.line}`,
      });
    }
  }

  // Middleware relationships
  if (hostAppId) {
    for (const mw of allMiddleware) {
      if (mw.customType) {
        const mwDecl = typesByName.get(mw.customType)?.[0];
        if (mwDecl) {
          const mwId = entityIdByTypeFqcn.get(mwDecl.fqcn)!;
          registerRel(
            hostAppId,
            mwId,
            'USES',
            `ASP.NET Core Middleware (#${mw.order})`,
            mw.filePath,
            mw.snippet,
            mw.line,
            'ASP.NET Core Middleware Pipeline Extractor',
            'HIGH',
            'RESOLVED_INTERNAL',
            mw.line,
            `${mw.line}`,
            undefined,
            'CONFIRMED',
            mw.customType
          );
        }
      }
    }
  }

  // Minimal API Endpoints + Execution Hints
  for (const mapEp of allMinimalApis) {
    const canApi = canonicalApiEndpointId(mapEp.httpMethod, mapEp.route);
    registerEntity({
      id: canApi.id,
      name: `${canApi.method} ${canApi.route}`,
      type: 'API',
      technology: 'ASP.NET Core Minimal API',
      source: 'Detected',
      description: `Minimal API endpoint ${canApi.method} ${canApi.route} in ${mapEp.filePath}`,
      metadata: {
        httpMethod: canApi.method,
        endpoint: canApi.route,
        filePath: mapEp.filePath,
        line: mapEp.startLine,
        endLine: mapEp.endLine,
        handlerSymbol: mapEp.handlerSymbol,
      },
      sourceEvidence: {
        file: mapEp.filePath,
        line: mapEp.startLine,
        lineEnd: mapEp.endLine,
        lineRange: `${mapEp.startLine}–${mapEp.endLine}`,
        method: 'ASP.NET Core Minimal API Extractor',
        confidence: 'HIGH',
        relationshipState: 'CONFIRMED',
      },
    });

    if (hostAppId) {
      registerRel(
        hostAppId,
        canApi.id,
        'EXPOSES',
        'ASP.NET Core Minimal API',
        mapEp.filePath,
        mapEp.snippet,
        mapEp.startLine,
        'ASP.NET Core Minimal API Extractor',
        'HIGH',
        'RESOLVED_INTERNAL',
        mapEp.endLine,
        `${mapEp.startLine}–${mapEp.endLine}`,
        undefined,
        'CONFIRMED',
        mapEp.route
      );
    }

    const hintCalls: ExecutionMethodCallHint[] = [];
    for (const inj of mapEp.injectedServices) {
      const res = resolveSymbolTarget(inj, mapEp.filePath, mapEp.startLine);
      if (res.targetEntityId && hostAppId) {
        registerRel(
          hostAppId,
          res.targetEntityId,
          'CALLS',
          'ASP.NET Core Minimal API Handler',
          mapEp.filePath,
          mapEp.snippet,
          mapEp.startLine,
          'ASP.NET Core Minimal API Extractor',
          res.confidence,
          res.status,
          mapEp.endLine,
          `${mapEp.startLine}–${mapEp.endLine}`,
          res.reason,
          res.state,
          inj
        );
        hintCalls.push({
          line: mapEp.startLine,
          snippet: mapEp.snippet.split('\n')[0],
          kind: 'COMPONENT_CALL',
          sourceSymbol: `${canApi.method} ${canApi.route}`,
          targetEntityId: res.targetEntityId,
          targetSymbol: res.targetType?.name || inj,
          confidence: res.confidence,
          resolutionStatus: res.status,
          relationshipState: res.state,
          unresolvedReason: res.reason,
        });
      }
    }

    // Also link method-group handlers `HandlerClass.Method`
    if (mapEp.handlerSymbol && mapEp.handlerSymbol.includes('.') && hostAppId) {
      const clsName = mapEp.handlerSymbol.split('.')[0];
      const methName = mapEp.handlerSymbol.split('.').slice(1).join('.');
      const targetCls = typesByName.get(clsName)?.[0];
      if (targetCls) {
        const tgtId = entityIdByTypeFqcn.get(targetCls.fqcn)!;
        registerRel(
          hostAppId,
          tgtId,
          'CALLS',
          'Minimal API Method Group',
          mapEp.filePath,
          mapEp.snippet,
          mapEp.startLine,
          'ASP.NET Core Minimal API Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          mapEp.endLine,
          `${mapEp.startLine}–${mapEp.endLine}`,
          undefined,
          'CONFIRMED',
          mapEp.handlerSymbol
        );
        hintCalls.push({
          line: mapEp.startLine,
          snippet: mapEp.snippet.split('\n')[0],
          kind: 'COMPONENT_CALL',
          sourceSymbol: `${canApi.method} ${canApi.route}`,
          targetEntityId: tgtId,
          targetSymbol: methName,
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
          relationshipState: 'CONFIRMED',
        });
      }
    }

    const cf = extractBraceBodyControlFlow(mapEp.rawBody, mapEp.startLine);
    executionHints.push({
      entityId: hostAppId || canApi.id,
      symbol: mapEp.handlerSymbol || `${canApi.method}_${canApi.route}`,
      language: 'C#',
      filePath: mapEp.filePath,
      startLine: mapEp.startLine,
      endLine: mapEp.endLine,
      lineRange: `${mapEp.startLine}–${mapEp.endLine}`,
      httpMethod: canApi.method,
      route: canApi.route,
      exposedApiId: canApi.id,
      isAsyncMethod: /\basync\b|\bawait\b/.test(mapEp.rawBody),
      calls: hintCalls,
      branches: cf.branches,
      returns: cf.returns,
    });
  }

  // STEP 5: Type-level relationships (Inheritance, Implements, Composition, DI, EF Core, HttpClient, Messaging, Execution Hints)
  for (const t of parsedTypes) {
    const sourceEntityId = entityIdByTypeFqcn.get(t.fqcn)!;
    const isCtrl = isControllerType(t);
    const isDbCtx = isDbContextType(t);
    const ctrlRouteAttr = t.attributes.find((a) => a.name === 'Route');
    const ctrlRouteTemplate = ctrlRouteAttr ? extractStringLiteral(ctrlRouteAttr.rawArgs) ?? undefined : undefined;

    // 5A. Inheritance (`EXTENDS`) & Interface Implementation (`IMPLEMENTS`)
    if (t.baseClass) {
      const res = resolveSymbolTarget(t.baseClass, t.filePath, t.startLine);
      if (res.targetEntityId) {
        registerRel(
          sourceEntityId,
          res.targetEntityId,
          'EXTENDS',
          'C# Inheritance',
          t.filePath,
          t.snippet.split('\n')[0],
          t.startLine,
          'C# Inheritance Analyzer',
          'HIGH',
          'RESOLVED_INTERNAL',
          t.startLine,
          `${t.startLine}`,
          undefined,
          'CONFIRMED',
          t.baseClass
        );
      }
    }

    for (const iface of t.implementedInterfaces) {
      const ifaceParsed = stripGenericAndNullable(iface);
      const ifaceDecl = typesByName.get(ifaceParsed.baseName)?.[0];
      if (ifaceDecl) {
        registerRel(
          sourceEntityId,
          entityIdByTypeFqcn.get(ifaceDecl.fqcn)!,
          'IMPLEMENTS',
          'C# Interface Implementation',
          t.filePath,
          t.snippet.split('\n')[0],
          t.startLine,
          'C# Interface Analyzer',
          'HIGH',
          'RESOLVED_INTERNAL',
          t.startLine,
          `${t.startLine}`,
          undefined,
          'CONFIRMED',
          iface
        );
      }

      // Messaging Consumer detection: IConsumer<TMessage>, INotificationHandler<TMessage>, IRequestHandler<TReq, TRes>
      if (
        (ifaceParsed.baseName === 'IConsumer' ||
          ifaceParsed.baseName === 'INotificationHandler' ||
          ifaceParsed.baseName === 'IRequestHandler') &&
        ifaceParsed.genericArgs.length > 0
      ) {
        const msgName = stripGenericAndNullable(ifaceParsed.genericArgs[0]).baseName;
        const topicId = sanitizeId(`topic-${msgName}`);
        const fw = ifaceParsed.baseName === 'IConsumer' ? 'MassTransit Event Bus' : 'MediatR In-Process Bus';
        registerEntity({
          id: topicId,
          name: `${msgName} Channel`,
          type: 'Service',
          technology: fw,
          source: 'Detected',
          description: `Message/Event channel "${msgName}" consumed by ${t.name}`,
          metadata: { role: 'queue', framework: fw, messageType: msgName, filePath: t.filePath },
        });
        registerRel(
          topicId,
          sourceEntityId,
          'SUBSCRIBES',
          fw,
          t.filePath,
          t.snippet.split('\n')[0],
          t.startLine,
          'C# Messaging Consumer Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          t.startLine,
          `${t.startLine}`,
          undefined,
          'CONFIRMED',
          msgName
        );
      }
    }

    // Map local variable / field names -> injected type names for method call resolution
    const localSymbolToType = new Map<string, string>();
    let hasConfigDependency = false;
    const configOptionsTypes: string[] = [];

    // 5B. Constructor Dependency Injection & Fields/Properties
    for (const ctor of t.constructors) {
      for (const param of ctor.parameters) {
        localSymbolToType.set(param.name, param.typeName);
        if (['IConfiguration'].includes(param.typeName)) {
          hasConfigDependency = true;
          continue;
        }
        if (['IOptions', 'IOptionsSnapshot', 'IOptionsMonitor'].includes(param.typeName)) {
          hasConfigDependency = true;
          const inner = stripGenericAndNullable(param.rawType).genericArgs[0];
          if (inner) configOptionsTypes.push(stripGenericAndNullable(inner).baseName);
          continue;
        }
        const res = resolveSymbolTarget(param.rawType, t.filePath, ctor.startLine);
        if (res.targetEntityId && res.targetEntityId !== sourceEntityId) {
          registerRel(
            sourceEntityId,
            res.targetEntityId,
            'USES',
            'ASP.NET Core Constructor DI',
            t.filePath,
            ctor.snippet,
            ctor.startLine,
            'C# Constructor Injection Analyzer',
            res.confidence,
            res.status,
            ctor.endLine,
            ctor.lineRange,
            res.reason,
            res.state,
            param.rawType
          );
        }
        if (res.status === 'UNRESOLVED' && !['IHttpClientFactory', 'HttpClient', 'RequestDelegate'].includes(param.typeName)) {
          unresolvedSymbols.push({
            symbol: param.rawType,
            sourceFile: t.filePath,
            reason: res.reason || 'Unresolved constructor dependency',
          });
        }
      }
    }

    for (const fp of t.fieldsAndProps) {
      localSymbolToType.set(fp.name, fp.typeName);
      if (fp.typeName === 'IConfiguration') {
        hasConfigDependency = true;
        continue;
      }
      if (fp.isDbSet && fp.dbSetEntityType) {
        const dbId = ensureDatabaseForDbContext(t);
        registerRel(
          sourceEntityId,
          dbId,
          'QUERIES',
          'Entity Framework Core DbContext',
          t.filePath,
          fp.snippet,
          fp.line,
          'EF Core DbContext Extractor',
          dbProviderFromDi ? 'HIGH' : 'MEDIUM',
          'RESOLVED_INTERNAL',
          fp.line,
          `${fp.line}`,
          undefined,
          dbProviderFromDi ? 'CONFIRMED' : 'INFERRED',
          fp.dbSetEntityType
        );
        const entityMatch = typesByName.get(fp.dbSetEntityType)?.[0];
        if (entityMatch) {
          registerRel(
            sourceEntityId,
            entityIdByTypeFqcn.get(entityMatch.fqcn)!,
            'USES',
            'EF Core DbSet<T>',
            t.filePath,
            fp.snippet,
            fp.line,
            'EF Core DbSet Extractor',
            'HIGH',
            'RESOLVED_INTERNAL',
            fp.line,
            `${fp.line}`,
            undefined,
            'CONFIRMED',
            fp.dbSetEntityType
          );
        }
        continue;
      }

      // Property injection or field composition
      const hasInjectAttr = fp.attributes.some((a) => ['Inject', 'FromServices'].includes(a.name));
      const res = resolveSymbolTarget(fp.rawType, t.filePath, fp.line);
      if (res.targetEntityId && res.targetEntityId !== sourceEntityId) {
        registerRel(
          sourceEntityId,
          res.targetEntityId,
          hasInjectAttr ? 'USES' : 'REFERENCES_TYPE',
          hasInjectAttr ? 'C# Property Injection' : 'C# Field / Property Reference',
          t.filePath,
          fp.snippet,
          fp.line,
          'C# Field & Property Analyzer',
          res.confidence,
          res.status,
          fp.line,
          `${fp.line}`,
          res.reason,
          res.state,
          fp.rawType
        );
      }
    }

    if (hasConfigDependency) {
      for (const optName of configOptionsTypes) {
        const optType = typesByName.get(optName)?.[0];
        if (optType) {
          registerRel(
            sourceEntityId,
            entityIdByTypeFqcn.get(optType.fqcn)!,
            'USES',
            'ASP.NET Core IOptions<T> Configuration',
            t.filePath,
            `IOptions<${optName}>`,
            t.startLine,
            'ASP.NET Core Options Pattern Extractor',
            'HIGH',
            'RESOLVED_INTERNAL',
            t.startLine,
            `${t.startLine}`,
            undefined,
            'CONFIRMED',
            optName
          );
        }
      }
    }

    // 5C. Method bodies: endpoints, calls, EF Core Fluent API/LINQ, HttpClient, Messaging, Execution Hints
    const listenerTopicsForType: string[] = t.implementedInterfaces
      .filter((i) => /IConsumer<|INotificationHandler<|IRequestHandler</.test(i))
      .map((i) => stripGenericAndNullable(i).genericArgs[0])
      .filter(Boolean)
      .map((x) => stripGenericAndNullable(x).baseName);

    for (const meth of t.methods) {
      const methLocalMap = new Map<string, string>(localSymbolToType);
      for (const p of meth.parameters) {
        methLocalMap.set(p.name, p.typeName);
      }

      // Track local `this.<field>` aliases initialized inside constructors (`_svc = svc;`)
      for (const ctor of t.constructors) {
        const assignMatches = ctor.bodyText.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([A-Za-z_][A-Za-z0-9_]*)\b/g);
        for (const am of assignMatches) {
          const pType = ctor.parameters.find((p) => p.name === am[2])?.typeName;
          if (pType) methLocalMap.set(am[1], pType);
        }
      }

      const httpInfo = isCtrl ? extractHttpAttributeInfo(meth.attributes) : null;
      let exposedApiId: string | undefined;
      let composedRoute: string | undefined;

      if (isCtrl && httpInfo) {
        composedRoute = composeAspNetRoute(ctrlRouteTemplate, httpInfo.routeTemplate, t.name, meth.name);
        const can = canonicalApiEndpointId(httpInfo.httpMethod, composedRoute);
        exposedApiId = can.id;

        registerEntity({
          id: can.id,
          name: `${can.method} ${can.route}`,
          type: 'API',
          technology: 'ASP.NET Core Web API',
          source: 'Detected',
          description: `ASP.NET Core endpoint ${can.method} ${can.route} (${t.name}.${meth.name})`,
          metadata: {
            httpMethod: can.method,
            endpoint: can.route,
            controller: t.name,
            handlerMethod: meth.name,
            filePath: t.filePath,
            line: httpInfo.line,
          },
          sourceEvidence: {
            file: t.filePath,
            line: httpInfo.line,
            lineEnd: meth.endLine,
            lineRange: `${httpInfo.line}–${meth.endLine}`,
            symbol: `${t.name}.${meth.name}`,
            snippet: meth.snippet.split('\n').slice(0, 4).join('\n'),
            description: `ASP.NET Core [Http${httpInfo.httpMethod}] route "${can.route}"`,
            method: 'ASP.NET Core Controller Route Extractor',
            confidence: 'HIGH',
            relationshipState: 'CONFIRMED',
          },
        });

        registerRel(
          sourceEntityId,
          can.id,
          'EXPOSES',
          'ASP.NET Core Web API',
          t.filePath,
          meth.snippet.split('\n').slice(0, 4).join('\n'),
          httpInfo.line,
          'ASP.NET Core Controller Route Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          meth.endLine,
          `${httpInfo.line}–${meth.endLine}`,
          undefined,
          'CONFIRMED',
          can.route
        );
      }

      const hintCalls: ExecutionMethodCallHint[] = [];

      // Inspect call sites strictly in source line order
      for (const cs of meth.calls) {
        if (cs.category === 'http_client') {
          const literalUrl = extractStringLiteral(cs.rawArgs);
          if (literalUrl && /^https?:\/\//i.test(literalUrl)) {
            let hostLabel = literalUrl;
            try {
              hostLabel = new URL(literalUrl).hostname;
            } catch {
              hostLabel = literalUrl;
            }
            const extId = sanitizeId(`ext-${hostLabel}`);
            registerEntity({
              id: extId,
              name: hostLabel,
              type: 'External System',
              technology: 'External HTTP Service',
              source: 'Detected',
              description: `External HTTP API called via C# HttpClient at ${t.filePath}:${cs.line}`,
              metadata: { url: literalUrl, filePath: t.filePath, line: cs.line },
            });
            registerRel(
              sourceEntityId,
              extId,
              'CONNECTS_TO',
              'HTTP/REST (HttpClient)',
              t.filePath,
              cs.snippet,
              cs.line,
              'C# HttpClient Call Extractor',
              'HIGH',
              'RESOLVED_EXTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              'CONFIRMED',
              literalUrl
            );
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'EXTERNAL_API',
              sourceSymbol: meth.name,
              targetEntityId: extId,
              targetSymbol: literalUrl,
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_EXTERNAL',
              relationshipState: 'CONFIRMED',
            });
          } else {
            // Unresolved dynamic URL
            const dynId = sanitizeId(`ext-dynamic-http-${t.name}`);
            registerEntity({
              id: dynId,
              name: `Dynamic HTTP Endpoint (${t.name})`,
              type: 'External System',
              technology: 'HttpClient (Dynamic URL)',
              source: 'Detected',
              description: `Unresolved dynamic HTTP URL expression in ${t.name}.${meth.name}`,
              metadata: { filePath: t.filePath, line: cs.line },
            });
            const reason = `Dynamic C# HttpClient URL "${cs.rawArgs.slice(0, 60)}" cannot be resolved statically`;
            registerRel(
              sourceEntityId,
              dynId,
              'CONNECTS_TO',
              'HTTP/REST (Dynamic URL)',
              t.filePath,
              cs.snippet,
              cs.line,
              'C# HttpClient Call Extractor',
              'LOW',
              'UNRESOLVED',
              cs.line,
              `${cs.line}`,
              reason,
              'UNRESOLVED'
            );
            unresolvedSymbols.push({
              symbol: cs.rawArgs || cs.methodName,
              sourceFile: t.filePath,
              reason,
            });
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'UNRESOLVED',
              sourceSymbol: meth.name,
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

        if (cs.category === 'messaging_publish' || cs.category === 'messaging_send') {
          let topicName = cs.genericArgs ? stripGenericAndNullable(cs.genericArgs).baseName : '';
          if (!topicName) {
            const newEvtM = cs.rawArgs.match(/\bnew\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
            const litTopic = extractStringLiteral(cs.rawArgs);
            topicName = newEvtM?.[1] || litTopic || '';
          }
          if (topicName) {
            const topicId = sanitizeId(`topic-${topicName}`);
            const fw = cs.category === 'messaging_send' ? 'MediatR / Send Bus' : 'Async Event Bus (.NET)';
            registerEntity({
              id: topicId,
              name: `${topicName} Channel`,
              type: 'Service',
              technology: fw,
              source: 'Detected',
              description: `Message/Event "${topicName}" published by ${t.name}.${meth.name}`,
              metadata: { role: 'queue', framework: fw, messageType: topicName, filePath: t.filePath },
            });
            registerRel(
              sourceEntityId,
              topicId,
              'PUBLISHES',
              fw,
              t.filePath,
              cs.snippet,
              cs.line,
              'C# Messaging Publisher Extractor',
              'HIGH',
              'RESOLVED_INTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              'CONFIRMED',
              topicName
            );
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'EVENT_PUBLISH',
              sourceSymbol: meth.name,
              targetEntityId: topicId,
              targetSymbol: topicName,
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_INTERNAL',
              relationshipState: 'CONFIRMED',
            });
          } else {
            const dynQueueId = sanitizeId(`topic-unresolved-${t.name}`);
            registerEntity({
              id: dynQueueId,
              name: `Unresolved Message Channel (${t.name})`,
              type: 'Service',
              technology: '.NET Messaging (Dynamic)',
              source: 'Detected',
              description: `Dynamic queue/topic target in ${t.name}.${meth.name}`,
              metadata: { role: 'queue', filePath: t.filePath },
            });
            const reason = `Dynamic queue/topic argument "${cs.rawArgs.slice(0, 60)}" cannot be resolved statically`;
            registerRel(
              sourceEntityId,
              dynQueueId,
              'PUBLISHES',
              '.NET Messaging (Unresolved)',
              t.filePath,
              cs.snippet,
              cs.line,
              'C# Messaging Publisher Extractor',
              'LOW',
              'UNRESOLVED',
              cs.line,
              `${cs.line}`,
              reason,
              'UNRESOLVED'
            );
          }
          continue;
        }

        // EF Core LINQ / SaveChanges on injected DbContext or repository
        if (cs.category === 'ef_save' || cs.category === 'ef_query') {
          const recvType = cs.receiver ? methLocalMap.get(cs.receiver) : undefined;
          const recvDecl = recvType ? typesByName.get(recvType)?.[0] : undefined;
          if (recvDecl && isDbContextType(recvDecl)) {
            const dbCtxId = entityIdByTypeFqcn.get(recvDecl.fqcn)!;
            const dbId = ensureDatabaseForDbContext(recvDecl);
            registerRel(
              sourceEntityId,
              dbCtxId,
              'USES',
              'Entity Framework Core DbContext',
              t.filePath,
              cs.snippet,
              cs.line,
              'EF Core LINQ / SaveChanges Extractor',
              'HIGH',
              'RESOLVED_INTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              'CONFIRMED',
              cs.methodName
            );
            registerRel(
              dbCtxId,
              dbId,
              'QUERIES',
              'Entity Framework Core',
              t.filePath,
              cs.snippet,
              cs.line,
              'EF Core LINQ / SaveChanges Extractor',
              dbProviderFromDi ? 'HIGH' : 'MEDIUM',
              'RESOLVED_INTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              dbProviderFromDi ? 'CONFIRMED' : 'INFERRED',
              cs.methodName
            );
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'DATABASE_QUERY',
              sourceSymbol: meth.name,
              targetEntityId: dbCtxId,
              targetSymbol: cs.methodName,
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_INTERNAL',
              relationshipState: 'CONFIRMED',
            });
          } else if (isDbCtx) {
            const dbId = ensureDatabaseForDbContext(t);
            registerRel(
              sourceEntityId,
              dbId,
              'QUERIES',
              'Entity Framework Core',
              t.filePath,
              cs.snippet,
              cs.line,
              'EF Core DbContext Extractor',
              dbProviderFromDi ? 'HIGH' : 'MEDIUM',
              'RESOLVED_INTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              dbProviderFromDi ? 'CONFIRMED' : 'INFERRED',
              cs.methodName
            );
          }
          continue;
        }

        // EF Core OnModelCreating Fluent API entity-entity relationships
        if (cs.category === 'fluent_api' && meth.name === 'OnModelCreating') {
          const fluentEntMatch = meth.bodyText.match(/Entity\s*<\s*([A-Za-z_][A-Za-z0-9_]*)\s*>/);
          const ownerEntityDecl = fluentEntMatch ? typesByName.get(fluentEntMatch[1])?.[0] : undefined;
          const targetPropName = cs.rawArgs.match(/=>\s*[A-Za-z_][A-Za-z0-9_]*\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)/)?.[1];
          let targetDecl: CSharpTypeDecl | undefined;
          if (ownerEntityDecl && targetPropName) {
            const ownerProp = ownerEntityDecl.fieldsAndProps.find((fp) => fp.name === targetPropName);
            if (ownerProp) {
              const pInfo = stripGenericAndNullable(ownerProp.rawType);
              const candidateType = pInfo.genericArgs.length > 0 ? stripGenericAndNullable(pInfo.genericArgs[0]).baseName : pInfo.baseName;
              targetDecl = typesByName.get(candidateType)?.[0];
            }
            if (!targetDecl) {
              targetDecl = typesByName.get(targetPropName.replace(/s$/, ''))?.[0] || typesByName.get(targetPropName)?.[0];
            }
          }
          if (ownerEntityDecl && targetDecl && ownerEntityDecl.fqcn !== targetDecl.fqcn) {
            registerRel(
              entityIdByTypeFqcn.get(ownerEntityDecl.fqcn)!,
              entityIdByTypeFqcn.get(targetDecl.fqcn)!,
              'REFERENCES_TYPE',
              `EF Core Fluent API (${cs.methodName})`,
              t.filePath,
              cs.snippet,
              cs.line,
              'EF Core Fluent API Analyzer',
              'HIGH',
              'RESOLVED_INTERNAL',
              cs.line,
              `${cs.line}`,
              undefined,
              'CONFIRMED',
              cs.methodName
            );
          }
          continue;
        }

        // Standard method calls across services/repositories/helpers
        if (!cs.receiver) {
          if (t.methods.some((other) => other.name === cs.methodName)) {
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: 'INTERNAL_METHOD',
              sourceSymbol: meth.name,
              targetEntityId: sourceEntityId,
              targetSymbol: cs.methodName,
              confidence: 'HIGH',
              resolutionStatus: 'RESOLVED_INTERNAL',
              relationshipState: 'CONFIRMED',
            });
          }
          continue;
        }

        const recvTypeName = methLocalMap.get(cs.receiver);
        if (recvTypeName) {
          const res = resolveSymbolTarget(recvTypeName, t.filePath, cs.line);
          if (res.targetEntityId && res.targetEntityId !== sourceEntityId) {
            registerRel(
              sourceEntityId,
              res.targetEntityId,
              'CALLS',
              cs.isAwaited ? 'C# Async Method Call (await)' : 'C# Method Invocation',
              t.filePath,
              cs.snippet,
              cs.line,
              'C# Method Call Analyzer',
              res.confidence,
              res.status,
              cs.line,
              `${cs.line}`,
              res.reason,
              res.state,
              `${res.targetType?.name || recvTypeName}.${cs.methodName}`
            );
            hintCalls.push({
              line: cs.line,
              snippet: cs.snippet,
              kind: res.targetType && isDbContextType(res.targetType) ? 'DATABASE_QUERY' : 'COMPONENT_CALL',
              sourceSymbol: meth.name,
              targetEntityId: res.targetEntityId,
              targetSymbol: cs.methodName,
              confidence: res.confidence,
              resolutionStatus: res.status,
              relationshipState: res.state,
              unresolvedReason: res.reason,
            });
          }
        }
      }

      const cf = extractBraceBodyControlFlow(meth.rawBodyText, meth.startLine, meth.returnType);
      executionHints.push({
        entityId: sourceEntityId,
        symbol: meth.name,
        language: 'C#',
        filePath: t.filePath,
        startLine: meth.startLine,
        endLine: meth.endLine,
        lineRange: meth.lineRange,
        returnType: meth.returnType,
        httpMethod: httpInfo?.httpMethod,
        route: composedRoute,
        exposedApiId,
        isAsyncMethod: meth.isAsync || /\bTask\b/.test(meth.returnType),
        listenerTopics: listenerTopicsForType.length > 0 ? listenerTopicsForType : undefined,
        calls: hintCalls,
        branches: cf.branches,
        returns: cf.returns,
      });
    }
  }

  return {
    entities,
    relationships,
    externalDependencies,
    unresolvedSymbols,
    parsedProjects,
    parsedSolutions,
    parsedTypes,
    diRegistrations: allDiRegs,
    middlewarePipeline: allMiddleware,
    minimalApis: allMinimalApis,
    executionHints,
    limitations,
  };
}
