const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {handle,schema}=require('./workforce');
function fixture(enabled=true){
 const db=new DatabaseSync(':memory:');
 schema.forEach(s=>db.exec(s));
 db.exec("CREATE TABLE user_profiles(auth_user_id,full_name,branch_id,status,role_id); INSERT INTO user_profiles VALUES ('s','Sam','A','active','staff'),('m','Mary','A','active','branch_mgr'),('x','X','B','active','branch_mgr')");
 const q=(sql,args)=>{
   const st=db.prepare(sql);
   return sql.startsWith('SELECT')?st.all(...args):{affectedRows:st.run(...args).changes};
 };
 return (userId,action,b={},time='2026-12-29T18:30:00Z')=>handle(q,{userId,isOwner:userId==='o',roleName:userId==='a'?'Admin':'Staff',roleId:userId==='s'?'staff':'branch_mgr',profile:{branch_id:userId==='a'?null:userId==='x'?'B':'A',status:'active'}},{action,...b},{STAFF_CAMERA:enabled?'1':'0',K40_BRANCH:'A',K40_USERS:'{"1":"s","2":"x"}'},new Date(time));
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
test('leave approval, overlaps and cross-branch access',async()=>{
 const call=fixture(),request={first:'2026-12-30',last:'2026-12-31',text:'Family'};
 await call('s','leave',request);
 await assert.rejects(call('s','leave',request));
 const {id}=(await call('m','list')).leaves[0];
 const decision={id,text:'OK'};
 await assert.rejects(call('s','grant',decision));
 await assert.rejects(call('x','grant',decision));
 await call('m','grant',decision);
 await assert.rejects(call('m','decline',decision));
 assert.equal((await call('s','list')).leaves[0].state,'approved');
});
test('shift and manager assignment',async()=>{
 const call=fixture(),plan={person:'s',supervisor:'m',department:'Sales',start:'09:00',end:'17:00',days:'012345'};
 await assert.rejects(call('x','plan',plan));
 await assert.rejects(call('s','plan',plan));
 await assert.rejects(call('m','plan',{...plan,end:'08:00'}));
 await call('m','plan',plan);
 assert.equal((await call('s','list')).plans[0].supervisor,'m');
});
async function device(){
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const key=Buffer.from(await crypto.subtle.exportKey('spki',pair.publicKey)).toString('base64');
 const photo='data:image/jpeg;base64,'+Buffer.concat([Buffer.from('ffd8','hex'),Buffer.alloc(600),Buffer.from('ffd9','hex')]).toString('base64');
 const stamp='2026-12-29T18:30:00Z';
 const hash=require('node:crypto').createHash('sha256').update(photo).digest('hex');
 const signature=Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,Buffer.from(JSON.stringify(['s','in',stamp,hash])))).toString('base64');
 return {assignment:{key,label:'Desk'},punch:{direction:'in',photo,stamp,signature}};
}
test('paused and unassigned cameras cannot punch',async()=>{
 const call=fixture(false),d=await device();
 await call('o','enroll',d.assignment);
 await assert.rejects(call('s','mobile',d.punch),/paused/);
 await assert.rejects(fixture()('s','mobile',d.punch));
});
test('one browser, owner/admin replacement, revocation and photo expiry',async()=>{
 const call=fixture(),a=await device(),b=await device();
 await assert.rejects(call('m','enroll',a.assignment));
 await call('o','enroll',a.assignment);
 await call('a','enroll',b.assignment);
 await assert.rejects(call('s','mobile',a.punch));
 await assert.rejects(call('s','revoke'));
 await call('a','revoke');
 await assert.rejects(call('s','mobile',b.punch));
 await call('o','enroll',b.assignment);
 await assert.rejects(call('m','mobile',b.punch));
 await assert.rejects(call('s','mobile',b.punch,'2026-12-29T18:32:01Z'));
 await call('s','mobile',b.punch);
 const {id}=(await call('m','list')).punches[0];
 assert.equal((await call('m','photo',{id})).photo,b.punch.photo);
 await assert.rejects(call('x','photo',{id}));
 await assert.rejects(call('m','photo',{id},'2027-01-08T00:00:00Z'));
});
