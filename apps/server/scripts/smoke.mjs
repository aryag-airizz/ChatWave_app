/**
 * End-to-end smoke test against a running stack in test mode.
 *
 *   pnpm dev          # in one terminal (META_MODE=mock, ALLOW_OPEN_SIGNUP=true)
 *   pnpm smoke        # in another
 *
 * It signs up a throwaway user, walks the product through the API the way the
 * web app does, and removes everything it created. Exits non-zero on a failure.
 */
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';
import sharp from 'sharp';

const API = process.env.API_PUBLIC_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.APP_URL ?? 'http://localhost:3000';
const stamp = Date.now();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
let workspaceId = null;

function check(label, pass, detail = '') {
  if (!pass) failures++;
  console.log(`${pass ? '  ok  ' : ' FAIL '} ${label}${detail ? `  (${detail})` : ''}`);
}

/** A signed-in API client that keeps its own session cookie. */
async function signUp(email, name) {
  let cookie = '';
  let workspaceId = '';
  const call = async (method, path, body) => {
    const form = body instanceof FormData;
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        cookie,
        origin: ORIGIN,
        ...(workspaceId ? { 'x-workspace-id': workspaceId } : {}),
        ...(body && !form ? { 'content-type': 'application/json' } : {}),
      },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
    const set = response.headers.getSetCookie();
    if (set.length > 0) cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // CSV and empty responses are not JSON.
    }
    return { status: response.status, json, text };
  };
  const result = await call('POST', '/api/auth/sign-up/email', { name, email, password: `smoke-${stamp}-pass` });
  if (result.status !== 200) throw new Error(`Sign-up failed (${result.status}). Is the stack running with ALLOW_OPEN_SIGNUP=true?`);
  return { call, v1: (method, path, body) => call(method, `/api/v1${path}`, body), useWorkspace: (id) => (workspaceId = id) };
}

/** Polls until the value satisfies the test or the time runs out; returns the last value. */
async function until(read, test, seconds = 25) {
  let value;
  for (let i = 0; i < seconds * 2; i++) {
    value = await read();
    if (test(value)) break;
    await sleep(500);
  }
  return value;
}

const sent = (stats) => (stats.sent ?? 0) + (stats.delivered ?? 0) + (stats.read ?? 0);

