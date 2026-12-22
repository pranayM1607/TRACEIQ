import type {
  ArchitectureEntity,
  ArchitectureRelationship,
  RelationshipType,
  SourceEvidence,
  EvidenceConfidence,
  SymbolResolutionStatus,
  RelationshipState,
  ExternalDependencyItem,
  ExecutionFlowMethodHint,
  ExecutionMethodCallHint,
} from '../types/architecture';
import {
  sanitizeId,
  canonicalApiEndpointId,
  appendEntityEvidence,
} from './entityIdentity';
import { ensureEntityClassification } from './componentClassifier';
import { extractBraceBodyControlFlow } from './executionFlowEngine';

// ============================================================================
// 1. MAVEN POM DATA STRUCTURES & INTERFACES
// ============================================================================

export interface MavenCoordinates {
  groupId: string;
  artifactId: string;
  version: string;
  packaging?: string;
}

export interface MavenParent {
  groupId: string;
  artifactId: string;
  version: string;
  relativePath?: string;
}

export interface MavenDependencyDecl {
  groupId: string;
  artifactId: string;
  version?: string;
  rawVersion?: string;
  scope?: 'compile' | 'provided' | 'runtime' | 'test' | 'system' | 'import' | string;
  optional?: boolean;
  isUnresolvedProperty?: boolean;
  unresolvedExpression?: string;
  line?: number;
  snippet?: string;
}

export interface ParsedPom {
  filePath: string;
  coordinates: MavenCoordinates;
  parent?: MavenParent;
  modules: string[];
  modulePaths: string[];
  properties: Record<string, string>;
  dependencies: MavenDependencyDecl[];
  dependencyManagement: MavenDependencyDecl[];
  javaVersion?: string;
  buildPlugins: string[];
  unresolvedProperties: string[];
  isMalformed?: boolean;
  malformedReason?: string;
  lineCount?: number;
}

// ============================================================================
// 2. JAVA SOURCE AST & DECLARATION DATA STRUCTURES
// ============================================================================

export interface JavaImportDecl {
  statement: string;
  importedSymbol: string;
  isWildcard: boolean;
  isStatic: boolean;
  line: number;
}

export interface JavaAnnotationDecl {
  name: string;
  raw: string;
  line: number;
}

export interface JavaFieldDecl {
  name: string;
  type: string;
  rawType?: string;
  line: number;
  snippet: string;
  annotations: string[];
  rawAnnotations?: JavaAnnotationDecl[];
  isStatic?: boolean;
  isFinal?: boolean;
}

export interface JavaMethodCallSite {
  targetVar?: string;
  methodName: string;
  line: number;
  snippet: string;
  isConstructor?: boolean;
  constructedType?: string;
  argCount?: number;
  rawArgs?: string;
  argExpressions?: string[];
  isUnqualified?: boolean;
}

export interface JavaMethodParam {
  name: string;
  type: string;
  rawType?: string;
  isVarargs?: boolean;
}

export interface JavaLocalVarDecl {
  name: string;
  type: string;
  line: number;
}

export interface JavaMethodDecl {
  name: string;
  returnType: string;
  parameters: JavaMethodParam[];
  startLine: number;
  endLine: number;
  lineRange: string;
  snippet: string;
  annotations: string[];
  rawAnnotations?: JavaAnnotationDecl[];
  callSites: JavaMethodCallSite[];
  isConstructor?: boolean;
  localVariables?: JavaLocalVarDecl[];
}

export interface JavaTypeReference {
  typeName: string;
  context: 'generic' | 'return_type' | 'parameter' | 'annotation';
  line: number;
  snippet: string;
}

export interface ParsedJavaClass {
  filePath: string;
  packageName: string;
  simpleName: string;
  fullyQualifiedName: string;
  kind: 'class' | 'interface' | 'enum' | 'record' | 'annotation';
  modifiers: string[];
  superClass?: string;
  interfaces: string[];
  annotations: string[];
  rawAnnotations?: JavaAnnotationDecl[];
  stringConstants?: Record<string, string>;
  imports: JavaImportDecl[];
  fields: JavaFieldDecl[];
  methods: JavaMethodDecl[];
  typeReferences?: JavaTypeReference[];
  startLine: number;
  endLine: number;
  lineRange: string;
  snippet: string;
}

// ============================================================================
// 3. MAVEN POM PARSER
// ============================================================================

/**
 * Strips XML comments <!-- ... --> while preserving line count/indices.
 */
function stripXmlComments(xml: string): string {
  return xml.replace(/<!--[\s\S]*?-->/g, (match) => {
    const lines = match.split('\n');
    return lines.map(() => '').join('\n');
  });
}

/**
 * Extracts inner text of an XML tag, or null if not found.
 */
function extractTagValue(xml: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = xml.match(regex);
  return m ? m[1].trim() : null;
}

/**
 * Recursively resolves property expressions like ${project.version} or ${spring.version}
 * with circular reference protection to prevent RangeError / call stack overflow.
 */
function resolveExpression(
  expr: string,
  props: Record<string, string>,
  unresolved: string[],
  visitedKeys: Set<string> = new Set()
): string {
  if (!expr || !expr.includes('${')) return expr;

  return expr.replace(/\$\{([^}]+)\}/g, (fullMatch, propKey) => {
    const cleanKey = propKey.trim();
    if (visitedKeys.has(cleanKey)) {
      if (!unresolved.includes(cleanKey)) {
        unresolved.push(`${cleanKey} (circular property reference)`);
      }
      return fullMatch;
    }
    if (props[cleanKey] !== undefined) {
      const nextVisited = new Set(visitedKeys);
      nextVisited.add(cleanKey);
      return resolveExpression(props[cleanKey], props, unresolved, nextVisited);
    }
    if (!unresolved.includes(cleanKey)) {
      unresolved.push(cleanKey);
    }
    return fullMatch;
  });
}

/**
 * Parses a pom.xml file into a structured ParsedPom representation.
 */
export function parseMavenPom(filePath: string, content: string): ParsedPom {
  const unresolvedProperties: string[] = [];
  const lines = content.split('\n');

  // Check for malformed XML (e.g. completely unclosed root tag)
  if (!content.includes('<project') || (!content.includes('</project>') && !content.includes('/>'))) {
    return {
      filePath,
      coordinates: { groupId: 'unresolved', artifactId: 'malformed-pom', version: '0.0.0' },
      modules: [],
      modulePaths: [],
      properties: {},
      dependencies: [],
      dependencyManagement: [],
      buildPlugins: [],
      unresolvedProperties: ['malformed-xml'],
      isMalformed: true,
      malformedReason: 'Missing <project> root element or unclosed root tag in pom.xml',
      lineCount: lines.length,
    };
  }

  const cleanContent = stripXmlComments(content);

  // 1. Parent Coordinates
  let parent: MavenParent | undefined;
  const parentMatch = cleanContent.match(/<parent>([\s\S]*?)<\/parent>/i);
  if (parentMatch) {
    const parentXml = parentMatch[1];
    const pGroupId = extractTagValue(parentXml, 'groupId') || '';
    const pArtifactId = extractTagValue(parentXml, 'artifactId') || '';
    const pVersion = extractTagValue(parentXml, 'version') || '';
    const pRelPath = extractTagValue(parentXml, 'relativePath');
    if (pGroupId && pArtifactId) {
      parent = {
        groupId: pGroupId,
        artifactId: pArtifactId,
        version: pVersion,
        relativePath: pRelPath ?? '../pom.xml',
      };
    }
  }

  // 2. Project Properties
  const properties: Record<string, string> = {};
  const propsMatch = cleanContent.match(/<properties>([\s\S]*?)<\/properties>/i);
  if (propsMatch) {
    const propsXml = propsMatch[1];
    const tagMatches = propsXml.matchAll(/<([a-zA-Z0-9_\.-]+)>([^<]*)<\/\1>/g);
    for (const tm of tagMatches) {
      properties[tm[1].trim()] = tm[2].trim();
    }
  }

  // Extract Java version configuration if present in properties
  const javaVersion =
    properties['java.version'] ||
    properties['maven.compiler.source'] ||
    properties['maven.compiler.target'] ||
    properties['jdk.version'];

  // 3. Project Coordinates (group, artifact, version, packaging)
  // To avoid matching tags inside <parent>, we strip out <parent>...</parent> temporarily
  const nonParentXml = cleanContent.replace(/<parent>[\s\S]*?<\/parent>/i, '');
  const rawArtifactId = extractTagValue(nonParentXml, 'artifactId') || extractTagValue(cleanContent, 'artifactId') || 'unnamed-artifact';
  const rawGroupId = extractTagValue(nonParentXml, 'groupId') || parent?.groupId || 'unresolved-group';
  const rawVersion = extractTagValue(nonParentXml, 'version') || parent?.version || '1.0.0-SNAPSHOT';
  const rawPackaging = extractTagValue(nonParentXml, 'packaging') || 'jar';

  properties['project.groupId'] = rawGroupId;
  properties['pom.groupId'] = rawGroupId;
  properties['project.artifactId'] = rawArtifactId;
  properties['pom.artifactId'] = rawArtifactId;
  properties['project.version'] = rawVersion;
  properties['pom.version'] = rawVersion;
  if (parent) {
    properties['project.parent.version'] = parent.version;
    properties['parent.version'] = parent.version;
  }

  const groupId = resolveExpression(rawGroupId, properties, unresolvedProperties);
  const artifactId = resolveExpression(rawArtifactId, properties, unresolvedProperties);
  const version = resolveExpression(rawVersion, properties, unresolvedProperties);

  // 4. Multi-Module Declarations
  const modules: string[] = [];
  const modulePaths: string[] = [];
  const modulesMatch = cleanContent.match(/<modules>([\s\S]*?)<\/modules>/i);
  if (modulesMatch) {
    const modXml = modulesMatch[1];
    const modMatches = modXml.matchAll(/<module>\s*([^<\s]+)\s*<\/module>/g);
    const pomDir = filePath.includes('/') ? filePath.substring(0, filePath.lastIndexOf('/')) : '';
    for (const mm of modMatches) {
      const relMod = mm[1].trim().replace(/^\.\//, '').replace(/\/$/, '');
      modules.push(relMod);
      const fullModPath = pomDir ? `${pomDir}/${relMod}` : relMod;
      modulePaths.push(fullModPath);
    }
  }

  // 5. Dependency Management
  const dependencyManagement: MavenDependencyDecl[] = [];
  const depMgmtMatch = cleanContent.match(/<dependencyManagement>([\s\S]*?)<\/dependencyManagement>/i);
  if (depMgmtMatch) {
    const depMgmtXml = depMgmtMatch[1];
    const depEntries = depMgmtXml.matchAll(/<dependency>([\s\S]*?)<\/dependency>/gi);
    for (const dm of depEntries) {
      const dXml = dm[1];
      const g = extractTagValue(dXml, 'groupId') || '';
      const a = extractTagValue(dXml, 'artifactId') || '';
      const rawV = extractTagValue(dXml, 'version');
      const sc = extractTagValue(dXml, 'scope') || 'compile';
      const opt = extractTagValue(dXml, 'optional') === 'true';

      const isUnresolved = rawV ? rawV.includes('${') && !properties[rawV.replace(/[\$\{\}]/g, '').trim()] : false;
      const v = rawV ? resolveExpression(rawV, properties, unresolvedProperties) : undefined;

      dependencyManagement.push({
        groupId: g,
        artifactId: a,
        version: v,
        rawVersion: rawV ?? undefined,
        scope: sc,
        optional: opt,
        isUnresolvedProperty: isUnresolved,
      });
    }
  }

  // 6. Direct Dependencies
  // Remove <dependencyManagement> block so we only extract direct dependencies
  const directDepsXml = cleanContent.replace(/<dependencyManagement>[\s\S]*?<\/dependencyManagement>/gi, '');
  const dependencies: MavenDependencyDecl[] = [];
  const depMatches = directDepsXml.matchAll(/<dependency>([\s\S]*?)<\/dependency>/gi);

  for (const dm of depMatches) {
    const dXml = dm[1];
    const g = extractTagValue(dXml, 'groupId') || '';
    const a = extractTagValue(dXml, 'artifactId') || '';
    const rawV = extractTagValue(dXml, 'version');
    const sc = extractTagValue(dXml, 'scope') || 'compile';
    const opt = extractTagValue(dXml, 'optional') === 'true';

    // Locate line number in original content
    const depSnippet = dm[0].trim();
    let lineNum = 1;
    const depIndex = content.indexOf(dm[0]);
    if (depIndex >= 0) {
      lineNum = content.substring(0, depIndex).split('\n').length;
    }

    let resolvedV = rawV ? resolveExpression(rawV, properties, unresolvedProperties) : undefined;
    let isUnresolved = false;

    // If version is missing, check dependencyManagement
    if (!resolvedV) {
      const managed = dependencyManagement.find((dm) => dm.groupId === g && dm.artifactId === a);
      if (managed && managed.version) {
        resolvedV = managed.version;
      }
    }

    if (rawV && rawV.includes('${') && resolvedV === rawV) {
      isUnresolved = true;
      unresolvedProperties.push(rawV.replace(/[\$\{\}]/g, '').trim());
    }

    dependencies.push({
      groupId: g,
      artifactId: a,
      version: resolvedV,
      rawVersion: rawV ?? undefined,
      scope: sc,
      optional: opt,
      isUnresolvedProperty: isUnresolved,
      unresolvedExpression: isUnresolved ? rawV ?? undefined : undefined,
      line: lineNum,
      snippet: depSnippet,
    });
  }

  // 7. Build Plugins
  const buildPlugins: string[] = [];
  const pluginMatches = cleanContent.matchAll(/<plugin>([\s\S]*?)<\/plugin>/gi);
  for (const pm of pluginMatches) {
    const pArtifactId = extractTagValue(pm[1], 'artifactId');
    if (pArtifactId) buildPlugins.push(pArtifactId);
  }

  return {
    filePath,
    coordinates: {
      groupId,
      artifactId,
      version,
      packaging: rawPackaging,
    },
    parent,
    modules,
    modulePaths,
    properties,
    dependencies,
    dependencyManagement,
    javaVersion,
    buildPlugins,
    unresolvedProperties: Array.from(new Set(unresolvedProperties)),
    lineCount: lines.length,
  };
}

// ============================================================================
// 4. JAVA SOURCE ANALYZER (Syntactic Parsing & AST Structure)
// ============================================================================

/**
 * Counts open and close braces on a single line, taking comments and strings into account.
 */
function countJavaBraces(
  line: string,
  state: { inBlockComment: boolean }
): { opens: number; closes: number } {
  let opens = 0;
  let closes = 0;
  let inString = false;
  let inChar = false;
  let i = 0;

  while (i < line.length) {
    const ch = line[i];
    const next = i + 1 < line.length ? line[i + 1] : '';

    if (state.inBlockComment) {
      if (ch === '*' && next === '/') {
        state.inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }

    if (inString) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      i++;
      continue;
    }

    if (inChar) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === "'") {
        inChar = false;
      }
      i++;
      continue;
    }

    // Check for comment starts
    if (ch === '/' && next === '/') {
      break; // Rest of line is single-line comment
    }
    if (ch === '/' && next === '*') {
      state.inBlockComment = true;
      i += 2;
      continue;
    }

    if (ch === '"') {
      inString = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inChar = true;
      i++;
      continue;
    }

    if (ch === '{') opens++;
    if (ch === '}') closes++;
    i++;
  }

  return { opens, closes };
}

/**
 * Extracts a balanced code block starting from a given line index.
 */
function extractBalancedBlock(
  lines: string[],
  startLineIdx: number
): { block: string; startLine: number; endLine: number; lineRange: string } {
  let braceCount = 0;
  let openFound = false;
  let endIdx = startLineIdx;
  const state = { inBlockComment: false };
  const maxIdx = Math.min(lines.length, startLineIdx + 600);

  for (let i = startLineIdx; i < maxIdx; i++) {
    const { opens, closes } = countJavaBraces(lines[i], state);
    if (opens > 0) openFound = true;
    braceCount += opens;
    braceCount -= closes;

    if (openFound && braceCount <= 0) {
      endIdx = i;
      break;
    }
  }

  if (!openFound) {
    endIdx = Math.min(lines.length - 1, startLineIdx + 5);
  }

  const blockLines = lines.slice(startLineIdx, endIdx + 1);
  const startLine = startLineIdx + 1;
  const endLine = endIdx + 1;
  return {
    block: blockLines.join('\n').trim(),
    startLine,
    endLine,
    lineRange: startLine === endLine ? `${startLine}` : `${startLine}–${endLine}`,
  };
}

/**
 * Strips Java line/block comments and produces a parallel string where the contents
 * of string and character literals are blanked out (preserving indices and quotes).
 */
function maskJavaCommentsAndLiterals(
  input: string,
  commentState: { inBlockComment: boolean } = { inBlockComment: false }
): { noComments: string; maskedLiterals: string } {
  const noCommentsChars: string[] = [];
  const maskedChars: string[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    const next = input[i + 1];

    if (commentState.inBlockComment) {
      if (ch === '*' && next === '/') {
        commentState.inBlockComment = false;
        noCommentsChars.push(' ', ' ');
        maskedChars.push(' ', ' ');
        i += 2;
        continue;
      }
      const replacement = ch === '\n' ? '\n' : ' ';
      noCommentsChars.push(replacement);
      maskedChars.push(replacement);
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      commentState.inBlockComment = true;
      noCommentsChars.push(' ', ' ');
      maskedChars.push(' ', ' ');
      i += 2;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < input.length && input[i] !== '\n') {
        i++;
      }
      if (i < input.length && input[i] === '\n') {
        noCommentsChars.push('\n');
        maskedChars.push('\n');
        i++;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      noCommentsChars.push(quote);
      maskedChars.push(quote);
      i++;
      while (i < input.length) {
        const inner = input[i];
        noCommentsChars.push(inner);
        if (inner === '\\' && i + 1 < input.length) {
          i++;
          noCommentsChars.push(input[i]);
          maskedChars.push(' ', ' ');
          i++;
          continue;
        }
        if (inner === quote) {
          maskedChars.push(quote);
          i++;
          break;
        }
        maskedChars.push(' ');
        i++;
      }
      continue;
    }

    noCommentsChars.push(ch);
    maskedChars.push(ch);
    i++;
  }

  return {
    noComments: noCommentsChars.join(''),
    maskedLiterals: maskedChars.join(''),
  };
}

/**
 * Finds the matching closing delimiter (`)` / `>` / etc.) starting at `openIdx`
 * while respecting strings, character literals, and nested parentheses/brackets/braces.
 */
function findBalancedClosingParen(text: string, openIdx: number): number {
  if (openIdx < 0 || text[openIdx] !== '(') return -1;
  let depth = 0;
  let inString = false;
  let inChar = false;

  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (inChar) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === "'") inChar = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "'") {
      inChar = true;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Computes conservative balanced `<...>` generic spans so commas inside generics
 * (e.g. `Map<String, Integer>`) are not split as top-level arguments, while
 * comparison expressions (`a < b`) remain unaffected.
 */
function findBalancedGenericCloseIndices(text: string): Map<number, number> {
  const genericMap = new Map<number, number>();
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '<') continue;
    const prev = i > 0 ? text[i - 1] : '';
    if (!/[A-Za-z0-9_.\s]/.test(prev)) continue;
    // Scan forward for a matching `>` without hitting statement delimiters or operators
    let depth = 0;
    let inStr = false;
    let inChr = false;
    let validGeneric = true;
    let closeAt = -1;
    for (let j = i; j < text.length; j++) {
      const ch = text[j];
      if (inStr) {
        if (ch === '\\') { j++; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (inChr) {
        if (ch === '\\') { j++; continue; }
        if (ch === "'") inChr = false;
        continue;
      }
      if (ch === '"') { inStr = true; validGeneric = false; break; }
      if (ch === "'") { inChr = true; validGeneric = false; break; }
      if (ch === '<') depth++;
      else if (ch === '>') {
        depth--;
        if (depth === 0) {
          closeAt = j;
          break;
        }
      } else if (/[;=!|&+\-*/]/.test(ch)) {
        validGeneric = false;
        break;
      }
    }
    if (validGeneric && closeAt > i) {
      genericMap.set(i, closeAt);
    }
  }
  return genericMap;
}

/**
 * Splits top-level comma-separated Java arguments or parameters accurately,
 * preserving nested calls, constructors, literals, and generic type parameters.
 */
export function splitJavaArguments(rawArgs: string): string[] {
  const trimmed = rawArgs.trim();
  if (!trimmed) return [];

  const genericSpans = findBalancedGenericCloseIndices(trimmed);
  const result: string[] = [];
  let current = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let inString = false;
  let inChar = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];

    if (inString) {
      current += ch;
      if (ch === '\\' && i + 1 < trimmed.length) {
        i++;
        current += trimmed[i];
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }

    if (inChar) {
      current += ch;
      if (ch === '\\' && i + 1 < trimmed.length) {
        i++;
        current += trimmed[i];
        continue;
      }
      if (ch === "'") inChar = false;
      continue;
    }

    if (ch === '"') {
      inString = true;
      current += ch;
      continue;
    }
    if (ch === "'") {
      inChar = true;
      current += ch;
      continue;
    }

    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']' && bracketDepth > 0) bracketDepth--;
    else if (ch === '{') braceDepth++;
    else if (ch === '}' && braceDepth > 0) braceDepth--;
    else if (
      ch === '<' &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      genericSpans.has(i)
    ) {
      const endGeneric = genericSpans.get(i)!;
      current += trimmed.slice(i, endGeneric + 1);
      i = endGeneric;
      continue;
    } else if (
      ch === ',' &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0
    ) {
      const piece = current.trim();
      if (piece) result.push(piece);
      current = '';
      continue;
    }

    current += ch;
  }

  const last = current.trim();
  if (last) result.push(last);
  return result;
}

/**
 * Strips leading `@Annotation(...)` tokens safely across nested parentheses.
 */
function stripLeadingJavaAnnotations(line: string): string {
  let s = line.trim();
  while (s.startsWith('@')) {
    let idx = 1;
    while (idx < s.length && /[A-Za-z0-9_.]/.test(s[idx])) idx++;
    while (idx < s.length && /\s/.test(s[idx])) idx++;
    if (s[idx] === '(') {
      const closeIdx = findBalancedClosingParen(s, idx);
      if (closeIdx === -1) break;
      idx = closeIdx + 1;
    }
    s = s.slice(idx).trim();
  }
  return s;
}

