import {redirect} from 'next/navigation';
import {AdminProfileScreen} from '@/components/profile/AdminProfileScreen';
import {getCurrentUser} from '@/lib/current-user';

export default async function AdminProfilePage() {
  const actor = await getCurrentUser();
  if (!actor) {
    redirect('/login');
  }
  return <AdminProfileScreen initialUser={actor} />;
}
