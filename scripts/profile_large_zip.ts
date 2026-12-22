import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { computeBaseGraphLayout } from '../src/engine/graphLayout';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';

interface BenchmarkProfile {
  archiveName: string;
  fileSizeBytes: number;
  totalEntries: number;
  inventoryFiles: number;
  sourceFilesScanned: number;
  entities: number;
  relationships: number;
  timings: Record<string, number>;
  totalDurationMs: number;
  layoutDurationMs: number;
  riskDurationMs: number;
}

async function profileArchive(zipFileName: string): Promise<BenchmarkProfile> {
  const filePath = path.resolve('Testing Files', zipFileName);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Archive not found: ${filePath}`);
  }

  const stat = fs.statSync(filePath);
  const buf = fs.readFileSync(filePath);

  const stageTimestamps: Record<string, number> = {};
  const stageDurations: Record<string, number> = {};
  let lastStageName = 'init';
  let lastTime = Date.now();

  const totalStart = Date.now();
  const res = await analyzeCodebaseZip(buf, (progress) => {
    const now = Date.now();
    if (progress.stageName !== lastStageName) {
      if (lastStageName !== 'init') {
        stageDurations[lastStageName] = (stageDurations[lastStageName] || 0) + (now - lastTime);
      }
      lastStageName = progress.stageName;
      lastTime = now;
      stageTimestamps[progress.stageName] = now;
    }
  });
  const totalAnalysisMs = Date.now() - totalStart;
  if (lastStageName) {
    stageDurations[lastStageName] = (stageDurations[lastStageName] || 0) + (Date.now() - lastTime);
  }

  // Measure Graph Layout duration
  const layoutStart = Date.now();
  const layout = computeBaseGraphLayout(res.entities, res.relationships, 'LR');
  const layoutDurationMs = Date.now() - layoutStart;

  // Measure Risk Engine calculation duration
  const riskStart = Date.now();
  const model = {
    id: 'test-model',
    name: res.systemName,
    systemName: res.systemName,
    version: '1.0.0',
    description: '',
    entities: res.entities,
    relationships: res.relationships,
    extractedAt: new Date().toISOString(),
    sourceArtifacts: [zipFileName],
    inputType: 'codebase' as const,
    inventory: res.inventory,
    codebaseGraph: res.codebaseGraph,
    scope: 'complete' as const,
  };
  const analysis = Objective2AnalysisEngine.analyzeArchitecture(model);
  Objective2AnalysisEngine.calculateDeterministicRiskScore(analysis);
  const riskDurationMs = Date.now() - riskStart;

  return {
    archiveName: zipFileName,
    fileSizeBytes: stat.size,
    totalEntries: res.inventory?.total_files || res.filesScanned,
    inventoryFiles: res.inventory?.total_files || res.filesScanned,
    sourceFilesScanned: res.inventory?.files.filter((f) => f.category === 'source').length || 0,
    entities: res.entities.length,
    relationships: res.relationships.length,
    timings: stageDurations,
    totalDurationMs: totalAnalysisMs,
    layoutDurationMs,
    riskDurationMs,
  };
}

async function runProfiles() {
  const archives = [
    'CurdJavaDemo.zip',
    'AI-Customer-Feedback-Analyzer-main.zip',
    'microservices-demo-main.zip',
    'phishing-ai-extention-main (1).zip',
    'claude-code-main.zip',
  ];

  console.log('===================================================================');
  console.log('TRACEIQ LARGE-ZIP & WORKFLOW PERFORMANCE PROFILING');
  console.log('===================================================================\n');

  const results: BenchmarkProfile[] = [];

  for (const name of archives) {
    try {
      console.log(`Profiling ${name}...`);
      const profile = await profileArchive(name);
      results.push(profile);
      console.log(`  -> Total Ingestion Time: ${profile.totalDurationMs}ms`);
      console.log(`  -> Inventory Files: ${profile.inventoryFiles}, Entities: ${profile.entities}, Rels: ${profile.relationships}`);
      console.log(`  -> Layout Duration: ${profile.layoutDurationMs}ms, Risk Calc: ${profile.riskDurationMs}ms`);
      console.log('  -> Stage Breakdown:');
      for (const [stg, ms] of Object.entries(profile.timings)) {
        console.log(`       * ${stg}: ${ms}ms`);
      }
      console.log('');
    } catch (err: any) {
      console.error(`  [FAILED] ${name}: ${err.message}`);
    }
  }

  return results;
}

if (process.argv[1]?.includes('profile_large_zip')) {
  runProfiles().then(() => process.exit(0)).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
