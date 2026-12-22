import {ErrorLogsScreen} from '@/components/error-logs/ErrorLogsScreen';
import {getCurrentUser} from '@/lib/current-user';
import {redirect} from 'next/navigation';

export default async function ErrorLogsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  return <ErrorLogsScreen actor={user} />;
}
