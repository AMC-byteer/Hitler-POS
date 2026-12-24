import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.dirname(ROOT);
const SDK = process.env.ANDROID_HOME || path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const JAVA_HOME = process.env.JAVA_HOME || 'C:\\Program Files\\Android\\Android Studio\\jbr';
const JAVA = path.join(JAVA_HOME, 'bin', 'java.exe');
const TOOLS = path.join(SDK, 'build-tools', '36.0.0');
const PLATFORM = path.join(SDK, 'platforms', 'android-35', 'android.jar');
const BUILD = path.join(ROOT, 'build');
const PRIVATE = path.join(ROOT, 'private');
const OUT = path.join(PROJECT, 'output', 'android');

for (const dir of [
  BUILD,
  path.join(BUILD, 'classes'),
  path.join(BUILD, 'generated'),
  path.join(BUILD, 'dex'),
  PRIVATE,
  OUT,
]) {
  fs.mkdirSync(dir, { recursive: true });
}

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
}

function collectJava(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJava(full));
    else if (entry.name.endsWith('.java')) out.push(full);
  }
  return out;
}

if (!fs.existsSync(path.join(PROJECT, 'dist', 'index.html'))) {
  throw new Error('Run npm run build before packaging the APK.');
}

// Clean stale hashed bundles from prior builds before copying dist/
const web = path.join(BUILD, 'app-assets', 'web');
fs.rmSync(web, { recursive: true, force: true });
fs.mkdirSync(web, { recursive: true });
fs.cpSync(path.join(PROJECT, 'dist'), web, { recursive: true });

const indexHtml = fs.readFileSync(path.join(web, 'index.html'), 'utf8').replace(
  '<head>',
  '<head><script>window.__KYNTRIX_ANDROID_BUNDLED__=true;</script>',
);
fs.writeFileSync(path.join(web, 'index.html'), indexHtml, 'utf8');
fs.writeFileSync(
  path.join(web, 'android-start.html'),
  `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body style="font:16px sans-serif;padding:32px;background:#f8fafc;color:#064e3b">Loading Hitler Mens Wear POS...<script>(async()=>{try{if('serviceWorker'in navigator){const registrations=await navigator.serviceWorker.getRegistrations();await Promise.all(registrations.map(r=>r.unregister()));}if('caches'in window){const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('urban-pos-')||k.startsWith('kyntrix-pos-')).map(k=>caches.delete(k)));}}catch(e){}location.replace('/?android=2');})();</script></body></html>`,
  'utf8',
);

