import {z} from 'zod';
import type {DeviceUnit,DeviceEvent,SoldDevice} from '../../../shared/electronics.js';
import {normalizedSerial,warrantyUntil} from '../../../shared/electronics.js';
import type {InventoryItem,MenuItem,Purchase,Supplier} from '../../../shared/types.js';
import {now,uid,permitLocal,scopeLocal,requireLocal,type LocalRequest} from './types.js';

const id=z.string().min(1).max(160),money=z.number().int().min(0).max(1_000_000_000),text=z.string().trim().max(160),imei=z.union([z.string().trim().regex(/^\d{15}$/),z.literal('')]);
const profile=z.object({serial:text.default(''),imei:imei.default(''),imei2:imei.default(''),condition:z.enum(['new','used','refurbished']).default('new'),color:z.string().trim().max(60).default(''),specification:z.string().trim().max(500).default(''),unitCost:money,warrantyMonths:z.number().int().min(0).max(120).default(12)});
const stamp=(previous?:string)=>new Date(Math.max(Date.now(),previous?Date.parse(previous)+1:0)).toISOString();
async function audit(request:LocalRequest,branchId:string,action:string,detail:string){await request.store.put('audit',{id:uid('audit'),branchId,action,actor:request.user.name,detail,createdAt:now()});}
async function event(request:LocalRequest,unit:DeviceUnit,type:DeviceEvent['type'],note:string,orderId:string|null=unit.orderId){await request.store.put<DeviceEvent>('deviceEvent',{id:uid('device-event'),branchId:unit.branchId,deviceId:unit.id,type,orderId,note,createdAt:now(),createdBy:request.user.id});}
async function linkedStock(request:LocalRequest,product:MenuItem,branchId:string){
 let stock=(await request.store.list<InventoryItem>('inventory',branchId)).find(row=>row.menuItemId===product.id&&['prepared','resale'].includes(row.category));
 if(!stock){stock={id:`${branchId}-device-${product.id}`,branchId,name:product.name,nameSi:product.nameSi,category:'resale',unit:'pcs',quantity:0,minimum:product.reorderLevel??5,unitCost:0,supplierId:null,menuItemId:product.id,updatedAt:now()};await request.store.put('inventory',stock);}
 return stock;
}
async function movement(request:LocalRequest,stock:InventoryItem,delta:number,type:string,reason:string,returnCost?:{orderId:string;unitCost:number;totalCost:number}){const next=stock.quantity+delta;requireLocal(next>=0,'Recorded device stock is inconsistent. Review the device ledger.',409,'DEVICE_STOCK_CONFLICT');const updated={...stock,quantity:next,updatedAt:now()};await request.store.put('inventory',updated);await request.store.put('movement',{id:uid('stock'),branchId:stock.branchId,itemId:stock.id,type,quantity:delta,reason,createdAt:now(),createdBy:request.user.id,...returnCost});return updated;}
async function unique(request:LocalRequest,values:{serial:string;imei:string;imei2:string},except?:string){
 requireLocal(Boolean(values.serial||values.imei),'Enter a serial number or IMEI.');requireLocal(!values.imei2||values.imei2!==values.imei,'Both IMEI numbers must be different.');
 const others=(await request.store.list<DeviceUnit>('deviceUnit')).filter(row=>row.id!==except);
 if(values.serial)requireLocal(!others.some(row=>normalizedSerial(row.serial)===normalizedSerial(values.serial)),'This serial number is already registered.',409,'DUPLICATE_SERIAL');
 const codes=[values.imei,values.imei2].filter(Boolean);requireLocal(!others.some(row=>codes.some(code=>code===row.imei||code===row.imei2)),'This IMEI is already registered.',409,'DUPLICATE_IMEI');
}

