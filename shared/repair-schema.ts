import {z} from 'zod';
import {REPAIR_STATUSES} from './repairs.js';

const id = z.string().min(1).max(160);
const fields = z.object({
  customerId: id.nullable().optional(),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().max(30),
  device: z.string().trim().min(2).max(160),
  serial: z.string().trim().max(160),
  issue: z.string().trim().min(2).max(2000),
  accessories: z.string().trim().max(1000),
  labourCharge: z.number().int().min(0).max(1_000_000_000),
  technician: z.string().trim().max(120),
});
const commandId = z.string().min(8).max(160).optional();

export const repairCreateSchema = fields.extend({
  branchId: id, commandId, status: z.literal('received').default('received'),
  customerPhone: fields.shape.customerPhone.default(''), serial: fields.shape.serial.default(''),
  accessories: fields.shape.accessories.default(''), labourCharge: fields.shape.labourCharge.default(0),
  technician: fields.shape.technician.default(''),
});
export const repairUpdateSchema = fields.partial().extend({
  branchId: id, commandId, expectedVersion: z.number().int().min(1),
  status: z.enum(REPAIR_STATUSES).optional(), invoiceOrderId: id.nullable().optional(),
});

export const repairJobRecord = fields.extend({
  id, branchId: id, customerId: id, status: z.enum(REPAIR_STATUSES), invoiceOrderId: id.nullable(),
  version: z.number().int().positive(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), createdBy: id,
}).strict();
