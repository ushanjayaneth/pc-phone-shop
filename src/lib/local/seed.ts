import {repairLabourService,techCategories,techReceiptFooter,techShopTagline} from '../../../shared/tech-catalogue.js';
import type {Branch, InventoryItem, MenuItem, Settings, Shift, StaffMember, User} from '../../../shared/types.js';
import {localDb, LocalStore, type LocalDatabase} from './db.js';
import {createLocalCredential, loginLocal, prepareLocalSession, publicLocalUser, rememberLocalSession} from './auth.js';
import {localStorageError, now, requireLocal, uid, type LocalWorkspaceInfo} from './types.js';

export interface InitializeLocalWorkspaceInput {businessName: string; ownerName: string; pin: string; demo?: boolean}
export const localReceiptDefaults = {receiptPaperWidthMm: 80, receiptContentWidthMm: 72, receiptMarginMm: 2, receiptOffsetMm: 0, receiptFontSize: 10};
export async function getLocalWorkspaceInfo(db: LocalDatabase = localDb): Promise<LocalWorkspaceInfo | null> {
  return (await db.metadata.get('workspace'))?.value as LocalWorkspaceInfo | undefined ?? null;
}

// All prices and costs are in minor LKR units. Device stock is backed by one unit per serial.
const sampleProducts: MenuItem[] = [
  {id:'tech-phone',name:'Nova Android phone 128 GB',description:'Dual SIM / 6 GB RAM / 128 GB storage',categoryId:'phones',price:6490000,wholesalePrice:6190000,cost:5400000,saleUnit:'pcs',image:'/images/tech/phone.jpg',tracking:'serial',stockMode:'prepared',sku:'TECH-PHONE-128',barcode:'9900100000011',available:true,reorderLevel:1,preparationMinutes:0,warrantyMonths:12},
  {id:'tech-laptop',name:'Atlas laptop Core i5',description:'8 GB RAM / 256 GB SSD / 14 inch display',categoryId:'computers',price:14990000,wholesalePrice:14250000,cost:12600000,saleUnit:'pcs',image:'/images/tech/laptop.jpg',tracking:'serial',stockMode:'prepared',sku:'TECH-LAPTOP-I5',barcode:'9900100000028',available:true,reorderLevel:1,preparationMinutes:0,warrantyMonths:12},
  {id:'tech-cable',name:'USB-C fast charge cable',description:'1 metre braided cable / 60 W charging',categoryId:'accessories',price:150000,wholesalePrice:115000,cost:80000,saleUnit:'pcs',image:'/images/tech/cable.jpg',tracking:'quantity',stockMode:'prepared',sku:'TECH-CABLE-C',barcode:'9900100000035',available:true,reorderLevel:5,preparationMinutes:0},
  {id:'tech-charger',name:'20 W USB-C charger',description:'Compact wall charger / USB power delivery',categoryId:'accessories',price:320000,wholesalePrice:275000,cost:210000,saleUnit:'pcs',image:'/images/tech/charger.jpg',tracking:'quantity',stockMode:'prepared',sku:'TECH-CHARGER-20',barcode:'9900100000042',available:true,reorderLevel:3,preparationMinutes:0},
  {id:'tech-screen',name:'Phone screen replacement part',description:'Sample display module / verify model before fitting',categoryId:'spares',price:850000,wholesalePrice:750000,cost:580000,saleUnit:'pcs',image:'/images/tech/screen.jpg',tracking:'quantity',stockMode:'prepared',sku:'TECH-SCREEN',barcode:'9900100000059',available:true,reorderLevel:2,preparationMinutes:0},
  {...repairLabourService,price:150000},
  {id:'tech-reload',name:'Mobile reload',description:'Enter the phone number, reload amount and provider cost',categoryId:'communication',price:10000,cost:0,saleUnit:'service',image:'/images/tech/reload.jpg',tracking:'service',stockMode:'untracked',flexibleService:true,serviceKind:'reload',sku:'TECH-RELOAD',available:true,reorderLevel:0,preparationMinutes:0},
  {id:'tech-bill-payment',name:'Bill payment',description:'Enter the account reference, amount and provider cost',categoryId:'communication',price:10000,cost:0,saleUnit:'service',image:'/images/tech/bill-payment.jpg',tracking:'service',stockMode:'untracked',flexibleService:true,serviceKind:'bill-payment',sku:'TECH-BILL',available:true,reorderLevel:0,preparationMinutes:0},
].map(item=>({...item,nameSi:item.name})) as MenuItem[];
const demoQuantities: Record<string,number> = {'tech-phone':2,'tech-laptop':1,'tech-cable':24,'tech-charger':12,'tech-screen':6};
const demoUnits = [
  {id:'demo-phone-001',menuItemId:'tech-phone',serial:'DEMO-PHONE-001',imei:'990000000000018',imei2:'',condition:'new',color:'Midnight blue',specification:'6 GB / 128 GB',unitCost:5400000,warrantyMonths:12},
  {id:'demo-phone-002',menuItemId:'tech-phone',serial:'DEMO-PHONE-002',imei:'990000000000026',imei2:'',condition:'new',color:'Silver',specification:'6 GB / 128 GB',unitCost:5400000,warrantyMonths:12},
  {id:'demo-laptop-001',menuItemId:'tech-laptop',serial:'DEMO-LAPTOP-001',imei:'',imei2:'',condition:'new',color:'Graphite',specification:'Core i5 / 8 GB / 256 GB SSD',unitCost:12600000,warrantyMonths:12},
] as const;

