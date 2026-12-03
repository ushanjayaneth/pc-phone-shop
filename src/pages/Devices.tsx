import {useMemo, useState, type FormEvent} from 'react';
import {ArrowDownToLine, History, MonitorSmartphone, Plus, Search, ShieldCheck} from 'lucide-react';
import type {DeviceCondition, DeviceUnit} from '../../shared/electronics';
import type {MenuItem} from '../../shared/types';
import {usePOS} from '../lib/context';
import {useAdminAccess} from '../lib/admin-access';
import {sharedCloudSource} from '../lib/cloud-shared';
import {commandId, dateTime, money} from '../lib/format';
import {Modal, StatusBadge} from '../components/ui';

type Profile = {menuItemId:string;serial:string;imei:string;imei2:string;condition:DeviceCondition;color:string;
  specification:string;unitCost:string;supplierId:string;purchaseReference:string;warrantyMonths:string};
type Action = {unit:DeviceUnit;kind:'return'|'writeoff'|'recover'};
const emptyProfile = (product?:MenuItem):Profile => ({menuItemId:product?.id ?? '',serial:'',imei:'',imei2:'',
  condition:'new',color:'',specification:'',unitCost:String((product?.cost ?? 0)/100),supplierId:'',purchaseReference:'',
  warrantyMonths:String(product?.warrantyMonths ?? 0)});
const statusLabel = (status:DeviceUnit['status']) => status === 'in-stock' ? 'In stock' : status === 'damaged' ? 'Damaged / written off' : 'Sold';
function warrantyLabel(unit:DeviceUnit,today:string) {
  if (!unit.warrantyMonths) return 'No shop warranty';
  if (!unit.warrantyUntil) return `${unit.warrantyMonths} months from sale`;
  return `${unit.warrantyUntil >= today ? 'Active' : 'Expired'} · until ${unit.warrantyUntil}`;
}

