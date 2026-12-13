import { SuperAdminShell } from '@/features/superadmin/shell';
import { SuperAdminUsers } from '@/features/superadmin/users';

export default function Page() {
  return (
    <SuperAdminShell>
      <SuperAdminUsers />
    </SuperAdminShell>
  );
}