export async function handleDevices(request:LocalRequest):Promise<unknown|undefined>{
 const {path,method,store,user}=request;if(!path.startsWith('/devices/units'))return;
 permitLocal(user,['owner','manager','storekeeper']);
 const match=/^\/devices\/units\/([^/]+)$/.exec(path),returned=/^\/devices\/units\/([^/]+)\/return$/.exec(path);
 if(path==='/devices/units'&&method==='POST'){
  const body=profile.extend({commandId:id.optional(),branchId:id,menuItemId:id,supplierId:id.nullable().default(null),purchaseReference:text.default('')}).parse(request.body);await scopeLocal(store,user,body.branchId);
  const product=await store.get<MenuItem>('menu',body.menuItemId);requireLocal(product?.tracking==='serial'&&product.stockMode==='prepared','Select a product with serial/IMEI tracking.');await unique(request,body);
  const supplier=body.supplierId?await store.get<Supplier>('supplier',body.supplierId):undefined;if(body.supplierId)requireLocal(supplier,'Supplier not found.',404);if(supplier)requireLocal(body.purchaseReference.trim(),'Enter the supplier invoice reference.');
  const timestamp=now(),unit:DeviceUnit={id:uid('device'),branchId:body.branchId,menuItemId:body.menuItemId,serial:normalizedSerial(body.serial),imei:body.imei,imei2:body.imei2,condition:body.condition,color:body.color,specification:body.specification,unitCost:body.unitCost,supplierId:body.supplierId,purchaseReference:body.purchaseReference,warrantyMonths:body.warrantyMonths,status:'in-stock',orderId:null,soldAt:null,warrantyUntil:null,createdAt:timestamp,updatedAt:timestamp};
  const stock=await linkedStock(request,product!,body.branchId),available=(await store.list<DeviceUnit>('deviceUnit',body.branchId)).filter(row=>row.menuItemId===product!.id&&row.status==='in-stock');requireLocal(stock.quantity===available.length,'Device count does not match its serial ledger. Review it before receiving more units.',409,'DEVICE_STOCK_CONFLICT');
  await store.put('deviceUnit',unit);const received=await movement(request,stock,1,'device-receive',body.purchaseReference||'Device opening stock');const unitCost=Math.round((available.reduce((sum,row)=>sum+row.unitCost,0)+unit.unitCost)/(available.length+1));await store.put('inventory',{...received,unitCost,supplierId:body.supplierId??stock.supplierId});
  if(supplier){const purchase:Purchase={id:`purchase-${unit.id}`,branchId:body.branchId,supplierId:supplier.id,supplierName:supplier.name,invoiceNumber:`${body.purchaseReference.slice(0,70)}/${unit.id.slice(-8)}`,total:unit.unitCost,status:'received',createdAt:timestamp,lines:[{itemId:stock.id,name:product!.name,quantity:1,unitCost:unit.unitCost,total:unit.unitCost}]};await store.put('purchase',purchase);await store.put('supplier',{...supplier,balance:supplier.balance+unit.unitCost});}
  await event(request,unit,'received',body.purchaseReference||'Opening device stock');await audit(request,body.branchId,'device.received',`${product!.name}: ${unit.serial||unit.imei}`);return {ok:true,unit};
 }
 if(match&&method==='PATCH'){
  const body=profile.partial().extend({commandId:id.optional(),branchId:id,expectedUpdatedAt:z.iso.datetime()}).parse(request.body);await scopeLocal(store,user,body.branchId);const current=await store.get<DeviceUnit>('deviceUnit',match[1]);requireLocal(current?.branchId===body.branchId,'Device not found.',404);requireLocal(current!.status==='in-stock','Only an unsold device can be edited.',409,'DEVICE_ALREADY_SOLD');requireLocal(current!.updatedAt===body.expectedUpdatedAt,'This device changed. Refresh before saving.',409,'DEVICE_VERSION_CONFLICT');
  const {commandId:_,branchId:__,expectedUpdatedAt:___,...parsed}=body;
  // Zod defaults inside partial fields must never reset omitted profile values.
  const values=Object.fromEntries(Object.entries(parsed).filter(([key,value])=>Object.hasOwn(request.body,key)&&value!==undefined)) as Partial<z.infer<typeof profile>>;
  const unit={...current!,...values,serial:normalizedSerial(values.serial??current!.serial),updatedAt:stamp(current!.updatedAt)};await unique(request,unit,current!.id);await store.put('deviceUnit',unit);
  const product=await store.get<MenuItem>('menu',unit.menuItemId);const stock=await linkedStock(request,product!,body.branchId),remaining=(await store.list<DeviceUnit>('deviceUnit',body.branchId)).filter(row=>row.menuItemId===unit.menuItemId&&row.status==='in-stock');await store.put('inventory',{...stock,unitCost:remaining.length?Math.round(remaining.reduce((sum,row)=>sum+row.unitCost,0)/remaining.length):0,updatedAt:now()});await event(request,unit,'updated','Device details updated');await audit(request,body.branchId,'device.updated',unit.serial||unit.imei);return {ok:true,unit};
 }
 if(returned&&method==='POST'){
  const body=z.object({commandId:id.optional(),branchId:id,expectedUpdatedAt:z.iso.datetime(),reason:z.string().trim().min(3).max(500),restock:z.boolean()}).parse(request.body);await scopeLocal(store,user,body.branchId);const current=await store.get<DeviceUnit>('deviceUnit',returned[1]);requireLocal(current?.branchId===body.branchId,'Device not found.',404);requireLocal(current!.status==='sold','Only a sold unit can be returned.',409,'DEVICE_NOT_SOLD');requireLocal(current!.updatedAt===body.expectedUpdatedAt,'This device changed. Refresh before returning it.',409,'DEVICE_VERSION_CONFLICT');
  const unit:DeviceUnit={...current!,status:body.restock?'in-stock':'damaged',...(body.restock?{orderId:null,soldAt:null,warrantyUntil:null}:{}),updatedAt:stamp(current!.updatedAt)};await store.put('deviceUnit',unit);
  if(body.restock){const product=await store.get<MenuItem>('menu',unit.menuItemId);const stock=await linkedStock(request,product!,body.branchId),updated=await movement(request,stock,1,'device-return',body.reason,{orderId:current!.orderId!,unitCost:unit.unitCost,totalCost:unit.unitCost});const remaining=(await store.list<DeviceUnit>('deviceUnit',body.branchId)).filter(row=>row.menuItemId===unit.menuItemId&&row.status==='in-stock');await store.put('inventory',{...updated,unitCost:Math.round(remaining.reduce((sum,row)=>sum+row.unitCost,0)/remaining.length)});}
  await event(request,unit,'returned',body.reason,current!.orderId);await audit(request,body.branchId,'device.returned',`${unit.serial||unit.imei}: ${body.reason}`);return {ok:true,unit};
 }
 const adjustment=/^\/devices\/units\/([^/]+)\/(writeoff|recover)$/.exec(path);
 if(adjustment&&method==='POST'){
  const body=z.object({commandId:id.optional(),branchId:id,expectedUpdatedAt:z.iso.datetime(),reason:z.string().trim().min(3).max(500)}).parse(request.body);await scopeLocal(store,user,body.branchId);const current=await store.get<DeviceUnit>('deviceUnit',adjustment[1]);requireLocal(current?.branchId===body.branchId,'Device not found.',404);const recover=adjustment[2]==='recover';requireLocal(current!.status===(recover?'damaged':'in-stock'),'The device status changed. Refresh its current record.',409,'DEVICE_STATUS_CONFLICT');requireLocal(current!.updatedAt===body.expectedUpdatedAt,'This device changed. Refresh before continuing.',409,'DEVICE_VERSION_CONFLICT');
  const product=await store.get<MenuItem>('menu',current!.menuItemId),stock=await linkedStock(request,product!,body.branchId);const unit:DeviceUnit={...current!,status:recover?'in-stock':'damaged',...(recover?{orderId:null,soldAt:null,warrantyUntil:null}:{}),updatedAt:stamp(current!.updatedAt)};await store.put('deviceUnit',unit);
  const type=recover?(current!.orderId?'device-return':'device-recovery'):'waste';const updated=await movement(request,stock,recover?1:-1,type,body.reason,{orderId:current!.orderId??'',unitCost:unit.unitCost,totalCost:unit.unitCost});
  const remaining=(await store.list<DeviceUnit>('deviceUnit',body.branchId)).filter(row=>row.menuItemId===unit.menuItemId&&row.status==='in-stock');await store.put('inventory',{...updated,unitCost:remaining.length?Math.round(remaining.reduce((sum,row)=>sum+row.unitCost,0)/remaining.length):0});await event(request,unit,recover?'restored':'written-off',body.reason,current!.orderId);await audit(request,body.branchId,recover?'device.recovered':'device.written-off',`${unit.serial||unit.imei}: ${body.reason}`);return {ok:true,unit};
 }
 return undefined;
}

