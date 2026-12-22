import * as fs from 'fs';
import * as path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { GraphProjectionService } from '../src/engine/graphProjectionService';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';

async function validateRepo(zipPath: string, repoName: string) {
  console.log(`\n================================================================`);
  console.log(`ANALYZING REAL REPOSITORY: ${repoName}`);
  console.log(`Path: ${zipPath}`);
  console.log(`================================================================`);

  if (!fs.existsSync(zipPath)) {
    throw new Error(`File not found: ${zipPath}`);
  }

  const buffer = fs.readFileSync(zipPath);
  const analysis = await analyzeCodebaseZip(buffer);

  const model = reconstructArchitecture({
    systemName: repoName,
    version: '1.0.0',
    inputType: 'codebase',
    entities: analysis.entities,
    relationships: analysis.relationships,
    inventory: analysis.inventory,
  });

  const projections = GraphProjectionService.projectRelationships(model.relationships);
  const s = projections.summary;

  console.log(`Total Entities:      ${model.entities.length}`);
  console.log(`Total Relationships: ${model.relationships.length}`);
  console.log(`----------------------------------------------------------------`);
  console.log(`PROJECTIONS SUMMARY:`);
  console.log(`  Dependency:   ${s.dependencyCount} edges (${((s.dependencyCount / Math.max(1, s.totalCount)) * 100).toFixed(1)}%)`);
  console.log(`  Containment:  ${s.containmentCount} edges (${((s.containmentCount / Math.max(1, s.totalCount)) * 100).toFixed(1)}%)`);
  console.log(`  API Exposure: ${s.apiExposureCount} edges (${((s.apiExposureCount / Math.max(1, s.totalCount)) * 100).toFixed(1)}%)`);
  console.log(`  Other:        ${s.otherCount} edges (${((s.otherCount / Math.max(1, s.totalCount)) * 100).toFixed(1)}%)`);
  console.log(`  Total Sum:    ${s.totalCount}`);
  console.log(`----------------------------------------------------------------`);
  console.log(`Relationship Type Breakdown:`, JSON.stringify(s.breakdown, null, 2));

  // Verify conservation
  const sumCheck = s.totalCount === s.dependencyCount + s.containmentCount + s.apiExposureCount + s.otherCount;
  const lengthCheck = s.totalCount === model.relationships.length;
  console.log(`Conservation Invariance Check: ${sumCheck && lengthCheck ? 'PASS' : 'FAIL'}`);

  const uniqueDepPairsCount = new Set(projections.dependency.map((r) => `${r.source}->${r.target}`)).size;

  // Run Objective 2 Analysis on model
  const obj2 = Objective2AnalysisEngine.analyzeArchitecture(model);
  console.log(`Objective 2 Unique Edge Pairs in Dependency Graph: ${obj2.complexity.edge_count} (Dependency Relationships: ${obj2.complexity.dependency_relationships_count})`);
  console.log(`Objective 2 Architecture Model Relationships: ${obj2.architecture.relationships.length}`);

  const obj2Preserved = obj2.architecture.relationships.length === model.relationships.length &&
                        obj2.architecture.entities.length === model.entities.length &&
                        obj2.complexity.edge_count === uniqueDepPairsCount &&
                        obj2.complexity.dependency_relationships_count === s.dependencyCount;
  console.log(`Objective 2 Isolation & Model Retention: ${obj2Preserved ? 'PASS' : 'FAIL'}`);

  return {
    repoName,
    entities: model.entities.length,
    relationships: model.relationships.length,
    summary: s,
    breakdown: s.breakdown,
    obj2EdgeCount: obj2.complexity.edge_count,
    passed: sumCheck && lengthCheck && obj2Preserved,
  };
}

async function main() {
  const repos = [
    { name: 'CurdJavaDemo', path: path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip') },
    { name: 'microservices-demo', path: path.join(process.cwd(), 'testing files', 'microservices-demo-main.zip') },
    { name: 'startupsense', path: path.join(process.cwd(), 'testing files', 'startupsense-main.zip') },
  ];

  const results = [];
  for (const r of repos) {
    try {
      const res = await validateRepo(r.path, r.name);
      results.push(res);
    } catch (err) {
      console.error(`Error analyzing ${r.name}:`, err);
      process.exit(1);
    }
  }

  console.log('\n================================================================');
  console.log('REAL REPOSITORY VALIDATION SUMMARY TABLE');
  console.log('================================================================');
  console.table(
    results.map((r) => ({
      Repository: r.repoName,
      Entities: r.entities,
      TotalRels: r.relationships,
      Dependency: r.summary.dependencyCount,
      Containment: r.summary.containmentCount,
      ApiExposure: r.summary.apiExposureCount,
      Other: r.summary.otherCount,
      Obj2DepEdges: r.obj2EdgeCount,
      Verified: r.passed ? 'YES' : 'NO',
    }))
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
