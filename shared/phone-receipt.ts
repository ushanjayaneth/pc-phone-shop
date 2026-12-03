import type {Order} from './types.js';

export function phoneReceiptDetails(order: Order) {
  return {
    orderDetail: order.repairJobId ? ['Repair', order.repairJobId] as [string, string] : undefined,
    itemDetails(line: Order['lines'][number]) {
      const details = (line.devices ?? []).flatMap(unit => [
        ['Serial: ' + (unit.serial || '-'), unit.imei && 'IMEI: ' + unit.imei, unit.imei2 && 'IMEI2: ' + unit.imei2].filter(Boolean).join(' / '),
        unit.warrantyMonths + ' month warranty' + (unit.warrantyUntil ? ' until ' + unit.warrantyUntil : ''),
      ]);
      if (line.service) {
        const service = [line.service.phone, line.service.reference].filter(Boolean).join(' / ');
        if (service) details.push(service);
      }
      return details;
    },
  };
}
