'use strict';
(function(root){
 const PROPERTIES=['--mouse-tab-site-surface','--mouse-tab-site-ink','--mouse-tab-site-hover'];
 function hex(value){return typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)?value.toUpperCase():'';}
 const rgb=value=>{const color=hex(value);return color?[1,3,5].map(index=>parseInt(color.slice(index,index+2),16)):null;};
 const encode=channels=>'#'+channels.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('').toUpperCase();
 function chromatic(channels){const high=Math.max(...channels),span=high-Math.min(...channels);return span>=24&&span/Math.max(1,high)>=.12;}
 function luminance(channels){const linear=channels.map(value=>{const channel=value/255;return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4;});return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];}
 function contrast(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>x-y);return(values[1]+.05)/(values[0]+.05);}
 function palette(data){
  if(!data||!Number.isInteger(data.length)||data.length===0||data.length>24*24*4||data.length%4)return '';
  const groups=Array.from({length:12},()=>({weight:0,sum:[0,0,0]}));
  for(let index=0;index<data.length;index+=4){
   const channels=[data[index],data[index+1],data[index+2]],alpha=data[index+3];
   if(![...channels,alpha].every(value=>Number.isInteger(value)&&value>=0&&value<=255)||alpha<64||!chromatic(channels))continue;
   const high=Math.max(...channels),low=Math.min(...channels),span=high-low;
   let hue=high===channels[0]?(channels[1]-channels[2])/span:high===channels[1]?2+(channels[2]-channels[0])/span:4+(channels[0]-channels[1])/span;
   hue=(hue+6)%6;const group=groups[Math.min(11,Math.floor(hue*2))],weight=alpha/255*span/high;
   group.weight+=weight;channels.forEach((value,n)=>{group.sum[n]+=value*weight;});
  }
  const chosen=groups.reduce((best,item)=>item.weight>best.weight?item:best,groups[0]);
  return chosen.weight>=1?encode(chosen.sum.map(value=>value/chosen.weight)):'';
 }
 function colors(value){
  const channels=rgb(value);if(!channels||!chromatic(channels))return null;
  const black=[0,0,0],white=[255,255,255],light=contrast(channels,white)>contrast(channels,black),ink=light?white:black;
  // A control hover moves away from its foreground, preserving contrast.
  const hover=channels.map(value=>Math.round(value*.88+(light?0:255)*.12));
  return{background:encode(channels),foreground:encode(ink),hover:encode(hover),ink:light?'light':'dark',contrast:contrast(channels,ink)};
 }
 function choose(themeColor,faviconColor){
  const theme=colors(themeColor);if(theme)return{...theme,source:'theme'};
  const icon=colors(faviconColor);return icon?{...icon,source:'favicon'}:null;
 }
 function apply(node,{active=false,eligible=false,themeColor='',faviconColor='',epoch=0}={}){
  const value=active&&eligible?choose(themeColor,faviconColor):null;
  if(!value){for(const key of ['siteAccent','siteInk','siteAccentEpoch'])delete node.dataset[key];for(const key of PROPERTIES)node.style.removeProperty(key);return null;}
  node.dataset.siteAccent=value.source;node.dataset.siteInk=value.ink;node.dataset.siteAccentEpoch=String(epoch);
  for(const [key,color]of PROPERTIES.map((key,index)=>[key,[value.background,value.foreground,value.hover][index]]))if(node.style.getPropertyValue(key)!==color)node.style.setProperty(key,color);
  return value;
 }
 const api={hex,rgb,chromatic,luminance,contrast,palette,colors,choose,apply};if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseTabAccent=api;
})(globalThis);
