const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');
const {autoUpdater}=require('electron-updater');
const path=require('node:path');
const fs=require('node:fs');
const config=path.join(app.getPath('userData'),'config.json');
const hosted='https://alfa.jagannathconstructionnepal.com';
function server(){
  try{
    const url=new URL(JSON.parse(fs.readFileSync(config,'utf8')).serverUrl);
    if(url.protocol==='https:' && !url.username && !url.password)return url.origin;
  }catch{}
  return hosted;
}
let win;
function start(){
  const dev=!app.isPackaged,origin=server();
  win=new BrowserWindow({width:1280,height:800,icon:path.join(__dirname,"../build/icon.png"),webPreferences:{
    ...(dev?{preload:path.join(__dirname,'preload.js')}:{}),
    sandbox:true,contextIsolation:true,nodeIntegration:false
  }});
  const wc=win.webContents;
  if(dev){
    win.loadURL('http://localhost:5173');
    return;
  }
  function guard(e,url){
    if(new URL(url).origin!==origin)e.preventDefault();
  }
  wc.on('will-navigate',guard);
  wc.on('will-redirect',guard);
  wc.setWindowOpenHandler(({url})=>{
    if(url==='about:blank')return {action:'allow',overrideBrowserWindowOptions:{webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}}};
    if(new URL(url).origin===origin)shell.openExternal(url);
    return {action:'deny'};
  });
  wc.session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  const go=route=>win.loadURL(origin+route).catch(()=>dialog.showErrorBox('Alfa Green','Unable to load the ERP. Check connectivity and use View → Reload.'));
  const pages=[['Showroom','/'],['People & staff','/employees'],['Vehicle stock','/stock'],['Sales','/sales'],['Registration (RC)','/rc'],['Service center','/service'],['Spare parts','/spare-parts']];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Alfa Green',submenu:[...pages.map(([label,route])=>({label,click:()=>go(route)})),{role:'quit'}]},
    {role:'editMenu'},{role:'viewMenu'},{role:'windowMenu'},
    {label:'Check for updates',click:()=>autoUpdater.checkForUpdatesAndNotify().catch(()=>{})}
  ]));
  go('/');
  autoUpdater.checkForUpdatesAndNotify().catch(()=>{});
}
if(!app.isPackaged){
  ipcMain.on('get-server-url-sync',event=>{event.returnValue=server()});
  ipcMain.handle('get-server-url',()=>server());
  ipcMain.handle('set-server-url',(_,url)=>{
    if(new URL(url).protocol!=='https:')return false;
    fs.writeFileSync(config,JSON.stringify({serverUrl:url}));return true;
  });
}
app.whenReady().then(start);
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)start()});
