import JSZip from 'jszip';
import { generateSampleCodebaseZip } from '../src/data/sampleZipGenerator';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';

async function main() {
  console.log('1. Starting generateSampleCodebaseZip...');
  // In Node environment, JSZip generateAsync with 'uint8array' or 'nodebuffer'
  const zip = new JSZip();
  // We can call generateSampleCodebaseZip directly
  const blob = await generateSampleCodebaseZip();
  console.log('2. Blob generated, size:', blob.size, 'type:', blob.type);

  console.log('3. Calling analyzeCodebaseZip...');
  try {
    const result = await analyzeCodebaseZip(
      blob,
      (p) => {
        console.log(`[Stage ${p.stage}/10] ${p.stageName}: ${p.message}`);
      }
    );
    console.log('4. Analysis finished! Success:', result.success);
    console.log('Entities count:', result.entities?.length);
    console.log('Relationships count:', result.relationships?.length);
  } catch (err: any) {
    console.error('5. CAUGHT ERROR IN analyzeCodebaseZip:');
    console.error(err);
    if (err.stack) {
      console.error('STACK TRACE:');
      console.error(err.stack);
    }
  }
}

main();
