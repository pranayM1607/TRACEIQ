import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';

async function inspect(zipName: string) {
  const p = path.resolve('Testing Files', zipName);
  if (!fs.existsSync(p)) {
    console.log(`[NOT FOUND] ${zipName}`);
    return;
  }
  const buf = fs.readFileSync(p);
  const res = await analyzeCodebaseZip(buf);
  const arch = reconstructArchitecture(res);
  console.log(`\n=== ${zipName} ===`);
  console.log(`Total entities: ${arch.entities.length}, Total relationships: ${arch.relationships.length}`);
  const typeMap: Record<string, Array<{ id: string; name: string; degree: number }>> = {};
  
  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  arch.relationships.forEach(r => {
    inDeg.set(r.target, (inDeg.get(r.target) || 0) + 1);
    outDeg.set(r.source, (outDeg.get(r.source) || 0) + 1);
  });

  arch.entities.forEach(e => {
    if (!typeMap[e.type]) typeMap[e.type] = [];
    const deg = (inDeg.get(e.id) || 0) + (outDeg.get(e.id) || 0);
    typeMap[e.type].push({ id: e.id, name: e.name, degree: deg });
  });

  for (const [t, list] of Object.entries(typeMap)) {
    console.log(`Type: ${t} (${list.length})`);
    list.forEach(item => {
      console.log(`  - ${item.id} ("${item.name}") -> degree=${item.degree}`);
    });
  }
}

async function main() {
  await inspect('CurdJavaDemo.zip');
  await inspect('microservices-demo-main.zip');
}

main().catch(console.error);