/**
 * Cleans a Java type string by removing generic type arguments while preserving arrays (`[]`).
 */
function cleanJavaTypeName(rawType: string): string {
  let out = '';
  let angleDepth = 0;
  for (let i = 0; i < rawType.length; i++) {
    const ch = rawType[i];
    if (ch === '<') {
      angleDepth++;
      continue;
    }
    if (ch === '>') {
      if (angleDepth > 0) angleDepth--;
      continue;
    }
    if (angleDepth === 0) out += ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Extracts structured `@Annotation(...)` declarations from inline text and preceding lines,
 * handling multi-line balanced parentheses such as `@KafkaListener(...)` or `@FeignClient(...)`.
 */
function collectJavaAnnotationsFromLines(
  lines: string[],
  declIdx: number,
  baseLineOffset: number = 1
): { annotations: string[]; rawAnnotations: JavaAnnotationDecl[]; annoLinesCount: number } {
  const rawAnnotations: JavaAnnotationDecl[] = [];
  const seen = new Set<string>();

  const extractFromText = (text: string, lineNum: number) => {
    let idx = 0;
    while (idx < text.length) {
      if (text[idx] === '@') {
        let nameStart = idx + 1;
        while (nameStart < text.length && /[A-Za-z0-9_.]/.test(text[nameStart])) nameStart++;
        const fullName = text.slice(idx + 1, nameStart);
        const simpleName = fullName.split('.').pop() || fullName;
        if (simpleName && simpleName !== 'interface') {
          let after = nameStart;
          while (after < text.length && /\s/.test(text[after])) after++;
          let raw = `@${fullName}`;
          if (text[after] === '(') {
            const closeIdx = findBalancedClosingParen(text, after);
            if (closeIdx !== -1) {
              raw = text.slice(idx, closeIdx + 1);
              idx = closeIdx + 1;
            } else {
              raw = text.slice(idx);
              idx = nameStart;
            }
          } else {
            idx = nameStart;
          }
          const key = `${simpleName}:${lineNum}:${raw}`;
          if (!seen.has(key)) {
            seen.add(key);
            rawAnnotations.push({ name: simpleName, raw, line: lineNum });
          }
          continue;
        }
      }
      idx++;
    }
  };

  // Inline annotations before declaration keyword on declIdx
  extractFromText(lines[declIdx] || '', baseLineOffset + declIdx);

  // Preceding consecutive annotation lines (including multi-line annotation blocks)
  let scanBack = declIdx - 1;
  let annoLinesCount = 0;
  let parenBalance = 0;
  const collectedIndices: number[] = [];

  while (scanBack >= 0) {
    const rawLine = lines[scanBack];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      scanBack--;
      continue;
    }

    // Track closing/opening parens backward across multi-line annotations
    for (let k = trimmed.length - 1; k >= 0; k--) {
      if (trimmed[k] === ')') parenBalance++;
      else if (trimmed[k] === '(') parenBalance--;
    }

    if (trimmed.startsWith('@') || parenBalance > 0) {
      collectedIndices.push(scanBack);
      annoLinesCount = declIdx - scanBack;
      scanBack--;
      continue;
    }

    // If parenBalance just returned to 0 on the starting `@Annotation(` line, continue collecting earlier stacked annos
    if (collectedIndices.length > 0 && trimmed.startsWith('@')) {
      collectedIndices.push(scanBack);
      annoLinesCount = declIdx - scanBack;
      scanBack--;
      continue;
    }
    break;
  }

  if (collectedIndices.length > 0) {
    const topIdx = collectedIndices[collectedIndices.length - 1];
    const joined = lines.slice(topIdx, declIdx).join('\n');
    extractFromText(joined, baseLineOffset + topIdx);
  }

  return {
    annotations: Array.from(new Set(rawAnnotations.map((a) => a.name))),
    rawAnnotations,
    annoLinesCount,
  };
}

/**
 * Parses a Java source file into structured class, interface, method, and import declarations.
 */
export function parseJavaSource(filePath: string, content: string): ParsedJavaClass[] {
  const classes: ParsedJavaClass[] = [];
  const lines = content.split('\n');

  // 1. Extract Package
  let packageName = '';
  const pkgMatch = content.match(/^\s*package\s+([a-zA-Z0-9_\.]+);/m);
  if (pkgMatch) {
    packageName = pkgMatch[1].trim();
  }

  // 2. Extract Imports
  const imports: JavaImportDecl[] = [];
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li].trim();
    if (l.startsWith('import ')) {
      const impMatch = l.match(/^import\s+(static\s+)?([a-zA-Z0-9_\.]+)(\.\*)?;/);
      if (impMatch) {
        const isStatic = !!impMatch[1];
        const importedSymbol = impMatch[2];
        const isWildcard = !!impMatch[3];
        imports.push({
          statement: l,
          importedSymbol: isWildcard ? `${importedSymbol}.*` : importedSymbol,
          isWildcard,
          isStatic,
          line: li + 1,
        });
      }
    }
  }

  // 3. Scan for Class / Interface / Enum / Record declarations
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('//') || line.startsWith('*') || line.startsWith('/*')) continue;

    // Fast check for declaration keyword
    const kwMatch = line.match(/\b(class|interface|enum|record|@interface)\s+([A-Za-z0-9_]+)\b/);
    if (!kwMatch) continue;

    const kind = kwMatch[1] as ParsedJavaClass['kind'];
    const simpleName = kwMatch[2];

    // Gather declaration statement across up to 4 continuation lines until '{' or ';'
    let declStmt = line;
    let lookAhead = i;
    while (!declStmt.includes('{') && !declStmt.includes(';') && lookAhead + 1 < lines.length && lookAhead - i < 4) {
      lookAhead++;
      declStmt += ' ' + lines[lookAhead].trim();
    }

    // Extract Superclass (extends Foo) & class declaration generic arguments (e.g. JpaRepository<Student, Long>)
    let superClass: string | undefined;
    const extMatch = declStmt.match(/\bextends\s+([A-Za-z0-9_]+)/);
    if (extMatch) {
      superClass = extMatch[1];
    }

    const typeReferences: JavaTypeReference[] = [];
    const seenTypeRefKeys = new Set<string>();
    const addTypeRef = (
      rawType: string,
      context: JavaTypeReference['context'],
      refLine: number,
      refSnippet: string
    ) => {
      // Extract generic args inside <...> first
      const genMatch = rawType.match(/<([^<>]+)>/);
      if (genMatch) {
        for (const arg of genMatch[1].split(',')) {
          const cleanArg = arg.replace(/[^A-Za-z0-9_]/g, '').trim();
          if (cleanArg && /^[A-Z]/.test(cleanArg)) {
            const key = `${cleanArg}:${context}:${refLine}`;
            if (!seenTypeRefKeys.has(key)) {
              seenTypeRefKeys.add(key);
              typeReferences.push({ typeName: cleanArg, context: 'generic', line: refLine, snippet: refSnippet });
            }
          }
        }
      }
      const baseType = rawType.split('<')[0].replace(/[\[\]]/g, '').trim();
      if (baseType && /^[A-Z]/.test(baseType)) {
        const key = `${baseType}:${context}:${refLine}`;
        if (!seenTypeRefKeys.has(key)) {
          seenTypeRefKeys.add(key);
          typeReferences.push({ typeName: baseType, context, line: refLine, snippet: refSnippet });
        }
      }
    };

    for (const gm of declStmt.matchAll(/<([^<>]+)>/g)) {
      for (const arg of gm[1].split(',')) {
        const cleanArg = arg.replace(/[^A-Za-z0-9_]/g, '').trim();
        if (cleanArg && /^[A-Z]/.test(cleanArg)) {
          const key = `${cleanArg}:generic:${i + 1}`;
          if (!seenTypeRefKeys.has(key)) {
            seenTypeRefKeys.add(key);
            typeReferences.push({ typeName: cleanArg, context: 'generic', line: i + 1, snippet: declStmt.trim() });
          }
        }
      }
    }

    // Extract Implemented Interfaces (implements Bar, Baz)
    const interfaces: string[] = [];
    const implMatch = declStmt.match(/\bimplements\s+([^{;]+)/);
    if (implMatch) {
      const parts = implMatch[1].split(',');
      for (const p of parts) {
        const clean = p.replace(/<[^>]*>/g, '').trim().split(/\s+/)[0];
        if (clean && clean !== '{') interfaces.push(clean);
      }
    }

    // Extract class-level annotations (inline and preceding lines, including multi-line)
    const {
      annotations,
      rawAnnotations: classRawAnnotations,
    } = collectJavaAnnotationsFromLines(lines, i, 1);

    // Balanced class body block
    const { block, startLine, endLine, lineRange } = extractBalancedBlock(lines, i);
    const classLines = block.split('\n');

    // 4. Extract Fields & Method Declarations inside Class Body
    const fields: JavaFieldDecl[] = [];
    const methods: JavaMethodDecl[] = [];
    const stringConstants: Record<string, string> = {};
    const classBodyCommentState = { inBlockComment: false };
    const initClassBraces = countJavaBraces(classLines[0] || '', classBodyCommentState);
    let classBodyDepth = Math.max(0, initClassBraces.opens - initClassBraces.closes);

    for (let ci = 1; ci < classLines.length - 1; ci++) {
      const depthBeforeLine = classBodyDepth;
      const lineBraces = countJavaBraces(classLines[ci], classBodyCommentState);
      classBodyDepth = Math.max(0, classBodyDepth + lineBraces.opens - lineBraces.closes);

      const cl = classLines[ci].trim();
      const actualLine = startLine + ci;
      if (!cl || cl.startsWith('//') || cl.startsWith('*') || cl.startsWith('/*')) continue;

      // Capture static/final string constants for topic & endpoint resolution
      const constMatch = cl.match(/^(?:private|protected|public)?\s*(?:static\s+)?(?:final\s+)?String\s+([A-Za-z0-9_]+)\s*=\s*"([^"]+)"\s*;/);
      if (constMatch) {
        stringConstants[constMatch[1]] = constMatch[2];
      }

      // Scan for fields: e.g. private OrderRepository orderRepository; (supports trailing comments & initializers)
      const strippedCommentsField = cl
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/, '')
        .replace(/"(?:[^"\\]|\\.)*"/g, '""');
      const strippedForField = stripLeadingJavaAnnotations(strippedCommentsField).trim();
      const beforeAssign = strippedForField.includes('=')
        ? strippedForField.slice(0, strippedForField.indexOf('='))
        : strippedForField;
      const fieldMatch = strippedForField.match(/^(?:private|protected|public)?\s*(?:final\s+|static\s+|transient\s+|volatile\s+)*([A-Za-z0-9_<>.[\]]+)\s+([a-zA-Z0-9_]+)\s*(?:=|;)/);
      if (fieldMatch && depthBeforeLine <= 1 && !beforeAssign.includes('(') && strippedForField.endsWith(';')) {
        const rawFType = fieldMatch[1].trim();
        const fType = rawFType.split('<')[0].trim();
        const fName = fieldMatch[2];
        const fieldAnnoInfo = collectJavaAnnotationsFromLines(classLines, ci, startLine);

        fields.push({
          name: fName,
          type: fType,
          rawType: rawFType,
          line: actualLine,
          snippet: cl,
          annotations: fieldAnnoInfo.annotations,
          rawAnnotations: fieldAnnoInfo.rawAnnotations,
          isStatic: /\bstatic\b/.test(strippedForField),
          isFinal: /\bfinal\b/.test(strippedForField),
        });
      }

      // Scan for constructor and method declarations
      const strippedForMethod = stripLeadingJavaAnnotations(
        cl.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/, '')
      );
      const hasAssignmentBeforeParen = /^[^=()]+\s*=/.test(strippedForMethod);

      let declMatched = false;
      let isConstructorDecl = false;
      let returnTypeRaw = '';
      let returnType = '';
      let methodName = '';
      let rawParams = '';

      if (!hasAssignmentBeforeParen && strippedForMethod.includes('(')) {
        const openSigIdx = strippedForMethod.indexOf('(');
        const headerPart = strippedForMethod.slice(0, openSigIdx).trim();
        const headerWithoutMods = headerPart
          .replace(/^(?:public|protected|private|default)\s+/, '')
          .replace(/^(?:(?:static|final|abstract|synchronized|native|strictfp)\s+)+/, '')
          .trim();

        // Constructor: ClassName(...)
        if (headerWithoutMods === simpleName) {
          declMatched = true;
          isConstructorDecl = true;
          returnTypeRaw = simpleName;
          returnType = simpleName;
          methodName = '<init>';
        } else {
          // Regular method: <ReturnType> <methodName>(...)
          const methodHeaderMatch = headerWithoutMods.match(/^(.+?)\s+([a-zA-Z_][a-zA-Z0-9_]*)$/);
          if (
            methodHeaderMatch &&
            !['if', 'while', 'for', 'switch', 'catch', 'return', 'throw', 'new', 'else', 'try', 'synchronized'].includes(
              methodHeaderMatch[2]
            ) &&
            !/\b(?:return|throw|new|else|class|interface|enum|record)\b/.test(methodHeaderMatch[1])
          ) {
            declMatched = true;
            returnTypeRaw = methodHeaderMatch[1].trim();
            returnType = cleanJavaTypeName(returnTypeRaw);
            methodName = methodHeaderMatch[2];
          }
        }

        if (declMatched) {
          // Support single-line and multi-line parameter signatures using balanced scan
          let sigText = strippedForMethod;
          let lookSig = ci;
          let closeSigIdx = findBalancedClosingParen(sigText, openSigIdx);
          while (closeSigIdx === -1 && lookSig + 1 < classLines.length && lookSig - ci < 6) {
            lookSig++;
            sigText += ' ' + classLines[lookSig].trim();
            closeSigIdx = findBalancedClosingParen(sigText, openSigIdx);
          }
          if (closeSigIdx !== -1) {
            rawParams = sigText.slice(openSigIdx + 1, closeSigIdx);
          } else {
            declMatched = false;
          }
        }
      }

      if (declMatched) {
        if (!isConstructorDecl) {
          addTypeRef(returnTypeRaw, 'return_type', actualLine, cl);
        }

        const {
          annotations: mAnnos,
          rawAnnotations: mRawAnnotations,
          annoLinesCount,
        } = collectJavaAnnotationsFromLines(classLines, ci, startLine);

        const parameters: JavaMethodParam[] = [];
        if (rawParams.trim()) {
          const paramList = splitJavaArguments(rawParams);
          for (const param of paramList) {
            const paramClean = stripLeadingJavaAnnotations(param).replace(/\bfinal\s+/g, '').trim();
            // Handle varargs `Type... name` as well as standard `Type name` or `Type name[]`
            const varargsMatch = paramClean.match(/^(.+?)\.\.\.\s*([a-zA-Z_][a-zA-Z0-9_]*)$/);
            if (varargsMatch) {
              const pTypeRaw = varargsMatch[1].trim();
              const pType = cleanJavaTypeName(pTypeRaw);
              const pName = varargsMatch[2];
              parameters.push({ name: pName, type: pType, rawType: `${pTypeRaw}...`, isVarargs: true });
              addTypeRef(pTypeRaw, 'parameter', actualLine, cl);
            } else {
              const stdMatch = paramClean.match(/^(.+?)\s+([a-zA-Z_][a-zA-Z0-9_[\]]*)$/);
              if (stdMatch) {
                let pTypeRaw = stdMatch[1].trim();
                let pName = stdMatch[2].trim();
                if (pName.endsWith('[]')) {
                  pName = pName.replace(/\[\]+$/, '');
                  pTypeRaw = `${pTypeRaw}[]`;
                }
                const pType = cleanJavaTypeName(pTypeRaw);
                parameters.push({ name: pName, type: pType, rawType: pTypeRaw, isVarargs: false });
                addTypeRef(pTypeRaw, 'parameter', actualLine, cl);
              }
            }
          }
        }

        const precedingAnnos = annoLinesCount > 0 ? classLines.slice(ci - annoLinesCount, ci).join('\n') : '';
        const mActualStartLine = actualLine - annoLinesCount;

        let mBlock = precedingAnnos ? `${precedingAnnos}\n${cl}` : cl;
        let mStart = mActualStartLine;
        let mEnd = actualLine;
        let mRange = `${mStart}–${mEnd}`;

        if (cl.includes('{') || (ci + 1 < classLines.length && classLines[ci + 1].includes('{'))) {
          const mExtract = extractBalancedBlock(lines, startLine - 1 + ci);
          mBlock = precedingAnnos ? `${precedingAnnos}\n${mExtract.block}` : mExtract.block;
          mStart = mActualStartLine;
          mEnd = mExtract.endLine;
          mRange = mStart === mEnd ? `${mStart}` : `${mStart}–${mEnd}`;
        }

        // Scan method body for local variable declarations, call sites, and constructor calls
        const callSites: JavaMethodCallSite[] = [];
        const localVariables: JavaLocalVarDecl[] = [];
        const mBodyLines = mBlock.split('\n');
        const sigEndOffset = mActualStartLine < actualLine ? actualLine - mActualStartLine : 0;
        const bodyCommentState = { inBlockComment: false };
        const maskedMethodLines = mBodyLines.map((ln) => maskJavaCommentsAndLiterals(ln, bodyCommentState));

        for (let mbi = 0; mbi < mBodyLines.length; mbi++) {
          const mbl = mBodyLines[mbi].trim();
          const callLine = mStart + mbi;
          const { noComments, maskedLiterals } = maskedMethodLines[mbi];
          const trimmedMasked = maskedLiterals.trim();
          if (!trimmedMasked) continue;

          // Local variable declarations inside method body (skip signature lines)
          if (mbi > sigEndOffset) {
            const enhancedFor = trimmedMasked.match(
              /^for\s*\(\s*(?:final\s+)?([A-Za-z_][A-Za-z0-9_<>[.,\s?\]]*?)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*:/
            );
            if (enhancedFor) {
              const lvType = cleanJavaTypeName(enhancedFor[1]);
              if (lvType && lvType !== 'var') {
                localVariables.push({ name: enhancedFor[2], type: lvType, line: callLine });
              }
            } else if (!/^(?:return|throw|new|else|if|while|for|switch|catch|try|case|assert|yield)\b/.test(trimmedMasked)) {
              const localDecl = trimmedMasked.match(
                /^(?:for\s*\(\s*)?(?:final\s+)?([A-Za-z_][A-Za-z0-9_<>[.,\s?\]]*?)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=|;)/
              );
              if (localDecl) {
                const candidateTypeRaw = localDecl[1].trim();
                const candidateName = localDecl[2].trim();
                const candidateClean = cleanJavaTypeName(candidateTypeRaw);
                if (
                  candidateClean &&
                  candidateClean !== 'var' &&
                  !/[+\-*/()&|!]/.test(candidateClean) &&
                  !/^(?:return|throw|new|else|if|while|for|switch|catch|try|case|assert|yield|package|import)$/.test(
                    candidateClean
                  )
                ) {
                  localVariables.push({ name: candidateName, type: candidateClean, line: callLine });
                }
              }
            }
          }

          // Build combined lookahead text in case a call spans multiple lines in mBodyLines
          const remainingNoComments = maskedMethodLines
            .slice(mbi, Math.min(maskedMethodLines.length, mbi + 6))
            .map((x) => x.noComments)
            .join('\n');

          const extractBalancedArgsAt = (openIdxInLine: number): string | null => {
            let closeIdx = findBalancedClosingParen(noComments, openIdxInLine);
            let sourceSlice = noComments;
            if (closeIdx === -1 && mbi + 1 < maskedMethodLines.length) {
              closeIdx = findBalancedClosingParen(remainingNoComments, openIdxInLine);
              sourceSlice = remainingNoComments;
            }
            if (closeIdx === -1) return null;
            return sourceSlice.slice(openIdxInLine + 1, closeIdx);
          };

          // Constructor calls: new Foo(...) or new Foo<Bar>(...)
          const constrRegex = /\bnew\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*<[^>]*>)?\s*\(/g;
          for (const cm of maskedLiterals.matchAll(constrRegex)) {
            const matchIdx = cm.index ?? -1;
            if (matchIdx < 0) continue;
            const openIdx = matchIdx + cm[0].length - 1;
            const rawArgs = extractBalancedArgsAt(openIdx);
            if (rawArgs === null) continue;
            const trimmedRaw = rawArgs.trim();
            const argExpressions = splitJavaArguments(trimmedRaw);
            callSites.push({
              methodName: '<init>',
              line: callLine,
              snippet: mbl,
              isConstructor: true,
              constructedType: cm[1],
              argCount: argExpressions.length,
              rawArgs: trimmedRaw,
              argExpressions,
            });
          }

          // Qualified method invocations: targetVar.methodName(...)
          const callRegex = /([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
          for (const cm of maskedLiterals.matchAll(callRegex)) {
            const matchIdx = cm.index ?? -1;
            if (matchIdx < 0) continue;
            // Skip chained suffix `.b().c()` only when receiver starts after `.` (`obj.getA().foo()` skips `getA().foo` false targetVar)
            if (matchIdx > 0 && maskedLiterals[matchIdx - 1] === '.') continue;
            const tVar = cm[1];
            const mName = cm[2];
            if (
              tVar === 'System' ||
              tVar === 'Math' ||
              tVar === 'log' ||
              tVar === 'logger' ||
              tVar === 'Arrays' ||
              tVar === 'Collections' ||
              tVar === 'Objects' ||
              tVar === 'String'
            ) {
              continue;
            }
            const openIdx = matchIdx + cm[0].length - 1;
            const rawArgs = extractBalancedArgsAt(openIdx);
            if (rawArgs === null) continue;
            const trimmedRaw = rawArgs.trim();
            const argExpressions = splitJavaArguments(trimmedRaw);
            callSites.push({
              targetVar: tVar,
              methodName: mName,
              line: callLine,
              snippet: mbl,
              isConstructor: false,
              argCount: argExpressions.length,
              rawArgs: trimmedRaw,
              argExpressions,
            });
          }

          // Bare unqualified calls within class/inherited scope: methodName(...)
          if (mbi > sigEndOffset) {
            const bareRegex = /(?<![.\w])([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
            for (const bm of maskedLiterals.matchAll(bareRegex)) {
              const matchIdx = bm.index ?? -1;
              if (matchIdx < 0) continue;
              const prefix = maskedLiterals.slice(0, matchIdx);
              if (/\bnew\s+$/.test(prefix)) continue;
              const bName = bm[1];
              if (
                ['if', 'while', 'for', 'switch', 'catch', 'return', 'throw', 'new', 'super', 'this', 'synchronized', 'assert'].includes(bName)
              ) {
                continue;
              }
              const openIdx = matchIdx + bm[0].length - 1;
              const rawArgs = extractBalancedArgsAt(openIdx);
              if (rawArgs === null) continue;
              const trimmedRaw = rawArgs.trim();
              const argExpressions = splitJavaArguments(trimmedRaw);
              callSites.push({
                targetVar: 'this',
                methodName: bName,
                line: callLine,
                snippet: mbl,
                isConstructor: false,
                argCount: argExpressions.length,
                rawArgs: trimmedRaw,
                argExpressions,
                isUnqualified: true,
              });
            }
          }
        }

        methods.push({
          name: methodName,
          returnType,
          parameters,
          startLine: mStart,
          endLine: mEnd,
          lineRange: mRange,
          snippet: mBlock,
          annotations: mAnnos,
          rawAnnotations: mRawAnnotations,
          callSites,
          isConstructor: isConstructorDecl,
          localVariables,
        });
      }
    }

    const fullyQualifiedName = packageName ? `${packageName}.${simpleName}` : simpleName;
    const modifiers = line.split(/\s+/).filter((w) => ['public', 'protected', 'private', 'abstract', 'final', 'static'].includes(w));

    classes.push({
      filePath,
      packageName,
      simpleName,
      fullyQualifiedName,
      kind,
      modifiers,
      superClass,
      interfaces,
      annotations,
      rawAnnotations: classRawAnnotations,
      stringConstants,
      imports,
      fields,
      methods,
      typeReferences,
      startLine,
      endLine,
      lineRange,
      snippet: block,
    });
  }

  return classes;
}


// ============================================================================
// 5. JAVA SYMBOL RESOLVER
// ============================================================================

export interface ResolvedSymbolTarget {
  status: SymbolResolutionStatus;
  targetClass?: ParsedJavaClass;
  targetFqcn?: string;
  unresolvedReason?: string;
}

const JAVA_PRIMITIVE_TYPES = new Set([
  'boolean', 'byte', 'short', 'char', 'int', 'long', 'float', 'double',
]);

const JAVA_PRIMITIVE_WIDENING: Record<string, string[]> = {
  byte: ['byte', 'short', 'int', 'long', 'float', 'double'],
  short: ['short', 'int', 'long', 'float', 'double'],
  char: ['char', 'int', 'long', 'float', 'double'],
  int: ['int', 'long', 'float', 'double'],
  long: ['long', 'float', 'double'],
  float: ['float', 'double'],
  double: ['double'],
  boolean: ['boolean'],
};

const JAVA_BOX_MAP: Record<string, string> = {
  boolean: 'Boolean',
  byte: 'Byte',
  short: 'Short',
  char: 'Character',
  int: 'Integer',
  long: 'Long',
  float: 'Float',
  double: 'Double',
};

const JAVA_UNBOX_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(JAVA_BOX_MAP).map(([prim, box]) => [box, prim])
);

const JAVA_BUILTIN_SUPERTYPES: Record<string, string[]> = {
  String: ['CharSequence', 'Comparable', 'Serializable', 'Object'],
  StringBuilder: ['CharSequence', 'Serializable', 'Object'],
  StringBuffer: ['CharSequence', 'Serializable', 'Object'],
  Integer: ['Number', 'Comparable', 'Object'],
  Long: ['Number', 'Comparable', 'Object'],
  Double: ['Number', 'Comparable', 'Object'],
  Float: ['Number', 'Comparable', 'Object'],
  Short: ['Number', 'Comparable', 'Object'],
  Byte: ['Number', 'Comparable', 'Object'],
  Character: ['Comparable', 'Serializable', 'Object'],
  Boolean: ['Comparable', 'Serializable', 'Object'],
  BigDecimal: ['Number', 'Comparable', 'Object'],
  BigInteger: ['Number', 'Comparable', 'Object'],
  ArrayList: ['List', 'Collection', 'Iterable', 'Object'],
  LinkedList: ['List', 'Collection', 'Iterable', 'Object'],
  List: ['Collection', 'Iterable', 'Object'],
  HashSet: ['Set', 'Collection', 'Iterable', 'Object'],
  Set: ['Collection', 'Iterable', 'Object'],
  HashMap: ['Map', 'Object'],
  Map: ['Object'],
  RuntimeException: ['Exception', 'Throwable', 'Object'],
  Exception: ['Throwable', 'Object'],
  Throwable: ['Serializable', 'Object'],
};

const SPRING_DATA_REPOSITORY_SUPERS = new Set([
  'JpaRepository',
  'CrudRepository',
  'ListCrudRepository',
  'PagingAndSortingRepository',
  'ListPagingAndSortingRepository',
  'JpaSpecificationExecutor',
  'ReactiveCrudRepository',
]);

const SPRING_DATA_STANDARD_METHODS = new Set([
  'save',
  'saveAll',
  'saveAndFlush',
  'saveAllAndFlush',
  'findById',
  'findAll',
  'findAllById',
  'getById',
  'getReferenceById',
  'getOne',
  'existsById',
  'count',
  'deleteById',
  'delete',
  'deleteAllById',
  'deleteAll',
  'deleteAllInBatch',
  'deleteAllByIdInBatch',
  'flush',
]);

export interface MethodResolutionResult {
  method?: JavaMethodDecl;
  resolvedSignature?: string;
  declaringClass?: string;
  confidence: EvidenceConfidence;
  resolutionStatus: SymbolResolutionStatus;
  applicabilityPhase?: 1 | 2 | 3;
  isStatic?: boolean;
  isAmbiguous?: boolean;
  candidates?: string[];
  unresolvedReason?: string;
  inferredArgTypes?: Array<string | null>;
}

export interface JavaCallResolutionRecord {
  sourceClass: string;
  sourceMethod: string;
  targetClass: string;
  methodName: string;
  line: number;
  isConstructor: boolean;
  argCount: number;
  argExpressions: string[];
  inferredArgTypes: Array<string | null>;
  resolvedSignature?: string;
  applicabilityPhase?: 1 | 2 | 3;
  confidence: EvidenceConfidence;
  resolutionStatus: SymbolResolutionStatus;
  isAmbiguous?: boolean;
  candidates?: string[];
  reason?: string;
}

/**
 * Formats a method or constructor declaration signature deterministically.
 */
export function formatJavaMethodSignature(method: JavaMethodDecl, className?: string): string {
  const params = method.parameters
    .map((p) => (p.isVarargs ? `${p.type}...` : p.type))
    .join(', ');
  const prefix = className ? `${className}.` : '';
  return `${prefix}${method.name}(${params})`;
}

export class JavaSymbolResolver {
  private fqcnMap = new Map<string, ParsedJavaClass>();
  private simpleNameMap = new Map<string, ParsedJavaClass[]>();
  private packageMap = new Map<string, ParsedJavaClass[]>();
  private fileMap = new Map<string, ParsedJavaClass[]>();

  constructor(classes: ParsedJavaClass[]) {
    for (const c of classes) {
      this.fqcnMap.set(c.fullyQualifiedName, c);

      const existingSimple = this.simpleNameMap.get(c.simpleName) || [];
      existingSimple.push(c);
      this.simpleNameMap.set(c.simpleName, existingSimple);

      const existingPkg = this.packageMap.get(c.packageName) || [];
      existingPkg.push(c);
      this.packageMap.set(c.packageName, existingPkg);

      const existingFile = this.fileMap.get(c.filePath) || [];
      existingFile.push(c);
      this.fileMap.set(c.filePath, existingFile);
    }
  }

  /**
   * Resolves a referenced type identifier within the context of a source class.
   */
  public resolveType(
    sourceClass: ParsedJavaClass,
    referencedTypeName: string
  ): ResolvedSymbolTarget {
    const rawType = referencedTypeName.split('<')[0].split('[')[0].trim();
    if (!rawType) {
      return { status: 'UNRESOLVED', unresolvedReason: 'Empty type string' };
    }

    // 1. Standard Java primitives / common external library types
    const commonExternal = new Set([
      'String', 'Integer', 'Long', 'Double', 'Float', 'Boolean', 'Byte', 'Short', 'Character',
      'Object', 'List', 'Map', 'Set', 'Collection', 'ArrayList', 'HashMap', 'HashSet', 'Optional',
      'ResponseEntity', 'HttpHeaders', 'HttpStatus', 'Exception', 'RuntimeException', 'UUID', 'Date',
      'LocalDateTime', 'LocalDate', 'Instant', 'BigDecimal', 'BigInteger', 'Stream', 'CompletableFuture',
      'void', 'int', 'long', 'double', 'float', 'boolean', 'byte', 'short', 'char'
    ]);
    if (commonExternal.has(rawType)) {
      return { status: 'RESOLVED_EXTERNAL', targetFqcn: `java.lang.${rawType}` };
    }

    const simplePart = rawType.includes('.') ? rawType.split('.').pop()! : rawType;

    // 2. Check same file / inner classes
    const sameFileClasses = this.fileMap.get(sourceClass.filePath) || [];
    const sameFileMatch = sameFileClasses.find(
      (c) => c.simpleName === rawType || c.simpleName === simplePart || c.fullyQualifiedName.endsWith(`.${rawType}`)
    );
    if (sameFileMatch) {
      return { status: 'RESOLVED_INTERNAL', targetClass: sameFileMatch, targetFqcn: sameFileMatch.fullyQualifiedName };
    }

    // 3. Check if rawType is already a Fully Qualified Class Name (FQCN)
    if (rawType.includes('.')) {
      const fqcnTarget = this.fqcnMap.get(rawType) || this.fqcnMap.get(`${sourceClass.packageName}.${rawType}`);
      if (fqcnTarget) {
        return { status: 'RESOLVED_INTERNAL', targetClass: fqcnTarget, targetFqcn: fqcnTarget.fullyQualifiedName };
      }
      if (
        rawType.startsWith('java.') ||
        rawType.startsWith('javax.') ||
        rawType.startsWith('jakarta.') ||
        rawType.startsWith('org.springframework.') ||
        rawType.startsWith('org.apache.') ||
        rawType.startsWith('com.google.')
      ) {
        return { status: 'RESOLVED_EXTERNAL', targetFqcn: rawType };
      }
    }

    // 4. Check explicit imports
    for (const imp of sourceClass.imports) {
      if (
        !imp.isWildcard &&
        (imp.importedSymbol === rawType ||
          imp.importedSymbol.endsWith(`.${rawType}`) ||
          imp.importedSymbol.endsWith(`.${simplePart}`))
      ) {
        const target = this.fqcnMap.get(imp.importedSymbol);
        if (target) {
          return { status: 'RESOLVED_INTERNAL', targetClass: target, targetFqcn: target.fullyQualifiedName };
        }
        return { status: 'RESOLVED_EXTERNAL', targetFqcn: imp.importedSymbol };
      }
    }

    // 5. Check same package (strict package equality; subpackages or parent packages require explicit imports)
    const samePackageClasses = this.packageMap.get(sourceClass.packageName) || [];
    const samePkgMatch = samePackageClasses.find(
      (c) => c.simpleName === rawType || c.simpleName === simplePart || c.fullyQualifiedName.endsWith(`.${rawType}`)
    );
    if (samePkgMatch) {
      return { status: 'RESOLVED_INTERNAL', targetClass: samePkgMatch, targetFqcn: samePkgMatch.fullyQualifiedName };
    }

    // 6. Check wildcard imports
    const wildcardMatches: ParsedJavaClass[] = [];
    for (const imp of sourceClass.imports) {
      if (imp.isWildcard) {
        const pkgPrefix = imp.importedSymbol.replace(/\.\*$/, '');
        const targetFqcn = `${pkgPrefix}.${rawType}`;
        const target = this.fqcnMap.get(targetFqcn);
        if (target) wildcardMatches.push(target);
      }
    }
    if (wildcardMatches.length === 1) {
      return { status: 'RESOLVED_INTERNAL', targetClass: wildcardMatches[0], targetFqcn: wildcardMatches[0].fullyQualifiedName };
    } else if (wildcardMatches.length > 1) {
      return { status: 'AMBIGUOUS', unresolvedReason: `Multiple wildcard matches for ${rawType}` };
    }

    // 7. Check if it starts with known external package prefix
    if (rawType.startsWith('java.') || rawType.startsWith('javax.') || rawType.startsWith('jakarta.') || rawType.startsWith('org.springframework.') || rawType.startsWith('org.apache.')) {
      return { status: 'RESOLVED_EXTERNAL', targetFqcn: rawType };
    }

    return {
      status: 'UNRESOLVED',
      unresolvedReason: `Symbol "${rawType}" not imported and not found in package "${sourceClass.packageName}"`,
    };
  }

  /**
   * Resolves the target class of a variable name within a method or class scope.
   */
  public resolveVariableType(
    sourceClass: ParsedJavaClass,
    varName: string,
    sourceMethod?: JavaMethodDecl
  ): ResolvedSymbolTarget {
    if (varName === 'this') {
      return {
        status: 'RESOLVED_INTERNAL',
        targetClass: sourceClass,
        targetFqcn: sourceClass.fullyQualifiedName,
      };
    }

    if (varName === 'super' && sourceClass.superClass) {
      return this.resolveType(sourceClass, sourceClass.superClass);
    }

    // 1. Check method parameters and local variables in active method scope
    if (sourceMethod) {
      const localVar = sourceMethod.localVariables?.find((lv) => lv.name === varName);
      if (localVar) {
        return this.resolveType(sourceClass, localVar.type);
      }
      const param = sourceMethod.parameters.find((p) => p.name === varName);
      if (param) {
        return this.resolveType(sourceClass, param.type);
      }
    }

    // 2. Check fields on source class (and superclasses)
    let curCls: ParsedJavaClass | undefined = sourceClass;
    const visitedCls = new Set<string>();
    while (curCls && !visitedCls.has(curCls.fullyQualifiedName)) {
      visitedCls.add(curCls.fullyQualifiedName);
      const field = curCls.fields.find((f) => f.name === varName);
      if (field) {
        return this.resolveType(curCls, field.type);
      }
      if (!curCls.superClass) break;
      const superRes = this.resolveType(curCls, curCls.superClass);
      curCls = superRes.status === 'RESOLVED_INTERNAL' ? superRes.targetClass : undefined;
    }

    // 3. Check other methods' parameters on source class (legacy parameter-scan fallback)
    for (const m of sourceClass.methods) {
      const param = m.parameters.find((p) => p.name === varName);
      if (param) {
        return this.resolveType(sourceClass, param.type);
      }
    }

    // 4. Check if varName is actually a static class reference (e.g. OrderUtils.calculate())
    const classCheck = this.resolveType(sourceClass, varName);
    if (classCheck.status === 'RESOLVED_INTERNAL' || classCheck.status === 'RESOLVED_EXTERNAL') {
      return classCheck;
    }

    // 5. Fallback: Check if varName matches simpleName of any registered class (camelCase vs PascalCase convention)
    const pascalName = varName.charAt(0).toUpperCase() + varName.slice(1);
    const conventionCheck = this.resolveType(sourceClass, pascalName);
    if (conventionCheck.status === 'RESOLVED_INTERNAL') {
      return conventionCheck;
    }

    return { status: 'UNRESOLVED', unresolvedReason: `Variable "${varName}" type cannot be statically inferred` };
  }

  /**
   * Resolves ONLY explicitly declared variable types (local var -> method param -> class/inherited fields),
   * without camelCase guessing, so overload argument inference relies solely on genuine evidence.
   */
  private inferDeclaredVariableTypeName(
    sourceClass: ParsedJavaClass,
    varName: string,
    sourceMethod?: JavaMethodDecl
  ): string | null {
    if (varName === 'this') return sourceClass.simpleName;
    if (varName === 'super' && sourceClass.superClass) return cleanJavaTypeName(sourceClass.superClass);

    if (sourceMethod) {
      const localMatches = sourceMethod.localVariables?.filter((lv) => lv.name === varName) || [];
      if (localMatches.length > 0) {
        return cleanJavaTypeName(localMatches[localMatches.length - 1].type);
      }
      const param = sourceMethod.parameters.find((p) => p.name === varName);
      if (param) return cleanJavaTypeName(param.type);
    }

    let curCls: ParsedJavaClass | undefined = sourceClass;
    const visited = new Set<string>();
    while (curCls && !visited.has(curCls.fullyQualifiedName)) {
      visited.add(curCls.fullyQualifiedName);
      const field = curCls.fields.find((f) => f.name === varName);
      if (field) return cleanJavaTypeName(field.type);
      if (!curCls.superClass) break;
      const superRes = this.resolveType(curCls, curCls.superClass);
      curCls = superRes.status === 'RESOLVED_INTERNAL' ? superRes.targetClass : undefined;
    }

    return null;
  }

  /**
   * Conservatively infers the static Java type of a call-site argument expression from source evidence.
   * Returns `null` when evidence is insufficient rather than fabricating a guess.
   */
  public inferArgumentType(
    argExpr: string,
    sourceClass?: ParsedJavaClass,
    sourceMethod?: JavaMethodDecl,
    depth = 0
  ): string | null {
    if (depth > 5) return null;
    const expr = argExpr.trim();
    if (!expr) return null;

    if (expr === 'null') return 'null';
    if (expr === 'true' || expr === 'false') return 'boolean';
    if (/^"(?:[^"\\]|\\.)*"$/.test(expr)) return 'String';
    if (/^'(?:[^'\\]|\\.)+'$/.test(expr)) return 'char';

    // Numeric literals (decimal, hex, binary, float, double, long)
    if (/^[+-]?(?:\d[\d_]*\.\d[\d_]*(?:[eE][+-]?\d[\d_]*)?|\d[\d_]*[eE][+-]?\d[\d_]*)[fF]$/.test(expr) ||
        /^[+-]?\d[\d_]*[fF]$/.test(expr)) {
      return 'float';
    }
    if (/^[+-]?(?:\d[\d_]*\.\d[\d_]*(?:[eE][+-]?\d[\d_]*)?[dD]?|\d[\d_]*[eE][+-]?\d[\d_]*[dD]?|\d[\d_]*[dD])$/.test(expr)) {
      return 'double';
    }
    if (/^[+-]?(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*)[lL]$/.test(expr)) {
      return 'long';
    }
    if (/^[+-]?(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*)$/.test(expr)) {
      return 'int';
    }

    // Constructor creation expression: new Type(...) or new Type[...]
    const ctorMatch = expr.match(/^new\s+([A-Za-z_][A-Za-z0-9_.]*)(?:\s*<[^>]*>)?\s*\(/);
    if (ctorMatch && findBalancedClosingParen(expr, expr.indexOf('(')) === expr.length - 1) {
      const tName = ctorMatch[1];
      return tName.includes('.') ? tName.split('.').pop()! : tName;
    }
    const arrMatch = expr.match(/^new\s+([A-Za-z_][A-Za-z0-9_.]*)((?:\s*\[[^\]]*\])+)/);
    if (arrMatch) {
      const base = arrMatch[1].includes('.') ? arrMatch[1].split('.').pop()! : arrMatch[1];
      const bracketCount = (arrMatch[2].match(/\[/g) || []).length || 1;
      return `${base}${'[]'.repeat(bracketCount)}`;
    }

    // Outer parentheses: (expr)
    if (expr.startsWith('(')) {
      const closeIdx = findBalancedClosingParen(expr, 0);
      if (closeIdx === expr.length - 1) {
        return this.inferArgumentType(expr.slice(1, -1), sourceClass, sourceMethod, depth + 1);
      }
      // Cast expression: (Type) innerExpr
      if (closeIdx > 1 && closeIdx < expr.length - 1) {
        const castTypeRaw = expr.slice(1, closeIdx).trim();
        const rhs = expr.slice(closeIdx + 1).trim();
        if (
          /^[A-Za-z_][A-Za-z0-9_<>[.\]]*$/.test(castTypeRaw) &&
          !/^[+*/%&|^=<>!,;:?]/.test(rhs)
        ) {
          const cleanCast = cleanJavaTypeName(castTypeRaw);
          if (JAVA_PRIMITIVE_TYPES.has(cleanCast) || /^[A-Z]/.test(cleanCast) || cleanCast.includes('.')) {
            return cleanCast.includes('.') ? cleanCast.split('.').pop()! : cleanCast;
          }
        }
      }
    }

    if (!sourceClass) return null;

    // Simple identifier: declared local variable, method parameter, or class field
    if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(expr)) {
      return this.inferDeclaredVariableTypeName(sourceClass, expr, sourceMethod);
    }

    // Qualified method call: recv.method(...)
    const qualCall = expr.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
    if (qualCall && findBalancedClosingParen(expr, expr.indexOf('(')) === expr.length - 1) {
      const recvVar = qualCall[1];
      const calleeMethod = qualCall[2];
      const recvTypeName =
        recvVar === 'this'
          ? sourceClass.simpleName
          : this.inferDeclaredVariableTypeName(sourceClass, recvVar, sourceMethod) || recvVar;
      const recvRes = this.resolveType(sourceClass, recvTypeName);
      if (recvRes.status === 'RESOLVED_INTERNAL' && recvRes.targetClass) {
        const rawSubArgs = expr.slice(expr.indexOf('(') + 1, expr.length - 1);
        const subArgs = splitJavaArguments(rawSubArgs);
        const subArgTypes = subArgs.map((a) => this.inferArgumentType(a, sourceClass, sourceMethod, depth + 1));
        const subMethodRes = this.resolveMethod(
          recvRes.targetClass,
          calleeMethod,
          subArgs.length,
          subArgs,
          sourceClass,
          sourceMethod,
          subArgTypes
        );
        if (subMethodRes.method && subMethodRes.method.returnType && subMethodRes.method.returnType !== 'void') {
          return cleanJavaTypeName(subMethodRes.method.returnType);
        }
        // If candidates share a unique return type, use that conservatively
        const matching = this.collectHierarchyMethods(recvRes.targetClass, calleeMethod);
        const retTypes = new Set(matching.map((c) => cleanJavaTypeName(c.method.returnType)).filter((rt) => rt && rt !== 'void'));
        if (retTypes.size === 1) return Array.from(retTypes)[0];
      }
      return null;
    }

    // Bare method call within source class/hierarchy: helper(...)
    const bareCall = expr.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
    if (bareCall && findBalancedClosingParen(expr, expr.indexOf('(')) === expr.length - 1) {
      const rawSubArgs = expr.slice(expr.indexOf('(') + 1, expr.length - 1);
      const subArgs = splitJavaArguments(rawSubArgs);
      const subArgTypes = subArgs.map((a) => this.inferArgumentType(a, sourceClass, sourceMethod, depth + 1));
      const subMethodRes = this.resolveMethod(
        sourceClass,
        bareCall[1],
        subArgs.length,
        subArgs,
        sourceClass,
        sourceMethod,
        subArgTypes
      );
      if (subMethodRes.method && subMethodRes.method.returnType && subMethodRes.method.returnType !== 'void') {
        return cleanJavaTypeName(subMethodRes.method.returnType);
      }
      return null;
    }

    // Qualified field access: recv.field
    const qualField = expr.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)$/);
    if (qualField) {
      const recvTypeName =
        qualField[1] === 'this'
          ? sourceClass.simpleName
          : this.inferDeclaredVariableTypeName(sourceClass, qualField[1], sourceMethod) || qualField[1];
      const recvRes = this.resolveType(sourceClass, recvTypeName);
      if (recvRes.status === 'RESOLVED_INTERNAL' && recvRes.targetClass) {
        const fldType = this.inferDeclaredVariableTypeName(recvRes.targetClass, qualField[2]);
        if (fldType) return fldType;
      }
      return null;
    }

    return null;
  }

  private normalizeSimpleTypeName(rawType: string): string {
    const cleaned = cleanJavaTypeName(rawType);
    if (!cleaned) return '';
    const arrMatch = cleaned.match(/^(.+?)((?:\[\])+)$/);
    if (arrMatch) {
      const base = arrMatch[1].includes('.') ? arrMatch[1].split('.').pop()! : arrMatch[1];
      return `${base}${arrMatch[2]}`;
    }
    if (cleaned.includes('.')) {
      return cleaned.split('.').pop()!;
    }
    return cleaned;
  }

  private isPrimitiveType(t: string): boolean {
    return JAVA_PRIMITIVE_TYPES.has(t);
  }

  private isReferenceType(t: string): boolean {
    return !!t && !this.isPrimitiveType(t) && t !== 'void';
  }

  private widensPrimitive(fromPrim: string, toPrim: string): boolean {
    const allowed = JAVA_PRIMITIVE_WIDENING[fromPrim];
    return !!allowed && allowed.includes(toPrim);
  }

  /**
   * Collects transitive supertypes (class hierarchy + built-in JDK supertypes) for subtype/specificity checks.
   */
  private getAllSuperTypeNames(typeName: string, contextClass?: ParsedJavaClass): Set<string> {
    const norm = this.normalizeSimpleTypeName(typeName);
    const result = new Set<string>();
    if (!norm || this.isPrimitiveType(norm) || norm === 'null') return result;

    // JLS §4.10.3: Every array type directly subtypes Object, Cloneable, and Serializable.
    if (norm.endsWith('[]')) {
      result.add('Cloneable');
      result.add('Serializable');
      result.add('Object');
      return result;
    }

    const queue: Array<{ name: string; ctx?: ParsedJavaClass }> = [{ name: norm, ctx: contextClass }];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const { name, ctx } = queue.shift()!;
      if (visited.has(name)) continue;
      visited.add(name);
      result.add(name);

      const builtinSupers = JAVA_BUILTIN_SUPERTYPES[name];
      if (builtinSupers) {
        for (const s of builtinSupers) {
          if (!visited.has(s)) queue.push({ name: s, ctx });
        }
      }

      // Look up parsed class via context or simpleNameMap
      let clsTarget: ParsedJavaClass | undefined;
      if (ctx) {
        const resolved = this.resolveType(ctx, name);
        if (resolved.status === 'RESOLVED_INTERNAL') clsTarget = resolved.targetClass;
      }
      if (!clsTarget) {
        const bySimple = this.simpleNameMap.get(name);
        if (bySimple && bySimple.length === 1) clsTarget = bySimple[0];
      }

      if (clsTarget) {
        if (clsTarget.superClass) {
          queue.push({ name: this.normalizeSimpleTypeName(clsTarget.superClass), ctx: clsTarget });
        }
        for (const iface of clsTarget.interfaces) {
          queue.push({ name: this.normalizeSimpleTypeName(iface), ctx: clsTarget });
        }
      }
    }

    result.add('Object');
    return result;
  }

  public isReferenceSubtype(subType: string, superType: string, contextClass?: ParsedJavaClass): boolean {
    const sub = this.normalizeSimpleTypeName(subType);
    const sup = this.normalizeSimpleTypeName(superType);
    if (!sub || !sup) return false;
    if (sub === 'null') return this.isReferenceType(sup);
    if (!this.isReferenceType(sub) || !this.isReferenceType(sup)) return false;
    if (sub === sup || sup === 'Object') return true;
    // JLS §4.10.3: Every array type (primitive or reference) is a subtype of Object, Cloneable, and Serializable.
    if (sub.endsWith('[]')) {
      if (sup === 'Cloneable' || sup === 'Serializable') {
        return true;
      }
      // Covariant reference arrays (e.g. String[] <: Object[], Child[] <: Base[], String[][] <: Cloneable[]),
      // while keeping primitive arrays invariant (int[] </: long[], int[] </: Object[]).
      if (sup.endsWith('[]')) {
        const subElem = sub.slice(0, -2);
        const supElem = sup.slice(0, -2);
        if (this.isPrimitiveType(subElem) || this.isPrimitiveType(supElem)) {
          return subElem === supElem;
        }
        return this.isReferenceSubtype(subElem, supElem, contextClass);
      }
      return false;
    }
    const supers = this.getAllSuperTypeNames(sub, contextClass);
    return supers.has(sup);
  }

  private matchesPhase1Param(argType: string, paramType: string, contextClass?: ParsedJavaClass): boolean {
    const a = this.normalizeSimpleTypeName(argType);
    const p = this.normalizeSimpleTypeName(paramType);
    if (a === 'null') return this.isReferenceType(p);
    if (a === p) return true;
    if (this.isPrimitiveType(a) && this.isPrimitiveType(p)) {
      return this.widensPrimitive(a, p);
    }
    if (this.isReferenceType(a) && this.isReferenceType(p)) {
      return this.isReferenceSubtype(a, p, contextClass);
    }
    return false;
  }

  private matchesPhase2Param(argType: string, paramType: string, contextClass?: ParsedJavaClass): boolean {
    if (this.matchesPhase1Param(argType, paramType, contextClass)) return true;
    const a = this.normalizeSimpleTypeName(argType);
    const p = this.normalizeSimpleTypeName(paramType);
    if (a === 'null') return this.isReferenceType(p);

    // Primitive argument -> boxing -> reference parameter (e.g. int -> Integer / Number / Object)
    if (this.isPrimitiveType(a) && this.isReferenceType(p)) {
      const boxed = JAVA_BOX_MAP[a];
      return !!boxed && this.isReferenceSubtype(boxed, p, contextClass);
    }

    // Reference argument -> unboxing -> primitive parameter (+ optional widening)
    if (this.isReferenceType(a) && this.isPrimitiveType(p)) {
      const unboxed = JAVA_UNBOX_MAP[a];
      return !!unboxed && this.widensPrimitive(unboxed, p);
    }

    return false;
  }

  private isMethodApplicableInPhase(
    method: JavaMethodDecl,
    argTypes: Array<string | null>,
    phase: 1 | 2 | 3,
    contextClass?: ParsedJavaClass
  ): boolean {
    const params = method.parameters;
    const hasVarargs = params.length > 0 && !!params[params.length - 1].isVarargs;

    if (phase === 1 || phase === 2) {
      // Fixed-arity invocation permits both non-varargs and varargs declarations when arg count
      // matches declared parameter count; varargs final param `T...` is checked as `T[]`.
      if (params.length !== argTypes.length) return false;
      for (let i = 0; i < params.length; i++) {
        const aType = argTypes[i];
        if (aType === null) return false;
        const pType = this.getEffectiveParamType(method, i, phase);
        const ok =
          phase === 1
            ? this.matchesPhase1Param(aType, pType, contextClass)
            : this.matchesPhase2Param(aType, pType, contextClass);
        if (!ok) return false;
      }
      return true;
    }

    // Phase 3: Variable-arity invocation (`T...` expands to 0 or more trailing `T` elements)
    if (!hasVarargs) return false;
    const fixedCount = params.length - 1;
    if (argTypes.length < fixedCount) return false;

    for (let i = 0; i < fixedCount; i++) {
      const aType = argTypes[i];
      if (aType === null || !this.matchesPhase2Param(aType, params[i].type, contextClass)) {
        return false;
      }
    }

    const varElemType = params[params.length - 1].type;
    for (let i = fixedCount; i < argTypes.length; i++) {
      const aType = argTypes[i];
      if (aType === null || !this.matchesPhase2Param(aType, varElemType, contextClass)) {
        return false;
      }
    }
    return true;
  }

  private isParamAtLeastAsSpecific(
    typeA: string,
    typeB: string,
    contextClass?: ParsedJavaClass
  ): boolean {
    const a = this.normalizeSimpleTypeName(typeA);
    const b = this.normalizeSimpleTypeName(typeB);
    if (a === b) return true;
    if (this.isPrimitiveType(a) && this.isPrimitiveType(b)) {
      return this.widensPrimitive(a, b);
    }
    if (this.isReferenceType(a) && this.isReferenceType(b)) {
      return this.isReferenceSubtype(a, b, contextClass);
    }
    return false;
  }

  private getEffectiveParamType(method: JavaMethodDecl, index: number, phase: 1 | 2 | 3): string {
    const params = method.parameters;
    if (index < params.length - 1) return params[index].type;
    const last = params[params.length - 1];
    if (!last) return '';
    if (last.isVarargs && phase !== 3) {
      return `${last.type}[]`;
    }
    return last.type;
  }

  private selectMostSpecific(
    applicable: Array<{ method: JavaMethodDecl; ownerClass: ParsedJavaClass }>,
    argCount: number,
    phase: 1 | 2 | 3,
    contextClass?: ParsedJavaClass
  ): Array<{ method: JavaMethodDecl; ownerClass: ParsedJavaClass }> {
    if (applicable.length <= 1) return applicable;

    const strictlyMoreSpecific = (a: JavaMethodDecl, b: JavaMethodDecl): boolean => {
      // In Phase 3, variable-arity calls can omit trailing varargs arguments (including 0-arg calls),
      // so formal parameter positions up to max(argCount, a.params, b.params) must be compared.
      const compareCount =
        phase === 3 ? Math.max(argCount, a.parameters.length, b.parameters.length) : argCount;
      let allLeq = true;
      let anyStrict = false;
      for (let i = 0; i < compareCount; i++) {
        const tA = this.getEffectiveParamType(a, i, phase);
        const tB = this.getEffectiveParamType(b, i, phase);
        const aLessEqB = this.isParamAtLeastAsSpecific(tA, tB, contextClass);
        if (!aLessEqB) {
          allLeq = false;
          break;
        }
        const bLessEqA = this.isParamAtLeastAsSpecific(tB, tA, contextClass);
        if (!bLessEqA) {
          anyStrict = true;
        }
      }
      return allLeq && anyStrict;
    };

    return applicable.filter(
      (cand) => !applicable.some((other) => other !== cand && strictlyMoreSpecific(other.method, cand.method))
    );
  }

  /**
   * Collects methods (or constructors) declared on `targetClass` and, for non-constructors,
   * inherited from superclasses and implemented interfaces. Child overrides shadow ancestor signatures.
   */
  public collectHierarchyMethods(
    targetClass: ParsedJavaClass,
    methodName: string
  ): Array<{ method: JavaMethodDecl; ownerClass: ParsedJavaClass }> {
    const isCtor = methodName === '<init>';
    if (isCtor) {
      return targetClass.methods
        .filter((m) => m.name === '<init>' || m.isConstructor)
        .map((m) => ({ method: m, ownerClass: targetClass }));
    }

    const collected: Array<{ method: JavaMethodDecl; ownerClass: ParsedJavaClass }> = [];
    const seenSignatures = new Set<string>();
    const visitedClasses = new Set<string>();
    const queue: ParsedJavaClass[] = [targetClass];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visitedClasses.has(cur.fullyQualifiedName)) continue;
      visitedClasses.add(cur.fullyQualifiedName);

      for (const m of cur.methods) {
        if (m.name !== methodName || m.isConstructor) continue;
        const sigKey = `${m.name}(${m.parameters.map((p) => (p.isVarargs ? `${p.type}...` : p.type)).join(',')})`;
        if (!seenSignatures.has(sigKey)) {
          seenSignatures.add(sigKey);
          collected.push({ method: m, ownerClass: cur });
        }
      }

      if (cur.superClass) {
        const superRes = this.resolveType(cur, cur.superClass);
        if (superRes.status === 'RESOLVED_INTERNAL' && superRes.targetClass) {
          queue.push(superRes.targetClass);
        }
      }
      for (const iface of cur.interfaces) {
        const ifaceRes = this.resolveType(cur, iface);
        if (ifaceRes.status === 'RESOLVED_INTERNAL' && ifaceRes.targetClass) {
          queue.push(ifaceRes.targetClass);
        }
      }
    }

    return collected;
  }

  private hasExternalSpringDataRepo(targetClass: ParsedJavaClass): boolean {
    let cur: ParsedJavaClass | undefined = targetClass;
    const visited = new Set<string>();
    while (cur && !visited.has(cur.fullyQualifiedName)) {
      visited.add(cur.fullyQualifiedName);
      if (cur.superClass && SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(cur.superClass))) {
        return true;
      }
      if (cur.interfaces.some((i) => SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(i)))) {
        return true;
      }
      if (!cur.superClass) break;
      const nextRes = this.resolveType(cur, cur.superClass);
      cur = nextRes.status === 'RESOLVED_INTERNAL' ? nextRes.targetClass : undefined;
    }
    return false;
  }

  /**
   * Resolves a method or constructor invocation using Java invocation applicability phases
   * (Phase 1 strict -> Phase 2 loose/boxing -> Phase 3 varargs) and most-specific selection,
   * preserving ambiguity/unknown evidence honestly without invalid HIGH confidence upgrades.
   */
  public resolveMethod(
    targetClass: ParsedJavaClass,
    methodName: string,
    argCount?: number,
    argExpressions?: string[],
    sourceClass?: ParsedJavaClass,
    sourceMethod?: JavaMethodDecl,
    precomputedArgTypes?: Array<string | null>
  ): MethodResolutionResult {
    const inferredArgTypes: Array<string | null> =
      precomputedArgTypes ??
      (argExpressions
        ? argExpressions.map((expr) => this.inferArgumentType(expr, sourceClass || targetClass, sourceMethod))
        : []);

    const effectiveArgCount =
      argCount !== undefined ? argCount : argExpressions ? argExpressions.length : undefined;

    const candidates = this.collectHierarchyMethods(targetClass, methodName);
    const candidateSigs = candidates.map((c) => formatJavaMethodSignature(c.method, c.ownerClass.simpleName));

    // Constructor-specific implicit default constructor rule when 0 explicit constructors exist
    if (methodName === '<init>' && candidates.length === 0) {
      if (effectiveArgCount === 0 || effectiveArgCount === undefined) {
        return {
          resolvedSignature: `${targetClass.simpleName}.<init>()`,
          declaringClass: targetClass.simpleName,
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
          applicabilityPhase: 1,
          isStatic: false,
          inferredArgTypes,
        };
      }
      const hasLombokCtor = targetClass.annotations.some((a) =>
        ['NoArgsConstructor', 'AllArgsConstructor', 'RequiredArgsConstructor', 'Data', 'Value'].includes(a)
      );
      if (hasLombokCtor) {
        return {
          resolvedSignature: `${targetClass.simpleName}.<init>(...)`,
          declaringClass: targetClass.simpleName,
          confidence: 'MEDIUM',
          resolutionStatus: 'RESOLVED_INTERNAL',
          isStatic: false,
          inferredArgTypes,
        };
      }
      return {
        confidence: 'LOW',
        resolutionStatus: 'UNRESOLVED',
        unresolvedReason: `Constructor ${targetClass.simpleName}(${effectiveArgCount} args) not found; only implicit no-arg default exists`,
        inferredArgTypes,
      };
    }

    if (candidates.length === 0) {
      // Check Lombok synthetic accessors / builders
      const hasLombok = targetClass.annotations.some((a) =>
        ['Data', 'Getter', 'Setter', 'Builder', 'Value', 'NoArgsConstructor', 'AllArgsConstructor', 'RequiredArgsConstructor'].includes(a)
      );
      if (
        hasLombok &&
        (methodName.startsWith('get') ||
          methodName.startsWith('set') ||
          methodName.startsWith('is') ||
          methodName === 'builder' ||
          methodName === 'build')
      ) {
        return {
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
          isStatic: methodName === 'builder',
          inferredArgTypes,
        };
      }

      // Check Spring Data JPA external repository inheritance (JpaRepository / CrudRepository)
      if (this.hasExternalSpringDataRepo(targetClass) && SPRING_DATA_STANDARD_METHODS.has(methodName)) {
        return {
          resolvedSignature: `${targetClass.superClass || 'JpaRepository'}.${methodName}(...)`,
          confidence: 'MEDIUM',
          resolutionStatus: 'RESOLVED_INTERNAL',
          isStatic: false,
          inferredArgTypes,
        };
      }

      return {
        confidence: 'LOW',
        resolutionStatus: 'UNRESOLVED',
        unresolvedReason: `Method "${methodName}" not declared on "${targetClass.simpleName}" or resolved superclasses`,
        inferredArgTypes,
      };
    }

    const typeContext = sourceClass || targetClass;

    // Every candidate — including single-declaration and unique-arity candidates — must pass
    // through unified arity filtering and ordered JLS invocation applicability validation.
    const arityCompatible =
      effectiveArgCount === undefined
        ? candidates
        : candidates.filter(({ method }) => {
            const hasVarargs =
              method.parameters.length > 0 && !!method.parameters[method.parameters.length - 1].isVarargs;
            return hasVarargs
              ? effectiveArgCount >= method.parameters.length - 1
              : method.parameters.length === effectiveArgCount;
          });

    if (arityCompatible.length === 0) {
      return {
        confidence: 'LOW',
        resolutionStatus: 'UNRESOLVED',
        candidates: candidateSigs,
        unresolvedReason: `No signature of "${targetClass.simpleName}.${methodName}" accepts ${effectiveArgCount} argument(s)`,
        inferredArgTypes,
      };
    }

    // 1. Complete argument-type evidence available (including 0-argument calls):
    //    Ordered JLS invocation applicability: Phase 1 (strict) -> Phase 2 (loose/boxing) -> Phase 3 (varargs)
    const allArgsKnown =
      effectiveArgCount !== undefined &&
      inferredArgTypes.length === effectiveArgCount &&
      inferredArgTypes.every((t) => t !== null);

    if (allArgsKnown && effectiveArgCount !== undefined) {
      for (const phase of [1, 2, 3] as const) {
        const applicable = arityCompatible.filter((cand) =>
          this.isMethodApplicableInPhase(cand.method, inferredArgTypes, phase, typeContext)
        );
        if (applicable.length === 0) continue;

        const best = this.selectMostSpecific(applicable, effectiveArgCount, phase, typeContext);
        if (best.length === 1) {
          const winner = best[0];
          const isStatic = winner.method.snippet.includes('static');
          return {
            method: winner.method,
            resolvedSignature: formatJavaMethodSignature(winner.method, winner.ownerClass.simpleName),
            declaringClass: winner.ownerClass.simpleName,
            confidence: 'HIGH',
            resolutionStatus: 'RESOLVED_INTERNAL',
            applicabilityPhase: phase,
            isStatic,
            candidates: candidateSigs,
            inferredArgTypes,
          };
        }

        // Tie between >= 2 maximally specific candidates in this earliest phase -> AMBIGUOUS!
        const tiedSigs = best.map((b) => formatJavaMethodSignature(b.method, b.ownerClass.simpleName));
        return {
          confidence: 'LOW',
          resolutionStatus: 'AMBIGUOUS',
          applicabilityPhase: phase,
          isAmbiguous: true,
          candidates: tiedSigs,
          unresolvedReason: `Ambiguous overload call "${targetClass.simpleName}.${methodName}(${inferredArgTypes.join(', ')})": tied candidates [${tiedSigs.join('; ')}]`,
          inferredArgTypes,
        };
      }

      const aritySigs = arityCompatible.map((c) => formatJavaMethodSignature(c.method, c.ownerClass.simpleName));
      return {
        confidence: 'LOW',
        resolutionStatus: 'UNRESOLVED',
        candidates: aritySigs,
        unresolvedReason: `No applicable signature of "${targetClass.simpleName}.${methodName}" for inferred argument types (${inferredArgTypes.join(', ')}); compatible-arity candidates [${aritySigs.join('; ')}]`,
        inferredArgTypes,
      };
    }

    // 2. Partial argument-type evidence (at least one known non-null type alongside unknown `null` arg(s)):
    //    Only yield MEDIUM when known argument positions uniquely identify a compatible candidate.
    if (effectiveArgCount !== undefined && inferredArgTypes.some((t) => t !== null)) {
      for (const phase of [1, 2, 3] as const) {
        const partialCompatible = arityCompatible.filter(({ method }) => {
          const hasVarargs =
            method.parameters.length > 0 && !!method.parameters[method.parameters.length - 1].isVarargs;
          if (phase < 3 && method.parameters.length !== effectiveArgCount) return false;
          if (phase === 3 && !hasVarargs) return false;
          for (let i = 0; i < effectiveArgCount; i++) {
            const aType = inferredArgTypes[i];
            if (aType === null) continue;
            const pType = this.getEffectiveParamType(method, i, phase);
            const ok =
              phase === 1
                ? this.matchesPhase1Param(aType, pType, typeContext)
                : this.matchesPhase2Param(aType, pType, typeContext);
            if (!ok) return false;
          }
          return true;
        });

        if (partialCompatible.length === 1) {
          const winner = partialCompatible[0];
          const isStatic = winner.method.snippet.includes('static');
          return {
            method: winner.method,
            resolvedSignature: formatJavaMethodSignature(winner.method, winner.ownerClass.simpleName),
            declaringClass: winner.ownerClass.simpleName,
            confidence: 'MEDIUM',
            resolutionStatus: 'RESOLVED_INTERNAL',
            applicabilityPhase: phase,
            isStatic,
            candidates: candidateSigs,
            inferredArgTypes,
            unresolvedReason: `Resolved via partial argument types (${inferredArgTypes.map((t) => t || '?').join(', ')})`,
          };
        }

        if (partialCompatible.length > 1) {
          const tiedSigs = partialCompatible.map((b) =>
            formatJavaMethodSignature(b.method, b.ownerClass.simpleName)
          );
          return {
            confidence: 'LOW',
            resolutionStatus: 'AMBIGUOUS',
            applicabilityPhase: phase,
            isAmbiguous: true,
            candidates: tiedSigs,
            unresolvedReason: `Ambiguous overload call "${targetClass.simpleName}.${methodName}" with unknown argument type(s) (${inferredArgTypes.map((t) => t || '?').join(', ')}); candidates [${tiedSigs.join('; ')}]`,
            inferredArgTypes,
          };
        }
      }

      const aritySigs = arityCompatible.map((c) => formatJavaMethodSignature(c.method, c.ownerClass.simpleName));
      return {
        confidence: 'LOW',
        resolutionStatus: 'UNRESOLVED',
        candidates: aritySigs,
        unresolvedReason: `No signature of "${targetClass.simpleName}.${methodName}" compatible with known partial argument types (${inferredArgTypes.map((t) => t || '?').join(', ')})`,
        inferredArgTypes,
      };
    }

    // 3. Unknown argument types (`argCount > 0` with all `null`, or unavailable `argExpressions`):
    //    Cannot verify parameter applicability statically; never claim proven HIGH applicability from arity alone.
    const aritySigs = arityCompatible.map((c) => formatJavaMethodSignature(c.method, c.ownerClass.simpleName));
    if (arityCompatible.length === 1) {
      return {
        confidence: 'LOW',
        resolutionStatus: 'UNRESOLVED',
        candidates: aritySigs,
        unresolvedReason: `Argument type(s) unknown for candidate [${aritySigs[0]}]; parameter applicability cannot be statically verified`,
        inferredArgTypes,
      };
    }

    return {
      confidence: 'LOW',
      resolutionStatus: 'AMBIGUOUS',
      isAmbiguous: true,
      candidates: aritySigs,
      unresolvedReason: `Ambiguous overload call "${targetClass.simpleName}.${methodName}" with unknown argument types across ${aritySigs.length} candidates [${aritySigs.join('; ')}]`,
      inferredArgTypes,
    };
  }
}

