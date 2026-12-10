const {chromium}=require('playwright-core');const {CHROME}=require('/Users/beantan/Downloads/zhiyuan0904/v2/scripts/browser.cjs');
const path=require('path');const fs=require('fs');
(async()=>{
const pkg=path.resolve('/Users/beantan/Downloads/zhiyuan0904/v2/dist');
const data=JSON.parse(fs.readFileSync('/Users/beantan/Downloads/zhiyuan0904/v2/fixtures/v484-theme-seed.json','utf8'));
const ctx=await chromium.launchPersistentContext('',{headless:true,viewport:{width:1440,height:900},executablePath:CHROME,ignoreDefaultArgs:['--disable-extensions'],args:['--disable-extensions-except='+pkg,'--load-extension='+pkg,'--hide-scrollbars']});
let [w]=ctx.serviceWorkers(); if(!w) w=await ctx.waitForEvent('serviceworker',{timeout:20000});
const ext=new URL(w.url()).host; const base='chrome-extension://'+ext+'/src/newtab/index.html';
const page=await ctx.newPage(); await page.goto(base,{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.evaluate(async d=>{await chrome.storage.local.set({zy_data_v2:d,zy_ui_v2:{theme:'oppo'}})},data);
await new Promise(r=>setTimeout(r,500)); await page.reload({waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
await page.goto(base+'#/workspace/e2e-main-board',{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,3000));
const info=await page.evaluate(()=>{
  const btns=[...document.querySelectorAll('button')].filter(b=>/论证卡/.test(b.textContent||''));
  return {count:btns.length, labels:btns.map(b=>({t:b.textContent.trim(),cls:b.className})), hash:location.hash, heroBtns:[...document.querySelectorAll('.hero-btn')].map(b=>b.textContent.trim())};
});
console.log('论证卡按钮:',JSON.stringify(info));
if(info.count){
  await page.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/论证卡/.test(x.textContent||'')); b.click();});
  await new Promise(r=>setTimeout(r,1200));
  const modal=await page.evaluate(()=>{
    const argList=document.querySelectorAll('.arg-list li').length;
    const mask=document.querySelector('.modal-mask, .mask, [class*=mask]');
    const wrap=document.querySelector('.modal, [class*=modal]');
    return {argList, hasWrap:!!wrap, wrapCls:wrap?wrap.className:null, txt: wrap?wrap.textContent.trim().slice(0,200):null};
  });
  console.log('弹窗:',JSON.stringify(modal));
}
await ctx.close();
})().catch(e=>{console.error(e);process.exit(1)});
