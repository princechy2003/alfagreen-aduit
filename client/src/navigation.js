export const NAV_GROUPS=[
 {label:'Overview',items:[{label:'Dashboard',path:'/',access:'head',mobile:1}]},
 {label:'People',items:[{label:'Employees',path:'/employees',access:'head',mobile:4},{label:'My staff profile',path:'/my-profile',access:'all',mobile:7},{label:'Attendance',path:'/attendance',access:'head',mobile:5},{label:'Work & leave',path:'/work',access:'all',mobile:6}]},
 {label:'Business operations',items:[{label:'Importer shipments',path:'/imports',access:'owner',mobile:9},{label:'Inventory & transfers',path:'/inventory',access:'stock',mobile:2},{label:'Independent dealers',path:'/dealers',access:'owner',mobile:8},{label:'Finance & collections',path:'/finance',access:'finance',mobile:3}]},
 {label:'Administration',items:[{label:'Account',path:'/profile',access:'all',mobile:10}]}
];
export const LEGACY_APP_URL='/';
export function canOpen(profile,access){
 const role=profile?.role?.name,roleId=profile?.role_id,owner=role==='Owner',admin=role==='Admin',branch=!!profile?.branch_id;
 switch(access){
 case 'all':return true;
 case 'head':return owner||admin||branch&&roleId==='branch_mgr';
 case 'owner':return owner;
 case 'admin':return owner||admin;
 case 'stock':return owner||((admin||branch)&&profile?.permissions?.includes('stock'));
 case 'people':return owner||admin||(branch&&(profile?.employee_id||roleId==='branch_mgr'&&profile?.permissions?.includes('employees')));
 case 'attendance':return owner||admin||branch&&(roleId==='branch_mgr'||!!profile?.employee_id);
 case 'finance':return owner||branch&&['branch_mgr','accountant'].includes(roleId);
 default:return false;
 }
}
