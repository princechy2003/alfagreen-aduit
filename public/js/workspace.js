export function passwordToggle(scope=document){
 const field=scope.querySelector('input[type=password]');
 const button=scope.querySelector('.reveal');
 if(field&&button)button.onclick=()=>{
  const show=field.type==='password';
  field.type=show?'text':'password';
  button.textContent=show?'Hide':'Show';
  button.setAttribute('aria-label',button.textContent+' password');
 };
}
// Same access keys and rules as client/src/navigation.js canOpen().
export function canOpen(profile,access){
 const role=profile?.role?.name,roleId=profile?.role_id,owner=role==='Owner',admin=role==='Admin',branch=!!profile?.branch_id;
 switch(access){
 case 'all':return true;
 case 'head':return owner||admin||branch&&roleId==='branch_mgr';
 case 'owner':return owner;
 case 'admin':return owner||admin;
 case 'stock':return owner||((admin||branch)&&profile?.permissions?.includes('stock'));
 case 'people':return owner||admin||(branch&&(profile?.employee_id||roleId==='branch_mgr'&&profile?.permissions?.includes('employees')));
 case 'attendance':return owner||admin||branch&&(roleId==='branch_mgr'||!!profile?.employee_id);
 case 'finance':return owner||branch&&['branch_mgr','accountant'].includes(roleId);
 default:return false;
 }
}
const DESK_LINKS=[['/','Showroom','all'],['/finance.html','Finance','finance'],['/dealers.html','Dealers','owner']];
function deskAllowed(profile,key){
 if(key==='all')return true;
 if(!profile)return true;
 if(key==='finance')return canOpen(profile,'finance');
 if(key==='owner')return canOpen(profile,'owner');
 return false;
}
export function desk(title,subtitle,area){
 const header=document.querySelector('#workspace');
 header.innerHTML='<div class="mast"><div><a href="/" class="ag-logo">Alfa Green</a><nav aria-label="Workspaces"></nav><span class="clock"></span></div></div><div class="intro"><div><small class="overline">EV SHOWROOM / '+area+'</small><h1></h1><p></p></div></div><nav class="desk-dock" aria-label="Main navigation"></nav><div class="desk-sheet" hidden><button type="button" class="desk-sheet-backdrop" aria-label="Close menu"></button><div class="desk-sheet-panel" role="dialog" aria-modal="true" aria-label="More pages"><div class="desk-sheet-head"><strong>More</strong><button type="button" class="desk-sheet-close" aria-label="Close menu">Close</button></div><nav class="desk-sheet-links" aria-label="More pages"></nav></div></div>';
 header.querySelector('h1').textContent=title;
 header.querySelector('p').textContent=subtitle;
 header.querySelector('.clock').textContent=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'Asia/Kathmandu'}).format(new Date());
 document.body.classList.add('has-dock');
 const nav=header.querySelector('.mast nav');
 const dock=header.querySelector('.desk-dock');
 const sheet=header.querySelector('.desk-sheet');
 const sheetLinks=sheet.querySelector('.desk-sheet-links');
 const moreBtn=document.createElement('button');
 moreBtn.type='button';moreBtn.className='desk-dock-more';moreBtn.textContent='More';
 moreBtn.setAttribute('aria-controls','deskMoreSheet');moreBtn.setAttribute('aria-expanded','false');
 sheet.querySelector('.desk-sheet-panel').id='deskMoreSheet';
 const logout=document.querySelector('#logout');
 let lastFocus=null;
 function link(href,label){
  const a=document.createElement('a');
  a.href=href;a.textContent=label;
  if(location.pathname===href){a.href=location.href;a.setAttribute('aria-current','page')}
  return a;
 }
 function close(){
  sheet.hidden=true;
  moreBtn.setAttribute('aria-expanded','false');
  lastFocus?.focus();
 }
 moreBtn.onclick=()=>{sheet.hidden=false;moreBtn.setAttribute('aria-expanded','true');lastFocus=moreBtn;sheet.querySelector('.desk-sheet-close').focus()};
 sheet.querySelector('.desk-sheet-close').onclick=close;
 sheet.querySelector('.desk-sheet-backdrop').onclick=close;
 function render(profile){
  const links=DESK_LINKS.filter(([href,_,key])=>(area!=='DEALER'||['/','/dealers.html'].includes(href))&&deskAllowed(profile,key));
  nav.replaceChildren();dock.replaceChildren();sheetLinks.replaceChildren();
  links.forEach(([href,label],index)=>{
   nav.append(link(href,label));
   const b=link(href,label);
   if(index<3)dock.append(b);else sheetLinks.append(b);
  });
  dock.append(moreBtn);
  if(logout&&!logout.hidden){
   nav.append(logout);
   const out=document.createElement('button');
   out.type='button';out.className='desk-sheet-logout';out.textContent=logout.textContent||'Sign out';
   out.onclick=()=>{close();logout.click()};
   sheetLinks.append(out);
  }
 }
 render(null);
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!sheet.hidden){event.preventDefault();close()}});
 if(area!=='DEALER'){
  const token=localStorage.getItem('ag_access_token');
  if(token)fetch('/api/auth/me',{headers:{Authorization:'Bearer '+token}}).then(r=>r.ok?r.json():null).then(data=>{if(data?.profile)render(data.profile)}).catch(()=>{});
 }
}
export function tabs(el,items,key){
 const bar=document.createElement('nav');
 bar.className='views';bar.setAttribute('aria-label','Page sections');
 el.before(bar);
 const groups=items.map(([title,selector])=>[title,[...document.querySelectorAll(selector)]])
   .filter(([_,nodes])=>nodes.some(n=>!n.hidden));
 for(const table of document.querySelectorAll('.desk table')){
   const labels=Array.from(table.tHead.rows[0].cells,c=>c.textContent);
   for(const row of table.tBodies[0].rows){
     for(const td of row.cells)if(td.colSpan===1){
       td.dataset.column=labels[td.cellIndex];
       if(!td.textContent.trim())td.classList.add('blank');
     }
   }
   if(['Action','Actions','Review','Decision'].includes(labels.at(-1)))table.classList.add('has-actions');
 }
 const choose=index=>{
  groups.forEach(([_,nodes],i)=>{
    nodes.forEach(n=>n.classList.toggle('off-view',index!==i));
    bar.children[i].setAttribute('aria-pressed',String(i===index));
  });
  sessionStorage.setItem(key,groups[index][0]);
  bar.dataset.current=groups[index][0];
  bar.parentElement.dataset.view=groups[index][0];
 };
 for(const [i,[title]] of groups.entries()){
  const button=document.createElement('button');
  button.type='button';button.textContent=title;
  button.onclick=()=>{
    choose(i);
    button.scrollIntoView({block:'nearest',inline:'nearest'});
    if(key==='staffView'&&title!=='Attendance')document.getElementById('stop')?.click();
  };
  bar.append(button);
 }
 if(groups.length)choose(Math.max(0,groups.findIndex(([title])=>title===sessionStorage.getItem(key))));
 return bar;
}
export function filterTable(container,label){
 const tbody=container.querySelector('tbody');
 if(!tbody||tbody.querySelector('td[colspan]'))return;
 const box=document.createElement('input');
 box.type='search';box.placeholder=label;box.setAttribute('aria-label',label);
 const count=document.createElement('small');
 count.setAttribute('role','status');
 const row=document.createElement('div');row.className='searchrow';
 row.append(box,count);
 const wrapper=container.querySelector('.scroll');
 wrapper.before(row);
 box.oninput=()=>{
   let n=0;
   for(const tr of tbody.rows){
    tr.hidden=!tr.textContent.toLowerCase().includes(box.value.trim().toLowerCase());
    if(!tr.hidden)n++;
   }
   count.textContent=n+' of '+tbody.rows.length;
 };
 box.oninput();
}
if(document.querySelector('#authForm')){
 passwordToggle();
 const requested=new URLSearchParams(location.search).get('desk');
 if(['staff','finance'].includes(requested)){
   document.querySelector('.ag-sign .overline').textContent=requested+' desk';
   document.querySelector('.ag-sign h2+p').textContent='Sign in with your showroom account to continue.';
 }
 document.querySelectorAll('.nav-item').forEach(n=>{
   n.setAttribute('role','button');n.tabIndex=0;
   n.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();n.click()}};
 });
 document.querySelectorAll('[data-open-panel]').forEach(el=>el.onclick=()=>{
   document.querySelector('.nav-item[data-panel="'+el.dataset.openPanel+'"]')?.click();
 });
 const sidebar=document.querySelector('#sidebar'),menu=document.querySelector('#mobileMenuBtn');
 const narrow=matchMedia('(max-width:959px)');
 function syncMenu(){
   const open=sidebar.classList.contains('open');
   sidebar.inert=narrow.matches&&!open;
   menu.setAttribute('aria-expanded',String(open));
   if(open)sidebar.querySelector('.nav-item.active')?.focus();
 }
 new MutationObserver(syncMenu).observe(sidebar,{attributes:true,attributeFilter:['class']});
 narrow.addEventListener('change',syncMenu);
 syncMenu();
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&sidebar.classList.contains('open')){
    document.querySelector('#sidebarOverlay').click();
    menu.focus();
  }
 });
 document.querySelector('#notifBellMobile')?.setAttribute('aria-label','Notifications');
 document.querySelector('#mobileThemeToggle')?.setAttribute('aria-label','Change theme');
}
