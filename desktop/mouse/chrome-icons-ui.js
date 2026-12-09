'use strict';
(() => {
 if(!['darwin','win32'].includes(globalThis.MouseNative?.platform))return;
 const icons=globalThis.MouseChromeIcons,doc=document;
 const actions={back:'back',forward:'forward',reload:'reload','ai-back':'back','ai-forward':'forward','ai-reload':'reload','ai-preview-back':'back','ai-preview-forward':'forward','ai-preview-reload':'reload',history:'history',bookmarks:'bookmark',bookmark:'bookmark',downloads:'download',flash:'flash',screenshot:'capture',settings:'settings',theme:'theme','new-tab':'add','split-x':'splitX','split-y':'splitY','new-desktop':'addWindow',desktops:'windows','open-document':'folder'};
 const ids={'new-tab':'add','emoji-button':'emoji','global-zoom-button':'text','temperature-button':'temperature','input-language-more':'down','settings-profile-flash':'flash','mouse-account-flash':'flash','desk-history-button':'history','desk-history-back':'back','desk-history-forward':'forward','desks-close':'close','desk-add':'add','library-close':'close','library-list':'menu','library-grid':'grid','mouse-extensions-button':'extensions','update-minimize':'minimize','update-close':'close'};
 const settings={overview:'windows',surfaces:'theme',appearance:'theme',workspace:'windows',privacy:'shield',key:'key',capture:'capture',downloads:'download',documents:'document',about:'info',imports:'download',settings:'settings',search:'search',chevron:'forward',close:'close',check:'check',update:'download'};
 const rules=[['[data-pane-action=back]','back'],['[data-pane-action=forward]','forward'],['[data-pane-action=reload]','reload'],['.pane-address-copy','copy'],['.pane-address-menu','more'],['.tab-close','close'],['#flash-sidebar-close','close'],['#return-to-grid','grid'],['.mouse-quick-close','close'],['.settings-close','close'],['.desk-preview-close','close'],['.desk-history-heading button','close']];
 function replace(svg,name){
  if(svg?.dataset.mingcute===name)return;
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','currentColor');svg.setAttribute('stroke','none');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.dataset.mingcute=name;
  svg.style.fill='currentColor';svg.style.stroke='none';svg.innerHTML=icons.paths[name];
 }
 function decorate(button,name){
  if(!button||!icons.paths[name]||button.closest('.traffic-space')||button.closest('#update-dialog[data-text-controls=true]'))return;
  // The download activity owns its animated glyph and all transfer states.
  if(button.id==='downloads-button'&&button.querySelector('.mouse-download-icon'))return;
  let svg=button.querySelector(':scope>svg')||button.querySelector(':scope>.library-glyph>svg');
  if(!svg){const holder=doc.createElement('span');holder.innerHTML=icons.svg(name);svg=holder.firstElementChild;
   if(button.id==='global-zoom-button'||/^[+×✕✖›‹←→↻↺⚡◷⌕☆↓]$/.test(button.textContent.trim()))button.textContent='';
   button.prepend(svg);
  }else replace(svg,name);
  if(button.id==='global-zoom-button'&&!button.querySelector('.mouse-text-plus')){
   const plus=doc.createElement('span');plus.className='mouse-text-plus';plus.setAttribute('aria-hidden','true');plus.innerHTML=icons.svg('add');button.append(plus);
  }
  if(name==='reload'&&!svg.classList.contains('mouse-reload-glyph'))svg.classList.add('mouse-reload-glyph');
 }
 function apply(){
  for(const button of doc.querySelectorAll('[data-action],[data-settings-action]')){const action=button.dataset.action||button.dataset.settingsAction;if(actions[action])decorate(button,actions[action]);}
  for(const button of doc.querySelectorAll('[data-library]')){const name={history:'history',searches:'search',bookmarks:'bookmark',downloads:'download',captures:'folder'}[button.dataset.library];if(name)decorate(button,name);}
  for(const svg of doc.querySelectorAll('[data-library-heading=captures] svg'))replace(svg,'folder');
  for(const [id,name]of Object.entries(ids))decorate(doc.getElementById(id),name);
  const modes=doc.querySelector('#desk-modes-button>span');if(modes&&!modes.querySelector('svg[data-mingcute=up]'))modes.innerHTML=icons.svg('up');
  for(const [selector,name]of rules)for(const button of doc.querySelectorAll(selector))decorate(button,name);
  for(const node of doc.querySelectorAll('#settings-dialog .settings-icon[data-icon]')){const name=settings[node.dataset.icon],svg=node.querySelector('svg');if(name&&svg)replace(svg,name);}
  for(const [selector,name]of [['.update-details-info','info'],['.update-details-back','back']])for(const svg of doc.querySelectorAll(selector))replace(svg,name);
  for(const svg of doc.querySelectorAll('svg[data-fullscreen-icon]'))if(!svg.closest('.traffic-space'))replace(svg,svg.dataset.fullscreenIcon==='restore'?'restore':'expand');
  // This complete synchronous pass already covers its own SVG mutations.
  // Drain their echo; later external microtasks still receive a fresh pass.
  observer.takeRecords();
 }
 let queued=false;
 const observer=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;apply();});});
 // Clone completed pane glyphs instead of replacing legacy text after every
 // room render. The fullscreen helper also sets the state used by live sync.
 const paneTemplate=doc.getElementById('pane-template')?.content;
 if(paneTemplate){
  for(const button of paneTemplate.querySelectorAll('[data-pane-action=fullscreen]'))globalThis.MouseWindowIcons.renderFullscreen(button,false);
  for(const [selector,name]of rules)for(const button of paneTemplate.querySelectorAll(selector))decorate(button,name);
  for(const svg of paneTemplate.querySelectorAll('svg[data-fullscreen-icon]'))replace(svg,svg.dataset.fullscreenIcon==='restore'?'restore':'expand');
 }
 apply();observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-fullscreen-icon']});
 globalThis.MouseChromeIconsUI=Object.freeze({apply});
})();
