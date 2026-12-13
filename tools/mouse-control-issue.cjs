#!/usr/bin/env node
'use strict';

// Standalone Node 24 tool. Run only locally on the owner's Mac. It makes no
// network calls, takes no secret arguments and never reads existing credentials.
// Only control-owner.json belongs on the identity service. Keep password.txt
// and key.txt off that server and move them to separate protected storage.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Kept local so the owner can run this single file without a project checkout.
// A compatibility test checks the verifier with the production PasswordHasher.
const SCRYPT = Object.freeze({N:32768, r:8, p:3, maxmem:40 * 1024 * 1024});

function issue() {
  const passwordBytes = crypto.randomBytes(24);
  const salt = crypto.randomBytes(16);
  let digest;
  try {
    const password = passwordBytes.toString('base64url');
    const pair = crypto.generateKeyPairSync('ed25519');
    // OKP "d" for Ed25519 is its 32-byte private seed in unpadded base64url.
    const key = pair.privateKey.export({format:'jwk'}).d;
    const publicKey = pair.publicKey.export({type:'spki',format:'der'}).toString('base64');
    digest = crypto.scryptSync(password, salt, 32, SCRYPT);
    return {password,key,verifier:{v:1,passwordSalt:salt.toString('base64'),passwordHash:digest.toString('base64'),publicKey}};
  } finally {
    passwordBytes.fill(0);
    salt.fill(0);
    digest?.fill(0);
  }
}

function check(ok) {
  if (!ok) throw Error('UNSAFE_DESTINATION');
}
const present = name => fs.lstatSync(name,{throwIfNoEntry:false});
function checkParent(target) {
  check(typeof process.getuid === 'function' && process.getuid() === process.geteuid()
    && typeof fs.constants.O_NOFOLLOW === 'number');
  check(path.isAbsolute(target) && !target.split(path.sep).some(s=>s==='.' || s==='..' || s.toLowerCase()==='.git')
    && !/[\x00-\x1f\x7f]/.test(target));
  const dest = path.resolve(target), parent = path.dirname(dest);
  check(dest !== parent && !present(dest));
  // Walk every component: a symlink parent must not hide a repository or
  // redirect an unattended invocation. Also reject worktrees and bare Git dirs.
  for (let here=parent;;here=path.dirname(here)) {
    const info = fs.lstatSync(here);
    check(info.isDirectory() && !info.isSymbolicLink());
    if (here === parent) check(info.uid === process.getuid() && !(info.mode & 0o022));
    check(!present(path.join(here,'.git')) &&
      !(present(path.join(here,'HEAD')) && present(path.join(here,'objects')) && present(path.join(here,'refs'))));
    if (here===path.dirname(here)) break;
  }
  return {dest,parent};
}

// This runs only in a dedicated CLI process. Pin its working directory before
// creating the three files so a rename of an ancestor cannot redirect writes.
function writeLocal(target) {
  process.umask(0o077);
  const {dest,parent} = checkParent(target);
  const trustedParent = fs.lstatSync(parent);
  process.chdir(parent);
  const current = fs.statSync('.');
  check(current.dev===trustedParent.dev && current.ino===trustedParent.ino);
  const leaf = path.basename(dest);
  fs.mkdirSync(leaf,{mode:0o700});
  const folder = fs.lstatSync(leaf);
  check(folder.isDirectory() && folder.uid===process.getuid() && (folder.mode & 0o777)===0o700);
  process.chdir(leaf);
  const actual = fs.statSync('.');
  check(folder.ino===actual.ino && folder.dev===actual.dev);
  const written=[];
  function write(name,contents) {
    const {O_EXCL,O_CREAT,O_WRONLY,O_NOFOLLOW}=fs.constants;
    const fd=fs.openSync(name,O_EXCL|O_CREAT|O_WRONLY|O_NOFOLLOW,0o600);
    try {
      const file=fs.fstatSync(fd);
      check(file.isFile() && file.nlink===1 && file.uid===process.getuid() && (file.mode & 0o777)===0o600);
      written.push({name,ino:file.ino,dev:file.dev});
      fs.writeFileSync(fd,contents+'\n','utf8');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  }
  try {
    const {password,key,verifier} = issue();
    write('password.txt',password);
    write('key.txt',key);
    // Write the verifier last. An incomplete pair never becomes provisionable.
    write('control-owner.json',JSON.stringify(verifier));
  } catch (error) {
    for (const file of written.reverse()) {
      try {
        const now=present(file.name);
        if (now?.dev===file.dev && now.ino===file.ino) fs.unlinkSync(file.name);
      } catch {}
    }
    throw error;
  }
}

if (require.main===module) {
  try {
    check(process.argv.length<=3);
    writeLocal(process.argv[2] ?? path.join(os.homedir(),'Mouse-Control-ID1'));
    process.stdout.write('Файлы созданы. На сервер передаётся только control-owner.json. Храни пароль и ключ раздельно.\n');
  } catch {
    // Do not echo untrusted input, exception messages, paths or secret values.
    process.stderr.write('Не удалось создать файлы. Укажи абсолютный путь к новой папке вне Git, без символических ссылок. Проверь права и место на диске.\n');
    process.exitCode=1;
  }
}
module.exports={issue};
