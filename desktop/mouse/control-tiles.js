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
   const changeable=div('ct-stack',manage,rows,buttons,previewBox,history);
   root.append(n('h4','',tr('Рекомендации в новом окне','New window recommendations')),
    div('ct-row',field(tr('Где показывать','Region'),select),loadBtn),scope,status,changeable,confirmation);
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
     },()=>lock(false));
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
   function renderRows(open=-1){
     generation++;rows.replaceChildren(...edit.map(row));
     if(open>=0){const card=rows.children[open];card.open=true;card.querySelector('input').focus();}
     renderPreview();
   }
   function render(){
     scopes();const cc=data.country;edit=copy(data.draft??data.tiles);dirty=false;
     const inherited=cc==='*'?tr('Для всех стран без своей подборки.','Default for countries without overrides.'):data.inherited?tr('Сейчас используется общая подборка.','Currently inherits the global set.'):tr('Своя подборка для этой страны.','This country has its own set.');
     scope.textContent=inherited+' '+tr('Исключений ','Overrides ')+data.countries.length+' · '+tr('Опубликованная версия ','Published version ')+data.publishedRevision;
     manage.replaceChildren();
     if(data.draft!==null){const draft=div('ct-row spread',n('strong','',tr('Открыт черновик','Draft loaded')));if(!readonly)draft.append(btn(tr('Сбросить черновик','Discard draft'),()=>write('discard')));manage.append(draft);}
     renderRows();
     buttons.replaceChildren();
     if(!readonly){buttons.append(btn(tr('+ Плитка','+ Tile'),()=>{
       if(edit.length>=48)return notify(tr('В подборке максимум 48 плиток.','Up to 48 tiles per set.'));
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
       if(new TextEncoder().encode(JSON.stringify(args.tiles)).length>61440)return notify(tr('Подборка больше 60 КБ. Уменьши иконки.','The set exceeds 60 KB. Reduce icon sizes.'));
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
       data=response;region=next;render();
       notify(!args?'':args.action==='draft'?tr('Черновик сохранён.','Draft saved.'):args.action==='discard'?tr('Черновик сброшен.','Draft discarded.'):tr('Публикация подтверждена сервером.','Published.'));
     }catch(e){if(alive){select.value=region;notify(String(e.message||tr('Обнови данные перед повтором.','Refresh before retrying.')).split('Error: ').pop());}}
     finally{if(alive&&job===ticket)lock(false);}
   }
   scopes();void load('*');
   return ()=>{alive=false;++job;edit=[];data=null;host.replaceChildren();};
 }
 globalThis.MouseTilesEditor=Object.freeze({mount});
})();
