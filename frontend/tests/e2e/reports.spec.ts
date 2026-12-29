/** Real005 browser generation, download, uncertain retry and006 session return on a separate synthetic database. */
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect,test} from '@playwright/test';
test.skip(!process.env.REPORTS_E2E,'Requires seed_report_reference.py and the real monolith on an isolated *_test database.');
const password=()=>readFileSync(process.env.IDENTITY_E2E_PASSWORD_FILE!,'utf8').replace(/\n$/,'');
test.beforeAll(async({request})=>{
 /** Renew a seeded ordinary operator through006's public CSRF/session/password flows. */
 if(process.env.REPORTS_E2E_RENEWED)return;
 const origin=process.env.E2E_BASE_URL!;const csrf=await(await request.get('/api/v1/auth/csrf')).json();
 const login=await request.post('/api/v1/auth/login',{headers:{Origin:origin,'X-CSRF-Token':csrf.csrf_token},data:{email:'operator-active@example.test',password:password()}});
 expect(login.status()).toBe(200);const session=await login.json();
 const changed=await request.post('/api/v1/auth/password',{headers:{Origin:origin,'X-CSRF-Token':session.csrf_token},data:{current_password:password(),new_password:password()+' renewed'}});
 expect(changed.status()).toBe(204);
});

test('three scales produce stored PDFs and survive transport and session failures',async({page,context})=>{
 test.setTimeout(60000);
 /** Exercise real producer data; routing below interrupts only one transport attempt and supplies no fake response. */
 await page.goto('/ingreso/?retorno=%2Freportes%2F');
 await page.getByLabel('Correo electrónico',{exact:true}).fill('operator-active@example.test');
 await page.getByLabel('Contraseña',{exact:true}).fill(password()+' renewed');
 await page.getByRole('button',{name:'Ingresar',exact:true}).click();
 await expect(page).toHaveURL(/\/reportes\/$/);
 await expect(page.getByText('Zona horaria del edificio: Chile continental')).toBeVisible();
 const preview=page.getByRole('region',{name:'Vista previa'});
 const previewPage=preview.getByRole('img',{name:'Página del reporte PDF'});
 const year=page.getByRole('combobox',{name:'Año',exact:true});
 await expect(preview.getByRole('status')).toBeVisible();
 await expect(previewPage).toHaveCount(0);
 for(const scale of ['diario','mensual','anual']){
  await page.getByLabel('Tipo de reporte').selectOption(scale);
  if(scale==='diario')await page.getByLabel('Fecha',{exact:true}).fill('2025-12-31');
  else {await year.selectOption('2026');if(scale==='mensual')await page.getByRole('combobox',{name:'Mes',exact:true}).selectOption('3');}
  const previewResponse=page.waitForResponse(response=>response.url().endsWith('/download')&&response.request().headers()['x-session-activity']==='background');
  await page.getByRole('button',{name:'Generar PDF',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Documento disponible'})).toBeVisible({timeout:15000});
  const selected=(await page.getByRole('link',{name:'Descargar PDF'}).getAttribute('href'))!;
  expect(new URL((await previewResponse).url()).pathname).toBe(selected);
  await expect(previewPage).toBeVisible();
  expect(await previewPage.evaluate(element=>{
   const canvas=element as HTMLCanvasElement;
   const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
   return pixels.some((value,index)=>index%4===0&&value<150&&pixels[index+3]===255);
  })).toBe(true);
  const downloaded=page.waitForEvent('download');await page.getByRole('link',{name:'Descargar PDF'}).click();const file=await downloaded;
  expect(file.suggestedFilename()).toContain(scale);
  const directory=process.env.REPORTS_ARTIFACT_DIRECTORY;if(directory)await file.saveAs(join(directory,scale+'.pdf'));
  const first=await page.request.get(selected);const second=await page.request.get(selected);
  expect(first.status()).toBe(200);expect(first.headers()['cache-control']).toBe('no-store');expect(await first.body()).toEqual(await second.body());
 }
 const failureControl=process.env.REPORTS_E2E_FAILURE_FILE;
 if(failureControl){
  writeFileSync(failureControl,'composition');
  try{await page.getByRole('button',{name:'Generar PDF',exact:true}).click();await expect(page.getByRole('heading',{name:'No se pudo generar el documento'})).toBeVisible({timeout:15000});await expect(page.getByRole('main').getByRole('alert')).toContainText('legibilidad');await expect(page.getByRole('link',{name:'Descargar PDF'})).toHaveCount(0);await expect(previewPage).toHaveCount(0);await expect(year).toHaveValue('2026');}
  finally{writeFileSync(failureControl,'');}
 }
 await expect(year.getByRole('option',{name:'9998',exact:true})).toHaveCount(0);
 await page.getByLabel('Tipo de reporte').selectOption('diario');
 const date=page.getByLabel('Fecha',{exact:true});
 await date.fill('9998-01-01');await page.getByRole('button',{name:'Generar PDF',exact:true}).click();
 await expect(page.getByRole('main').getByRole('alert')).toContainText('todavía no comienza');await expect(date).toHaveValue('9998-01-01');
 await page.getByLabel('Tipo de reporte').selectOption('anual');
 await expect(year).toHaveValue('2026');
 let lostKey='';await page.route('**/api/v1/reports',async route=>{lostKey=route.request().headers()['idempotency-key'];await route.abort('failed');},{times:1});
 await page.getByRole('button',{name:'Generar PDF',exact:true}).click();await expect(page.getByRole('main').getByRole('alert')).toContainText('No se pudo confirmar');
 const retried=page.waitForRequest(request=>request.url().endsWith('/api/v1/reports')&&request.method()==='POST');
 await page.getByRole('button',{name:'Generar PDF',exact:true}).click();expect((await retried).headers()['idempotency-key']).toBe(lostKey);
 await expect(page.getByRole('heading',{name:'Documento disponible'})).toBeVisible({timeout:15000});
 await expect(previewPage).toBeVisible();
 const savedUrl=page.url();
 const directory=process.env.REPORTS_ARTIFACT_DIRECTORY;
 if(directory){await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:join(directory,'desktop.png'),fullPage:true,animations:'disabled'});await page.setViewportSize({width:390,height:844});await page.screenshot({path:join(directory,'mobile.png'),fullPage:true,animations:'disabled'});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 await context.clearCookies();await page.reload();await expect(previewPage).toHaveCount(0);await page.getByRole('link',{name:'iniciar sesión',exact:true}).click();
 await expect(page).toHaveURL(/retorno=/);await page.getByLabel('Correo electrónico',{exact:true}).fill('operator-active@example.test');await page.getByLabel('Contraseña',{exact:true}).fill(password()+' renewed');await page.getByRole('button',{name:'Ingresar',exact:true}).click();
 await expect(page).toHaveURL(savedUrl);await expect(page.getByRole('heading',{name:'Documento disponible'})).toBeVisible();
 await expect(previewPage).toBeVisible();
 await expect(page.getByLabel('Tipo de reporte')).toHaveValue('anual');await expect(year).toHaveValue('2026');
});
