'use strict';
// Small matrix/TRC ICC v2 profiles for SDR CICP metadata. WIC performs the
// actual source-profile -> sRGB conversion; the decoder never relabels P3 as sRGB.
const D50=[0.9642,1,0.8249],BRADFORD=[[0.8951,0.2664,-0.1614],[-0.7502,1.7135,0.0367],[0.0389,-0.0685,1.0296]],INVERSE=[[0.9869929,-0.1470543,0.1599627],[0.4323053,0.5183603,0.0492912],[-0.0085287,0.0400428,0.9684867]];
const multiply=(m,v)=>m.map(row=>row.reduce((sum,x,i)=>sum+x*v[i],0));
function solve(m,v){const a=m.map((row,i)=>[...row,v[i]]);for(let i=0;i<3;i++){let pivot=i;for(let j=i+1;j<3;j++)if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;[a[i],a[pivot]]=[a[pivot],a[i]];const value=a[i][i];if(Math.abs(value)<1e-10)throw Error('Invalid HEIF chromaticities');for(let j=i;j<4;j++)a[i][j]/=value;for(let k=0;k<3;k++)if(k!==i){const factor=a[k][i];for(let j=i;j<4;j++)a[k][j]-=factor*a[i][j];}}return a.map(row=>row[3]);}
const xyz=(x,y)=>{if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<=0||x+y>1.001)throw Error('Unsupported HEIF chromaticities');return[x/y,1,(1-x-y)/y];};
function transfer(code){
 if(code===2||code===13)return x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;
 if([1,6,14,15].includes(code))return x=>x<0.081?x/4.5:((x+0.099)/1.099)**(1/0.45);
 if(code===4)return x=>x**2.2;if(code===5)return x=>x**2.8;
 if(code===7)return x=>x<0.0912?x/4:((x+0.1115)/1.1115)**(1/0.45);
 if(code===8)return x=>x;
 throw Error('HEIF color transfer requires a system codec');
}
function tag(type,data){const result=Buffer.alloc(8+data.length);result.write(type,0,'ascii');data.copy(result,8);return result;}
function fixed(values){const bytes=Buffer.alloc(values.length*4);values.forEach((value,i)=>{if(!Number.isFinite(value)||value<-32768||value>=32768)throw Error('Invalid ICC matrix');bytes.writeInt32BE(Math.round(value*65536),i*4);});return bytes;}
function colorProfile({primaries,transfer:code,xy}){
 const gamma=transfer(code);
 if((primaries===1||primaries===2)&&(code===2||code===13))return null;
 if(primaries===2)xy=[0.64,0.33,0.30,0.60,0.15,0.06,0.3127,0.3290];
 if(!Array.isArray(xy)||xy.length!==8)throw Error('Missing HEIF chromaticities');
 const columns=[xyz(xy[0],xy[1]),xyz(xy[2],xy[3]),xyz(xy[4],xy[5])],white=xyz(xy[6],xy[7]);
 const scale=solve([0,1,2].map(i=>columns.map(c=>c[i])),white),src=multiply(BRADFORD,white),dst=multiply(BRADFORD,D50);
 const adapted=columns.map((c,i)=>multiply(INVERSE,multiply(BRADFORD,c.map(x=>x*scale[i])).map((x,j)=>x*dst[j]/src[j])));
 const curve=Buffer.alloc(4+4096*2);curve.writeUInt32BE(4096,0);for(let i=0;i<4096;i++)curve.writeUInt16BE(Math.max(0,Math.min(65535,Math.round(gamma(i/4095)*65535))),4+i*2);
 const description=Buffer.from('Mouse HEIF SDR color profile\0','ascii'),desc=Buffer.alloc(4+description.length+78);desc.writeUInt32BE(description.length,0);description.copy(desc,4);
 const trc=tag('curv',curve),entries=[['desc',tag('desc',desc)],['cprt',tag('text',Buffer.from('Generated from source CICP metadata\0','ascii'))],['wtpt',tag('XYZ ',fixed(D50))],...['rXYZ','gXYZ','bXYZ'].map((key,i)=>[key,tag('XYZ ',fixed(adapted[i]))]),...['rTRC','gTRC','bTRC'].map(key=>[key,trc])];
 let offset=128+4+entries.length*12;const unique=new Map();for(const [,data]of entries)if(!unique.has(data)){unique.set(data,offset);offset+=(data.length+3)&~3;}
 const profile=Buffer.alloc(offset);profile.writeUInt32BE(offset,0);profile.write('Mous',4,'ascii');profile.writeUInt32BE(0x02100000,8);profile.write('mntrRGB XYZ ',12,'ascii');[2026,12,7,0,0,0].forEach((n,i)=>profile.writeUInt16BE(n,24+i*2));profile.write('acspMSFT',36,'ascii');fixed(D50).copy(profile,68);profile.write('Mous',80,'ascii');profile.writeUInt32BE(entries.length,128);
 entries.forEach(([name,data],i)=>{profile.write(name,132+i*12,'ascii');profile.writeUInt32BE(unique.get(data),136+i*12);profile.writeUInt32BE(data.length,140+i*12);data.copy(profile,unique.get(data));});return profile;
}
module.exports={colorProfile};
