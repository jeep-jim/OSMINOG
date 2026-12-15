'use strict';
(function(root){
 const KEY='mouseAppearance';
 // 55 / 100 maps to byte 212 (#D4), the default requested for dark text.
 const DEFAULTS=Object.freeze({paneMode:'rounded',whiteTone:55});
 const TONE_DEFAULTS=Object.freeze({whiteTemperature:0,blackTone:55,blackTemperature:0});
 const preset=(id,label,labelEn,values)=>Object.freeze({id,label,labelEn,values:Object.freeze(values)});
 const TONE_PRESETS=Object.freeze({
  white:Object.freeze([preset('soft','Мягкий','Soft',{whiteTone:55,whiteTemperature:0}),preset('pure','Чистый','Pure',{whiteTone:100,whiteTemperature:0}),preset('paper','Бумажный','Paper',{whiteTone:80,whiteTemperature:50}),preset('warm','Тёплый','Warm',{whiteTone:55,whiteTemperature:100}),preset('cool','Холодный','Cool',{whiteTone:75,whiteTemperature:-70})]),
  black:Object.freeze([preset('classic','Классический','Classic',{blackTone:55,blackTemperature:0}),preset('deep','Глубокий','Deep',{blackTone:0,blackTemperature:0}),preset('graphite','Графит','Graphite',{blackTone:85,blackTemperature:0}),preset('warm','Тёплый','Warm',{blackTone:55,blackTemperature:75}),preset('cool','Холодный','Cool',{blackTone:55,blackTemperature:-75})])
 });
 const THEMES=Object.freeze(['light','dark']),TONE_THEMES=Object.freeze(['light','dark','glass']),SURFACES=Object.freeze(['top','bottom','workspace']);
 const surface=(color,endColor,mode='solid',opacity=100,angle=135)=>Object.freeze({mode,color,endColor,angle,opacity});
 const SURFACE_DEFAULTS=Object.freeze({
  light:Object.freeze({top:surface('#FFFFFF','#F3F5F9','gradient',94,180),bottom:surface('#FFFFFF','#F3F5F9','gradient',94,180),workspace:surface('#C7CFDF','#DCE4F2')}),
  dark:Object.freeze({top:surface('#19212E','#10151E','gradient',94,180),bottom:surface('#19212E','#10151E','gradient',94,180),workspace:surface('#354357','#263348')})
 });
 const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const hex=value=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)?value.toUpperCase():null;
 function glassSettings(value){return{top:value?.glass?.top===true,bottom:value?.glass?.bottom===true};}
 function validGlass(value){return plain(value)&&Object.keys(value).length===2&&Object.keys(value).every(key=>['top','bottom'].includes(key))&&typeof value.top==='boolean'&&typeof value.bottom==='boolean';}
 function themeChoice(theme,value){const glass=glassSettings(value);return glass.top&&glass.bottom?'glass':theme==='dark'?'dark':'light';}
 function normalizeTones(value){
  const out={};if(!plain(value))return out;
  for(const[key,fallback]of Object.entries(TONE_DEFAULTS)){const low=key==='blackTone'?0:-100,n=Number.isFinite(value[key])?Math.round(Math.max(low,Math.min(100,value[key]))):fallback;if(n!==fallback)out[key]=n;}
  return out;
 }
 function validTones(value){return plain(value)&&Object.entries(value).every(([key,n])=>Object.hasOwn(TONE_DEFAULTS,key)&&Number.isInteger(n)&&n>=(key==='blackTone'?0:-100)&&n<=100);}
 function normalizeThemeTones(value,fallback){
  const out={};if(!plain(value))return out;
  for(const theme of TONE_THEMES){
   if(!plain(value[theme]))continue;const tones={};
   for(const[key,n]of Object.entries(fallback))tones[key]=Number.isFinite(value[theme][key])?Math.round(Math.max(['whiteTone','blackTone'].includes(key)?0:-100,Math.min(100,value[theme][key]))):n;
   out[theme]=tones;
  }return out;
 }
 function validThemeTones(value){
  const fields=['whiteTone',...Object.keys(TONE_DEFAULTS)];
  return plain(value)&&Object.entries(value).every(([theme,tones])=>TONE_THEMES.includes(theme)&&plain(tones)&&Object.keys(tones).length===fields.length&&Object.entries(tones).every(([key,n])=>fields.includes(key)&&Number.isInteger(n)&&n>=(['whiteTone','blackTone'].includes(key)?0:-100)&&n<=100));
 }
 function normalizeSurface(value,fallback){
  value=plain(value)?value:{};
  return{mode:['solid','gradient'].includes(value.mode)?value.mode:fallback.mode,color:hex(value.color)||fallback.color,endColor:hex(value.endColor)||fallback.endColor,angle:Number.isFinite(value.angle)?Math.round(Math.max(0,Math.min(359,value.angle))):fallback.angle,opacity:Number.isFinite(value.opacity)?Math.round(Math.max(0,Math.min(100,value.opacity))):fallback.opacity};
 }
 function normalizeSurfaces(value){
  const out={};if(!plain(value))return out;
  for(const theme of THEMES){if(!plain(value[theme]))continue;const configured={};for(const name of SURFACES)if(plain(value[theme][name]))configured[name]=normalizeSurface(value[theme][name],SURFACE_DEFAULTS[theme][name]);if(Object.keys(configured).length)out[theme]=configured;}
  return out;
 }
 function normalize(value){
  const settings={paneMode:value?.paneMode==='square'?'square':'rounded',whiteTone:typeof value?.whiteTone==='number'&&Number.isFinite(value.whiteTone)?Math.round(Math.max(0,Math.min(100,value.whiteTone))):DEFAULTS.whiteTone},surfaces=normalizeSurfaces(value?.surfaces),tones=normalizeTones(value?.tones);
  if(Object.keys(surfaces).length)settings.surfaces=surfaces;if(Object.keys(tones).length)settings.tones=tones;const themeTones=normalizeThemeTones(value?.themeTones,{whiteTone:settings.whiteTone,...TONE_DEFAULTS,...tones});if(Object.keys(themeTones).length)settings.themeTones=themeTones;const glass=glassSettings(value);if(glass.top||glass.bottom)settings.glass=glass;return settings;
 }
 function color(value){const n=normalize({whiteTone:value}).whiteTone,hex=Math.round(160+95*n/100).toString(16).padStart(2,'0').toUpperCase();return'#'+hex.repeat(3);}
 function toneSettings(value,theme){const settings=normalize(value);if(theme!==undefined&&!TONE_THEMES.includes(theme))throw Error('Некорректная тема');return{whiteTone:settings.whiteTone,...TONE_DEFAULTS,...settings.tones,...settings.themeTones?.[theme]};}
 function toneChanges(current,changes,theme){
  if(!plain(changes)||!Object.keys(changes).length||Object.entries(changes).some(([key,n])=>!['whiteTone',...Object.keys(TONE_DEFAULTS)].includes(key)||!Number.isInteger(n)||n<(['whiteTone','blackTone'].includes(key)?0:-100)||n>100))throw Error('Некорректные оттенки');
  if(theme!==undefined){
   if(!TONE_THEMES.includes(theme))throw Error('Некорректная тема');
   // Seed every theme from the retained legacy appearance on first edit. This
   // preserves the installed look, then isolates all later sliders and resets.
   const themeTones=Object.fromEntries(TONE_THEMES.map(name=>[name,toneSettings(current,name)]));
   themeTones[theme]={...themeTones[theme],...changes};return{themeTones};
  }
  const next={...toneSettings(current),...changes};return{whiteTone:next.whiteTone,tones:normalizeTones(next)};
 }
 function tonePreset(current,kind,id,theme){const item=TONE_PRESETS[kind]?.find(value=>value.id===id);if(!item)throw Error('Неизвестный оттенок');return toneChanges(current,item.values,theme);}
 function pageTone(value,theme){if(!THEMES.includes(theme))throw Error('Некорректная тема');const settings=toneSettings(value,themeChoice(theme,value)),tones=normalizeTones(settings);return{theme,whiteTone:settings.whiteTone,...(Object.keys(tones).length?{tones}:{})};}
 function gap(value){return normalize(value).paneMode==='square'?1:6;}
 function read(storage){try{return normalize(JSON.parse((storage||root.localStorage).getItem(KEY)));}catch{return{...DEFAULTS};}}
 function getSurface(value,theme,name,{platform=root.MouseNative?.platform||root.document?.documentElement?.dataset.platform,...geometry}={}){
  if(!THEMES.includes(theme)||!SURFACES.includes(name))throw Error('Некорректная поверхность');
  const configured=value?.surfaces?.[theme]?.[name];
  if(!configured&&['darwin','win32','linux'].includes(platform)&&name==='workspace')return{...SURFACE_DEFAULTS[theme].workspace,color:defaultWorkspaceColor(value,theme,platform),endColor:defaultWorkspaceColor(value,theme,platform)};
  if(!configured&&['darwin','win32','linux'].includes(platform)&&name!=='workspace'&&!glassSettings(value)[name]){
   const paint=defaultChromePaint(value,theme,name,geometry);
   return{mode:'gradient',color:toHex(paint.start.slice(0,3)),endColor:toHex(paint.end.slice(0,3)),angle:paint.angle,opacity:100};
  }
  return normalizeSurface(configured,SURFACE_DEFAULTS[theme][name]);
 }
 const rgb=value=>value.slice(1).match(/../g).map(n=>parseInt(n,16));
 const rgba=(value,opacity)=>'rgba('+rgb(value).join(', ')+', '+opacity/100+')';
 function surfaceCSS(value){const s=normalizeSurface(value,SURFACE_DEFAULTS.light.top),start=rgba(s.color,s.opacity);return s.mode==='gradient'?'linear-gradient('+s.angle+'deg in srgb, '+start+', '+rgba(s.endColor,s.opacity)+')':start;}
 function glassSurface(value,theme,name){const configured=!!value?.surfaces?.[theme]?.[name],s=getSurface(value,theme,name,{platform:'legacy'}),palette=themePalette(value,theme);if(!configured&&palette){s.color=palette.panel;s.endColor=palette.bg;}return{...s,opacity:s.opacity*.72};}
 function glassCSS(value,theme,name){const s=glassSurface(value,theme,name),start=rgba(s.color,s.opacity);return s.mode==='gradient'?'linear-gradient('+s.angle+'deg in srgb, '+start+', '+rgba(s.endColor,s.opacity)+')':start;}
 const linear=n=>{n/=255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4);};
 const luminance=value=>{const v=rgb(value).map(linear);return .2126*v[0]+.7152*v[1]+.0722*v[2];};
 const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
 const toHex=channels=>'#'+channels.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase();
 const clampByte=n=>Math.max(0,Math.min(255,n));
 function whiteTemperature(value,temperature){const weight=Math.abs(temperature)/100,offsets=temperature>=0?[0,-14,-32]:[-24,-10,0];return toHex(rgb(value).map((n,i)=>clampByte(n+offsets[i]*weight)));}
 function whiteColor(value,theme){const settings=toneSettings(value,theme);return whiteTemperature(color(settings.whiteTone),settings.whiteTemperature);}
 function blackColor(value,theme){
  const settings=toneSettings(value,theme),n=settings.blackTone,base=[23,32,51].map(channel=>n<=55?channel*n/55:channel+(80-channel)*(n-55)/45),weight=Math.abs(settings.blackTemperature)/100*Math.min(1,n/55),offsets=settings.blackTemperature>=0?[14,2,-19]:[-10,-3,12];
  return toHex(base.map((channel,i)=>clampByte(channel+offsets[i]*weight)));
 }
 function themePalette(value,theme){
  const tones=toneSettings(value,themeChoice(theme,value)),light=theme==='light',active=light?tones.whiteTemperature!==0:tones.blackTone!==55||tones.blackTemperature!==0;
  if(!THEMES.includes(theme)||!active)return null;
  const defaults=light?{bg:'#F3F5F9',panel:'#FFFFFF',button:'#E9EDF5',hover:'#DCE4F2',line:'#C7CFDF',seam:'#C7CFDF'}:{bg:'#10151E',panel:'#19212E',button:'#263348',hover:'#34455E',line:'#43536B',seam:'#354357'};
  const shift=tones.blackTone<55?-16*(55-tones.blackTone)/55:10*(tones.blackTone-55)/45,weight=Math.abs(tones.blackTemperature)/100,offsets=tones.blackTemperature>=0?[9,2,-9]:[-5,-2,8];
  return Object.fromEntries(Object.entries(defaults).map(([key,base])=>[key,light?whiteTemperature(base,tones.whiteTemperature):toHex(rgb(base).map((n,i)=>clampByte(n+shift+offsets[i]*weight)))]));
 }
 function defaultWorkspaceColor(value,theme,platform){return ['darwin','win32','linux'].includes(platform)&&theme==='light'?whiteTemperature('#D8D8D8',toneSettings(value,themeChoice(theme,value)).whiteTemperature):themePalette(value,theme)?.seam||SURFACE_DEFAULTS[theme].workspace.color;}
 function surfaceSample(value,theme,name,fraction=.5){
  const s=getSurface(value,theme,name),a=rgb(s.color),b=rgb(s.mode==='gradient'?s.endColor:s.color),base=rgb(themePalette(value,theme)?.bg||(theme==='dark'?'#10151E':'#F3F5F9')),p=Math.max(0,Math.min(1,Number.isFinite(fraction)?fraction:.5)),alpha=s.opacity/100;
  return toHex(a.map((n,i)=>(n+(b[i]-n)*p)*alpha+base[i]*(1-alpha)));
 }
 const dimColor=(value,dim)=>toHex(rgb(value).map(n=>n*(1-(Number.isFinite(dim)?Math.max(0,Math.min(1,dim)):0))));
 function workspaceColor(value,theme,{dim=0}={}){if(THEMES.includes(theme)&&value?.surfaces?.[theme]?.workspace)return dimColor(surfaceSample(value,theme,'workspace'),dim);}
 function workspaceGradient(value,theme,bounds,{dim=0}={}){
  if(!THEMES.includes(theme)||!value?.surfaces?.[theme]?.workspace||!bounds)return;
  const s=getSurface(value,theme,'workspace'),{x,y,width,height}=bounds;
  if(s.mode!=='gradient'||![x,y,width,height].every(Number.isFinite)||width<1||height<1)return;
  const radians=s.angle*Math.PI/180,dx=Math.sin(radians),dy=-Math.cos(radians),length=Math.abs(width*dx)+Math.abs(height*dy),cx=x+width/2,cy=y+height/2;
  return{x0:cx-dx*length/2,y0:cy-dy*length/2,x1:cx+dx*length/2,y1:cy+dy*length/2,start:dimColor(surfaceSample(value,theme,'workspace',0),dim),end:dimColor(surfaceSample(value,theme,'workspace',1),dim)};
 }
 // Default Mac bars meet the actual room paint. A horizontal/diagonal room
 // gradient keeps its complete spatial edge instead of becoming one midpoint.
 function defaultChromePaint(value,theme,name,{bg,panel,seam,workspace,bounds,dpr=1}={}){
  if(!THEMES.includes(theme)||!['top','bottom'].includes(name))throw Error('Некорректная панель');
  const parse=(text,fallback)=>{const h=hex(text?.trim());if(h)return rgb(h);const m=/^rgb\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*\)$/.exec(text?.trim()||'');return m&&m.slice(1).every(n=>Number(n)>=0&&Number(n)<=255)?m.slice(1).map(Number):rgb(fallback);};
  const palette=themePalette(value,theme),base=parse(bg,palette?.bg||(theme==='dark'?'#10151E':'#F3F5F9')),outer=parse(panel,palette?.panel||SURFACE_DEFAULTS[theme][name].color);
  const configured=value?.surfaces?.[theme]?.workspace,s=configured?getSurface(value,theme,'workspace'):null;
  const initial=s?rgb(s.color):parse(seam,defaultWorkspaceColor(value,theme,'darwin')),end=s?.mode==='gradient'?rgb(s.endColor):initial,alpha=s?s.opacity/100:1;
  const sample=t=>initial.map((n,i)=>(n+(end[i]-n)*Math.max(0,Math.min(1,t)))*alpha+base[i]*(1-alpha));
  let start=0,finish=0;
  if(s?.mode==='gradient'&&workspace&&bounds&&[workspace.left,workspace.top,workspace.width,workspace.height,bounds.left,bounds.width,dpr].every(Number.isFinite)&&workspace.width>0&&workspace.height>0&&bounds.width>0&&dpr>0){
   const angle=s.angle*Math.PI/180,dx=Math.sin(angle),dy=-Math.cos(angle),length=Math.abs(workspace.width*dx)+Math.abs(workspace.height*dy);
   const y=name==='top'?(Math.ceil(workspace.top*dpr-1e-7)+.5)/dpr:(Math.ceil((workspace.top+workspace.height)*dpr-1e-7)-.5)/dpr;
   const at=x=>.5+((x-workspace.left-workspace.width/2)*dx+(y-workspace.top-workspace.height/2)*dy)/length;
   start=at(bounds.left);finish=at(bounds.left+bounds.width);
  }else if(s?.mode==='gradient'){start=finish=.5;}
  const positions=[0,1];if(Math.abs(finish-start)>1e-12)for(const limit of [0,1]){const offset=(limit-start)/(finish-start);if(offset>0&&offset<1)positions.push(offset);}
  const edge=positions.sort((a,b)=>a-b).map(offset=>({offset,rgba:[...sample(start+(finish-start)*offset),1]}));
  return{angle:name==='top'?180:0,start:[...outer,1],end:[...sample((start+finish)/2),1],base,edge};
 }
 function defaultChromeCSS(paint){
  const number=n=>String(Math.round(n*1e9)/1e9),color=(v,alpha=v[3])=>'rgba('+v.slice(0,3).map(number).join(', ')+', '+number(alpha)+')';
  return'linear-gradient('+paint.angle+'deg in srgb, '+color(paint.start)+' 1px, '+color(paint.start,0)+' calc(100% - 1px)), linear-gradient(90deg in srgb, '+paint.edge.map(stop=>color(stop.rgba)+' '+number(stop.offset*100)+'%').join(', ')+')';
 }
 function surfaceInk(value,theme,name){
  const choice=themeChoice(theme,value),dark=blackColor(value,choice),light=whiteColor(value,choice),samples=[0,.25,.5,.75,1].map(p=>surfaceSample(value,theme,name,p)),darkScore=Math.min(...samples.map(s=>contrast(dark,s))),lightScore=Math.min(...samples.map(s=>contrast(light,s))),isLight=lightScore>darkScore;
  return{ink:isLight?light:dark,control:isLight?'rgba(16, 23, 35, 0.96)':'rgba(248, 250, 255, 0.96)',hover:isLight?'#263348':'#FFFFFF',line:isLight?'rgba(220, 232, 250, 0.27)':'rgba(30, 52, 86, 0.23)',focus:isLight?'#9BCBFF':'#155EBB',scheme:isLight?'dark':'light'};
 }
 function setStyle(target,name,value){if(target.style.getPropertyValue(name)!==value)target.style.setProperty(name,value);}
 function clearStyle(target,name){if(target.style.getPropertyValue(name))target.style.removeProperty?target.style.removeProperty(name):target.style.setProperty(name,'');}
 function apply(value,target=root.document?.documentElement){
  const settings=normalize(value);if(!target)return settings;
  if(target.dataset.paneMode!==settings.paneMode)target.dataset.paneMode=settings.paneMode;
  const theme=target.dataset.theme==='dark'?'dark':'light',choice=themeChoice(theme,settings);
  const text=whiteColor(settings,choice);if(target.style.getPropertyValue('--text-primary')!==text)target.style.setProperty('--text-primary',text);
  setStyle(target,'--text-black',blackColor(settings,choice));const tones=toneSettings(settings,choice);
  if(tones.blackTone!==55||tones.blackTemperature!==0)target.dataset.toneBlack='custom';else delete target.dataset.toneBlack;
  if(tones.whiteTemperature!==0)target.dataset.toneWhite='custom';else delete target.dataset.toneWhite;
  const glass=glassSettings(settings);target.dataset.themeChoice=themeChoice(theme,settings);target.dataset.glassRequestedTop=String(glass.top);target.dataset.glassRequestedBottom=String(glass.bottom);
  for(const name of ['top','bottom'])setStyle(target,'--mouse-'+name+'-glass-background',glassCSS(settings,theme,name));
  const palette=themePalette(settings,theme);if(palette)target.dataset.toneSurfaces='custom';else delete target.dataset.toneSurfaces;
  for(const key of ['bg','panel','button','hover','line']){if(palette)setStyle(target,'--mouse-tone-'+key,palette[key]);else clearStyle(target,'--mouse-tone-'+key);}
  for(const name of SURFACES){
   const active=!!settings.surfaces?.[theme]?.[name],key='surface'+name[0].toUpperCase()+name.slice(1),prefix='--mouse-'+name;
   if(active){target.dataset[key]='custom';setStyle(target,prefix+'-background',surfaceCSS(getSurface(settings,theme,name)));if(name!=='workspace'){const palette=surfaceInk(settings,theme,name);target.dataset[key+'Scheme']=palette.scheme;for(const[k,v]of Object.entries(palette))setStyle(target,prefix+'-'+k,v);}}
   else{delete target.dataset[key];delete target.dataset[key+'Scheme'];for(const prop of ['background','ink','control','hover','line','focus','scheme'])clearStyle(target,prefix+'-'+prop);}
  }
  if(settings.surfaces?.[theme]?.workspace){setStyle(target,'--mouse-grid-seam',surfaceSample(settings,theme,'workspace'));const s=getSurface(settings,theme,'workspace'),paint=surfaceCSS(s);setStyle(target,'--mouse-workspace-opaque-background',(s.mode==='gradient'?paint:'linear-gradient('+paint+', '+paint+'),')+(s.mode==='gradient'?',':'')+' '+(palette?.bg||(theme==='dark'?'#10151E':'#F3F5F9')));}else{clearStyle(target,'--mouse-workspace-opaque-background');const platform=target.dataset.platform||root.MouseNative?.platform;if(['darwin','win32','linux'].includes(platform)&&theme==='light')setStyle(target,'--mouse-grid-seam',defaultWorkspaceColor(settings,theme,platform));else if(palette)setStyle(target,'--mouse-grid-seam',palette.seam);else clearStyle(target,'--mouse-grid-seam');}
  return settings;
 }
 function validSurfaces(value){
  if(!plain(value)||Object.keys(value).some(key=>!THEMES.includes(key)))return false;
  for(const [theme,surfaces]of Object.entries(value)){
   if(!plain(surfaces)||Object.keys(surfaces).some(key=>!SURFACES.includes(key)))return false;
   for(const s of Object.values(surfaces))if(!plain(s)||Object.keys(s).length!==5||Object.keys(s).some(key=>!['mode','color','endColor','angle','opacity'].includes(key))||!['solid','gradient'].includes(s.mode)||!hex(s.color)||!hex(s.endColor)||!Number.isInteger(s.angle)||s.angle<0||s.angle>359||!Number.isInteger(s.opacity)||s.opacity<0||s.opacity>100)return false;
  }return true;
 }
 function changeSurface(current,theme,name,changes,options){
  if(!THEMES.includes(theme)||!SURFACES.includes(name)||!plain(changes)||!Object.keys(changes).length||Object.keys(changes).some(key=>!['mode','color','endColor','angle','opacity'].includes(key)))throw Error('Некорректные настройки поверхности');
  const surfaces=normalizeSurfaces(current?.surfaces);surfaces[theme]={...surfaces[theme],[name]:{...getSurface(current,theme,name,options),...changes}};
  if(!validSurfaces(surfaces))throw Error('Некорректные настройки поверхности');return{surfaces};
 }
 function resetSurfaces(current,theme){if(!THEMES.includes(theme))throw Error('Некорректная тема');const surfaces=normalizeSurfaces(current?.surfaces);delete surfaces[theme];return{surfaces};}
 function update(current,changes,{privateMode=false,target=root.document?.documentElement,storage}={}){
  if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length)throw Error('Некорректные настройки внешнего вида');
  for(const [key,value]of Object.entries(changes))if(key==='paneMode'?!['rounded','square'].includes(value):key==='whiteTone'?!Number.isInteger(value)||value<0||value>100:key==='surfaces'?!validSurfaces(value):key==='tones'?!validTones(value):key==='themeTones'?!validThemeTones(value):key==='glass'?!validGlass(value):true)throw Error('Некорректные настройки внешнего вида');
  const settings=apply({...normalize(current),...changes},target);let persisted=null;
  // The shell survives a switch into incognito. Never write its normal-profile
  // localStorage from that private view; returning reloads the saved choice.
  if(!privateMode){try{(storage||root.localStorage).setItem(KEY,JSON.stringify(settings));persisted=true;}catch{persisted=false;}}
  return{settings,persisted};
 }
 const api=Object.freeze({KEY,DEFAULTS,TONE_DEFAULTS,TONE_PRESETS,THEMES,TONE_THEMES,SURFACES,SURFACE_DEFAULTS,normalize,glassSettings,validGlass,themeChoice,glassSurface,glassCSS,normalizeTones,validTones,validThemeTones,toneSettings,toneChanges,tonePreset,whiteColor,blackColor,pageTone,themePalette,normalizeSurfaces,getSurface,surfaceCSS,surfaceSample,workspaceColor,workspaceGradient,defaultChromePaint,defaultChromeCSS,surfaceInk,changeSurface,resetSurfaces,color,gap,read,apply,update});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{root.MouseAppearance=api;apply(read());}
})(globalThis);
