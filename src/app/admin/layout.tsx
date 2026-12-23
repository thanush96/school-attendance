import { AdminNav } from '@/components/AdminNav';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <AdminNav />
      {/* Main content: offset for sidebar on desktop, bottom padding for mobile nav */}
      <div className="lg:pl-60 pb-16 lg:pb-0">
        {children}
      </div>
    </div>
  );
}
