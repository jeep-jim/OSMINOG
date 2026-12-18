'use strict';
const path=require('node:path');

// Main-process bridge for verified Flash receives and explicit local exports.
// It is intentionally not a renderer-callable "add any path" library operation.
function create({library,activity,notify=()=>{},isAvailable=()=>true}){
 const terminal=new Set();
 function receive(event){
  if(!isAvailable())return false;
  if(!event||!['flash','recovery','recording'].includes(event.source)||typeof event.id!=='string'||event.id.length>100||!event.id.startsWith(event.source+':')||!['progressing','completed','interrupted','cancelled'].includes(event.state))throw Error('Invalid native download');
  if(!Number.isSafeInteger(event.receivedBytes)||!Number.isSafeInteger(event.totalBytes)||event.receivedBytes<0||event.totalBytes<0||event.receivedBytes>event.totalBytes)throw Error('Invalid native download bytes');
  if(event.state==='completed'&&(event.receivedBytes!==event.totalBytes||typeof event.path!=='string'||!path.isAbsolute(event.path)))throw Error('Incomplete native download');
  let row=library.data.downloads.find(x=>x.id===event.id);
  if(terminal.has(event.id)||row?.state==='completed')return false;
  if(!row){
   row={id:event.id,source:event.source,filename:path.basename(String(event.name||'download')).replace(/[\x00-\x1f]/g,'_').slice(0,255),url:'',path:'',at:Number.isSafeInteger(event.startedAt)?event.startedAt:Date.now(),received:0,total:event.totalBytes,state:'progressing'};
   library.data.downloads.unshift(row);library.data.downloads=library.data.downloads.slice(0,300);activity.start(row);
  }
  if(!activity.items.has(row.id))activity.start(row);
  row.received=event.receivedBytes;row.total=event.totalBytes;row.state=event.state;
  // No partial path is exposed as a finished file. Flash alone owns its staging.
  if(event.state==='completed')row.path=event.path;
  activity.update(row.id,row,{done:event.state==='completed'});
  if(['completed','cancelled'].includes(event.state)){terminal.add(event.id);if(terminal.size>600)terminal.delete(terminal.values().next().value);}
  library.changed();notify();return true;
 }
 // Native Flash calls this only after its durable completion receipt. Retrying
 // an unsuccessful store write must also flush rows already present in memory.
 receive.completed=async events=>{
  if(!isAvailable())throw Error('Загрузки сейчас недоступны.');
  if(!Array.isArray(events)||events.length>300||events.some(event=>event?.source!=='flash'||event.state!=='completed'))throw Error('Invalid completed Flash downloads');
  for(const event of events)receive(event);
  await library.flush();
  if(!isAvailable())throw Error('Загрузки сейчас недоступны.');
 };
 return receive;
}
module.exports={create};
