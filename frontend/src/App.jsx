import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import useAuth from './hooks/useAuth';
import ProtectedRoute from './routes/ProtectedRoute';
import PageLoader from './components/common/PageLoader';
import { homePathFor } from './utils/routes';

import Login from './pages/auth/Login';

// Every other page is loaded only when someone opens it (React.lazy), so the first page appears faster.
// While a page loads, the layout shows a placeholder (Suspense in layouts/AppLayout.jsx).
const NotFound = lazy(() => import('./pages/NotFound'));

// The admin and customer menus (layouts) are loaded only after login too,
// so visitors of the first page do not download them.
const AdminLayout = lazy(() => import('./layouts/AdminLayout'));
const CustomerLayout = lazy(() => import('./layouts/CustomerLayout'));

const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const CustomerList = lazy(() => import('./pages/admin/customers/CustomerList'));
const CustomerForm = lazy(() => import('./pages/admin/customers/CustomerForm'));
const CustomerProfile = lazy(() => import('./pages/admin/customers/CustomerProfile'));
const ConnectionList = lazy(() => import('./pages/admin/connections/ConnectionList'));
const ConnectionForm = lazy(() => import('./pages/admin/connections/ConnectionForm'));
const ConnectionDetails = lazy(() => import('./pages/admin/connections/ConnectionDetails'));
const ReadingList = lazy(() => import('./pages/admin/readings/ReadingList'));
const ReadingEntry = lazy(() => import('./pages/admin/readings/ReadingEntry'));
const BillList = lazy(() => import('./pages/admin/bills/BillList'));
const GenerateBill = lazy(() => import('./pages/admin/bills/GenerateBill'));
const Penalty = lazy(() => import('./pages/admin/bills/Penalty'));
const BillDetails = lazy(() => import('./pages/admin/bills/BillDetails'));
const RequestList = lazy(() => import('./pages/admin/requests/RequestList'));
const RequestDetails = lazy(() => import('./pages/admin/requests/RequestDetails'));
const Reports = lazy(() => import('./pages/admin/reports/Reports'));
const CustomerStatement = lazy(() => import('./pages/admin/customers/CustomerStatement'));
const UsageAlerts = lazy(() => import('./pages/admin/readings/UsageAlerts'));
const ActivityLog = lazy(() => import('./pages/admin/activity/ActivityLog'));
const OutageNotices = lazy(() => import('./pages/admin/outages/OutageNotices'));
const SupportList = lazy(() => import('./pages/admin/support/SupportList'));
const SupportDetails = lazy(() => import('./pages/admin/support/SupportDetails'));

const MyDashboard = lazy(() => import('./pages/customer/MyDashboard'));
const MyProfile = lazy(() => import('./pages/customer/MyProfile'));
const MyBills = lazy(() => import('./pages/customer/MyBills'));
const MyBillDetails = lazy(() => import('./pages/customer/MyBillDetails'));
const MyRequests = lazy(() => import('./pages/customer/MyRequests'));
const MyRequestDetails = lazy(() => import('./pages/customer/MyRequestDetails'));
const NewRequest = lazy(() => import('./pages/customer/NewRequest'));
const MyFeedback = lazy(() => import('./pages/customer/MyFeedback'));
const MyStatement = lazy(() => import('./pages/customer/MyStatement'));
const MyUsage = lazy(() => import('./pages/customer/MyUsage'));
const MyPayments = lazy(() => import('./pages/customer/MyPayments'));
const MyReceipt = lazy(() => import('./pages/customer/MyReceipt'));

/**
 * "/" is the public first page (the same page as /login), so Google can find it without a redirect.
 * Logged-in people go straight to their own home page.
 */
function HomePage() {
  const { user } = useAuth();
  // Speed: no waiting here. A saved login is checked in the background (the free API server can
  // need up to a minute to wake up), and the person moves to their home page when it answers.
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return <Login />;
}

// Every page of the website in one place
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<Login />} />

      {/* ---------- Admin ---------- */}
      <Route element={<ProtectedRoute role="admin" />}>
        <Route
          path="/admin"
          element={
            <Suspense fallback={<PageLoader />}>
              <AdminLayout />
            </Suspense>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="customers" element={<CustomerList />} />
          <Route path="customers/new" element={<CustomerForm />} />
          <Route path="customers/:id" element={<CustomerProfile />} />
          <Route path="customers/:id/edit" element={<CustomerForm />} />
          <Route path="customers/:id/statement" element={<CustomerStatement />} />
          <Route path="connections" element={<ConnectionList />} />
          <Route path="connections/new" element={<ConnectionForm />} />
          <Route path="connections/:id" element={<ConnectionDetails />} />
          <Route path="connections/:id/edit" element={<ConnectionForm />} />
          <Route path="readings" element={<ReadingList />} />
          <Route path="readings/new" element={<ReadingEntry />} />
          <Route path="readings/alerts" element={<UsageAlerts />} />
          <Route path="bills" element={<BillList />} />
          <Route path="bills/generate" element={<GenerateBill />} />
          <Route path="bills/penalty" element={<Penalty />} />
          <Route path="bills/:id" element={<BillDetails />} />
          <Route path="requests" element={<RequestList />} />
          <Route path="requests/:id" element={<RequestDetails />} />
          <Route path="reports" element={<Reports />} />
          <Route path="outages" element={<OutageNotices />} />
          <Route path="activity" element={<ActivityLog />} />
          <Route path="support" element={<SupportList />} />
          <Route path="support/:id" element={<SupportDetails />} />
        </Route>
      </Route>

      {/* ---------- Customer ---------- */}
      <Route element={<ProtectedRoute role="customer" />}>
        <Route
          path="/my"
          element={
            <Suspense fallback={<PageLoader />}>
              <CustomerLayout />
            </Suspense>
          }
        >
          <Route index element={<MyDashboard />} />
          <Route path="profile" element={<MyProfile />} />
          <Route path="bills" element={<MyBills />} />
          <Route path="bills/:id" element={<MyBillDetails />} />
          <Route path="statement" element={<MyStatement />} />
          <Route path="usage" element={<MyUsage />} />
          <Route path="payments" element={<MyPayments />} />
          <Route path="payments/:id" element={<MyReceipt />} />
          <Route path="requests" element={<MyRequests />} />
          <Route path="requests/new" element={<NewRequest />} />
          <Route path="requests/:id" element={<MyRequestDetails />} />
          <Route path="feedback" element={<MyFeedback />} />
        </Route>
      </Route>

      <Route
        path="*"
        element={
          <Suspense fallback={<PageLoader />}>
            <NotFound />
          </Suspense>
        }
      />
    </Routes>
  );
}