export async function initializeLocalWorkspace(input: InitializeLocalWorkspaceInput, db: LocalDatabase = localDb): Promise<{user: User; workspace: LocalWorkspaceInfo}> {
  try {
  const existing = await getLocalWorkspaceInfo(db);
  if (existing) return {user: await loginLocal(input.pin, undefined, db), workspace: existing};
  const businessName = input.businessName?.trim();
  const ownerName = input.ownerName?.trim();
  const demo = input.demo === true;
  requireLocal(typeof businessName === 'string' && businessName.length >= 2 && businessName.length <= 100, 'Enter a business name containing 2 to 100 characters.');
  requireLocal(typeof ownerName === 'string' && ownerName.length >= 2 && ownerName.length <= 100, 'Enter an owner name containing 2 to 100 characters.');
  requireLocal(typeof input.pin === 'string' && (demo ? /^\d{4,12}$/ : /^\d{6,12}$/).test(input.pin), demo ? 'Use a demo PIN containing 4 to 12 digits.' : 'Choose a private owner PIN containing 6 to 12 digits.');
  const createdAt = now();
  const workspace: LocalWorkspaceInfo = {version: 1, workspaceId: uid('workspace'), deviceId: uid('device'), businessName, demo, createdAt};
  const owner: StaffMember = {id:'staff-owner',name:ownerName,role:'owner',branchId:null,initials:ownerName.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase(),active:true,phone:'',lastActive:createdAt};
  const credential = await createLocalCredential(owner.id, input.pin);
  const authenticated = await prepareLocalSession(owner.id);
  await db.transaction('rw', db.tables, async () => {
    requireLocal(!await getLocalWorkspaceInfo(db), 'This device was just set up in another tab. Sign in to continue.', 409, 'ALREADY_INITIALIZED');
    requireLocal(await db.records.count() === 0 && await db.credentials.count() === 0, 'This device contains workspace data without a valid setup marker. Restore a verified backup before continuing.', 409, 'WORKSPACE_RECOVERY_REQUIRED');
    const store = new LocalStore(db);
    const branch: Branch = {id:'b1',name:demo?'Colombo':'Main branch',nameSi:demo?'Colombo':'Main branch',code:demo?'CMB':'MAIN',address:'',phone:''};
    await store.put('branch', branch);
    await store.put('staff', owner);
    for (const category of techCategories) await store.put('category', category);
    const settings: Settings = {businessName,tagline:techShopTagline,currency:'LKR',taxRate:0,serviceChargeRate:0,receiptFooter:techReceiptFooter,lowStockAlerts:true,autoPrint:false,language:'en',...localReceiptDefaults};
    await store.setMeta('settings', settings);
    await store.setMeta('deviceId', workspace.deviceId);
    await store.setMeta('activeBranchId', branch.id);
    await store.setMeta('journalSequence', 0);
    await store.setMeta('storageFormat', 1);
    if(!demo)await store.put('menu',repairLabourService);
    if (demo) {
      for (const item of sampleProducts) {
        await store.put('menu', item);
        if (item.stockMode === 'prepared') await store.put<InventoryItem>('inventory', {id:`b1-prepared-${item.id}`,branchId:'b1',name:item.name,nameSi:item.name,category:'resale',unit:item.saleUnit??'pcs',quantity:demoQuantities[item.id]??0,minimum:item.reorderLevel??2,unitCost:item.cost,supplierId:'supplier-demo',menuItemId:item.id,updatedAt:createdAt});
      }
      for (const unit of demoUnits) await store.put('deviceUnit', {...unit,branchId:'b1',supplierId:'supplier-demo',purchaseReference:'DEMO-OPENING',status:'in-stock',orderId:null,soldAt:null,warrantyUntil:null,createdAt,updatedAt:createdAt});
      await store.put('supplier', {id:'supplier-demo',name:'Sample technology distributor',phone:'',email:'',balance:0});
      await store.put('customer', {id:'c1',name:'Sample customer',phone:'',email:'',visits:0,spent:0,balance:0,points:0,createdAt});
      await store.put<Shift>('shift', {id:'b1-shift-demo',branchId:'b1',openedBy:owner.id,openedAt:createdAt,openingFloat:0,status:'open',closedAt:null,countedCash:null,expectedCash:0,variance:null});
    }
    await db.credentials.put(credential);
    await db.sessions.put(authenticated.session);
    // This marker commits with every record and credential. A failed or full
    // database must never leave a misleading "setup complete" flag behind.
    await store.setMeta('workspace', workspace);
  });
  rememberLocalSession(db, authenticated.sessionToken);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('local-workspace-change'));
  return {user: publicLocalUser(owner), workspace};
  } catch (error) {throw localStorageError(error);}
}
