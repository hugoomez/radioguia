import type { Metadata } from 'next';
import { AuthForm } from '@/features/auth/AuthForm';
import { AuthLayout } from '@/features/auth/AuthLayout';

export const metadata: Metadata = { title: 'Entrar' };

export default function Page() {
  return (
    <AuthLayout>
      <AuthForm mode="signin" />
    </AuthLayout>
  );
}
