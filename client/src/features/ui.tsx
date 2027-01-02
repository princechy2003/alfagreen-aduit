import {useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {api} from '../api.js';

export const nepalDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kathmandu',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const npr=(v:unknown)=>Number.isFinite(Number(v))&&v!==null&&v!==undefined?'NPR '+Number(v).toLocaleString('en-NP',{maximumFractionDigits:2}):'—';
export const minutes=(v:number|null|undefined)=>v==null?'—':Math.floor(v/60)+'h '+v%60+'m';
export const label=(v:unknown)=>String(v??'—').replaceAll('_',' ');
export const post=<T,>(path:string,body:unknown)=>api(path,{method:'POST',body}) as Promise<T>;
export function useResource<T>(path:string,body?:unknown){
  const key=JSON.stringify(body??null);
  const [state,setState]=useState<{data:T|null,error:string,loading:boolean}>({data:null,error:'',loading:true});
  const [revision,setRevision]=useState(0);
  const lastKey=useRef('');
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    const currentKey=path+'|'+key;const same=lastKey.current===currentKey;lastKey.current=currentKey;
    setState(prev=>({data:same?prev.data:null,error:'',loading:true}));
    api(path,body===undefined?{signal:controller.signal}:{method:'POST',body:JSON.parse(key),signal:controller.signal})
      .then((data:T)=>{if(active)setState({data,error:'',loading:false});})
      .catch((e:Error)=>{if(active)setState({data:null,error:e.message,loading:false});});
    return()=>{active=false;controller.abort();};
  },[path,key,revision]);
  return {...state,reload:()=>setRevision(n=>n+1)};
}
export function useQuery<T>(body:Record<string,unknown>|null){
  const key=JSON.stringify(body);
  const [state,setState]=useState<{data:T|null,error:string,loading:boolean}>({data:null,error:'',loading:true});
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!body){setState({data:null,error:'',loading:false});return;}
    let active=true;setState(prev=>({data:prev.data,error:'',loading:true}));
    api('/api/query',{method:'POST',body:JSON.parse(key)}).then((r:{data:T|null,error?:unknown})=>{if(active)setState({data:r?.data??null,error:r?.error?(typeof r.error==='string'?r.error:(r.error as {message?:string}).message||'Request failed'):'',loading:false});}).catch((e:Error)=>{if(active)setState({data:null,error:e.message,loading:false});});
    return()=>{active=false;};
  },[key,revision]);
  return {...state,reload:()=>setRevision(n=>n+1)};
}
export function Page({title,subtitle,actions,children}:{title:string,subtitle?:string,actions?:ReactNode,children:ReactNode}){
  return <div className="page v2-page"><header className="page-head"><div><h1>{title}</h1>{subtitle&&<p className="muted">{subtitle}</p>}</div><div className="page-actions">{actions}</div></header>{children}</div>;
}
export function State({loading,error,onRetry}:{loading:boolean,error?:string,onRetry?:()=>void}){
  if(loading)return <section className="card state" role="status">Loading records…</section>;
  if(error)return <section className="card state" role="alert"><strong>{error}</strong>{onRetry&&<button className="btn btn-outline" onClick={onRetry}>Try again</button>}</section>;
  return null;
}
export function Badge({value}:{value:unknown}){
  const s=String(value??'unknown');return <span className={'v2-badge '+(['active','online','complete','approved','received','available','verified'].includes(s)?'good':['inactive','resigned','stale','missing_out','missing_in','multiple_punches','pending','pending_activation','expired_activation','identity_review','duplicate_review','linked_review','returned','unlinked'].includes(s)?'warn':'neutral')}>{label(s)}</span>;
}
export function Table({headers,rows,empty='No records found'}:{headers:string[],rows:ReactNode[][],empty?:string}){
  return <div className="table-scroll"><table className="v2-table"><thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c??'—'}</td>)}</tr>):<tr><td colSpan={headers.length} className="empty-cell">{empty}</td></tr>}</tbody></table></div>;
}
export function Metric({title,value,note}:{title:string,value:ReactNode,note?:string}){return <article className="stat-card"><span>{title}</span><strong>{value}</strong>{note&&<small>{note}</small>}</article>}
export function Banner({children}:{children:ReactNode}){return <div className="v2-note">{children}</div>}
export function useAction(refresh?:()=>void){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const run=async(fn:()=>Promise<unknown>,success='Saved successfully')=>{
    if(busy)return false;
    setBusy(true);setMessage('');setError('');
    try{await fn();setMessage(success);refresh?.();return true;}catch(e){setError(e instanceof Error?e.message:'Action failed');return false;}finally{setBusy(false);}
  };
  return {busy,run,message,error};
}
export function Feedback({message,error}:{message:string,error:string}){return <>{message&&<div role="status" className="notice good">{message}</div>}{error&&<div role="alert" className="notice bad">{error}</div>}</>}
export const formValues=(e:FormEvent<HTMLFormElement>)=>Object.fromEntries(new FormData(e.currentTarget).entries());
export function LegacyLink({href,children}:{href:string,children?:ReactNode}){return <a className="btn btn-outline" href={href}>{children||'Open existing workflow'}</a>}
