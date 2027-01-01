'use strict';

// All service strings are rendered as text. Icons are inert inline PNGs or
// plain short labels. We never probe a partner domain before an explicit click.
globalThis.createMouseRecommendations = ({N,previewRight,navigate,tr,locale,make,button,settings}) => {
  const css=document.createElement('style');
  css.textContent=`
  .home-site-icon img,.recommendation-logo img{border-radius:22%;object-fit:contain}
  dialog.mouse-offer-preview .recommendation-logo{background:none!important;box-shadow:none;margin:0 auto 16px}
  dialog.mouse-offer-preview h2{margin:0 0 12px;overflow-wrap:anywhere}
  dialog.mouse-offer-preview p{margin:0 auto 12px;line-height:1.5;max-width:38ch}
  dialog.mouse-offer-preview .offer-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;width:100%;margin-top:18px}
  dialog.mouse-offer-preview .offer-actions button{margin:0;width:100%;min-width:0;min-height:44px;white-space:normal;overflow-wrap:anywhere;padding:8px}
  `;document.head.append(css);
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
    const code=document.documentElement.lang||locale();
    const tiles=value.tiles.filter(t=>t.partner===true||t.ru&&t.id.startsWith("direct_")).map(t=>{
      const category=t.ru?tr(t.ru,t.category):t.category;
      const local=globalThis.MouseLanguages?.lookup(category,code)||category;
      const description=t.descriptionLanguage===code.split('-')[0]?t.description:'';
      return {...t,category:local,description};
    });
    const key=JSON.stringify([locale(),country,scope,revision,value.measure,tiles.map(t=>[t.id,t.url,t.partner,t.label,t.category,t.description,t.icon])]);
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
    const query=make('input','offer-query');
    query.type='search';query.placeholder=tr('Поиск','Search');
    query.setAttribute('aria-label',query.placeholder);
    query.oninput=()=>choose(info.recCategory);
    header.append(query);
    function card(tile){
      const id={id:tile.id,scope,revision};
      const item=make('article','home-recommendation');
      const visit=(side=false)=>{
        if(value.measure) void action('visit',id).catch(()=>{});
        if(side)return previewRight(tile.url,info.pane);
        return navigate(tile.url,info.pane);
      };
      const open=button('',()=>{
        const pop=make('dialog','mouse-offer-preview'),title=make('h2','',display),detail=make('p','',description);
        const close=button('×',()=>pop.close(),'recommendation-dismiss');
        close.setAttribute('aria-label',tr('Закрыть','Close'));
        const go=button(tr('Открыть','Open'),()=>{pop.close();visit()},'recommendation-filter');
        const preview=button(tr('Превью','Previews'),()=>{pop.close();visit(true)},'recommendation-filter');
        const actions=make('div','offer-actions');
        actions.append(go,preview);
        const brand=icon.cloneNode(true);
        if(brand.firstChild?.tagName==='IMG')brand.firstChild.loading='eager';
        pop.append(close,brand,title,detail,make('small','',host),actions);
        if(partner)pop.insertBefore(make('small','',partner),actions);
        pop.onclick=e=>{if(e.target===pop){const b=pop.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)pop.close()}};
        pop.onclose=()=>pop.remove();section.append(pop);pop.showModal();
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
      const display=tile.label.replace(/\s+(?:WW|Many GEO'?s)$/i,'').replace(/\s*\[(?:CPA|CPS)[^\]]*\]/gi,'').trim()||clean;
      const description=tile.description||tile.category||clean;
      copy.append(make('strong','',display),make('small','',description));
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
        if(category&&tile.category!==category)continue;
        if(query.value.trim()&&![tile.label,tile.description,tile.category,new URL(tile.url).hostname].join(' ').toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase()))continue;
        const name=tile.category||'';
        if(!groups.has(name))groups.set(name,[]);
        groups.get(name).push(tile);
      }
      const order=[...groups.keys()],pivot=Math.max(0,order.indexOf(category));
      const sorted=order.slice(pivot).concat(order.slice(0,pivot)).flatMap(name=>groups.get(name));
      let cursor=0,last=null;
      grid.replaceChildren();if(!sorted.length)grid.append(make('p','',tr('Ничего не найдено','No results')));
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
        filters.push({element,category});list.append(element);
      }
      const rail=make('div','daily-rail');rail.append(list);header.append(rail);
    }
    choose(categories.includes(info.recCategory)?info.recCategory:'');
    section.replaceChildren(header,grid);
  }
  return {paint,preferences};
};
