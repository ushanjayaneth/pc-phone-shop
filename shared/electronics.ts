export type DeviceCondition='new'|'used'|'refurbished';
export interface DeviceUnit {
 id:string;branchId:string;menuItemId:string;serial:string;imei:string;imei2:string;condition:DeviceCondition;color:string;specification:string;unitCost:number;supplierId:string|null;purchaseReference:string;warrantyMonths:number;status:'in-stock'|'sold'|'damaged';orderId:string|null;soldAt:string|null;warrantyUntil:string|null;createdAt:string;updatedAt:string;
}
export interface DeviceEvent {id:string;branchId:string;deviceId:string;type:'received'|'sold'|'returned'|'updated'|'written-off'|'restored';orderId:string|null;note:string;createdAt:string;createdBy:string}
export interface SoldDevice {deviceId:string;serial:string;imei:string;imei2:string;condition:DeviceCondition;warrantyMonths:number;warrantyUntil:string|null}
export interface ServiceInput {amount:number;cost?:number;reference:string;phone:string}
export interface ElectronicSale {price?:number;cost?:number;totalCost?:number;units?:DeviceUnit[];error?:string;code?:string}
export function electronicSale(item:{id:string;cost?:number;tracking?:string;flexibleService?:boolean;serviceKind?:string},line:{quantity:number;deviceIds?:string[];service?:ServiceInput},units:DeviceUnit[],branchId:string):ElectronicSale {
 if(item.tracking==='serial'){
  if(line.service)return {error:'A device cannot use a service amount.',code:'INVALID_SERVICE'};
  if(!Number.isInteger(line.quantity)||!line.deviceIds?.length||line.deviceIds.length!==line.quantity||new Set(line.deviceIds).size!==line.deviceIds.length)return {error:'Select one available serial or IMEI for each device.',code:'DEVICE_SELECTION_REQUIRED'};
  const chosen=line.deviceIds.map(id=>units.find(unit=>unit.id===id));
  if(chosen.some(unit=>!unit||unit.branchId!==branchId||unit.menuItemId!==item.id||unit.status!=='in-stock'))return {error:'A selected device is no longer available. Choose its current serial or IMEI.',code:'DEVICE_UNAVAILABLE'};
  const totalCost=chosen.reduce((sum,unit)=>sum+unit!.unitCost,0);
  if(!Number.isSafeInteger(totalCost)||totalCost<0)return {error:'The selected device costs are invalid.',code:'INVALID_COST'};
  return {units:chosen as DeviceUnit[],totalCost,cost:Math.round(totalCost/line.quantity)};
 }
 if(line.deviceIds?.length)return {error:'Serial numbers can only be selected for a serialized product.',code:'INVALID_DEVICE_SELECTION'};
 if(line.service){
  if(item.tracking!=='service'||!item.flexibleService)return {error:'This product does not accept a custom service amount.',code:'INVALID_SERVICE'};
  if(['reload','bill-payment'].includes(item.serviceKind??'')&&line.quantity!==1)return {error:'Record each reload or bill payment as one transaction.',code:'SERVICE_QUANTITY'};
  if(item.serviceKind==='reload'&&!/^[+\d][\d ()-]{4,29}$/.test(line.service.phone))return {error:'Enter the reload phone number.',code:'SERVICE_PHONE_REQUIRED'};
  if(item.serviceKind==='bill-payment'&&!line.service.reference.trim())return {error:'Enter the bill or account reference.',code:'SERVICE_REFERENCE_REQUIRED'};
  const cost=line.service.cost??item.cost??0;return {price:line.service.amount,cost,totalCost:Math.round(cost*line.quantity)};
 }
 return {};
}
export const normalizedSerial=(value:string)=>value.trim().toUpperCase();
/** Shop warranty is captured on the bill, using calendar months with month-end clamping. */
export function warrantyUntil(soldAt:string,months:number):string|null {
 if(months<=0)return null;const day=new Date(soldAt).toLocaleDateString('en-CA',{timeZone:'Asia/Colombo'}),[year,month,date]=day.split('-').map(Number);
 const target=new Date(Date.UTC(year,month-1+months,1)),last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
 return `${target.getUTCFullYear()}-${String(target.getUTCMonth()+1).padStart(2,'0')}-${String(Math.min(date,last)).padStart(2,'0')}`;
}
