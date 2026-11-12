'use client';

import { GST_RATE, rateCardSchema, TEMPLATE_CATEGORIES } from '@chatwave/contracts';
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { StatTile } from '@/features/analytics/stat-tile';
import { useCreateRateCard, useDeleteRateCard, useRateCards } from '@/features/admin/hooks';
import { errorMessage } from '@/lib/api';
import { formatDate, formatPaise, todayIso } from '@/lib/format';

const label = (category: string) => category.charAt(0) + category.slice(1).toLowerCase();

export default function RateCardsPage() {
  const { data, error, isPending, refetch } = useRateCards();
  const create = useCreateRateCard();
  const remove = useDeleteRateCard();
  const [category, setCategory] = useState<(typeof TEMPLATE_CATEGORIES)[number]>('MARKETING');
  const [rupees, setRupees] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso());
  const onError = (e: unknown) => void toast.error(errorMessage(e));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = rateCardSchema.safeParse({ country: 'IN', category, pricePaise: Math.round(Number(rupees) * 100), effectiveFrom });
    if (!parsed.success || !rupees) return void toast.error(parsed.success ? 'Enter a price' : (parsed.error.issues[0]?.message ?? 'Check the values'));
    create.mutate(parsed.data, { onSuccess: () => (toast.success('Rate saved'), setRupees('')), onError });
  };

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;

  return (
    <>
      <PageHeader
        title="Meta rates"
        description={`What Meta charges per delivered message in India, before GST. Cost estimates across ChatWave use the latest rate in effect and add ${GST_RATE * 100}% GST.`}
      />
      <div className="space-y-6">
        <div className="grid max-w-xl grid-cols-2 gap-4">
          {TEMPLATE_CATEGORIES.map((c) => (
            <StatTile key={c} label={`${label(c)}, in effect now`} value={formatPaise(data.current[c] ?? 0)} detail="per message, before GST" />
          ))}
        </div>

        <Card>
          <CardHeader title="Add a rate" description="When Meta changes its pricing, add the new rate with the date it starts. Earlier rates stay for the record." />
          <CardBody>
            <form onSubmit={submit} className="grid items-start gap-3 sm:grid-cols-[12rem_10rem_12rem_auto]">
              <Field label="Category">
                {(props) => (
                  <Select {...props} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
                    {TEMPLATE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {label(c)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Price (₹)">{(props) => <Input {...props} type="number" min={0} step="0.01" value={rupees} onChange={(e) => setRupees(e.target.value)} placeholder="0.86" />}</Field>
              <Field label="In effect from">{(props) => <Input {...props} type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />}</Field>
              <Button type="submit" loading={create.isPending} className="sm:mt-[1.6rem] sm:justify-self-start">
                Add rate
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Rate history" />
          {data.entries.length === 0 ? (
            <CardBody className="text-sm text-muted">No rates entered yet, so estimates use ChatWave's built-in defaults shown above. Check them against Meta's current price list.</CardBody>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Category</Th>
                  <Th className="text-right">Price</Th>
                  <Th>In effect from</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <Tr key={entry.id}>
                    <Td>{label(entry.category)}</Td>
                    <Td className="text-right tabular-nums">{formatPaise(entry.pricePaise)}</Td>
                    <Td>{formatDate(entry.effectiveFrom)}</Td>
                    <Td className="text-right">
                      <Button variant="ghost" size="icon" aria-label="Delete rate" title="Delete" onClick={() => remove.mutate(entry.id, { onError })}>
                        <Trash2 className="size-4" />
                      </Button>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
