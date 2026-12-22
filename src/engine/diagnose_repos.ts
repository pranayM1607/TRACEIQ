import fs from 'fs';
import { analyzeCodebaseZip } from './codebaseAnalyzer';

async function diagnose() {
  const repos = [
    { name: 'Agent Skills', file: 'testing files/agent-skills-main.zip' },
    { name: 'AI Customer Feedback Analyzer', file: 'testing files/AI-Customer-Feedback-Analyzer-main.zip' },
    { name: 'Online Boutique', file: 'testing files/microservices-demo-main.zip' },
    { name: 'StartupSense', file: 'testing files/startupsense-main.zip' },
    { name: 'WandorAI', file: 'testing files/Test2-main.zip' },
  ];

  for (const repo of repos) {
    console.log(`\n===============================================================`);
    console.log(`ANALYZING: ${repo.name} (${repo.file})`);
    console.log(`===============================================================`);
    
    if (!fs.existsSync(repo.file)) {
      console.error(`File not found: ${repo.file}`);
      continue;
    }

    const buf = fs.readFileSync(repo.file);
    const blob = new Blob([buf]);
    const result = await analyzeCodebaseZip(blob);

    console.log(`Success: ${result.success}`);
    console.log(`System Name: ${result.systemName}`);
    console.log(`Files Scanned: ${result.filesScanned}`);
    console.log(`Inventory Files: ${result.inventory?.total_files}, Folders: ${result.inventory?.total_folders}`);
    console.log(`Manifests Found: ${result.manifestsFound.join(', ')}`);
    console.log(`Scope: ${result.scope}, Limited: ${result.isLimitedArchitecture} (${result.limitedArchitectureReason})`);
    console.log(`Entities (${result.entities.length}):`);
    result.entities.forEach((e) => {
      console.log(`  - [${e.type}] ${e.id} ("${e.name}") [tech: ${e.technology}] (path: ${e.metadata?.filePath || 'none'})`);
    });
    console.log(`Relationships (${result.relationships.length}):`);
    result.relationships.forEach((r) => {
      console.log(`  - ${r.source} --(${r.type} / ${r.protocol})--> ${r.target} [conf: ${r.sourceEvidence?.confidence}, method: ${r.extractionMethod}] (${r.sourceEvidence?.file})`);
    });
  }
}

diagnose().catch(console.error);
