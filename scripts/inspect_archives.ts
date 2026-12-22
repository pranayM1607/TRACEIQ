import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';

async function inspect(zipName: string) {
  const p = path.join(process.cwd(), 'testing files', zipName);
  const data = fs.readFileSync(p);
  const zip = await JSZip.loadAsync(data);
  console.log(`\n===================================================================`);
  console.log(`ARCHIVE: ${zipName}`);
  console.log(`===================================================================`);
  const files = Object.keys(zip.files).filter(f => !zip.files[f].dir);
  console.log('Total non-directory files:', files.length);
  files.forEach(f => console.log('  File:', f));

  const res = await analyzeCodebaseZip(data as any);
  return {
    archive: zipName,
    fileCount: files.length,
    entities: res.entities.map(e => ({ id: e.id, name: e.name, type: e.type, tech: e.technology })),
    relationships: res.relationships.map(r => ({ id: r.id, source: r.source, target: r.target, type: r.type, protocol: r.protocol })),
  };
}

async function run() {
  const c = await inspect('CurdJavaDemo.zip');
  const a = await inspect('AI-Customer-Feedback-Analyzer-main.zip');
  const n = await inspect('nodejs_microservice-master.zip');
  fs.writeFileSync('reports/inspected_test_repos.json', JSON.stringify({ c, a, n }, null, 2));
  console.log('Saved inspection to reports/inspected_test_repos.json');
}

run().catch(console.error);
