import type { Metadata } from 'next';
import { Dashboard } from '@/features/guide/Dashboard';

export const metadata: Metadata = { title: 'Tus tours' };

export default function Page() {
  return <Dashboard />;
}
