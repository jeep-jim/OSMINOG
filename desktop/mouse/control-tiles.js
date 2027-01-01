'use strict';
(() => {
 const {n,div,btn,date,fmt}=globalThis.MouseOps.ui;
 const tr=(ru,en)=>document.documentElement.lang==='en'?en:ru;
 const names=new Intl.DisplayNames([tr('ru','en')],{type:'region'});
 function iconPreview(tile){
   const d=n('span','ct-icon');
   if(/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(tile.icon)){
     const img=n('img');img.alt='';img.src=tile.icon;d.append(img);
   }else d.textContent=tile.icon||tile.label?.slice(0,1).toUpperCase()||'·';
   return d;
 }
 const field=(label,x)=>{const a=n('label','ct-field');a.append(n('span','',label),x);return a;};
 const create=(key,placeholder,limit)=>{const x=n('input');x.autocomplete='off';x.dataset.field=key;x.maxLength=limit;x.placeholder=placeholder;return x;};
 const label=cc=>cc==='*'?tr('Все страны','All countries'):names.of(cc)+' · '+cc;
 const copy=items=>items.map(x=>({...x}));
 function mount(host,call,{role='owner'}={}){
   const readonly=role==='viewer';
   let alive=true,edit=[],data=null,dirty=false,busy=false,region='*',job=0,generation=0;
   const root=div('ct'),select=n('select'),scope=n('p','ct-muted'),status=n('p','ct-status'),rows=div('ct-stack'),preview=div('ct-preview'),buttons=div('ct-row'),confirmation=div(''),history=div('ct-stack'),manage=div('ct-stack');
   const loadBtn=btn(tr('Обновить','Refresh'),()=>askLoad(region));
   const previewTitle=n('h4','',tr('Предпросмотр','Preview'));
   const previewBox=div('ct-box',previewTitle,preview);
   status.setAttribute('role','status');
   const stats=div('offer-stats');
   function metrics(){
     const metric=(title,value)=>div('offer-stat',n('small','ct-muted',title),n('strong','',fmt(value)));
     const all=region==='*'?data.regional:null;
     regionList.replaceChildren();regionList.hidden=!all;
     explain.textContent=all?(document.documentElement.lang==='ru'?'По всем странам показаны уникальные офферы. Без выбранной страны в новом окне видна общая подборка ('+data.tiles.length+'). Для редактирования выбери страну.':'Unique offers across regions. Without a region, the new tab uses the global set ('+data.tiles.length+'). Select a country to edit.'):label(region)+' · '+tr('Опубликовано','Published')+' '+data.tiles.length;
     if(all){
       const group=n('details','ct-box'),list=div('ct-row');
       group.append(n('summary','',tr('Все страны','All countries')+' · '+Object.keys(all.counts).length),list);
       for(const [cc,count] of Object.entries(all.counts).sort((a,b)=>b[1]-a[1]))list.append(btn(cc+' · '+fmt(count),()=>{if(!busy)askLoad(cc);}));
       regionList.append(group);
     }
     stats.replaceChildren(metric(tr('Опубликовано','Published'),all?.published??data.tiles.length),
       metric(tr('Партнёрское размещение','Partner placement'),all?.partners??data.partnerCount??data.tiles.filter(x=>x.partner).length),
       metric(tr('Клики','Clicks'),all?.clicks??data.tiles.reduce((total,t)=>total+Number(data.clicks?.[t.id]||0),0)));
   }
   const regionList=div('regional-list'),explain=n('p','ct-muted');
   const findOffer=n('input');findOffer.type='search';findOffer.placeholder=tr('Поиск по опубликованным и черновикам','Search published offers and drafts');
   function filterRows(){Array.from(rows.children).forEach((node,i)=>node.hidden=![edit[i].label,edit[i].url,edit[i].category].join(' ').toLowerCase().includes(findOffer.value.trim().toLowerCase()));}
   findOffer.oninput=filterRows;
   const changeable=div('ct-stack',manage,buttons,findOffer,rows,previewBox,history);
   root.append(n('h4','',tr('Офферы','Offers')+' · '+tr('Новое окно','New window')),
    div('ct-row offer-region',field(tr('Где показывать','Region'),select),loadBtn),stats,explain,regionList,scope,status,confirmation,changeable);
   if(readonly)root.prepend(n('p','ct-muted',tr('Доступ только для просмотра.','View-only access.')));
   host.replaceChildren(root);
   const countries=['*',...globalThis.MouseCountries.slice().sort((a,b)=>label(a).localeCompare(label(b),tr('ru','en')))];
   function scopes(){
     select.replaceChildren();
     for(const code of countries)select.add(new Option(label(code)+(data?.countries?.includes(code)?' •':''),code));
     select.value=region;
   }
   function lock(b){busy=b;select.disabled=loadBtn.disabled=b;changeable.inert=b;}
   function confirm(copy,fn){
     lock(true);
     globalThis.MouseOps.confirmIn(confirmation,copy,async()=>{
       confirmation.replaceChildren();if(!alive)return;
       lock(false);await fn();
     },()=>lock(false));confirmation.scrollIntoView?.({block:"nearest"});
   }
   function askLoad(next){
     select.value=region;
     if(dirty)confirm(tr('Отменить несохранённые изменения?','Discard unsaved changes?'),()=>load(next));
     else void load(next);
   }
   select.onchange=()=>askLoad(select.value);
   function notify(s){status.textContent=s;status.title=s;}
   function changed(){dirty=true;notify(tr('Изменения пока только в форме','Unsaved changes'));renderPreview();}
   function renderPreview(){
     preview.replaceChildren();const groups=new Map();
     for(const item of edit){
       const title=item.category.trim()||tr('Рекомендуем','Recommended');
       if(!groups.has(title))groups.set(title,[]);
       groups.get(title).push(item);
     }
     for(const [title,items] of groups){
       const box=div('ct-tiles');preview.append(n('strong','',title),box);
       for(const item of items){
         const card=div('ct-mini',iconPreview(item),n('span','',item.label.trim()||'…'));
         if(item.partner)card.append(n('small','ct-muted',tr('Партнёр','Partner')));
         card.title=item.url;box.append(card);
       }
     }
     if(!edit.length)preview.append(n('p','ct-muted',tr('Пустая подборка. Личные плитки остаются на месте.','Empty set. Personal tiles stay in place.')));
   }
   function row(item,i){
     const card=n('details','ct-box ct-tile');
     const summary=n('summary','ct-row'),name=n('b','',item.label||tr('Новая плитка','New tile')),badge=iconPreview(item);
     const clicks=data.tiles.some(x=>x.id===item.id)?fmt(data.clicks[item.id]||0):'—';
     summary.append(badge,name,n('small','ct-muted',tr('Клики ','Clicks ')+clicks));card.append(summary);
     const fields=div('ct-fields');
     if(readonly){
       for(const [key,title] of [['label',tr('Название','Name')],['category',tr('Категория','Category')],['url',tr('Ссылка с партнёрскими метками','URL including affiliate tags')],['campaign',tr('Кампания','Campaign')]]){
         const value=n('p','',item[key]||'—');value.style.overflowWrap='anywhere';fields.append(div('ct-field',n('small','ct-muted',title),value));
       }
       fields.append(n('p','ct-muted',item.partner?tr('Партнёрское размещение','Partner placement'):tr('Без партнёрской метки','No partner label')));
       card.append(fields);return card;
     }
     const add=(key,l,ph,max)=>{
       const x=create(key,ph,max);x.value=item[key]||'';
       x.oninput=()=>{item[key]=x.value;if(key==='label')name.textContent=x.value||'…';changed();};
       fields.append(field(l,x));return x;
     };
     add('label',tr('Название','Name'),tr('Название сайта','Site title'),64);
     add('category',tr('Категория','Category'),tr('Путешествия','Travel'),48);
     const url=add('url',tr('Ссылка с партнёрскими метками','URL including affiliate tags'),'https://…',2048);
     url.type='url';url.parentNode.classList.add('wide');url.spellcheck=false;
     add('campaign',tr('Кампания','Campaign'),tr('Видно только в панели','Visible only here'),48);
     const symbol=create('icon',tr('До 4 символов','Up to 4 characters'),8);
     symbol.value=item.icon.startsWith('data:')?'':item.icon;
     let current=badge,upload=0;
     const changeIcon=v=>{item.icon=v;const next=iconPreview(item);current.replaceWith(next);current=next;changed();};
     symbol.oninput=()=>{upload++;changeIcon(Array.from(symbol.value).slice(0,4).join(''));};
     fields.append(field(tr('Значок','Icon'),symbol));
     const file=n('input');file.type='file';file.accept='image/png';
     file.onchange=async()=>{
       const f=file.files[0];if(!f)return;
       const when=generation,version=++upload;
       try{
         if(f.type!=='image/png'||f.size>8192)throw Error();
         const bytes=new Uint8Array(await f.arrayBuffer());
         if(bytes.length<24||bytes.slice(0,8).join(',')!=='137,80,78,71,13,10,26,10')throw Error();
         const view=new DataView(bytes.buffer);
         if(view.getUint32(16)>256||view.getUint32(20)>256)throw Error();
         if(!alive||busy||when!==generation||version!==upload)return;
         symbol.value='';changeIcon('data:image/png;base64,'+btoa(String.fromCharCode(...bytes)));
       }catch{notify(tr('Нужен PNG до 8 КБ и 256 × 256.','Use a PNG up to 8 KB and 256 × 256.'));}
       finally{file.value='';}
     };
     const iconField=field(tr('Своя иконка PNG','Custom PNG'),file);iconField.classList.add('wide');fields.append(iconField);
     const partner=n('input');partner.type='checkbox';partner.checked=item.partner;partner.onchange=()=>{item.partner=partner.checked;changed();};
     const mark=n('label','ct-checkmark');mark.append(partner,n('span','',tr('Партнёрское размещение','Partner placement')));
     const move=by=>{const pos=i+by;if(pos<0||pos>=edit.length)return;edit.splice(i,1);edit.splice(pos,0,item);renderRows(pos);changed();};
     const up=btn('↑',()=>move(-1)),down=btn('↓',()=>move(1));up.disabled=i===0;down.disabled=i===edit.length-1;
     up.title=tr('Выше','Up');down.title=tr('Ниже','Down');
     const remove=btn(tr('Удалить','Remove'),()=>{edit.splice(i,1);renderRows();changed();},'danger');
     card.append(fields,mark,div('ct-row',up,down,remove));
     return card;
   }
   let refreshImport=()=>{},seedCatalog=()=>{};
   function renderRows(open=-1){
     refreshImport();
     generation++;rows.replaceChildren(...edit.map(row));if(open>=0)findOffer.value="";filterRows();
     rows.dataset.title=label(region)+' · '+fmt(edit.length); 
     if(open>=0){const card=rows.children[open];card.open=true;card.querySelector('input').focus();}
     renderPreview();
   }
   function render(){metrics();
     scopes();const cc=data.country;edit=copy(data.draft??data.tiles);dirty=false;
     const inherited=cc==='*'?tr('Для всех стран без своей подборки.','Default for countries without overrides.'):data.inherited?tr('Сейчас используется общая подборка.','Currently inherits the global set.'):tr('Своя подборка для этой страны.','This country has its own set.');
     scope.textContent=inherited+' '+tr('Исключений ','Overrides ')+data.countries.length+' · '+tr('Опубликованная версия ','Published version ')+data.publishedRevision;
     manage.replaceChildren();
     if(data.draft!==null){const draft=div('ct-row spread',n('strong','',tr('Открыт черновик','Draft loaded')));if(!readonly)draft.append(btn(tr('Сбросить черновик','Discard draft'),()=>write('discard')));manage.append(draft);}
     renderRows();
     buttons.replaceChildren();
     if(!readonly){buttons.append(btn(tr('+ Плитка','+ Tile'),()=>{

       edit.push({id:crypto.randomUUID(),label:'',url:'',icon:'',category:'',campaign:'',partner:true});renderRows(edit.length-1);changed();
     }),btn(tr('Сохранить черновик','Save draft'),()=>write('draft')),btn(tr('Опубликовать','Publish'),()=>write('publish'),'primary'));
     if(cc!=='*'&&!data.inherited)buttons.append(btn(tr('Вернуть общую подборку','Use global set'),()=>write('inherit')));
     }
     history.replaceChildren(n('h4','',tr('История публикаций','Publication history')));
     if(!data.history.length)history.append(n('small','ct-muted',tr('Публикаций ещё нет.','No publications yet.')));
     for(const [i,h] of data.history.entries()){
       const d=div('ct-row spread',n('span','','v'+h.revision+' · '+date(h.at,true)+' UTC'));
       if(i>0&&!readonly)d.append(btn(tr('Вернуть','Restore'),()=>write('rollback',h.revision)));
       history.append(d);
     }
   }
   function write(action,targetRevision){
     if(readonly||busy||!data)return;
     const args={action,revision:data.revision};
     if(['draft','publish'].includes(action)){
       for(const [i,t] of edit.entries()){
         let url;
         try{url=new URL(t.url);}catch{}
         if(!t.label.trim()||url?.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.')){
           rows.children[i].open=true;rows.children[i].querySelector(t.label.trim()?'input[type=url]':'input').focus();
           notify(tr('Проверь название и HTTPS-ссылку.','Check the title and HTTPS link.'));return;
         }
       }
       args.tiles=copy(edit);
       if(new TextEncoder().encode(JSON.stringify(args.tiles)).length>1048576)return notify(tr('Подборка больше 1 МБ. Уменьши иконки.','The set exceeds 1 MB. Reduce icon sizes.'));
     }
     if(action==='rollback')args.targetRevision=targetRevision;
     const doSave=()=>load(region,args);
     if(action==='draft'){void doSave();return;}
     const text={publish:tr('Опубликовать плитки','Publish tiles')+' ('+edit.length+')',inherit:tr('Снять исключение и вернуть общий набор','Restore inheritance'),rollback:tr('Опубликовать версию ','Restore version ')+targetRevision,discard:tr('Удалить черновик','Delete draft')};
     confirm(label(region)+' · '+text[action]+'?',doSave);
   }
   async function load(next,args){
     if(readonly&&args)return;
     const ticket=++job;lock(true);notify(tr('Обновляем…','Loading…'));
     try{
       const response=await call(args?'control-edit':'control-tiles',{country:next,...args});
       if(!alive||job!==ticket||response.country!==next)return;
       data=response;region=next;if(response.catalog)seedCatalog(response.catalog);render();
       notify(!args?'':args.action==='draft'?tr('Черновик сохранён.','Draft saved.'):args.action==='discard'?tr('Черновик сброшен.','Draft discarded.'):tr('Публикация подтверждена сервером.','Published.'));
     }catch(e){if(alive){select.value=region;notify(String(e.message||tr('Обнови данные перед повтором.','Refresh before retrying.')).split('Error: ').pop());}}
     finally{if(alive&&job===ticket)lock(false);}
   }
   if(!readonly){
     const box=n('details','ct-box'),file=n('input'),filter=n('input'),category=n('select'),summary=n('p','ct-muted'),list=div('ct-stack');
     box.open=false;file.type='file';file.accept='.json';filter.type='search';filter.placeholder=tr('Название или сайт','Name or website');
     let catalog=[],matches=[],chosen=new Set();
     const all=tr('Все категории','All categories');
     const guide=n('p','ct-muted'),quick=div('ct-row');
     function shortcuts(){
       quick.replaceChildren();
       if(region!=='*')return;
       const totals=new Map();
       for(const item of catalog)for(const cc of new Set(item.regions))if(cc!=='*'&&countries.includes(cc))totals.set(cc,(totals.get(cc)||0)+1);
       for(const [cc,count] of [...totals].sort((a,b)=>b[1]-a[1]).slice(0,5)){
         const shortcut=btn(cc+' · '+fmt(count),()=>askLoad(cc));shortcut.title=label(cc);quick.append(shortcut);
       }
     }
     function update(){
       const q=filter.value.trim().toLowerCase();
       matches=catalog.filter(t=>(t.regions.includes('*')||t.regions.includes(region))&&(!category.value||category.value===t.category)&&(t.label+' '+t.url).toLowerCase().includes(q));
       guide.textContent=tr('Каталог загружается автоматически. Выбери страну или несколько стран ниже. Ссылки прямые. Проверь их перед публикацией.','The catalog loads automatically. Choose a region or enter several below. Review direct links before publishing.');
       function updateCount(){summary.textContent=label(region)+' · '+tr('Найдено ','Found ')+matches.length+' / '+catalog.length+' · '+tr('Выбрано ','Selected ')+chosen.size;}
       updateCount();list.replaceChildren(...matches.map(t=>{
         const check=n('input');check.type='checkbox';check.checked=chosen.has(t);
         check.onchange=()=>{if(check.checked)chosen.add(t);else chosen.delete(t);updateCount();};
         const row=n('label','offer-item');row.append(check,div('offer-detail',n('b','',t.label),n('small','ct-muted',new URL(t.url).hostname)),n('small','ct-muted',t.category));return row;
       }));
     }
     function reset(){chosen.clear();shortcuts();update();}
     filter.oninput=category.onchange=reset;
     seedCatalog=input=>{
       if(catalog.length||!Array.isArray(input))return;
       catalog=input;
       category.replaceChildren(new Option(all,''),...[...new Set(input.map(t=>t.category))].sort().map(v=>new Option(v,v)));
       reset();
     };
     file.onchange=async()=>{
       const f=file.files[0];if(!f)return;
       catalog=[];reset();
       try{
         if(f.size>3000000)throw Error();
         const input=JSON.parse(await f.text());
         if(!alive||file.files[0]!==f)return;
         if(!Array.isArray(input)||!input.length)throw Error();
         const ids=new Set();
         for(const t of input){
           if(typeof t.id!=='string'||!/^\d{1,20}$/.test(t.id)||ids.has(t.id)||!Array.isArray(t.regions)||!t.regions.length||!t.regions.every(x=>countries.includes(x)))throw Error();
           ids.add(t.id);
           const u=new URL(t.url);
           if(typeof t.url!=='string'||!t.url.startsWith('https://')||u.username||u.password||u.port||!u.hostname.includes('.')||t.url.length>2048||[t.label,t.category].some((v,i)=>typeof v!=='string'||!v.trim()||[...v].length>(i?48:64)||/[<>\x00-\x1f]/.test(v)))throw Error();
         }
         catalog=input;filter.value='';
         category.replaceChildren(new Option(all,''),...[...new Set(input.map(t=>t.category))].sort().map(v=>new Option(v,v)));
         reset();
       }catch{notify(tr('Проверь файл каталога JSON.','Check the JSON catalog.'));}
     };
     const batch=btn(tr('Выбрать все','Select all'),()=>{
       chosen.clear();
       const hosts=new Set(edit.map(t=>(()=>{try{return new URL(t.url).hostname}catch{return ''}})()));
       for(const t of matches){

         const host=new URL(t.url).hostname;
         if(hosts.has(host)||edit.some(x=>x.id==='site_'+t.id||x.campaign===t.id))continue;
         hosts.add(host);chosen.add(t);
       }
       update();
     });
     const add=btn(tr('Добавить выбранные','Add selected'),()=>{
       if(!data||busy||!chosen.size)return;
       const next=copy(edit);
       for(const t of chosen){
         if(next.some(x=>x.url===t.url||x.id==='site_'+t.id||x.campaign===t.id))continue;
         next.push({id:'site_'+t.id,label:t.label,url:t.url,category:t.category,icon:'',campaign:t.id,partner:false});
       }
       if(new TextEncoder().encode(JSON.stringify(next)).length>1048576)return notify(tr('Выбери меньше сайтов.','Select fewer sites.'));
       if(next.length===edit.length)return notify(tr('Уже добавлены','Already added'));
       edit=next;renderRows();changed();reset();box.open=false;buttons.scrollIntoView?.({block:'nearest'});
     });
     const targets=create('regions',tr('Все страны или RU, KZ, BY','All countries or RU, KZ, BY'),900);
     const multi=btn(tr('Создать черновики по странам','Create regional drafts'),()=>{
       if(!data||busy||dirty)return notify(tr('Сначала сохрани текущие изменения.','Save current changes first.'));
       const codes=!targets.value.trim()?countries.filter(c=>c!=='*'):[...new Set(targets.value.toUpperCase().split(/[,;\s]+/).filter(Boolean))];
       if(!codes.length||codes.some(c=>!countries.includes(c)||c==='*'))return notify(tr('Укажи коды стран через запятую.','Enter comma-separated country codes.'));
       const pool=catalog.filter(t=>(!category.value||category.value===t.category)&&(t.label+' '+t.url).toLowerCase().includes(filter.value.trim().toLowerCase()));
       if(!pool.length)return notify(tr('Загрузи каталог или измени фильтр.','Load a catalog or change the filter.'));
       confirm(codes.length+' · '+tr('Создать черновики из всех совпадений по поиску и категории? Существующие черновики пропускаются. ','Create drafts from all search and category matches? Existing drafts are skipped. ')+codes.join(', '),async()=>{
         lock(true);
         const saved=[],skipped=[],errors=[];
         try{
           for(const c of codes){
             if(!alive)break;
             const options=pool.filter(t=>t.regions.includes(c)||t.regions.includes('*'));
             if(!options.length){skipped.push(c);continue;}
             const current=await call('control-tiles',{country:c});
             if(!alive||current.country!==c)break;
             if(current.draft!==null){skipped.push(c);continue;}
             const next=copy(current.tiles),hosts=new Set(next.map(t=>new URL(t.url).hostname));
             for(const t of options){

               const host=new URL(t.url).hostname;
               if(hosts.has(host)||next.some(x=>x.id==='site_'+t.id||x.campaign===t.id))continue;
               const item={id:'site_'+t.id,label:t.label,url:t.url,category:t.category,icon:'',campaign:t.id,partner:false};

               next.push(item);hosts.add(host);
             }
             if(next.length===current.tiles.length){skipped.push(c);continue;}
             if(new TextEncoder().encode(JSON.stringify(next)).length>1048576)throw Error();
             const result=await call('control-edit',{country:c,action:'draft',revision:current.revision,tiles:next});
             if(!alive)break;
             if(result.country!==c||!result.draft)throw Error();
             saved.push(c);
             if(c===region){data=result;render();}
           }
         }catch{errors.push(...codes.filter(c=>!saved.includes(c)&&!skipped.includes(c)));}
         finally{if(alive){lock(false);notify(tr('Сохранено ','Saved ')+saved.length+tr(' · пропущено ',' · skipped ')+skipped.length+(errors.length?tr(' · проверь ',' · check ')+errors.join(', '):''));}}
       });
     });
     const bulkTitle=tr('Офферы','Offers')+' · '+tr('Все страны','All countries');
     const bulk=div('owner-bulk',n('strong','',bulkTitle));
     const resultLine=n('p','ct-muted');resultLine.setAttribute('role','status');
     const applyAll=btn(tr('Опубликовать','Publish')+' · '+tr('Все страны','All countries'),async()=>{
       if(!data||busy)return;
       if(dirty)return notify(tr('Сначала сохрани текущие изменения.','Save current changes first.'));
       const request=publish=>call('control-regions',{publish});
       lock(true);
       try{
         const info=await request(false);
         if(!alive)return;
         const describe=d=>tr('Офферы','Offers')+' '+fmt(d.offers)+' · '+tr('Все страны','All countries')+' '+fmt(d.countries)+' · '+(d.added?'+'+fmt(d.added):tr('Уже добавлены','Already added'));
         resultLine.textContent=describe(info);
         if(!info.changed){notify(tr('Уже добавлены','Already added'));lock(false);return;}
         const promptText=tr('Опубликовать','Publish')+'? '+describe(info);
         confirm(promptText,async()=>{
           lock(true);
           try{
             const result=await request(true);
             if(!alive)return;
             await load(region);
             if(alive)resultLine.textContent=tr('Опубликовано','Published')+' · '+describe(result);
           }catch(e){if(alive)notify(String(e.message));}finally{if(alive)lock(false);}
         });
       }catch(e){if(alive){lock(false);notify(String(e.message));}}
     },'primary');
     bulk.append(applyAll,resultLine);
     const advanced=n('details','ct-box');
     advanced.append(n('summary','',tr('Импорт сайтов','Import sites')+' · JSON'),file,field(tr('Где показывать','Region'),targets),multi);
     box.append(n('summary','','Admitad · '+tr('Офферы','Offers')),guide,quick,div('offer-filters',filter,category),summary,div('ct-row',batch,add),list,advanced);
     list.style.maxHeight='340px';list.style.overflowY='auto';changeable.prepend(bulk,box);
     refreshImport=reset;
   }

   scopes();void load('*');
   return ()=>{alive=false;++job;edit=[];data=null;host.replaceChildren();};
 }
 globalThis.MouseTilesEditor=Object.freeze({mount});
})();
