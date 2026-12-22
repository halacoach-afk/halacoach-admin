import {LeadsScreen} from '@/components/leads/LeadsScreen';
import {getCurrentUser} from '@/lib/current-user';
import {redirect} from 'next/navigation';

type Props = {
  searchParams: Promise<{status?: string | string[]}>;
};

export default async function LeadsPage({searchParams}: Props) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  const {status} = await searchParams;
  const initialStatus = typeof status === 'string' ? status : undefined;
  // Keyed so a notification link applies its filter even when already on this page.
  return <LeadsScreen key={initialStatus ?? 'default'} initialStatus={initialStatus} />;
}
