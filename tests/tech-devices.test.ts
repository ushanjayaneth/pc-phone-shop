import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalDatabase,LocalStore} from '../src/lib/local/db';
import {handleDevices,markDevicesSold} from '../src/lib/local/devices';
import {handleCatalog} from '../src/lib/local/catalog';
import {electronicSale,warrantyUntil,type DeviceUnit} from '../shared/electronics';
import type {InventoryItem,MenuItem,Purchase,Supplier,User} from '../shared/types';

const owner:User={id:'device-owner',name:'Device Owner',role:'owner',branchId:null,initials:'DO'};
const product:MenuItem={id:'phone-model',name:'Phone model',nameSi:'',description:'',categoryId:'phones',price:7500000,
  cost:5000000,image:'',available:true,stockMode:'prepared',saleUnit:'pcs',tracking:'serial',warrantyMonths:12,preparationMinutes:0};
const intake={branchId:'device-b1',menuItemId:product.id,serial:' phone-001 ',imei:'123456789012345',imei2:'',condition:'new',
  color:'Black',specification:'128GB',unitCost:5000000,warrantyMonths:12,supplierId:null,purchaseReference:''};
async function fixture() {
  const db=new LocalDatabase(`tech-devices-${crypto.randomUUID()}`),store=new LocalStore(db);
  for (const id of ['device-b1','device-b2']) await store.put('branch',{id,name:id});
  await store.put('menu',product);
  await store.put('supplier',{id:'device-supplier',name:'Phone Supplier',phone:'',email:'',balance:0});
  const request=(path:string,body:unknown,method='POST',user=owner)=>({path,body,method,user,store:new LocalStore(db),query:new URLSearchParams()});
  const call=(path:string,body:unknown,method='POST',user=owner)=>db.transaction('rw',db.records,
    async()=>await handleDevices(request(path,body,method,user))) as Promise<{ok:boolean;unit:DeviceUnit}>;
  const catalog=<T=unknown>(path:string,body:unknown,method='POST',user=owner)=>db.transaction('rw',db.records,
    async()=>await handleCatalog(request(path,body,method,user))) as Promise<T>;
  const receive=(extra:Record<string,unknown>={})=>call('/devices/units',{...intake,...extra});
  const stock=async()=> (await store.list<InventoryItem>('inventory','device-b1')).find(item=>item.menuItemId===product.id)!;
  return {db,store,request,call,catalog,receive,stock,close:()=>db.delete()};
}

test('receiving serial units derives stock and average cost without supplier debt for opening stock',async()=>{
  const f=await fixture();try{
    const first=(await f.receive()).unit;
    assert.equal(first.serial,'PHONE-001');assert.equal(first.status,'in-stock');
    await f.receive({serial:'phone-002',imei:'223456789012345',unitCost:6000000});
    assert.equal((await f.stock()).quantity,2);assert.equal((await f.stock()).unitCost,5500000);
    assert.equal((await f.store.list('purchase')).length,0);
    assert.equal((await f.store.get<Supplier>('supplier','device-supplier'))?.balance,0);
    assert.equal((await f.store.list('deviceEvent')).length,2);
  }finally{await f.close();}
});

test('supplier receipts record exactly one purchase per unit and reject missing references atomically',async()=>{
  const f=await fixture();try{
    await assert.rejects(f.receive({supplierId:'device-supplier'}));
    assert.equal((await f.store.list('deviceUnit')).length,0);assert.equal((await f.store.list('inventory')).length,0);
    const unit=(await f.receive({supplierId:'device-supplier',purchaseReference:'INV-100'})).unit;
    const purchases=await f.store.list<Purchase>('purchase');
    assert.equal(purchases.length,1);assert.equal(purchases[0].total,intake.unitCost);assert.equal(purchases[0].lines[0].quantity,1);
    assert.equal((await f.store.get<Supplier>('supplier','device-supplier'))?.balance,intake.unitCost);
    assert.equal(unit.purchaseReference,'INV-100');assert.equal((await f.store.list('supplierPayment')).length,0);
  }finally{await f.close();}
});

test('serial and either IMEI stay unique across branches and failed receipts leave counts unchanged',async()=>{
  const f=await fixture();try{
    await f.receive({imei2:'323456789012345'});
    await assert.rejects(f.receive({serial:'PHONE-001',imei:'423456789012345',branchId:'device-b2'}),{code:'DUPLICATE_SERIAL'});
    await assert.rejects(f.receive({serial:'different',imei:'323456789012345',branchId:'device-b2'}),{code:'DUPLICATE_IMEI'});
    await assert.rejects(f.receive({serial:'different',imei:'423456789012345',imei2:'123456789012345'}),{code:'DUPLICATE_IMEI'});
    assert.equal((await f.stock()).quantity,1);assert.equal((await f.store.list('deviceUnit')).length,1);
  }finally{await f.close();}
});

