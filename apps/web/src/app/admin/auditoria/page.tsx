import { SuperAdminAudit } from '@/features/superadmin/audit';
import { SuperAdminShell } from '@/features/superadmin/shell';

export default function Page() {
  return (
    <SuperAdminShell>
      <SuperAdminAudit />
    </SuperAdminShell>
  );
}
