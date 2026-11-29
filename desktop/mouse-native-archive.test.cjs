'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');

// Exercise an in-place junction mutation, not symlink creation at an already
// occupied name (which would fail with EEXIST even without a directory lease).
function setWindowsJunction(directory,target){
 const script=`$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class MouseDirectoryReparseProbe {
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
 [DllImport("kernel32.dll", SetLastError=true)]
 [return: MarshalAs(UnmanagedType.Bool)]
 static extern bool DeviceIoControl(SafeFileHandle handle, uint code, byte[] input, uint inputSize, IntPtr output, uint outputSize, out uint returned, IntPtr overlapped);
 public static string Set(string directory, string target) {
  using (SafeFileHandle handle=CreateFileW(directory,0x40000000,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero)) {
   if(handle.IsInvalid) return "{\\"opened\\":false,\\"changed\\":false,\\"error\\":"+Marshal.GetLastWin32Error()+"}";
   byte[] substitute=Encoding.Unicode.GetBytes(@"\\??\\"+target), printed=Encoding.Unicode.GetBytes(target);
   byte[] data=new byte[16+substitute.Length+2+printed.Length+2];
   BitConverter.GetBytes(0xA0000003u).CopyTo(data,0);
   BitConverter.GetBytes((ushort)(data.Length-8)).CopyTo(data,4);
   BitConverter.GetBytes((ushort)substitute.Length).CopyTo(data,10);
   BitConverter.GetBytes((ushort)(substitute.Length+2)).CopyTo(data,12);
   BitConverter.GetBytes((ushort)printed.Length).CopyTo(data,14);
   substitute.CopyTo(data,16);printed.CopyTo(data,16+substitute.Length+2);
   uint returned;bool changed=DeviceIoControl(handle,0x000900A4,data,(uint)data.Length,IntPtr.Zero,0,out returned,IntPtr.Zero);
   int error=changed?0:Marshal.GetLastWin32Error();
   return "{\\"opened\\":true,\\"changed\\":"+(changed?"true":"false")+",\\"error\\":"+error+"}";
  }
 }
}
'@
[MouseDirectoryReparseProbe]::Set($env:MOUSE_LEASE_DIRECTORY,$env:MOUSE_LEASE_TARGET)
`;
 const environment=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
 const executable=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const raw=require('node:child_process').execFileSync(executable,['-NoProfile','-NonInteractive','-Command',script],{
  env:{...environment,MOUSE_LEASE_DIRECTORY:directory,MOUSE_LEASE_TARGET:target},encoding:'utf8',timeout:30000,windowsHide:true});
 return JSON.parse(raw.trim());
}

test('the Windows browser archive reads held native handles and rejects hardlinks and junctions',{skip:process.platform!=='win32'},()=>{
 const native=require('./mouse-platform.node'),root=fs.mkdtempSync(path.join(os.tmpdir(),'Mouse browser archive '));
 let parent,reader;
 try{
  const folder=path.join(root,'ordinary'),outside=path.join(root,'outside');fs.mkdirSync(folder);fs.mkdirSync(outside);
  const file=path.join(folder,'capture.txt');fs.writeFileSync(file,'owned browser capture');
  parent=native.openRoot(folder);reader=native.openRead(parent,'capture.txt');
  assert.equal(fs.readFileSync(reader,'utf8'),'owned browser capture');fs.closeSync(reader);reader=undefined;
  for(const component of ['../outside','..','capture.txt:stream','CON'])assert.throws(()=>native.openRead(parent,component),/component/);
  fs.linkSync(file,path.join(folder,'capture-link.txt'));
  assert.throws(()=>native.openRead(parent,'capture-link.txt'),/ordinary files|hardlinks/);
  assert.throws(()=>native.openRead(parent,'capture.txt'),/ordinary files|hardlinks/);
  const junction=path.join(root,'junction');fs.symlinkSync(outside,junction,'junction');
  assert.throws(()=>native.openRoot(junction),/symlink|non-directory/);
  assert.throws(()=>native.openRead(parent,'absent.txt'),/cannot be read/);
  for(const removed of ['openDir','openTemp','commit','remove','list','ownProcess','stopProcessTree'])assert.equal(typeof native[removed],'undefined',removed);
 }finally{
  if(reader!==undefined)fs.closeSync(reader);if(parent!==undefined)fs.closeSync(parent);fs.rmSync(root,{recursive:true,force:true});
 }
});

test('Windows root mutation leases preserve child publication and reject directory replacement until closed',{skip:process.platform!=='win32'},()=>{
 const native=require('./mouse-platform.node'),root=fs.mkdtempSync(path.join(os.tmpdir(),'Mouse directory lease '));
 const folder=path.join(root,'locked'),moved=path.join(root,'moved'),outside=path.join(root,'outside');
 let lease,reader,ordinary,writer;
 try{
  fs.mkdirSync(folder);fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'untouched.txt'),'outside stays owned and unchanged');
  for(const option of [undefined,null,1,'true',{}])assert.throws(()=>native.openRoot(folder,option),/must be boolean/);
  // Existing archive callers, including an explicit false, retain rename sharing.
  for(const explicit of [false,true]){
   ordinary=explicit?native.openRoot(folder,false):native.openRoot(folder);
   fs.renameSync(folder,moved);fs.renameSync(moved,folder);fs.closeSync(ordinary);ordinary=undefined;
  }
  lease=native.openRoot(folder,true);
  const sharingDenied=error=>['EPERM','EACCES','EBUSY'].includes(error.code);
  assert.throws(()=>fs.renameSync(folder,moved),sharingDenied);
  assert.throws(()=>fs.rmdirSync(folder),sharingDenied);
  assert.deepEqual(setWindowsJunction(folder,outside),{opened:false,changed:false,error:32});
  assert.equal(fs.lstatSync(folder).isSymbolicLink(),false);
  const temporary=path.join(folder,'Local State.tmp'),published=path.join(folder,'Local State'),foreign=path.join(folder,'foreign');
  writer=fs.openSync(temporary,'wx',0o600);fs.writeFileSync(writer,'owned key publication fixture');fs.fsyncSync(writer);fs.closeSync(writer);writer=undefined;
  ordinary=native.openRoot(folder);reader=native.openRead(ordinary,'Local State.tmp');
  assert.equal(fs.readFileSync(reader,'utf8'),'owned key publication fixture');fs.closeSync(reader);reader=undefined;fs.closeSync(ordinary);ordinary=undefined;
  fs.linkSync(temporary,published);assert.equal(fs.readFileSync(published,'utf8'),'owned key publication fixture');
  fs.writeFileSync(foreign,'never replace an existing target');
  assert.throws(()=>fs.linkSync(temporary,foreign),{code:'EEXIST'});
  assert.equal(fs.readFileSync(foreign,'utf8'),'never replace an existing target');
  for(const file of [temporary,published,foreign])fs.unlinkSync(file);
  fs.closeSync(lease);lease=undefined;
  fs.renameSync(folder,moved);
  assert.deepEqual(setWindowsJunction(moved,outside),{opened:true,changed:true,error:0});
  assert.equal(fs.lstatSync(moved).isSymbolicLink(),true);
  assert.throws(()=>native.openRoot(moved,true),/symlink|non-directory/);
  fs.rmdirSync(moved);
  assert.equal(fs.readFileSync(path.join(outside,'untouched.txt'),'utf8'),'outside stays owned and unchanged');
 }finally{
  for(const fd of [writer,reader,ordinary,lease])if(fd!==undefined)fs.closeSync(fd);
  fs.rmSync(root,{recursive:true,force:true});
 }
});
