'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

/** Catches a crash in any signed-in page, so the sidebar stays usable and the person can retry. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold tracking-tight">This page hit a problem</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">Nothing was lost. Try again, and if it keeps happening, tell the AIRIZZ team what you were doing.</p>
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="secondary" onClick={() => (window.location.href = '/dashboard')}>
          Go to the dashboard
        </Button>
      </div>
    </div>
  );
}
