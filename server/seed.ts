import {repairLabourService,techCategories,techReceiptFooter,techShopTagline} from '../shared/tech-catalogue.js';
import type {Branch, MenuItem, StaffMember, InventoryItem, Settings, Supplier, Customer, Shift} from '../shared/types';
import {Store, now} from './database';
import {setPin} from './security';
import {receiptDefaults} from './business';

const products: MenuItem[] = [
  {id:'tech-phone',name:'Nova Android phone 128 GB',description:'Dual SIM / 6 GB RAM / 128 GB storage',categoryId:'phones',price:6490000,wholesalePrice:6190000,cost:5400000,saleUnit:'pcs',image:'/images/tech/phone.jpg',tracking:'serial',stockMode:'prepared',sku:'TECH-PHONE-128',barcode:'9900100000011',available:true,reorderLevel:1,preparationMinutes:0,warrantyMonths:12},
  {id:'tech-laptop',name:'Atlas laptop Core i5',description:'8 GB RAM / 256 GB SSD / 14 inch display',categoryId:'computers',price:14990000,wholesalePrice:14250000,cost:12600000,saleUnit:'pcs',image:'/images/tech/laptop.jpg',tracking:'serial',stockMode:'prepared',sku:'TECH-LAPTOP-I5',barcode:'9900100000028',available:true,reorderLevel:1,preparationMinutes:0,warrantyMonths:12},
  {id:'tech-cable',name:'USB-C fast charge cable',description:'1 metre braided cable / 60 W charging',categoryId:'accessories',price:150000,wholesalePrice:115000,cost:80000,saleUnit:'pcs',image:'/images/tech/cable.jpg',tracking:'quantity',stockMode:'prepared',sku:'TECH-CABLE-C',barcode:'9900100000035',available:true,reorderLevel:5,preparationMinutes:0},
  {id:'tech-charger',name:'20 W USB-C charger',description:'Compact wall charger / USB power delivery',categoryId:'accessories',price:320000,wholesalePrice:275000,cost:210000,saleUnit:'pcs',image:'/images/tech/charger.jpg',tracking:'quantity',stockMode:'prepared',sku:'TECH-CHARGER-20',barcode:'9900100000042',available:true,reorderLevel:3,preparationMinutes:0},
  {id:'tech-screen',name:'Phone screen replacement part',description:'Sample display module / verify model before fitting',categoryId:'spares',price:850000,wholesalePrice:750000,cost:580000,saleUnit:'pcs',image:'/images/tech/screen.jpg',tracking:'quantity',stockMode:'prepared',sku:'TECH-SCREEN',barcode:'9900100000059',available:true,reorderLevel:2,preparationMinutes:0},
  {...repairLabourService,price:150000},
  {id:'tech-reload',name:'Mobile reload',description:'Enter the phone number, reload amount and provider cost',categoryId:'communication',price:10000,cost:0,saleUnit:'service',image:'/images/tech/reload.jpg',tracking:'service',stockMode:'untracked',flexibleService:true,serviceKind:'reload',sku:'TECH-RELOAD',available:true,reorderLevel:0,preparationMinutes:0},
  {id:'tech-bill-payment',name:'Bill payment',description:'Enter the account reference, amount and provider cost',categoryId:'communication',price:10000,cost:0,saleUnit:'service',image:'/images/tech/bill-payment.jpg',tracking:'service',stockMode:'untracked',flexibleService:true,serviceKind:'bill-payment',sku:'TECH-BILL',available:true,reorderLevel:0,preparationMinutes:0},
].map(item=>({...item,nameSi:item.name})) as MenuItem[];
const quantities: Record<string,number> = {'tech-phone':2,'tech-laptop':1,'tech-cable':24,'tech-charger':12,'tech-screen':6};
const units = [
  {id:'demo-phone-001',menuItemId:'tech-phone',serial:'DEMO-PHONE-001',imei:'990000000000018',imei2:'',condition:'new',color:'Midnight blue',specification:'6 GB / 128 GB',unitCost:5400000,warrantyMonths:12},
  {id:'demo-phone-002',menuItemId:'tech-phone',serial:'DEMO-PHONE-002',imei:'990000000000026',imei2:'',condition:'new',color:'Silver',specification:'6 GB / 128 GB',unitCost:5400000,warrantyMonths:12},
  {id:'demo-laptop-001',menuItemId:'tech-laptop',serial:'DEMO-LAPTOP-001',imei:'',imei2:'',condition:'new',color:'Graphite',specification:'Core i5 / 8 GB / 256 GB SSD',unitCost:12600000,warrantyMonths:12},
] as const;

