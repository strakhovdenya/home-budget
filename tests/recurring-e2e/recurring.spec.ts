import fs from 'node:fs';import {randomUUID} from 'node:crypto';import {installSession} from '../e2e/support/session';
import {test,expect,contextFor,foreign,clock,own,noWrite,actionFrom,argsOf,invoke,resultOf,t,tabs,periodNav,section,offer,open,review,commit,replay,rows,allowed,state,same,database,type Action} from '../e2e/support/recurring-proof';
import pg from 'pg';
import type {Page,BrowserContext} from '@playwright/test';
function scenario(name:string,run:(page:Page,ctx:BrowserContext)=>Promise<void>){test(name,async({browser})=>{
 const ctx=await contextFor(browser),other=await foreign(),day=await clock(),errors:string[]=[];
 ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));ctx.on('dialog',d=>d.accept());
 try{
  await noWrite('E_PRIVILEGES_AND_SEPARATE_PASSWORD',async()=>{
   await database(async c=>{const r=(await c.query("SELECT current_user role,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) super,has_schema_privilege('public','CREATE') ddl,has_column_privilege('users','google_subject','UPDATE') identity,has_column_privilege('accounts','active_allocation_revision_id','UPDATE') head,pg_has_role(current_user,'hb_migrator','MEMBER') migrator")).rows[0];expect(r.role==='hb_e_runtime'&&!r.super&&!r.ddl&&!r.identity&&!r.head&&!r.migrator,'E_MINIMUM_RUNTIME_ROLE').toBe(true);const inserted=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND has_table_privilege(current_user,quote_ident(schemaname)||'.'||quote_ident(tablename),'INSERT') ORDER BY tablename")).rows.map(r=>r.tablename);same(inserted,['audit_events','budget_periods','budget_updates','historical_positions','obligation_events','obligations','ordering_revisions'],'E_EXACT_INSERT_GRANTS');const deleted=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND has_table_privilege(current_user,quote_ident(schemaname)||'.'||quote_ident(tablename),'DELETE')")).rows;expect(deleted.length===0,'E_NO_DELETE_GRANTS').toBe(true);});
   const target=new URL(process.env.TEST_DATABASE_URL!);target.username='hb_migrator';const client=new pg.Client({connectionString:target.toString()});let code:unknown;try{await client.connect();}catch(e){code=(e as {code?:unknown}).code;}finally{await client.end().catch(()=>{});}expect(code==='28P01','E_RUNTIME_PASSWORD_CANNOT_AUTHENTICATE_MIGRATOR').toBe(true);
  });
  const page=await ctx.newPage();await run(page,ctx);expect(errors,'E_NO_BROWSER_ERROR').toEqual([]);expect((await page.locator('body').innerText()).includes('E FORBIDDEN')).toBe(false);expect(await page.evaluate(()=>[...Object.keys(localStorage),...Object.keys(sessionStorage)].filter(k=>k!=='home-budget-mode'))).toEqual([]);expect(await page.evaluate(async()=>(await indexedDB.databases()).length)).toBe(0);
  test.info().annotations.push({type:'runtime',description:'Chromium '+browser.version()+'; Berlin '+day.today+'; exact seven INSERT grants; no head/identity/DDL/DELETE/member rights; migrator authentication refused 28P01'});
 }finally{same(await foreign(),other,'E_FOREIGN_USERS_AND_ALL_ROWS_UNCHANGED');expect((await clock()).today===day.today,'E_NO_CALENDAR_ROLLOVER').toBe(true);await ctx.close();}
});}
scenario('E-01 T01 Later cancel no-write then ACCEPT5400 exact receipt and original replay',async p=>{
 await noWrite('E_OPEN_LATER_RELOAD_CANCEL',async()=>{await open(p);await offer(p).getByRole('button',{name:t.later,exact:true}).click();await expect(offer(p)).toHaveCount(0);await p.reload();await expect(offer(p)).toBeVisible();await review(p,'ACCEPT');await section(p).getByRole('button',{name:t.cancel,exact:true}).click();});
 const before=await rows(),d=await clock();await review(p,'ACCEPT');const saved=await commit(p);await allowed(before,'ACCEPT',saved.result.value as Record<string,unknown>);const cmd=argsOf(saved.action)[0] as {payload:{originPeriod:string;fundingPeriod:string;amountCents:string}};same([cmd.payload.originPeriod,cmd.payload.fundingPeriod,cmd.payload.amountCents],[d.period,d.period,'5400'],'E_T01_CONTEXT_AND_CENTS');await replay(p,saved.action,saved.result.value);const out=await state(p,{[d.period]:'5400'});expect(out.F===64600n&&out.safe===64600n).toBe(true);
});
scenario('E-02 T02 edited ACCEPT5000 does not edit configuration or bank',async p=>{await open(p);const before=await rows();await review(p,'ACCEPT','50.00');const s=await commit(p);await allowed(before,'ACCEPT',s.result.value as Record<string,unknown>);const d=await clock(),r=await state(p,{[d.period]:'5000'});expect(r.F===65000n).toBe(true);await replay(p,s.action,s.result.value);});
scenario('E-03 T02 terminal DECLINE survives reload renewed synthetic session and cross-outcome replay',async(p,ctx)=>{
 await open(p);const before=await rows();await review(p,'DECLINE');const s=await commit(p);await allowed(before,'DECLINE',s.result.value as Record<string,unknown>);await replay(p,s.action,s.result.value);
 const cmd=argsOf(s.action)[0] as {payload:Record<string,unknown>};await noWrite('E_DECLINE_TERMINAL_REPLAY',async()=>{const newKey=resultOf((await invoke(p,s.action,[{...cmd,requestId:randomUUID()}])).body);expect(newKey?.ok===true).toBe(true);same(newKey!.value,s.result.value,'E_DECLINE_NEW_KEY_ORIGINAL');const accept=resultOf((await invoke(p,s.action,[{...cmd,requestId:randomUUID(),payload:{...cmd.payload,action:'ACCEPT',fundingPeriod:cmd.payload.originPeriod,amountCents:'5400',placement:null}}])).body);expect(accept?.ok===false&&accept.code==='TEMPLATE_ALREADY_DECLINED').toBe(true);await p.reload();await expect(offer(p)).toHaveCount(0);});
 const next=await contextFor(ctx.browser()!);try{await noWrite('E_RENEWED_SYNTHETIC_SESSION',async()=>{const q=await next.newPage();await open(q);await expect(offer(q)).toHaveCount(0);});}finally{await next.close();}await state(p,{});
});
scenario('E-04 Later disable re-enable next context never accepts automatically',async p=>{
 await open(p);await noWrite('E_LATER_INERT',()=>offer(p).getByRole('button',{name:t.later,exact:true}).click());
 await p.getByRole('tab',{name:tabs.templates,exact:true}).click();
 for(const enabled of [false,true]){const before=await rows();await section(p).getByRole('button',{name:enabled?t.enable:t.disable,exact:true}).click();const s=await commit(p);await allowed(before,'CONFIG',s.result.value as Record<string,unknown>);await replay(p,s.action,s.result.value);}
 const d=await clock();await noWrite('E_NEXT_CONTEXT_ONLY_OFFERS',async()=>{await open(p,d.future);await expect(offer(p)).toBeVisible();await p.reload();await expect(offer(p)).toBeVisible();});await state(p,{});
});
for(const accept of [true,false])scenario((accept?'E-05':'E-06')+' T03 old M debt retained new P '+(accept?'ACCEPT D36 safe59200':'DECLINE safe64600'),async p=>{const d=await clock(),old=await own(),m=String(old.budget_periods.find(r=>r.period!==d.period&&r.period!==d.future)!.period);await open(p);const before=await rows();await review(p,accept?'ACCEPT':'DECLINE');const s=await commit(p);await allowed(before,accept?'ACCEPT':'DECLINE',s.result.value as Record<string,unknown>);const r=await state(p,{[m]:'5400',...(accept?{[d.period]:'5400'}:{})});expect(r.safe===(accept?59200n:64600n)&&r.R[m]===5400n&&(r.A[m]??0n)-r.R[m]===-5400n).toBe(true);await replay(p,s.action,s.result.value);});
const marker=(s:string)=>fs.writeFileSync('/work/test-results/e-control/'+s,s),wait=async(s:string)=>expect.poll(()=>fs.existsSync('/work/test-results/e-control/'+s),{timeout:4000}).toBe(true);
for(const mixed of [true,false])scenario((mixed?'E-07':'E-08')+' two real backends '+(mixed?'ACCEPT DECLINE':'ACCEPT ACCEPT')+' exactly one terminal winner',async(p,ctx)=>{
 const q=await ctx.newPage();await open(p);await open(q);await review(p,'ACCEPT');await review(q,mixed?'DECLINE':'ACCEPT');const before=await rows(),pending=[p,q].map(page=>page.waitForResponse(r=>r.request().method()==='POST'&&!!r.request().headers()['next-action']));
 marker('hold');await wait('held');let responses;try{const clicks=[p,q].map(page=>section(page).getByRole('button',{name:t.confirm,exact:true}).click());await wait('overlapped');const proof=JSON.parse(fs.readFileSync('/work/test-results/e-control/overlap.json','utf8')) as {pids:number[];blocker:number;rows:{pid:number;blockers:number[];wait_event_type:string}[]};expect(new Set(proof.pids).size===2).toBe(true);const graph=new Map(proof.rows.map(r=>[r.pid,r]));const reaches=(pid:number,seen=new Set<number>()):boolean=>pid===proof.blocker||(!seen.has(pid)&&(seen.add(pid),graph.get(pid)?.blockers.some(n=>reaches(n,new Set(seen)))===true));expect(proof.pids.every(n=>graph.get(n)?.wait_event_type==='Lock'&&reaches(n)),'E_TWO_PG_BACKENDS_BLOCKED_ON_OWN_BARRIER').toBe(true);marker('release');await Promise.all(clicks);responses=await Promise.all(pending);}finally{marker('release');}
 const out=await Promise.all(responses.map(async r=>{await r.finished();return{r,result:resultOf(await r.text())!};}));expect(out.filter(r=>r.result.ok).length===1,'E_ONE_WINNER').toBe(true);const winner=out.find(r=>r.result.ok)!,loser=out.find(r=>!r.result.ok)!;expect(['TEMPLATE_ALREADY_ACCEPTED','TEMPLATE_ALREADY_DECLINED'].includes(String(loser.result.code))).toBe(true);const action=actionFrom(winner.r.request()),kind=(argsOf(action)[0] as {payload:{action:'ACCEPT'|'DECLINE'}}).payload.action;await allowed(before,kind,winner.result.value as Record<string,unknown>);await replay(p,action,winner.result.value);const d=await clock();await state(p,kind==='ACCEPT'?{[d.period]:'5400'}:{});test.info().annotations.push({type:'concurrency',description:'Two distinct actual blocked PostgreSQL runtime backends; barrier graph to owned lock; exactly one terminal batch'});
});
async function unknown(p: Page, committed: boolean) {
  let packet: Action | undefined;
  const isObligationsPath = (url: URL) => url.pathname === '/obligations';
  await p.route(isObligationsPath, async (route) => {
    if (route.request().method() === 'POST' && route.request().headers()['next-action']) {
      packet = actionFrom(route.request());
      if (committed) {
        const response = await route.fetch();
        expect(resultOf(await response.text())?.ok === true, 'E_REAL_SERVER_COMMIT_BEFORE_RESPONSE_LOSS').toBe(true);
      }
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await section(p).getByRole('button', { name: t.confirm, exact: true }).click();
  await expect(section(p).getByRole('button', { name: t.status, exact: true })).toBeVisible();
  await p.unroute(isObligationsPath);
  expect(!!packet).toBe(true);
  return packet!;
}
scenario('E-09 lost response after real ACCEPT status original replay no duplicate',async p=>{await open(p);const before=await rows();await review(p,'ACCEPT');const action=await unknown(p,true);const request=(argsOf(action)[0] as {requestId:string}).requestId,receipt=(await rows()).budget_updates.find(r=>r.request_id===request)!.result as Record<string,unknown>;await allowed(before,'ACCEPT',receipt);await noWrite('E_STATUS_READ_ONLY_COMMITTED',async()=>{await section(p).getByRole('button',{name:t.status,exact:true}).click();await expect(section(p).getByRole('button',{name:t.status,exact:true})).toHaveCount(0);});await replay(p,action,receipt);await state(p,{[(await clock()).period]:'5400'});});
scenario('E-10 unsent UNKNOWN null status then original retry single DECLINE',async p=>{
 await open(p);const before=await rows();await review(p,'DECLINE');const action=await noWrite('E_REQUEST_NOT_SENT',()=>unknown(p,false));
 await noWrite('E_NULL_STATUS_STAYS_UNKNOWN',async()=>{
  const response=p.waitForResponse(r=>r.request().method()==='POST'&&!!r.request().headers()['next-action']&&r.request().headers()['next-action']!==action.id);
  await section(p).getByRole('button',{name:t.status,exact:true}).click();const status=await response;await status.finished();const result=resultOf(await status.text());expect(result?.ok===true&&result.value===null,'E_ACTUAL_NULL_STATUS_NOT_PROOF_OF_ROLLBACK').toBe(true);
  await expect(section(p).getByRole('button',{name:t.retry,exact:true})).toBeEnabled();
 });
 const response=p.waitForResponse(r=>r.request().method()==='POST'&&r.request().headers()['next-action']===action.id);
 await section(p).getByRole('button',{name:t.retry,exact:true}).click();const res=await response;await res.finished();const r=resultOf(await res.text());expect(r?.ok===true).toBe(true);
 same(argsOf(actionFrom(res.request())),argsOf(action),'E_RETRY_ORIGINAL_COMMAND');await expect(section(p).getByRole('button',{name:t.status,exact:true})).toHaveCount(0);await allowed(before,'DECLINE',r!.value as Record<string,unknown>);await replay(p,action,r!.value);
});
scenario('E-11 stale configuration revision refuses reviewed decision exact no-write', async (p, ctx) => {
  await open(p);
  await review(p, 'ACCEPT');
  const q = await ctx.newPage();
  await open(q);
  await q.getByRole('tab', { name: tabs.templates, exact: true }).click();
  const before = await rows();
  await section(q).getByRole('button', { name: t.disable, exact: true }).click();
  const saved = await commit(q);
  await allowed(before, 'CONFIG', saved.result.value as Record<string, unknown>);
  await noWrite('E_STALE_CONFIG_DECISION', async () => {
    const pending = p.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['next-action']);
    await section(p).getByRole('button', { name: t.confirm, exact: true }).click();
    const res = await pending;
    await res.finished();
    const r = resultOf(await res.text());
    expect(r?.ok === false && ['STALE_REVISION', 'STALE_TEMPLATE'].includes(String(r.code))).toBe(true);
    await expect(section(p).getByRole('alert')).toHaveText(t.stale);
  });
  await p.reload();
  await expect(offer(p)).toHaveCount(0);
});
scenario('E-12 D57 context guard ownership expired session changed original command refusals', async (p, ctx) => {
  await open(p);
  await section(p).getByRole('button', { name: periodNav.pickMonth, exact: true }).click();
  await review(p, 'ACCEPT');
  await expect(section(p).getByRole('button', { name: t.load, exact: true })).toBeDisabled();
  await expect(section(p).getByRole('button', { name: periodNav.pickMonth, exact: true })).toBeDisabled();
  await expect(section(p).getByRole('navigation').getByRole('combobox')).toBeDisabled();
  await expect(section(p).getByRole('navigation').getByRole('spinbutton')).toBeDisabled();
  const action = await noWrite('E_UNSENT_SECURITY_PACKET', () => unknown(p, false));
  const cmd = argsOf(action)[0] as { payload: Record<string, unknown> };
  const d = await clock();
 const all=await rows(),ownerAccount=(await own()).accounts[0],foreignAccount=all.accounts.find(r=>r.id!==ownerAccount.id);
 await noWrite('E_MALFORMED_FORGED_SCOPE_CONTEXT',async()=>{const foreignBatch=all.budget_updates.find(r=>r.account_id===foreignAccount!.id&&r.kind==='TEMPLATE_CONFIG')!,foreignControl=all.audit_events.find(r=>r.budget_update_id===foreignBatch.id)!,foreignTemplate=(foreignControl.before_after as {entity:{id:string}}).entity.id;
  for(const patched of [{...cmd,payload:{...cmd.payload,fundingPeriod:d.future}},{...cmd,payload:{...cmd.payload,originPeriod:'2026-99'}},{...cmd,ownerUserId:foreignAccount!.owner_user_id,accountId:foreignAccount!.id},{...cmd,payload:{...cmd.payload,templateId:foreignTemplate,templateVersion:foreignBatch.id}}]){const r=resultOf((await invoke(p,action,[patched])).body);expect(r?.ok===false,'E_UNTRUSTED_COMMAND_REJECTED').toBe(true);}
  const statusResponse=p.waitForResponse(r=>r.request().method()==='POST'&&!!r.request().headers()['next-action']);await section(p).getByRole('button',{name:t.status,exact:true}).click();const status=await statusResponse;await status.finished();expect(resultOf(await status.text())?.value===null).toBe(true);const foreignStatus=resultOf((await invoke(p,actionFrom(status.request()),[foreignBatch.request_id])).body);expect(foreignStatus?.ok===true&&foreignStatus.value===null,'E_FOREIGN_REQUEST_NOT_DISCLOSED').toBe(true);
  const cookies=await ctx.cookies();try{await installSession(ctx,{maxAge:-180});const expired=resultOf((await invoke(p,action)).body);expect(expired?.ok===false&&['UNAUTHORIZED','FORBIDDEN'].includes(String(expired.code))).toBe(true);await ctx.clearCookies();const absent=resultOf((await invoke(p,action)).body);expect(absent?.ok===false&&['UNAUTHORIZED','FORBIDDEN'].includes(String(absent.code))).toBe(true);}finally{await ctx.clearCookies();await ctx.addCookies(cookies);}});
 const before=await rows(),response=resultOf((await invoke(p,action)).body);expect(response?.ok===true).toBe(true);await allowed(before,'ACCEPT',response!.value as Record<string,unknown>);await replay(p,action,response!.value);await noWrite('E_CHANGED_ORIGINAL_CONFLICT',async()=>{const r=resultOf((await invoke(p,action,[{...cmd,reason:'Changed original command'}])).body);expect(r?.ok===false&&r.code==='REQUEST_PAYLOAD_CONFLICT').toBe(true);});await state(p,{[d.period]:'5400'});
});
scenario('HB31-S07 H-1 browser tabs month navigation and Back/Forward preserve period without extra writes',async p=>{
 const d=await clock();
 const monthLabel=(period:string)=>new Intl.DateTimeFormat('en',{year:'numeric',month:'long',timeZone:'Europe/Berlin'}).format(new Date(period+'-01T12:00:00Z'));
 const expectedCurrent=t.periodContext.replace('{month}',monthLabel(d.period));
 const expectedFuture=t.periodContext.replace('{month}',monthLabel(d.future));
 await noWrite('HB31_BROWSER_TABS_BACK_FORWARD',async()=>{
  await p.goto('/obligations');
  await expect(p.getByRole('tab',{name:tabs.obligations,exact:true})).toHaveAttribute('aria-selected','true');
  let requests=0;
  const countRequest=(req:{url:()=>string})=>{
   if(new URL(req.url()).pathname==='/obligations'){
    requests++;
   }
  };
  p.on('request',countRequest);
  try{
   await p.getByRole('tab',{name:tabs.toAdd,exact:true}).click();
   await expect(p).toHaveURL(/\/obligations\?tab=to-add$/);
   await expect(section(p)).toContainText(expectedCurrent);
   expect(requests,'HB31_TAB_CLICK_NO_SERVER_REQUEST').toBe(0);

   await section(p).getByRole('button',{name:periodNav.next.replace('{month}',monthLabel(d.future)),exact:true}).click();
   await expect(p).toHaveURL(new RegExp('/obligations\\?tab=to-add&period='+d.future+'$'));
   await expect(section(p)).toContainText(expectedFuture);

   const requestsBeforeTemplates=requests;
   await p.getByRole('tab',{name:tabs.templates,exact:true}).click();
   await expect(p).toHaveURL(new RegExp('/obligations\\?tab=templates&period='+d.future+'$'));
   await expect(section(p).getByRole('button',{name:t.addTemplate,exact:true})).toBeVisible();
   expect(requests,'HB31_TEMPLATES_TAB_NO_EXTRA_REQUEST').toBe(requestsBeforeTemplates);

   await p.goBack();
   await expect(p).toHaveURL(new RegExp('/obligations\\?tab=to-add&period='+d.future+'$'));
   await expect(p.getByRole('tab',{name:tabs.toAdd,exact:true})).toHaveAttribute('aria-selected','true');
   await expect(section(p)).toContainText(expectedFuture);

   await p.goBack();
   await expect(p).toHaveURL(/\/obligations\?tab=to-add$/);
   await expect(p.getByRole('tab',{name:tabs.toAdd,exact:true})).toHaveAttribute('aria-selected','true');
   await expect(section(p)).toContainText(expectedCurrent);

   await p.goForward();
   await expect(p).toHaveURL(new RegExp('/obligations\\?tab=to-add&period='+d.future+'$'));
   await expect(p.getByRole('tab',{name:tabs.toAdd,exact:true})).toHaveAttribute('aria-selected','true');
   await expect(section(p)).toContainText(expectedFuture);

   await p.goForward();
   await expect(p).toHaveURL(new RegExp('/obligations\\?tab=templates&period='+d.future+'$'));
   await expect(p.getByRole('tab',{name:tabs.templates,exact:true})).toHaveAttribute('aria-selected','true');
   await expect(section(p).getByRole('button',{name:t.addTemplate,exact:true})).toBeVisible();
  }finally{
   p.off('request',countRequest);
  }
 });
});
