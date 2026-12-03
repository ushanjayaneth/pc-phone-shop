# Devices, warranties and services

Create a product in **Products** and choose its tracking method:

- **Quantity** tracks accessories and spare parts by their sale unit.
- **Serial / IMEI** tracks individual devices in pieces. Save the product, then receive each physical unit in **Devices & warranties**. Generic product stock counts do not manage serial units.
- **Service** has no inventory. Choose general labour, phone reload or bill payment. Enable the amount entry option when the cashier should enter each transaction’s amount and cost.

Brand, model and the default shop warranty belong to the product. Each device keeps its own serial, up to two 15-digit IMEIs, condition, colour, specification, purchase cost and warranty months. A serial or IMEI must be unique across branches. Enter at least one serial or primary IMEI.

## Receiving devices

Select **Receive device** in **Devices & warranties** and register one physical unit. Selecting a supplier and an invoice reference records a purchase and adds that unit’s cost to the supplier balance. Record the supplier payment separately. Choose **Opening stock / no supplier** to register existing stock without a supplier payable.

The available quantity is derived from registered units. In-stock units may be edited; sold units retain their sale and warranty record. If a save reports a changed record, refresh and inspect its current details before retrying.

## Selling and finding warranty records

At POS, select one available serial or IMEI for each serialized unit sold. The confirmed bill captures those identities, their costs and their shop warranty. Warranty begins on the sale date and uses calendar months in Sri Lanka time; dates at the end of a month are clamped to the target month’s last day. Zero months means no shop warranty.

Search the register by serial, either IMEI, customer phone or name, model, invoice number, purchase reference, warranty date, “active” or “expired”. Status filters include in-stock, sold, damaged, active warranty and expired warranty. Details show the unit’s event history, including earlier sales and physical returns.

## Returns and adjustments

**Receive return** records a sold physical unit. Choose usable to make it available again, or damaged to keep it out of sale stock. A usable return resets the current sale link and warranty; its prior order remains in history. A subsequent sale starts a new warranty.

**Physical returns never issue a monetary refund.** Process any payment refund separately from **Sales history**. Supplier balances and supplier payments also remain separate from physical customer returns.

**Write off** removes an in-stock unit from sale stock while retaining its identity and history. **Restore stock** makes a damaged unit available again after inspection or repair. Every return, writeoff and restoration requires a reason.

Owner, manager and storekeeper roles can manage devices when admin access is unlocked. Purchase costs are shown only to the permitted administrative roles with admin access unlocked; cashiers can use the device lookup without purchasing costs.

## Reloads and bill payments

Flexible services capture the transaction amount and cost at POS. Reloads require the customer phone number. Bill payments require a bill or account reference. Record each reload or bill payment as one transaction. These services do not deduct inventory.

Run the focused checks with `npx tsx --test tests/tech-devices.test.ts`.
