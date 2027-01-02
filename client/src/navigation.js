export const NAV_GROUPS=[
 {label:'Overview',items:[{label:'Dashboard',path:'/',access:'head',mobile:1}]},
 {label:'People',items:[{label:'Employees',path:'/employees',access:'head',mobile:5},{label:'My staff profile',path:'/my-profile',access:'all',mobile:8},{label:'Attendance',path:'/attendance',access:'head',mobile:6},{label:'Work & leave',path:'/work',access:'all',mobile:7}]},
 {label:'Vehicle sales',items:[
  {label:'Vehicle stock',path:'/stock',access:'stock',mobile:2},
  {label:'Sales',path:'/sales',access:'sales',mobile:3},
  {label:'Payments',path:'/payments',access:'sales'},
  {label:'RC management',path:'/rc',access:'rc'},
 ]},
 {label:'Service and parts',items:[
  {label:'Service center',path:'/service',access:'service',mobile:4},
  {label:'Spare parts',path:'/spare-parts',access:'service',mobile:9}
 ]},
 {label:'Advanced operations',secondary:true,items:[
  {label:'Inventory & transfers',path:'/inventory',access:'stock'},
  {label:'Expenses',path:'/expenses',access:'expenses'},
  {label:'Accounting',path:'/accounting',access:'accounting'},
  {label:'Importer shipments',path:'/imports',access:'owner',mobile:9},
  {label:'Independent dealers',path:'/dealers',access:'owner',mobile:10},
  {label:'Finance & collections',path:'/finance',access:'finance',mobile:20}
 ]},
 {label:'Administration',items:[{label:'Account',path:'/profile',access:'all',mobile:11}]}
];
export const LEGACY_APP_URL='/legacy.html';
export function canOpen(profile,access){
 const role=profile?.role?.name,roleId=profile?.role_id,owner=role==='Owner',admin=role==='Admin',branch=!!profile?.branch_id;
 const perm=key=>owner||!!profile?.permissions?.includes(key);
 switch(access){
 case 'all':return true;
 case 'head':return owner||admin||branch&&roleId==='branch_mgr';
 case 'owner':return owner;
 case 'admin':return owner||admin;
 case 'stock':return owner||((admin||branch)&&profile?.permissions?.includes('stock'));
 case 'sales':return perm('sales');
 case 'rc':return perm('rc');
 case 'service':return perm('service');
 case 'expenses':return perm('expenses');
 case 'accounting':return perm('accounting');
 case 'customers':return perm('customers');
 case 'people':return owner||admin||(branch&&(profile?.employee_id||roleId==='branch_mgr'&&profile?.permissions?.includes('employees')));
 case 'attendance':return owner||admin||branch&&(roleId==='branch_mgr'||!!profile?.employee_id);
 case 'finance':return owner||branch&&['branch_mgr','accountant'].includes(roleId);
 default:return false;
 }
}
export function defaultPath(profile){
 for(const [access,path] of [['head','/'],['stock','/stock'],['sales','/sales'],['rc','/rc'],['accounting','/accounting'],['expenses','/expenses'],['finance','/finance'],['service','/service'],['owner','/dealers']]){
  if(canOpen(profile,access))return path;
 }
 return '/my-profile';
}
