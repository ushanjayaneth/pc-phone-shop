import type {Category,MenuItem} from './types.js';

export const techCategories: readonly Category[] = [
  {id:'phones',name:'Phones & tablets',nameSi:'Phones & tablets',icon:'smartphone'},
  {id:'computers',name:'Computers',nameSi:'Computers',icon:'laptop'},
  {id:'accessories',name:'Accessories',nameSi:'Accessories',icon:'headphones'},
  {id:'spares',name:'Spare parts',nameSi:'Spare parts',icon:'cpu'},
  {id:'services',name:'Repair & setup',nameSi:'Repair & setup',icon:'wrench'},
  {id:'communication',name:'Communication',nameSi:'Communication',icon:'wifi'},
];

export const repairLabourService: MenuItem = {
  id:'tech-labour',
  name:'Repair & setup labour',
  nameSi:'Repair & setup labour',
  description:'Enter the agreed service charge at the counter',
  categoryId:'services',
  price:0,
  cost:0,
  saleUnit:'service',
  image:'/images/tech/repair.jpg',
  tracking:'service',
  stockMode:'untracked',
  flexibleService:true,
  serviceKind:'general',
  sku:'TECH-LABOUR',
  available:true,
  reorderLevel:0,
  preparationMinutes:0,
};

export const techShopTagline = 'Phones / Computers / Communication';
export const techReceiptFooter = 'Thank you for choosing us. Keep your receipt for warranty support.';
