import {api} from './api.js';

export type Filter={col:string,op:'eq'|'neq'|'is'|'in'|'gte'|'lte'|'gt'|'lt',val:unknown};
export type Order={col:string,asc?:boolean};
export type QueryBody={table:string,select?:string,filters?:Filter[],order?:Order[],limit?:number,single?:boolean,insert?:unknown,update?:Record<string,unknown>};

export async function query<T=any>(body:QueryBody):Promise<T>{
  const result=await api('/api/query',{method:'POST',body}) as {data:T,error?:unknown};
  if(result?.error) throw new Error(typeof result.error==='string'?result.error:(result.error as {message?:string}).message||'Request failed');
  return result.data;
}

export async function rpc<T=any>(name:string,params:Record<string,unknown>={}):Promise<T>{
  const result=await api('/api/rpc',{method:'POST',body:{name,params}}) as {data:T,error?:unknown};
  if(result?.error) throw new Error(typeof result.error==='string'?result.error:(result.error as {message?:string}).message||'Request failed');
  return result.data;
}

export const eq=(col:string,val:unknown):Filter=>({col,op:'eq',val});
export const neq=(col:string,val:unknown):Filter=>({col,op:'neq',val});
export const isNull=(col:string):Filter=>({col,op:'is',val:null});

export function listBody(table:string,select='*',filters:Filter[]=[],order:Order[]=[],limit?:number):QueryBody{
  return {table,select,filters,order,...(limit?{limit}:{})};
}
