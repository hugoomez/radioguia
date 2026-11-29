import type { Metadata } from 'next';
import { NewTour } from '@/features/guide/TourWizard';

export const metadata: Metadata = { title: 'Nuevo tour' };

export default function Page() {
  return <NewTour />;
}
