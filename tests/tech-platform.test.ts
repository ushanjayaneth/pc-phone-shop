import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app';
import {monitorCommand} from '../server/monitor/engine';
import {applyOfflineCommit,offlineCommitSchema} from '../server/monitor/offline';
import {recordKey,type Projection} from '../server/monitor/store';
import type {OfflineCloudCommit} from '../shared/offline-cloud';
import type {CloudChange} from '../shared/cloud-monitor';
import type {Order,Snapshot} from '../shared/types';
import type {DeviceUnit} from '../shared/electronics';
import {LocalDatabase} from '../src/lib/local/db';
import {createLocalApi,initializeLocalWorkspace} from '../src/lib/local/core';
import {buildBackupPayload,validateDeviceBackupPayload} from '../src/lib/local/backup';

const cid=()=>crypto.randomUUID();
async function hub(){
  const app=await createApp({databasePath:':memory:',seed:true});
  const login=await app.inject({method:'POST',url:'/api/login',payload:{pin:'1234'}});
  assert.equal(login.statusCode,200,login.body);
  const cookie=login.cookies.map(row=>`${row.name}=${row.value}`).join('; ');
  const call=async(path:string,body?:unknown,method='POST')=>{
    const result=await app.inject({method:(body===undefined?'GET':method) as any,url:'/api'+path,headers:{cookie},payload:body as any});
    const value=result.json();if(result.statusCode>=400)throw Object.assign(new Error(value.error),{code:value.code,status:result.statusCode});return value;
  };
  return {app,call,store:(app as any).store,close:()=>app.close()};
}
async function baseline():Promise<Projection>{
  const f=await hub();try{
    const timestamp=new Date().toISOString(),settings=JSON.parse(f.store.meta('settings'));
    const records=(f.store.db.prepare('SELECT kind,id,branch_id,data FROM records').all() as {kind:string;id:string;branch_id:string|null;data:string}[])
      .map(row=>({kind:row.kind as CloudChange['kind'],id:row.id,branchId:row.branch_id,value:JSON.parse(row.data)}));
    return {revision:1,source:{sourceId:'tech-test',workspaceId:'tech',businessName:'Tech Test',deviceName:'Shared',epoch:'tech',sequence:0,ready:true,shared:true,revoked:false,updatedAt:timestamp,lastSeenAt:timestamp,dataVersion:1},records:Object.fromEntries(records.map(row=>[recordKey(row.kind,row.id),row])),metadata:{settings,activeBranchId:'b1',deviceId:'tech'},commands:{}};
  }finally{await f.close();}
}
async function packet(projection:Projection,path:string,body:Record<string,unknown>,method='POST',deviceId='offline-a'){
  const local=structuredClone(projection);local.metadata.deviceId=deviceId;
  const transactionId=cid(),result=await monitorCommand(local,path,method,{...body,commandId:transactionId},new URLSearchParams()) as any;
  const changes=[...new Set([...Object.keys(local.records),...Object.keys(projection.records)])].filter(key=>JSON.stringify(local.records[key])!==JSON.stringify(projection.records[key])).map(key=>{const row=local.records[key]??projection.records[key];return {kind:row.kind,id:row.id,branchId:row.branchId,before:projection.records[key]?.value??null,after:local.records[key]?.value??null};});
  const commit:OfflineCloudCommit={sourceId:'tech-test',deviceId,transactionId,createdAt:new Date().toISOString(),path,method,offline:true,changes};
  offlineCommitSchema.parse(commit);return {commit,result};
}
function apply(projection:Projection,commit:OfflineCloudCommit){const next=structuredClone(projection);applyOfflineCommit(next,commit);return next;}

