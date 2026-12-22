const fs=require('fs'),vm=require('vm'),assert=require('assert/strict')
for(const root of ['.']){
 const code=fs.readFileSync(root+'/desktop/mouse/browser.js','utf8')
 const fn=code.slice(code.indexOf(' let pinchPending'),code.indexOf(' N.onWindowPinch'))
 for(const url of ['https://www.figma.com/design/project','https://figma.com','https://FIGMA.com./board','https://example.com/figma.com','https://figma.com.example.org','https://figma.com@example.org']){
  for(const classic of [false,true])for(const native of [false,true]){
   let fired=0
   const scope={m:{classicTabId:classic?'a':'',slots:{p1:'a'}},htmlFullscreen:false,desktopUI:null,document:{querySelector:()=>null,elementFromPoint:()=>({closest:s=>s==='.pane'?{dataset:{pane:'p1'}}:null})},paneTabId:()=> 'a',tab:id=>({id,url}),URL,safe:()=>fired++}
   vm.runInNewContext(fn,scope)
   scope.applyWindowPinch({id:native?'a':null,delta:classic?-1:1})
   assert.equal(fired,Number(!['www.figma.com','figma.com','figma.com.'].includes(new URL(url).hostname)),url)
  }
 }
 console.log(root, '24 gesture cases passed')
}