test('device edits and writeoff/recovery reject stale versions and maintain unit cost and counts',async()=>{
  const f=await fixture();try{
    const unit=(await f.receive({condition:'refurbished',warrantyMonths:6,specification:'256GB / inspected'})).unit;
    const updated=(await f.call(`/devices/units/${unit.id}`,{branchId:unit.branchId,expectedUpdatedAt:unit.updatedAt,color:'Blue',unitCost:6000000},'PATCH')).unit;
    assert.equal(updated.color,'Blue');assert.equal((await f.stock()).unitCost,6000000);
    assert.equal(updated.serial,unit.serial);assert.equal(updated.imei,unit.imei);assert.equal(updated.condition,'refurbished');
    assert.equal(updated.warrantyMonths,6);assert.equal(updated.specification,'256GB / inspected');
    await assert.rejects(f.call(`/devices/units/${unit.id}`,{branchId:unit.branchId,expectedUpdatedAt:unit.updatedAt,color:'Red'},'PATCH'),{code:'DEVICE_VERSION_CONFLICT'});
    const damaged=(await f.call(`/devices/units/${unit.id}/writeoff`,{branchId:unit.branchId,expectedUpdatedAt:updated.updatedAt,reason:'Water damage'})).unit;
    assert.equal(damaged.status,'damaged');assert.equal((await f.stock()).quantity,0);
    await assert.rejects(f.call(`/devices/units/${unit.id}/writeoff`,{branchId:unit.branchId,expectedUpdatedAt:updated.updatedAt,reason:'Repeated writeoff'}),{code:'DEVICE_STATUS_CONFLICT'});
    const restored=(await f.call(`/devices/units/${unit.id}/recover`,{branchId:unit.branchId,expectedUpdatedAt:damaged.updatedAt,reason:'Device repaired and inspected'})).unit;
    assert.equal(restored.status,'in-stock');assert.equal((await f.stock()).quantity,1);assert.equal((await f.stock()).unitCost,6000000);
  }finally{await f.close();}
});

test('sale selection captures per-device cost and physical return does not issue a monetary refund',async()=>{
  const f=await fixture();try{
    const unit=(await f.receive()).unit;
    assert.equal(electronicSale(product,{quantity:1},[unit],intake.branchId).code,'DEVICE_SELECTION_REQUIRED');
    assert.equal(electronicSale(product,{quantity:2,deviceIds:[unit.id,unit.id]},[unit],intake.branchId).code,'DEVICE_SELECTION_REQUIRED');
    assert.equal(electronicSale(product,{quantity:1,deviceIds:[unit.id]},[unit],'device-b2').code,'DEVICE_UNAVAILABLE');
    assert.equal(electronicSale(product,{quantity:1,deviceIds:[unit.id]},[unit],intake.branchId).totalCost,intake.unitCost);
    const soldAt='2026-01-31T12:00:00.000Z';
    const captured=await f.db.transaction('rw',f.db.records,async()=>await markDevicesSold(f.request('',{}),[unit],'device-order',soldAt));
    assert.equal(captured[0].warrantyUntil,'2027-01-31');
    const stock=await f.stock();await f.store.put('inventory',{...stock,quantity:0});
    const sold=(await f.store.get<DeviceUnit>('deviceUnit',unit.id))!;
    assert.equal(electronicSale(product,{quantity:1,deviceIds:[unit.id]},[sold],intake.branchId).code,'DEVICE_UNAVAILABLE');
    await f.store.put('order',{id:'device-order',branchId:intake.branchId,refunded:0});
    const returned=(await f.call(`/devices/units/${unit.id}/return`,{branchId:unit.branchId,expectedUpdatedAt:sold.updatedAt,reason:'Customer returned unopened unit',restock:true})).unit;
    assert.equal(returned.status,'in-stock');assert.equal(returned.orderId,null);assert.equal(returned.warrantyUntil,null);assert.equal((await f.stock()).quantity,1);
    assert.equal((await f.store.get<{refunded:number}>('order','device-order'))?.refunded,0);
    assert.equal((await f.store.list('payment')).length,0);assert.equal((await f.store.list('creditEntry')).length,0);
    const events=await f.store.list<{type:string;orderId:string}>('deviceEvent');
    assert.ok(events.some(event=>event.type==='returned' && event.orderId==='device-order'));
  }finally{await f.close();}
});

