import {test, expect, type Page} from '@playwright/test';

test.setTimeout(120_000);
test.use({storageState: {cookies: [], origins: []}, serviceWorkers: 'allow'});

async function setup(page: Page) {
  await page.goto('/?local=1');
  await page.getByRole('button', {name: 'Create your store', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Set up this device', exact: true});
  await dialog.getByLabel('Business name', {exact: true}).fill('DEMO TECH');
  await dialog.getByLabel(/^Owner PIN/).fill('98765432');
  await dialog.getByLabel('Confirm owner PIN', {exact: true}).fill('98765432');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', {name: 'Create device workspace', exact: true}).click();
  await expect(page.getByRole('heading', {name: /Point of sale/, level: 1})).toBeVisible();
  await expect(page.locator('.product-card')).toHaveCount(8);
}
async function nav(page: Page, name: string) {
  const toggle = page.getByRole('button', {name: 'Open navigation', exact: true});
  if (await toggle.isVisible() && !await page.locator('.sidebar').evaluate(el => el.classList.contains('mobile-open'))) await toggle.click();
  await page.getByRole('navigation', {name: 'Main navigation'}).getByRole('button', {name: new RegExp('^' + name)}).click();
}
async function cart(page: Page) {
  const toggle = page.locator('.mobile-cart-button');
  if (await toggle.isVisible() && !await page.locator('.order-panel').evaluate(el => el.classList.contains('cart-open'))) await toggle.click();
}
async function records<T = any>(page: Page, kind: string): Promise<T[]> {
  return page.evaluate(async kind => {
    const names = (await indexedDB.databases()).map(db => db.name).filter((name): name is string => Boolean(name && name.includes('tech') && name.includes('local-workspace')));
    if (names.length !== 1) throw new Error(`Expected one technology workspace database; found ${names.join(', ')}`);
    return new Promise<any[]>((resolve, reject) => {
      const request = indexedDB.open(names[0]); request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('records'), rows = tx.objectStore('records').getAll();
        tx.onerror = () => reject(tx.error); tx.oncomplete = () => {db.close(); resolve(rows.result.filter(row => row.kind === kind).map(row => row.value));};
      };
    });
  }, kind);
}
async function pay(page: Page, expected: string) {
  await cart(page);
  const charge = page.getByRole('button', {name: 'Charge order', exact: true});
  await charge.scrollIntoViewIfNeeded(); await charge.click();
  const payment = page.getByRole('dialog', {name: 'Take payment', exact: true});
  await payment.getByRole('button', {name: 'Confirm payment', exact: true}).click();
  const receipt = page.getByRole('dialog', {name: 'Order receipt', exact: true});
  await expect(receipt).toContainText(expected); return receipt;
}
async function addService(page: Page, product: string, amount: string, cost: string, details: {phone?: string; reference?: string} = {}) {
  await page.getByRole('button', {name: 'Add ' + product, exact: true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);await cart(page);
  const provider=product==='Mobile reload'||product==='Bill payment';
  if(provider){await page.getByLabel(`Provider amount for ${product}`,{exact:true}).fill(cost);await page.getByLabel(`Service fee for ${product}`,{exact:true}).fill(String(Number(amount)-Number(cost)));}
  else{await page.getByLabel(`Charge for ${product}`,{exact:true}).fill(amount);await page.locator('.cart-service-fields details summary').click();await page.getByLabel(`Direct cost for ${product}`,{exact:true}).fill(cost);}
  if(details.phone)await page.getByLabel(`Phone number for ${product}`,{exact:true}).fill(details.phone);
  if(details.reference)await page.getByLabel(`Account reference for ${product}`,{exact:true}).fill(details.reference);
  const close=page.getByRole('button',{name:'Close order',exact:true});if(await close.isVisible())await close.click();

}
async function cache(page: Page) {
  const controlled = await page.evaluate(async () => {const registration=await navigator.serviceWorker.ready;if(registration.active?.state!=='activated')await new Promise<void>(resolve=>{const worker=registration.active;if(!worker){resolve();return;}worker.addEventListener('statechange',()=>{if(worker.state==='activated')resolve();});});return Boolean(navigator.serviceWorker.controller);});
  if (!controlled) await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await expect(page.getByRole('heading', {name: /Point of sale/, level: 1})).toBeVisible();
}

test('accessory wholesale pricing survives hold/resume and records the selected price', async ({page}) => {
  await setup(page);
  await page.getByRole('button', {name: 'Add USB-C fast charge cable', exact: true}).click();
  await page.getByRole('button', {name: 'Add one more USB-C fast charge cable', exact: true}).click();
  await expect(page.locator('.order-total')).toContainText('3,000.00');
  await page.getByRole('group', {name: 'Selling price mode'}).getByRole('button', {name: /Wholesale/}).click();
  await expect(page.locator('.order-total')).toContainText('2,300.00');
  await page.getByRole('button', {name: /^Hold bill/}).click();
  const held = page.getByRole('dialog', {name: 'Hold bill', exact: true});
  await held.getByLabel('Bill label', {exact: true}).fill('Trade accessories');
  await held.getByRole('button', {name: 'Hold bill', exact: true}).click();
  await nav(page, 'Held bills'); await page.getByRole('button', {name: /Resume bill/}).click();
  await expect(page.locator('.order-total')).toContainText('2,300.00');
  const receipt = await pay(page, '2,300.00'); await expect(receipt).toContainText('Wholesale');
  const [order] = await records(page, 'order'); expect(order.total).toBe(230000); expect(order.priceMode).toBe('wholesale');
  expect((await records(page, 'inventory')).find(row => row.menuItemId === 'tech-cable').quantity).toBe(22);
  await receipt.getByRole('button', {name: 'Close', exact: true}).click();
  await page.screenshot({path: 'artifacts/tech-desktop.png', fullPage: true});
});

test('checkout sells only the chosen phone IMEI and captures its warranty on the receipt', async ({page}) => {
  await setup(page);
  await page.getByRole('button', {name: 'Add Nova Android phone 128 GB', exact: true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'Change serial / IMEI',exact:true}).click();
  const selection = page.getByRole('dialog').last();
  await selection.getByRole('checkbox',{name:/DEMO-PHONE-001/}).uncheck();
  await selection.getByRole('checkbox', {name: /DEMO-PHONE-002/}).check();
  await selection.getByRole('button', {name: /^(?:Add to bill|Add selected devices|Add selected|Apply)$/}).click();
  const receipt = await pay(page, '64,900.00'); await expect(receipt).toContainText('DEMO-PHONE-002');
  const [order] = await records(page, 'order'), units = await records(page, 'deviceUnit');
  expect(units.find(unit => unit.id === 'demo-phone-001').status).toBe('in-stock');
  const sold = units.find(unit => unit.id === 'demo-phone-002'); expect(sold.status).toBe('sold'); expect(sold.orderId).toBe(order.id); expect(sold.warrantyUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(order.lines[0].devices[0].imei).toBe('990000000000026');
  expect((await records(page, 'inventory')).find(row => row.menuItemId === 'tech-phone').quantity).toBe(1);
  await receipt.getByRole('button', {name: 'Close', exact: true}).click(); await nav(page, 'Devices & warranties');
  await expect(page.getByRole('heading', {name: /Devices/, level: 1})).toBeVisible();
});

test('mobile offline bill combines flexible labour with a spare part and reopens saved records', async ({page, context}) => {
  await page.setViewportSize({width: 390, height: 844}); await setup(page); await cache(page); await context.setOffline(true);
  await addService(page, 'Repair & setup labour', '2500', '300');
  await page.getByRole('button', {name: 'Add Phone screen replacement part', exact: true}).click();
  const receipt = await pay(page, '11,000.00'); await expect(receipt).toContainText('Repair & setup labour'); await expect(receipt).toContainText('Phone screen replacement part');
  const [order] = await records(page, 'order'); expect(order.lines).toHaveLength(2); expect(order.total).toBe(1100000);
  expect(order.lines.find((line:any) => line.menuItemId === 'tech-labour').unitPrice).toBe(250000);
  expect(order.lines.find((line:any) => line.menuItemId === 'tech-labour').unitCost).toBe(30000);
  expect((await records(page, 'inventory')).find(row => row.menuItemId === 'tech-screen').quantity).toBe(5);
  await receipt.getByRole('button', {name: 'Close', exact: true}).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({path: 'artifacts/tech-mobile-offline.png', fullPage: true});
  const reopened = await context.newPage(); await reopened.goto('/?local=1');
  await expect(reopened.getByRole('heading', {name: /Point of sale/, level: 1})).toBeVisible(); expect(await records(reopened, 'order')).toHaveLength(1);
});

test('reload and bill payment preserve the entered customer references and provider costs', async ({page}) => {
  await setup(page); const before = await records(page, 'inventory');
  await addService(page, 'Mobile reload', '500', '480', {phone: '0771234567'});
  await addService(page, 'Bill payment', '3500', '3450', {reference: 'DEMO-ACCOUNT-2401'});
  await pay(page, '4,000.00'); const [order] = await records(page, 'order'); expect(order.total).toBe(400000);
  const reload = order.lines.find((line:any) => line.menuItemId === 'tech-reload'), bill = order.lines.find((line:any) => line.menuItemId === 'tech-bill-payment');
  expect(reload.service.phone).toBe('0771234567'); expect(reload.unitCost).toBe(48000); expect(bill.service.reference).toBe('DEMO-ACCOUNT-2401'); expect(bill.unitCost).toBe(345000);
  expect(await records(page, 'inventory')).toEqual(before);
});

test('repair intake hands labour to POS, bills a part and allows collection after payment', async ({page}) => {
  await setup(page); await nav(page, 'Repairs');
  await page.getByRole('button', {name: 'Receive device', exact: true}).click();
  const intake = page.getByRole('dialog', {name: 'Receive a repair', exact: true});
  await intake.getByLabel('Customer name', {exact: true}).fill('Tech Repair Customer');
  await intake.getByLabel('Phone number', {exact: true}).fill('0771238899');
  await intake.getByLabel('Device / model', {exact: true}).fill('Customer phone model A');
  await intake.getByLabel('Serial number / IMEI', {exact: true}).fill('CUSTOMER-DEVICE-001');
  await intake.getByLabel('Reported fault / device condition', {exact: true}).fill('Cracked display; powers on.');
  await intake.getByLabel('Included accessories', {exact: true}).fill('Blue case');
  await intake.getByLabel('Labour charge (LKR)', {exact: true}).fill('2500');
  await intake.getByLabel('Repair technician', {exact: true}).fill('Technician A');
  await intake.getByRole('button', {name: 'Receive device', exact: true}).click(); await expect(intake).toHaveCount(0);
  expect(await records(page, 'order')).toHaveLength(0); expect((await records(page, 'inventory')).find(row => row.menuItemId === 'tech-screen').quantity).toBe(6);
  const row = page.getByRole('row').filter({hasText: 'Tech Repair Customer'}); await row.getByRole('button', {name: 'Bill at POS', exact: true}).click();
  await expect(page.getByRole('heading', {name: /Point of sale/, level: 1})).toBeVisible();
  await expect(page.locator('.order-panel')).toContainText('2,500.00');
  await page.getByRole('button', {name: 'Add Phone screen replacement part', exact: true}).click();
  await nav(page, 'Repairs');
  await page.getByRole('row').filter({hasText: 'Tech Repair Customer'}).getByRole('button', {name: 'Bill at POS', exact: true}).click();
  await expect(page.locator('.order-panel')).toContainText('11,000.00');
  const receipt = await pay(page, '11,000.00'); await receipt.getByRole('button', {name: 'Close', exact: true}).click();
  const [job] = await records(page, 'repairJob'), [order] = await records(page, 'order'); expect(job.invoiceOrderId).toBe(order.id); expect(order.repairJobId).toBe(job.id);
  await nav(page, 'Repairs');
  const billedRow = page.getByRole('row').filter({hasText: 'Tech Repair Customer'});
  await billedRow.getByRole('button', {name: 'Open invoice', exact: true}).click();
  const linkedReceipt = page.getByRole('dialog', {name: 'Order receipt', exact: true});
  await expect(linkedReceipt).toContainText('11,000.00');
  await linkedReceipt.getByRole('button', {name: 'Close', exact: true}).click();
  await billedRow.getByRole('button', {name: 'View / edit', exact: true}).click();
  const repair = page.getByRole('dialog', {name: 'Repair job', exact: true}); await repair.getByLabel('Repair status', {exact: true}).selectOption('collected');
  await repair.getByRole('button', {name: 'Save repair', exact: true}).click(); await expect(repair).toHaveCount(0);
  expect((await records(page, 'repairJob'))[0].status).toBe('collected');
});


test('live keyboard scanner adds product barcodes and individual IMEIs directly to the cart',async({page})=>{
  await setup(page);await page.getByRole('heading',{name:/Point of sale/,level:1}).click();
  await page.keyboard.type('9900100000035',{delay:4});await page.keyboard.press('Enter');
  await expect(page.locator('.cart-lines')).toContainText('USB-C fast charge cable');
  await page.keyboard.type('990000000000026',{delay:4});await page.keyboard.press('Enter');
  await expect(page.locator('.cart-lines')).toContainText('DEMO-PHONE-002');
  await expect(page.locator('.order-total')).toContainText('66,400.00');
  const receipt=await pay(page,'66,400.00');await expect(receipt).toContainText('990000000000026');
  const [order]=await records(page,'order');expect(order.lines).toHaveLength(2);expect(order.lines.find((line:any)=>line.menuItemId==='tech-phone').devices).toHaveLength(1);
});

test('offline keyboard checkout records a single payment and prints from a closed shift', async ({page, context}) => {
  await page.addInitScript(() => {
    window.print = () => {
      const root = document.documentElement;
      root.dataset.prints = String(Number(root.dataset.prints || 0) + 1);
    };
  });
  await setup(page);
  await nav(page, 'Day end');
  await page.getByRole('button', {name: 'Close & reconcile', exact: true}).click();
  const shift = page.getByRole('dialog', {name: 'Close & reconcile shift', exact: true});
  await shift.getByLabel(/^Counted cash \(LKR\)/).fill('0');
  await shift.getByRole('button', {name: /^Close shift/}).click();
  await expect(shift).toBeHidden();
  await nav(page, 'Point of sale');
  await cache(page);
  await context.setOffline(true);

  await page.getByRole('button', {name: 'Add USB-C fast charge cable', exact: true}).click();
  await page.keyboard.press('Enter');
  const payment = page.getByRole('dialog', {name: 'Take payment', exact: true});
  await expect(payment.getByText('Opening cash float (LKR)', {exact: true})).toBeVisible();
  await payment.getByLabel('Opening cash float (LKR)').fill('200');
  await page.keyboard.press('Enter');
  const receipt = page.getByRole('dialog', {name: 'Order receipt', exact: true});
  await expect(receipt).toContainText('1,500.00');
  await expect(page.locator('html')).toHaveAttribute('data-prints', '1');
  const [order] = await records(page, 'order');
  expect(order.paid).toBe(150000);
  expect(order.payments).toHaveLength(1);
});

test('authorized USB printer reconnects after reload and sends the actual receipt through ESC/POS',async({page})=>{
  await page.addInitScript(()=>{
    (window as any).__usbWrites=[];
    class FakePrinter extends EventTarget{
      vendorId=12345;productId=101;serialNumber='TEST-USB-PRINTER';productName='Mock ESC/POS';opened=false;
      configuration:any=null;configurations=[{configurationValue:1}];
      async open(){this.opened=true;}async close(){this.opened=false;}
      async selectConfiguration(){const alternate={alternateSetting:0,interfaceClass:7,endpoints:[{endpointNumber:1,direction:'out',type:'bulk'}]};this.configuration={interfaces:[{interfaceNumber:0,alternate,alternates:[alternate]}]};}
      async claimInterface(){}async releaseInterface(){}async selectAlternateInterface(){}
      async transferOut(_endpoint:number,bytes:Uint8Array){(window as any).__usbWrites.push(Array.from(bytes));return {status:'ok',bytesWritten:bytes.length};}
    }
    const printer=new FakePrinter(),manager=new EventTarget();
    Object.assign(manager,{getDevices:async()=>localStorage.getItem('test-usb-permission')?[printer]:[],requestDevice:async()=>{localStorage.setItem('test-usb-permission','1');return printer;}});
    Object.defineProperty(navigator,'usb',{value:manager,configurable:true});
  });
  await setup(page);await nav(page,'Settings');
  const printer=page.locator('section[aria-label="printer connection"]');
  await expect(printer).toBeVisible();
  await printer.getByRole('combobox',{name:'Connection method',exact:true}).selectOption('usb');
  await printer.getByRole('button',{name:'Save setup',exact:true}).click();
  await printer.getByRole('button',{name:'Choose & connect',exact:true}).click();
  await expect(printer.locator('.device-status.ready')).toContainText('Channel connected');
  await printer.getByRole('button',{name:'Print test receipt',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>(window as any).__usbWrites.length)).toBeGreaterThan(0);
  await page.reload();await expect(page.getByRole('heading',{name:/settings/i,level:1})).toBeVisible();
  await expect(printer.locator('.device-status.ready')).toContainText('Channel connected');
  await nav(page,'Point of sale');await page.getByRole('button',{name:'Add USB-C fast charge cable',exact:true}).click();
  const receipt=await pay(page,'1,500.00');await receipt.getByRole('button',{name:'Print receipt',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>(window as any).__usbWrites.length)).toBeGreaterThan(0);
  const output=await page.evaluate(()=>new TextDecoder().decode(Uint8Array.from((window as any).__usbWrites.flat())));
  expect(output).toContain('USB-C fast charge cable');expect(output).toMatch(/TOTAL +Rs\. 1,500\.00/);
  await page.screenshot({path:'artifacts/tech-hardware-connected.png',fullPage:true});
});


test('parts sell with one click and an optional repair charge is entered directly in the cart',async({page})=>{
 await setup(page);await page.getByRole('button',{name:'Add Phone screen replacement part',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'Add 20 W USB-C charger',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.cart-lines .cart-line')).toHaveCount(2);
 let receipt=await pay(page,'11,700.00');await expect(receipt).not.toContainText('Repair & setup labour');await receipt.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Add Phone screen replacement part',exact:true}).click();await page.getByRole('button',{name:/Add repair charge/}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByLabel('Charge for Repair & setup labour',{exact:true}).fill('2500');await expect(page.locator('.order-total')).toContainText('11,000.00');
 receipt=await pay(page,'11,000.00');await expect(receipt).toContainText('Phone screen replacement part');await expect(receipt).toContainText('Repair & setup labour');
 const orders=await records(page,'order');expect(orders).toHaveLength(2);expect(orders.filter(order=>order.lines.some((line:any)=>line.menuItemId==='tech-labour'))).toHaveLength(1);
});

test('phone product clicks add distinct units immediately and quantity buttons never open a picker',async({page})=>{
 await setup(page);const add=page.getByRole('button',{name:'Add Nova Android phone 128 GB',exact:true});await add.click();await add.click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.cart-lines')).toContainText('DEMO-PHONE-001');await expect(page.locator('.cart-lines')).toContainText('DEMO-PHONE-002');
 await page.getByRole('button',{name:'Remove one Nova Android phone 128 GB',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.cart-lines')).not.toContainText('DEMO-PHONE-002');await expect(page.locator('.order-total')).toContainText('64,900.00');
});
