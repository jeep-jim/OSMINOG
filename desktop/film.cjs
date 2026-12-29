const {spawn,execFileSync}=require('child_process'),http=require('http'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
module.exports=async({app,win,browser})=>{
const js=s=>win.webContents.executeJavaScript(s,true),x=(...args)=>execFileSync('xdotool',args)
let proc
try{
win.setBounds({x:0,y:0,width:1440,height:900});win.show();win.focus()
await sleep(2200)
console.log('ready',await js('document.documentElement.dataset.mouseReady+" "+document.documentElement.dataset.startFailure'))
const server=http.createServer((req,res)=>{const a=req.url==='/first';res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<title>Предложение '+(a?'А':'Б')+'</title><style>body{background:'+(a?'#f3f1eb':'#e4ecfb')+';font:20px Arial;color:#1e2639;padding:6%}h1{font-size:48px;margin:60px 0 10px}p{border-top:1px solid #999;padding-top:20px}</style>Коммерческое предложение '+(a?'А':'Б')+'<h1>'+(a?'48 000':'49 500')+' ₽</h1>Печать каталога · 500 шт.<p>Срок　 5 дней</p><p>Доставка　 '+(a?'3 000 ₽':'включена')+'</p>')})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
let ids=[]
for(let path of ['first','second'])ids.push((await browser.command('open',{url:'http://127.0.0.1:'+server.address().port+'/'+path})).id)
await js('(()=>{const t=MouseTest,m=t.model;m.aiOpen=false;m.libraryOpen=false;m.tree={id:"p1"};m.slots={p1:'+JSON.stringify(ids[0])+'};m.active="p1";t.renderTree();t.applySide();t.requestLayout()})()')
await sleep(500)
await js('MouseTest.changeLayout(2);void 0');await sleep(1200)
console.log('layout',await js('JSON.stringify(MouseTest.model.tree)'))
await js('(()=>{let t=MouseTest;Object.keys(t.model.slots).forEach((k,i)=>t.model.slots[k]='+JSON.stringify(ids)+'[i]);t.renderTree();t.requestLayout()})()')
await sleep(1400)
console.log('widgets',await js('JSON.stringify([...document.querySelectorAll("button[id]")].filter(x=>x.offsetWidth).map(x=>x.id))'))
const start=Date.now(),mark=t=>console.log('SHOT',t,Date.now()-start)
proc=spawn('ffmpeg',['-loglevel','error','-f','x11grab','-video_size','1440x900','-framerate','20','-i',process.env.DISPLAY,'-an','-c:v','libx264','-threads','2','-crf','16','-preset','veryfast','-pix_fmt','yuv420p','tour.mp4'],{stdio:['pipe','inherit','inherit']})
async function click(sel){
let p=await js('(()=>{const e=document.querySelector('+JSON.stringify(sel)+');if(!e)return null;const b=e.getBoundingClientRect();return b.width?[b.x+b.width/2,b.y+b.height/2]:null})()')
mark(sel);if(!p){console.log('missing',sel);return}
let b=win.getContentBounds();x('mousemove',String(Math.round(b.x+p[0])),String(Math.round(b.y+p[1])));await sleep(450);x('click','1');await sleep(900)}
const esc=async()=>{x('key','Escape');await sleep(800)}
await sleep(2100)
await js('document.querySelector("#notebook-button")?.click()');await sleep(1100);console.log('SHOT',await js('JSON.stringify([...document.querySelectorAll("[class*=notebook]")].filter(x=>x.offsetWidth).slice(0,18).map(x=>x.className))'));await click('[data-note-command="new"]');await click('.notebook-editor')
for(let ch of 'Берём второй вариант, потому что'){win.webContents.insertText(ch);await sleep(72)}
await sleep(1300);await esc()
const previous=await js('MouseTest.model.desktopId');mark('next');await js('MouseTest.switchDesktop("",true);void 0');await sleep(2600)
await click('#settings-button');await sleep(1600);await esc()
mark('rooms');console.log(await js('JSON.stringify(Object.keys(MouseTest.model).filter(k=>/desk/i.test(k)))'))
mark('return');await js('MouseTest.switchDesktop('+JSON.stringify(previous)+');void 0');await sleep(1800)
await js('document.querySelector("#notebook-button")?.click()');await sleep(1100);console.log('SHOT',await js('JSON.stringify([...document.querySelectorAll("[class*=notebook]")].filter(x=>x.offsetWidth).slice(0,18).map(x=>x.className))'));await click('.notebook-editor');x('key','ctrl+End');for(let ch of ' доставка включена.'){win.webContents.insertText(ch);await sleep(80)}await sleep(1200);await esc()
await click('#layout-menu-button');await sleep(1400);await esc()
await js('MouseTest.desktopUI.open();void 0');await sleep(1700);await esc()
await click('#theme-button');await sleep(1200);await click('#theme-button')
await js('document.querySelector("#notebook-button")?.click()');await sleep(1100);console.log('SHOT',await js('JSON.stringify([...document.querySelectorAll("[class*=notebook]")].filter(x=>x.offsetWidth).slice(0,18).map(x=>x.className))'));await sleep(1200)
mark('end')
}catch(e){console.error(e.stack)}
finally{if(proc){proc.stdin.write('q');await sleep(2200)}process.exit(0)}
}