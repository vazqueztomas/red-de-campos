import { SuperAdminCampos } from '@/features/superadmin/campos';
import { SuperAdminShell } from '@/features/superadmin/shell';

export default function Page() {
  return (
    <SuperAdminShell>
      <SuperAdminCampos />
    </SuperAdminShell>
  );
}
