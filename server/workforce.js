const {randomUUID}=require('node:crypto');
const schema=[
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
  const me=a.userId, branch=a.profile?.branch_id, owner=a.isOwner;
  check(me && a.profile?.status==='active' && (owner || (branch && a.roleId)));
  const manager=owner || a.roleId==='branch_mgr';
  const today=day(now), stamp=now.toISOString();
  const scope=owner?'1=1':manager?'branch=?':'branch=? AND person=?';
  const args=owner?[]:manager?[branch]:[branch,me];
  const people=await q("SELECT auth_user_id AS id, full_name AS name, branch_id AS branch FROM user_profiles WHERE status='active' AND auth_user_id IS NOT NULL AND branch_id IS NOT NULL AND role_id IS NOT NULL"+(owner?'':manager?' AND branch_id=?':' AND branch_id=? AND auth_user_id=?'),args);
  const target=id=>{
    const p=people.find(x=>x.id===id);
    check(p && (manager || id===me));
    return p;
  };
  const action=b.action;
  if(action==='list'){
    const month=b.month||today.slice(0,7);
    check(valid(month+'-01'),'Invalid month');
    const work=await q('SELECT * FROM staff_work WHERE '+scope+' ORDER BY created DESC LIMIT 200',args);
    const punches=await q('SELECT id,person,workday,direction,punched,source FROM staff_punch WHERE '+scope+' AND workday LIKE ? ORDER BY punched DESC',[...args,month+'%']);
    return {people,work,punches,manager,me,today,device:manager && !!env.K40_BRANCH && (owner||branch===env.K40_BRANCH)};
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
    let p,time=now,photo=null;
    if(action==='k40'){
      check(manager && env.K40_BRANCH && /^\d{1,12}$/.test(b.pin));
      const mapping=JSON.parse(env.K40_USERS||'{}');
      p=target(mapping[b.pin]);
      check(p.branch===env.K40_BRANCH && p.id!==me);
      check(/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(b.local)&&valid(b.local.slice(0,10)),'Invalid device time');
      time=new Date(b.local+'+05:45');
      check(time<=now,'Future punch');
    }else{
      p=target(me);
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
    await q('INSERT INTO staff_punch (id,branch,person,workday,direction,punched,source,actor,recorded,photo) VALUES (?,?,?,?,?,?,?,?,?,?)',[randomUUID(),p.branch,p.id,date,b.direction,iso,action==='k40'?'manual K40':'mobile',me,stamp,photo]);
  }else check(false,'Unknown action');
  return {ok:true};
}
function mount(app,authenticate,active,query){
  let ready;
  async function init(){
    for(const sql of schema) await query(sql);
    const purge=()=>query('UPDATE staff_punch SET photo=NULL WHERE photo IS NOT NULL AND recorded<?',[new Date(Date.now()-7*86400000).toISOString()]);
    await purge();
    setInterval(()=>purge().catch(()=>console.error('Attendance photo cleanup failed')),3600000).unref();
  }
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
module.exports={mount,handle,schema};
