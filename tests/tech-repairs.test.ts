import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalDatabase, LocalStore} from '../src/lib/local/db';
import {handleRepairs} from '../src/lib/local/repairs';
import type {Customer, Order, User} from '../shared/types';
import {repairBillRequest, repairInvoiceSettled, type RepairJob} from '../shared/repairs';

const owner: User = {id: 'owner-test', name: 'Test Owner', role: 'owner', branchId: null, initials: 'TO'};
const intake = {branchId: 'repair-b1', customerName: 'Repair Customer', customerPhone: '0771234567',
  device: 'Phone model A', serial: 'IMEI123456', issue: 'Screen cracked; device powers on', accessories: 'Blue case',
  labourCharge: 250000, technician: 'Technician A'};
async function fixture() {
  const db = new LocalDatabase(`tech-repair-test-${crypto.randomUUID()}`);
  const store = new LocalStore(db);
  for (const id of ['repair-b1', 'repair-b2']) await store.put('branch', {id, name: id});
  await store.put('inventory', {id: 'test-screen', branchId: 'repair-b1', quantity: 10});
  const call = (path: string, body: unknown, method = 'POST', user = owner) => db.transaction('rw', db.records,
    async () => await handleRepairs({path, method, body, user, store: new LocalStore(db), query: new URLSearchParams()})) as Promise<{ok: boolean; repairJob: RepairJob}>;
  return {db, store, call, close: () => db.delete()};
}
function invoice(job: RepairJob, extra: Partial<Order> = {}): Order & {repairJobId: string} {
  return {id: 'repair-invoice', repairJobId: job.id, number: 'R-00001', branchId: job.branchId, type: 'takeaway',
    tableId: null, customerId: job.customerId, status: 'completed', paymentStatus: 'unpaid', subtotal: 650000,
    discount: 0, tax: 0, serviceCharge: 0, total: 650000, paid: 0, refunded: 0, note: '',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: owner.id,
    version: 1, lines: [], payments: [], ...extra};
}

test('repair intake creates a customer and never moves stock, cash or payments', async () => {
  const f = await fixture(); try {
    const result = await f.call('/repairs/jobs', intake);
    assert.equal(result.ok, true); assert.equal(result.repairJob.status, 'received');
    assert.equal(result.repairJob.labourCharge, 250000); assert.equal(result.repairJob.version, 1);
    const customer = await f.store.get<Customer>('customer', result.repairJob.customerId);
    assert.equal(customer?.name, intake.customerName); assert.equal(customer?.balance, 0);
    assert.deepEqual(await f.store.get('inventory', 'test-screen'), {id: 'test-screen', branchId: 'repair-b1', quantity: 10});
    for (const kind of ['order', 'payment', 'stockMovement', 'creditEntry', 'repairPayment', 'shift']) assert.deepEqual(await f.store.list(kind), []);
    assert.deepEqual(repairBillRequest(result.repairJob), {jobId: result.repairJob.id, customerId: result.repairJob.customerId,
      labourCharge: 250000, description: 'Repair labour: Phone model A / IMEI123456'});
  } finally {await f.close();}
});

test('repair edits preserve existing customers and reject stale edits and other branches', async () => {
  const f = await fixture(); try {
    const customer: Customer = {id: 'existing-customer', name: 'Existing Customer', phone: '0770000000', email: '', visits: 4, spent: 500000, balance: 10000, points: 0, createdAt: new Date().toISOString()};
    await f.store.put('customer', customer);
    const job = (await f.call('/repairs/jobs', {...intake, customerId: customer.id})).repairJob;
    const updated = (await f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: 1, status: 'diagnosing', technician: 'Tech B'}, 'PATCH')).repairJob;
    assert.equal(updated.version, 2); assert.equal(updated.status, 'diagnosing');
    await assert.rejects(f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: 1, labourCharge: 1}, 'PATCH'), {code: 'VERSION_CONFLICT'});
    await assert.rejects(f.call(`/repairs/jobs/${job.id}`, {branchId: 'repair-b2', expectedVersion: 2, status: 'ready'}, 'PATCH'), {code: 'REPAIR_NOT_FOUND'});
    assert.deepEqual(await f.store.get('customer', customer.id), customer);
    assert.equal((await f.store.get<RepairJob>('repairJob', job.id))?.labourCharge, 250000);
  } finally {await f.close();}
});

test('repair intake reuses a matching phone account without changing its balance or profile', async () => {
  const f = await fixture(); try {
    const customer: Customer = {id: 'phone-customer', name: 'Saved Customer', phone: '077 123 4567', email: '', visits: 2, spent: 30000, balance: 1000, points: 0, createdAt: new Date().toISOString()};
    await f.store.put('customer', customer);
    const job = (await f.call('/repairs/jobs', intake)).repairJob;
    assert.equal(job.customerId, customer.id); assert.equal((await f.store.list('customer')).length, 1);
    assert.deepEqual(await f.store.get('customer', customer.id), customer);
  } finally {await f.close();}
});

