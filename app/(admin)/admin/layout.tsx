import { PlatformAdminGuard } from '@/components/admin/platform-admin-guard';
import { PlatformAdminShell } from '@/components/admin/platform-admin-shell';
import { WebVitalsReporter } from '@/components/observability/web-vitals-reporter';
import { ClientErrorReporter } from '@/components/observability/client-error-reporter';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <PlatformAdminGuard>
      <WebVitalsReporter />
      <ClientErrorReporter />
      <PlatformAdminShell>{children}</PlatformAdminShell>
    </PlatformAdminGuard>
  );
}
