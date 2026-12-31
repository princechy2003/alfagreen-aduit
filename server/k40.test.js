const {receive}=require('./workforce');
const test=require('node:test'),assert=require('node:assert/strict');
test('K40 input and authorization',async()=>{
 const env={K40_BRANCH:'ith',K40_SERIAL:'test',K40_TOKEN:'a'.repeat(64)};
 const auth='Bearer '+env.K40_TOKEN, rows=[];
 const q=async(s,args)=>rows.push(args);
 const e={pin:'001',local:'2026-01-01T08:00:00',flag:0};
 const b={serial:'test',events:[e]}, now=new Date('2026-01-02');
 assert.equal(await receive(q,{},auth,b,now),503);
 assert.equal(await receive(q,env,'bad',b,now),401);
 for(const bad of [{...b,serial:'x'},{...b,events:Array(101).fill(e)},...['2026-02-29T08:00:00','2027-01-01T00:00:00','bad'].map(local=>({...b,events:[{...e,local}]}))])assert.equal(await receive(q,env,auth,bad,now),400);
 assert.equal(rows.length,0);
 assert.equal(await receive(q,env,auth,b,now),200);
 assert.deepEqual(rows[0].slice(0,5),['ith','test','001',e.local,0]);
});