'use strict';

// All service strings are rendered as text. Icons are inert inline PNGs or
// plain short labels. We never probe a partner domain before an explicit click.
globalThis.createMouseRecommendations = ({N,navigate,tr,locale,make,button,settings}) => {
  const builtinIcons=globalThis.MouseStartIcons?.directory||{};
  const action = (name, fields) => N.start('recommendations',{action:name,...fields});
  let controls;
  function preferences(value) {
    if (!value) return;
    if (!controls || controls.locale !== locale()) {
      const group = make('div','home-recommendation-prefs');
      const show = make('input'), measure = make('input'), region = make('select');
      const check = (input, text) => {
        input.type='checkbox';input.setAttribute('role','switch');
        const row=make('label','home-recent-check');
        row.append(make('span','',text),input);
        return row;
      };
      const label = make('label','',tr('Страна рекомендаций','Recommendations region'));
      const names = new Intl.DisplayNames([locale()],{type:'region'});
      const option = (code,text) => {const node=make('option','',text);node.value=code;region.append(node);};
      option('*',tr('Все страны','All countries')+' · WW');
      const countries = globalThis.MouseCountries.map(code=>[code,names.of(code)]);
      countries.sort((a,b)=>a[1].localeCompare(b[1],locale()));
      for (const [code,name] of countries) option(code,name);
      label.append(region);
      const restore = button(tr('Вернуть скрытые плитки','Restore hidden tiles'),()=>action('restore'),'home-restore-recommendations');
      const note = make('p','hint',tr('Mouse получает список по коду страны. Партнёрские ссылки могут приносить Mouse доход.',
        'Mouse loads a list for your country code. Mouse may earn money from partner links.'));
      const report = error=>{settings.querySelector('#start-background-error').textContent=error.message;};
      region.onchange=()=>action('region',{country:region.value}).catch(report);
      show.onchange=()=>action('show',{enabled:show.checked}).catch(report);
      measure.onchange=()=>action('analytics',{measure:measure.checked}).catch(report);
      group.append(check(show,tr('Рекомендованные сайты','Recommended sites')),label,note,
        check(measure,tr('Статистика рекомендаций','Recommendation statistics')),make('p','hint',tr('Порядок категорий учитывает открытия на устройстве. Только для серверных плиток Mouse отправляет номер плитки, регион и версию подборки без Mouse ID. Это не касается избранного и обычных ссылок.','Categories use local clicks. Only opening a server tile sends its tile ID, region and catalog version without your Mouse ID. Favorites and other links are excluded.')),restore);
      if (controls) controls.group.replaceWith(group);
      else settings.querySelector('.dialog-content').append(group);
      controls={show,measure,region,restore,group,locale:locale()};
    }
    const {show,measure,region,restore}=controls;
    show.checked=value.enabled;
    measure.checked=value.measure;
    region.value=value.country;
    region.disabled=measure.disabled=!value.enabled;
    restore.hidden=!value.hiddenCount;
  }
  function paint(root,info,value) {
    let section=root.querySelector('.home-recommendations');
    if (!value || !value.enabled || !value.tiles.length) {
      info.feedObserver?.disconnect();info.feedObserver=null;section?.remove();
      info.recommendationKey=null;
      return;
    }
    const {scope,revision,country}=value;
    const tiles=value.tiles.map(t=>t.ru?{...t,category:tr(t.ru,t.category)}:t);
    const key=JSON.stringify([locale(),country,scope,revision,value.measure,tiles.map(t=>[t.id,t.url,t.partner,t.label,t.category,t.icon])]);
    if (section && key===info.recommendationKey) return;
    info.recommendationKey=key;
    if (!section) {
      section=make('section','home-recommendations');
      root.querySelector('.home-favorites').after(section);
    }
    const categories=[...new Set(tiles.map(t=>t.category).filter(Boolean))];
    const header=make('div','home-recommendation-heading');
    header.append(make('small','',tr('Сервисы по категориям','Services by category')),make('h2','',tr('Рекомендуемые сайты','Recommended sites')));
    const grid=make('div','home-recommendation-grid');
    const filters=[];
    function card(tile){
      const id={id:tile.id,scope,revision};
      const item=make('article','home-recommendation');
      const open=button('',()=>{
        if(value.measure) void action('visit',id).catch(()=>{});
        return navigate(tile.url,info.pane);
      },'recommendation-open');
      const host=new URL(tile.url).hostname;
      open.title=tile.label+' · '+host;
      const icon=make('span','recommendation-logo');
      icon.setAttribute('aria-hidden','true');
      const clean=host.replace(/^www\./,'');
      const png=tile.icon.startsWith('data:image/png;base64,')?tile.icon:!tile.partner&&Object.hasOwn(builtinIcons,clean)?'data:image/png;base64,'+builtinIcons[clean]:'';
      if(png){
        const image=make('img');image.alt='';image.loading='lazy';image.decoding='async';image.draggable=false;image.src=png;icon.append(image);
      }else icon.textContent=tile.icon||tile.label.trim().slice(0,1).toUpperCase();
      const copy=make('span','recommendation-copy');
      const partner=tile.partner?tr('Партнёр','Partner'):'';
      copy.append(make('strong','',tile.label), make('small','',host.replace(/^www\./,'')));
      if(tile.description)copy.append(make('small','',tile.description));
      if(partner) copy.append(make('span','recommendation-tag',partner));
      open.append(icon,copy);
      const hide=button('×',()=>action('hide',id),'recommendation-dismiss');
      hide.title=tr('Скрыть плитку','Hide tile')+' · '+tile.label;hide.setAttribute('aria-label',hide.title);
      item.append(open,hide);return item;
    }
    function choose(category) {
      info.recCategory=category;
      for(const f of filters)f.element.setAttribute('aria-pressed',String(category===f.category));
      info.feedObserver?.disconnect();info.feedObserver=null;
      const groups=new Map();
      for(const tile of tiles){
        const name=tile.category||'';
        if(!groups.has(name))groups.set(name,[]);
        groups.get(name).push(tile);
      }
      const order=[...groups.keys()],pivot=Math.max(0,order.indexOf(category));
      const sorted=order.slice(pivot).concat(order.slice(0,pivot)).flatMap(name=>groups.get(name));
      let cursor=0,last=null;
      grid.replaceChildren();
      const more=button(tr('Показать ещё','Show more'),appendPage,'recommendation-filter');
      function appendPage(){
        if(info.recommendationKey!==key||!section.contains(grid)&&cursor>0)return;
        more.remove();
        const end=Math.min(cursor+64,sorted.length);
        const fragment=document.createDocumentFragment();
        while(cursor<end){
          const tile=sorted[cursor++],name=tile.category||'';
          if(name&&name!==last)fragment.append(make('h3','',name));
          last=name;fragment.append(card(tile));
        }
        grid.append(fragment);
        if(cursor<sorted.length){
          grid.append(more);
          info.feedObserver?.unobserve(more);
          info.feedObserver?.observe(more);
        }else{info.feedObserver?.disconnect();info.feedObserver=null;}
      }
      if(typeof IntersectionObserver==='function'){
        const observer=new IntersectionObserver(entries=>{
          if(observer===info.feedObserver&&entries.some(e=>e.isIntersecting))appendPage();
        },{rootMargin:'500px'});
        info.feedObserver=observer;
      }
      appendPage();
    }
    if(categories.length){
      const list=make('div','recommendation-filters');
      for(const category of ['',...categories]){
        const element=button(category||tr('Все','All'),()=>choose(category),'recommendation-filter');
        const icon=tiles.find(t=>t.category===category)?.icon;
        if(icon?.startsWith('data:image/png;base64,')){const img=make('img');img.alt='';img.src=icon;element.prepend(img);}
        else {
          const symbols=new Map([['Search','⌕'],['Video','▶'],['Knowledge','📖'],['Communication','💬'],['AI','✦'],['Work','💼'],['Development','</>'],['Design','🎨'],['Music','♫'],['Travel','✈'],['Shopping','🛒']]);
          const original=value.tiles[tiles.findIndex(t=>t.category===category)];
          const mark=make('b','',category?symbols.get(original?.category)||'◇':'▦');
          mark.setAttribute('aria-hidden','true');element.prepend(mark);
        }
        filters.push({element,category});list.append(element);
      }
      const next=button('→',()=>list.scrollBy({left:list.clientWidth*.75,behavior:'smooth'}),'daily-next');
      next.setAttribute('aria-label',tr('Дальше','Next'));
      const rail=make('div','daily-rail');rail.append(list,next);header.append(rail);
    }
    choose(categories.includes(info.recCategory)?info.recCategory:'');
    section.replaceChildren(header,grid);
  }
  return {paint,preferences};
};