// ============================================================================
// 6. HIGH-FIDELITY ARCHITECTURE GRAPH BUILDER
// ============================================================================

export interface JavaAnalysisOutput {
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  externalDependencies: ExternalDependencyItem[];
  unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }>;
  parsedPoms: ParsedPom[];
  parsedClasses: ParsedJavaClass[];
  callResolutions?: JavaCallResolutionRecord[];
  executionHints?: ExecutionFlowMethodHint[];
}

function formatComponentName(name: string): string {
  return name
    .replace(/[-_.]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

// ============================================================================
// 5b. SPRING BOOT ANNOTATION, PROPERTY & CALL HELPERS
// ============================================================================

const JPA_RELATION_ANNOTATIONS = new Set([
  'OneToMany',
  'ManyToOne',
  'ManyToMany',
  'OneToOne',
  'Embedded',
]);

const SPRING_MANAGED_STEREOTYPES = new Set([
  'RestController',
  'Controller',
  'Service',
  'Repository',
  'Component',
  'Configuration',
  'SpringBootApplication',
  'DubboService',
]);

function extractAnnotationAttr(raw: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const keyRe = new RegExp(`\\b${key}\\s*=\\s*"([^"]+)"`);
    const km = raw.match(keyRe);
    if (km) return km[1].trim();
  }
  // Positional single-string argument: @Annotation("value")
  const openIdx = raw.indexOf('(');
  if (openIdx !== -1) {
    const inner = raw.slice(openIdx + 1, raw.lastIndexOf(')')).trim();
    const posMatch = inner.match(/^"([^"]+)"$/);
    if (posMatch) return posMatch[1].trim();
  }
  return undefined;
}

