"""Build a signed APK with the installed Android SDK; no Gradle/downloads required."""
from pathlib import Path
import os, subprocess, secrets, zipfile, hashlib, json, shutil

ROOT=Path(__file__).resolve().parent
PROJECT=ROOT.parent
SDK=Path(os.environ.get('ANDROID_HOME',str(Path.home()/'AppData/Local/Android/Sdk')))
JAVA_HOME=Path(os.environ.get('JAVA_HOME',r'C:\Program Files\Android\Android Studio\jbr'))
JAVA=JAVA_HOME/'bin/java.exe'
TOOLS=SDK/'build-tools/36.0.0'
PLATFORM=SDK/'platforms/android-35/android.jar'
BUILD=ROOT/'build'
PRIVATE=ROOT/'private'
OUT=PROJECT/'output/android'
for p in [BUILD,BUILD/'classes',BUILD/'generated',BUILD/'dex',PRIVATE,OUT]:p.mkdir(parents=True,exist_ok=True)
def run(*args):
    subprocess.run([str(a) for a in args],check=True,cwd=ROOT)

# Bundle the corrected client rather than depending on an older deployed JS/service-worker cache.
# All Supabase requests still go directly to the same configured HTTPS project with the signed-in owner's token.
if not (PROJECT/'dist/index.html').exists(): raise RuntimeError('Run npm run build before packaging the APK.')
web=BUILD/'app-assets/web'
if web.exists(): shutil.rmtree(web)
web.mkdir(parents=True,exist_ok=True)
shutil.copytree(PROJECT/'dist',web,dirs_exist_ok=True)
index=(web/'index.html').read_text(encoding='utf-8')
index=index.replace('<head>','<head><script>window.__KYNTRIX_ANDROID_BUNDLED__=true;</script>',1)
(web/'index.html').write_text(index,encoding='utf-8')
(web/'android-start.html').write_text('''<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body style="font:16px sans-serif;padding:32px;background:#f8fafc;color:#064e3b">Loading Hitler Mens Wear POS...<script>(async()=>{try{if('serviceWorker'in navigator){const registrations=await navigator.serviceWorker.getRegistrations();await Promise.all(registrations.map(r=>r.unregister()));}if('caches'in window){const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('urban-pos-')).map(k=>caches.delete(k)));}}catch(e){}location.replace('/?android=2');})();</script></body></html>''',encoding='utf-8')

run(TOOLS/'aapt2.exe','compile','--dir',ROOT/'res','-o',BUILD/'resources.zip')
run(TOOLS/'aapt2.exe','link','-o',BUILD/'resources.apk','--manifest',ROOT/'AndroidManifest.xml','-I',PLATFORM,'--java',BUILD/'generated','--min-sdk-version','26','--target-sdk-version','35','-A',BUILD/'app-assets',BUILD/'resources.zip')
sources=list((ROOT/'src').rglob('*.java'))+list((BUILD/'generated').rglob('*.java'))
run(JAVA_HOME/'bin/javac.exe','-encoding','UTF-8','-source','8','-target','8','-bootclasspath',str(PLATFORM)+os.pathsep+str(TOOLS/'core-lambda-stubs.jar'),'-d',BUILD/'classes',*sources)
run(JAVA_HOME/'bin/jar.exe','cf',BUILD/'classes.jar','-C',BUILD/'classes','.')
run(JAVA,'-cp',TOOLS/'lib/d8.jar','com.android.tools.r8.D8','--lib',PLATFORM,'--min-api','26','--output',BUILD/'dex',BUILD/'classes.jar')
unsigned=BUILD/'unsigned.apk'
with zipfile.ZipFile(BUILD/'resources.apk') as source,zipfile.ZipFile(unsigned,'w',zipfile.ZIP_DEFLATED) as target:
    for info in source.infolist(): target.writestr(info,source.read(info.filename))
    for dex in (BUILD/'dex').glob('*.dex'):target.write(dex,dex.name)
run(TOOLS/'zipalign.exe','-f','-p','4',unsigned,BUILD/'aligned.apk')
password=PRIVATE/'signing-password.txt'
keystore=PRIVATE/'hitler-pos-release.p12'
if not keystore.exists():
    if not password.exists():password.write_text(secrets.token_urlsafe(32),encoding='utf-8')
    run(JAVA_HOME/'bin/keytool.exe','-genkeypair','-keystore',keystore,'-storetype','PKCS12','-storepass:file',password,'-keypass:file',password,'-alias','hitler-pos','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Karthikeyan KM, OU=Software Development, O=KYNTRIX Technology, C=IN')
apk=OUT/'Hitler-Mens-Wear-POS-v1.0.12.apk'
run(JAVA,'-jar',TOOLS/'lib/apksigner.jar','sign','--ks',keystore,'--ks-key-alias','hitler-pos','--ks-pass','file:'+str(password),'--out',apk,BUILD/'aligned.apk')
run(JAVA,'-jar',TOOLS/'lib/apksigner.jar','verify','--verbose','--print-certs',apk)
metadata={'file':apk.name,'package':'com.kyntrix.hitlerpos','version':'1.0.12','minimum_android':'8.0 (API 26)','target_sdk':35,'website':'https://hitler-pos.vercel.app/','client':'Staff-only Face ID login + morning code, Owner secret code, Print + WhatsApp, zero-GST billing, fast QR scanner & Face ID','sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'bytes':apk.stat().st_size}
(OUT/'build-info.json').write_text(json.dumps(metadata,indent=2))
(OUT/(apk.name+'.sha256')).write_text(metadata['sha256']+'  '+apk.name+'\n')
print('APK ready:',apk)
print('Signing key retained privately in android-apk/private. Keep it for future updates.')
