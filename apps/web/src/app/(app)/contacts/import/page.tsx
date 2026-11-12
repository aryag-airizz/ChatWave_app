'use client';

import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { ImportFlow } from '@/features/contacts/import-flow';

export default function ImportContactsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Import contacts" description="Upload a CSV or Excel file. ChatWave cleans the numbers, removes duplicates and records consent." back={{ href: '/contacts', label: 'Contacts' }} />
      <Card>
        <CardBody>
          <ImportFlow
            doneAction={() => (
              <Link href="/contacts" className={buttonClass()}>
                View contacts
              </Link>
            )}
          />
        </CardBody>
      </Card>
    </div>
  );
}