function extractAnnotationStringList(raw: string, keys: string[]): { literals: string[]; rawExprs: string[] } {
  const literals: string[] = [];
  const rawExprs: string[] = [];
  const openIdx = raw.indexOf('(');
  if (openIdx === -1) return { literals, rawExprs };
  const closeIdx = raw.lastIndexOf(')');
  const inner = closeIdx > openIdx ? raw.slice(openIdx + 1, closeIdx).trim() : raw.slice(openIdx + 1).trim();
  if (!inner) return { literals, rawExprs };

  for (const key of keys) {
    const arrStartRe = new RegExp(`\\b${key}\\s*=\\s*\\{`);
    const am = arrStartRe.exec(inner);
    if (am) {
      const braceStart = am.index + am[0].length - 1;
      let bDepth = 0;
      let inStr = false;
      let braceEnd = -1;
      for (let bi = braceStart; bi < inner.length; bi++) {
        const ch = inner[bi];
        if (inStr) {
          if (ch === '\\') { bi++; continue; }
          if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{') bDepth++;
        else if (ch === '}') {
          bDepth--;
          if (bDepth === 0) {
            braceEnd = bi;
            break;
          }
        }
      }
      const arrContent = braceEnd > braceStart ? inner.slice(braceStart + 1, braceEnd) : inner.slice(braceStart + 1);
      for (const part of splitJavaArguments(arrContent)) {
        const strM = part.trim().match(/^"([^"]+)"$/);
        if (strM) literals.push(strM[1].trim());
        else if (part.trim()) rawExprs.push(part.trim());
      }
      return { literals, rawExprs };
    }
    const singleRe = new RegExp(`\\b${key}\\s*=\\s*([^,}]+|\\$\\{[^}]+\\})`);
    const sm = inner.match(singleRe);
    if (sm) {
      const val = sm[1].trim();
      const strM = val.match(/^"([^"]+)"$/);
      if (strM) literals.push(strM[1].trim());
      else if (val) rawExprs.push(val);
      return { literals, rawExprs };
    }
  }

  // Positional @KafkaListener("topic") or @Bean({"a", "b"})
  if (!inner.includes('=')) {
    const cleaned = inner.startsWith('{') && inner.endsWith('}') ? inner.slice(1, -1) : inner;
    for (const part of splitJavaArguments(cleaned)) {
      const strM = part.trim().match(/^"([^"]+)"$/);
      if (strM) literals.push(strM[1].trim());
      else if (part.trim()) rawExprs.push(part.trim());
    }
  }
  return { literals, rawExprs };
}

