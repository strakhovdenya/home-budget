import {isDeepStrictEqual} from 'node:util';import {test,expect,type Page} from '@playwright/test';
import {contextFor,foreign,own,identity,clock} from './onboarding-proof';import {census,database,noWrite,hydrated,actionFrom,argsOf,invoke,resultOf,type Action} from './proof';
import en from '../../../src/shared/i18n/messages/en.json' with {type:'json'};
export {test,expect,contextFor,foreign,own,identity,clock,census,database,noWrite,hydrated,actionFrom,argsOf,invoke,resultOf};export type {Action};
export const t=en.recurring,tabs=en.obligationsTabs,periodNav=en.periodNavigation,title='E synthetic monthly bill',same=(a:unknown,b:unknown,label:string)=>expect(isDeepStrictEqual(a,b),label).toBe(true);
export const section=(p:Page)=>p.getByRole('tabpanel');
export const offer=(p:Page)=>section(p).getByRole('heading',{name:title,exact:true}).locator('..');
export async function open(p: Page, period?: string) {
  await p.goto('/obligations?tab=to-add' + (period ? '&period=' + period : ''));
  await expect(section(p)).toBeVisible();
  await hydrated(section(p).getByRole('button', { name: t.load, exact: true }));
}
export async function review(p: Page, action: 'ACCEPT' | 'DECLINE', amount?: string) {
  if (amount) {
    await offer(p).getByRole('button', { name: t.editAmount, exact: true }).click();
    await offer(p).getByRole('textbox', { name: t.amount, exact: true }).fill(amount);
  }
  await offer(p).getByRole('button', { name: action === 'ACCEPT' ? t.accept : t.decline, exact: true }).click();
  await expect(section(p).getByRole('heading', { name: t.review, exact: true })).toBeVisible();
}
export async function commit(p:Page){const pending=p.waitForResponse(r=>r.request().method()==='POST'&&!!r.request().headers()['next-action']);await section(p).getByRole('button',{name:t.confirm,exact:true}).click();const res=await pending;await res.finished();const result=resultOf(await res.text());expect(result?.ok===true,'E_REAL_COMMIT_OK').toBe(true);await expect(section(p).getByRole('button',{name:t.confirm,exact:true})).toHaveCount(0);const action=actionFrom(res.request()),cmd=argsOf(action)[0] as Record<string,unknown>;
 const rows=await own(),batch=rows.budget_updates.find(r=>r.request_id===cmd.requestId);expect(!!batch,'E_DURABLE_REQUEST').toBe(true);same(batch!.result,result!.value,'E_ORIGINAL_RECEIPT');
 const audit=rows.audit_events.find(a=>a.budget_update_id===batch!.id&&['TEMPLATE_CONFIG','TEMPLATE_DECISION'].includes((a.before_after as {entity:{type:string}}).entity.type));expect(!!audit,'E_TYPED_CONTROL_AUDIT').toBe(true);
 const doc=(audit!.before_after as {after:{command:unknown;mapping:unknown}}).after;same(doc.command,{expectedRevision:cmd.expectedRevision,effectiveDate:cmd.effectiveDate,reason:cmd.reason,payload:cmd.payload},'E_ORIGINAL_COMMAND');expect(String(batch!.recorded_seq)===(result!.value as {recordedSeq:string}).recordedSeq,'E_K_RECEIPT_LINK').toBe(true);return{action,result:result!,batch:batch!,doc};}
