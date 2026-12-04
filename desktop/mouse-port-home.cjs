'use strict';
// Port is a viewer for the existing consent-bound Home Share. It contains no
// phone-discovery, device-control, file-transfer or screen-capture authority.
const {FlashService}=require('./mouse-flash.cjs');
const {PaneFocus}=require('./mouse-pane-focus.cjs');
class HomePortService extends FlashService{
 constructor(options){super({...options,surface:'port',receivedFiles:false});}
 createHost({parentWindow,webPreferences}){
  if(parentWindow)throw Error('Порт открывается в отдельном окне.');
  const work=this.e.screen?.getPrimaryDisplay?.().workArea||{width:1280,height:900};
  return new this.e.BrowserWindow({title:this.getLocale()==='en'?'Port · Mouse Home':'Порт · Дом Mouse',width:Math.min(1280,work.width),height:Math.min(900,work.height),
   minWidth:640,minHeight:480,show:false,backgroundColor:'#10151e',autoHideMenuBar:true,fullscreenable:true,webPreferences});
 }
 configureHost(context){
  const win=context.window,focus=new PaneFocus({win,restore:()=>{}});context.viewerFocus=focus;
  const publish=()=>{if(this.live(context)&&!win.webContents.isDestroyed?.())win.webContents.send(this.channel+':viewer-state',this.viewerState(context));};
  // The ordinary macOS green button also enters fullscreen outside IPC.
  win.on('will-enter-full-screen',()=>{if(!focus.windowReturnState&&!focus.returnState)focus.windowReturnState=focus.windowFrame();});
  win.on('enter-full-screen',publish);win.on('leave-full-screen',publish);
  win.webContents.on('before-input-event',(event,input)=>{if(input.type==='keyDown'&&input.key==='Escape'&&(win.isFullScreen()||focus.windowReturnState)){event.preventDefault();focus.setWindowFullscreen(false);}});
 }
 viewerState(context=this.context){this.assertLive(context);return{fullscreen:context.window.isFullScreen()};}
 toggleViewerFullscreen(){const context=this.context;this.assertLive(context);context.viewerFocus.toggleWindowFullscreen();return this.viewerState(context);}
 async dispatch(context,action,payload){
  if(action==='viewer-state'){if(Object.keys(payload).length)throw Error('Invalid viewer state request');return this.viewerState(context);}
  if(action==='viewer-fullscreen'){
   if(Object.keys(payload).length!==1||typeof payload.enabled!=='boolean')throw Error('Invalid viewer fullscreen request');
   const focus=context.viewerFocus;
   if(!(payload.enabled&&focus.windowReturnState&&!context.window.isFullScreen()&&!focus.exitRequested))focus.setWindowFullscreen(payload.enabled);
   return this.viewerState(context);
  }
  return super.dispatch(context,action,payload);
 }
}
module.exports={HomePortService};