function parseSpringConfigProperties(files: Array<{ path: string; content: string }>): Record<string, string> {
  const props: Record<string, string> = {};
  for (const f of files) {
    const lower = f.path.toLowerCase();
    if (lower.endsWith('.properties')) {
      for (const line of f.content.split('\n')) {
        const t = line.trim();
        if (!t || t.startsWith('#') || t.startsWith('!')) continue;
        const eq = t.indexOf('=');
        if (eq > 0) {
          props[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
        }
      }
    } else if (lower.endsWith('application.yml') || lower.endsWith('application.yaml')) {
      const stack: Array<{ indent: number; key: string }> = [];
      for (const rawLine of f.content.split('\n')) {
        const cleanLine = rawLine.replace(/#.*$/, '');
        if (!cleanLine.trim() || cleanLine.trim().startsWith('-')) continue;
        const indent = rawLine.search(/\S/);
        const kv = cleanLine.trim().match(/^([A-Za-z0-9_.\-]+)\s*:\s*(.*)$/);
        if (!kv) continue;
        while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
          stack.pop();
        }
        const key = kv[1].trim();
        const val = kv[2].trim().replace(/^['"]|['"]$/g, '');
        stack.push({ indent, key });
        if (val) {
          props[stack.map((s) => s.key).join('.')] = val;
        }
      }
    }
  }
  return props;
}

function resolveSpringTokenValue(
  expr: string,
  constants: Record<string, string>,
  springProps: Record<string, string>
): { resolved?: string; kind: 'literal' | 'constant' | 'property' | 'unresolved' } {
  const trimmed = expr.trim();
  const strLit = trimmed.match(/^"([^"]+)"$/);
  const raw = strLit ? strLit[1] : trimmed;

  // Placeholder ${prop:default}
  const ph = raw.match(/^\$\{([^}:]+)(?::([^}]*))?\}$/);
  if (ph) {
    const key = ph[1].trim();
    const defVal = ph[2]?.trim();
    if (springProps[key]) return { resolved: springProps[key], kind: 'property' };
    if (defVal) return { resolved: defVal, kind: 'property' };
    return { kind: 'unresolved' };
  }

  if (strLit) return { resolved: raw, kind: 'literal' };

  const constKey = trimmed.includes('.') ? trimmed.split('.').pop()!.trim() : trimmed;
  if (constants[constKey]) {
    const cVal = constants[constKey];
    const nestedPh = cVal.match(/^\$\{([^}:]+)(?::([^}]*))?\}$/);
    if (nestedPh) {
      const k = nestedPh[1].trim();
      const d = nestedPh[2]?.trim();
      if (springProps[k]) return { resolved: springProps[k], kind: 'property' };
      if (d) return { resolved: d, kind: 'property' };
      return { kind: 'unresolved' };
    }
    return { resolved: cVal, kind: 'constant' };
  }
  return { kind: 'unresolved' };
}

function parseUrlTargetInfo(urlStr: string): { host: string; isExternal: boolean; isPlaceholderOnly: boolean } {
  const clean = urlStr.trim();
  if (!clean || /^\$\{[^}]+\}$/.test(clean)) {
    return { host: '', isExternal: false, isPlaceholderOnly: true };
  }
  const withoutProto = clean.replace(/^https?:\/\//i, '');
  const hostPort = withoutProto.split('/')[0] || '';
  const host = hostPort.split(':')[0].trim().toLowerCase();
  if (!host || host.includes('${')) {
    return { host: '', isExternal: false, isPlaceholderOnly: true };
  }
  const isExternal = host.includes('.') && !host.endsWith('.local') && !host.endsWith('.internal') && host !== 'localhost' && host !== '127.0.0.1';
  return { host, isExternal, isPlaceholderOnly: false };
}

/**
 * Executes static analysis on Java and Maven files across an entire repository,
 * producing concrete ArchitectureEntities, high-fidelity ArchitectureRelationships,
 * and exact SourceEvidence.
 */
