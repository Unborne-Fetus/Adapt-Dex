import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const tools = path.dirname(fileURLToPath(import.meta.url));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'adapt-android-save-test-'));
try {
  const androidDir = path.join(temp, 'android', 'app', 'src', 'main');
  await fs.mkdir(androidDir, { recursive: true });
  await fs.writeFile(path.join(androidDir, 'AndroidManifest.xml'), '<manifest><application/></manifest>');
  execFileSync(process.execPath, [path.join(tools, 'patch_android.mjs')], { cwd: temp });
  const folder = path.join(androidDir, 'java', 'com', 'briskemerald', 'briskdex');
  const source = path.join(folder, 'SaveDocumentWriter.java');
  const plugin = await fs.readFile(path.join(folder, 'SaveFilePickerPlugin.java'), 'utf8');
  assert.match(plugin, /SaveDocumentWriter\.replace\(/);
  assert.match(plugin, /pendingFile\.exists\(\)/);
  assert.match(plugin, /android\.system\.Os\.rename\(/);
  assert.equal(await fs.readFile(source, 'utf8'), await fs.readFile(path.join(tools, 'android', 'SaveDocumentWriter.java'), 'utf8'));
  execFileSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-d', temp, source,
    path.join(tools, 'android', 'SaveDocumentWriterTest.java')], { stdio: 'inherit' });
  execFileSync('java', ['-cp', temp, 'com.briskemerald.briskdex.SaveDocumentWriterTest'], { stdio: 'inherit' });
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