test('hub serialized invoices capture selected unit costs, preserve wholesale pricing and replay once',async()=>{
  const f=await hub();try{
    const before=await f.call('/bootstrap') as Snapshot,unit=before.deviceUnits!.find(row=>row.menuItemId==='tech-phone')!;
    const body={commandId:cid(),branchId:'b1',type:'takeaway',priceMode:'wholesale',lines:[{menuItemId:'tech-phone',quantity:1,deviceIds:[unit.id]}]};
    const first=await f.call('/orders',body),replay=await f.call('/orders',body);
    assert.deepEqual(replay,first);assert.equal(first.order.lines[0].unitPrice,6190000);assert.equal(first.order.lines[0].totalCost,unit.unitCost);
    assert.equal(first.order.lines[0].devices[0].deviceId,unit.id);assert.ok(first.order.lines[0].devices[0].warrantyUntil);
    const after=await f.call('/bootstrap') as Snapshot;
    assert.equal(after.orders.length,1);assert.equal(after.deviceUnits!.find(row=>row.id===unit.id)?.status,'sold');
    await assert.rejects(f.call('/orders',{...body,commandId:cid()}),{code:'DEVICE_UNAVAILABLE'});
    assert.equal((await f.call('/bootstrap')).orders.length,1);
  }finally{await f.close();}
});

test('hub variable communication services use entered prices and costs without stock changes',async()=>{
  const f=await hub();try{
    const stockBefore=f.store.list('inventory');
    const result=await f.call('/orders',{commandId:cid(),branchId:'b1',type:'takeaway',lines:[{menuItemId:'tech-reload',quantity:1,service:{amount:50000,cost:47500,phone:'0771234567',reference:'Provider A'}}]});
    assert.equal(result.order.total,50000);assert.equal(result.order.lines[0].unitCost,47500);
    assert.equal(result.order.lines[0].service.phone,'0771234567');assert.deepEqual(f.store.list('inventory'),stockBefore);
    await assert.rejects(f.call('/orders',{commandId:cid(),branchId:'b1',type:'takeaway',lines:[{menuItemId:'tech-reload',quantity:1,service:{amount:50000,phone:'',reference:''}}]}),{code:'SERVICE_PHONE_REQUIRED'});
  }finally{await f.close();}
});

test('hub device supplier receipts and edits are atomic and ordinary stock routes cannot bypass serial allocation',async()=>{
  const f=await hub();try{
    const body={commandId:cid(),branchId:'b1',menuItemId:'tech-phone',serial:'PLATFORM-NEW-1',imei:'881234567890123',unitCost:5000000,supplierId:'supplier-demo',purchaseReference:'PLATFORM-INV',warrantyMonths:6};
    const result=await f.call('/devices/units',body);assert.deepEqual(await f.call('/devices/units',body),result);
    assert.equal(f.store.list('purchase').length,1);assert.equal(f.store.get('supplier','supplier-demo').balance,5000000);
    const changed=await f.call(`/devices/units/${result.unit.id}`,{commandId:cid(),branchId:'b1',expectedUpdatedAt:result.unit.updatedAt,color:'Blue'},'PATCH');
    assert.equal(changed.unit.serial,result.unit.serial);assert.equal(changed.unit.warrantyMonths,6);
    const stock=f.store.list('inventory','b1').find((row:any)=>row.menuItemId==='tech-phone');
    await assert.rejects(f.call('/inventory/adjust',{commandId:cid(),branchId:'b1',itemId:stock.id,quantity:1,reason:'Try bypass'}),{code:'SERIAL_STOCK_REQUIRED'});
    await assert.rejects(f.call(`/inventory/${stock.id}`,{commandId:cid(),branchId:'b1',unitCost:1},'PATCH'),{code:'SERIAL_STOCK_REQUIRED'});
    assert.equal(f.store.get('inventory',stock.id).quantity,3);
  }finally{await f.close();}
});

test('cloud reconciliation accepts independent device receipts and keeps the available-unit average cost exact',async()=>{
  const initial=await baseline(),request={branchId:'b1',menuItemId:'tech-phone',unitCost:5000001,warrantyMonths:12};
  const first=await packet(initial,'/devices/units',{...request,serial:'CLOUD-A',imei:'881234567890111'});
  const second=await packet(initial,'/devices/units',{...request,serial:'CLOUD-B',imei:'881234567890222',unitCost:6000001},'POST','offline-b');
  let current=apply(initial,first.commit);current=apply(current,second.commit);
  const available=Object.values(current.records).filter(row=>row.kind==='deviceUnit'&&row.value.menuItemId==='tech-phone'&&row.value.status==='in-stock');
  const stock=current.records[recordKey('inventory','b1-prepared-tech-phone')].value;
  assert.equal(stock.quantity,4);assert.equal(stock.unitCost,Math.round(available.reduce((sum,row)=>sum+Number(row.value.unitCost),0)/4));
  const duplicate=await packet(initial,'/devices/units',{...request,serial:'CLOUD-A',imei:'881234567890333'},'POST','offline-c');
  assert.throws(()=>apply(current,duplicate.commit),{code:'DUPLICATE_SERIAL'});
});