test('damaged returns stay out of sale stock and cashier mutations are denied',async()=>{
  const f=await fixture();try{
    const cashier:User={...owner,role:'cashier',branchId:intake.branchId};
    await assert.rejects(f.call('/devices/units',intake,'POST',cashier),{code:'FORBIDDEN'});
    const unit=(await f.receive()).unit;
    const sold:DeviceUnit={...unit,status:'sold',orderId:'device-order',soldAt:'2026-01-31T12:00:00.000Z',warrantyUntil:'2027-01-31'};
    await f.store.put('deviceUnit',sold);await f.store.put('inventory',{...await f.stock(),quantity:0});
    const returned=(await f.call(`/devices/units/${unit.id}/return`,{branchId:unit.branchId,expectedUpdatedAt:sold.updatedAt,reason:'Returned with cracked display',restock:false})).unit;
    assert.equal(returned.status,'damaged');assert.equal((await f.stock()).quantity,0);assert.equal(returned.orderId,'device-order');
    await assert.rejects(f.call(`/devices/units/${unit.id}/return`,{branchId:unit.branchId,expectedUpdatedAt:returned.updatedAt,reason:'Repeat return',restock:true}),{code:'DEVICE_NOT_SOLD'});
  }finally{await f.close();}
});

test('month-end warranty and reload/bill reference validation follow the shop workflow',()=>{
  assert.equal(warrantyUntil('2026-01-31T12:00:00.000Z',1),'2026-02-28');
  assert.equal(warrantyUntil('2027-12-31T12:00:00.000Z',2),'2028-02-29');
  assert.equal(warrantyUntil('2026-01-31T12:00:00.000Z',0),null);
  const service={id:'reload',tracking:'service',flexibleService:true,serviceKind:'reload',cost:0};
  assert.equal(electronicSale(service,{quantity:1,service:{amount:100000,phone:'',reference:''}},[],intake.branchId).code,'SERVICE_PHONE_REQUIRED');
  assert.equal(electronicSale(service,{quantity:2,service:{amount:100000,phone:'0771234567',reference:''}},[],intake.branchId).code,'SERVICE_QUANTITY');
  assert.equal(electronicSale({...service,serviceKind:'bill-payment'},{quantity:1,service:{amount:100000,phone:'',reference:''}},[],intake.branchId).code,'SERVICE_REFERENCE_REQUIRED');
  const sale=electronicSale(service,{quantity:1,service:{amount:100000,cost:97000,phone:'0771234567',reference:''}},[],intake.branchId);
  assert.equal(sale.price,100000);assert.equal(sale.totalCost,97000);
});

test('generic serial stock counts, costs, wastage and adjustments are rejected without any writes',async()=>{
  const f=await fixture();try{
    await f.receive();const stock=await f.stock(),before=await f.db.records.toArray();
    for(const [path,body,method] of [
      ['/inventory/adjust',{branchId:intake.branchId,itemId:stock.id,quantity:1,reason:'Extra counted stock'},'POST'],
      ['/inventory/adjust',{branchId:intake.branchId,itemId:stock.id,quantity:-1,reason:'Missing device'},'POST'],
      ['/inventory/wastage',{branchId:intake.branchId,itemId:stock.id,quantity:1,reason:'Damaged device'},'POST'],
      [`/inventory/${stock.id}`,{branchId:intake.branchId,quantity:2,expectedQuantity:1,reason:'New count'},'PATCH'],
      [`/inventory/${stock.id}`,{branchId:intake.branchId,unitCost:123,reason:'Generic cost edit'},'PATCH'],
    ] as const){
      await assert.rejects(f.catalog(path,body,method),{code:'SERIAL_STOCK_REQUIRED'});
      assert.deepEqual(await f.db.records.toArray(),before);
    }
    await f.catalog(`/inventory/${stock.id}`,{branchId:intake.branchId,minimum:2},'PATCH');
    assert.equal((await f.stock()).minimum,2);assert.equal((await f.stock()).quantity,1);assert.equal((await f.stock()).unitCost,intake.unitCost);
  }finally{await f.close();}
});

test('serial inventory cannot create generic opening quantities, costs or non-piece stock',async()=>{
  const f=await fixture();try{
    const before=await f.db.records.toArray();
    const stock={branchId:intake.branchId,name:'Phone stock',category:'resale',unit:'pcs',quantity:0,unitCost:0,menuItemId:product.id};
    for(const extra of [{quantity:1},{unitCost:5000000},{category:'ingredient'},{unit:'box'}]){
      await assert.rejects(f.catalog('/inventory',{...stock,...extra}),{code:'SERIAL_STOCK_REQUIRED'});
      assert.deepEqual(await f.db.records.toArray(),before);
    }
    await f.catalog('/inventory',stock);await f.receive();
    assert.equal((await f.stock()).quantity,1);assert.equal((await f.store.list('inventory')).length,1);
  }finally{await f.close();}
});

