const {randomUUID}=require('node:crypto');
const {createPublicKey,verify,createHash}=require('node:crypto');
const attendance=require('./k40-attendance');
const schema=[...attendance.schema,
  'CREATE TABLE IF NOT EXISTS k40_event (branch VARCHAR(128),serial VARCHAR(64),pin VARCHAR(12),local_at CHAR(19),flag INT,received VARCHAR(24),PRIMARY KEY(branch,serial,local_at,pin,flag))',
  'CREATE TABLE IF NOT EXISTS k40_sync (branch VARCHAR(128),serial VARCHAR(64),seen VARCHAR(24),PRIMARY KEY(branch,serial))',
  'CREATE TABLE IF NOT EXISTS staff_camera (slot INT PRIMARY KEY, key64 VARCHAR(200), label VARCHAR(80), actor VARCHAR(128), changed VARCHAR(24))',
  'CREATE TABLE IF NOT EXISTS staff_leave (id VARCHAR(36) PRIMARY KEY, branch VARCHAR(128), person VARCHAR(128), first_day CHAR(10), last_day CHAR(10), reason TEXT, state VARCHAR(16), reviewer VARCHAR(128), feedback TEXT, created VARCHAR(24), changed VARCHAR(24))',
  'CREATE TABLE IF NOT EXISTS staff_plan (person VARCHAR(128) PRIMARY KEY, branch VARCHAR(128), supervisor VARCHAR(128), department VARCHAR(100), start_at CHAR(5), end_at CHAR(5), weekdays VARCHAR(7), actor VARCHAR(128), changed VARCHAR(24))',
  'CREATE TABLE IF NOT EXISTS staff_work (id VARCHAR(36) PRIMARY KEY, branch VARCHAR(128), person VARCHAR(128), creator VARCHAR(128), kind VARCHAR(16), description TEXT, due CHAR(10), state VARCHAR(16), evidence TEXT, reviewer VARCHAR(128), feedback TEXT, created VARCHAR(24), changed VARCHAR(24))',
  'CREATE TABLE IF NOT EXISTS staff_punch (id VARCHAR(36) PRIMARY KEY, branch VARCHAR(128), person VARCHAR(128), workday CHAR(10), direction VARCHAR(3), punched VARCHAR(24), source VARCHAR(16), actor VARCHAR(128), recorded VARCHAR(24), photo MEDIUMTEXT, UNIQUE(person,workday,direction))'
];
function check(ok,message='Access denied'){
  if(!ok) throw Object.assign(new Error(message),{safe:true});
}
function day(date){
  return new Date(date.getTime()+345*60000).toISOString().slice(0,10);
}
function valid(s){
  return typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
}
function note(s){
  check(typeof s==='string' && s.trim() && s.length<=2000,'Enter 1–2000 characters');
  return s.trim();
}
async function handle(q,a,b,env=process.env,now=new Date()){
  if(['att_report','att_map','att_rules'].includes(b.action))return attendance.handle(q,a,b,env,now);
  const me=a.userId, branch=a.profile?.branch_id, owner=a.isOwner;
  const admin=a.roleName==='Admin', controls=owner||admin;
  const enabled=env.STAFF_CAMERA==='1';
  check(me && a.profile?.status==='active' && (controls || (branch && a.roleId)));
  const manager=owner || a.roleId==='branch_mgr';
  const today=day(now), stamp=now.toISOString();
  const scope=admin&&!branch?'1=0':owner?'1=1':manager?'branch=?':'branch=? AND person=?';
  const args=admin&&!branch?[]:owner?[]:manager?[branch]:[branch,me];
  const people=await q("SELECT auth_user_id AS id, full_name AS name, role_id AS role, branch_id AS branch FROM user_profiles WHERE status='active' AND auth_user_id IS NOT NULL AND branch_id IS NOT NULL AND role_id IS NOT NULL"+(admin&&!branch?' AND 1=0':owner?'':manager?' AND branch_id=?':' AND branch_id=? AND auth_user_id=?'),args);
  const target=id=>{
    const p=people.find(x=>x.id===id);
    check(p && (manager || id===me));
    return p;
  };
  const action=b.action;
  if(action==='enroll'||action==='revoke'){
    check(controls);
    if(action==='revoke'){
      await q('DELETE FROM staff_camera WHERE slot=1',[]);
      return {ok:true};
    }
    check(typeof b.key==='string' && b.key.length<200);
    let key;
    try { key=createPublicKey({key:Buffer.from(b.key,'base64'),format:'der',type:'spki'}); } catch {}
    check(key?.asymmetricKeyDetails?.namedCurve==='prime256v1','Invalid camera key');
    check(note(b.label).length<=80);
    await q('REPLACE INTO staff_camera (slot,key64,label,actor,changed) VALUES (1,?,?,?,?)',[b.key,b.label.trim(),me,stamp]);
    return {ok:true};
  }
  if(action==='plan'){
    check(manager);
    const p=target(b.person);
    check(p.id!==me);
    if(b.supervisor){
      const boss=target(b.supervisor);
      check(boss.branch===p.branch && boss.id!==p.id && boss.role==='branch_mgr','Select a manager in the same branch');
    }
    const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
    check(clock.test(b.start)&&clock.test(b.end)&&b.start<b.end&&/^[0-6]{1,7}$/.test(b.days),'Select working days and a daytime shift');
    check(note(b.department).length<=100);
    await q('REPLACE INTO staff_plan (person,branch,supervisor,department,start_at,end_at,weekdays,actor,changed) VALUES (?,?,?,?,?,?,?,?,?)',[p.id,p.branch,b.supervisor||null,b.department,b.start,b.end,b.days,me,stamp]);
    return {ok:true};
  }
  if(action==='leave'){
    target(me);
    check(valid(b.first)&&valid(b.last)&&b.first>=today&&b.first<=b.last,'Check leave dates');
    const rows=await q("SELECT id FROM staff_leave WHERE person=? AND state!='declined' AND first_day<=? AND last_day>=?",[me,b.last,b.first]);
    check(!rows.length,'Overlapping leave');
    await q('INSERT INTO staff_leave (id,branch,person,first_day,last_day,reason,state,created,changed) VALUES (?,?,?,?,?,?,?,?,?)',[randomUUID(),branch,me,b.first,b.last,note(b.text),'pending',stamp,stamp]);
    return {ok:true};
  }
  if(action==='grant'||action==='decline'){
    check(manager);
    const r=await q("UPDATE staff_leave SET state=?,reviewer=?,feedback=?,changed=? WHERE id=? AND person<>? AND state='pending' AND "+scope,[action==='grant'?'approved':'declined',me,note(b.text),stamp,b.id,me,...args]);
    check(r.affectedRows===1);
    return {ok:true};
  }
  if(action==='list'){
    const month=b.month||today.slice(0,7);
    check(valid(month+'-01'),'Invalid month');
    const work=await q('SELECT * FROM staff_work WHERE '+scope+ " AND (due LIKE ? OR state<>'approved') ORDER BY created DESC",[...args,month+'%']);
    const punches=await q('SELECT id,person,workday,direction,punched,source FROM staff_punch WHERE '+scope+' AND workday LIKE ? ORDER BY punched DESC',[...args,month+'%']);
    const plans=await q('SELECT * FROM staff_plan WHERE '+scope,args);
    for(const plan of plans){
      if(!plan.supervisor)continue;
      const supervisor=people.find(person=>person.id===plan.supervisor && person.branch===plan.branch);
      if(supervisor)plan.boss_name=supervisor.name;
      else if(!manager){
        const [row]=await q("SELECT full_name FROM user_profiles WHERE auth_user_id=? AND branch_id=? AND status='active' AND role_id='branch_mgr'",[plan.supervisor,plan.branch]);
        plan.boss_name=row?.full_name;
      }
    }
    const leaves=await q("SELECT * FROM staff_leave WHERE "+scope+" AND (state='pending' OR (first_day<=? AND last_day>=?)) ORDER BY created DESC",[...args,month+'-31',month+'-01']);
    const [camera]=await q('SELECT key64,label,changed FROM staff_camera WHERE slot=1',[]);
    let feed;
    if(manager&&env.K40_BRANCH&&env.K40_SERIAL&&(owner||branch===env.K40_BRANCH)){
      const keys=[env.K40_BRANCH,env.K40_SERIAL];
      const [sync]=await q('SELECT seen FROM k40_sync WHERE branch=? AND serial=?',keys);
      const events=await q('SELECT pin,local_at,flag FROM k40_event WHERE branch=? AND serial=? AND local_at LIKE ? ORDER BY local_at DESC',[...keys,month+'%']);
      const mapping=JSON.parse(env.K40_USERS||'{}');
      feed={seen:sync?.seen,events:events.map(e=>({...e,person:people.find(p=>p.id===mapping[e.pin]&&p.branch===keys[0])?.id}))};
    }
    return {feed,plans,leaves,enabled,controls,camera,stamp,people,work,punches,manager,me,today,device:manager && !!env.K40_BRANCH && (owner||branch===env.K40_BRANCH)};
  }
  if(action==='photo'){
    const [row]=await q('SELECT photo FROM staff_punch WHERE '+scope+' AND id=? AND recorded>=?',[...args,b.id,new Date(now-7*86400000).toISOString()]);
    check(row?.photo,'Photo unavailable');
    return row;
  }
  if(action==='assign'||action==='report'){
    const task=action==='assign';
    check(!task||manager);
    const p=target(task?b.person:me);
    check(!task || p.id!==me);
    check(!task || (valid(b.due)&&b.due>=today),'Invalid deadline');
    await q('INSERT INTO staff_work (id,branch,person,creator,kind,description,due,state,created,changed) VALUES (?,?,?,?,?,?,?,?,?,?)',[randomUUID(),p.branch,p.id,me,action,note(b.text),task?b.due:today,task?'open':'submitted',stamp,stamp]);
  }else if(['submit','approve','return'].includes(action)){
    const [w]=await q('SELECT * FROM staff_work WHERE '+scope+' AND id=?',[...args,b.id]);
    check(w);
    const submit=action==='submit';
    check(submit?w.person===me && ['open','returned'].includes(w.state):manager && w.person!==me && w.state==='submitted');
    const state=submit?'submitted':action==='approve'?'approved':'returned';
    const result=await q('UPDATE staff_work SET state=?,changed=?,'+(submit?'evidence=?':'feedback=?,reviewer=?')+' WHERE id=? AND state=?',[state,stamp,...(submit?[note(b.text)]:[note(b.text),me]),w.id,w.state]);
    check(result.affectedRows===1,'Refresh and try again');
  }else if(action==='mobile'||action==='k40'){
    let enrolled,p,time=now,photo=null;
    if(action==='k40'){
      check(manager && env.K40_BRANCH && /^\d{1,12}$/.test(b.pin));
      const mapping=JSON.parse(env.K40_USERS||'{}');
      p=target(mapping[b.pin]);
      check(p.branch===env.K40_BRANCH && p.id!==me);
      check(/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(b.local)&&valid(b.local.slice(0,10)),'Invalid device time');
      time=new Date(b.local+'+05:45');
      check(time<=now,'Future punch');
    }else{
      check(enabled,'Camera attendance is paused');
      p=target(me);
      const [camera]=await q('SELECT key64 FROM staff_camera WHERE slot=1',[]);
      check(camera && typeof b.photo==='string' && typeof b.signature==='string' && typeof b.stamp==='string' && Math.abs(now-Date.parse(b.stamp))<60000,'Use the assigned device');
      const payload=JSON.stringify([me,b.direction,b.stamp,createHash('sha256').update(b.photo).digest('hex')]);
      check(verify('sha256',Buffer.from(payload),{key:Buffer.from(camera.key64,'base64'),format:'der',type:'spki',dsaEncoding:'ieee-p1363'},Buffer.from(b.signature,'base64')),'Use the assigned device');
      enrolled=camera.key64;
      photo=b.photo;
      check(typeof photo==='string' && photo.length<200000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo),'Capture a smaller photo');
      const bytes=Buffer.from(photo.split(',')[1],'base64');
      check(bytes.length>500 && bytes.readUInt16BE()===65496 && bytes.readUInt16BE(bytes.length-2)===65497,'JPEG required');
    }
    const date=day(time), iso=time.toISOString();
    check(['in','out'].includes(b.direction));
    if(b.direction==='out'){
      const [entry]=await q("SELECT punched FROM staff_punch WHERE person=? AND branch=? AND workday=? AND direction='in'",[p.id,p.branch,date]);
      check(entry && entry.punched<iso,'Earlier check-in required');
    }
    const values=[randomUUID(),p.branch,p.id,date,b.direction,iso,action==='k40'?'manual K40':'mobile',me,stamp,photo];
    const insert='INSERT INTO staff_punch (id,branch,person,workday,direction,punched,source,actor,recorded,photo) ';
    const result=await q(insert+(enrolled?'SELECT ?,?,?,?,?,?,?,?,?,? FROM staff_camera WHERE slot=1 AND key64=?':'VALUES (?,?,?,?,?,?,?,?,?,?)'),enrolled?[...values,enrolled]:values);
    check(result.affectedRows===1,'Device assignment changed');
  }else check(false,'Unknown action');
  return {ok:true};
}

