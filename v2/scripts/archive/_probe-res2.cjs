const {chromium}=require('playwright-core');const {CHROME}=require('./browser.cjs');
const path=require('path');const fs=require('fs');
(async()=>{
const pkg=path.resolve(__dirname,'..','dist');
const data=JSON.parse(fs.readFileSync(path.resolve(__dirname,'..','fixtures','v484-theme-seed.json'),'utf8'));
const res=(data.resources||[]).find(r=>r.id==='e2e-v430-new-captured-resource');
res.usageScenario='触发时机 → 需要给客户讲「Mac 上有哪些可直接装的工具」时调用；如何调用 → 双击打开原站；预期产物 → 1–2 个可下载的 App 清单。';
res.customFields={...(res.customFields||{}), custom_source_note:'用户自己写的字符串值（可改）', custom_meta:{readOnly:true}};
console.log('目标卡标题:', res.title);
const ctx=await chromium.launchPersistentContext('',{headless:true,viewport:{width:1440,height:900},executablePath:CHROME,ignoreDefaultArgs:['--disable-extensions'],args:['--disable-extensions-except='+pkg,'--load-extension='+pkg,'--hide-scrollbars']});
let [w]=ctx.serviceWorkers(); if(!w) w=await ctx.waitForEvent('serviceworker',{timeout:20000});
const ext=new URL(w.url()).host; const base='chrome-extension://'+ext+'/src/newtab/index.html';
const page=await ctx.newPage(); await page.goto(base,{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.evaluate(async d=>{await chrome.storage.local.set({zy_data_v2:d,zy_ui_v2:{theme:'oppo'}})},data);
await new Promise(r=>setTimeout(r,500)); await page.reload({waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.goto(base+'#/?tab=resource',{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.locator('.hand-link').first().click({timeout:10000}).catch(()=>{});
await new Promise(r=>setTimeout(r,1500));
const rows=await page.evaluate(()=>[...document.querySelectorAll('.drawer .pcp-row')].map((e,i)=>({i, t:e.textContent.trim().slice(0,50)})));
console.log('行数', rows.length); rows.slice(0,8).forEach(r=>console.log(' ',r.i,r.t));
// 按标题点目标行
const idx = await page.evaluate((title)=>{
  const list=[...document.querySelectorAll('.drawer .pcp-row')];
  const hit=list.find(e=>e.textContent.includes(title));
  if(!hit) return -1;
  hit.scrollIntoView({block:'center'});
  return list.indexOf(hit);
}, res.title.slice(0,20));
console.log('命中行 idx =', idx);
if(idx>=0){
  await page.locator('.drawer .pcp-row').nth(idx).click({timeout:10000}).catch(e=>console.log('click fail',e.message.split('\n')[0]));
  for(let i=0;i<40;i++){ const ok=await page.locator('.drawer .ref-form').first().isVisible().catch(()=>false); if(ok)break; await page.waitForTimeout(150); }
  const form=await page.evaluate(()=>{
    const f=document.querySelector('.drawer .ref-form');
    if(!f) return null;
    const usage=f.querySelector('.ref-usage');
    const wraps=f.querySelectorAll('.ref-ta-wrap');
    return {handles:f.querySelectorAll('.ref-ta-resize').length, noteH:wraps[0]?Math.round(wraps[0].querySelector('textarea').getBoundingClientRect().height):null, usageH:usage?Math.round(usage.getBoundingClientRect().height):null, usageLen:usage?usage.value.length:0, editableCustom:f.querySelectorAll('.ref-custom-in').length, readOnlyCustom:f.querySelectorAll('.ref-custom code').length, customDetails:!!f.querySelector('.ref-custom'), title:f.querySelector('.ds-h1')?f.querySelector('.ds-h1').textContent.trim().slice(0,40):null};
  });
  console.log('表单:',JSON.stringify(form));
  if(form&&form.customDetails){ await page.locator('.drawer .ref-custom summary').first().click().catch(()=>{}); await new Promise(r=>setTimeout(r,600)); }
  const after=await page.evaluate(()=>{const f=document.querySelector('.drawer .ref-form');return f?{editableCustom:f.querySelectorAll('.ref-custom-in').length, readOnlyCustom:f.querySelectorAll('.ref-custom code').length}:null;});
  console.log('展开自定义后:',JSON.stringify(after));
  await page.locator('.drawer').first().screenshot({path:'/tmp/probe-res-drawer.png'}).catch(()=>{});
}
await ctx.close();
})().catch(e=>{console.error(e);process.exit(1)});
