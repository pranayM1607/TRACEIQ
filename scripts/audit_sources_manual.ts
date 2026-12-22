import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

async function auditCurdJavaDemo() {
  const buf = fs.readFileSync(path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip'));
  const zip = await JSZip.loadAsync(buf);
  console.log('===================================================================');
  console.log('1. SOURCE AUDIT: CurdJavaDemo');
  console.log('===================================================================');
  
  const files = [
    'CurdJavaDemo/src/main/java/in/curdjava/CurdJavaDemo/controller/StudentController.java',
    'CurdJavaDemo/src/main/java/in/curdjava/CurdJavaDemo/services/StudentService.java',
    'CurdJavaDemo/src/main/java/in/curdjava/CurdJavaDemo/repository/StudentRepo.java',
    'CurdJavaDemo/src/main/java/in/curdjava/CurdJavaDemo/entity/Student.java',
    'CurdJavaDemo/src/main/java/in/curdjava/CurdJavaDemo/CurdJavaDemoApplication.java',
    'CurdJavaDemo/src/main/resources/application.properties',
  ];

  for (const f of files) {
    if (zip.files[f]) {
      console.log(`\n--- [FILE] ${f} ---`);
      console.log(await zip.files[f].async('string'));
    }
  }
}

async function auditPythonFeedback() {
  const buf = fs.readFileSync(path.join(process.cwd(), 'testing files', 'AI-Customer-Feedback-Analyzer-main.zip'));
  const zip = await JSZip.loadAsync(buf);
  console.log('\n===================================================================');
  console.log('2. SOURCE AUDIT: AI-Customer-Feedback-Analyzer');
  console.log('===================================================================');
  
  const files = [
    'AI-Customer-Feedback-Analyzer-main/app.py',
    'AI-Customer-Feedback-Analyzer-main/requirements.txt',
  ];

  for (const f of files) {
    if (zip.files[f]) {
      console.log(`\n--- [FILE] ${f} ---`);
      const content = await zip.files[f].async('string');
      // Print first 60 lines
      const lines = content.split('\n');
      console.log(lines.slice(0, 70).join('\n'));
      if (lines.length > 70) console.log(`... [${lines.length - 70} more lines]`);
    }
  }
}

async function auditNodeMicroservice() {
  const buf = fs.readFileSync(path.join(process.cwd(), 'testing files', 'nodejs_microservice-master.zip'));
  const zip = await JSZip.loadAsync(buf);
  console.log('\n===================================================================');
  console.log('3. SOURCE AUDIT: nodejs_microservice');
  console.log('===================================================================');
  
  const files = [
    'nodejs_microservice-master/docker-compose.yml',
    'nodejs_microservice-master/customer/src/index.js',
    'nodejs_microservice-master/customer/src/api/customer.js',
    'nodejs_microservice-master/customer/src/services/customer-service.js',
    'nodejs_microservice-master/customer/src/database/repository/customer-repository.js',
    'nodejs_microservice-master/customer/src/database/connection.js',
    'nodejs_microservice-master/products/src/api/products.js',
    'nodejs_microservice-master/proxy/nginx.conf',
    'nodejs_microservice-master/gateway/index.js',
  ];

  for (const f of files) {
    if (zip.files[f]) {
      console.log(`\n--- [FILE] ${f} ---`);
      const content = await zip.files[f].async('string');
      const lines = content.split('\n');
      console.log(lines.slice(0, 40).join('\n'));
      if (lines.length > 40) console.log(`... [${lines.length - 40} more lines]`);
    }
  }
}

async function run() {
  let log = '';
  const capture = (msg: string) => { log += msg + '\n'; };

  const bufJava = fs.readFileSync(path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip'));
  const zipJava = await JSZip.loadAsync(bufJava);
  capture('===================================================================');
  capture('1. SOURCE AUDIT: CurdJavaDemo');
  capture('===================================================================');
  for (const name of Object.keys(zipJava.files)) {
    if (name.endsWith('.java') || name.endsWith('application.properties')) {
      capture(`\n--- [FILE] ${name} ---`);
      capture(await zipJava.files[name].async('string'));
    }
  }

  const bufPy = fs.readFileSync(path.join(process.cwd(), 'testing files', 'AI-Customer-Feedback-Analyzer-main.zip'));
  const zipPy = await JSZip.loadAsync(bufPy);
  capture('\n===================================================================');
  capture('2. SOURCE AUDIT: AI-Customer-Feedback-Analyzer');
  capture('===================================================================');
  for (const name of Object.keys(zipPy.files)) {
    if (name.endsWith('.py') || name.endsWith('requirements.txt')) {
      capture(`\n--- [FILE] ${name} ---`);
      capture(await zipPy.files[name].async('string'));
    }
  }

  fs.writeFileSync(path.join(process.cwd(), 'reports', 'source_audit_raw.txt'), log, 'utf-8');
  console.log('Wrote source audit to reports/source_audit_raw.txt');
}

run().catch(console.error);
