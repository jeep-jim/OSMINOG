'use strict';
// Temporary presentation state. Never changes persisted layout, tabs or cookies.
class PaneFocus {
 constructor({win,restore}){
  this.win=win;this.restore=restore;this.active=false;this.enteredFullscreen=false;this.returnState=null;this.windowReturnState=null;this.exitRequested=false;
  win.on('leave-full-screen',()=>this.finishNativeExit());
  win.on('enter-full-screen',()=>{if(this.exitRequested&&!win.isDestroyed())win.setFullScreen(false);});
  // A private-mode switch replaces the host page; focus must not outlive it.
  win.webContents?.on('did-start-navigation',(_event,_url,_inPlace,main)=>{if(main)this.leave();});
  const app=process.versions.electron?require('electron').app:null;
  const created=(_event,wc)=>wc.on('before-input-event',(event,input)=>{
   if(win.mouseHtmlFullscreen?.active)return;
   if(this.active&&input.type==='keyDown'&&input.key==='Escape'&&wc.getLastWebPreferences().additionalArguments?.includes('--mouse-private-page')&&wc.getOwnerBrowserWindow()===win){event.preventDefault();this.leave();}
  });
  app?.on('web-contents-created',created);win.on('closed',()=>{this.returnState=null;this.windowReturnState=null;this.exitRequested=false;app?.removeListener('web-contents-created',created);});
 }
 reset(){if(!this.active)return;this.active=false;this.enteredFullscreen=false;this.restore();}
 finishNativeExit(){
  const saved=this.returnState||this.windowReturnState;this.reset();this.exitRequested=false;if(!saved)return;
  // AppKit/Electron can restore an older frame for an untitled window. Apply
  // our own frame only after its native transition has finished, once.
  setImmediate(()=>{
   if(this.returnState!==saved&&this.windowReturnState!==saved)return;
   if(this.returnState===saved)this.returnState=null;if(this.windowReturnState===saved)this.windowReturnState=null;this.exitRequested=false;
   if(this.win.isDestroyed()||this.win.isFullScreen())return;
   if(this.win.isMaximized?.())this.win.unmaximize();
   this.win.setBounds(saved.bounds);if(saved.maximized)this.win.maximize();
  });
 }
 windowFrame(){const maximized=this.win.isMaximized?.()===true;return{bounds:{...(maximized?this.win.getNormalBounds():this.win.getBounds())},maximized};}
 toggleWindowFullscreen(){
  // Repeated native menu/green-button input while AppKit is returning the
  // frame is benign. Keep explicit state-changing calls guarded below.
  if(this.exitRequested||((this.returnState||this.windowReturnState)&&!this.win.isFullScreen()))return false;
  this.setWindowFullscreen(!this.win.isFullScreen());return true;
 }
 setWindowFullscreen(value){
  if(!value){if(this.returnState||this.windowReturnState)this.exitRequested=true;this.win.setFullScreen(false);return;}
  if(this.win.isFullScreen())return;
  if(this.returnState||this.windowReturnState)throw Error('Дождитесь завершения перехода из полного экрана');
  // A whole-window transition owns only its return frame. Pane focus can
  // still be entered and left inside that fullscreen window independently.
  this.windowReturnState=this.windowFrame();this.exitRequested=false;
  try{this.win.setFullScreen(true);}catch(error){this.windowReturnState=null;this.exitRequested=false;throw error;}
 }
 enter(){
  if(this.active)return;if(this.returnState||(this.windowReturnState&&(!this.win.isFullScreen()||this.exitRequested)))throw Error('Дождитесь завершения перехода из полного экрана');
  this.active=true;this.enteredFullscreen=!this.win.isFullScreen();
  if(this.enteredFullscreen){this.returnState=this.windowFrame();this.exitRequested=false;try{this.win.setFullScreen(true);}catch(error){this.returnState=null;this.reset();throw error;}}
 }
 leave(){const exit=this.active&&this.enteredFullscreen;this.reset();if(exit&&!this.win.isDestroyed()){this.exitRequested=true;this.win.setFullScreen(false);}}

}
module.exports={PaneFocus};
