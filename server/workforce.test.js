const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {handle,schema}=require('./workforce');
function fixture(){
 const db=new DatabaseSync(':memory:');
 schema.forEach(s=>db.exec(s));
 db.exec("CREATE TABLE user_profiles(auth_user_id,full_name,branch_id,status,role_id); INSERT INTO user_profiles VALUES ('s','Sam','A','active','staff'),('m','Mary','A','active','branch_mgr'),('x','X','B','active','branch_mgr')");
 const q=(sql,args)=>{
   const st=db.prepare(sql);
   return sql.startsWith('SELECT')?st.all(...args):{affectedRows:st.run(...args).changes};
 };
 return (userId,action,b={},time='2026-12-29T18:30:00Z')=>handle(q,{userId,roleId:userId==='s'?'staff':'branch_mgr',profile:{branch_id:userId==='x'?'B':'A',status:'active'}},{action,...b},{K40_BRANCH:'A',K40_USERS:'{"1":"s","2":"x"}'},new Date(time));
}
test('branch, task submission and review',async()=>{
 const call=fixture(),task={person:'s',text:'Count vehicles',due:'2026-12-30'};
 await assert.rejects(call('x','assign',task));
 await call('m','assign',task);
 assert.equal((await call('x','list')).work.length,0);
 const {id}=(await call('s','list')).work[0];
 const data={id,text:'done'};
 await call('s','submit',data);
 await assert.rejects(call('s','approve',data));
 await call('m','return',data);
 await call('s','submit',data);
 await call('m','approve',data);
 await assert.rejects(call('m','approve',data));
});
test('daily report uses Nepal day',async()=>{
 const call=fixture();
 await call('s','report',{text:'Checked stock'});
 assert.equal((await call('m','list')).work[0].due,'2026-12-30');
});
test('K40 mapping, sequence, duplicate, future',async()=>{
 const call=fixture(),p={pin:'1',direction:'in',local:'2026-12-29T09:00'};
 await assert.rejects(call('s','k40',p));
 await assert.rejects(call('x','k40',p));
 await assert.rejects(call('m','k40',{...p,pin:'2'}));
 await assert.rejects(call('m','k40',{...p,direction:'out'}));
 await assert.rejects(call('m','k40',{...p,local:'2026-12-31T12:00'}));
 await call('m','k40',p);
 await assert.rejects(call('m','k40',p),/UNIQUE/);
 await call('m','k40',{...p,direction:'out',local:'2026-12-29T17:00'});
 assert.equal((await call('s','list')).punches.length,2);
});
test('camera photo access and expiry',async()=>{
 const call=fixture(),photo='data:image/jpeg;base64,'+Buffer.concat([Buffer.from('ffd8','hex'),Buffer.alloc(600),Buffer.from('ffd9','hex')]).toString('base64');
 await assert.rejects(call('s','mobile',{direction:'in'}));
 await call('s','mobile',{direction:'in',photo});
 const {id}=(await call('m','list')).punches[0];
 assert.equal((await call('m','photo',{id})).photo,photo);
 await assert.rejects(call('x','photo',{id}));
 await assert.rejects(call('m','photo',{id},'2027-01-08T00:00:00Z'));
});
