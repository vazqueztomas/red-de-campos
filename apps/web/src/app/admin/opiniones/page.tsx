import { SuperAdminOpiniones } from '@/features/superadmin/opiniones';
import { SuperAdminShell } from '@/features/superadmin/shell';

export default function Page() {
  return (
    <SuperAdminShell>
      <SuperAdminOpiniones />
    </SuperAdminShell>
  );
}
