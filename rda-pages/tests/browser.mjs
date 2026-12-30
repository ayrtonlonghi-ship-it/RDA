import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const [url, credentials] = process.argv.slice(2);
if (!url || !credentials) throw new Error('Informe URL do laboratório e arquivo privado de credenciais.');
const {re,password} = JSON.parse(await readFile(credentials,'utf8'));
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(path => existsSync(path));
const browser = await chromium.launch({executablePath:process.env.RDA_BROWSER || chrome,headless:true});
const failures = [];
await mkdir('test-results',{recursive:true});
try {
  for (const [width,height] of [[1366,768],[1024,768],[768,1024],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height},acceptDownloads:true});
    page.on('pageerror',err => failures.push(err.message));
    await page.goto(url);
    page.setDefaultTimeout(12000);
    await page.locator('#loginForm').waitFor();
    assert.equal(await page.locator('#authUnitTitle').innerText(),'RDA');
    await page.locator('#btnShowRegister').click();
    await page.locator('#registerForm').waitFor();
    await page.locator('#regName').fill('policial fictício');
    assert.equal(await page.locator('#regName').inputValue(),'POLICIAL FICTÍCIO');
    assert.equal(await page.locator('#regPass').getAttribute('minlength'),'8');
    assert.ok(await page.locator('#authScreen .emblem-right').evaluate(img => img.complete && img.naturalWidth > 0));
    assert.equal(await page.locator('#authScreen').getByText('2ª COMPANHIA DE POLÍCIA DE TRÂNSITO',{exact:true}).count(),0);
    await page.locator('#btnBackFromRegister').click();
    await page.locator('#btnShowReset').click();
    await page.getByRole('button',{name:'Enviar código'}).waitFor();
    await page.locator('#btnBackFromReset').click();
    await page.locator('#btnPublicAccess').click();
    await page.locator('#pubCheckRe').fill(re);
    await page.locator('#pubCheckBtn').click();
    await page.locator('#pubGoLogin').click();
    assert.equal(await page.inputValue('#loginRe'),re);
    await page.locator('#btnPublicAccess').click();
    await page.locator('#pubCheckRe').fill('9009910');
    await page.locator('#pubCheckBtn').click();
    await page.locator('#pubForm').waitFor();
    assert.equal(await page.inputValue('#pubRe'),'900991-0');
    assert.equal(await page.locator('#pubRe').isEditable(),false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Formulário público em '+width);
    if (width === 390) {
      await page.locator('#pubCompany').selectOption('2ª Cia');
      await page.locator('label.pub-activity-opt').filter({hasText:'DEJEM'}).click();
      await page.locator('#pubNome').fill('PESSOA FICTÍCIA');
      await page.locator('#pubEscala').fill('TESTE-'+randomBytes(4).toString('hex'));
      await page.locator('#pubShift').selectOption('Matutino');
      await page.locator('#pubArea').fill('Área fictícia');
      await page.locator('#pubLocation').fill('LOCAL FICTÍCIO');
      await page.locator('#pubStart').fill('08:00');
      await page.locator('#pubEnd').fill('12:00');
      await page.locator('#pubBtnReview').click();
      await page.locator('#pubReviewConfirm').click();
      await page.locator('#pubSuccess').waitFor();
      assert.match(await page.locator('#pubSuccessData dd').nth(1).innerText(),/^[\w-]{43}$/);
      await page.locator('#pubBtnCorrectThis').click();
      await page.locator('#pubEditingBanner').waitFor();
      await page.locator('#pubNotes').fill('CORREÇÃO FICTÍCIA');
      await page.locator('#pubBtnReview').click();
      await page.locator('#pubReviewConfirm').click();
      await page.locator('#pubSuccessTitle').getByText('Correção registrada').waitFor();
    }
    await page.locator('#pubBackToLogin').click();
    await page.locator('#loginForm').waitFor();
    const issue = await page.evaluate(() => document.documentElement.scrollWidth-innerWidth);
    assert.ok(issue <= 1, 'Tela de entrada em '+width+': '+issue);
    if (width === 1366 || width === 390) {
      await page.locator('#loginRe').fill(re);
      await page.locator('#loginPass').fill(password);
      const summary = page.waitForResponse(response => response.request().postData()?.includes('"getLaunchSummary"') && response.ok());
      await page.locator('#btnLogin').click();
      await summary;
      await page.locator('#view-resumo-mensal').waitFor();
      const numbers = await page.evaluate(() => ['1BPTRAN-680/03/26','680/03/23','552/03/26 - NATAL COCA COLA',
        'SEM NÚMERO','680/03/26 e 552/03/26','0070326'].map(window.RDA_SCHEMA.numeroOSAnterior));
      assert.deepEqual(numbers,['680/03/26','680/03/23','552/03/26','','','007/03/26']);
      await page.locator('#rmRecentBody tr').first().waitFor();
      assert.equal(await page.locator('.rda-carousel-controls').count(),0);
      const detailsLink = page.locator('#rmRecentBody').getByRole('button',{name:/ver detalhes/i}).first();
      await detailsLink.click();
      await page.locator('#detailModal').waitFor();
      assert.equal(await page.locator('#mdlDownloadDay').count(),0);
      await page.locator('#mdlCopyWa').waitFor();
      if (width === 1366) {
        await page.locator('#mdlEdit').click();
        const activity = page.locator('#fOperation');
        assert.equal(await activity.isEnabled(),true);
        await activity.selectOption('MECS');
        assert.equal(await activity.inputValue(),'MECS');
        await page.locator('#btnCancelEdit').click();
      }
      assert.equal(await page.locator('#mdlFlagReview').count(),0);
      assert.equal(await page.locator('[data-view="auditoria"]').count(),0);
      if (await page.locator('#detailModal').isVisible()) await page.locator('#detailModal [data-close-modal]').click();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth-innerWidth);
      if (overflow > 1) {
        console.log(await page.evaluate(() => [...document.querySelectorAll('body *')].map(e => [e,e.getBoundingClientRect()])
          .filter(([e,r]) => r.right > innerWidth+1 && r.width > 0 && !e.closest('.table-wrap')).slice(0,30)
          .map(([e,r]) => [e.tagName,e.id,e.className?.baseVal || e.className,Math.round(r.right)])));
        await page.screenshot({path:'test-results/overflow-'+width+'.png'});
      }
      assert.ok(overflow <= 1, 'Resumo em '+width+': '+overflow);
      if (width === 390) {
        if (!await page.locator('[data-view="lancamentos"]').isVisible()) await page.locator('#mobileMenuBtn').click();
      }
      await page.locator('[data-view="lancamentos"]').click();
      await page.locator('#lcPageLabel').getByText('Página 1').waitFor();
      if (width === 1366) {
        const origin = new URL(url).origin;
        const date = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
        const saved = await page.request.post(origin+'/api',{headers:{Origin:origin},data:{
          action:'submitLaunch',requestKey:randomUUID(),
          registro:{company:'EM',date,operation:'DEJEM',vehicle:'T-TESTE',area:'Área fictícia',team:'ADM',shift:'Matutino',values:{r51:1}}
        }});
        assert.equal(saved.status(),200);
        const {launch} = await saved.json();
        await page.locator('#lcFilterCompany').selectOption('EM');
        const details = page.locator(`#lcTableBody [data-detail-id="${launch.id}"]`);
        await details.waitFor();
        await details.click();
        await page.locator('#detailModal').waitFor();
        await page.locator('#detailModal [data-close-modal]').click();
      }
      if (width === 390 && !await page.locator('[data-view="policiais"]').isVisible()) await page.locator('#mobileMenuBtn').click();
      await page.locator('[data-view="policiais"]').click();
      await page.locator('#btnOpenOfficerImport').click();
      await page.locator('#officerCsv').waitFor();
      let importedRe;
      if (width === 1366) {
        const suffix = Math.floor(Math.random()*900+100);
        const re1 = `970${suffix}-0`, re2 = `971${suffix}-0`;
        importedRe = re1;
        const modelDownload = page.waitForEvent('download');
        await page.locator('#btnOfficerImportModel').click();
        const template = await readFile(await (await modelDownload).path(),'utf8');
        assert.equal(template.trim(),'nome;nome de guerra;posto ou graduação;re;telefone;email;companhia');
        await page.locator('#officerCsv').setInputFiles({
          name:'policiais-ficticios.csv',mimeType:'text/csv',buffer:Buffer.from(
            `${template.trim()};perfil\n"José Fictício";FICTÍCIO;Sd PM;${re1};(81) 8765-0100;teste${suffix}@policiamilitar.sp.gov.br;2ª Cia;Administrador\nMaria Fictícia;MARIA;Cb PM;${re2};;outro${suffix}@policiamilitar.sp.gov.br;4ª Cia;Administrador\n`)
        });
        await page.locator('#officerImportConfirmEmails').check();
        await page.locator('#btnImportOfficers').click();
        await page.locator('#officerImportStatus').getByText(/2 cadastro\(s\) criado/).waitFor();
      }
      await page.locator('#btnCloseOfficerImport').click();
      if (width === 1366) {
        const imported = page.locator('#officersBody tr').filter({hasText:importedRe});
        await imported.getByRole('button',{name:'Editar cadastro'}).click();
        const ownerOption = page.locator('#ofRole option[value="Proprietário"]');
        await page.locator('#ofOwnerHint').getByText(/trocar a senha temporária/).waitFor();
        assert.equal(await ownerOption.isDisabled(),true);
        await page.locator('#officerModal [data-close-modal]').click();
        const firstLogin = await browser.newPage({viewport:{width,height}});
        try {
          await firstLogin.goto(url);
          await firstLogin.locator('#loginRe').fill(importedRe);
          await firstLogin.locator('#loginPass').fill(importedRe);
          await firstLogin.locator('#btnLogin').click();
          await firstLogin.locator('#changePassModal').waitFor();
          assert.equal(await firstLogin.locator('#cpCurrentWrap').isVisible(),false);
          assert.equal(await firstLogin.locator('#resetForm').isVisible(),false);
          const personal = randomBytes(12).toString('hex');
          await firstLogin.locator('#cpNew').fill(personal);
          await firstLogin.locator('#cpConfirm').fill(personal);
          await firstLogin.getByRole('button',{name:'Salvar nova senha'}).click();
          await firstLogin.locator('#changePassModal').waitFor({state:'hidden'});
          assert.equal(await firstLogin.locator('#activities input').count(),15);
          await firstLogin.locator('#activities input[value=RDA]').check();
          await firstLogin.locator('#stepNext').click();
          await firstLogin.getByText(/Escala não localizada/).waitFor();
          assert.equal(await firstLogin.locator('#fVehicle').isEditable(),false);
          await firstLogin.route('**/api',route=>route.request().postDataJSON()?.action==='myAssignments'
            ? route.fulfill({json:{ok:true,choices:[{id:randomUUID(),vehicle:'T-01234',from:'06:00',to:'18:00'}]}}) : route.continue());
          const company = firstLogin.locator('#fCompany');
          assert.equal(await company.inputValue(),'2ª Cia');
          assert.equal(await firstLogin.locator('#fVehicle').inputValue(),'');
          await company.selectOption('4ª Cia');
          assert.equal(await firstLogin.locator('#fArea').inputValue(),'');
          assert.equal(await firstLogin.locator('#fArea').evaluate(el=>el.validity.valueMissing),true);
          await firstLogin.locator('#fArea').fill('Área fictícia');
          await firstLogin.locator('#mapInfo.ready').waitFor();
          await firstLogin.locator('#fShift').selectOption('Matutino');
          assert.equal(await firstLogin.locator('#tracks button').count(),6);
          const nextStep = () => firstLogin.locator('#stepNext').click();
          await nextStep();
          await firstLogin.locator('#metricSearch').fill('Pessoas abordadas');
          await firstLogin.locator('[data-metric-id="r61"]').fill('20');
          await nextStep();
          await firstLogin.locator('#osYes').click();
          await nextStep();
          await firstLogin.locator('#stepErr').waitFor();
          await firstLogin.locator('[data-os-field="osNumber"]').fill('0010326');
          await firstLogin.locator('[data-os-field="startTime"]').fill('08:00');
          await firstLogin.locator('[data-os-field="endTime"]').fill('09:00');
          await firstLogin.locator('[data-os-field="area"]').fill('Área de teste');
          await firstLogin.locator('[data-os-metric="r61"]').fill('15');
          await nextStep();
          await nextStep();
          const total = firstLogin.locator('#checkBody .score').filter({hasText:'Pessoas abordadas'}).locator('b');
          assert.equal(await total.innerText(),'35');
          await firstLogin.locator('#checkBody [data-goto="orders"]').click();
          firstLogin.once('dialog',dialog=>dialog.accept());
          await firstLogin.locator('#osNo').click();
          await firstLogin.locator('#tracks [data-goto="review"]').click();
          assert.equal(await total.innerText(),'20');
          await firstLogin.locator('#checkBody').waitFor();
          await firstLogin.locator('#tracks [data-goto=activity]').click();
          await firstLogin.locator('#activities input[value=DEJEM]').check();
          await nextStep();
          await company.selectOption('4ª Cia');
          await firstLogin.locator('#fVehicle').fill('T-TESTE');
          await firstLogin.locator('#fArea').fill('Área fictícia');
          await firstLogin.locator('#fShift').selectOption('Matutino');
          await nextStep();
          await firstLogin.locator('#metricSearch').fill('Pessoas abordadas');
          await firstLogin.locator('[data-metric-id="r61"]').fill('20');
          await nextStep();await nextStep();
          const submitted = firstLogin.waitForResponse(res => res.request().postData()?.includes('"submitLaunch"') && res.ok());
          firstLogin.once('dialog',dialog=>dialog.accept());
          await firstLogin.locator('#btnSubmitLaunch').click();
          assert.equal((await (await submitted).json()).launch.company,'4ª Cia');
        } finally {
          await firstLogin.close();
        }
        await imported.locator('a[href="https://wa.me/558187650100"]').waitFor();
        await imported.getByRole('button',{name:'Editar cadastro'}).click();
        await page.locator('#officerModal').waitFor();
        assert.equal(await page.locator('#ofWarName').inputValue(),'FICTÍCIO');
        assert.equal(await page.locator('#ofRole').inputValue(),'Policial');
        assert.equal(await ownerOption.isEnabled(),true);
        assert.equal(await page.locator('#ofTeam').count(),0);
        await page.locator('#officerModal [data-close-modal]').click();
        page.once('dialog',dialog=>dialog.accept(importedRe));
        await imported.getByRole('button',{name:'Excluir cadastro'}).click();
        await imported.waitFor({state:'detached'});
      }
      await page.locator('#btnOpenNewOfficer').waitFor();
      await page.locator('#btnOpenNewOfficer').click();
      await page.locator('#ofRank').waitFor();
      assert.equal(await page.locator('#ofRank option').count(),13);
      await page.locator('#ofPhone').waitFor();
      assert.equal(await page.locator('#ofTeam option').filter({hasText:/DEJEM|DELEGADA/i}).count(),0);
      await page.locator('#officerModal [data-close-modal]').click();
      if (width === 390 && !await page.locator('[data-view="novo-lancamento"]').isVisible()) await page.locator('#mobileMenuBtn').click();
      await page.locator('[data-view="novo-lancamento"]').click();
      await page.route('**/api', route=>route.request().postDataJSON()?.action==='myAssignments'
        ? route.fulfill({json:{ok:true,choices:[{id:randomUUID(),vehicle:'T-TESTE',from:'06:00',to:'18:00'}]}}) : route.continue());
      await page.locator('#activities input[value=RDA]').check();
      await page.locator('#stepNext').click();
      await page.locator('#mapInfo.ready').waitFor();
      await page.locator('#fArea').fill('Área fictícia');
      await page.locator('#fEndTime').fill('');
      await page.locator('#fStartTime').fill('22:00');
      await page.locator('#formLaunchWarnings').getByText(/Só um dos dois campos/).waitFor();
      await page.locator('#fEndTime').fill('22:00');
      await page.locator('#formLaunchWarnings').getByText(/Início e fim são iguais/).waitFor();
      await page.locator('#fEndTime').fill('06:00');
      assert.equal(await page.locator('#formLaunchWarnings li').count(),0);
      assert.equal(await page.locator('#btnCopyWhats').count(),0);
      await page.locator('#tracks [data-goto="reports"]').click();
      await page.locator('#btnAddBo').click();
      const bo = page.locator('.bo-row').last();
      await bo.getByLabel('Natureza',{exact:true}).fill('L-12');
      await bo.getByLabel('BOPC',{exact:true}).fill('QR3947');
      assert.equal(await bo.getByLabel('Natureza',{exact:true}).inputValue(),'L-12');
      assert.equal(await bo.getByLabel('BOPC',{exact:true}).inputValue(),'QR3947');
      assert.ok(await bo.evaluate(el=>el.getBoundingClientRect().right <= innerWidth + 1));
      await page.screenshot({path:'test-results/painel-'+width+'.png'});
      if (width === 1366) {
        await page.locator('[data-view="planilhas"]').click();
        await page.locator('#selDailyCompany').selectOption('ALL');
        const daily = page.waitForEvent('download',{timeout:20000});
        await page.locator('#dailySheetsBody [data-download-day]').first().click();
        assert.match((await daily).suggestedFilename(),/^RDA_DIARIO_BTL_/);
        const downloaded = page.waitForEvent('download',{timeout:20000});
        await page.locator('#btnDownloadMonthly').click();
        const file = await downloaded;
        assert.match(file.suggestedFilename(),/\.xlsx$/);
        await file.saveAs('test-results/browser-mensal.xlsx');
      }
      await page.locator('#btnLogout').click();
      await page.locator('#loginForm').waitFor();
    }
    console.log('Chrome',width+'×'+height,'OK');
    await page.close();
  }
  assert.deepEqual(failures,[]);
} finally {
  await browser.close();
}

