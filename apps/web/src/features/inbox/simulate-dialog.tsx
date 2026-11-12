'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { useConnections } from '@/features/connections/hooks';
import { errorMessage } from '@/lib/api';
import { useSimulateInbound } from './hooks';

/** Test mode only: pretend a contact sent a message, to try the inbox without Meta. */
export function SimulateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: connections } = useConnections();
  const simulate = useSimulateInbound();
  const [connectionId, setConnectionId] = useState('');
  const [phone, setPhone] = useState('98470 12345');
  const [name, setName] = useState('Anil Kumar');
  const [text, setText] = useState('Hi, I would like to know more.');
  const target = connectionId || connections?.[0]?.id || '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Simulate an incoming message"
      description="Only available in test mode. The message travels through the same webhook path as a real one."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={simulate.isPending}
            disabled={!target || !phone.trim() || !text.trim()}
            onClick={() =>
              simulate.mutate(
                { connectionId: target, phone, text, name: name.trim() || undefined },
                { onSuccess: () => (toast.success('Message on its way'), onClose()), onError: (e) => toast.error(errorMessage(e)) },
              )
            }
          >
            Send message
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="To number">
          {(props) => (
            <Select {...props} value={target} onChange={(e) => setConnectionId(e.target.value)}>
              {connections?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From phone">{(props) => <Input {...props} value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
          <Field label="Profile name">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        </div>
        <Field label="Message" hint="Send STOP to see an opt-out.">
          {(props) => <Textarea {...props} value={text} onChange={(e) => setText(e.target.value)} rows={3} />}
        </Field>
      </div>
    </Dialog>
  );
}