async function receive(q,env,auth,body,now=new Date()){
  const token=env.K40_TOKEN;
  const branch=env.K40_BRANCH, serial=env.K40_SERIAL;
  if(!branch||!serial||!token||!/^[a-f0-9]{64}$/.test(token))return 503;
  const expected=Buffer.from('Bearer '+token);
  const actual=Buffer.from(auth||'');
  if(actual.length!==expected.length||!require('node:crypto').timingSafeEqual(actual,expected))return 401;
  if(body?.serial!==serial||!Array.isArray(body.events)||body.events.length>100)return 400;
  const rows=[];
  for(const e of body.events){
    if(typeof e?.pin!=='string'||!/^\d{1,12}$/.test(e.pin)||typeof e.local!=='string'||
       !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(e.local)||
       !valid(e.local.slice(0,10))||Date.parse(e.local+'+05:45')>now.getTime()||
       !Number.isInteger(e.flag)||e.flag< -1||e.flag>255)return 400;
    rows.push(branch,serial,e.pin,e.local,e.flag,now.toISOString());
  }
  if(rows.length)await q('INSERT INTO k40_event (branch,serial,pin,local_at,flag,received) VALUES '+
    body.events.map(()=>'(?,?,?,?,?,?)').join(',')+' ON DUPLICATE KEY UPDATE received=received',rows);
  await q('INSERT INTO k40_sync (branch,serial,seen) VALUES (?,?,?) ON DUPLICATE KEY UPDATE seen=VALUES(seen)',[branch,serial,now.toISOString()]);
  return 200;
}
function mount(app,authenticate,active,query){
  let ready;
  async function init(){
    for(const sql of schema) await query(sql);
    const purge=()=>query('UPDATE staff_punch SET photo=NULL WHERE photo IS NOT NULL AND recorded<?',[new Date(Date.now()-7*86400000).toISOString()]);
    await purge();
    setInterval(()=>purge().catch(()=>console.error('Attendance photo cleanup failed')),3600000).unref();
  }
  app.post('/api/k40/sync',async(req,res)=>{
    try{
      const exec=async(sql,args)=>{
        await (ready ||= init().catch(e=>{ready=null;throw e}));
        return query(sql,args);
      };
      const status=await receive(exec,process.env,req.headers.authorization,req.body);
      res.status(status).json({accepted:status===200?req.body.events.length:null});
    }catch{res.status(503).json({error:'Sync unavailable'})}
  });
  app.post('/api/workforce',authenticate,active,async(req,res)=>{
    res.set('Cache-Control','no-store');
    try{
      await (ready ||= init().catch(e=>{ready=null;throw e}));
      res.json(await handle(query,req.access,req.body));
    }catch(e){
      const duplicate=e.code==='ER_DUP_ENTRY';
      if(!duplicate&&!e.safe) console.error('Workforce error',e.code);
      res.status(duplicate?409:e.safe?400:500).json({error:duplicate?'Punch already exists':e.safe?e.message:'Workforce unavailable'});
    }
  });
}
module.exports={receive,mount,handle,schema};

