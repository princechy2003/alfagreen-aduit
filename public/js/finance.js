export const nepalDay=()=>new Date(Date.now()+345*60000).toISOString().slice(0,10);
export async function finance(body){
  const response=await fetch('/api/finance',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('ag_access_token')},body:JSON.stringify(body)});
  if(response.status===401)throw Error('Sign in through the ERP first.');
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Unable to save');
  return result;
}
export function printReceipt(el){
  const w=window.open('','_blank');
  if(!w)throw Error('Allow printing popups');
  w.opener=null;
  w.document.title='Alfa Green receipt';
  const logo=w.document.createElement('img');logo.src=new URL('/mark.svg?v=2',window.location.origin).href;logo.alt='Alfa Green';logo.width=52;logo.height=52;logo.style.display='block';logo.style.marginBottom='12px';w.document.body.append(logo);
  for(const node of el.children)if(!['BUTTON','FORM'].includes(node.tagName))w.document.body.append(node.cloneNode(true));
  w.document.close();
  void logo.decode().catch(()=>{}).then(()=>{if(!w.closed)w.print();});
}