/** Independent technology shop seed. Fresh businesses include the optional labour service. */
export function initialize(store:Store,demo:boolean){
  if(store.meta('initialized'))return;
  if(!demo&&!/^\d{6,12}$/.test(process.env.INITIAL_ADMIN_PIN??''))throw new Error('Set INITIAL_ADMIN_PIN to a private 6-12 digit PIN before starting with POS_DEMO_MODE=false.');
  store.transaction(()=>{
    const createdAt=now();
    const branch:Branch={id:'b1',name:'Main store',nameSi:'Main store',code:'MAIN',address:'',phone:''};
    store.put('branch',branch);
    const settings:Settings={businessName:demo?'DEMO TECH':'My Tech Shop',tagline:techShopTagline,currency:'LKR',taxRate:0,serviceChargeRate:0,receiptFooter:techReceiptFooter,lowStockAlerts:true,autoPrint:false,language:'en',...receiptDefaults};
    store.setMeta('settings',JSON.stringify(settings));
    for(const category of techCategories)store.put('category',category);
    const owner:StaffMember={id:'staff-owner',name:demo?'Demo Owner':'Administrator',role:'owner',branchId:null,initials:'OW',active:true,phone:'',lastActive:null};
    store.put('staff',owner);setPin(store,owner.id,demo?'1234':process.env.INITIAL_ADMIN_PIN!);
    if(!demo)store.put('menu',repairLabourService);
    if(demo){
      const team=[{id:'staff-cashier',name:'Demo Cashier',role:'cashier',pin:'2222',initials:'CA'},{id:'staff-manager',name:'Demo Manager',role:'manager',pin:'6666',initials:'MA'},{id:'staff-storekeeper',name:'Demo Storekeeper',role:'storekeeper',pin:'5555',initials:'ST'}] as const;
      for(const member of team){store.put<StaffMember>('staff',{id:member.id,name:member.name,role:member.role,branchId:branch.id,initials:member.initials,active:true,phone:'',lastActive:null});setPin(store,member.id,member.pin);}
      store.put<Supplier>('supplier',{id:'supplier-demo',name:'Sample technology distributor',phone:'',email:'',balance:0});
      for(const item of products){
        store.put('menu',item);
        if(item.stockMode==='prepared')store.put<InventoryItem>('inventory',{id:branch.id+'-prepared-'+item.id,branchId:branch.id,name:item.name,nameSi:item.name,category:'resale',unit:item.saleUnit??'pcs',quantity:quantities[item.id]??0,minimum:item.reorderLevel??2,unitCost:item.cost,supplierId:'supplier-demo',menuItemId:item.id,updatedAt:createdAt});
      }
      for(const unit of units)store.put('deviceUnit',{...unit,branchId:branch.id,supplierId:'supplier-demo',purchaseReference:'DEMO-OPENING',status:'in-stock',orderId:null,soldAt:null,warrantyUntil:null,createdAt,updatedAt:createdAt});
      store.put<Customer>('customer',{id:'c1',name:'Sample Customer',phone:'',email:'',visits:0,spent:0,balance:0,points:0,createdAt});
      store.put<Shift>('shift',{id:'b1-shift-demo',branchId:'b1',openedBy:owner.id,openedAt:createdAt,openingFloat:0,status:'open',closedAt:null,countedCash:null,expectedCash:0,variance:null});
      store.put('audit',{id:'b1-tech-demo',branchId:'b1',action:'demo.initialized',actor:'System',detail:'Sample technology catalog and opening stock. No historical sales are fabricated. Create a fresh workspace for real trading.',createdAt});
    }
    store.setMeta('demo',String(demo));store.setMeta('initialized',createdAt);
  });
}
