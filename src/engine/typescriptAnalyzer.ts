import type {
  ArchitectureEntity,
  ArchitectureRelationship,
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
import { extractTsControlFlowHints } from './executionFlowEngine';

// ============================================================================
// 1. DATA STRUCTURES & INTERFACES FOR JS/TS STATIC ANALYSIS
// ============================================================================

export interface TsImportItem {
  name: string;
  alias?: string;
  isDefault?: boolean;
  isNamespace?: boolean;
}

export interface TsImportDecl {
  rawStatement: string;
  moduleSpecifier: string;
  items: TsImportItem[];
  isReExport?: boolean;
  isDynamic?: boolean;
  line: number;
}

export interface TsRouteEndpoint {
  verb: string;
  path: string;
  line: number;
  snippet: string;
  framework: 'Express' | 'NestJS' | 'Next.js' | 'Fastify';
}

export interface TsComponentDecl {
  name: string;
  type: 'React' | 'NestService' | 'NestController' | 'Class' | 'Module';
  filePath: string;
  startLine: number;
  endLine: number;
  snippet: string;
  injectedServices?: string[];
  jsxChildren?: string[];
}

export interface ParsedTsFile {
  filePath: string;
  stem: string;
  imports: TsImportDecl[];
  exports: TsImportDecl[]; // re-exports e.g. export * from './foo'
  endpoints: TsRouteEndpoint[];
  components: TsComponentDecl[];
  jsxUsages: Array<{ componentName: string; line: number; snippet: string }>;
  unresolvedDynamicImports: Array<{ line: number; snippet: string; reason: string }>;
}

export interface TsAnalysisOutput {
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  externalDependencies: ExternalDependencyItem[];
  unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }>;
  executionHints?: ExecutionFlowMethodHint[];
}

// ============================================================================
// 2. NODE.JS BUILT-IN & STANDARD MODULES REGISTRY
// ============================================================================

export const NODE_BUILTINS = new Set([
  'assert', 'async_hooks', 'buffer', 'child_process', 'cluster', 'console',
  'constants', 'crypto', 'dgram', 'diagnostics_channel', 'dns', 'domain',
  'events', 'fs', 'fs/promises', 'http', 'http2', 'https', 'inspector',
  'module', 'net', 'os', 'path', 'perf_hooks', 'process', 'punycode',
  'querystring', 'readline', 'repl', 'stream', 'stream/promises', 'stream/consumers',
  'string_decoder', 'sys', 'timers', 'timers/promises', 'tls', 'trace_events',
  'tty', 'url', 'util', 'util/types', 'v8', 'vm', 'wasi', 'worker_threads', 'zlib'
]);

