const {app,BrowserWindow,dialog}=require('electron');
app.whenReady().then(async()=>{const w=new BrowserWindow({width:1120,height:780});const en=false;const response=await dialog.showMessageBox(w,{type:'warning',title:'Mouse',buttons:en?['Cancel','Restore and restart']:['Отмена','Восстановить и перезапустить'],defaultId:0,cancelId:0,noLink:true,
   message:en?'Open the previous workspace for this Mouse ID?':'Открыть прежнюю рабочую область этого Mouse ID?',
   detail:en?'The current windows will close and Mouse will restart. Save unfinished text in websites first: unsent drafts may be lost. Your current and previous profiles, site sign-ins and saved-password files stay in their own folders.':'Текущие окна закроются, и Mouse перезапустится. Сначала сохраните незавершённый ввод на сайтах: неотправленные черновики могут быть потеряны. Текущая и прежняя области, входы на сайты и файлы сохранённых паролей останутся в своих каталогах.'});
app.quit();});
