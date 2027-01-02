'use strict';
// Bound process-local throttle. Production reverse proxy rate limiting remains recommended.
// Count attempts before password verification; do not trust caller-supplied forwarded headers.
function createLimiter(now=()=>Date.now(),windowMs=15*60*1000){
 const entries=new Map(),maxKeys=10000;
 function attempt(ip,email){
  const t=now();
  for(const [key,v] of entries)if(v.until<=t)entries.delete(key);
  const keys=[['ip:'+ip,60],['email:'+email.toLowerCase(),8]];
  if(keys.some(([k,n])=>(entries.get(k)?.count||0)>=n))return false;
  if(entries.size>=maxKeys)return false;
  for(const [k] of keys){const v=entries.get(k)||{count:0,until:t+windowMs};v.count++;entries.set(k,v);}
  return true;
 }
 return {attempt,success(email){entries.delete('email:'+email.toLowerCase());}};
}
module.exports={createLimiter};
