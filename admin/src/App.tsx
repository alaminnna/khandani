import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Toaster } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { AdminLayout } from '@/components/AdminLayout';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Card, Skeleton } from '@/components/ui/primitives';

const LoginPage = lazy(() => import('@/pages/LoginPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const OrdersPage = lazy(() => import('@/pages/OrdersPage'));
const NewOrderPage = lazy(() => import('@/pages/NewOrderPage'));
const OrderDetailPage = lazy(() => import('@/pages/OrderDetailPage'));
const ProductsPage = lazy(() => import('@/pages/ProductsPage'));
const ProductEditPage = lazy(() => import('@/pages/ProductEditPage'));
const ProductWizardPage = lazy(() => import('@/pages/ProductWizardPage'));
const CategoriesPage = lazy(() => import('@/pages/CategoriesPage'));
const MediaPage = lazy(() => import('@/pages/MediaPage'));
const HeroSlidesPage = lazy(() => import('@/pages/HeroSlidesPage'));
const InventoryPage = lazy(() => import('@/pages/InventoryPage'));
const CustomersPage = lazy(() => import('@/pages/CustomersPage'));
const CustomerDetailPage = lazy(() => import('@/pages/CustomerDetailPage'));
const WhatsAppPage = lazy(() => import('@/pages/WhatsAppPage'));
const CourierPage = lazy(() => import('@/pages/CourierPage'));
const DeliverySettingsPage = lazy(() => import('@/pages/DeliverySettingsPage'));
const CouponsPage = lazy(() => import('@/pages/CouponsPage'));
const ReviewsPage = lazy(() => import('@/pages/ReviewsPage'));
const PagesEditorPage = lazy(() => import('@/pages/PagesEditorPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const ServersPage = lazy(() => import('@/pages/ServersPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30 * 1000, refetchOnWindowFocus: false, retry: 1 },
  },
});

function PageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return (
    <AdminLayout>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </AdminLayout>
  );
}

function OwnerRoute({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  if (user?.role !== 'owner') {
    return (
      <AdminLayout>
        <Card className="mx-auto mt-12 max-w-md p-10 text-center space-y-3">
          <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
          <h1 className="text-xl font-bold">403 — Owner Access Only</h1>
          <p className="text-sm text-muted-foreground">
            Delivery Slabs, Reports, Coupons, and Settings are restricted to the store owner account.
          </p>
        </Card>
      </AdminLayout>
    );
  }
  return (
    <AdminLayout>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </AdminLayout>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <Routes>
            <Route
              path="/login"
              element={
                <Suspense fallback={<div className="min-h-screen bg-background" />}>
                  <LoginPage />
                </Suspense>
              }
            />
            <Route path="/" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
            <Route path="/orders" element={<ProtectedRoute><OrdersPage /></ProtectedRoute>} />
            <Route path="/orders/new" element={<ProtectedRoute><NewOrderPage /></ProtectedRoute>} />
            <Route path="/orders/:id" element={<ProtectedRoute><OrderDetailPage /></ProtectedRoute>} />
            <Route path="/reviews" element={<ProtectedRoute><ReviewsPage /></ProtectedRoute>} />
            <Route path="/products" element={<ProtectedRoute><ProductsPage /></ProtectedRoute>} />
            <Route path="/products/new" element={<ProtectedRoute><ProductWizardPage /></ProtectedRoute>} />
            <Route path="/products/:id/wizard" element={<ProtectedRoute><ProductWizardPage /></ProtectedRoute>} />
            <Route path="/products/:id" element={<ProtectedRoute><ProductEditPage /></ProtectedRoute>} />
            <Route path="/categories" element={<ProtectedRoute><CategoriesPage /></ProtectedRoute>} />
            <Route path="/media" element={<ProtectedRoute><MediaPage /></ProtectedRoute>} />
            <Route path="/hero-slides" element={<ProtectedRoute><HeroSlidesPage /></ProtectedRoute>} />
            <Route path="/pages" element={<ProtectedRoute><PagesEditorPage /></ProtectedRoute>} />
            <Route path="/inventory" element={<ProtectedRoute><InventoryPage /></ProtectedRoute>} />
            <Route path="/customers" element={<ProtectedRoute><CustomersPage /></ProtectedRoute>} />
            <Route path="/customers/:id" element={<ProtectedRoute><CustomerDetailPage /></ProtectedRoute>} />
            <Route path="/whatsapp" element={<ProtectedRoute><WhatsAppPage /></ProtectedRoute>} />
            <Route path="/courier" element={<ProtectedRoute><CourierPage /></ProtectedRoute>} />

            {/* Owner-only routes (hidden from staff sidebar + 403 guarded here) */}
            <Route path="/coupons" element={<OwnerRoute><CouponsPage /></OwnerRoute>} />
            <Route path="/delivery" element={<OwnerRoute><DeliverySettingsPage /></OwnerRoute>} />
            <Route path="/reports" element={<OwnerRoute><ReportsPage /></OwnerRoute>} />
            <Route path="/servers" element={<OwnerRoute><ServersPage /></OwnerRoute>} />
            <Route path="/settings" element={<OwnerRoute><SettingsPage /></OwnerRoute>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ErrorBoundary>
        <Toaster position="top-right" richColors />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
