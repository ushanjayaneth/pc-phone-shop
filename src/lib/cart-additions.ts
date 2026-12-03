import type {CartLine,MenuItem} from '../../shared/types';
import type {DeviceUnit} from '../../shared/electronics';

/** Product clicks add immediately; actual serial selection remains editable in the cart. */
export function addCartProduct(lines:CartLine[],item:MenuItem,units:DeviceUnit[]):{lines:CartLine[];error?:string}{
 const current=lines.find(line=>line.menuItemId===item.id);
 let next:CartLine;
 if(item.tracking==='serial'){
  const selected=new Set(lines.flatMap(line=>line.deviceIds??[]));
  const unit=units.filter(unit=>unit.menuItemId===item.id&&unit.status==='in-stock'&&!selected.has(unit.id)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id))[0];
  if(!unit)return {lines,error:'All available units of this product are already in the cart.'};
  const deviceIds=[...(current?.deviceIds??[]),unit.id];next={...current,menuItemId:item.id,note:current?.note??'',deviceIds,quantity:deviceIds.length};
 }else if(item.tracking==='service'&&item.flexibleService){
  const provider=['reload','bill-payment'].includes(item.serviceKind??'');
  if(current&&provider)return {lines};
  next=current?{...current,quantity:current.quantity+1}:{menuItemId:item.id,quantity:1,note:'',service:{amount:item.price,...(provider?{cost:item.price}:{}),phone:'',reference:''}};
 }else next=current?{...current,quantity:current.quantity+1}:{menuItemId:item.id,quantity:1,note:''};
 return {lines:current?lines.map(line=>line.menuItemId===item.id?next:line):[...lines,next]};
}
