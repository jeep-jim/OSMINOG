'use strict';

const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {verifyCrx,runtimeFiles}=require('./mouse-extension-crx.cjs');

// This is the reviewed, developer- and Chrome Web Store-signed package shipped
// with Mouse. Default installation has no caller-selected URL, ID or verifier.
const GOOGLE_TRANSLATE=Object.freeze({
 id:'aapbdbdomjkkjkaonfhkkikfgjllcleb',version:'2.0.18',bytes:1156366,
 sha256:'f2717e06e01c458959f5935c45eb2bff9286ca66cff0fc51980803f3a3dbd1fd'
});
async function readPackagedGoogleTranslate(){
 const file=path.join(__dirname,'mouse','extension-defaults','google-translate.crx'),stat=await fs.lstat(file);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==GOOGLE_TRANSLATE.bytes)throw Error('Комплектный Google Translate повреждён');
 const bytes=await fs.readFile(file);
 if(bytes.length!==GOOGLE_TRANSLATE.bytes||createHash('sha256').update(bytes).digest('hex')!==GOOGLE_TRANSLATE.sha256)throw Error('Комплектный Google Translate повреждён');
 const crx=verifyCrx(bytes,GOOGLE_TRANSLATE.id),manifest=JSON.parse(runtimeFiles(crx).get('manifest.json').toString());
 if(manifest.version!==GOOGLE_TRANSLATE.version)throw Error('Версия комплектного Google Translate не совпала');
 return{...crx,bytes};
}
module.exports={GOOGLE_TRANSLATE,readPackagedGoogleTranslate};