test('a mixed purchase rolls back earlier accessory lines if a serial unit appears later',async()=>{
  const f=await fixture();try{
    await f.receive();const serialStock=await f.stock();
    const cable:InventoryItem={id:'cable-stock',branchId:intake.branchId,name:'Cable',nameSi:'Cable',category:'resale',unit:'pcs',
      quantity:3,minimum:1,unitCost:10000,supplierId:null,menuItemId:null,updatedAt:new Date().toISOString()};
    await f.store.put('inventory',cable);const before=await f.db.records.toArray();
    await assert.rejects(f.catalog('/purchases',{branchId:intake.branchId,supplierId:'device-supplier',invoiceNumber:'MIXED-1',
      lines:[{itemId:cable.id,quantity:2,unitCost:20000},{itemId:serialStock.id,quantity:1,unitCost:5000000}]}),{code:'SERIAL_STOCK_REQUIRED'});
    assert.deepEqual(await f.db.records.toArray(),before);
    assert.equal((await f.store.get<Supplier>('supplier','device-supplier'))?.balance,0);
    assert.equal((await f.store.list('purchase')).length,0);
  }finally{await f.close();}
});

test('legacy quantity tracking edits preserve stock while real tracking changes and serial production are blocked',async()=>{
  const f=await fixture();try{
    await f.store.put('category',{id:'phones',name:'Phones',nameSi:'',icon:'package'});
    const legacy:MenuItem={...product,id:'legacy-cable',name:'Legacy cable',tracking:undefined};await f.store.put('menu',legacy);
    const stock:InventoryItem={id:'legacy-stock',branchId:intake.branchId,name:'Legacy cable',nameSi:'',category:'resale',unit:'pcs',
      quantity:5,minimum:1,unitCost:10000,supplierId:null,menuItemId:legacy.id,updatedAt:new Date().toISOString()};await f.store.put('inventory',stock);
    const updated=await f.catalog<{item:MenuItem}>(`/menu/${legacy.id}`,{tracking:'quantity',brand:'Cable Brand'},'PATCH');
    assert.equal(updated.item.tracking,'quantity');assert.equal((await f.store.get<InventoryItem>('inventory',stock.id))?.quantity,5);
    const before=await f.db.records.toArray();
    await assert.rejects(f.catalog(`/menu/${legacy.id}`,{tracking:'serial'},'PATCH'),{code:'TRACKING_CONFLICT'});
    await assert.rejects(f.catalog(`/menu/${product.id}`,{stockMode:'untracked'},'PATCH'),/Serialized devices must track quantity in pieces/);
    await assert.rejects(f.catalog(`/menu/${product.id}`,{saleUnit:'box'},'PATCH'),/Serialized devices must track quantity in pieces/);
    await assert.rejects(f.catalog('/production',{branchId:intake.branchId,menuItemId:product.id,quantity:1}),{code:'SERIAL_STOCK_REQUIRED'});
    await assert.rejects(f.catalog(`/menu/${product.id}/recipe`,{ingredients:[{key:'ingredient-a',quantity:1}]},'PUT'),{code:'SERIAL_STOCK_REQUIRED'});
    assert.deepEqual(await f.db.records.toArray(),before);
    await f.store.put('menu',{...product,id:'service-item',name:'Labour',tracking:'service',stockMode:'untracked'});
    const beforeService=await f.db.records.toArray();
    await assert.rejects(f.catalog('/menu/service-item',{stockMode:'prepared'},'PATCH'),/Services must use no stock tracking/);
    await assert.rejects(f.catalog('/inventory',{branchId:intake.branchId,name:'Labour stock',category:'resale',unit:'pcs',quantity:0,unitCost:0,menuItemId:'service-item'}),{code:'SERVICE_STOCK_FORBIDDEN'});
    assert.deepEqual(await f.db.records.toArray(),beforeService);
  }finally{await f.close();}
});

test('failed unit edits and late writeoff ledger failures roll back device and stock changes',async()=>{
  const f=await fixture();try{
    const unit=(await f.receive()).unit;
    await f.receive({serial:'second-unit',imei:'223456789012345'});
    const before=await f.db.records.toArray();
    await assert.rejects(f.call(`/devices/units/${unit.id}`,{branchId:unit.branchId,expectedUpdatedAt:unit.updatedAt,serial:'second-unit',unitCost:1},'PATCH'),{code:'DUPLICATE_SERIAL'});
    assert.deepEqual(await f.db.records.toArray(),before);
    const stock=await f.stock();await f.store.put('inventory',{...stock,quantity:0});const inconsistent=await f.db.records.toArray();
    await assert.rejects(f.call(`/devices/units/${unit.id}/writeoff`,{branchId:unit.branchId,expectedUpdatedAt:unit.updatedAt,reason:'Device is damaged'}),{code:'DEVICE_STOCK_CONFLICT'});
    assert.deepEqual(await f.db.records.toArray(),inconsistent);
  }finally{await f.close();}
});
