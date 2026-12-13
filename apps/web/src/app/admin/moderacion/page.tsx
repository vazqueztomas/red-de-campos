import { ReportesScreen } from '@/features/admin/reportes-screen';
import { SuperAdminShell } from '@/features/superadmin/shell';

export default function Page() {
  return (
    <SuperAdminShell>
      <ReportesScreen base="/superadmin/reportes" />
    </SuperAdminShell>
  );
}
