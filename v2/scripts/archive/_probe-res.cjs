const {chromium}=require('playwright-core');const {CHROME}=require('./browser.cjs');
const path=require('path');const fs=require('fs');
(async()=>{
const pkg=path.resolve(__dirname,'..','dist');
const data=JSON.parse(fs.readFileSync(path.resolve(__dirname,'..','fixtures','v484-theme-seed.json'),'utf8'));
const res=(data.resources||[]).find(r=>r.id==='e2e-v430-new-captured-resource');
if(res){ res.usageScenario='触发时机 → 需要给客户讲「Mac 上有哪些可直接装的工具」时调用。'; res.customFields={...(res.customFields||{}), custom_source_note:'用户自己写的字符串值', custom_meta:{readOnly:true}}; }
const ctx=await chromium.launchPersistentContext('',{headless:true,viewport:{width:1440,height:900},executablePath:CHROME,ignoreDefaultArgs:['--disable-extensions'],args:['--disable-extensions-except='+pkg,'--load-extension='+pkg,'--hide-scrollbars']});
let [w]=ctx.serviceWorkers(); if(!w) w=await ctx.waitForEvent('serviceworker',{timeout:20000});
const ext=new URL(w.url()).host; const base='chrome-extension://'+ext+'/src/newtab/index.html';
const page=await ctx.newPage(); await page.goto(base,{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.evaluate(async d=>{await chrome.storage.local.set({zy_data_v2:d,zy_ui_v2:{theme:'oppo'}})},data);
await new Promise(r=>setTimeout(r,500)); await page.reload({waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.goto(base+'#/?tab=resource',{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
const probe=await page.evaluate(()=>({
  handLink: document.querySelectorAll('.hand-link').length,
  pcpRow: document.querySelectorAll('.pcp-row').length,
  pcpCard: document.querySelectorAll('.pcp-card').length,
  handRows: document.querySelectorAll('.hand-row, .hand-item, .res-row').length,
  sample: [...document.querySelectorAll('.hand-link')].slice(0,3).map(e=>e.textContent.trim().slice(0,40)),
}));
console.log('资源页:',JSON.stringify(probe));
// theme-audit 的做法：prep 点击 .hand-link，再点 .pcp-row / .pcp-card
await page.locator('.hand-link').first().click({timeout:10000}).catch(e=>console.log('prep fail',e.message.split('\n')[0]));
await new Promise(r=>setTimeout(r,1500));
const afterPrep=await page.evaluate(()=>({
  pcpRow: document.querySelectorAll('.pcp-row').length,
  pcpCard: document.querySelectorAll('.pcp-card').length,
  drawer: document.querySelectorAll('.drawer').length,
  refForm: document.querySelectorAll('.ref-form').length,
}));
console.log('prep 后:',JSON.stringify(afterPrep));
if(afterPrep.pcpRow||afterPrep.pcpCard){
  const sel = afterPrep.pcpRow?'.drawer .pcp-row':'.drawer .pcp-card';
  await page.locator(sel).first().click({timeout:10000}).catch(e=>console.log('card fail',e.message.split('\n')[0]));
  for(let i=0;i<40;i++){ const ok=await page.locator('.drawer .ref-form').first().isVisible().catch(()=>false); if(ok)break; await page.waitForTimeout(150); }
  const form=await page.evaluate(()=>{
    const f=document.querySelector('.drawer .ref-form');
    if(!f) return null;
    const usage=f.querySelector('.ref-usage');
    const wraps=f.querySelectorAll('.ref-ta-wrap');
    return {
      handles: f.querySelectorAll('.ref-ta-resize').length,
      noteH: wraps[0]?Math.round(wraps[0].querySelector('textarea').getBoundingClientRect().height):null,
      usageH: usage?Math.round(usage.getBoundingClientRect().height):null,
      usageLen: usage?usage.value.length:0,
      editableCustom: f.querySelectorAll('.ref-custom-in').length,
      readOnlyCustom: f.querySelectorAll('.ref-custom code').length,
      customDetails: !!f.querySelector('.ref-custom'),
    };
  });
  console.log('表单:',JSON.stringify(form));
  if(form && form.customDetails){ await page.locator('.drawer .ref-custom summary').first().click().catch(()=>{}); await new Promise(r=>setTimeout(r,500)); }
  await page.locator('.drawer').first().screenshot({path:'/tmp/probe-res-drawer.png'}).catch(e=>console.log('shot fail',e.message));
}
await ctx.close();
})().catch(e=>{console.error(e);process.exit(1)});