// Clean generated/classes/dex so old artifacts never accumulate
for (const sub of ['classes', 'generated', 'dex']) {
  const dir = path.join(BUILD, sub);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

run(path.join(TOOLS, 'aapt2.exe'), [
  'compile',
  '--dir',
  path.join(ROOT, 'res'),
  '-o',
  path.join(BUILD, 'resources.zip'),
]);

run(path.join(TOOLS, 'aapt2.exe'), [
  'link',
  '-o',
  path.join(BUILD, 'resources.apk'),
  '--manifest',
  path.join(ROOT, 'AndroidManifest.xml'),
  '-I',
  PLATFORM,
  '--java',
  path.join(BUILD, 'generated'),
  '--min-sdk-version',
  '26',
  '--target-sdk-version',
  '35',
  '-A',
  path.join(BUILD, 'app-assets'),
  path.join(BUILD, 'resources.zip'),
]);

const sources = [
  ...collectJava(path.join(ROOT, 'src')),
  ...collectJava(path.join(BUILD, 'generated')),
];

run(path.join(JAVA_HOME, 'bin', 'javac.exe'), [
  '-encoding',
  'UTF-8',
  '-source',
  '8',
  '-target',
  '8',
  '-bootclasspath',
  `${PLATFORM}${path.delimiter}${path.join(TOOLS, 'core-lambda-stubs.jar')}`,
  '-d',
  path.join(BUILD, 'classes'),
  ...sources,
]);

run(path.join(JAVA_HOME, 'bin', 'jar.exe'), [
  'cf',
  path.join(BUILD, 'classes.jar'),
  '-C',
  path.join(BUILD, 'classes'),
  '.',
]);

run(JAVA, [
  '-cp',
  path.join(TOOLS, 'lib', 'd8.jar'),
  'com.android.tools.r8.D8',
  '--lib',
  PLATFORM,
  '--min-api',
  '26',
  '--output',
  path.join(BUILD, 'dex'),
  path.join(BUILD, 'classes.jar'),
]);

function normalizeZipSlashes(zipPath) {
  const buf = fs.readFileSync(zipPath);
  const eocdSig = 0x06054b50;
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === eocdSig) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid ZIP: EOCD not found');
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;
  for (let e = 0; e < totalEntries; e++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    for (let k = 0; k < nameLen; k++) {
      if (buf[pos + 46 + k] === 0x5c) buf[pos + 46 + k] = 0x2f;
    }
    if (buf.readUInt32LE(localHeaderOffset) === 0x04034b50) {
      const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      for (let k = 0; k < lNameLen; k++) {
        if (buf[localHeaderOffset + 30 + k] === 0x5c) {
          buf[localHeaderOffset + 30 + k] = 0x2f;
        }
      }
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  fs.writeFileSync(zipPath, buf);
}

const unsigned = path.join(BUILD, 'unsigned.apk');
fs.copyFileSync(path.join(BUILD, 'resources.apk'), unsigned);

const dexDir = path.join(BUILD, 'dex');
const dexFiles = fs
  .readdirSync(dexDir)
  .filter((f) => f.endsWith('.dex'));
for (const dex of dexFiles) {
  run(path.join(JAVA_HOME, 'bin', 'jar.exe'), [
    'ufM',
    unsigned,
    '-C',
    dexDir,
    dex,
  ]);
}
normalizeZipSlashes(unsigned);

const aligned = path.join(BUILD, 'aligned.apk');
run(path.join(TOOLS, 'zipalign.exe'), ['-f', '-p', '4', unsigned, aligned]);

const passwordPath = path.join(PRIVATE, 'signing-password.txt');
const keystorePath = path.join(PRIVATE, 'hitler-pos-release.p12');
if (!fs.existsSync(keystorePath)) {
  if (!fs.existsSync(passwordPath)) {
    fs.writeFileSync(passwordPath, crypto.randomBytes(24).toString('base64url'), 'utf8');
  }
  run(path.join(JAVA_HOME, 'bin', 'keytool.exe'), [
    '-genkeypair',
    '-keystore',
    keystorePath,
    '-storetype',
    'PKCS12',
    `-storepass:file:${passwordPath}`,
    `-keypass:file:${passwordPath}`,
    '-alias',
    'hitler-pos',
    '-keyalg',
    'RSA',
    '-keysize',
    '3072',
    '-validity',
    '10000',
    '-dname',
    'CN=Karthikeyan KM, OU=Software Development, O=KYNTRIX Technology, C=IN',
  ]);
}

const apk = path.join(OUT, 'Hitler-Mens-Wear-POS-v1.0.16.apk');
run(JAVA, [
  '-jar',
  path.join(TOOLS, 'lib', 'apksigner.jar'),
  'sign',
  '--ks',
  keystorePath,
  '--ks-key-alias',
  'hitler-pos',
  '--ks-pass',
  `file:${passwordPath}`,
  '--out',
  apk,
  aligned,
]);

run(JAVA, [
  '-jar',
  path.join(TOOLS, 'lib', 'apksigner.jar'),
  'verify',
  '--verbose',
  '--print-certs',
  apk,
]);

const apkBytes = fs.readFileSync(apk);
const sha256 = crypto.createHash('sha256').update(apkBytes).digest('hex');
const metadata = {
  file: path.basename(apk),
  package: 'com.kyntrix.hitlerpos',
  version: '1.0.16',
  minimum_android: '8.0 (API 26)',
  target_sdk: 35,
  website: 'https://hitler-pos.vercel.app/',
  client:
    'Require cloud link on empty Secret Code unlock, auto-restore Owner vault token, and show Email sign-in prompt when cloud session is unlinked',
  sha256,
  bytes: apkBytes.length,
};
fs.writeFileSync(path.join(OUT, 'build-info.json'), JSON.stringify(metadata, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT, `${path.basename(apk)}.sha256`), `${sha256}  ${path.basename(apk)}\n`, 'utf8');

console.log('APK ready:', apk);
console.log('Size:', apkBytes.length, 'bytes | SHA256:', sha256);
