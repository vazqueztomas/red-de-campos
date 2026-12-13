import { SuperAdminShell } from '@/features/superadmin/shell';
import { SuperAdminSistema } from '@/features/superadmin/sistema';

export default function Page() {
  return (
    <SuperAdminShell>
      <SuperAdminSistema />
    </SuperAdminShell>
  );
}