export function analyzeJavaMavenCodebase(
  files: Array<{ path: string; content: string; isBinary?: boolean }>,
  existingEntityMap?: Map<string, ArchitectureEntity>
): JavaAnalysisOutput {
  const entities: ArchitectureEntity[] = [];
  const relationships: ArchitectureRelationship[] = [];
  const externalDependencies: ExternalDependencyItem[] = [];
  const unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }> = [];
  const callResolutions: JavaCallResolutionRecord[] = [];
  const executionHints: ExecutionFlowMethodHint[] = [];

  const entityMap = new Map<string, ArchitectureEntity>(existingEntityMap || []);
  const classToEntityId = new Map<string, string>(); // FQCN -> entityId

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
  ) => {
    if (sourceId === targetId) return;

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
      if (confidence === 'HIGH' && existingRel.confidence !== 'HIGH') {
        existingRel.confidence = 'HIGH';
        if (existingRel.sourceEvidence) existingRel.sourceEvidence.confidence = 'HIGH';
      }
      if (derivedState === 'CONFIRMED' && existingRel.relationshipState !== 'CONFIRMED') {
        existingRel.relationshipState = 'CONFIRMED';
        if (existingRel.sourceEvidence) existingRel.sourceEvidence.relationshipState = 'CONFIRMED';
      }
      return;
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

    relationships.push({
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
    });
  };

  // --------------------------------------------------------------------------
  // STEP 1: Parse Maven POMs & Module Hierarchy
  // --------------------------------------------------------------------------
  const pomFiles = files.filter((f) => f.path.toLowerCase().endsWith('pom.xml'));
  const parsedPoms: ParsedPom[] = [];
  const moduleByArtifactId = new Map<string, { modId: string; pom: ParsedPom }>();

  for (const pomFile of pomFiles) {
    const parsed = parseMavenPom(pomFile.path, pomFile.content);
    parsedPoms.push(parsed);

    // Track unresolved POM expressions
    for (const unres of parsed.unresolvedProperties) {
      unresolvedSymbols.push({
        symbol: `\${${unres}}`,
        sourceFile: pomFile.path,
        reason: 'Unresolved Maven property expression in POM configuration',
      });
    }
  }

  // Find root / aggregator POMs (those declaring <modules>)
  for (const pom of parsedPoms) {
    if (pom.modules.length > 0) {
      const parentId = sanitizeId(pom.coordinates.artifactId || 'maven-root');
      registerEntity({
        id: parentId,
        name: formatComponentName(pom.coordinates.artifactId),
        type: 'Application',
        technology: 'Maven Multi-Module Project',
        source: 'Detected',
        description: `Maven aggregator project with ${pom.modules.length} modules defined in ${pom.filePath}`,
        metadata: {
          filePath: pom.filePath,
          isParentPom: true,
          groupId: pom.coordinates.groupId,
          artifactId: pom.coordinates.artifactId,
          version: pom.coordinates.version,
          javaVersion: pom.javaVersion,
          modulesCount: pom.modules.length,
        },
      });

      for (let mi = 0; mi < pom.modules.length; mi++) {
        const modName = pom.modules[mi];
        const modPath = pom.modulePaths[mi];
        const modId = sanitizeId(modName.split('/').pop() || modName);

        registerEntity({
          id: modId,
          name: formatComponentName(modName.split('/').pop() || modName),
          type: 'Module',
          technology: 'Maven Module',
          source: 'Detected',
          description: `Maven sub-module "${modName}" declared in ${pom.filePath}`,
          metadata: {
            filePath: `${pom.filePath}#${modName}`,
            modulePath: modPath,
            parent: parentId,
          },
        });

        // Application -[CONTAINS]-> Module
        registerRel(
          parentId,
          modId,
          'CONTAINS',
          'Maven Project Structure',
          pom.filePath,
          `<module>${modName}</module>`,
          1,
          'Maven POM Hierarchy Parser',
          'HIGH',
          'RESOLVED_INTERNAL'
        );

        moduleByArtifactId.set(modId, { modId, pom });
        moduleByArtifactId.set(modName.split('/').pop() || modName, { modId, pom });
      }
    } else {
      // Single module or child module
      const modId = sanitizeId(pom.coordinates.artifactId);
      moduleByArtifactId.set(modId, { modId, pom });
      moduleByArtifactId.set(pom.coordinates.artifactId, { modId, pom });
    }
  }

  // Second pass on POMs: resolve inter-module dependencies and external dependencies
  for (const pom of parsedPoms) {
    const currentModId = sanitizeId(pom.coordinates.artifactId);

    for (const dep of pom.dependencies) {
      const depArtifact = dep.artifactId;
      const isInternal = moduleByArtifactId.has(depArtifact) || moduleByArtifactId.has(sanitizeId(depArtifact));

      if (isInternal) {
        const targetMod = (moduleByArtifactId.get(depArtifact) || moduleByArtifactId.get(sanitizeId(depArtifact)))!;
        if (targetMod.modId !== currentModId) {
          // Emits DEPENDS_ON_MODULE / DEPENDS_ON edge
          registerRel(
            currentModId,
            targetMod.modId,
            'DEPENDS_ON_MODULE',
            'Maven POM Dependency',
            pom.filePath,
            dep.snippet || `<dependency>\n  <groupId>${dep.groupId}</groupId>\n  <artifactId>${dep.artifactId}</artifactId>\n</dependency>`,
            dep.line || 1,
            'Maven Dependency Parser',
            'HIGH',
            'RESOLVED_INTERNAL'
          );
        }
      } else {
        // External Library
        externalDependencies.push({
          name: `${dep.groupId}:${dep.artifactId}`,
          version: dep.version || dep.rawVersion || 'managed',
          manifest: pom.filePath,
          type: `maven-${dep.scope || 'compile'}`,
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // STEP 2: Parse Java Source Files & Extract Classes
  // --------------------------------------------------------------------------
  const javaFiles = files.filter((f) => f.path.toLowerCase().endsWith('.java') && !f.isBinary);
  const parsedClasses: ParsedJavaClass[] = [];

  for (const jf of javaFiles) {
    const fileClasses = parseJavaSource(jf.path, jf.content);
    for (const fc of fileClasses) {
      parsedClasses.push(fc);
    }
  }

  // Build Symbol Resolver & Spring Boot Config / Bean Registry
  const resolver = new JavaSymbolResolver(parsedClasses);
  const springProps = parseSpringConfigProperties(files);

  // --------------------------------------------------------------------------
  // STEP 3: Register Java Architecture Entities
  // --------------------------------------------------------------------------
  // Pre-calculate simple name frequencies to disambiguate package collisions (JAVA-07, NEG-01)
  const simpleNameCounts = new Map<string, number>();
  for (const cls of parsedClasses) {
    const isTest = cls.filePath.toLowerCase().includes('/test/') || cls.filePath.toLowerCase().startsWith('test/');
    if (isTest) continue;
    simpleNameCounts.set(cls.simpleName, (simpleNameCounts.get(cls.simpleName) || 0) + 1);
  }

  const computeClassEntityId = (cls: ParsedJavaClass): string => {
    const count = simpleNameCounts.get(cls.simpleName) || 1;
    if (count > 1) {
      const pkgSegments = cls.packageName.split('.').filter(Boolean);
      const pkgToken = pkgSegments.length > 0 ? pkgSegments[pkgSegments.length - 1] : 'pkg';
      return sanitizeId(`${pkgToken}-${cls.simpleName}`);
    }
    return sanitizeId(cls.simpleName);
  };

  const computeClassDisplayName = (cls: ParsedJavaClass): string => {
    const count = simpleNameCounts.get(cls.simpleName) || 1;
    if (count > 1) {
      const pkgSegments = cls.packageName.split('.').filter(Boolean);
      const pkgToken = pkgSegments.length > 0 ? pkgSegments[pkgSegments.length - 1] : 'pkg';
      return `${cls.simpleName} (${pkgToken})`;
    }
    return cls.simpleName;
  };

  const getTargetEntityId = (targetClass: ParsedJavaClass): string => {
    return classToEntityId.get(targetClass.fullyQualifiedName) || computeClassEntityId(targetClass);
  };

  for (const cls of parsedClasses) {
    const isTest = cls.filePath.toLowerCase().includes('/test/') || cls.filePath.toLowerCase().startsWith('test/');
    if (isTest) continue; // Tests remain in inventory, excluded from Level 2 production entities

    const classId = computeClassEntityId(cls);
    const displayName = computeClassDisplayName(cls);
    const lowerPath = cls.filePath.toLowerCase();
    const hasServiceAnno = cls.annotations.includes('Service');
    const hasControllerAnno = cls.annotations.includes('RestController') || cls.annotations.includes('Controller');
    const hasRepoAnno =
      cls.annotations.includes('Repository') ||
      (cls.superClass && SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(cls.superClass))) ||
      cls.interfaces.some((iface) => SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(iface)));
    const hasConfigAnno = cls.annotations.includes('Configuration');
    const hasComponentAnno = cls.annotations.includes('Component') && !hasControllerAnno && !hasServiceAnno && !hasRepoAnno && !hasConfigAnno;
    const hasFeignClientAnno = cls.annotations.includes('FeignClient');
    const hasDubboService = cls.annotations.includes('DubboService') || (cls.annotations.includes('Service') && cls.imports.some((i) => i.importedSymbol.includes('dubbo')));
    const hasBootApp = cls.annotations.includes('SpringBootApplication');
    const hasEntityAnno = cls.annotations.some((a) =>
      ['Entity', 'Table', 'Embeddable', 'MappedSuperclass', 'Document', 'Data', 'Value'].includes(a)
    );
    const isDataModelPath = /(?:^|\/)(?:entity|entities|dto|dtos|model|models|pojo|domain|schemas?)(?:\/|$)/.test(lowerPath);
    const isSpringStereotype =
      hasControllerAnno || hasServiceAnno || hasRepoAnno || hasComponentAnno || hasConfigAnno || hasBootApp || hasFeignClientAnno;
    const springFramework = isSpringStereotype ? 'Spring Boot' : undefined;

    // Link class to its enclosing Maven module if available
    let enclosingModuleId: string | undefined;
    for (const [, info] of moduleByArtifactId.entries()) {
      const pomDir = info.pom.filePath.includes('/') ? info.pom.filePath.substring(0, info.pom.filePath.lastIndexOf('/')) : '';
      if (pomDir && cls.filePath.startsWith(`${pomDir}/`)) {
        enclosingModuleId = info.modId;
        break;
      }
    }

    if (hasControllerAnno) {
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Service',
        technology: 'Java / Spring Boot REST Controller',
        source: 'Detected',
        description: `Spring Boot REST Controller handling web requests in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'controller',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          ...(springFramework ? { framework: springFramework } : {}),
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          description: `Spring Boot REST Controller "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Java AST Class Declaration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasServiceAnno || hasDubboService) {
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Service',
        technology: hasDubboService ? 'Java / Apache Dubbo Service' : 'Java / Spring Boot Service',
        source: 'Detected',
        description: `Java business logic service component in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'service',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          ...(springFramework ? { framework: springFramework } : {}),
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          description: `Java Service Component "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Java AST Class Declaration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasRepoAnno) {
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Service',
        technology: 'Spring Data JPA Repository',
        source: 'Detected',
        description: `Spring Data JPA data access repository in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'repository',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          ...(springFramework ? { framework: springFramework } : {}),
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          description: `Spring Data JPA Repository "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Java AST Class Declaration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasFeignClientAnno) {
      const feignRaw = cls.rawAnnotations?.find((a) => a.name === 'FeignClient')?.raw || '';
      const feignName = extractAnnotationAttr(feignRaw, ['name', 'value']) || cls.simpleName;
      const feignUrl = extractAnnotationAttr(feignRaw, ['url']) || '';
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Module',
        technology: 'Spring Cloud OpenFeign Client',
        source: 'Detected',
        description: `Declarative Feign HTTP client "${cls.simpleName}" targeting "${feignName}" in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'feign_client',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          framework: 'Spring Boot',
          feignTargetName: feignName,
          feignTargetUrl: feignUrl || undefined,
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          symbol: cls.fullyQualifiedName,
          snippet: cls.snippet,
          description: `Spring OpenFeign Client "${cls.simpleName}" -> "${feignName}"`,
          method: 'Spring Boot @FeignClient Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasConfigAnno) {
      const declaredBeans = cls.methods
        .filter((m) => m.annotations.includes('Bean'))
        .map((m) => {
          const beanRaw = m.rawAnnotations?.find((a) => a.name === 'Bean')?.raw || '';
          const beanName = extractAnnotationAttr(beanRaw, ['name', 'value']) || m.name;
          return `${beanName}:${m.returnType}`;
        });
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Module',
        technology: 'Java / Spring Configuration',
        source: 'Detected',
        description: `Spring @Configuration bean factory "${cls.simpleName}" in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'config',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          framework: 'Spring Boot',
          beanDefinitions: declaredBeans,
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          symbol: cls.fullyQualifiedName,
          snippet: cls.snippet,
          description: `Spring @Configuration "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Spring Boot @Configuration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasComponentAnno) {
      const isConfigProps = cls.annotations.includes('ConfigurationProperties');
      registerEntity({
        id: classId,
        name: displayName,
        type: isConfigProps ? 'Module' : 'Service',
        technology: isConfigProps ? 'Java / Spring Configuration Properties' : 'Java / Spring Boot Component',
        source: 'Detected',
        description: `Spring @Component "${cls.simpleName}" in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: isConfigProps ? 'config' : 'component',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          framework: 'Spring Boot',
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          symbol: cls.fullyQualifiedName,
          snippet: cls.snippet,
          description: `Spring @Component "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Spring Boot @Component Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasBootApp) {
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Application',
        technology: 'Spring Boot Application Entrypoint',
        source: 'Detected',
        description: `Spring Boot application entrypoint "${cls.simpleName}" in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'entrypoint',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          description: `Spring Boot Entrypoint "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Java AST Class Declaration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else if (hasEntityAnno || isDataModelPath || cls.kind === 'record') {
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Module',
        technology: 'Java Domain Entity / DTO',
        source: 'Detected',
        description: `Java domain model / DTO "${cls.simpleName}" in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: 'entity',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          description: `Java Domain Entity / DTO "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Java AST Class Declaration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    } else {
      // Non-stereotype Java class, interface, or enum: model as Module code artifact rather than assuming runtime service
      registerEntity({
        id: classId,
        name: displayName,
        type: 'Module',
        technology: `Java ${cls.kind.toUpperCase()}`,
        source: 'Detected',
        description: `Java ${cls.kind} "${cls.simpleName}" in ${cls.filePath}`,
        metadata: {
          filePath: cls.filePath,
          className: cls.simpleName,
          packageName: cls.packageName,
          role: cls.kind === 'interface' ? 'interface' : 'module',
          kind: cls.kind,
          annotations: cls.annotations,
          language: 'Java',
          ...(springFramework ? { framework: springFramework } : {}),
          line: cls.startLine,
          endLine: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          enclosingModule: enclosingModuleId,
        },
        sourceEvidence: {
          file: cls.filePath,
          line: cls.startLine,
          lineEnd: cls.endLine,
          lineRange: cls.lineRange,
          snippet: cls.snippet,
          description: `Java ${cls.kind} "${cls.simpleName}" in ${cls.filePath}`,
          method: 'Java AST Class Declaration Parser',
          confidence: 'HIGH',
          resolutionStatus: 'RESOLVED_INTERNAL',
        },
      });
      classToEntityId.set(cls.fullyQualifiedName, classId);
      if ((simpleNameCounts.get(cls.simpleName) || 0) === 1) {
        classToEntityId.set(cls.simpleName, classId);
      }
    }

    // Link enclosing Maven module -[CONTAINS]-> Class/Service
    if (enclosingModuleId && enclosingModuleId !== classId) {
      registerRel(
        enclosingModuleId,
        classId,
        'CONTAINS',
        'Maven Module Packaging',
        cls.filePath,
        cls.snippet,
        cls.startLine,
        'Java Maven Module Binder',
        'HIGH',
        'RESOLVED_INTERNAL',
        cls.endLine,
        cls.lineRange
      );
    }
  }

  // --------------------------------------------------------------------------
  // STEP 3.5: Build Spring Bean Registry & @Bean Factory Metadata
  // --------------------------------------------------------------------------
  interface SpringBeanCandidate {
    cls: ParsedJavaClass;
    entityId: string;
    beanNames: string[];
    isPrimary: boolean;
  }
  const interfaceImplementers = new Map<string, SpringBeanCandidate[]>();
  const beansByReturnType = new Map<string, Array<{ beanName: string; configCls: ParsedJavaClass; configEntityId: string; implCls?: ParsedJavaClass; method: JavaMethodDecl; isPrimary: boolean }>>();

  for (const cls of parsedClasses) {
    const isTest = cls.filePath.toLowerCase().includes('/test/') || cls.filePath.toLowerCase().startsWith('test/');
    if (isTest) continue;
    const isSpringBean = cls.annotations.some((a) => SPRING_MANAGED_STEREOTYPES.has(a));
    const clsEntityId = classToEntityId.get(cls.fullyQualifiedName) || sanitizeId(cls.simpleName);
    const isPrimary = cls.annotations.includes('Primary');

    if (isSpringBean && cls.kind === 'class') {
      const explicitNames: string[] = [];
      for (const a of cls.rawAnnotations || []) {
        if (['Service', 'Component', 'Repository', 'Controller', 'RestController', 'Qualifier'].includes(a.name)) {
          const val = extractAnnotationAttr(a.raw, ['value', 'name']);
          if (val) explicitNames.push(val);
        }
      }
      const defaultBeanName = cls.simpleName.charAt(0).toLowerCase() + cls.simpleName.slice(1);
      const candidate: SpringBeanCandidate = {
        cls,
        entityId: clsEntityId,
        beanNames: Array.from(new Set([defaultBeanName, cls.simpleName, ...explicitNames])),
        isPrimary,
      };
      for (const iface of cls.interfaces) {
        const cleanIface = cleanJavaTypeName(iface);
        if (!interfaceImplementers.has(cleanIface)) interfaceImplementers.set(cleanIface, []);
        interfaceImplementers.get(cleanIface)!.push(candidate);
      }
    }

    // Extract @Bean factory definitions from @Configuration / Spring classes
    if (cls.annotations.includes('Configuration') || isSpringBean) {
      for (const m of cls.methods) {
        if (!m.annotations.includes('Bean')) continue;
        const beanRaw = m.rawAnnotations?.find((a) => a.name === 'Bean')?.raw || '';
        const explicitBeanName = extractAnnotationAttr(beanRaw, ['name', 'value']) || m.name;
        const retType = cleanJavaTypeName(m.returnType);
        if (!retType || retType === 'void') continue;

        let implCls: ParsedJavaClass | undefined;
        const retRes = resolver.resolveType(cls, retType);
        if (retRes.status === 'RESOLVED_INTERNAL' && retRes.targetClass && retRes.targetClass.kind === 'class') {
          implCls = retRes.targetClass;
        } else {
          // Inspect `return new ConcreteImpl(...)` or constructor call sites inside @Bean method
          for (const cs of m.callSites) {
            if (cs.isConstructor && cs.constructedType) {
              const implRes = resolver.resolveType(cls, cs.constructedType);
              if (implRes.status === 'RESOLVED_INTERNAL' && implRes.targetClass) {
                implCls = implRes.targetClass;
                break;
              }
            }
          }
        }

        if (!beansByReturnType.has(retType)) beansByReturnType.set(retType, []);
        beansByReturnType.get(retType)!.push({
          beanName: explicitBeanName,
          configCls: cls,
          configEntityId: clsEntityId,
          implCls,
          method: m,
          isPrimary: m.annotations.includes('Primary'),
        });
      }
    }
  }

  const resolveSpringInjectionTarget = (
    ownerCls: ParsedJavaClass,
    rawTypeName: string,
    qualifierName?: string
  ): {
    targetEntityId?: string;
    status: SymbolResolutionStatus;
    confidence: EvidenceConfidence;
    state: RelationshipState;
    protocolDetail: string;
    reason?: string;
  } => {
    const cleanType = cleanJavaTypeName(rawTypeName);
    const directRes = resolver.resolveType(ownerCls, cleanType);
    if (directRes.status === 'RESOLVED_INTERNAL' && directRes.targetClass) {
      const targetCls = directRes.targetClass;
      // If injecting a concrete class, repo, or @FeignClient interface, resolve directly
      if (
        targetCls.kind !== 'interface' ||
        targetCls.annotations.includes('Repository') ||
        targetCls.annotations.includes('FeignClient') ||
        (targetCls.superClass && SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(targetCls.superClass))) ||
        targetCls.interfaces.some((i) => SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(i)))
      ) {
        return {
          targetEntityId: getTargetEntityId(targetCls),
          status: 'RESOLVED_INTERNAL',
          confidence: 'HIGH',
          state: 'CONFIRMED',
          protocolDetail: 'Concrete Spring Bean',
        };
      }

      // Interface injection: check @Bean definitions first, then implementing Spring beans
      const beanMatches = beansByReturnType.get(cleanType) || [];
      const implMatches = interfaceImplementers.get(cleanType) || [];

      if (qualifierName) {
        const qBean = beanMatches.find((b) => b.beanName === qualifierName && b.implCls);
        if (qBean && qBean.implCls) {
          return {
            targetEntityId: getTargetEntityId(qBean.implCls),
            status: 'RESOLVED_INTERNAL',
            confidence: 'HIGH',
            state: 'CONFIRMED',
            protocolDetail: `Spring @Qualifier("${qualifierName}") -> @Bean`,
          };
        }
        const qImpl = implMatches.find((c) => c.beanNames.includes(qualifierName));
        if (qImpl) {
          return {
            targetEntityId: qImpl.entityId,
            status: 'RESOLVED_INTERNAL',
            confidence: 'HIGH',
            state: 'CONFIRMED',
            protocolDetail: `Spring @Qualifier("${qualifierName}")`,
          };
        }
      }

      const primaryBean = beanMatches.find((b) => b.isPrimary && b.implCls);
      if (primaryBean?.implCls) {
        return {
          targetEntityId: getTargetEntityId(primaryBean.implCls),
          status: 'RESOLVED_INTERNAL',
          confidence: 'HIGH',
          state: 'CONFIRMED',
          protocolDetail: 'Spring @Primary @Bean',
        };
      }

      const internalBeanImpls = beanMatches.filter((b) => b.implCls);
      if (internalBeanImpls.length === 1 && internalBeanImpls[0].implCls) {
        return {
          targetEntityId: getTargetEntityId(internalBeanImpls[0].implCls),
          status: 'RESOLVED_INTERNAL',
          confidence: 'HIGH',
          state: 'CONFIRMED',
          protocolDetail: `Spring @Bean (${internalBeanImpls[0].configCls.simpleName}.${internalBeanImpls[0].method.name})`,
        };
      }

      const primaryImpl = implMatches.find((c) => c.isPrimary);
      if (primaryImpl) {
        return {
          targetEntityId: primaryImpl.entityId,
          status: 'RESOLVED_INTERNAL',
          confidence: 'HIGH',
          state: 'CONFIRMED',
          protocolDetail: 'Spring @Primary Bean',
        };
      }

      if (implMatches.length === 1) {
        return {
          targetEntityId: implMatches[0].entityId,
          status: 'RESOLVED_INTERNAL',
          confidence: 'MEDIUM',
          state: 'INFERRED',
          protocolDetail: 'Spring Interface Single-Implementer Inference',
        };
      }

      if (implMatches.length > 1) {
        return {
          targetEntityId: getTargetEntityId(targetCls),
          status: 'AMBIGUOUS',
          confidence: 'LOW',
          state: 'UNRESOLVED',
          protocolDetail: 'Ambiguous Multi-Bean Interface Injection',
          reason: `Ambiguous dependency injection: Multiple Spring beans implement "${cleanType}" (${implMatches.map((m) => m.cls.simpleName).join(', ')}) without @Qualifier or @Primary`,
        };
      }

      return {
        targetEntityId: getTargetEntityId(targetCls),
        status: 'RESOLVED_INTERNAL',
        confidence: 'MEDIUM',
        state: 'INFERRED',
        protocolDetail: 'Java Interface Reference',
      };
    }
    return {
      status: 'UNRESOLVED',
      confidence: 'LOW',
      state: 'UNRESOLVED',
      protocolDetail: 'Unresolved External/Missing Bean Type',
      reason: `Dependency type "${cleanType}" could not be resolved to an internal component`,
    };
  };

  const ensureExternalOrInternalHttpTarget = (
    rawNameOrUrl: string,
    sourceId: string,
    filePath: string,
    snippet: string,
    line: number,
    methodLabel: string,
    protocol: string,
    symbol: string,
    explicitConfidence?: EvidenceConfidence,
    explicitState?: RelationshipState
  ): { targetId?: string; isInternal: boolean; resolved: boolean } => {
    const info = parseUrlTargetInfo(rawNameOrUrl);
    if (info.isPlaceholderOnly) {
      unresolvedSymbols.push({
        symbol,
        sourceFile: filePath,
        reason: `Dynamic or unresolved target URL/service expression "${rawNameOrUrl}" at line ${line}`,
      });
      return { isInternal: false, resolved: false };
    }

    const stripSpringServiceSuffix = (s: string): string =>
      s.replace(/(?:restcontroller|controller|service|svc|api|app|ms|ctrl|client)$/i, '');
    const candidateKey = (info.host || rawNameOrUrl).toLowerCase().replace(/[^a-z0-9]/g, '');
    const candidateStem = stripSpringServiceSuffix(candidateKey);
    // Match against existing internal Service / Application entities (excluding source itself)
    const internalMatch = Array.from(entityMap.values()).find((ent) => {
      if (ent.id === sourceId) return false;
      if (ent.type !== 'Service' && ent.type !== 'Application') return false;
      const entNorm = ent.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const idNorm = ent.id.toLowerCase().replace(/[^a-z0-9]/g, '');
      const entStem = stripSpringServiceSuffix(entNorm);
      return (
        (entNorm && (entNorm === candidateKey || entNorm.includes(candidateKey) || candidateKey.includes(entNorm))) ||
        (idNorm && (idNorm === candidateKey || idNorm.includes(candidateKey))) ||
        (!info.isExternal && candidateStem.length >= 3 && entStem.length >= 3 && entStem === candidateStem)
      );
    });

    if (internalMatch) {
      registerRel(
        sourceId,
        internalMatch.id,
        'CALLS',
        protocol,
        filePath,
        snippet,
        line,
        methodLabel,
        explicitConfidence || 'HIGH',
        'RESOLVED_INTERNAL',
        line,
        `${line}`,
        undefined,
        explicitState || 'CONFIRMED',
        symbol
      );
      return { targetId: internalMatch.id, isInternal: true, resolved: true };
    }

    const extLabel = info.host || rawNameOrUrl.trim();
    const extId = sanitizeId(`ext-${extLabel}`);
    registerEntity({
      id: extId,
      name: extLabel,
      type: 'External System',
      technology: protocol,
      source: 'Detected',
      description: `External HTTP dependency "${extLabel}" referenced by ${sourceId} in ${filePath}`,
      metadata: {
        filePath,
        host: extLabel,
        url: rawNameOrUrl,
        framework: 'Spring Boot',
        line,
      },
      sourceEvidence: {
        file: filePath,
        line,
        lineEnd: line,
        lineRange: `${line}`,
        symbol,
        snippet,
        description: `HTTP client reference to "${extLabel}"`,
        method: methodLabel,
        confidence: explicitConfidence || (info.isExternal ? 'HIGH' : 'MEDIUM'),
        resolutionStatus: 'RESOLVED_EXTERNAL',
      },
    });
    registerRel(
      sourceId,
      extId,
      'CONNECTS_TO',
      protocol,
      filePath,
      snippet,
      line,
      methodLabel,
      explicitConfidence || (info.isExternal ? 'HIGH' : 'MEDIUM'),
      'RESOLVED_EXTERNAL',
      line,
      `${line}`,
      undefined,
      explicitState || (info.isExternal ? 'CONFIRMED' : 'INFERRED'),
      symbol
    );
    return { targetId: extId, isInternal: false, resolved: true };
  };

  const ensureKafkaTopicEntity = (
    topicName: string,
    filePath: string,
    snippet: string,
    line: number,
    methodLabel: string,
    confidence: EvidenceConfidence
  ): string => {
    const topicId = sanitizeId(`kafka-topic-${topicName}`);
    registerEntity({
      id: topicId,
      name: topicName,
      type: 'Module',
      technology: 'Apache Kafka Topic',
      source: 'Detected',
      description: `Apache Kafka messaging topic "${topicName}"`,
      metadata: {
        role: 'messaging_channel',
        broker: 'kafka',
        topic: topicName,
        framework: 'Spring Kafka',
        filePath,
        line,
      },
      sourceEvidence: {
        file: filePath,
        line,
        lineEnd: line,
        lineRange: `${line}`,
        symbol: topicName,
        snippet,
        description: `Kafka topic "${topicName}" declared in ${filePath}`,
        method: methodLabel,
        confidence,
        resolutionStatus: 'RESOLVED_INTERNAL',
      },
    });
    return topicId;
  };

  // --------------------------------------------------------------------------
  // STEP 4: Resolve High-Fidelity Java & Spring Boot Relationships
  // --------------------------------------------------------------------------
  for (const cls of parsedClasses) {
    const isTest = cls.filePath.toLowerCase().includes('/test/') || cls.filePath.toLowerCase().startsWith('test/');
    if (isTest) continue;

    const sourceEntityId = classToEntityId.get(cls.fullyQualifiedName) || sanitizeId(cls.simpleName);

    // 4A. Class Inheritance (EXTENDS)
    if (cls.superClass) {
      const res = resolver.resolveType(cls, cls.superClass);
      if (res.status === 'RESOLVED_INTERNAL' && res.targetClass) {
        const targetEntityId = getTargetEntityId(res.targetClass);
        registerRel(
          sourceEntityId,
          targetEntityId,
          'EXTENDS',
          'Java Class Inheritance',
          cls.filePath,
          cls.snippet.split('\n')[0],
          cls.startLine,
          'Java Inheritance AST Parser',
          'HIGH',
          'RESOLVED_INTERNAL',
          cls.startLine,
          `${cls.startLine}`
        );
      } else if (res.status === 'UNRESOLVED') {
        unresolvedSymbols.push({
          symbol: cls.superClass,
          sourceFile: cls.filePath,
          reason: `Superclass "${cls.superClass}" extends unresolved external or missing type`,
        });
      }
    }

    // 4B. Interface Implementation (IMPLEMENTS)
    for (const iface of cls.interfaces) {
      const res = resolver.resolveType(cls, iface);
      if (res.status === 'RESOLVED_INTERNAL' && res.targetClass) {
        const targetEntityId = getTargetEntityId(res.targetClass);
        registerRel(
          sourceEntityId,
          targetEntityId,
          'IMPLEMENTS',
          'Java Interface Implementation',
          cls.filePath,
          cls.snippet.split('\n')[0],
          cls.startLine,
          'Java Interface AST Parser',
          'HIGH',
          'RESOLVED_INTERNAL',
          cls.startLine,
          `${cls.startLine}`
        );
      }
    }

    // 4C. Field Declarations, Spring Field DI & JPA Entity Associations
    const springAppDeps: string[] = [];
    for (const field of cls.fields) {
      const qualifierRaw = field.rawAnnotations?.find((a) => a.name === 'Qualifier')?.raw || '';
      const qualifierName = extractAnnotationAttr(qualifierRaw, ['value', 'name']);

      // 4C-JPA: Entity Relationship Annotations (@OneToMany, @ManyToOne, @ManyToMany, @OneToOne, @Embedded)
      const jpaRelAnno = field.annotations.find((a) => JPA_RELATION_ANNOTATIONS.has(a));
      if (jpaRelAnno) {
        const rawFType = field.rawType || field.type;
        const genericInner = rawFType.match(/<([^<>]+)>/);
        const candidateTypes = genericInner
          ? genericInner[1].split(',').map((t) => cleanJavaTypeName(t.trim())).filter(Boolean)
          : [cleanJavaTypeName(field.type)];
        for (const cType of candidateTypes) {
          const jpaRes = resolver.resolveType(cls, cType);
          if (jpaRes.status === 'RESOLVED_INTERNAL' && jpaRes.targetClass) {
            const targetEntityId = getTargetEntityId(jpaRes.targetClass);
            const srcEnt = entityMap.get(sourceEntityId);
            if (srcEnt) {
              srcEnt.metadata = srcEnt.metadata || {};
              const existingPers = Array.isArray(srcEnt.metadata.persistenceRelations)
                ? srcEnt.metadata.persistenceRelations
                : [];
              existingPers.push({
                annotation: `@${jpaRelAnno}`,
                field: field.name,
                targetEntityId,
                line: field.line,
              });
              srcEnt.metadata.persistenceRelations = existingPers;
            }
            registerRel(
              sourceEntityId,
              targetEntityId,
              'REFERENCES_TYPE',
              `JPA @${jpaRelAnno} Relationship`,
              cls.filePath,
              field.snippet,
              field.line,
              'Spring Data JPA Entity Analyzer',
              'HIGH',
              'RESOLVED_INTERNAL',
              field.line,
              `${field.line}`,
              undefined,
              'CONFIRMED',
              `${cls.simpleName}.${field.name}`
            );
          }
        }
        continue;
      }

      const isAutowired =
        field.annotations.includes('Autowired') ||
        field.annotations.includes('Inject') ||
        field.annotations.includes('Resource');
      const isSpringBean = cls.annotations.some((a) => SPRING_MANAGED_STEREOTYPES.has(a));
      const isRequiredLombokField =
        isSpringBean &&
        field.isFinal &&
        !field.isStatic &&
        (cls.annotations.includes('RequiredArgsConstructor') || cls.annotations.includes('AllArgsConstructor'));

      const injTarget =
        isAutowired || isRequiredLombokField || isSpringBean
          ? resolveSpringInjectionTarget(cls, field.type, qualifierName)
          : { status: 'UNRESOLVED' as SymbolResolutionStatus, confidence: 'LOW' as EvidenceConfidence, state: 'UNRESOLVED' as RelationshipState, protocolDetail: '' };

      if (injTarget.targetEntityId && (injTarget.status === 'RESOLVED_INTERNAL' || injTarget.status === 'AMBIGUOUS')) {
        const targetEntityId = injTarget.targetEntityId;
        const targetEntity = entityMap.get(targetEntityId);
        const targetRole = targetEntity?.metadata?.role;
        const isTargetRepo =
          targetRole === 'repository' ||
          targetEntity?.name.endsWith('Repository') ||
          targetEntity?.name.endsWith('Repo');
        const isTargetService =
          targetRole === 'service' ||
          targetRole === 'controller' ||
          targetRole === 'component' ||
          targetRole === 'feign_client' ||
          targetEntity?.type === 'Service';
        const isSourceController =
          cls.annotations.includes('RestController') ||
          cls.annotations.includes('Controller');

        const relType: RelationshipType =
          isAutowired || isRequiredLombokField || isTargetRepo || isTargetService || isSourceController
            ? 'USES'
            : 'REFERENCES_TYPE';
        const protocol = isRequiredLombokField
          ? 'Spring Lombok Constructor Injection'
          : isAutowired
          ? `Spring @Autowired / ${injTarget.protocolDetail}`
          : isTargetRepo
          ? 'Spring Data JPA Injection'
          : relType === 'USES'
          ? 'Java Field Dependency Injection'
          : 'Java Field Type Reference';

        if (injTarget.status === 'AMBIGUOUS' && injTarget.reason) {
          unresolvedSymbols.push({
            symbol: `${cls.simpleName}.${field.name} (${field.type})`,
            sourceFile: cls.filePath,
            reason: injTarget.reason,
          });
        }

        registerRel(
          sourceEntityId,
          targetEntityId,
          relType,
          protocol,
          cls.filePath,
          field.snippet,
          field.line,
          'Java Field AST Analyzer',
          injTarget.confidence,
          injTarget.status,
          field.line,
          `${field.line}`,
          injTarget.reason,
          injTarget.state,
          `${cls.simpleName}.${field.name}`
        );
      } else {
        const res = resolver.resolveType(cls, field.type);
        if (res.status === 'RESOLVED_INTERNAL' && res.targetClass) {
          const targetEntityId = getTargetEntityId(res.targetClass);
          const targetEntity = entityMap.get(targetEntityId);
          const targetRole = targetEntity?.metadata?.role;
          const isTargetRepo =
            targetRole === 'repository' ||
            targetEntity?.name.endsWith('Repository') ||
            targetEntity?.name.endsWith('Repo');
          const isTargetService =
            targetRole === 'service' ||
            targetRole === 'controller' ||
            targetRole === 'component' ||
            targetRole === 'feign_client' ||
            targetEntity?.type === 'Service';
          const isSourceController =
            cls.annotations.includes('RestController') ||
            cls.annotations.includes('Controller');

          const relType: RelationshipType =
            isAutowired || isTargetRepo || isTargetService || isSourceController
              ? 'USES'
              : 'REFERENCES_TYPE';
          const protocol = isAutowired
            ? 'Spring @Autowired / Dependency Injection'
            : isTargetRepo
            ? 'Spring Data JPA Injection'
            : relType === 'USES'
            ? 'Java Field Dependency Injection'
            : 'Java Field Type Reference';

          registerRel(
            sourceEntityId,
            targetEntityId,
            relType,
            protocol,
            cls.filePath,
            field.snippet,
            field.line,
            'Java Field AST Analyzer',
            'HIGH',
            'RESOLVED_INTERNAL',
            field.line,
            `${field.line}`,
            undefined,
            'CONFIRMED',
            `${cls.simpleName}.${field.name}`
          );
        } else if (isAutowired && !/^(String|RestTemplate|WebClient|KafkaTemplate|ObjectMapper|Logger|Environment)$/.test(cleanJavaTypeName(field.type))) {
          unresolvedSymbols.push({
            symbol: `@Autowired ${field.type} ${field.name}`,
            sourceFile: cls.filePath,
            reason: `Injected bean type "${field.type}" not found in repository components`,
          });
        }
      }
    }
    void springAppDeps;

    // 4C2. Spring Constructor DI, Setter DI & @Bean Factory Relationships
    const isSpringManagedClass = cls.annotations.some((a) => SPRING_MANAGED_STEREOTYPES.has(a));
    const explicitConstructors = cls.methods.filter((m) => m.isConstructor);
    for (const method of cls.methods) {
      const hasInjectAnno =
        method.annotations.includes('Autowired') ||
        method.annotations.includes('Inject') ||
        method.annotations.includes('Resource');
      const isSpringCtor =
        method.isConstructor &&
        method.parameters.length > 0 &&
        (hasInjectAnno || (isSpringManagedClass && explicitConstructors.length === 1));
      const isSpringSetter = !method.isConstructor && hasInjectAnno && method.parameters.length > 0;
      const isSpringBeanMethod = !method.isConstructor && method.annotations.includes('Bean') && method.parameters.length > 0;

      if (isSpringCtor || isSpringSetter || isSpringBeanMethod) {
        const diMode = isSpringCtor
          ? 'Spring Constructor Injection'
          : isSpringSetter
          ? 'Spring Setter Injection'
          : 'Spring @Bean Parameter Injection';
        for (const param of method.parameters) {
          const cleanPType = cleanJavaTypeName(param.type);
          if (
            /^(String|int|long|double|float|boolean|Integer|Long|Double|Boolean|List|Map|Set|Optional)$/.test(
              cleanPType
            )
          ) {
            continue;
          }
          const injTarget = resolveSpringInjectionTarget(cls, cleanPType);
          if (injTarget.targetEntityId && (injTarget.status === 'RESOLVED_INTERNAL' || injTarget.status === 'AMBIGUOUS')) {
            if (injTarget.status === 'AMBIGUOUS' && injTarget.reason) {
              unresolvedSymbols.push({
                symbol: `${cls.simpleName}.${method.name}(${cleanPType} ${param.name})`,
                sourceFile: cls.filePath,
                reason: injTarget.reason,
              });
            }
            registerRel(
              sourceEntityId,
              injTarget.targetEntityId,
              'USES',
              `${diMode} (${injTarget.protocolDetail})`,
              cls.filePath,
              method.snippet.split('\n').slice(0, 3).join('\n'),
              method.startLine,
              'Spring DI Constructor/Setter Analyzer',
              injTarget.confidence,
              injTarget.status,
              method.startLine,
              `${method.startLine}`,
              injTarget.reason,
              injTarget.state,
              `${cls.simpleName}.${method.name}`
            );
          }
        }
      }

      // @Bean factory links: @Configuration -[USES]-> internal bean implementation
      if (method.annotations.includes('Bean')) {
        const retClean = cleanJavaTypeName(method.returnType);
        const beanEntries = beansByReturnType.get(retClean) || [];
        const matchEntry = beanEntries.find((b) => b.configCls === cls && b.method === method);
        if (matchEntry?.implCls) {
          const targetId = getTargetEntityId(matchEntry.implCls);
          registerRel(
            sourceEntityId,
            targetId,
            'USES',
            `Spring @Bean Factory (${matchEntry.beanName})`,
            cls.filePath,
            method.snippet,
            method.startLine,
            'Spring @Bean Factory Analyzer',
            'HIGH',
            'RESOLVED_INTERNAL',
            method.endLine,
            method.lineRange,
            undefined,
            'CONFIRMED',
            `${cls.simpleName}.${method.name}`
          );
        }
      }
    }

    // 4C3. @FeignClient Declarative Remote Service Binding
    if (cls.annotations.includes('FeignClient')) {
      const feignRaw = cls.rawAnnotations?.find((a) => a.name === 'FeignClient')?.raw || '';
      const feignName = extractAnnotationAttr(feignRaw, ['name', 'value']) || '';
      const feignUrl = extractAnnotationAttr(feignRaw, ['url']) || '';
      const resolvedUrl = feignUrl ? resolveSpringTokenValue(feignUrl, cls.stringConstants || {}, springProps).resolved || feignUrl : '';
      const targetToken = resolvedUrl || feignName;
      if (targetToken) {
        ensureExternalOrInternalHttpTarget(
          targetToken,
          sourceEntityId,
          cls.filePath,
          cls.snippet.split('\n').slice(0, 4).join('\n'),
          cls.startLine,
          'Spring @FeignClient Analyzer',
          'Spring Cloud OpenFeign HTTP',
          `${cls.simpleName}@FeignClient`,
          resolvedUrl && !resolvedUrl.includes('${') ? 'HIGH' : 'MEDIUM',
          resolvedUrl && !resolvedUrl.includes('${') ? 'CONFIRMED' : 'INFERRED'
        );
      } else {
        unresolvedSymbols.push({
          symbol: `@FeignClient ${cls.simpleName}`,
          sourceFile: cls.filePath,
          reason: `@FeignClient lacks resolvable target name or url attribute`,
        });
      }
    }

    // 4D. Method Declarations, Call Sites, Constructors, HTTP Clients & Kafka
    for (const method of cls.methods) {
      let exposedApiInfo: { apiId: string; method: string; route: string } | undefined;
      const methodListenerTopics: string[] = [];
      const methodCallHints: ExecutionMethodCallHint[] = [];
      const controlFlow = !method.isConstructor
        ? extractBraceBodyControlFlow(method.snippet, method.startLine, method.returnType)
        : { branches: [], returns: [], lineConditionMap: new Map() };

      // 4D1. Spring Route Extraction (@GetMapping, etc.) - NEVER on @FeignClient outbound interfaces
      const routeAnno = !cls.annotations.includes('FeignClient')
        ? method.annotations.find((a) =>
            ['GetMapping', 'PostMapping', 'PutMapping', 'DeleteMapping', 'PatchMapping', 'RequestMapping'].includes(a)
          )
        : undefined;
      if (routeAnno) {
        const verbMap: Record<string, string> = {
          GetMapping: 'GET',
          PostMapping: 'POST',
          PutMapping: 'PUT',
          DeleteMapping: 'DELETE',
          PatchMapping: 'PATCH',
          RequestMapping: 'GET',
        };
        let httpVerb = verbMap[routeAnno] || 'GET';
        if (routeAnno === 'RequestMapping') {
          const rmMatch = method.snippet.match(/RequestMethod\.(GET|POST|PUT|DELETE|PATCH)/);
          if (rmMatch) httpVerb = rmMatch[1];
        }
        const rawRouteAnno = method.rawAnnotations?.find((a) => a.name === routeAnno)?.raw || method.snippet;
        const pathMatch = rawRouteAnno.match(/@(?:GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping|RequestMapping)\s*(?:\(\s*(?:(?:value|path)\s*=\s*)?["']([^"']+)["']|\(\s*["']([^"']+)["']|\(\s*\))?/);
        const rawRoute = (pathMatch ? pathMatch[1] || pathMatch[2] : '') || extractAnnotationAttr(rawRouteAnno, ['value', 'path']) || '';

        let classPrefix = '';
        const classReqRaw = cls.rawAnnotations?.find((a) => a.name === 'RequestMapping')?.raw || '';
        const classReqAttr = classReqRaw ? extractAnnotationAttr(classReqRaw, ['value', 'path']) : undefined;
        const classReqMatch =
          classReqAttr ||
          cls.snippet.match(/@RequestMapping\s*\(\s*(?:(?:value|path)\s*=\s*)?["']([^"']+)["']/)?.[1] ||
          files.find((f) => f.path === cls.filePath)?.content.match(/@RequestMapping\s*\(\s*(?:(?:value|path)\s*=\s*)?["']([^"']+)["']/)?.[1];
        if (classReqMatch) {
          classPrefix = classReqMatch.replace(/\/$/, '');
        }

        let fullRoute = rawRoute;
        if (classPrefix) {
          fullRoute = rawRoute.startsWith('/') ? `${classPrefix}${rawRoute}` : rawRoute ? `${classPrefix}/${rawRoute}` : classPrefix;
        } else if (!fullRoute.startsWith('/')) {
          fullRoute = `/${fullRoute}`;
        }
        if (!fullRoute) fullRoute = '/';

        const canonicalEp = canonicalApiEndpointId(httpVerb, fullRoute);
        const apiId = canonicalEp.id;
        exposedApiInfo = { apiId, method: canonicalEp.method, route: canonicalEp.route };

        registerEntity({
          id: apiId,
          name: `${canonicalEp.method} ${canonicalEp.route}`,
          type: 'API',
          technology: 'Spring MVC / REST Endpoint',
          source: 'Detected',
          description: `HTTP ${canonicalEp.method} route exposed by ${cls.simpleName} in ${cls.filePath}`,
          metadata: {
            filePath: cls.filePath,
            endpoint: canonicalEp.route,
            httpMethod: canonicalEp.method,
            canonicalKey: `${canonicalEp.method} ${canonicalEp.route}`,
            framework: 'Spring Boot',
            line: method.startLine,
            endLine: method.endLine,
            lineRange: method.lineRange,
            snippet: method.snippet,
          },
          sourceEvidence: {
            file: cls.filePath,
            line: method.startLine,
            lineEnd: method.endLine,
            lineRange: method.lineRange,
            symbol: `${cls.simpleName}.${method.name}`,
            snippet: method.snippet,
            description: `HTTP ${canonicalEp.method} route "${canonicalEp.route}" defined in ${cls.filePath}`,
            method: 'Spring MVC Route Annotation Parser',
            confidence: 'HIGH',
            resolutionStatus: 'RESOLVED_INTERNAL',
          },
        });

        registerRel(
          sourceEntityId,
          apiId,
          'EXPOSES',
          'HTTP Endpoint',
          cls.filePath,
          method.snippet,
          method.startLine,
          'Spring Route Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          method.endLine,
          method.lineRange,
          undefined,
          'CONFIRMED',
          `${cls.simpleName}.${method.name}`
        );
      }

      // 4D-Kafka: @KafkaListener Event Consumption (Topic -> Service SUBSCRIBES)
      const kafkaListenerAnnos = (method.rawAnnotations || []).filter((a) => a.name === 'KafkaListener');
      for (const kl of kafkaListenerAnnos) {
        const { literals, rawExprs } = extractAnnotationStringList(kl.raw, ['topics', 'value', 'topicPattern']);
        for (const lit of literals) {
          const resolvedTok = resolveSpringTokenValue(`"${lit}"`, cls.stringConstants || {}, springProps);
          if (resolvedTok.resolved) {
            methodListenerTopics.push(resolvedTok.resolved);
            const topicId = ensureKafkaTopicEntity(
              resolvedTok.resolved,
              cls.filePath,
              kl.raw,
              kl.line,
              'Spring @KafkaListener Extractor',
              resolvedTok.kind === 'property' ? 'MEDIUM' : 'HIGH'
            );
            registerRel(
              topicId,
              sourceEntityId,
              'SUBSCRIBES',
              'Apache Kafka Event Subscription',
              cls.filePath,
              kl.raw,
              kl.line,
              'Spring @KafkaListener Extractor',
              resolvedTok.kind === 'property' ? 'MEDIUM' : 'HIGH',
              'RESOLVED_INTERNAL',
              kl.line,
              `${kl.line}`,
              undefined,
              resolvedTok.kind === 'property' ? 'INFERRED' : 'CONFIRMED',
              `${cls.simpleName}.${method.name}`
            );
          } else {
            unresolvedSymbols.push({
              symbol: kl.raw,
              sourceFile: cls.filePath,
              reason: `KafkaListener topic placeholder "${lit}" could not be statically resolved at line ${kl.line}`,
            });
          }
        }
        for (const expr of rawExprs) {
          const resolvedTok = resolveSpringTokenValue(expr, cls.stringConstants || {}, springProps);
          if (resolvedTok.resolved) {
            methodListenerTopics.push(resolvedTok.resolved);
            const topicId = ensureKafkaTopicEntity(
              resolvedTok.resolved,
              cls.filePath,
              kl.raw,
              kl.line,
              'Spring @KafkaListener Extractor',
              'HIGH'
            );
            registerRel(
              topicId,
              sourceEntityId,
              'SUBSCRIBES',
              'Apache Kafka Event Subscription',
              cls.filePath,
              kl.raw,
              kl.line,
              'Spring @KafkaListener Extractor',
              'HIGH',
              'RESOLVED_INTERNAL',
              kl.line,
              `${kl.line}`,
              undefined,
              'CONFIRMED',
              `${cls.simpleName}.${method.name}`
            );
          } else {
            unresolvedSymbols.push({
              symbol: kl.raw,
              sourceFile: cls.filePath,
              reason: `Dynamic KafkaListener topic expression "${expr}" cannot be statically resolved`,
            });
          }
        }
      }

      // 4D-HTTP/Kafka Body Scan: RestTemplate, WebClient, and KafkaTemplate calls
      const methodLines = method.snippet.split('\n');
      const mCommentState = { inBlockComment: false };
      const cleanMethodLines = methodLines.map((l) => maskJavaCommentsAndLiterals(l, mCommentState).noComments);
      const restTemplateVars = new Set<string>();
      const webClientVars = new Set<string>();
      const kafkaTemplateVars = new Set<string>();
      for (const f of cls.fields) {
        const ft = cleanJavaTypeName(f.type);
        if (ft === 'RestTemplate') restTemplateVars.add(f.name);
        if (ft === 'WebClient' || ft === 'WebClient.Builder') webClientVars.add(f.name);
        if (ft === 'KafkaTemplate' || ft === 'ReplyingKafkaTemplate') kafkaTemplateVars.add(f.name);
      }
      for (const p of method.parameters) {
        const pt = cleanJavaTypeName(p.type);
        if (pt === 'RestTemplate') restTemplateVars.add(p.name);
        if (pt === 'WebClient' || pt === 'WebClient.Builder') webClientVars.add(p.name);
        if (pt === 'KafkaTemplate' || pt === 'ReplyingKafkaTemplate') kafkaTemplateVars.add(p.name);
      }
      for (const lv of method.localVariables || []) {
        const lt = cleanJavaTypeName(lv.type);
        if (lt === 'RestTemplate') restTemplateVars.add(lv.name);
        if (lt === 'WebClient' || lt === 'WebClient.Builder') webClientVars.add(lv.name);
        if (lt === 'KafkaTemplate' || lt === 'ReplyingKafkaTemplate') kafkaTemplateVars.add(lv.name);
      }

      for (let li = 0; li < cleanMethodLines.length; li++) {
        const curLine = cleanMethodLines[li];
        const callLineNum = method.startLine + li;
        const snippetLine = methodLines[li].trim();

        // KafkaTemplate.send(topic, ...)
        const kafkaSendMatch = curLine.match(/([a-zA-Z_][a-zA-Z0-9_]*)\.(send|sendDefault)\s*\(/);
        if (kafkaSendMatch) {
          const recv = kafkaSendMatch[1];
          const isKafkaRecv = kafkaTemplateVars.has(recv) || /kafkaTemplate/i.test(recv);
          if (isKafkaRecv) {
            const openIdx = curLine.indexOf('(', kafkaSendMatch.index!);
            const joined = cleanMethodLines.slice(li, Math.min(cleanMethodLines.length, li + 5)).join('\n');
            const closeIdx = findBalancedClosingParen(joined, openIdx);
            const rawArgs = closeIdx !== -1 ? joined.slice(openIdx + 1, closeIdx) : '';
            const args = splitJavaArguments(rawArgs);
            if (kafkaSendMatch[2] === 'send' && args.length >= 1) {
              const firstArg = args[0].trim();
              const topicRes = resolveSpringTokenValue(firstArg, cls.stringConstants || {}, springProps);
              if (topicRes.resolved) {
                const topicId = ensureKafkaTopicEntity(
                  topicRes.resolved,
                  cls.filePath,
                  snippetLine,
                  callLineNum,
                  'Spring KafkaTemplate Extractor',
                  topicRes.kind === 'property' ? 'MEDIUM' : 'HIGH'
                );
                registerRel(
                  sourceEntityId,
                  topicId,
                  'PUBLISHES',
                  'Apache Kafka Event Publish',
                  cls.filePath,
                  snippetLine,
                  callLineNum,
                  'Spring KafkaTemplate Extractor',
                  topicRes.kind === 'property' ? 'MEDIUM' : 'HIGH',
                  'RESOLVED_INTERNAL',
                  callLineNum,
                  `${callLineNum}`,
                  undefined,
                  topicRes.kind === 'property' ? 'INFERRED' : 'CONFIRMED',
                  `${cls.simpleName}.${method.name}`
                );
                methodCallHints.push({
                  line: callLineNum,
                  snippet: snippetLine,
                  kind: 'EVENT_PUBLISH',
                  sourceSymbol: `${cls.simpleName}.${method.name}`,
                  targetEntityId: topicId,
                  targetSymbol: topicRes.resolved,
                  relationshipType: 'PUBLISHES',
                  branchKind: 'EVENT_PUBLISH',
                  isAsync: true,
                  conditionLabel: controlFlow.lineConditionMap.get(callLineNum)?.label,
                  resolutionStatus: 'RESOLVED_INTERNAL',
                  relationshipState: topicRes.kind === 'property' ? 'INFERRED' : 'CONFIRMED',
                  confidence: topicRes.kind === 'property' ? 'MEDIUM' : 'HIGH',
                });
              } else {
                const dynReason = `Dynamic Kafka topic argument "${firstArg}" at line ${callLineNum} cannot be statically resolved`;
                unresolvedSymbols.push({
                  symbol: `${recv}.send(${firstArg})`,
                  sourceFile: cls.filePath,
                  reason: dynReason,
                });
                methodCallHints.push({
                  line: callLineNum,
                  snippet: snippetLine,
                  kind: 'UNRESOLVED',
                  sourceSymbol: `${cls.simpleName}.${method.name}`,
                  targetSymbol: `${recv}.send(${firstArg})`,
                  isAsync: true,
                  resolutionStatus: 'UNRESOLVED',
                  relationshipState: 'UNRESOLVED',
                  confidence: 'LOW',
                  unresolvedReason: dynReason,
                });
              }
            }
          }
        }

        // RestTemplate HTTP calls: restTemplate.getForObject/postForObject/exchange/...
        const rtMatch = curLine.match(/([a-zA-Z_][a-zA-Z0-9_]*)\.(getForObject|getForEntity|postForObject|postForEntity|put|delete|exchange|execute)\s*\(/);
        if (rtMatch && (restTemplateVars.has(rtMatch[1]) || /restTemplate/i.test(rtMatch[1]))) {
          const openIdx = curLine.indexOf('(', rtMatch.index!);
          const joined = cleanMethodLines.slice(li, Math.min(cleanMethodLines.length, li + 5)).join('\n');
          const closeIdx = findBalancedClosingParen(joined, openIdx);
          const rawArgs = closeIdx !== -1 ? joined.slice(openIdx + 1, closeIdx) : '';
          const args = splitJavaArguments(rawArgs);
          if (args.length >= 1) {
            const urlArg = args[0].trim();
            const urlRes = resolveSpringTokenValue(urlArg, cls.stringConstants || {}, springProps);
            if (urlRes.resolved) {
              const httpOut = ensureExternalOrInternalHttpTarget(
                urlRes.resolved,
                sourceEntityId,
                cls.filePath,
                snippetLine,
                callLineNum,
                'Spring RestTemplate HTTP Analyzer',
                'Spring RestTemplate HTTP',
                `${rtMatch[1]}.${rtMatch[2]}`,
                urlRes.kind === 'literal' ? 'HIGH' : 'MEDIUM',
                urlRes.kind === 'literal' ? 'CONFIRMED' : 'INFERRED'
              );
              methodCallHints.push({
                line: callLineNum,
                snippet: snippetLine,
                kind: httpOut.resolved ? (httpOut.isInternal ? 'COMPONENT_CALL' : 'EXTERNAL_API') : 'UNRESOLVED',
                sourceSymbol: `${cls.simpleName}.${method.name}`,
                targetEntityId: httpOut.targetId,
                targetSymbol: urlRes.resolved,
                relationshipType: httpOut.isInternal ? 'CALLS' : 'CONNECTS_TO',
                branchKind: controlFlow.lineConditionMap.get(callLineNum)?.kind || (httpOut.isInternal ? undefined : 'EXTERNAL_CALL'),
                conditionLabel: controlFlow.lineConditionMap.get(callLineNum)?.label,
                resolutionStatus: httpOut.resolved ? (httpOut.isInternal ? 'RESOLVED_INTERNAL' : 'RESOLVED_EXTERNAL') : 'UNRESOLVED',
                relationshipState: !httpOut.resolved ? 'UNRESOLVED' : urlRes.kind === 'literal' ? 'CONFIRMED' : 'INFERRED',
                confidence: !httpOut.resolved ? 'LOW' : urlRes.kind === 'literal' ? 'HIGH' : 'MEDIUM',
                unresolvedReason: !httpOut.resolved ? `Unresolved URL placeholder "${urlArg}"` : undefined,
              });
            } else {
              const dynReason = `Dynamic RestTemplate URL "${urlArg}" at line ${callLineNum} cannot be statically resolved`;
              unresolvedSymbols.push({
                symbol: `${rtMatch[1]}.${rtMatch[2]}(${urlArg})`,
                sourceFile: cls.filePath,
                reason: dynReason,
              });
              methodCallHints.push({
                line: callLineNum,
                snippet: snippetLine,
                kind: 'UNRESOLVED',
                sourceSymbol: `${cls.simpleName}.${method.name}`,
                targetSymbol: `${rtMatch[1]}.${rtMatch[2]}(${urlArg})`,
                resolutionStatus: 'UNRESOLVED',
                relationshipState: 'UNRESOLVED',
                confidence: 'LOW',
                unresolvedReason: dynReason,
              });
            }
          }
        }

        // WebClient HTTP calls: .uri("...") / WebClient.create("...") / .baseUrl("...")
        const hasWebClientContext =
          webClientVars.size > 0 || curLine.includes('WebClient.') || /webClient/i.test(curLine);
        if (hasWebClientContext) {
          const wcCallMatch = curLine.match(/(?:WebClient\.create|\.(?:uri|baseUrl))\s*\(/);
          if (wcCallMatch) {
            const openIdx = curLine.indexOf('(', wcCallMatch.index!);
            const joined = cleanMethodLines.slice(li, Math.min(cleanMethodLines.length, li + 5)).join('\n');
            const closeIdx = findBalancedClosingParen(joined, openIdx);
            const rawArgs = closeIdx !== -1 ? joined.slice(openIdx + 1, closeIdx) : '';
            const args = splitJavaArguments(rawArgs);
            if (args.length >= 1) {
              const urlArg = args[0].trim();
              const urlRes = resolveSpringTokenValue(urlArg, cls.stringConstants || {}, springProps);
              if (urlRes.resolved) {
                const httpOut = ensureExternalOrInternalHttpTarget(
                  urlRes.resolved,
                  sourceEntityId,
                  cls.filePath,
                  snippetLine,
                  callLineNum,
                  'Spring WebClient HTTP Analyzer',
                  'Spring WebClient HTTP',
                  `WebClient${wcCallMatch[0].replace('(', '')}`,
                  urlRes.kind === 'literal' ? 'HIGH' : 'MEDIUM',
                  urlRes.kind === 'literal' ? 'CONFIRMED' : 'INFERRED'
                );
                methodCallHints.push({
                  line: callLineNum,
                  snippet: snippetLine,
                  kind: httpOut.resolved ? (httpOut.isInternal ? 'COMPONENT_CALL' : 'EXTERNAL_API') : 'UNRESOLVED',
                  sourceSymbol: `${cls.simpleName}.${method.name}`,
                  targetEntityId: httpOut.targetId,
                  targetSymbol: urlRes.resolved,
                  relationshipType: httpOut.isInternal ? 'CALLS' : 'CONNECTS_TO',
                  branchKind: controlFlow.lineConditionMap.get(callLineNum)?.kind || (httpOut.isInternal ? undefined : 'EXTERNAL_CALL'),
                  conditionLabel: controlFlow.lineConditionMap.get(callLineNum)?.label,
                  resolutionStatus: httpOut.resolved ? (httpOut.isInternal ? 'RESOLVED_INTERNAL' : 'RESOLVED_EXTERNAL') : 'UNRESOLVED',
                  relationshipState: !httpOut.resolved ? 'UNRESOLVED' : urlRes.kind === 'literal' ? 'CONFIRMED' : 'INFERRED',
                  confidence: !httpOut.resolved ? 'LOW' : urlRes.kind === 'literal' ? 'HIGH' : 'MEDIUM',
                  unresolvedReason: !httpOut.resolved ? `Unresolved WebClient URI "${urlArg}"` : undefined,
                });
              } else {
                const dynReason = `Dynamic WebClient URI "${urlArg}" at line ${callLineNum} cannot be statically resolved`;
                unresolvedSymbols.push({
                  symbol: `WebClient(${urlArg})`,
                  sourceFile: cls.filePath,
                  reason: dynReason,
                });
                methodCallHints.push({
                  line: callLineNum,
                  snippet: snippetLine,
                  kind: 'UNRESOLVED',
                  sourceSymbol: `${cls.simpleName}.${method.name}`,
                  targetSymbol: `WebClient(${urlArg})`,
                  resolutionStatus: 'UNRESOLVED',
                  relationshipState: 'UNRESOLVED',
                  confidence: 'LOW',
                  unresolvedReason: dynReason,
                });
              }
            }
          }
        }
      }

      // 4D2. Call Sites & Constructor Invocations
      for (const cs of method.callSites) {
        if (cs.isConstructor && cs.constructedType) {
          const res = resolver.resolveType(cls, cs.constructedType);
          if (res.status === 'RESOLVED_INTERNAL' && res.targetClass) {
            const targetEntityId = getTargetEntityId(res.targetClass);
            const ctorRes = resolver.resolveMethod(
              res.targetClass,
              '<init>',
              cs.argCount,
              cs.argExpressions,
              cls,
              method
            );

            callResolutions.push({
              sourceClass: cls.simpleName,
              sourceMethod: method.name,
              targetClass: res.targetClass.simpleName,
              methodName: '<init>',
              line: cs.line,
              isConstructor: true,
              argCount: cs.argCount ?? (cs.argExpressions?.length || 0),
              argExpressions: cs.argExpressions || [],
              inferredArgTypes: ctorRes.inferredArgTypes || [],
              resolvedSignature: ctorRes.resolvedSignature,
              applicabilityPhase: ctorRes.applicabilityPhase,
              confidence: ctorRes.confidence,
              resolutionStatus: ctorRes.resolutionStatus,
              isAmbiguous: ctorRes.isAmbiguous,
              candidates: ctorRes.candidates,
              reason: ctorRes.unresolvedReason,
            });

            if (ctorRes.unresolvedReason && (ctorRes.resolutionStatus === 'AMBIGUOUS' || ctorRes.resolutionStatus === 'UNRESOLVED')) {
              unresolvedSymbols.push({
                symbol: `new ${cs.constructedType}(${(cs.argExpressions || []).join(', ')})`,
                sourceFile: cls.filePath,
                reason: ctorRes.unresolvedReason,
              });
            }

            registerRel(
              sourceEntityId,
              targetEntityId,
              'CONSTRUCTS',
              'Java Constructor Invocation',
              cls.filePath,
              cs.snippet,
              cs.line,
              'Java Constructor Call Parser',
              ctorRes.confidence,
              ctorRes.resolutionStatus,
              cs.line,
              `${cs.line}`,
              ctorRes.unresolvedReason
            );
          }
        } else if (!cs.isConstructor && cs.targetVar) {
          const res = resolver.resolveVariableType(cls, cs.targetVar, method);
          if (res.status === 'RESOLVED_INTERNAL' && res.targetClass) {
            const targetEntityId = getTargetEntityId(res.targetClass);
            const methodRes = resolver.resolveMethod(
              res.targetClass,
              cs.methodName,
              cs.argCount,
              cs.argExpressions,
              cls,
              method
            );

            // For unqualified bare calls (`helper(...)`), ignore undeclared external/static-imported calls
            // unless candidates actually exist on the class or its hierarchy.
            const hasDeclaredCandidates =
              (methodRes.candidates && methodRes.candidates.length > 0) || !!methodRes.method;
            if (cs.isUnqualified && !hasDeclaredCandidates) {
              continue;
            }

            callResolutions.push({
              sourceClass: cls.simpleName,
              sourceMethod: method.name,
              targetClass: res.targetClass.simpleName,
              methodName: cs.methodName,
              line: cs.line,
              isConstructor: false,
              argCount: cs.argCount ?? (cs.argExpressions?.length || 0),
              argExpressions: cs.argExpressions || [],
              inferredArgTypes: methodRes.inferredArgTypes || [],
              resolvedSignature: methodRes.resolvedSignature,
              applicabilityPhase: methodRes.applicabilityPhase,
              confidence: methodRes.confidence,
              resolutionStatus: methodRes.resolutionStatus,
              isAmbiguous: methodRes.isAmbiguous,
              candidates: methodRes.candidates,
              reason: methodRes.unresolvedReason,
            });

            if (methodRes.unresolvedReason && (methodRes.resolutionStatus === 'AMBIGUOUS' || methodRes.resolutionStatus === 'UNRESOLVED')) {
              unresolvedSymbols.push({
                symbol: `${cs.targetVar}.${cs.methodName}(${(cs.argExpressions || []).join(', ')})`,
                sourceFile: cls.filePath,
                reason: methodRes.unresolvedReason,
              });
            }

            const protocol = methodRes.isStatic ? 'Java Static Method Call' : 'Java In-Process Method Call';
            registerRel(
              sourceEntityId,
              targetEntityId,
              'CALLS',
              protocol,
              cls.filePath,
              cs.snippet,
              cs.line,
              'Java Method Call AST Parser',
              methodRes.confidence,
              methodRes.resolutionStatus,
              cs.line,
              `${cs.line}`,
              methodRes.unresolvedReason
            );

            // Execution flow hint for internal helper call vs downstream component call vs missing method
            const condCtx = controlFlow.lineConditionMap.get(cs.line);
            const targetIsSpringDataRepo =
              res.targetClass.annotations.includes('Repository') ||
              (res.targetClass.superClass && SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(res.targetClass.superClass))) ||
              res.targetClass.interfaces.some((ii) => SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(ii)));
            const isSpringDataBuiltInOrDerived =
              targetIsSpringDataRepo &&
              (/^(?:save|saveAll|saveAndFlush|findById|findAll|findAllById|existsById|count|delete|deleteById|deleteAll|deleteAllById|flush|getReferenceById|getById|getOne)$/.test(
                cs.methodName
              ) ||
                /^(?:find|read|query|get|stream|count|exists|delete|remove)[A-Z]/.test(cs.methodName));

            const targetIsUnimplementedInterface =
              !targetIsSpringDataRepo &&
              res.targetClass.kind === 'interface' &&
              !res.targetClass.annotations.includes('FeignClient') &&
              (interfaceImplementers.get(cleanJavaTypeName(res.targetClass.simpleName)) || []).length === 0 &&
              (beansByReturnType.get(cleanJavaTypeName(res.targetClass.simpleName)) || []).length === 0;

            if (isSpringDataBuiltInOrDerived && methodRes.resolutionStatus === 'UNRESOLVED') {
              const isStandardCrud = /^(?:save|saveAll|saveAndFlush|findById|findAll|findAllById|existsById|count|delete|deleteById|deleteAll|deleteAllById|flush|getReferenceById|getById|getOne)$/.test(
                cs.methodName
              );
              methodCallHints.push({
                line: cs.line,
                snippet: cs.snippet,
                kind: 'COMPONENT_CALL',
                sourceSymbol: `${cls.simpleName}.${method.name}`,
                targetEntityId,
                targetSymbol: `${res.targetClass.simpleName}.${cs.methodName}`,
                relationshipType: 'CALLS',
                branchKind: condCtx?.kind,
                conditionLabel: condCtx?.label,
                resolutionStatus: 'RESOLVED_INTERNAL',
                relationshipState: isStandardCrud ? 'CONFIRMED' : 'INFERRED',
                confidence: isStandardCrud ? 'HIGH' : 'MEDIUM',
              });
            } else if (methodRes.resolutionStatus === 'UNRESOLVED' || methodRes.resolutionStatus === 'AMBIGUOUS' || targetIsUnimplementedInterface) {
              methodCallHints.push({
                line: cs.line,
                snippet: cs.snippet,
                kind: 'UNRESOLVED',
                sourceSymbol: `${cls.simpleName}.${method.name}`,
                targetEntityId,
                targetSymbol: `${res.targetClass.simpleName}.${cs.methodName}`,
                branchKind: condCtx?.kind,
                conditionLabel: condCtx?.label,
                resolutionStatus: methodRes.resolutionStatus === 'AMBIGUOUS' ? 'AMBIGUOUS' : 'UNRESOLVED',
                relationshipState: 'UNRESOLVED',
                confidence: 'LOW',
                unresolvedReason:
                  methodRes.unresolvedReason ||
                  (targetIsUnimplementedInterface
                    ? `No Spring bean implementation found for interface "${res.targetClass.simpleName}.${cs.methodName}"`
                    : `Method "${cs.methodName}" not implemented on "${res.targetClass.simpleName}"`),
              });
            } else {
              let resolvedBeanTargetId = targetEntityId;
              let resolvedTargetClassName = res.targetClass.simpleName;
              let relState: RelationshipState = methodRes.confidence === 'HIGH' ? 'CONFIRMED' : 'INFERRED';
              if (res.targetClass.kind === 'interface' && !res.targetClass.annotations.includes('Repository') && !res.targetClass.annotations.includes('FeignClient')) {
                const fieldDecl = cls.fields.find((f) => f.name === cs.targetVar);
                const qualRaw = fieldDecl?.rawAnnotations?.find((a) => a.name === 'Qualifier')?.raw || '';
                const qualName = extractAnnotationAttr(qualRaw, ['value', 'name']);
                const inj = resolveSpringInjectionTarget(cls, res.targetClass.simpleName, qualName);
                if (inj.targetEntityId && inj.status === 'RESOLVED_INTERNAL') {
                  resolvedBeanTargetId = inj.targetEntityId;
                  resolvedTargetClassName = entityMap.get(inj.targetEntityId)?.name || resolvedTargetClassName;
                  relState = inj.state;
                }
              }
              methodCallHints.push({
                line: cs.line,
                snippet: cs.snippet,
                kind: resolvedBeanTargetId === sourceEntityId ? 'INTERNAL_METHOD' : 'COMPONENT_CALL',
                sourceSymbol: `${cls.simpleName}.${method.name}`,
                targetEntityId: resolvedBeanTargetId,
                targetSymbol: `${resolvedTargetClassName}.${methodRes.method?.name || cs.methodName}`,
                relationshipType: 'CALLS',
                branchKind: condCtx?.kind,
                conditionLabel: condCtx?.label,
                resolutionStatus: methodRes.resolutionStatus,
                relationshipState: relState,
                confidence: methodRes.confidence,
              });
            }
          } else if (res.status !== 'RESOLVED_INTERNAL' && !cs.isUnqualified) {
            const declaredField = cls.fields.find((f) => f.name === cs.targetVar);
            const declaredParam = method.parameters.find((p) => p.name === cs.targetVar);
            const declaredType = cleanJavaTypeName(declaredField?.type || declaredParam?.type || '');
            const isInfraReceiver = /^(String|RestTemplate|WebClient|KafkaTemplate|ReplyingKafkaTemplate|Logger|ObjectMapper|ResponseEntity|List|Map|Set|Optional|Collections|Arrays|HttpStatus|UUID|Path|Files|Stream|Collectors)$/.test(
              declaredType || cs.targetVar
            );
            if (!isInfraReceiver && (declaredField || declaredParam)) {
              const condCtx = controlFlow.lineConditionMap.get(cs.line);
              const reason = `Unresolved receiver "${cs.targetVar}" (type "${declaredType || 'unknown'}") for "${cs.methodName}()" at line ${cs.line}`;
              methodCallHints.push({
                line: cs.line,
                snippet: cs.snippet,
                kind: 'UNRESOLVED',
                sourceSymbol: `${cls.simpleName}.${method.name}`,
                targetSymbol: `${declaredType || cs.targetVar}.${cs.methodName}`,
                branchKind: condCtx?.kind,
                conditionLabel: condCtx?.label,
                resolutionStatus: 'UNRESOLVED',
                relationshipState: 'UNRESOLVED',
                confidence: 'LOW',
                unresolvedReason: reason,
              });
            }
          }
        }
      }

      if (!method.isConstructor) {
        executionHints.push({
          entityId: sourceEntityId,
          symbol: `${cls.simpleName}.${method.name}`,
          language: 'Java',
          filePath: cls.filePath,
          startLine: method.startLine,
          endLine: method.endLine,
          lineRange: method.lineRange,
          returnType: method.returnType,
          httpMethod: exposedApiInfo?.method,
          route: exposedApiInfo?.route,
          exposedApiId: exposedApiInfo?.apiId,
          isAsyncMethod:
            method.annotations.includes('Async') ||
            method.annotations.includes('KafkaListener') ||
            /CompletableFuture/.test(method.returnType || ''),
          listenerTopics: methodListenerTopics.length > 0 ? methodListenerTopics : undefined,
          calls: methodCallHints.sort((a, b) => a.line - b.line),
          branches: controlFlow.branches,
          returns: controlFlow.returns,
        });
      }
    }

    // 4E. Spring Data JPA -> Database Queries
    const isSpringDataRepo =
      cls.annotations.includes('Repository') ||
      (cls.superClass && SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(cls.superClass))) ||
      cls.interfaces.some((i) => SPRING_DATA_REPOSITORY_SUPERS.has(cleanJavaTypeName(i)));
    if (isSpringDataRepo) {
      let dbEntities = Array.from(entityMap.values()).filter((e) => e.type === 'Database');
      if (dbEntities.length === 0) {
        const dsUrl = springProps['spring.datasource.url'] || '';
        const dbTech = dsUrl.toLowerCase().includes('postgres')
          ? 'PostgreSQL / Spring Data JPA'
          : dsUrl.toLowerCase().includes('mysql')
          ? 'MySQL / Spring Data JPA'
          : 'Relational Database (Spring Data JPA)';
        const defaultDb: ArchitectureEntity = {
          id: 'db-primary',
          name: 'Primary Database',
          type: 'Database',
          technology: dbTech,
          source: 'Detected',
          description: `Relational datastore inferred from Spring Data repository ${cls.simpleName}`,
          metadata: {
            role: 'database',
            framework: 'Spring Data JPA',
            filePath: cls.filePath,
            line: cls.startLine,
          },
          sourceEvidence: {
            file: cls.filePath,
            line: cls.startLine,
            lineEnd: cls.startLine,
            lineRange: `${cls.startLine}`,
            symbol: cls.simpleName,
            snippet: cls.snippet.split('\n')[0],
            description: `Inferred database target for Spring Data repository ${cls.simpleName}`,
            method: 'Spring Data JPA Extractor',
            confidence: 'MEDIUM',
            resolutionStatus: 'RESOLVED_INTERNAL',
          },
        };
        registerEntity(defaultDb);
        dbEntities = [defaultDb];
      }
      for (const db of dbEntities) {
        registerRel(
          sourceEntityId,
          db.id,
          'QUERIES',
          'Spring Data JPA / Hibernate',
          cls.filePath,
          cls.snippet,
          cls.startLine,
          'Spring Data JPA Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          cls.endLine,
          cls.lineRange,
          undefined,
          'CONFIRMED',
          cls.simpleName
        );
      }
    }

    // 4F. Generic Type Parameters, Method Return Types & DTO Parameter Signatures -> REFERENCES_TYPE
    for (const ref of cls.typeReferences || []) {
      const res = resolver.resolveType(cls, ref.typeName);
      if (res.status === 'RESOLVED_INTERNAL' && res.targetClass) {
        const targetEntityId = getTargetEntityId(res.targetClass);
        const protocol =
          ref.context === 'generic'
            ? 'Java Generic Type Parameter'
            : ref.context === 'return_type'
            ? 'Java Return Type Reference'
            : 'Java DTO / Parameter Type Reference';
        registerRel(
          sourceEntityId,
          targetEntityId,
          'REFERENCES_TYPE',
          protocol,
          cls.filePath,
          ref.snippet,
          ref.line,
          'Java Type Reference AST Analyzer',
          'HIGH',
          'RESOLVED_INTERNAL',
          ref.line,
          `${ref.line}`
        );
      }
    }
  }

  return {
    entities,
    relationships,
    externalDependencies,
    unresolvedSymbols,
    parsedPoms,
    parsedClasses,
    callResolutions,
    executionHints,
  };
}
