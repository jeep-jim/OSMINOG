'use strict';

// Passive installed-test readback of Electron's documented View stack. The
// renderer's overlay class alone cannot establish native paint/input order.
const rect=value=>value?{x:value.x,y:value.y,width:value.width,height:value.height}:null;
function readSettingsOverlay({app,win},children=win.contentView.children){
 const version=app?.getVersion?.();
 if(!(process.platform==='darwin'&&version==='6.0.47')&&!(['darwin','win32'].includes(process.platform)&&version==='6.0.56'))return null;
 const proof={schema:1,platform:process.platform,version};
 try{
  const root=win.contentView,shell=win.mouseShellView,contents=win.webContents,surfaceContents=shell?.webContents,frame=contents.mainFrame;
  Object.assign(proof,{windowId:win.id,windowDestroyed:win.isDestroyed(),windowVisible:win.isVisible(),shellWebContentsId:contents.id,
   surfaceWebContentsId:surfaceContents?.id??null,sameContents:surfaceContents===contents,
   contentsDestroyed:contents.isDestroyed(),surfaceDestroyed:surfaceContents?.isDestroyed()??true,
   rootVisible:root.getVisible(),shellVisible:shell?.getVisible()??false,
   contentBounds:rect(win.getContentBounds()),shellBounds:rect(shell?.getBounds()),
   frame:{processId:frame.processId,routingId:frame.routingId,frameToken:frame.frameToken,detached:frame.detached},
   childCount:children.length,shellIndex:children.indexOf(shell)});
 }catch(error){proof.readError=String(error?.message||error).slice(0,240);}
 return proof;
}
function settingsOverlayFront(proof,active){
 if(active!==true||!proof||proof.schema!==1||(!(proof.platform==='darwin'&&proof.version==='6.0.47')&&!(['darwin','win32'].includes(proof.platform)&&proof.version==='6.0.56'))||proof.readError)return false;
 if(proof.windowDestroyed!==false||proof.windowVisible!==true||proof.contentsDestroyed!==false||proof.surfaceDestroyed!==false||proof.sameContents!==true||proof.rootVisible!==true||proof.shellVisible!==true)return false;
 if(!Number.isSafeInteger(proof.windowId)||proof.windowId<1||!Number.isSafeInteger(proof.shellWebContentsId)||proof.shellWebContentsId<1||proof.surfaceWebContentsId!==proof.shellWebContentsId)return false;
 if(!Number.isSafeInteger(proof.childCount)||proof.childCount<1||proof.shellIndex!==proof.childCount-1)return false;
 const frame=proof.frame;if(!frame||frame.detached!==false||!Number.isSafeInteger(frame.processId)||frame.processId<1||!Number.isSafeInteger(frame.routingId)||frame.routingId<0||typeof frame.frameToken!=='string'||!frame.frameToken)return false;
 const content=proof.contentBounds,shell=proof.shellBounds;
 if(!content||!shell||!['x','y','width','height'].every(key=>Number.isFinite(content[key])&&Number.isFinite(shell[key])))return false;
 return content.width>0&&content.height>0&&shell.x===0&&shell.y===0&&shell.width===content.width&&shell.height===content.height;
}
module.exports={readSettingsOverlay,settingsOverlayFront};
