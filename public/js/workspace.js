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
export function desk(title,subtitle,area){
 const header=document.querySelector('#workspace');
 header.innerHTML='<div class="mast"><div><a href="/" class="ag-logo">Alfa Green</a><nav aria-label="Workspaces"></nav><span class="clock"></span></div></div><div class="intro"><div><small class="overline">EV SHOWROOM / '+area+'</small><h1></h1><p></p></div></div>';
 header.querySelector('h1').textContent=title;
 header.querySelector('p').textContent=subtitle;
 header.querySelector('.clock').textContent=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'Asia/Kathmandu'}).format(new Date());
 const nav=header.querySelector('nav');
 for(const [href,label] of [['/','Showroom'],['/staff.html','Staff'],['/finance.html','Finance'],['/dealers.html','Dealers']]){
  if(area==='DEALER'&& !['/','/dealers.html'].includes(href))continue;
  const a=document.createElement('a');
  a.href=href;a.textContent=label;
  if(location.pathname===href){a.href=location.href;a.setAttribute('aria-current','page')}
  nav.append(a);
 }
 const logout=document.querySelector('#logout');
 if(logout)nav.append(logout);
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