async function main() {
  const email = `smoke-${stamp}@example.test`;
  const user = await signUp(email, 'Smoke Test');
  const { v1 } = user;
  const me = (await v1('GET', '/me')).json;
  check('runs in test mode', me.metaMode === 'mock', `metaMode=${me.metaMode}`);
  if (me.metaMode !== 'mock') throw new Error('Refusing to run: the smoke test needs META_MODE=mock.');

  const workspace = (await v1('POST', '/workspaces', { name: `Smoke ${stamp}` })).json;
  user.useWorkspace(workspace.id);
  workspaceId = workspace.id;

  // Connect a number.
  const digits = String(stamp).slice(-9);
  const connection = (
    await v1('POST', '/connections', {
      label: 'Smoke line',
      wabaId: `1000${digits}`,
      phoneNumberId: `2000${digits}`,
      metaAppId: `3000${digits}`,
      appSecret: 'smoke-app-secret-0123456789',
      accessToken: 'smoke-access-token-0123456789abcdef',
    })
  ).json;
  check('connection active with all checks passing', connection.status === 'active' && connection.checks.every((c) => c.ok));
  const pathId = connection.webhookUrl.split('/').pop();
  const forged = await fetch(`${API}/webhooks/meta/${pathId}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' }, body: '{}' });
  check('webhook with a bad signature is rejected', forged.status === 401, String(forged.status));

  // Media and templates.
  const image = await sharp({ create: { width: 1800, height: 900, channels: 3, background: { r: 11, g: 143, b: 106 } } }).jpeg().toBuffer();
  const upload = new FormData();
  upload.set('file', new Blob([image], { type: 'image/jpeg' }), 'banner.jpg');
  const asset = (await v1('POST', '/media', upload)).json;
  check('image optimised to 1,600 px', asset.width === 1600, `${asset.width}x${asset.height}`);
  const notImage = new FormData();
  notImage.set('file', new Blob(['not an image'], { type: 'image/jpeg' }), 'fake.jpg');
  check('file with a fake extension is rejected', (await v1('POST', '/media', notImage)).status === 400);

  const draft = {
    connectionId: connection.id,
    name: `smoke_invite_${stamp}`,
    language: 'en',
    category: 'MARKETING',
    header: { type: 'IMAGE', mediaAssetId: asset.id },
    body: 'Hi {{first_name}}, you are invited to {{event_name}} this week.',
    footer: 'Reply STOP to opt out',
    buttons: [{ type: 'QUICK_REPLY', text: "I'm interested" }],
    samples: { first_name: 'Anil', event_name: 'Kochi Expo' },
  };
  const template = (await v1('POST', '/templates', draft)).json;
  await v1('POST', `/templates/${template.id}/submit`);
  const approved = await until(async () => (await v1('GET', `/templates/${template.id}`)).json, (t) => t.status === 'approved');
  check('image template approved', approved.status === 'approved', approved.status);
  check('invalid template is refused', (await v1('POST', `/templates/${(await v1('POST', '/templates', { ...draft, name: `smoke_bad_${stamp}`, body: '{{first_name}}' })).json.id}/submit`)).status === 400);

  const rejectedDraft = { ...draft, name: `smoke_reject_${stamp}`, header: { type: 'NONE' } };
  const willReject = (await v1('POST', '/templates', rejectedDraft)).json;
  await v1('POST', `/templates/${willReject.id}/submit`);
  const rejected = await until(async () => (await v1('GET', `/templates/${willReject.id}`)).json, (t) => t.status === 'rejected');
  check('rejected template can be edited and resubmitted', rejected.status === 'rejected' && (await v1('PATCH', `/templates/${willReject.id}`, rejectedDraft)).status === 200);

  // Contacts: import with cleaning and de-duplication.
  let csv = 'Name,Mobile,City\n';
  for (let i = 0; i < 30; i++) csv += `Person ${i},98${String(47100000 + i * 13)},${i % 2 ? 'Kochi' : 'Thrissur'}\n`;
  csv += 'Bad,12345,Kochi\nPerson 0,9847100000,Kochi\n';
  const file = new FormData();
  file.set('file', new Blob([csv], { type: 'text/csv' }), 'list.csv');
  const uploaded = (await v1('POST', '/imports', file)).json;
  check('import maps columns by name', uploaded.suggestedMapping.Mobile === 'phone' && uploaded.suggestedMapping.Name === 'name');
  check('import without consent is refused', (await v1('POST', `/imports/${uploaded.id}/commit`, { mapping: uploaded.suggestedMapping, consentSource: 'Smoke', consentConfirmed: false })).status === 400);
  await v1('POST', `/imports/${uploaded.id}/commit`, { mapping: uploaded.suggestedMapping, consentSource: 'Smoke registrations', consentConfirmed: true, tags: ['smoke'] });
  const imported = await until(async () => (await v1('GET', `/imports/${uploaded.id}`)).json, (job) => job.status !== 'processing');
  check('import: 30 valid, 1 invalid, 1 repeated', imported.valid === 30 && imported.invalid === 1 && imported.duplicates === 1, `${imported.valid}/${imported.invalid}/${imported.duplicates}`);

  const rules = { match: 'all', conditions: [{ field: 'attribute', key: 'city', op: 'equals', value: 'kochi' }] };
  const segmentCount = (await v1('POST', '/segments/preview', rules)).json;
  check('segment counts contacts by field', segmentCount.eligible === 15, String(segmentCount.eligible));
  const segment = (await v1('POST', '/segments', { name: 'Kochi', rules })).json;

  // Campaign: a send at launch plus a later one, to a segment.
  await v1('POST', '/alert-rules', { name: 'Any reply', trigger: 'any_reply', recipientIds: [me.user.id], throttleMinutes: 30 });
  const campaign = (await v1('POST', '/campaigns', { name: 'Smoke campaign', connectionId: connection.id, sendWindow: { start: '00:00', end: '23:59' } })).json;
  check('empty draft cannot launch', (await v1('POST', `/campaigns/${campaign.id}/launch`)).status === 400);
  const nextYear = `${new Date().getFullYear() + 1}-01-15`;
  await v1('PATCH', `/campaigns/${campaign.id}`, {
    audience: { kind: 'segment', segmentId: segment.id },
    messages: [{ templateId: template.id, mediaAssetId: null, variableMap: { first_name: { source: 'field', value: 'name', fallback: 'there' }, event_name: { source: 'static', value: 'Kochi Expo', fallback: '' } } }],
    phases: [
      { recurrence: { kind: 'now' }, startDate: nextYear, time: '10:00' },
      { recurrence: { kind: 'once' }, startDate: nextYear, time: '10:30' },
    ],
  });
  const preview = (await v1('POST', `/campaigns/${campaign.id}/preview`)).json;
  check('review: 15 recipients, 2 sends, a cost, no blockers', preview.audience.eligible === 15 && preview.sends.length === 2 && preview.estimatedCostPaise > 0 && preview.issues.length === 0, JSON.stringify(preview.issues));
  check('test send reaches one number', (await v1('POST', `/campaigns/${campaign.id}/test-send`, { phones: ['98470 66666'] })).json.queued === 1);

  // Kill switch holds the launch back; lifting it lets the send go.
  await v1('POST', '/workspace/sending', { paused: true });
  await v1('POST', `/campaigns/${campaign.id}/launch`);
  await sleep(12_000);
  const heldBack = (await v1('GET', `/campaigns/${campaign.id}`)).json;
  check('kill switch holds sends back', heldBack.steps[0].status === 'scheduled' && sent(heldBack.stats) === 0);
  await v1('POST', '/workspace/sending', { paused: false });
  const live = await until(async () => (await v1('GET', `/campaigns/${campaign.id}`)).json, (c) => c.steps[0].status === 'completed', 40);
  check('first send completes for all 15 contacts, once each', live.steps[0].status === 'completed' && live.steps[0].recipients === 15 && sent(live.stats) === 15, JSON.stringify(live.stats));
  check('launched campaign cannot be edited', (await v1('PATCH', `/campaigns/${campaign.id}`, { name: 'Changed' })).status === 409);
  check('future send can be cancelled', (await v1('PATCH', `/campaigns/${campaign.id}/steps/${live.steps[1].id}`, { cancel: true })).json.steps[1].status === 'cancelled');
  check('finished send cannot be changed', (await v1('PATCH', `/campaigns/${campaign.id}/steps/${live.steps[0].id}`, { cancel: true })).status === 409);
  const done = await until(async () => (await v1('GET', `/campaigns/${campaign.id}`)).json, (c) => c.status === 'completed', 30);
  check('campaign completes when no sends remain', done.status === 'completed', done.status);
  const exported = await v1('GET', `/reports/campaigns/${campaign.id}/export.csv`);
  check('results export has a row per recipient', exported.status === 200 && exported.text.trim().split('\n').length === 16);

  // Inbox: an inbound message opens the window; replies, notes, opt-out.
  await v1('POST', '/conversations/simulate', { connectionId: connection.id, phone: '9847100013', text: 'Is parking available?', name: 'Person One' });
  const conversation = await until(async () => (await v1('GET', '/conversations?search=9847100013')).json[0], (c) => !!c);
  check('inbound message opens a conversation', !!conversation && conversation.unreadCount >= 1);
  check('reply alert reaches the bell', (await until(async () => (await v1('GET', '/notifications')).json, (n) => n.items.some((i) => i.kind === 'alert'))).items.some((i) => i.kind === 'alert'));
  await v1('POST', `/conversations/${conversation.id}/messages`, { type: 'text', text: 'Yes, free parking on site.' });
  await v1('POST', `/conversations/${conversation.id}/messages`, { type: 'image', mediaAssetId: asset.id, caption: 'The venue' });
  await v1('POST', `/conversations/${conversation.id}/notes`, { text: 'Asked about parking' });
  const thread = await until(
    async () => (await v1('GET', `/conversations/${conversation.id}/messages`)).json,
    (t) => t.messages.filter((m) => m.direction === 'out' && ['delivered', 'read'].includes(m.status) && m.type !== 'template').length >= 2,
  );
  check('text and image replies are delivered; the note stays internal', thread.messages.some((m) => m.type === 'note') && thread.messages.filter((m) => ['text', 'image'].includes(m.type) && ['delivered', 'read'].includes(m.status)).length >= 2);
  await v1('POST', '/conversations/simulate', { connectionId: connection.id, phone: '9847100013', text: 'STOP' });
  const optedOut = await until(async () => (await v1('GET', `/contacts/${conversation.contactId}`)).json, (c) => c.status === 'opted_out');
  check('STOP opts the contact out', optedOut.status === 'opted_out');
  const quick = (await v1('POST', '/quick-send', { templateId: template.id, phones: ['9847100013', '98470 77777', 'nope'], variables: { first_name: 'Quick', event_name: 'Expo' }, consentConfirmed: true })).json;
  check('quick send skips opted-out and invalid numbers', quick.queued === 1 && quick.rejected.length === 2, JSON.stringify(quick));
  check('image in use cannot be deleted', (await v1('DELETE', `/media/${asset.id}`)).status === 409);

  // Roles and tenant isolation.
  const outsider = await signUp(`smoke-outsider-${stamp}@example.test`, 'Outsider');
  outsider.useWorkspace(workspace.id);
  const probes = await Promise.all(['/contacts', '/campaigns', '/templates', '/conversations', '/media', '/connections', `/campaigns/${campaign.id}`].map((path) => outsider.v1('GET', path)));
  check('another user cannot read this workspace', probes.every((r) => r.status === 404), probes.map((r) => r.status).join(','));
  check('admin console is hidden from non-admins', (await outsider.call('GET', '/api/v1/admin/workspaces')).status === 404);
  await v1('POST', '/invitations', { email: `smoke-outsider-${stamp}@example.test`, role: 'viewer' });
  await outsider.v1('GET', '/me');
  check('a viewer can read reports but not create contacts', (await outsider.v1('GET', '/reports/overview')).status === 200 && (await outsider.v1('POST', '/contacts', { phone: '9847012345', consentSource: 'Smoke' })).status === 403);
}

async function cleanUp() {
  if (!process.env.DATABASE_URL) return console.log('No DATABASE_URL: leaving the smoke workspace in place.');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query(`delete from workspaces where name = $1`, [`Smoke ${stamp}`]);
  await client.query(`delete from "user" where email like $1`, [`smoke-%${stamp}@example.test`]);
  await client.end();
  // Uploaded files live on local disk under the workspace's ID.
  if (workspaceId) {
    const root = resolve(process.env.STORAGE_DIR ?? './storage');
    await Promise.all(['public', 'private'].map((area) => rm(join(root, area, workspaceId), { recursive: true, force: true })));
  }
}

try {
  await main();
} catch (error) {
  failures++;
  console.error(error);
} finally {
  await cleanUp().catch((error) => console.error('Cleanup failed:', error.message));
}
console.log(failures === 0 ? '\nSmoke test passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