export async function markDevicesSold(request:LocalRequest,units:DeviceUnit[],orderId:string,soldAt:string):Promise<SoldDevice[]>{
 const snapshots:SoldDevice[]=[];for(const unit of units){const until=warrantyUntil(soldAt,unit.warrantyMonths),updated:DeviceUnit={...unit,status:'sold',orderId,soldAt,warrantyUntil:until,updatedAt:stamp(unit.updatedAt)};await request.store.put('deviceUnit',updated);await event(request,updated,'sold','Confirmed sale',orderId);snapshots.push({deviceId:unit.id,serial:unit.serial,imei:unit.imei,imei2:unit.imei2,condition:unit.condition,warrantyMonths:unit.warrantyMonths,warrantyUntil:until});}
 if(units.length){const stock=(await request.store.list<InventoryItem>('inventory',units[0].branchId)).find(row=>row.menuItemId===units[0].menuItemId&&['resale','prepared'].includes(row.category));const remaining=(await request.store.list<DeviceUnit>('deviceUnit',units[0].branchId)).filter(row=>row.menuItemId===units[0].menuItemId&&row.status==='in-stock');if(stock)await request.store.put('inventory',{...stock,unitCost:remaining.length?Math.round(remaining.reduce((sum,row)=>sum+row.unitCost,0)/remaining.length):0,updatedAt:now()});}
 return snapshots;
}
