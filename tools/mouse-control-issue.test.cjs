'use strict';
// Temporary random fixtures only. No live owner credentials, network or service.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {PasswordHasher}=require('../services/mouse-identity/passwords.cjs');
const {keyProof}=require('../desktop/mouse-account-control.cjs');
const {issue}=require('./mouse-control-issue.cjs');
const script=require.resolve('./mouse-control-issue.cjs');
const posix=typeof process.getuid==='function';
function temporary(t) {
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'mouse-control-synthetic-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function run(home,...args) {
  return spawnSync(process.execPath,[script,...args],{encoding:'utf8',cwd:home,env:{HOME:home},timeout:12000});
}
async function compatible({password,key,verifier}) {
  assert.ok(/^[A-Za-z0-9_-]{32}$/.test(password));
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(key));
  assert.deepEqual(Object.keys(verifier).sort(),['passwordHash','passwordSalt','publicKey','v']);
  assert.equal(verifier.v,1);
  const stored={password_salt:Buffer.from(verifier.passwordSalt,'base64'),password_hash:Buffer.from(verifier.passwordHash,'base64')};
  assert.equal(stored.password_salt.length,16);
  assert.equal(stored.password_hash.length,32);
  const h=new PasswordHasher();
  try {
    assert.ok(await h.verify(password,stored));
    assert.ok(!await h.verify(crypto.randomBytes(24).toString('base64url'),stored));
  } finally { h.close(); }
  const publicKey=crypto.createPublicKey({format:'der',type:'spki',key:Buffer.from(verifier.publicKey,'base64')});
  assert.equal(publicKey.asymmetricKeyType,'ed25519');
  const challenge=crypto.randomBytes(32).toString('base64url');
  const message=Buffer.from('MouseControl/v1:'+challenge);
  assert.ok(crypto.verify(null,message,publicKey,Buffer.from(keyProof(key,challenge),'base64')));
  assert.ok(!crypto.verify(null,message,publicKey,Buffer.from(keyProof(crypto.randomBytes(32).toString('base64url'),challenge),'base64')));
  for(const value of [password,key])assert.ok(!JSON.stringify(verifier).includes(value));
}
test('one local issue produces independent credentials compatible with the desktop and production password verifier',async()=>{
  const a=issue(),b=issue();
  assert.ok(a.password!==b.password && a.key!==b.key && a.verifier.publicKey!==b.verifier.publicKey &&
    a.verifier.passwordSalt!==b.verifier.passwordSalt && a.verifier.passwordHash!==b.verifier.passwordHash);
  await compatible(a);
});
test('CLI creates an exclusive private directory outside Git and never prints or replaces credential material',{skip:!posix},async t=>{
  const home=temporary(t),out=path.join(home,'Mouse-Control-ID1');
  const created=run(home);
  assert.equal(created.status,0);
  assert.ok(!created.stderr);
  const expected=['control-owner.json','key.txt','password.txt'];
  assert.equal(fs.lstatSync(out).mode & 0o777,0o700);
  assert.deepEqual(fs.readdirSync(out).sort(),expected);
  const files=expected.map(name=>{
    const file=path.join(out,name),info=fs.lstatSync(file);
    assert.ok(info.isFile() && info.nlink===1 && info.uid===process.getuid());
    assert.equal(info.mode & 0o777,0o600);
    return fs.readFileSync(file,'utf8').trim();
  });
  const [raw,key,password]=files,verifier=JSON.parse(raw);
  await compatible({password,key,verifier});
  const rerun=run(home,out);
  assert.equal(rerun.status,1);
  for (const value of [key,password,verifier.passwordHash,verifier.passwordSalt,verifier.publicKey])
    for(const result of [created,rerun])assert.ok(!(result.stdout+result.stderr).includes(value));
  assert.ok(expected.every((name,i)=>fs.readFileSync(path.join(out,name),'utf8').trim()===files[i]));
});
test('CLI rejects repository/worktree, bare Git, symlink, existing, unsafe parent and non-canonical targets',{skip:!posix},t=>{
  const home=temporary(t),join=(...parts)=>path.join(home,...parts);
  for(const name of ['repo/.git','work','bare/objects','bare/refs','bare/HEAD','private','loose'])fs.mkdirSync(join(name),{recursive:true,mode:0o700});
  fs.writeFileSync(join('work/.git'),'fixture');
  fs.chmodSync(join('loose'),0o777);
  fs.symlinkSync(join('private'),join('link'),'dir');
  fs.symlinkSync(join('missing'),join('unresolved'),'dir');
  for (const arg of ['relative',join('repo/a'),join('work/a'),join('bare/a'),join('private'),join('loose/a'),join('link/a'),
    join('unresolved'),join('.git'),join('absent/folder'),join('private')+'/../shortcut']) {
    const result=run(home,arg);
    assert.equal(result.status,1);
    assert.ok(!result.stdout && result.stderr && !result.stderr.includes(arg));
  }
  assert.equal(run(home,join('first'),join('second')).status,1);
  assert.deepEqual(fs.readdirSync(join('private')),[]);
  assert.ok(!fs.existsSync(join('shortcut'))&&!fs.existsSync(join('missing'))&&!fs.existsSync(join('first')));
});
test('a locally issued fixture authenticates ID 1 using only its server-side verifier',{skip:!posix},async t=>{
  const {setup,device,challenge}=require('../services/mouse-identity/test/helpers.cjs');
  const f=setup(t),credentials=issue();
  fs.writeFileSync(path.join(f.directory,'control-owner.json'),JSON.stringify(credentials.verifier),{flag:'wx',mode:0o600});
  f.reopen();
  function auth(key,password) {
    const {challengeId,signature}=challenge(f.service,device(),'login',{id:1,context:f.context()});
    return f.service.control.login({challengeId,signature,password,keySignature:keyProof(key,challengeId)},f.context());
  }
  await assert.rejects(auth(crypto.randomBytes(32).toString('base64url'),credentials.password),{code:'AUTH_FAILED'});
  await assert.rejects(auth(credentials.key,crypto.randomBytes(24).toString('base64url')),{code:'AUTH_FAILED'});
  const result=await auth(credentials.key,credentials.password);
  assert.equal(result.dashboard.accountId,1);
  assert.equal(result.refreshToken,undefined);
});
