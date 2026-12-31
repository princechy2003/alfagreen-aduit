const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {handle,schema,summarize,period}=require('./k40-attendance');
const rule={first_day:'2026-12-31',start_at:'09:00',end_at:'17:00',grace:10,break_minutes:30,repeat_seconds:60,weekdays:'012345'};
const punch=(time,flag)=>({local_at:'2026-12-31T'+time,flag});
test('rapid same-direction repeats are excluded; valid hours and late grace calculated',()=>{
 const r=summarize([punch('09:15:00',0),punch('09:15:30',0),punch('17:15:00',1)],rule,true);
 assert.deepEqual([r.status,r.repeats,r.gross_minutes,r.net_minutes,r.late_minutes],['complete',1,480,450,5]);
});
test('missing, reversed, unknown and non-duplicate repeated punches never finalize',()=>{
 for(const [events,status] of [[[punch('17:00:00',1)],'missing_in'],[[punch('09:00:00',0)],'missing_out'],[[punch('09:00:00',1),punch('17:00:00',0)],'invalid_sequence'],[[punch('09:00:00',0),punch('10:00:00',0),punch('17:00:00',1)],'multiple_punches'],[[punch('09:00:00',0),punch('17:00:00',4)],'unknown_flag']]){
  const r=summarize(events,rule,true);assert.equal(r.status,status);assert.equal(r.net_minutes,null);assert.equal(r.gross_minutes,null);
 }
});
test('inactive employee and unknown rules never create inferred net hours',()=>{
 const events=[punch('09:00:00',0),punch('17:00:00',1)];
 assert.equal(summarize(events,rule,false).status,'inactive_employee');
 const r=summarize(events,null,true);assert.equal(r.gross_minutes,480);assert.equal(r.net_minutes,null);assert.equal(r.late_minutes,null);
});
test('Gregorian day month year bounds',()=>{
 assert.deepEqual(period({mode:'day',value:'2026-12-31'},''),['2026-12-31','2027-01-01']);
 assert.deepEqual(period({mode:'month',value:'2026-12'},''),['2026-12-01','2027-01-01']);
 assert.deepEqual(period({mode:'year',value:'2026'},''),['2026-01-01','2027-01-01']);
 assert.throws(()=>period({mode:'day',value:'2026-02-30'},''));
});
function fixture(){
 const db=new DatabaseSync(':memory:'); schema.forEach(s=>db.exec(s));
 db.exec("CREATE TABLE employees(id,employee_code,full_name,status,branch_id,deleted_at); INSERT INTO employees VALUES ('a','ITH-K40-0005','Sample A','active','A',NULL),('b','ITH-K40-0009','Sample B','inactive','A',NULL),('x','X','Other branch','active','B',NULL); CREATE TABLE k40_event(branch,serial,pin,local_at,flag); INSERT INTO k40_event VALUES ('A','S','5','2026-12-31T09:15:00',0),('A','S','5','2026-12-31T09:15:30',0),('A','S','5','2026-12-31T17:15:00',1),('A','S','9','2026-12-31T09:00:00',0),('B','S','5','2026-12-31T09:00:00',0); CREATE TABLE k40_sync(branch,serial,seen); INSERT INTO k40_sync VALUES ('A','S','2026-12-31T12:00:00.000Z')");
 const q=(sql,args)=>{const st=db.prepare(sql);return sql.startsWith('SELECT')?st.all(...args):{affectedRows:st.run(...args).changes}};
 const env={K40_BRANCH:'A',K40_SERIAL:'S'},now=new Date('2026-12-31T12:05:00Z');
 const users={owner:{isOwner:true,profile:{status:'active'}},admin:{roleName:'Admin',profile:{status:'active'}},manager:{roleId:'branch_mgr',profile:{status:'active',branch_id:'A'}},staff:{profile:{status:'active',branch_id:'A',employee_id:'a'}},other:{roleId:'branch_mgr',profile:{status:'active',branch_id:'B'}}};
 return (user,b)=>handle(q,{userId:user,...users[user]},b,env,now);
}
test('mapping scoped, roster candidate, rules effective, daily and annual report, heartbeat',async()=>{
 const call=fixture(),report={action:'att_report',mode:'month',value:'2026-12'};
 const pre=await call('owner',report);assert.equal(pre.unmapped.length,2);assert.equal(pre.pinOptions.find(p=>p.pin==='5').suggested,'a');assert.equal(pre.heartbeat.state,'online');
 const m={action:'att_map',pin:'5',employee:'a',first:'2026-12-31'};
 await assert.rejects(call('manager',m));await assert.rejects(call('other',report));await assert.rejects(call('owner',{...m,employee:'x'}));
 await call('admin',m);await assert.rejects(call('owner',m));
 await call('owner',{action:'att_map',pin:'9',employee:'b',first:'2026-12-31'});
 await call('owner',{action:'att_rules',first:'2026-12-31',start:'09:00',end:'17:00',grace:'10',break:'30',repeat:'60',days:'012345'});
 const d=await call('manager',report);assert.equal(d.rows.length,2);assert.equal(d.totals.complete,1);assert.equal(d.totals.net_minutes,450);assert.equal(d.totals.review,1);
 assert.equal((await call('owner',{...report,mode:'year',value:'2026'})).rows.length,2);
 assert.equal((await call('staff',{...report,mode:'day',value:'2026-12-31'})).rows.length,1);assert.equal((await call('staff',report)).unmapped,undefined);
});
