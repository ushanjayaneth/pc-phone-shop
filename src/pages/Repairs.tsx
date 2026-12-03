import {useState, type FormEvent} from 'react';
import {ArrowRight, Download, Plus, Printer, Search, Wrench} from 'lucide-react';
import type {Page} from '../../shared/types';
import {REPAIR_STATUSES, repairBillRequest, repairInvoiceSettled, repairStatusLabel, type RepairJob, type RepairStatus} from '../../shared/repairs';
import {usePOS} from '../lib/context';
import {Modal} from '../components/ui';
import {commandId, dateTime, money} from '../lib/format';

type IntakeForm = {customerId: string; customerName: string; customerPhone: string; device: string; serial: string;
  issue: string; accessories: string; labourCharge: string; technician: string; status: RepairStatus};
const emptyForm = (): IntakeForm => ({customerId: '', customerName: '', customerPhone: '', device: '', serial: '', issue: '',
  accessories: '', labourCharge: '0', technician: '', status: 'received'});

const escape = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character]!));

export default function Repairs({onNavigate, onOpenInvoice}: {onNavigate?: (page: Page) => void; onOpenInvoice?: (id: string) => void} = {}) {
  const {data, branchId, mutate, notify, navigate} = usePOS();
  const jobs = (data as typeof data & {repairJobs?: RepairJob[]}).repairJobs ?? [];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RepairStatus | 'active' | 'all'>('active');
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState<RepairJob | null>(null);
  const [form, setForm] = useState<IntakeForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestId, setRequestId] = useState(commandId);
  const set = <K extends keyof IntakeForm>(key: K, value: IntakeForm[K]) => setForm(previous => ({...previous, [key]: value}));
  const locked = Boolean(editing?.invoiceOrderId);
  const closed = editing?.status === 'collected' || editing?.status === 'cancelled';
  const readOnly = locked || closed;
  const latest = editing ? jobs.find(job => job.id === editing.id) : undefined;
  const stale = Boolean(editing && latest && latest.version !== editing.version);
  const invoice = editing?.invoiceOrderId ? data.orders.find(row => row.id === editing.invoiceOrderId && row.branchId === editing.branchId && row.customerId === editing.customerId && row.repairJobId === editing.id) : undefined;
  const canCollect = repairInvoiceSettled(invoice);
  const needle = query.trim().toLowerCase();
  const visible = jobs.filter(row => (filter === 'all' || filter === 'active' && row.status !== 'collected' && row.status !== 'cancelled' || row.status === filter)
    && (!needle || `${row.id} ${row.customerName} ${row.customerPhone} ${row.device} ${row.serial} ${row.technician}`.toLowerCase().includes(needle)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  function open(job?: RepairJob) {
    setEditing(job ?? null); setError(''); setRequestId(commandId());
    setForm(job ? {customerId: job.customerId, customerName: job.customerName, customerPhone: job.customerPhone,
      device: job.device, serial: job.serial, issue: job.issue, accessories: job.accessories,
      labourCharge: String(job.labourCharge / 100), technician: job.technician, status: job.status} : emptyForm());
    setDialog(true);
  }
  function selectCustomer(customerId: string) {
    const customer = data.customers.find(row => row.id === customerId);
    setForm(previous => ({...previous, customerId, customerName: customer?.name ?? '', customerPhone: customer?.phone ?? ''}));
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    if (stale) {setError('This job changed on another register. Load the latest job before saving.'); return;}
    setBusy(true); setError('');
    try {
      const values = {commandId: requestId, branchId, customerId: form.customerId || null,
        customerName: form.customerName, customerPhone: form.customerPhone, device: form.device, serial: form.serial,
        issue: form.issue, accessories: form.accessories, labourCharge: Math.round(Number(form.labourCharge || 0) * 100), technician: form.technician};
      await mutate(editing ? `/repairs/jobs/${editing.id}` : '/repairs/jobs',
        editing ? {...values, status: form.status, expectedVersion: editing.version} : values,
        editing ? 'PATCH' : 'POST');
      notify(editing ? 'Repair job updated' : 'Repair received'); setDialog(false);
    } catch (cause) {setError((cause as Error).message); setRequestId(commandId());}
    finally {setBusy(false);}
  }
  function bill(job: RepairJob) {
    try {
      sessionStorage.setItem('tech-repair-bill', JSON.stringify(repairBillRequest(job)));
      (onNavigate ?? navigate)('pos');
    } catch {notify('The repair could not be opened at POS. Allow browser storage and try again.', 'error');}
  }
  function exportJobs() {
    const field = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const rows: unknown[][] = [['Job ID', 'Received', 'Customer', 'Phone', 'Device', 'Serial / IMEI', 'Fault / condition', 'Accessories', 'Status', 'Technician', 'Labour (LKR)', 'Invoice'],
      ...visible.map(job => [job.id, job.createdAt, job.customerName, job.customerPhone, job.device, job.serial, job.issue, job.accessories, repairStatusLabel(job.status), job.technician, (job.labourCharge / 100).toFixed(2), data.orders.find(order => order.id === job.invoiceOrderId)?.number ?? job.invoiceOrderId ?? ''])];
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.map(field).join(',')).join('\r\n')], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = 'repair-jobs.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function printJob(job: RepairJob) {
    const win = window.open('', '_blank', 'width=820,height=950');
    if (!win) {notify('Allow popups to print the repair job sheet.', 'error'); return;}
    const order = data.orders.find(row => row.id === job.invoiceOrderId && row.branchId === job.branchId && row.customerId === job.customerId && row.repairJobId === job.id);
    const rows = [['Customer', job.customerName], ['Phone', job.customerPhone || 'Not supplied'], ['Device / model', job.device], ['Serial / IMEI', job.serial || 'Not recorded'], ['Reported fault / condition', job.issue], ['Included accessories', job.accessories || 'None recorded'], ['Technician', job.technician || 'Unassigned']];
    win.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Repair job ${escape(job.id)}</title><style>body{font:14px Arial,sans-serif;color:#1f2c36;max-width:760px;margin:38px auto;padding:0 25px;line-height:1.6}header{border-bottom:2px solid #263e50;padding-bottom:18px;margin-bottom:22px}h1{font-size:25px;margin:0 0 4px}h2{font-size:20px;margin:20px 0 7px}.muted{color:#627080;font-size:12px}.meta{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #dde4eb;white-space:pre-wrap;overflow-wrap:anywhere}th{width:32%;font-weight:500;color:#627080}.charge{padding:16px;border:1px solid #d9e2eb;border-radius:8px;margin-top:22px}.charge strong{font-size:20px;float:right}footer{margin-top:40px;display:flex;justify-content:space-between;gap:20px;font-size:12px}button{padding:10px 18px;margin-top:25px}@media print{body{margin:0;max-width:none}button{display:none}@page{size:A4;margin:18mm}}</style></head><body><header><h1>${escape(data.settings.businessName)}</h1><div class="muted">${escape(data.branch.name)} / Repair intake and service record</div></header><div class="meta"><div><b>${escape(job.id)}</b><br><span class="muted">Received ${escape(dateTime(job.createdAt))}</span></div><div><b>${escape(repairStatusLabel(job.status))}</b><br><span class="muted">Updated ${escape(dateTime(job.updatedAt))}</span></div></div><table>${rows.map(([label, value]) => `<tr><th>${escape(label)}</th><td>${escape(value)}</td></tr>`).join('')}</table><div class="charge">${order ? `POS invoice ${escape(order.number)}<strong>${escape(money(order.total))}</strong><p class="muted">${escape(order.paymentStatus)} / Parts, labour and all payments are recorded on the POS invoice.</p>` : `Labour estimate<strong>${escape(money(job.labourCharge))}</strong><p class="muted">Parts and the final bill total are confirmed separately on the POS invoice. This intake sheet is not a payment receipt.</p>`}</div><footer><div>Received by: ____________________</div><div>Customer signature: ____________________</div></footer><button onclick="window.print()">Print job sheet</button></body></html>`);
    win.document.close(); win.focus(); win.print();
  }
  const field = (label: string, key: keyof IntakeForm, extra: {type?: string; required?: boolean; minLength?: number; maxLength?: number; min?: number; max?: number; step?: number} = {}) =>
    <label className="field"><span>{label}</span><input className="input" aria-label={label} value={form[key]} disabled={readOnly || busy}
      onChange={event => set(key, event.target.value as never)} {...extra}/></label>;

  return <div className="management-page staff-workspace">
    <div className="page-heading"><div><div className="eyebrow">DEVICES IN YOUR CARE</div><h1>Repairs<span className="heading-period">.</span></h1>
      <p className="page-subtitle">Track each repair, then bill spare parts and labour together at POS.</p></div>
      <div className="staff-actions"><button className="button" onClick={exportJobs}><Download size={15}/> Export repairs</button><button className="button button-primary" onClick={() => open()}><Plus size={16}/> Receive device</button></div></div>
    <div className="staff-metrics">
      <div className="panel"><Wrench size={19}/><span>Active repairs</span><strong>{jobs.filter(row => row.status !== 'collected' && row.status !== 'cancelled').length}</strong></div>
      <div className="panel"><span>Ready for collection</span><strong>{jobs.filter(row => row.status === 'ready').length}</strong></div>
      <div className="panel"><span>Awaiting POS invoice</span><strong>{jobs.filter(row => !row.invoiceOrderId && row.status !== 'cancelled' && row.status !== 'collected').length}</strong></div>
    </div>
    <section className="panel tech-section"><div className="tech-section-heading"><div><h2>Repair jobs</h2><p>Intake never deducts stock. Add the actual parts to the repair invoice at POS.</p></div>
      <label className="field"><span><Search size={14}/> Search repairs</span><input className="input" aria-label="Search repairs" placeholder="Customer, phone, device or serial" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <label className="field"><span>Status</span><select className="select" aria-label="Filter repair status" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
        <option value="active">Active repairs</option><option value="all">All repairs</option>{REPAIR_STATUSES.map(status => <option key={status} value={status}>{repairStatusLabel(status)}</option>)}</select></label>
    </div><div className="table-scroll"><table className="data-table"><thead><tr><th>Customer / intake</th><th>Device / fault</th><th>Status / technician</th><th>Labour</th><th>Invoice / actions</th></tr></thead>
      <tbody>{visible.map(job => {const order = data.orders.find(row => row.id === job.invoiceOrderId && row.branchId === job.branchId && row.customerId === job.customerId && row.repairJobId === job.id); return <tr key={job.id}>
        <td><strong>{job.customerName}</strong><small className="staff-subline">{job.customerPhone || 'No phone'}</small><small className="staff-subline">{dateTime(job.createdAt)} / {job.id.slice(-8)}</small></td>
        <td><strong>{job.device}</strong><small className="staff-subline">{job.serial || 'No serial / IMEI recorded'}</small><small className="staff-subline">{job.issue}</small>{job.accessories && <small className="staff-subline">Accessories: {job.accessories}</small>}</td>
        <td>{repairStatusLabel(job.status)}<small className="staff-subline">{job.technician || 'Unassigned'}</small></td><td>{money(job.labourCharge)}</td>
        <td>{job.invoiceOrderId && <small className="staff-subline">{order?.number ?? job.invoiceOrderId} / {order?.paymentStatus ?? 'Invoice linked'}</small>}
          <div className="staff-actions"><button className="button button-small" onClick={() => open(job)}>View / edit</button><button className="button button-small" aria-label={`Print job sheet for ${job.customerName}`} onClick={() => printJob(job)}><Printer size={13}/> Job sheet</button>
            {order && onOpenInvoice && <button className="button button-small" onClick={() => onOpenInvoice(order.id)}>Open invoice <ArrowRight size={13}/></button>}
            {!job.invoiceOrderId && job.status !== 'cancelled' && job.status !== 'collected' && <button className="button button-small button-primary" onClick={() => bill(job)}>Bill at POS</button>}</div></td>
      </tr>;})}{!visible.length && <tr><td colSpan={5}>No repair jobs match this view. Receive a device to start an intake.</td></tr>}</tbody></table></div></section>
    {dialog && <Modal title={editing ? 'Repair job' : 'Receive a repair'} subtitle={editing ? `Job ${editing.id.slice(-8)} / ${dateTime(editing.createdAt)}` : 'Record the device condition, reported fault and included accessories.'}
      onClose={() => {if (!busy) setDialog(false);}}><form className="staff-form" onSubmit={save}>
      {stale && <div className="notice-banner staff-full" role="status"><span>This repair changed on another register. Load the latest details before editing.</span><button className="button button-small" type="button" disabled={busy} onClick={() => latest && open(latest)}>Load latest job</button></div>}
      <label className="field staff-full"><span>Customer account</span><select className="select" aria-label="Repair customer account" value={form.customerId} disabled={readOnly || busy} onChange={event => selectCustomer(event.target.value)}>
        <option value="">Create a customer account</option>{data.customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` / ${customer.phone}` : ''}</option>)}</select></label>
      {field('Customer name', 'customerName', {required: true, minLength: 2, maxLength: 120})}
      {field('Phone number', 'customerPhone', {type: 'tel', maxLength: 30})}
      {field('Device / model', 'device', {required: true, minLength: 2, maxLength: 160})}
      {field('Serial number / IMEI', 'serial', {maxLength: 160})}
      <label className="field staff-full"><span>Reported fault / device condition</span><textarea className="input" aria-label="Reported fault / device condition" rows={3} required minLength={2} maxLength={2000}
        disabled={readOnly || busy} value={form.issue} onChange={event => set('issue', event.target.value)}/></label>
      {field('Included accessories', 'accessories', {maxLength: 1000})}
      {field('Labour charge (LKR)', 'labourCharge', {type: 'number', required: true, min: 0, max: 10000000, step: 0.01})}
      <label className="field"><span>Technician</span><input className="input" aria-label="Repair technician" maxLength={120} value={form.technician} disabled={busy || closed} onChange={event => set('technician', event.target.value)}/></label>
      {editing && <label className="field"><span>Repair status</span><select className="select" aria-label="Repair status" value={form.status} disabled={busy || closed} onChange={event => set('status', event.target.value as RepairStatus)}>
        {REPAIR_STATUSES.map(status => <option key={status} value={status} disabled={status === 'collected' && !canCollect || status === 'cancelled' && Boolean(invoice) && invoice?.status !== 'cancelled'}>{repairStatusLabel(status)}</option>)}</select></label>}
      <p className="tech-note staff-full">Labour and spare parts are charged on the same POS invoice. Record payment there, including customer credit. A device can be marked collected after its invoice is settled. Closed jobs are read-only.</p>
      {editing?.invoiceOrderId && <p className="tech-note staff-full">Invoice {invoice?.number ?? editing.invoiceOrderId}: {invoice?.paymentStatus ?? 'linked'}. Customer, device details and labour are fixed after invoicing.</p>}
      {error && <div className="error-message staff-full" role="alert">{error}</div>}
      <div className="form-actions staff-full"><button className="button" type="button" disabled={busy} onClick={() => setDialog(false)}>Close</button>
        <button className="button button-primary" disabled={busy || closed || stale}>{busy ? 'Saving...' : editing ? 'Save repair' : 'Receive device'}</button></div>
    </form></Modal>}
  </div>;
}