test('cloud reconciliation rejects two disconnected sales of the same serial without creating another invoice',async()=>{
  const initial=await baseline(),body={branchId:'b1',type:'takeaway',lines:[{menuItemId:'tech-phone',quantity:1,deviceIds:['demo-phone-001']}]};
  const first=await packet(initial,'/orders',body),second=await packet(initial,'/orders',body,'POST','offline-b');
  const current=apply(initial,first.commit);
  assert.throws(()=>apply(current,second.commit),{code:'DEVICE_VERSION_CONFLICT'});
  assert.equal(Object.values(current.records).filter(row=>row.kind==='order').length,1);
  assert.equal(current.records[recordKey('inventory','b1-prepared-tech-phone')].value.quantity,1);
});

test('cloud device receipt can create its first stock row and supplier invoice together',async()=>{
  const initial=await baseline(),product={...initial.records[recordKey('menu','tech-phone')].value,id:'new-phone-model',name:'New phone model'};
  initial.records[recordKey('menu','new-phone-model')]={kind:'menu',id:'new-phone-model',branchId:null,value:product};
  const received=await packet(initial,'/devices/units',{branchId:'b1',menuItemId:'new-phone-model',serial:'NEW-MODEL-1',imei:'881234567890555',unitCost:4800000,supplierId:'supplier-demo',purchaseReference:'FIRST-INV'});
  const current=apply(initial,received.commit),stock=Object.values(current.records).find(row=>row.kind==='inventory'&&row.value.menuItemId==='new-phone-model')!;
  assert.equal(stock.value.quantity,1);assert.equal(stock.value.unitCost,4800000);
  assert.equal(current.records[recordKey('supplier','supplier-demo')].value.balance,4800000);
  assert.equal(Object.values(current.records).filter(row=>row.kind==='purchase').length,1);
});

test('cloud damaged returns preserve sale history and recovery restores one available serial',async()=>{
  const initial=await baseline();
  const sale=await packet(initial,'/orders',{branchId:'b1',type:'takeaway',lines:[{menuItemId:'tech-phone',quantity:1,deviceIds:['demo-phone-001']}]});
  let current=apply(initial,sale.commit),unit=current.records[recordKey('deviceUnit','demo-phone-001')].value;
  const returned=await packet(current,'/devices/units/demo-phone-001/return',{branchId:'b1',expectedUpdatedAt:unit.updatedAt,reason:'Screen damage on return',restock:false});
  current=apply(current,returned.commit);unit=current.records[recordKey('deviceUnit','demo-phone-001')].value;
  assert.equal(unit.status,'damaged');assert.equal(unit.orderId,sale.result.order.id);
  assert.equal(current.records[recordKey('inventory','b1-prepared-tech-phone')].value.quantity,1);
  const recovered=await packet(current,'/devices/units/demo-phone-001/recover',{branchId:'b1',expectedUpdatedAt:unit.updatedAt,reason:'Repaired and inspected'});
  current=apply(current,recovered.commit);unit=current.records[recordKey('deviceUnit','demo-phone-001')].value;
  assert.equal(unit.status,'in-stock');assert.equal(unit.orderId,null);
  assert.equal(current.records[recordKey('inventory','b1-prepared-tech-phone')].value.quantity,2);
});

test('technology backups preserve device history and reject altered serial ledgers and broken references',async()=>{
  const db=new LocalDatabase(`tech-backup-${cid()}`);try{
    await initializeLocalWorkspace({businessName:'Backup Tech',ownerName:'Backup Owner',pin:'98765432',demo:true},db);
    const api=createLocalApi(db);
    await api('/devices/units',{commandId:cid(),branchId:'b1',menuItemId:'tech-phone',serial:'BACKUP-PHONE',imei:'881234567890444',unitCost:5000000});
    const payload=await buildBackupPayload(db);
    assert.ok(payload.tables.records.some(row=>row.kind==='deviceEvent'));assert.deepEqual(validateDeviceBackupPayload(payload),payload);
    const count=structuredClone(payload),stock=count.tables.records.find(row=>row.kind==='inventory'&&row.value.menuItemId==='tech-phone')!;
    stock.value.quantity=999;assert.throws(()=>validateDeviceBackupPayload(count),/device ledger/);
    const reference=structuredClone(payload),unit=reference.tables.records.find(row=>row.kind==='deviceUnit')!;
    unit.value.menuItemId='missing-product';assert.throws(()=>validateDeviceBackupPayload(reference),/missing product/);
  }finally{await db.delete();}
});


