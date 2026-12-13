import { SuperAdminShell } from '@/features/superadmin/shell';
import { SuperAdminUserDetail } from '@/features/superadmin/user-detail';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SuperAdminShell>
      <SuperAdminUserDetail id={id} />
    </SuperAdminShell>
  );
}
