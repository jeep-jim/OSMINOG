'use strict';
const fs=require('node:fs'),utils=require('internal/fs/utils');
const original={materialRead:'12812794108142975752',packetRead:'16363441625803568801',packetWrite:'4871635168919799658'};
const rows=[];
for(const [endpoint,unsigned]of Object.entries(original)){
 const binding=new BigInt64Array(18);binding[0]=0n;binding[1]=0o10000n;binding[2]=0n;binding[3]=501n;binding[7]=BigInt(unsigned);
 const observed=utils.getStatsFromBinding(binding);
 rows.push({endpoint,pythonUnsigned:unsigned,nodeSigned:observed.ino.toString(),fifo:observed.isFIFO(),uid:observed.uid.toString(),device:observed.dev.toString(),linkCount:observed.nlink.toString(),directComparison:observed.ino.toString()===unsigned,unsignedBits:BigInt.asUintN(64,observed.ino).toString()});
}
console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,actualBindingArray:process.binding('fs').bigintStatValues.constructor.name,scope:'portable actual Node internal Stats conversion from synthetic bindings containing original Source19 inode values; no Darwin fstat or native run',rows},null,2));