test('a repair can be collected only after its matching ordinary invoice is paid', async () => {
  const f = await fixture(); try {
    const job = (await f.call('/repairs/jobs', intake)).repairJob;
    const update = (values: Record<string, unknown>, expectedVersion = 1) => f.call(`/repairs/jobs/${job.id}`,
      {branchId: job.branchId, expectedVersion, ...values}, 'PATCH');
    await assert.rejects(update({status: 'collected'}), {code: 'REPAIR_PAYMENT_REQUIRED'});
    await f.store.put('order', invoice(job));
    const linked = (await update({invoiceOrderId: 'repair-invoice', status: 'ready'})).repairJob;
    assert.equal(linked.invoiceOrderId, 'repair-invoice');
    await assert.rejects(update({status: 'collected'}, 2), {code: 'REPAIR_PAYMENT_REQUIRED'});
    const paidAt = new Date().toISOString();
    await f.store.put('order', invoice(job, {paymentStatus: 'paid', paid: 650000,
      payments: [{id: 'credit-payment', orderId: 'repair-invoice', method: 'credit', amount: 650000, received: 650000, change: 0, reference: '', createdAt: paidAt}]}));
    const collected = (await update({status: 'collected'}, 2)).repairJob;
    assert.equal(collected.status, 'collected'); assert.equal(collected.version, 3);
    await assert.rejects(update({status: 'in-progress'}, 3), {code: 'REPAIR_CLOSED'});
    assert.equal((await f.store.get<{quantity: number}>('inventory', 'test-screen'))?.quantity, 10);
  } finally {await f.close();}
});

test('unrelated invoices cannot be attached and billed repairs cannot change their financial details', async () => {
  const f = await fixture(); try {
    const job = (await f.call('/repairs/jobs', intake)).repairJob;
    const update = (values: Record<string, unknown>, expectedVersion = 1) => f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion, ...values}, 'PATCH');
    await f.store.put('order', {...invoice(job), repairJobId: 'a-different-job'});
    await assert.rejects(update({invoiceOrderId: 'repair-invoice'}), {code: 'REPAIR_INVOICE_INVALID'});
    await f.store.put('order', invoice(job, {customerId: 'a-different-customer'}));
    await assert.rejects(update({invoiceOrderId: 'repair-invoice'}), {code: 'REPAIR_INVOICE_INVALID'});
    await f.store.put('order', invoice(job));
    await update({invoiceOrderId: 'repair-invoice'});
    for (const values of [{labourCharge: 1}, {customerId: null}, {serial: 'changed'}, {invoiceOrderId: null}, {status: 'cancelled'}]) {
      await assert.rejects(update(values, 2), {code: 'REPAIR_ALREADY_BILLED'});
    }
    const current = await f.store.get<RepairJob>('repairJob', job.id);
    assert.equal(current?.version, 2); assert.equal(current?.labourCharge, 250000);
  } finally {await f.close();}
});

test('repair permissions, invalid money and cancelled jobs leave records unchanged', async () => {
  const f = await fixture(); try {
    const cashier: User = {...owner, id: 'cashier-test', role: 'cashier', branchId: 'repair-b1'};
    await assert.rejects(f.call('/repairs/jobs', {...intake, branchId: 'repair-b2'}, 'POST', cashier), {code: 'BRANCH_FORBIDDEN'});
    await assert.rejects(f.call('/repairs/jobs', intake, 'POST', {...owner, role: 'storekeeper'}), {code: 'FORBIDDEN'});
    for (const labourCharge of [-1, 0.5, 1_000_000_001]) await assert.rejects(f.call('/repairs/jobs', {...intake, labourCharge}));
    assert.equal((await f.store.list('customer')).length, 0); assert.equal((await f.store.list('repairJob')).length, 0);
    const job = (await f.call('/repairs/jobs', {...intake, labourCharge: 0}, 'POST', cashier)).repairJob;
    await f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: 1, status: 'cancelled'}, 'PATCH', cashier);
    await assert.rejects(f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: 2, status: 'received'}, 'PATCH'), {code: 'REPAIR_CLOSED'});
  } finally {await f.close();}
});

test('closed repair records reject changed intake, technician and charges without creating a replacement customer', async () => {
  const f = await fixture(); try {
    const job = (await f.call('/repairs/jobs', intake)).repairJob;
    const closed = (await f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: job.version, status: 'cancelled'}, 'PATCH')).repairJob;
    const customers = await f.store.list('customer');
    for (const changes of [{customerId: null}, {customerName: 'Changed name'}, {labourCharge: 1}, {technician: 'New technician'}, {issue: 'New issue'}, {serial: 'NEW-SERIAL'}]) {
      await assert.rejects(f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: closed.version, ...changes}, 'PATCH'), {code: 'REPAIR_CLOSED'});
      assert.deepEqual(await f.store.get('repairJob', job.id), closed);
      assert.deepEqual(await f.store.list('customer'), customers);
    }
  } finally {await f.close();}
});

test('collection checks settlement arithmetic and rejects refunded or inconsistent paid invoice flags', async () => {
  const f = await fixture(); try {
    const job = (await f.call('/repairs/jobs', intake)).repairJob;
    await f.store.put('order', invoice(job, {paymentStatus: 'paid', paid: 650000, refunded: 1}));
    const linked = (await f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: job.version, invoiceOrderId: 'repair-invoice'}, 'PATCH')).repairJob;
    await assert.rejects(f.call(`/repairs/jobs/${job.id}`, {branchId: job.branchId, expectedVersion: linked.version, status: 'collected'}, 'PATCH'), {code: 'REPAIR_PAYMENT_REQUIRED'});
    assert.equal((await f.store.get<RepairJob>('repairJob', job.id))!.version, linked.version);
    for (const change of [{paid: 649999}, {paid: Number.NaN}, {refunded: -1}, {total: -1}, {status: 'cancelled' as const}]) {
      assert.equal(repairInvoiceSettled(invoice(job, {paymentStatus: 'paid', paid: 650000, ...change})), false);
    }
    assert.equal(repairInvoiceSettled(invoice(job, {paymentStatus: 'paid', paid: 650000})), true);
    assert.equal(repairInvoiceSettled(invoice(job, {paymentStatus: 'paid', total: 0, subtotal: 0, paid: 0})), true);
    assert.equal(repairInvoiceSettled(undefined), false);
  } finally {await f.close();}
});
