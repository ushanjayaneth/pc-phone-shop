# Repair intake and billing

Receive a device in **Repairs**. Choose an existing customer or enter a name and phone to create a normal customer account. An existing account with the same phone number is reused. Record the device model, serial or IMEI, reported fault, condition, accessories, technician and labour charge. Amounts are saved in minor currency units.

Statuses are Received, Diagnosing, In progress, Ready, Collected and Cancelled. Updates require the current job version so simultaneous edits cannot overwrite each other. Collected and Cancelled jobs cannot be reopened.

For a quick sale, click the parts directly and choose **Add repair charge** in the cart only if labour is charged. Parts-only sales need no repair job or labour line. For tracked jobs, use **Bill at POS** to transfer the job, customer and labour charge to the register. Add the actual spare parts to that same invoice. Retail and wholesale pricing remain available in POS. Creating an intake does not reserve or deduct parts. Stock moves only through the ordinary sale and return workflow.

All payments, including split payments and customer credit, belong to the ordinary POS invoice. Repair jobs have no independent payments or deposit ledger. Mark the job Collected only after its linked invoice has payment status Paid. Customer credit is recorded through the normal POS credit payment and customer balance.

Use **Open invoice** on an invoiced job to continue its ordinary POS payment or review the bill. The action is shown only when the matching invoice is available in the signed-in branch/customer view. Collected devices require a settled invoice with its paid amount, less refunds, covering the total. A refunded or inconsistent Paid flag cannot release a device.

**Job sheet** prints an intake/service record with the customer, device condition, accessories, technician and labour estimate. Parts and the final amount remain on the POS invoice; an intake sheet is not a payment receipt. **Export repairs** downloads the filtered job list as CSV. Spreadsheet formula-like text is escaped in this export.

An invoiced job cannot change its customer, device details or labour charge, or replace its invoice. Collected and Cancelled job records are read-only. Cancel the linked invoice before cancelling an invoiced repair. Use the usual sales and returns workflow for invoice corrections and refunds.

If a job changes on another register while its editor is open, the screen offers **Load latest job** and prevents saving the older version. Loading the current job replaces the unsaved editor values.

## Data and integration

- Record kind: `repairJob`; bootstrap field: `repairJobs`.
- `POST /repairs/jobs`: `branchId`, optional `commandId`, optional `customerId`, `customerName`, `customerPhone`, `device`, `serial`, `issue`, `accessories`, `labourCharge`, `technician`. New jobs start Received.
- `PATCH /repairs/jobs/:id`: `branchId`, `expectedVersion`, optional `commandId` and changed fields, `status`, or `invoiceOrderId`. Successful writes increment `version`.
- Both mutations return `{ok: true, repairJob}`. Owner, manager and cashier roles can manage their permitted branch.
- The register handoff is session storage key `tech-repair-bill` with `{jobId, customerId, labourCharge, description}`. This is a convenience handoff, not authoritative billing data. Checkout must read and validate the current job again.
- The ordinary order carries `repairJobId`, and the repair carries `invoiceOrderId`; POS creates those links atomically with its invoice. A manual link is accepted only if the order already refers to that repair, branch and customer.
- Repair records are included in normal backups and synchronisation. No separate storage or financial ledger is needed.
