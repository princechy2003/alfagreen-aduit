export const NAV_GROUPS=[
 {label:'Overview',items:[{label:'Dashboard',path:'/',access:'head'}]},
 {label:'People',items:[{label:'Employees',path:'/employees',access:'head'},{label:'My staff profile',path:'/my-profile',access:'all'},{label:'Attendance',path:'/attendance',access:'head'},{label:'Work & leave',path:'/work',access:'all'},{label:'Team access',path:'/team-access',access:'admin'}]},
 {label:'Business operations',items:[{label:'Importer shipments',path:'/imports',access:'owner'},{label:'Inventory & transfers',path:'/inventory',access:'stock'},{label:'Independent dealers',path:'/dealers',access:'owner'},{label:'Finance & collections',path:'/finance',access:'finance'}]},
 {label:'Administration',items:[{label:'Account',path:'/profile',access:'all'}]}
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
