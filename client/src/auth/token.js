const TOKEN_KEY = "ag_v2_session";
const OLD_KEY = "ag_react_access_token";
let memoryToken=null;
// A tab-scoped session avoids leaving payroll access indefinitely on shared computers.
export function getToken(){
  if(!memoryToken){try{localStorage.removeItem(OLD_KEY);memoryToken=sessionStorage.getItem(TOKEN_KEY);}catch{}}
  return memoryToken;
}
export function setToken(token){
  memoryToken=token||null;
  try{localStorage.removeItem(OLD_KEY);if(token)sessionStorage.setItem(TOKEN_KEY,token);else sessionStorage.removeItem(TOKEN_KEY);}catch{}
}
export function clearToken(){setToken(null);}
