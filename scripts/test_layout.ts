import fs from 'fs';
import path from 'path';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { computeBaseGraphLayout } from '../src/engine/graphLayout';

async function testLayoutBounds(zipName: string) {
  const filePath = path.resolve('Testing Files', zipName);
  const buf = fs.readFileSync(filePath);
  const res = await analyzeCodebaseZip(buf);

  const layout = computeBaseGraphLayout(res.entities, res.relationships, 'LR');

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  layout.positions.forEach((pos) => {
    if (pos.x < minX) minX = pos.x;
    if (pos.x + pos.width > maxX) maxX = pos.x + pos.width;
    if (pos.y < minY) minY = pos.y;
    if (pos.y + pos.height > maxY) maxY = pos.y + pos.height;
  });

  const width = maxX - minX;
  const height = maxY - minY;
  const aspectRatio = (width / height).toFixed(2);

  console.log(`[${zipName}]`);
  console.log(`  Entities: ${res.entities.length}, Rels: ${res.relationships.length}`);
  console.log(`  Relationships:`);
  res.relationships.forEach(r => console.log(`    ${r.source} -[${r.type}]-> ${r.target}`));
  console.log(`  Canvas Bounding Box: ${width.toFixed(0)}px x ${height.toFixed(0)}px (aspect ratio: ${aspectRatio})`);
  console.log(`  Positions:`);
  layout.positions.forEach((pos, id) => {
    console.log(`    - ${id}: x=${pos.x.toFixed(0)}, y=${pos.y.toFixed(0)}`);
  });
  console.log('');
}

async function main() {
  await testLayoutBounds('CurdJavaDemo.zip');
  await testLayoutBounds('AI-Customer-Feedback-Analyzer-main.zip');
  await testLayoutBounds('microservices-demo-main.zip');
}

main().catch(console.error);
