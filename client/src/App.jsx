import { useEffect } from 'react';
import { Navigate,Route,Routes } from 'react-router-dom';
import {useAuth} from './auth/AuthContext.jsx';
import AppLayout from './layout/AppLayout.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ForbiddenPage from './pages/ForbiddenPage.jsx';
import {ProtectedRoute} from './routes/ProtectedRoute.jsx';
import {canOpen} from './navigation.js';
import {MyStaffProfile} from './features/StaffPrivate';
import {People,EmployeeProfile} from './features/People';
import {Attendance} from './features/Attendance';
import {WorkPage} from './features/Work';
import {Dashboard,StockPage,DealersPage,FinancePage} from './features/Operations';
import {ImportsPage} from './features/Imports';
function OneSignIn(){useEffect(()=>{window.location.replace('/')},[]);return null}
function Landing(){const {profile}=useAuth();return canOpen(profile,'head')?<Dashboard/>:<Navigate to='/my-profile' replace/>}
function Guard({access,children}){const {profile}=useAuth();return canOpen(profile,access)?children:<Navigate to="/forbidden" replace/>}
export default function App(){
 return <Routes><Route path="/login" element={<OneSignIn/>}/><Route element={<ProtectedRoute/>}><Route element={<AppLayout/>}>
  <Route index element={<Landing/>}/>
  <Route path="employees" element={<Guard access="head"><People/></Guard>}/>
  <Route path="employees/:id" element={<Guard access="head"><EmployeeProfile/></Guard>}/>
  <Route path="my-profile" element={<MyStaffProfile/>}/>
  <Route path="attendance" element={<Guard access="head"><Attendance/></Guard>}/>
  <Route path="work" element={<WorkPage/>}/>
  <Route path="team-access" element={<Guard access="admin"><Navigate to="/employees?tab=access" replace/></Guard>}/>
  <Route path="imports" element={<Guard access="owner"><ImportsPage/></Guard>}/>
  <Route path="inventory" element={<Guard access="stock"><StockPage/></Guard>}/>
  <Route path="dealers" element={<Guard access="owner"><DealersPage/></Guard>}/>
  <Route path="finance" element={<Guard access="finance"><FinancePage/></Guard>}/>
  <Route path="profile" element={<ProfilePage/>}/>
  <Route path="forbidden" element={<ForbiddenPage/>}/>
  <Route path="*" element={<Navigate to="/" replace/>}/>
 </Route></Route></Routes>
}