function formatComponentName(name: string): string {
  return name
    .replace(/[-_.]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

// ============================================================================
// 3. PARSER FOR JAVASCRIPT & TYPESCRIPT FILES
// ============================================================================

export function parseTsSource(rawFilePath: string, content: string): ParsedTsFile {
  const filePath = rawFilePath.replace(/\\/g, '/');
  const lines = content.split('\n');
  const imports: TsImportDecl[] = [];
  const exports: TsImportDecl[] = [];
  const endpoints: TsRouteEndpoint[] = [];
  const components: TsComponentDecl[] = [];
  const jsxUsages: Array<{ componentName: string; line: number; snippet: string }> = [];
  const unresolvedDynamicImports: Array<{ line: number; snippet: string; reason: string }> = [];

  const stem = filePath.split('/').pop()?.replace(/\.[^.]+$/, '') || 'module';
  const isReactFile = filePath.endsWith('.jsx') || filePath.endsWith('.tsx') || content.includes('import React') || content.includes("from 'react'");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineNum = i + 1;

    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      continue;
    }

    // 1. Dynamic imports: import('./module') or await import(...) (TS-05)
    const dynMatch = trimmed.match(/\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/);
    if (dynMatch) {
      imports.push({
        rawStatement: trimmed,
        moduleSpecifier: dynMatch[1],
        items: [],
        isDynamic: true,
        line: lineNum,
      });
    } else if (trimmed.includes('import(')) {
      unresolvedDynamicImports.push({
        line: lineNum,
        snippet: trimmed,
        reason: 'Dynamic import with non-literal expression cannot be statically resolved',
      });
    }

    // 2. Re-exports: export * from './foo' or export { a, b } from './foo' (TS-04)
    const exportFromMatch = trimmed.match(/^export\s+(?:\*\s+as\s+[a-zA-Z0-9_]+\s+from\s+|\*\s+from\s+|{[^}]+}\s+from\s+)['"`]([^'"`]+)['"`]/);
    if (exportFromMatch) {
      const mod = exportFromMatch[1];
      const items: TsImportItem[] = [];
      const braceMatch = trimmed.match(/{([^}]+)}/);
      if (braceMatch) {
        braceMatch[1].split(',').forEach((p) => {
          const pt = p.trim();
          if (pt.includes(' as ')) {
            const [n, a] = pt.split(' as ').map((s) => s.trim());
            items.push({ name: n, alias: a });
          } else if (pt) {
            items.push({ name: pt });
          }
        });
      }
      exports.push({
        rawStatement: trimmed,
        moduleSpecifier: mod,
        items,
        isReExport: true,
        line: lineNum,
      });
      continue;
    }

    // 3. Static ES Imports & CommonJS requires (TS-01, TS-02, TS-03)
    // Named / Default / Namespace imports:
    const esImportMatch = trimmed.match(/^import\s+([\s\S]+?)\s+from\s+['"`]([^'"`]+)['"`]/);
    if (esImportMatch) {
      const clause = esImportMatch[1].trim();
      const mod = esImportMatch[2].trim();
      const items: TsImportItem[] = [];

      // Case A: namespace import `* as foo`
      if (clause.startsWith('* as ')) {
        const nsAlias = clause.replace('* as ', '').trim();
        items.push({ name: nsAlias, isNamespace: true });
      }
      // Case B: combined or named import `{ a, b as c }` or `Default, { Named }`
      else {
        let remaining = clause;
        if (!remaining.startsWith('{') && remaining.includes('{')) {
          const defaultPart = remaining.substring(0, remaining.indexOf('{')).replace(/,$/, '').trim();
          if (defaultPart) {
            items.push({ name: defaultPart, isDefault: true });
          }
          remaining = remaining.substring(remaining.indexOf('{'));
        } else if (!remaining.startsWith('{')) {
          // Pure default import `import Service from './service'` (TS-02)
          items.push({ name: remaining, isDefault: true });
          remaining = '';
        }

        if (remaining.startsWith('{')) {
          const inner = remaining.replace(/[{}]/g, '').trim();
          inner.split(',').forEach((p) => {
            const pt = p.trim();
            if (pt.includes(' as ')) {
              const [n, a] = pt.split(' as ').map((s) => s.trim());
              items.push({ name: n, alias: a });
            } else if (pt) {
              items.push({ name: pt });
            }
          });
        }
      }

      imports.push({
        rawStatement: trimmed,
        moduleSpecifier: mod,
        items,
        line: lineNum,
      });
      continue;
    }

    // CommonJS require
    const reqMatch = trimmed.match(/(?:const|let|var)\s+([a-zA-Z0-9_{},\s]+)\s*=\s*require\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/);
    if (reqMatch) {
      const clause = reqMatch[1].trim();
      const mod = reqMatch[2].trim();
      const items: TsImportItem[] = [];
      if (clause.startsWith('{')) {
        clause.replace(/[{}]/g, '').split(',').forEach((p) => {
          const pt = p.trim();
          if (pt) items.push({ name: pt });
        });
      } else {
        items.push({ name: clause, isDefault: true });
      }
      imports.push({
        rawStatement: trimmed,
        moduleSpecifier: mod,
        items,
        line: lineNum,
      });
      continue;
    }

    // 4. Express Routes (TS-06)
    const expressMatch = trimmed.match(/(?:app|router)\.(get|post|put|delete|patch|options|head)\s*\(\s*['"`]([^'"`]+)['"`]/i);
    if (expressMatch) {
      endpoints.push({
        verb: expressMatch[1].toUpperCase(),
        path: expressMatch[2],
        line: lineNum,
        snippet: trimmed,
        framework: 'Express',
      });
    }

    // 5. NestJS Decorators (TS-07)
    // @Controller('users')
    const nestControllerMatch = trimmed.match(/@Controller\s*\(\s*['"`]?([^'"`\)]*)['"`]?\s*\)/);
    if (nestControllerMatch) {
      // Look ahead for class declaration
      let cName = stem;
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        const clMatch = lines[j].match(/class\s+([a-zA-Z0-9_]+)/);
        if (clMatch) {
          cName = clMatch[1];
          break;
        }
      }

      // Scan constructor parameter injection
      const injected: string[] = [];
      const ctorMatch = content.match(/constructor\s*\(([^)]*)\)/);
      if (ctorMatch) {
        const params = ctorMatch[1].split(',');
        for (const p of params) {
          const typeMatch = p.match(/:\s*([A-Za-z0-9_]+)/);
          if (typeMatch) injected.push(typeMatch[1]);
        }
      }

      components.push({
        name: cName,
        type: 'NestController',
        filePath,
        startLine: lineNum,
        endLine: lineNum,
        snippet: trimmed,
        injectedServices: injected,
      });
    }

    // NestJS Route Handlers @Get('list'), @Post('create')
    const nestMethodMatch = trimmed.match(/@(Get|Post|Put|Delete|Patch)\s*\(\s*['"`]?([^'"`\)]*)['"`]?\s*\)/);
    if (nestMethodMatch) {
      const verb = nestMethodMatch[1].toUpperCase();
      const subPath = nestMethodMatch[2] ? `/${nestMethodMatch[2].replace(/^\//, '')}` : '';
      endpoints.push({
        verb,
        path: subPath || '/',
        line: lineNum,
        snippet: trimmed,
        framework: 'NestJS',
      });
    }

    // @Injectable()
    if (trimmed.includes('@Injectable()')) {
      let sName = stem;
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        const clMatch = lines[j].match(/class\s+([a-zA-Z0-9_]+)/);
        if (clMatch) {
          sName = clMatch[1];
          break;
        }
      }
      components.push({
        name: sName,
        type: 'NestService',
        filePath,
        startLine: lineNum,
        endLine: lineNum,
        snippet: trimmed,
      });
    }

    // 6. React JSX Component Usages (TS-08)
    if (isReactFile) {
      const jsxMatches = line.matchAll(/<([A-Z][a-zA-Z0-9_]*)\b[^>]*\/?>/g);
      for (const jm of jsxMatches) {
        const cName = jm[1];
        if (cName !== 'Fragment' && cName !== 'Route' && cName !== 'Routes' && cName !== 'Switch' && cName !== 'Provider') {
          jsxUsages.push({
            componentName: cName,
            line: lineNum,
            snippet: trimmed,
          });
        }
      }
    }
  }

  // React component declaration detection
  if (isReactFile) {
    const compMatch = content.match(/(?:export\s+default\s+function|export\s+function|function|const)\s+([A-Z][a-zA-Z0-9_]*)/);
    if (compMatch) {
      components.push({
        name: compMatch[1],
        type: 'React',
        filePath,
        startLine: 1,
        endLine: lines.length,
        snippet: `export function ${compMatch[1]}()`,
      });
    }
  }

  return {
    filePath,
    stem,
    imports,
    exports,
    endpoints,
    components,
    jsxUsages,
    unresolvedDynamicImports,
  };
}

// ============================================================================
// 4. TYPESCRIPT / JAVASCRIPT SYMBOL & MODULE RESOLVER
// ============================================================================

export class TsModuleResolver {
  private fileByPath = new Map<string, ParsedTsFile>();
  private fileByStem = new Map<string, ParsedTsFile[]>();
  private monorepoPackages = new Map<string, string>(); // packageName -> packageRootPath
  private externalManifestDeps: Set<string>;

  constructor(
    parsedFiles: ParsedTsFile[],
    packageJsons: Array<{ path: string; content: string }> = []
  ) {
    this.externalManifestDeps = new Set();

    // Index all parsed files
    for (const f of parsedFiles) {
      this.fileByPath.set(f.filePath, f);
      const existing = this.fileByStem.get(f.stem.toLowerCase()) || [];
      existing.push(f);
      this.fileByStem.set(f.stem.toLowerCase(), existing);
    }

    // Index monorepo packages (TS-09) and external npm dependencies (TS-11)
    for (const pj of packageJsons) {
      try {
        const data = JSON.parse(pj.content);
        const pkgDir = pj.path.substring(0, pj.path.lastIndexOf('/')) || '.';
        if (data.name) {
          this.monorepoPackages.set(data.name, pkgDir);
        }
        if (data.dependencies) {
          Object.keys(data.dependencies).forEach((k) => this.externalManifestDeps.add(k.toLowerCase()));
        }
        if (data.devDependencies) {
          Object.keys(data.devDependencies).forEach((k) => this.externalManifestDeps.add(k.toLowerCase()));
        }
      } catch {
        // Skip malformed JSON
      }
    }
  }

  /**
   * Resolves an import module specifier to an internal file or external module.
   */
  public resolveModule(
    sourceFile: ParsedTsFile,
    specifier: string
  ): { targetFile?: ParsedTsFile; isExternal: boolean; externalName?: string } {
    // 1. Check Node.js Built-in modules (TS-10)
    const cleanSpec = specifier.replace(/^node:/, '');
    if (NODE_BUILTINS.has(cleanSpec) || NODE_BUILTINS.has(specifier)) {
      return { isExternal: true, externalName: cleanSpec };
    }

    // 2. Check Monorepo workspace package aliases (TS-09)
    if (this.monorepoPackages.has(specifier)) {
      const pkgDir = this.monorepoPackages.get(specifier)!;
      // Look for index file in that package
      for (const ext of ['ts', 'tsx', 'js', 'jsx']) {
        const cand = `${pkgDir}/index.${ext}`;
        const candSrc = `${pkgDir}/src/index.${ext}`;
        if (this.fileByPath.has(cand)) return { targetFile: this.fileByPath.get(cand), isExternal: false };
        if (this.fileByPath.has(candSrc)) return { targetFile: this.fileByPath.get(candSrc), isExternal: false };
      }
      // Look for any file in package
      const match = Array.from(this.fileByPath.values()).find((f) => f.filePath.startsWith(`${pkgDir}/`));
      if (match) return { targetFile: match, isExternal: false };
    }

    // 3. Relative Import Resolution (TS-01, TS-02, TS-03)
    if (specifier.startsWith('.')) {
      const srcDir = sourceFile.filePath.substring(0, sourceFile.filePath.lastIndexOf('/')) || '.';
      const parts = `${srcDir}/${specifier}`.split('/');
      const resolvedParts: string[] = [];
      for (const p of parts) {
        if (p === '.' || !p) continue;
        if (p === '..') resolvedParts.pop();
        else resolvedParts.push(p);
      }
      const basePath = resolvedParts.join('/');

      // Check exact extensions
      for (const ext of ['ts', 'tsx', 'js', 'jsx']) {
        const cand = `${basePath}.${ext}`;
        if (this.fileByPath.has(cand)) return { targetFile: this.fileByPath.get(cand), isExternal: false };
      }

      // Check barrel directory index.ts / index.js (TS-04)
      for (const ext of ['ts', 'tsx', 'js', 'jsx']) {
        const cand = `${basePath}/index.${ext}`;
        if (this.fileByPath.has(cand)) return { targetFile: this.fileByPath.get(cand), isExternal: false };
      }

      // Check stem match
      const stem = specifier.split('/').pop()?.toLowerCase();
      if (stem && this.fileByStem.has(stem)) {
        const matches = this.fileByStem.get(stem)!;
        if (matches.length === 1) return { targetFile: matches[0], isExternal: false };
      }
    }

    // 4. Check Declared External Dependencies (TS-11)
    const rootPkg = specifier.startsWith('@')
      ? specifier.split('/').slice(0, 2).join('/')
      : specifier.split('/')[0];

    if (this.externalManifestDeps.has(rootPkg.toLowerCase()) || this.externalManifestDeps.has(specifier.toLowerCase())) {
      return { isExternal: true, externalName: rootPkg };
    }

    // 5. Default fallback: third-party external package
    if (!specifier.startsWith('.')) {
      return { isExternal: true, externalName: rootPkg };
    }

    return { isExternal: false };
  }

  /**
   * Resolves a barrel re-export through index.ts (TS-04).
   */
  public resolveBarrelExport(
    barrelFile: ParsedTsFile,
    symbolName: string
  ): ParsedTsFile | undefined {
    for (const exp of barrelFile.exports) {
      const target = this.resolveModule(barrelFile, exp.moduleSpecifier).targetFile;
      if (target) {
        if (exp.items.length === 0 || exp.items.some((i) => i.name === symbolName || i.alias === symbolName)) {
          return target;
        }
      }
    }
    return undefined;
  }
}

// ============================================================================
// 5. HIGH-FIDELITY JS/TS ARCHITECTURE GRAPH BUILDER
// ============================================================================

export function analyzeTypeScriptCodebase(
  files: Array<{ path: string; content: string; isBinary?: boolean }>,
  existingEntityMap?: Map<string, ArchitectureEntity>
): TsAnalysisOutput {
  const entities: ArchitectureEntity[] = [];
  const relationships: ArchitectureRelationship[] = [];
  const externalDependencies: ExternalDependencyItem[] = [];
  const unresolvedSymbols: Array<{ symbol: string; sourceFile: string; reason: string }> = [];
  const executionHints: ExecutionFlowMethodHint[] = [];
  const fileContentMap = new Map<string, string>(
    files.filter((f) => !f.isBinary).map((f) => [f.path.replace(/\\/g, '/'), f.content])
  );

  const entityMap = new Map<string, ArchitectureEntity>(existingEntityMap || []);
  const fileToEntityId = new Map<string, string>();
  const componentNameToEntityId = new Map<string, string>();

  // Extract package.json files
  const packageJsons = files.filter((f) => f.path.toLowerCase().endsWith('package.json'));
  for (const pj of packageJsons) {
    try {
      const parsed = JSON.parse(pj.content);
      if (parsed.dependencies) {
        for (const [name, version] of Object.entries(parsed.dependencies)) {
          externalDependencies.push({
            name,
            version: String(version),
            manifest: pj.path,
            type: 'npm',
          });
        }
      }
    } catch {
      // Ignore invalid JSON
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
    });
  };

  // 1. Parse all JS/TS files
  const tsFiles = files.filter(
    (f) =>
      (f.path.endsWith('.ts') ||
        f.path.endsWith('.tsx') ||
        f.path.endsWith('.js') ||
        f.path.endsWith('.jsx')) &&
      !f.isBinary
  );

  const parsedFiles: ParsedTsFile[] = [];
  for (const tf of tsFiles) {
    parsedFiles.push(parseTsSource(tf.path, tf.content));
  }

  // 2. Initialize Module Resolver
  const resolver = new TsModuleResolver(parsedFiles, packageJsons);

  // 3. Register Entities (Services, Controllers, React Components, APIs)
  const stemCounts = new Map<string, number>();
  for (const pf of parsedFiles) {
    const isTest = pf.filePath.toLowerCase().includes('/test/') || pf.filePath.toLowerCase().includes('__tests__') || pf.filePath.includes('.spec.') || pf.filePath.includes('.test.');
    if (isTest) continue;
    const lowerStem = pf.stem.toLowerCase();
    stemCounts.set(lowerStem, (stemCounts.get(lowerStem) || 0) + 1);
  }

  for (const pf of parsedFiles) {
    const isTest = pf.filePath.toLowerCase().includes('/test/') || pf.filePath.toLowerCase().includes('__tests__') || pf.filePath.includes('.spec.') || pf.filePath.includes('.test.');
    if (isTest) continue;

    const isColliding = (stemCounts.get(pf.stem.toLowerCase()) || 0) > 1 || pf.stem === 'index';
    let serviceId = sanitizeId(`${pf.stem}-service`);
    const pathParts = pf.filePath.split('/');
    let parentDir = pathParts.length > 1 ? pathParts[pathParts.length - 2] : '';
    if (['src', 'lib', 'dist'].includes(parentDir.toLowerCase()) && pathParts.length > 2) {
      parentDir = pathParts[pathParts.length - 3];
    }

    if (isColliding && parentDir) {
      serviceId = sanitizeId(`${parentDir}-${pf.stem === 'index' ? 'module' : pf.stem}-service`);
    }
    fileToEntityId.set(pf.filePath, serviceId);

    const hasReactComp = pf.components.some((c) => c.type === 'React');
    const hasNestController = pf.components.some((c) => c.type === 'NestController');
    const hasNestService = pf.components.some((c) => c.type === 'NestService');
    const hasExpressRoute = pf.endpoints.some((e) => e.framework === 'Express');
    const lowerStem = pf.stem.toLowerCase();
    const isTypeDefsFile =
      lowerStem === 'types' ||
      lowerStem === 'interfaces' ||
      pf.filePath.toLowerCase().endsWith('.d.ts');
    const isUtilityFile =
      /^(?:logger|logging|utils?|helpers?|constants?|exportutils)$/.test(lowerStem) ||
      lowerStem.includes('utils');

    let tech = 'JavaScript / Node.js';
    let entityType: ArchitectureEntity['type'] = 'Service';
    let role = 'module';

    if (hasNestController) {
      tech = 'NestJS REST Controller';
      entityType = 'Service';
      role = 'controller';
    } else if (hasNestService) {
      tech = 'NestJS Injectable Service';
      entityType = 'Service';
      role = 'service';
    } else if (hasExpressRoute) {
      tech = 'Express.js Route Service';
      entityType = 'Service';
      role = 'service';
    } else if (hasReactComp) {
      tech = 'React Component';
      entityType = 'Module';
      role = 'ui_component';
    } else if (isTypeDefsFile) {
      tech = 'TypeScript Type Definitions';
      entityType = 'Module';
      role = 'source_module';
    } else if (isUtilityFile) {
      tech = 'JS/TS Utility Module';
      entityType = 'Library';
      role = 'utility';
    } else if (pf.filePath.endsWith('.ts') || pf.filePath.endsWith('.tsx')) {
      tech = 'TypeScript Module';
      entityType = lowerStem === 'server' || lowerStem === 'main' ? 'Service' : 'Module';
      role = lowerStem === 'server' || lowerStem === 'main' ? 'service' : 'source_module';
    }

    const displayName = (pf.stem === 'index' && parentDir ? `${formatComponentName(parentDir)} Module` : formatComponentName(pf.stem)) + (hasReactComp || pf.stem.toLowerCase().includes('service') ? '' : ' Service');
    registerEntity({
      id: serviceId,
      name: displayName,
      type: entityType,
      technology: tech,
      source: 'Detected',
      description: `${tech} defined in ${pf.filePath}`,
      metadata: { filePath: pf.filePath, role },
      sourceEvidence: {
        file: pf.filePath,
        line: 1,
        snippet: pf.imports[0]?.rawStatement || `File: ${pf.filePath}`,
        description: `${tech} "${pf.stem}" in ${pf.filePath}`,
        method: 'JS/TS AST File Parser',
        confidence: 'HIGH',
      },
    });

    // Map component names
    for (const comp of pf.components) {
      componentNameToEntityId.set(comp.name, serviceId);
    }

    // Register REST API Endpoints (TS-06, TS-07)
    for (const ep of pf.endpoints) {
      const canonicalEp = canonicalApiEndpointId(ep.verb, ep.path);
      const apiId = canonicalEp.id;
      registerEntity({
        id: apiId,
        name: `${canonicalEp.method} ${canonicalEp.route}`,
        type: 'API',
        technology: `${ep.framework} REST Endpoint`,
        source: 'Detected',
        description: `HTTP ${canonicalEp.method} route exposed by ${pf.stem} in ${pf.filePath}`,
        metadata: { filePath: pf.filePath, endpoint: canonicalEp.route, method: canonicalEp.method, canonicalKey: `${canonicalEp.method} ${canonicalEp.route}` },
        sourceEvidence: {
          file: pf.filePath,
          line: ep.line,
          snippet: ep.snippet,
          description: `HTTP ${canonicalEp.method} route "${canonicalEp.route}" in ${pf.filePath}`,
          method: `${ep.framework} Route Extractor`,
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
        `${ep.framework} Route Extractor`,
        'HIGH'
      );
    }

    // Log unresolved dynamic imports
    for (const dyn of pf.unresolvedDynamicImports) {
      unresolvedSymbols.push({
        symbol: 'dynamic_import',
        sourceFile: pf.filePath,
        reason: dyn.reason,
      });
    }
  }

  // 4. Resolve Cross-Module Dependencies, React Component Trees, and NestJS Injections
  for (const pf of parsedFiles) {
    const isTest = pf.filePath.toLowerCase().includes('/test/') || pf.filePath.toLowerCase().includes('__tests__') || pf.filePath.includes('.spec.') || pf.filePath.includes('.test.');
    if (isTest) continue;

    const sourceEntityId = fileToEntityId.get(pf.filePath);
    if (!sourceEntityId) continue;

    // 4A. Static & Dynamic Module Imports (TS-01, TS-02, TS-03, TS-04, TS-05)
    const importSymbolTargets = new Map<string, string>();
    importSymbolTargets.set(pf.stem, sourceEntityId);
    for (const comp of pf.components) {
      importSymbolTargets.set(comp.name, sourceEntityId);
    }
    for (const imp of pf.imports) {
      const res = resolver.resolveModule(pf, imp.moduleSpecifier);
      if (!res.isExternal && res.targetFile) {
        let targets = [res.targetFile];

        // If target file is a barrel (index.ts), check re-exports (TS-04)
        if (res.targetFile.filePath.includes('index.') && imp.items.length > 0) {
          const resolvedTargets = imp.items
            .map((item) => resolver.resolveBarrelExport(res.targetFile!, item.name))
            .filter((t): t is ParsedTsFile => !!t);
          if (resolvedTargets.length > 0) {
            targets = resolvedTargets;
          }
        }

        for (const targetFile of targets) {
          const targetEntityId = fileToEntityId.get(targetFile.filePath);
          if (targetEntityId && targetEntityId !== sourceEntityId) {
            for (const it of imp.items) {
              const localSym = it.alias || it.name;
              if (localSym && localSym !== '*') {
                importSymbolTargets.set(localSym, targetEntityId);
                importSymbolTargets.set(localSym.toLowerCase(), targetEntityId);
              }
            }
            const specStem = imp.moduleSpecifier.split('/').pop()?.replace(/\.[^.]+$/, '');
            if (specStem) {
              importSymbolTargets.set(specStem, targetEntityId);
              importSymbolTargets.set(specStem.toLowerCase(), targetEntityId);
            }
            const protocol = imp.isDynamic ? 'JavaScript Dynamic Import' : 'ES Module / TypeScript Import';
            registerRel(
              sourceEntityId,
              targetEntityId,
              'CALLS',
              protocol,
              pf.filePath,
              imp.rawStatement,
              imp.line,
              'JS/TS Module Resolver',
              'HIGH',
              'RESOLVED_INTERNAL',
              imp.line,
              `${imp.line}`
            );
          }
        }
      }
    }

    // 4B. React JSX Component Tree References (TS-08)
    for (const jsx of pf.jsxUsages) {
      const targetEntityId = componentNameToEntityId.get(jsx.componentName);
      if (targetEntityId && targetEntityId !== sourceEntityId) {
        registerRel(
          sourceEntityId,
          targetEntityId,
          'USES',
          'React Component Rendering',
          pf.filePath,
          jsx.snippet,
          jsx.line,
          'React JSX Hierarchy Extractor',
          'HIGH',
          'RESOLVED_INTERNAL',
          jsx.line,
          `${jsx.line}`
        );
      }
    }

    // 4C. NestJS Controller Parameter Injections (TS-07)
    for (const comp of pf.components) {
      if (comp.injectedServices) {
        for (const inj of comp.injectedServices) {
          const targetEntityId = componentNameToEntityId.get(inj);
          if (targetEntityId && targetEntityId !== sourceEntityId) {
            importSymbolTargets.set(inj, targetEntityId);
            importSymbolTargets.set(inj.charAt(0).toLowerCase() + inj.slice(1), targetEntityId);
            registerRel(
              sourceEntityId,
              targetEntityId,
              'CALLS',
              'NestJS Dependency Injection',
              pf.filePath,
              comp.snippet,
              comp.startLine,
              'NestJS Dependency Injection Resolver',
              'HIGH',
              'RESOLVED_INTERNAL',
              comp.endLine,
              `${comp.startLine}-${comp.endLine}`
            );
          }
        }
      }
    }

    const rawContent = fileContentMap.get(pf.filePath);
    if (rawContent !== undefined) {
      executionHints.push(
        ...extractTsControlFlowHints(
          pf.filePath,
          rawContent,
          sourceEntityId,
          pf.endpoints,
          importSymbolTargets,
          entityMap
        )
      );
    }
  }

  return {
    entities,
    relationships,
    externalDependencies,
    unresolvedSymbols,
    executionHints,
  };
}
