import type {Order} from './types.js';

/** Repair intake records contain no stock or payment ledger. Billing belongs to POS. */
export const REPAIR_STATUSES = ['received', 'diagnosing', 'in-progress', 'ready', 'collected', 'cancelled'] as const;
export type RepairStatus = typeof REPAIR_STATUSES[number];

export interface RepairJob {
  id: string;
  branchId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  device: string;
  serial: string;
  issue: string;
  accessories: string;
  /** Labour charge in minor currency units; added to the ordinary POS invoice. */
  labourCharge: number;
  status: RepairStatus;
  technician: string;
  invoiceOrderId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

/** One pending handoff from repair intake to the register. Prices are validated again at checkout. */
export interface RepairBillRequest {
  jobId: string;
  customerId: string;
  labourCharge: number;
  description: string;
}

export const repairStatusLabel = (status: RepairStatus): string => ({
  received: 'Received', diagnosing: 'Diagnosing', 'in-progress': 'In progress',
  ready: 'Ready', collected: 'Collected', cancelled: 'Cancelled',
})[status];

export function repairBillRequest(job: RepairJob): RepairBillRequest {
  return {jobId: job.id, customerId: job.customerId, labourCharge: job.labourCharge,
    description: `Repair labour: ${job.device}${job.serial ? ` / ${job.serial}` : ''}`};
}

/** Credit settlement is allowed through the invoice; a refunded or inconsistent
 * invoice must not release a device just because a stale status says Paid. */
export function repairInvoiceSettled(invoice?: Pick<Order, 'status' | 'paymentStatus' | 'total' | 'paid' | 'refunded'>): boolean {
  return Boolean(invoice && invoice.status !== 'cancelled' && invoice.paymentStatus === 'paid'
    && [invoice.total, invoice.paid, invoice.refunded].every(value => Number.isSafeInteger(value) && value >= 0)
    && invoice.refunded <= invoice.paid && invoice.paid - invoice.refunded >= invoice.total);
}
