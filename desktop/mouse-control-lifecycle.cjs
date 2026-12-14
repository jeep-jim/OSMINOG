'use strict';

// Window geometry is not an account boundary. Native lock/suspend and actual
// document replacement are; notify the shell so no stale dashboard survives.
function installControlLifecycle({control,win,powerMonitor,app,entry}){
  const wc=win.webContents;
  function close(){
    control.close();
    if(!win.isDestroyed()&&!wc.isDestroyed()&&wc.getURL()===entry)
      wc.send('mouse:control-closed');
  }
  function navigating(_event,_url,inPlace,mainFrame){if(mainFrame&&!inPlace)close();}
  function dispose(){
    close();
    for(const event of ['suspend','lock-screen'])powerMonitor.removeListener(event,close);
    wc.removeListener('did-start-navigation',navigating);
    wc.removeListener('render-process-gone',close);
    app.removeListener('will-quit',close);
  }
  for(const event of ['suspend','lock-screen'])powerMonitor.on(event,close);
  wc.on('did-start-navigation',navigating);
  wc.on('render-process-gone',close);
  win.once('closed',dispose);
  app.once('will-quit',close);
  return {close};
}
module.exports={installControlLifecycle};
