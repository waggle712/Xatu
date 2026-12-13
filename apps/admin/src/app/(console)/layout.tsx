import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE } from '@/lib/server/config';
import { ConsoleShell } from '@/components/console-shell';

export const dynamic = 'force-dynamic';

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  if (!(await cookies()).get(SESSION_COOKIE)) redirect('/login');
  return <ConsoleShell>{children}</ConsoleShell>;
}
