import { SuperAdminDashboard } from '@/features/superadmin/dashboard';
import { SuperAdminShell } from '@/features/superadmin/shell';

/** `/admin`: tablero del super admin (la API da 404 a cualquiera fuera de SUPERADMIN_EMAILS). */
export default function Page() {
  return (
    <SuperAdminShell>
      <SuperAdminDashboard />
    </SuperAdminShell>
  );
}
