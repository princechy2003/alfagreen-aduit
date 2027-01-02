import { Navigate,Route,Routes } from 'react-router-dom';
import {useAuth} from './auth/AuthContext.jsx';
import AppLayout from './layout/AppLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ForbiddenPage from './pages/ForbiddenPage.jsx';
import {ProtectedRoute} from './routes/ProtectedRoute.jsx';
import {canOpen,defaultPath} from './navigation.js';
import {MyStaffProfile} from './features/StaffPrivate';
import {People,EmployeeProfile} from './features/People';
import {Attendance} from './features/Attendance';
import {WorkPage} from './features/Work';
import {Dashboard,StockPage,DealersPage,FinancePage} from './features/Operations';
import {ImportsPage} from './features/Imports';
import {VehicleStockPage} from './features/Stock';
import {SalesPage,PaymentsPage} from './features/Sales';
import {RcPage} from './features/Rc';
import {ServiceCenterPage} from './features/ServiceCenter';
import {SparePartsPage} from './features/SpareParts';
import {ExpensesPage} from './features/Expenses';
import {AccountingPage} from './features/Accounting';
function Landing(){const {profile}=useAuth();if(canOpen(profile,'head'))return <Dashboard/>;const path=defaultPath(profile);return path==='/'?<Dashboard/>:<Navigate to={path} replace/>}
function Guard({access,children}){const {profile}=useAuth();return canOpen(profile,access)?children:<Navigate to="/forbidden" replace/>}
export default function App(){
 return <Routes><Route path="/login" element={<LoginPage/>}/><Route element={<ProtectedRoute/>}><Route element={<AppLayout/>}>
  <Route index element={<Landing/>}/>
  <Route path="employees" element={<Guard access="head"><People/></Guard>}/>
  <Route path="employees/:id" element={<Guard access="head"><EmployeeProfile/></Guard>}/>
  <Route path="my-profile" element={<MyStaffProfile/>}/>
  <Route path="attendance" element={<Guard access="head"><Attendance/></Guard>}/>
  <Route path="work" element={<WorkPage/>}/>
  <Route path="team-access" element={<Guard access="admin"><Navigate to="/employees?tab=access" replace/></Guard>}/>
  <Route path="imports" element={<Guard access="owner"><ImportsPage/></Guard>}/>
  <Route path="stock" element={<Guard access="stock"><VehicleStockPage/></Guard>}/>
  <Route path="inventory" element={<Guard access="stock"><StockPage/></Guard>}/>
  <Route path="service" element={<Guard access="service"><ServiceCenterPage/></Guard>}/>
  <Route path="spare-parts" element={<Guard access="service"><SparePartsPage/></Guard>}/>
  <Route path="sales" element={<Guard access="sales"><SalesPage/></Guard>}/>
  <Route path="payments" element={<Guard access="sales"><PaymentsPage/></Guard>}/>
  <Route path="rc" element={<Guard access="rc"><RcPage/></Guard>}/>
  <Route path="expenses" element={<Guard access="expenses"><ExpensesPage/></Guard>}/>
  <Route path="accounting" element={<Guard access="accounting"><AccountingPage/></Guard>}/>
  <Route path="dealers" element={<Guard access="owner"><DealersPage/></Guard>}/>
  <Route path="finance" element={<Guard access="finance"><FinancePage/></Guard>}/>
  <Route path="profile" element={<ProfilePage/>}/>
  <Route path="forbidden" element={<ForbiddenPage/>}/>
  <Route path="*" element={<Navigate to="/" replace/>}/>
 </Route></Route></Routes>
}
