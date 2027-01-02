'use strict';
// Derived attendance: original device events remain immutable. No payroll or staff_punch writes.
const schema=[
 'CREATE TABLE IF NOT EXISTS k40_employee_map (branch VARCHAR(128) NOT NULL, serial VARCHAR(64) NOT NULL, pin VARCHAR(12) NOT NULL, employee VARCHAR(128) NOT NULL, first_day CHAR(10) NOT NULL, actor VARCHAR(128) NOT NULL, changed VARCHAR(24) NOT NULL, PRIMARY KEY(branch,serial,pin), UNIQUE(branch,serial,employee))',
 'CREATE TABLE IF NOT EXISTS k40_rules (branch VARCHAR(128) NOT NULL, serial VARCHAR(64) NOT NULL, first_day CHAR(10) NOT NULL, start_at CHAR(5) NOT NULL, end_at CHAR(5) NOT NULL, grace INT NOT NULL, break_minutes INT NOT NULL, repeat_seconds INT NOT NULL, weekdays VARCHAR(7) NOT NULL, actor VARCHAR(128) NOT NULL, changed VARCHAR(24) NOT NULL, PRIMARY KEY(branch,serial,first_day))'
];
const fail=(ok,message='Attendance access denied')=>{if(!ok)throw Object.assign(new Error(message),{safe:true})};
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const time=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const numeric=(v,min,max)=>String(v).match(/^\d+$/)&&Number.isSafeInteger(Number(v))&&Number(v)>=min&&Number(v)<=max;
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
const dateToday=now=>new Date(now.getTime()+345*60000).toISOString().slice(0,10);
const seconds=s=>Date.parse(s+'+05:45')/1000;
function summarize(events,rules,active){
 const ordered=[...events].sort((a,b)=>a.local_at.localeCompare(b.local_at)||a.flag-b.flag);
 const kept=[];let repeat=0;
 for(const e of ordered){
  const last=kept.at(-1);
  if(last&&[0,1].includes(e.flag)&&last.flag===e.flag&&seconds(e.local_at)-seconds(last.local_at)<=(rules?.repeat_seconds??60)){repeat++;continue}
  kept.push(e);
 }
 const ins=kept.filter(e=>e.flag===0),outs=kept.filter(e=>e.flag===1);
 const inAt=ins[0]?.local_at||null,outAt=outs.at(-1)?.local_at||null;
 let status='complete';
 if(!active)status='inactive_employee';
 else if(kept.some(e=>![0,1].includes(e.flag)))status='unknown_flag';
 else if(ins.length>1||outs.length>1)status='multiple_punches';
 else if(!ins.length)status='missing_in';
 else if(!outs.length)status='missing_out';
 else if(seconds(outAt)<=seconds(inAt))status='invalid_sequence';
 const gross=status==='complete'?Math.floor((seconds(outAt)-seconds(inAt))/60):null;
 const planned=rules&&rules.weekdays.includes(String(new Date(ordered[0].local_at.slice(0,10)).getUTCDay()));
 const net=gross!==null&&rules&&gross>=rules.break_minutes?gross-rules.break_minutes:null;
 if(status==='complete'&&rules&&gross<rules.break_minutes)status='shorter_than_break';
 const late=(status==='complete'||status==='missing_out')&&planned&&ins.length===1?Math.max(0,minutes(inAt.slice(11,16))-minutes(rules.start_at)-rules.grace):null;
 return {in_at:inAt,out_at:outAt,status,punches:ordered.length,repeats:repeat,gross_minutes:status==='complete'?gross:null,net_minutes:status==='complete'?net:null,late_minutes:late,scheduled:!!planned,rule_from:rules?.first_day||null};
}
function period(b,today){
 const mode=b.mode||'month',value=b.value||today.slice(0,7);
 fail(['day','month','year'].includes(mode),'Invalid reporting period');
 const start=mode==='day'?value:mode==='month'?value+'-01':value+'-01-01';
 fail(day(start)&&start>= '2000-01-01'&&start<='2099-12-31','Invalid reporting date');
 const d=new Date(start);
 if(mode==='day')d.setUTCDate(d.getUTCDate()+1);
 else if(mode==='month')d.setUTCMonth(d.getUTCMonth()+1);
 else d.setUTCFullYear(d.getUTCFullYear()+1);
 return [start,d.toISOString().slice(0,10)];
}
function totals(rows){
 return rows.reduce((a,r)=>{a.days++;a.complete+=r.status==='complete'?1:0;a.review+=r.status!=='complete'?1:0;a.raw+=r.punches;a.repeats+=r.repeats;a.gross_minutes+=r.gross_minutes??0;a.net_minutes+=r.net_minutes??0;a.net_days+=r.net_minutes!==null?1:0;a.late_minutes+=r.late_minutes??0;a.late_days+=r.late_minutes!==null?1:0;return a},{days:0,complete:0,review:0,raw:0,repeats:0,gross_minutes:0,net_minutes:0,net_days:0,late_minutes:0,late_days:0});
}
async function handle(q,a,b,env,now){
 const branch=env.K40_BRANCH,serial=env.K40_SERIAL,me=a.userId,profile=a.profile;
 const controls=a.isOwner||a.roleName==='Admin';
 const manager=controls||a.roleId==='branch_mgr';
 fail(me&&profile?.status==='active'&&branch&&serial&&(controls||profile.branch_id===branch));
 fail(manager||profile.employee_id,'No linked employee profile');
 const keys=[branch,serial],today=dateToday(now),stamp=now.toISOString();
 const employees=await q('SELECT id,employee_code,full_name,status FROM employees WHERE branch_id=? AND deleted_at IS NULL'+(manager?'':' AND id=?'),manager?[branch]:[branch,profile.employee_id]);
 const mappings=await q('SELECT pin,employee,first_day FROM k40_employee_map WHERE branch=? AND serial=?',keys);
 const rules=await q('SELECT first_day,start_at,end_at,grace,break_minutes,repeat_seconds,weekdays FROM k40_rules WHERE branch=? AND serial=? ORDER BY first_day DESC',keys);
 if(b.action==='att_map'){
  fail(controls);
  fail(typeof b.pin==='string'&&/^\d{1,12}$/.test(b.pin)&&day(b.first)&&b.first<=today&&b.first>='2000-01-01','Enter a valid PIN and effective date');
  fail(employees.some(e=>e.id===b.employee),'Employee must belong to Itahari');
  const seen=await q('SELECT pin FROM k40_event WHERE branch=? AND serial=? AND pin=? LIMIT 1',[...keys,b.pin]);
  fail(seen.length||employees.some(e=>e.id===b.employee&&e.employee_code==='ITH-K40-'+b.pin.padStart(4,'0')),'PIN is not in the device feed or matching roster');
  fail(!mappings.some(m=>m.pin===b.pin||m.employee===b.employee),'PIN or employee already linked. Preserve history; contact admin for audited correction.');
  await q('INSERT INTO k40_employee_map (branch,serial,pin,employee,first_day,actor,changed) VALUES (?,?,?,?,?,?,?)',[...keys,b.pin,b.employee,b.first,me,stamp]);
  return {ok:true};
 }
 if(b.action==='att_rules'){
  fail(controls);
  fail(day(b.first)&&b.first>=today&&!rules.some(r=>r.first_day===b.first),'Choose today or a future unused effective date');
  fail(time(b.start)&&time(b.end)&&b.start<b.end&&numeric(b.grace,0,120)&&numeric(b.break,0,240)&&numeric(b.repeat,1,600)&&Number(b.break)<minutes(b.end)-minutes(b.start)&&typeof b.days==='string'&&/^[0-6]{1,7}$/.test(b.days)&&new Set(b.days).size===b.days.length,'Enter valid daytime shift, workdays, grace, break and duplicate window');
  await q('INSERT INTO k40_rules (branch,serial,first_day,start_at,end_at,grace,break_minutes,repeat_seconds,weekdays,actor,changed) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[...keys,b.first,b.start,b.end,Number(b.grace),Number(b.break),Number(b.repeat),b.days,me,stamp]);
  return {ok:true};
 }
 fail(b.action==='att_report','Unknown attendance action');
 const [from,to]=period(b,today);
 const ownMappings=mappings.filter(m=>employees.some(e=>e.id===m.employee));
 const [sync]=manager?await q('SELECT seen FROM k40_sync WHERE branch=? AND serial=?',keys):[];
 const elapsed=sync?.seen?Math.max(0,Math.floor((now-Date.parse(sync.seen))/1000)):null;
 const raw=manager||ownMappings.length?await q('SELECT pin,local_at,flag FROM k40_event WHERE branch=? AND serial=? AND local_at>=? AND local_at<?'+(manager?'':' AND pin IN ('+ownMappings.map(()=>'?').join(',')+')')+' ORDER BY local_at',[...keys,from,to,...(manager?[]:ownMappings.map(m=>m.pin))]):[];
 const groups=new Map(), unmapped=new Map();
 for(const e of raw){
  const date=e.local_at.slice(0,10),m=ownMappings.find(x=>x.pin===e.pin&&x.first_day<=date);
  if(!m){if(manager)unmapped.set(e.pin,(unmapped.get(e.pin)||0)+1);continue}
  const k=m.employee+'|'+date;
  if(!groups.has(k))groups.set(k,{employee:m.employee,pin:e.pin,date,events:[]});
  groups.get(k).events.push(e);
 }
 const rows=[...groups.values()].map(g=>{
  const e=employees.find(x=>x.id===g.employee),r=rules.find(x=>x.first_day<=g.date);
  return {employee:e.id,name:e.full_name,code:e.employee_code,pin:g.pin,date:g.date,...summarize(g.events,r,e.status==='active')};
 });
 const byEmployee=employees.filter(e=>rows.some(r=>r.employee===e.id)).map(e=>({employee:e.id,name:e.full_name,code:e.employee_code,...totals(rows.filter(r=>r.employee===e.id))}));
 const observed=controls?await q('SELECT DISTINCT pin FROM k40_event WHERE branch=? AND serial=?',keys):[];
 const pinOptions=controls?[...new Set([...observed.map(e=>e.pin),...employees.filter(e=>/^ITH-K40-\d+$/.test(e.employee_code||'')).map(e=>String(Number(e.employee_code.slice(8))))])].filter(pin=>!mappings.some(m=>m.pin===pin)).map(pin=>({pin,observed:observed.some(e=>e.pin===pin),suggested:employees.find(e=>e.employee_code==='ITH-K40-'+pin.padStart(4,'0'))?.id||null})):undefined;
 const byMonth=[...new Set(rows.map(r=>r.date.slice(0,7)))].map(month=>({month,...totals(rows.filter(r=>r.date.startsWith(month)))}));
 const rawPreview=manager?raw.slice(-100).reverse().map(e=>({...e,mapped:ownMappings.some(m=>m.pin===e.pin&&m.first_day<=e.local_at.slice(0,10))})):undefined;
 return {from,to,today,controls,manager,rows,byEmployee,byMonth,rawPreview,totals:totals(rows),unmapped:manager?[...unmapped].map(([pin,count])=>({pin,count})):undefined,employees:controls?employees:undefined,mappings:controls?mappings:undefined,pinOptions:controls?pinOptions:undefined,rules:controls?rules:undefined,heartbeat:manager?{seen:sync?.seen||null,age_seconds:elapsed,state:elapsed===null?'never':elapsed<=720?'online':'stale'}:undefined};
}
module.exports={schema,handle,summarize,period,totals};
