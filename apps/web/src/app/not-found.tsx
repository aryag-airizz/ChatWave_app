import Link from 'next/link';
import { Logo } from '@/components/layout/logo';
import { buttonClass } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
      <Logo className="mb-8 text-xl" />
      <h1 className="text-xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">The address may be mistyped, or the page may have moved.</p>
      <Link href="/dashboard" className={buttonClass('primary', 'md', 'mt-6')}>
        Go to the dashboard
      </Link>
    </div>
  );
}