export default function Devices() {
  const {data,branchId,mutate,refresh,notify,navigate} = usePOS();
  const admin = useAdminAccess(sharedCloudSource());
  const canManage = admin.unlocked && ['owner','manager','storekeeper'].includes(data.user.role);
  const canSeeCost = admin.unlocked && ['owner','manager','storekeeper','accountant'].includes(data.user.role);
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('all');
  const [dialog,setDialog] = useState(false);
  const [editing,setEditing] = useState<DeviceUnit|null>(null);
  const [profile,setProfile] = useState<Profile>(()=>emptyProfile());
  const [action,setAction] = useState<Action|null>(null);
  const [reason,setReason] = useState('');
  const [restock,setRestock] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [requestId,setRequestId] = useState(commandId);
  const products = data.menu.filter(item=>item.tracking === 'serial');
  const units = (data.deviceUnits ?? []).filter(unit=>unit.branchId === branchId);
  const today = new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Colombo'});
  const productsById = useMemo(()=>new Map(data.menu.map(item=>[item.id,item])),[data.menu]);
  const ordersById = useMemo(()=>new Map(data.orders.map(order=>[order.id,order])),[data.orders]);
  const customersById = useMemo(()=>new Map(data.customers.map(customer=>[customer.id,customer])),[data.customers]);
  const historyByDevice = useMemo(()=>{
    const result = new Map<string,NonNullable<typeof data.deviceEvents>>();
    for (const event of data.deviceEvents ?? []) {
      const rows = result.get(event.deviceId) ?? [];
      rows.push(event); result.set(event.deviceId,rows);
    }
    for (const rows of result.values()) rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    return result;
  },[data.deviceEvents]);
  const needle = query.trim().toLowerCase();
  const visible = units.filter(unit=>{
    if (filter === 'warranty-active' && !(unit.warrantyUntil && unit.warrantyUntil >= today)) return false;
    if (filter === 'warranty-expired' && !(unit.warrantyUntil && unit.warrantyUntil < today)) return false;
    if (!['all','warranty-active','warranty-expired'].includes(filter) && unit.status !== filter) return false;
    if (!needle) return true;
    const product=productsById.get(unit.menuItemId);
    const orderIds = new Set([unit.orderId,...(historyByDevice.get(unit.id) ?? []).map(event=>event.orderId)].filter(Boolean));
    const saleText = [...orderIds].map(id=>{
      const order=ordersById.get(id!); const customer=order?.customerId ? customersById.get(order.customerId) : undefined;
      return `${id} ${order?.number ?? ''} ${customer?.name ?? ''} ${customer?.phone ?? ''}`;
    }).join(' ');
    return `${unit.serial} ${unit.imei} ${unit.imei2} ${unit.color} ${unit.specification} ${unit.purchaseReference} ${product?.name ?? ''} ${product?.brand ?? ''} ${product?.model ?? ''} ${saleText} ${warrantyLabel(unit,today)}`.toLowerCase().includes(needle);
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const readonly = !canManage || Boolean(editing && editing.status !== 'in-stock');
  const set = <K extends keyof Profile>(key:K,value:Profile[K])=>setProfile(previous=>({...previous,[key]:value}));

  function open(unit?:DeviceUnit) {
    setEditing(unit ?? null); setError(''); setRequestId(commandId());
    setProfile(unit ? {menuItemId:unit.menuItemId,serial:unit.serial,imei:unit.imei,imei2:unit.imei2,condition:unit.condition,
      color:unit.color,specification:unit.specification,unitCost:String(unit.unitCost/100),supplierId:unit.supplierId ?? '',
      purchaseReference:unit.purchaseReference,warrantyMonths:String(unit.warrantyMonths)} : emptyProfile(products[0]));
    setDialog(true);
  }
  function startAction(unit:DeviceUnit,kind:Action['kind']) {
    setDialog(false); setAction({unit,kind}); setError('');setReason('');setRestock(true);setRequestId(commandId());
  }
  async function save(event:FormEvent) {
    event.preventDefault(); if (busy || readonly) return;
    if (!profile.serial.trim() && !profile.imei.trim()) {setError('Enter a serial number or a 15-digit IMEI.');return;}
    if (profile.imei2 && profile.imei2 === profile.imei) {setError('Both IMEI numbers must be different.');return;}
    if (!editing && profile.supplierId && !profile.purchaseReference.trim()) {setError('Enter the supplier invoice reference.');return;}
    setBusy(true);setError('');
    try {
      const values = {commandId:requestId,branchId,serial:profile.serial.trim(),imei:profile.imei.trim(),imei2:profile.imei2.trim(),
        condition:profile.condition,color:profile.color,specification:profile.specification,
        ...(canSeeCost ? {unitCost:Math.round(Number(profile.unitCost || 0)*100)} : {}),warrantyMonths:Number(profile.warrantyMonths || 0)};
      await mutate(editing ? `/devices/units/${editing.id}` : '/devices/units',
        editing ? {...values,expectedUpdatedAt:editing.updatedAt} : {...values,menuItemId:profile.menuItemId,
          supplierId:profile.supplierId || null,purchaseReference:profile.purchaseReference},editing ? 'PATCH' : 'POST');
      await refresh();notify(editing ? 'Device details updated' : 'Device received');setDialog(false);
    } catch(cause) {setError(cause instanceof Error ? cause.message : 'Unable to save this device.');}
    finally {setBusy(false);}
  }
  async function applyAction(event:FormEvent) {
    event.preventDefault(); if (!action || busy) return;
    setBusy(true);setError('');
    try {
      await mutate(`/devices/units/${action.unit.id}/${action.kind}`,{commandId:requestId,branchId,
        expectedUpdatedAt:action.unit.updatedAt,reason:reason.trim(),...(action.kind === 'return' ? {restock} : {})});
      await refresh();notify(action.kind === 'return' ? 'Physical device return recorded' : action.kind === 'recover' ? 'Device restored to stock' : 'Device written off');setAction(null);
    } catch(cause) {setError(cause instanceof Error ? cause.message : 'Unable to update this device.');}
    finally {setBusy(false);}
  }
  const input = (label:string,key:keyof Profile,extra:{type?:string;maxLength?:number;min?:number;max?:number;step?:number;pattern?:string;inputMode?:'numeric'|'decimal'}={})=>
    <label className="field"><span>{label}</span><input className="input" aria-label={label} value={profile[key]} disabled={readonly || busy}
      onChange={event=>set(key,event.target.value as never)} {...extra}/></label>;

  return <div className="management-page staff-workspace">
    <header className="page-heading"><div><div className="eyebrow">INDIVIDUAL DEVICE REGISTER</div><h1>Devices & warranties<span className="heading-period">.</span></h1>
      <p className="page-subtitle">Find every serial and IMEI, its sale and its shop warranty.</p></div>
      {canManage && <button className="button button-primary" disabled={!products.length} onClick={()=>open()}><Plus size={16}/>Receive device</button>}</header>
    <div className="staff-metrics" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))'}}>
      <div className="panel"><MonitorSmartphone size={19}/><span>In stock</span><strong>{units.filter(unit=>unit.status==='in-stock').length}</strong></div>
      <div className="panel"><ArrowDownToLine size={19}/><span>Sold devices</span><strong>{units.filter(unit=>unit.status==='sold').length}</strong></div>
      <div className="panel"><ShieldCheck size={19}/><span>Active warranties</span><strong>{units.filter(unit=>unit.warrantyUntil && unit.warrantyUntil>=today).length}</strong></div>
      <div className="panel"><span>Damaged / written off</span><strong>{units.filter(unit=>unit.status==='damaged').length}</strong></div>
    </div>
    {canManage && !products.length && <div className="panel tech-section"><p>Add a product with serial / IMEI tracking before receiving individual units.</p><button className="button button-ghost" onClick={()=>navigate('products')}>Open products</button></div>}
    <section className="panel tech-section"><div className="tech-section-heading"><div><h2>Device register</h2><p>Stock shown for {data.branch.name}. Warranty begins when the sale is confirmed.</p></div>
      <label className="field"><span><Search size={14}/> Search devices</span><input className="input" aria-label="Search devices" placeholder="Serial, IMEI, phone, model, order or warranty" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <label className="field"><span>Status</span><select className="select" aria-label="Filter device status" value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="all">All devices</option><option value="in-stock">In stock</option><option value="sold">Sold</option><option value="damaged">Damaged / written off</option><option value="warranty-active">Active warranty</option><option value="warranty-expired">Expired warranty</option></select></label></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Product / device</th><th>Serial / IMEI</th><th>Status</th><th>Sale / customer</th><th>Warranty</th>{canSeeCost && <th>Unit cost</th>}<th>Actions</th></tr></thead>
      <tbody>{visible.map(unit=>{const product=productsById.get(unit.menuItemId);const order=unit.orderId ? ordersById.get(unit.orderId) : undefined;const customer=order?.customerId ? customersById.get(order.customerId) : undefined;
        return <tr key={unit.id}><td><strong>{product?.name ?? 'Archived product'}</strong><small className="staff-subline">{[product?.brand,product?.model,unit.color].filter(Boolean).join(' / ')}</small><small className="staff-subline">{unit.condition} {unit.specification && `· ${unit.specification}`}</small></td>
        <td><strong>{unit.serial || 'No serial'}</strong><small className="staff-subline">{unit.imei || 'No IMEI'}{unit.imei2 && ` / ${unit.imei2}`}</small></td><td><StatusBadge status={unit.status}/></td>
        <td>{order?.number ?? (unit.orderId ? unit.orderId : 'Not sold')}<small className="staff-subline">{customer?.name}{customer?.phone && ` / ${customer.phone}`}</small>{unit.soldAt && <small className="staff-subline">{dateTime(unit.soldAt)}</small>}</td>
        <td>{warrantyLabel(unit,today)}</td>{canSeeCost && <td>{money(unit.unitCost)}</td>}<td><div className="staff-actions"><button className="button button-small" onClick={()=>open(unit)}>{canManage && unit.status==='in-stock' ? 'View / edit' : 'Details'}</button>
          {canManage && unit.status==='sold' && <button className="button button-small" onClick={()=>startAction(unit,'return')}>Receive return</button>}
          {canManage && unit.status==='in-stock' && <button className="button button-small button-ghost" onClick={()=>startAction(unit,'writeoff')}>Write off</button>}
          {canManage && unit.status==='damaged' && <button className="button button-small" onClick={()=>startAction(unit,'recover')}>Restore stock</button>}</div></td></tr>;})}
        {!visible.length && <tr><td colSpan={canSeeCost ? 7 : 6}>No devices match this view. {canManage ? 'Receive individual units or try another search.' : 'Try another serial, model or order.'}</td></tr>}</tbody></table></div>
    </section>
    {dialog && <Modal title={editing ? 'Device details' : 'Receive device'} subtitle={editing ? `${statusLabel(editing.status)} · ${data.branch.name}` : 'Register one physical unit. Its serial or IMEI must be unique across the shop.'} onClose={()=>{if(!busy)setDialog(false);}}>
      <form className="staff-form" onSubmit={save}>
        <label className="field staff-full"><span>Product / model</span><select className="select" aria-label="Device product" required value={profile.menuItemId} disabled={Boolean(editing) || busy || readonly}
          onChange={event=>{const product=productsById.get(event.target.value);setProfile(previous=>({...previous,menuItemId:event.target.value,unitCost:String((product?.cost ?? 0)/100),warrantyMonths:String(product?.warrantyMonths ?? 0)}));}}>
          <option value="">Select a serialized product</option>{products.map(product=><option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
        {input('Serial number','serial',{maxLength:160})}{input('IMEI','imei',{maxLength:15,pattern:'[0-9]{15}',inputMode:'numeric'})}{input('IMEI 2 (optional)','imei2',{maxLength:15,pattern:'[0-9]{15}',inputMode:'numeric'})}
        <label className="field"><span>Condition</span><select className="select" aria-label="Device condition" value={profile.condition} disabled={readonly || busy} onChange={event=>set('condition',event.target.value as DeviceCondition)}><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></select></label>
        {input('Colour','color',{maxLength:60})}{input('Warranty (months)','warrantyMonths',{type:'number',min:0,max:120,step:1})}
        {canSeeCost && input('Device purchase cost (LKR)','unitCost',{type:'number',min:0,max:10000000,step:0.01})}
        <label className="field staff-full"><span>Specification / storage / notes</span><textarea className="input" aria-label="Device specification" rows={2} maxLength={500} value={profile.specification} disabled={readonly || busy} onChange={event=>set('specification',event.target.value)}/></label>
        {(canManage || canSeeCost) && <>
          <label className="field"><span>Supplier</span><select className="select" aria-label="Device supplier" value={profile.supplierId} disabled={Boolean(editing) || readonly || busy} onChange={event=>set('supplierId',event.target.value)}><option value="">Opening stock / no supplier</option>{data.suppliers.map(supplier=><option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
          <label className="field"><span>Supplier invoice / purchase reference</span><input className="input" aria-label="Device purchase reference" maxLength={160} required={Boolean(profile.supplierId)} value={profile.purchaseReference} disabled={Boolean(editing) || readonly || busy} onChange={event=>set('purchaseReference',event.target.value)}/></label>
        </>}
        {!editing && <p className="staff-full muted">{profile.supplierId ? 'Receiving records a supplier purchase and increases the supplier balance by this unit’s cost. Record supplier payments separately.' : 'Opening stock adds this device without creating a supplier payable.'}</p>}
        {editing && <div className="staff-full"><p><ShieldCheck size={15}/> {warrantyLabel(editing,today)}</p><h3><History size={15}/> Device history</h3>
          {(historyByDevice.get(editing.id) ?? []).map(event=><p key={event.id}><strong>{event.type.replaceAll('-',' ')}</strong> · {dateTime(event.createdAt)}<small className="staff-subline">{event.note}{event.orderId && ` / ${ordersById.get(event.orderId)?.number ?? event.orderId}`}</small></p>)}
          {!(historyByDevice.get(editing.id)?.length) && <p className="muted">No history is available in this snapshot.</p>}</div>}
        {error && <div className="error-message staff-full" role="alert">{error}</div>}
        <div className="form-actions staff-full"><button type="button" className="button button-ghost" disabled={busy} onClick={()=>setDialog(false)}>{readonly ? 'Close' : 'Cancel'}</button>{!readonly && <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save device' : 'Receive device'}</button>}</div>
      </form>
    </Modal>}
    {action && <Modal title={action.kind==='return' ? 'Receive a physical return' : action.kind==='recover' ? 'Restore device to stock' : 'Write off device'} subtitle={`${productsById.get(action.unit.menuItemId)?.name ?? 'Device'} / ${action.unit.serial || action.unit.imei}`} onClose={()=>{if(!busy)setAction(null);}}>
      <form onSubmit={applyAction}><p>{action.kind==='return' ? 'This records the physical device only. Process any monetary refund separately in Sales history.' : action.kind==='recover' ? 'Confirm this device is usable and available for sale again.' : 'Remove this unit from sellable stock. Its serial and history remain recorded.'}</p>
        {action.kind==='return' && <label className="field"><span>Returned device condition</span><select className="select" aria-label="Return stock treatment" value={restock ? 'restock' : 'damaged'} disabled={busy} onChange={event=>setRestock(event.target.value==='restock')}><option value="restock">Usable — return to available stock</option><option value="damaged">Damaged — keep out of available stock</option></select></label>}
        <label className="field"><span>Reason</span><textarea className="input" aria-label="Device adjustment reason" required minLength={3} maxLength={500} rows={3} value={reason} disabled={busy} onChange={event=>setReason(event.target.value)}/></label>
        {error && <div className="error-message" role="alert">{error}</div>}
        <div className="form-actions"><button type="button" className="button button-ghost" disabled={busy} onClick={()=>setAction(null)}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : action.kind==='return' ? 'Record physical return' : action.kind==='recover' ? 'Restore stock' : 'Write off device'}</button></div>
      </form>
    </Modal>}
  </div>;
}
