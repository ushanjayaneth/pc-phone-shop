import {repairCreateSchema, repairUpdateSchema} from '../../../shared/repair-schema.js';
import {repairInvoiceSettled, type RepairJob} from '../../../shared/repairs.js';
import type {Customer, Order} from '../../../shared/types.js';
import {auditLocal, now, permitLocal, requireLocal, scopeLocal, uid, type LocalRequest} from './types.js';

async function customerFor(request: LocalRequest, values: {customerId?: string | null; customerName: string; customerPhone: string}): Promise<Customer> {
  if (values.customerId) {
    const customer = await request.store.get<Customer>('customer', values.customerId);
    requireLocal(customer, 'Customer not found.', 404, 'CUSTOMER_NOT_FOUND');
    return customer;
  }
  const phone = values.customerPhone.replace(/[^\d+]/g, '');
  if (phone) {
    const customer = (await request.store.list<Customer>('customer')).find(row => row.phone.replace(/[^\d+]/g, '') === phone);
    if (customer) return customer;
  }
  const customer: Customer = {id: uid('customer'), name: values.customerName, phone: values.customerPhone,
    email: '', visits: 0, spent: 0, balance: 0, points: 0, createdAt: now()};
  await request.store.put('customer', customer);
  return customer;
}

/** The caller owns an atomic device transaction or authoritative cloud commit. */
export async function handleRepairs(request: LocalRequest): Promise<unknown | undefined> {
  const {path, method, store, user} = request;
  if (!path.startsWith('/repairs/')) return;
  permitLocal(user, ['owner', 'manager', 'cashier']);
  if (path === '/repairs/jobs' && method === 'POST') {
    const body = repairCreateSchema.parse(request.body);
    await scopeLocal(store, user, body.branchId);
    const customer = await customerFor(request, body);
    const timestamp = now();
    const row: RepairJob = {id: uid('repair'), branchId: body.branchId, customerId: customer.id,
      customerName: body.customerName, customerPhone: body.customerPhone, device: body.device,
      serial: body.serial, issue: body.issue, accessories: body.accessories, labourCharge: body.labourCharge,
      status: body.status, technician: body.technician, invoiceOrderId: null, version: 1,
      createdAt: timestamp, updatedAt: timestamp, createdBy: user.id};
    await store.put('repairJob', row);
    await auditLocal(store, user, row.branchId, 'repair.received', `${row.id}: ${row.device} / ${row.customerName}`);
    return {ok: true, repairJob: row};
  }
  const match = /^\/repairs\/jobs\/([^/]+)$/.exec(path);
  if (!match || method !== 'PATCH') return;
  const body = repairUpdateSchema.parse(request.body);
  await scopeLocal(store, user, body.branchId);
  const existing = await store.get<RepairJob>('repairJob', match[1]);
  requireLocal(existing && existing.branchId === body.branchId, 'Repair job not found in this branch.', 404, 'REPAIR_NOT_FOUND');
  requireLocal(existing.version === body.expectedVersion, 'This repair job changed on another register. Refresh and try again.', 409, 'VERSION_CONFLICT');
  const {commandId: _command, expectedVersion: _version, ...values} = body;
  const merged = {...existing, ...values};
  if (existing.status === 'collected' || existing.status === 'cancelled') {
    const immutable = ['customerId', 'customerName', 'customerPhone', 'device', 'serial', 'issue', 'accessories', 'labourCharge', 'status', 'technician', 'invoiceOrderId'] as const;
    requireLocal(immutable.every(key => merged[key] === existing[key]), 'A closed repair is read-only. Create a new intake for further work.', 409, 'REPAIR_CLOSED');
  }
  const lockedFields = ['customerId', 'customerName', 'customerPhone', 'device', 'serial', 'issue', 'accessories', 'labourCharge'] as const;
  if (existing.invoiceOrderId) {
    requireLocal(lockedFields.every(key => merged[key] === existing[key]), 'This repair is already invoiced. Its customer, device and charge cannot be changed.', 409, 'REPAIR_ALREADY_BILLED');
    requireLocal(merged.invoiceOrderId === existing.invoiceOrderId, 'A repair invoice cannot be replaced or removed.', 409, 'REPAIR_ALREADY_BILLED');
  }
  let invoice: Order | undefined;
  if (merged.invoiceOrderId) {
    invoice = await store.get<Order>('order', merged.invoiceOrderId);
    requireLocal(invoice && invoice.branchId === existing.branchId && invoice.customerId === merged.customerId,
      'The repair invoice must belong to this branch and customer.', 409, 'REPAIR_INVOICE_INVALID');
    requireLocal((invoice as Order & {repairJobId?: string}).repairJobId === existing.id,
      'Create the repair invoice with Bill at POS.', 409, 'REPAIR_INVOICE_INVALID');
    const other = (await store.list<RepairJob>('repairJob', body.branchId)).some(row => row.id !== existing.id && row.invoiceOrderId === merged.invoiceOrderId);
    requireLocal(!other, 'This invoice is already linked to another repair.', 409, 'REPAIR_INVOICE_INVALID');
  }
  if (merged.status === 'collected') {
    requireLocal(repairInvoiceSettled(invoice),
      'Complete payment on the repair POS invoice before marking the device collected.', 409, 'REPAIR_PAYMENT_REQUIRED');
  }
  if (merged.status === 'cancelled') requireLocal(!invoice || invoice.status === 'cancelled',
    'Cancel the linked POS invoice before cancelling this repair.', 409, 'REPAIR_ALREADY_BILLED');
  requireLocal(existing.status !== 'collected' || merged.status === 'collected', 'A collected repair cannot be reopened.', 409, 'REPAIR_CLOSED');
  requireLocal(existing.status !== 'cancelled' || merged.status === 'cancelled', 'A cancelled repair cannot be reopened. Create a new intake.', 409, 'REPAIR_CLOSED');
  const customer = await customerFor(request, {customerId: merged.customerId, customerName: merged.customerName, customerPhone: merged.customerPhone});
  const row: RepairJob = {...merged, customerId: customer.id, updatedAt: now(), version: existing.version + 1};
  await store.put('repairJob', row);
  await auditLocal(store, user, row.branchId, 'repair.updated', `${row.id}: ${row.status}`);
  return {ok: true, repairJob: row};
}
