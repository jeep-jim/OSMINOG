'use strict';
// No worker or network dependency. A fixed 16 kHz, mono, 16-bit PCM WAV.
function encodeMouseWav(parts,rate){
 const n=parts.reduce((sum,p)=>sum+p.length,0);if(!Number.isFinite(rate)||rate<8000||rate>192000||n<1||n>rate*31)throw Error('Некорректная запись');
 const all=new Float32Array(n);let pos=0;for(const p of parts){all.set(p,pos);pos+=p.length;}
 const count=Math.min(480000,Math.floor(n*16000/rate)),buffer=new ArrayBuffer(44+count*2),v=new DataView(buffer);
 const text=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j));};
 text(0,'RIFF');v.setUint32(4,36+count*2,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,count*2,true);
 for(let i=0;i<count;i++){
  const a=Math.min(n-1,Math.floor(i*rate/16000)),b=Math.min(n,Math.max(a+1,Math.floor((i+1)*rate/16000)));let sample=0;for(let j=a;j<b;j++)sample+=all[j];sample=Math.max(-1,Math.min(1,sample/(b-a)));v.setInt16(44+i*2,Math.round(sample*(sample<0?32768:32767)),true);
 }
 return buffer;
}
if(typeof module!=='undefined')module.exports={encodeMouseWav};