export async function replay(p:Page,action:Action,receipt:unknown){await noWrite('E_ORIGINAL_KEY_REPLAY',async()=>{const r=resultOf((await invoke(p,action)).body);expect(r?.ok===true,'E_REPLAY_OK').toBe(true);same(r!.value,receipt,'E_REPLAY_EXACT_RECEIPT');});}
export async function rows(){const all=JSON.parse(await census()) as Record<string,string>;return Object.fromEntries(Object.entries(all).map(([k,v])=>[k,JSON.parse(v) as Record<string,unknown>[]]));}
export async function allowed(before:Awaited<ReturnType<typeof rows>>,kind:'ACCEPT'|'DECLINE'|'CONFIG',receipt:Record<string,unknown>){
 const after=await rows(),id=await identity(),batchId=receipt.updateId,mutable=new Set(['accounts','budget_updates','audit_events',...(kind==='ACCEPT'?['obligations','obligation_events','historical_positions','ordering_revisions','budget_periods']:[])]);
 for(const table of Object.keys(before)){if(!mutable.has(table)){same(after[table],before[table],'E_UNCHANGED_'+table);continue;}
  for(const old of before[table]){const next=after[table].find(r=>r.id===old.id);if(table==='accounts'&&old.owner_user_id===id){expect(!!next,'E_ACCOUNT_RETAINED').toBe(true);for(const k of Object.keys(old))if(!['aggregate_revision','recorded_seq'].includes(k))same(next![k],old[k],'E_ACCOUNT_RETAINED_'+k);for(const k of ['aggregate_revision','recorded_seq'])expect(BigInt(String(next![k]))===BigInt(String(old[k]))+1n,'E_ONE_COUNTER_'+k).toBe(true);}else same(next,old,'E_IMMUTABLE_HISTORY_'+table);}
  const added=after[table].filter(r=>!before[table].some(o=>o.id===r.id));if(table==='accounts')expect(added.length===0).toBe(true);else expect(added.every(r=>r.owner_user_id===id&&(table==='budget_updates'?r.id===batchId:table==='budget_periods'||r.budget_update_id===batchId)),'E_ONLY_OWNED_BATCH_WRITES_'+table).toBe(true);
  if(table==='budget_updates'||(kind==='ACCEPT'&&['obligations','obligation_events','historical_positions','ordering_revisions'].includes(table)))expect(added.length===1,'E_ONE_'+table).toBe(true);
  if(table==='audit_events'&&kind!=='ACCEPT')expect(added.length===1,'E_ONLY_CONTROL_AUDIT').toBe(true);
 }
 if(kind==='ACCEPT'){const e=after.obligation_events.find(r=>r.budget_update_id===batchId)!,o=after.obligations.find(r=>r.id===e.obligation_id)!,position=after.historical_positions.find(r=>r.id===e.position_id)!,order=after.ordering_revisions.find(r=>r.budget_update_id===batchId)!,day=await clock();expect(e.action==='CREATE'&&e.status==='UNPAID'&&e.reserve_full===true&&e.is_possible===false&&e.due_date===null&&e.bank_date===null&&e.previous_revision_id===null&&e.outstanding_cents===e.original_cents,'E_ORDINARY_FULL_UNPAID_CREATE').toBe(true);expect(o.originating_period_id===e.funding_period_id,'E_D57_EQUAL_ORIGIN_FUNDING').toBe(true);
  expect(e.effective_date===day.today&&position.historical_date===day.today&&order.historical_date===day.today&&(order.manifest as {positionIds:string[]}).positionIds.includes(String(e.position_id)),'E_CURRENT_H_REVIEWED_ORDER').toBe(true);
  for(const fact of [o,e,position,order])expect(String(fact.recorded_seq)===receipt.recordedSeq&&fact.budget_update_id===batchId,'E_EXACT_SHARED_K').toBe(true);
  const control=after.audit_events.find(r=>r.budget_update_id===batchId&&(r.before_after as {entity:{type:string}}).entity.type==='TEMPLATE_DECISION')!,mapping=(control.before_after as {after:{mapping:{obligationId:string;eventId:string;positionId:string}}}).after.mapping;same([mapping.obligationId,mapping.eventId,mapping.positionId],[o.id,e.id,position.id],'E_ORIGINAL_SOURCE_MAPPING');
 }
 test.info().annotations.push({type:'write-set',description:kind+': every old row retained; exact 20-table whitelist/counters, typed original evidence and H/K checked'});return after;
}
const euro=(n:bigint)=>{const a=n<0n?-n:n;return(n<0n?'-':'')+'€'+(a/100n).toLocaleString('en-US')+'.'+(a%100n).toString().padStart(2,'0');};
export async function state(p:Page,reserves:Record<string,string>,show=true){const all=await rows(),id=await identity(),a=all.accounts.find(r=>r.owner_user_id===id)!,v=all.allocation_revisions.find(r=>r.id===a.active_allocation_revision_id)!,c=all.balance_checkpoints.find(r=>r.id===v.checkpoint_id)!,periods=new Map(all.budget_periods.map(r=>[r.id,String(r.period)])),A:Record<string,bigint>={},R:Record<string,bigint>={};
 expect(String(c.balance_cents)==='100000','E_BANK_NOT_DEBITED').toBe(true);for(const x of all.period_allocations.filter(r=>r.allocation_revision_id===v.id))A[periods.get(x.period_id)!]=BigInt(String(x.amount_cents));const d=await clock();same(A,{[d.period]:70000n,[d.future]:30000n},'E_COMPLETE_ORIGINAL_A');expect(Object.values(A).reduce((a,b)=>a+b,0n)===100000n,'E_SUM_A_EQUALS_B').toBe(true);
 const latest=new Map<unknown,Record<string,unknown>>();for(const e of all.obligation_events.filter(r=>r.owner_user_id===id)){const old=latest.get(e.obligation_id);if(!old||BigInt(String(old.recorded_seq))<BigInt(String(e.recorded_seq)))latest.set(e.obligation_id,e);}for(const e of latest.values())if(e.status==='UNPAID'&&e.reserve_full){const period=periods.get(e.funding_period_id)!;R[period]=(R[period]??0n)+BigInt(String(e.outstanding_cents));}
 same(R,Object.fromEntries(Object.entries(reserves).map(([k,v])=>[k,BigInt(v)])),'E_INDEPENDENT_FULL_RESERVES');let held=R[d.period]??0n;for(const period of new Set([...Object.keys(A),...Object.keys(R)]))if(period!==d.period)held+=(A[period]??0n)>(R[period]??0n)?A[period]:R[period];const safe=100000n>held?100000n-held:0n,F=70000n-(R[d.period]??0n),date=d.today.split('-').map(Number),days=BigInt(new Date(Date.UTC(date[0],date[1],0)).getUTCDate()-date[2]+1);
 if(show)await noWrite('E_DASHBOARD_AND_RELOAD',async()=>{await p.goto('/');const metric=async(label:string,value:bigint)=>expect(p.locator('dt:visible').filter({hasText:new RegExp('^'+label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}).locator('..').locator('dd')).toHaveText(euro(value));await metric(en.dashboard.free,F);await metric(en.dashboard.safeAvailable,safe);await metric(en.dashboard.safeDaily,safe/days);await p.reload();await metric(en.dashboard.safeAvailable,safe);});
 test.info().annotations.push({type:'independent-oracle',description:'B=100000; full A=70000/30000; full R; integer F='+F+'; D36 safe='+safe+'; inclusive Berlin days='+days});return{safe,F,R,A,all};
}