test('repair parts and labour share one invoice with partial cash and a remaining loan',async()=>{
  const f=await hub();try{
    const intake=await f.call('/repairs/jobs',{commandId:cid(),branchId:'b1',customerName:'Repair Customer',customerPhone:'0771233344',device:'Customer phone',serial:'CUSTOMER-X',issue:'Broken display',accessories:'Case',labourCharge:250000,technician:'Tech A'});
    const job=intake.repairJob,stock=f.store.list('inventory').find((row:any)=>row.menuItemId==='tech-screen');
    assert.equal(stock.quantity,6);assert.equal(f.store.list('order').length,0);
    const body={commandId:cid(),branchId:'b1',type:'takeaway',repairJobId:job.id,customerId:job.customerId,priceMode:'retail',lines:[{menuItemId:'tech-screen',quantity:1},{menuItemId:'tech-labour',quantity:1,service:{amount:250000,cost:30000,phone:job.customerPhone,reference:`Repair ${job.id}`}}]};
    const invoice=await f.call('/orders',body);assert.equal(invoice.order.total,1100000);assert.equal(invoice.order.repairJobId,job.id);
    assert.equal(f.store.get('repairJob',job.id).invoiceOrderId,invoice.order.id);assert.equal(f.store.list('inventory').find((row:any)=>row.menuItemId==='tech-screen').quantity,5);
    await assert.rejects(f.call('/orders',{...body,commandId:cid()}),{code:'REPAIR_ALREADY_BILLED'});
    let order=(await f.call(`/orders/${invoice.order.id}/payments`,{commandId:cid(),expectedVersion:invoice.order.version,method:'cash',amount:300000,received:300000})).order;
    assert.equal(order.paid,300000);assert.equal(order.paymentStatus,'partial');
    order=(await f.call(`/orders/${order.id}/payments`,{commandId:cid(),expectedVersion:order.version,method:'credit',amount:800000,received:800000})).order;
    assert.equal(order.paymentStatus,'paid');assert.equal(f.store.get('customer',job.customerId).balance,800000);
    await f.call(`/customers/${job.customerId}/collections`,{commandId:cid(),branchId:'b1',amount:100000,method:'cash'});assert.equal(f.store.get('customer',job.customerId).balance,700000);
    const linked=f.store.get('repairJob',job.id);const collected=await f.call(`/repairs/jobs/${job.id}`,{commandId:cid(),branchId:'b1',expectedVersion:linked.version,status:'collected'},'PATCH');assert.equal(collected.repairJob.status,'collected');
  }finally{await f.close();}
});

test('offline repair checkout syncs reciprocal invoice and rejects competing invoice',async()=>{
  const start=await baseline();const intake=await packet(start,'/repairs/jobs',{branchId:'b1',customerName:'Cloud Repair',customerPhone:'0771122211',device:'Laptop',serial:'CUSTOMER-LAPTOP',issue:'Power failure',labourCharge:120000});
  const received=apply(start,intake.commit),job=intake.result.repairJob;
  const body={branchId:'b1',type:'takeaway',repairJobId:job.id,customerId:job.customerId,lines:[{menuItemId:'tech-labour',quantity:1,service:{amount:120000,reference:`Repair ${job.id}`,phone:job.customerPhone}}]};
  const first=await packet(received,'/orders',body,'POST','shop-a'),second=await packet(received,'/orders',body,'POST','shop-b');
  const current=apply(received,first.commit);assert.equal(current.records[recordKey('repairJob',job.id)].value.invoiceOrderId,first.result.order.id);
  assert.throws(()=>apply(current,second.commit),(error:any)=>error.code==='REPAIR_VERSION_CONFLICT');
});
