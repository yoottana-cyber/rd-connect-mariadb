'use strict';
// Admin-only reconciliation of stuck Push jobs. No requeue, retry, or provider send.
// The original school tables are used without schema changes.
const C=require('./core.cjs');
const D=require('./database.cjs');
const S=require('./service.cjs');
const Delivery=require('./legacy-push-delivery-live.cjs');
const MIN_QUIET_SECONDS=900,MAX_ITEMS=40;
const ACK_REASONS=new Set(['checking_provider','checking_device','outcome_unknown']);
const MARKER='push_processing_claimed';
const ACK_PREFIX='push_review_ack_';

function ageSafe(seconds){return Number.isFinite(Number(seconds))&&seconds!==null&&Number(seconds)>=MIN_QUIET_SECONDS}
function evidence(rows,startedSeconds,receiptSchemaReady,claimRecorded=false){
 const receipts=rows||[];
 const totals={accepted:0,failed:0,invalid:0,pending:0,retry:0};
 for(const r of receipts)if(Object.hasOwn(totals,r.state))totals[r.state]++;
 const uncertain=totals.pending+totals.retry>0;
 const neverSent=claimRecorded&&receipts.length===0;
 const allQuiet=neverSent||(receipts.length>0&&receipts.every(r=>ageSafe(r.idle_seconds)));
 const canFinalize=Boolean(receiptSchemaReady&&ageSafe(startedSeconds)&&
  allQuiet&&!uncertain);
 return {receipts:totals,can_finalize:canFinalize,
  proposed_state:canFinalize?(totals.accepted?'sent':'failed'):null,
  reason:!receiptSchemaReady?'receipt_schema_unavailable':
   !ageSafe(startedSeconds)?'review_age_unverified':
   !receipts.length?(neverSent?'no_provider_attempt':'no_delivery_receipts'):
   uncertain?'provider_outcome_uncertain':
   !allQuiet?'receipt_recently_changed':'receipt_evidence_verified'};
}
function latestEvidence(logs){
 // Use the most recent claim OR acknowledgement as a conservative start.
 // For older jobs without a claim audit, an explicit admin acknowledgement
 // proves they have remained in processing from that point onward.
 const anchors=(logs||[]).filter(x=>x.action===MARKER||
  (typeof x.action==='string'&&x.action.startsWith(ACK_PREFIX)));
 return anchors.length?Number(anchors[0].age_seconds):null;
}
async function overview(db,u){
 S.admin(u);
 const school=await D.one(db,"SELECT COUNT(*) AS n FROM notification_outbox WHERE state='processing'");
 const jobs=await D.rows(db,[
  'SELECT id,event_key,attempts,',
  "DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ') AS created_at,",
  'TIMESTAMPDIFF(SECOND,created_at,UTC_TIMESTAMP()) AS queued_seconds',
  "FROM notification_outbox WHERE state='processing' ORDER BY id DESC LIMIT "+MAX_ITEMS
 ].join(' '));
 const schemaReady=await Delivery.schemaReady(db);
 // Last seven days, grouped counts only. The receipt table records provider
 // acceptance per device, not proof that the handset displayed a notification.
 const [outboxRows,providerRows]=await Promise.all([
  D.rows(db,`SELECT state,COUNT(*) AS n FROM notification_outbox
   WHERE created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 7 DAY) GROUP BY state`),
  schemaReady?D.rows(db,`SELECT r.state,COUNT(*) AS n FROM push_delivery_receipts r
   JOIN notification_outbox o ON o.id=r.outbox_id
   WHERE o.created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 7 DAY)
   GROUP BY r.state`):Promise.resolve([])
 ]);
 const stateCounts=(rows,states)=>Object.fromEntries(states.map(name=>[
  name,rows.filter(x=>x.state===name).reduce((sum,x)=>sum+Math.max(0,Number(x.n)||0),0)
 ]));
 const summary={days:7,
  outbox:stateCounts(outboxRows,['queued','processing','sent','failed']),
  provider:stateCounts(providerRows,['pending','retry','accepted','invalid','failed'])};
 if(!jobs.length)return {items:[],total:Number(school?.n||0),limit:MAX_ITEMS,
  receipt_schema_ready:schemaReady,summary,read_only:false};
 const ids=jobs.map(x=>C.id(x.id)),marks=ids.map(()=>'?').join(',');
 const [receipts,audits]=await Promise.all([
  schemaReady?D.rows(db,[
   'SELECT outbox_id,state,TIMESTAMPDIFF(SECOND,updated_at,UTC_TIMESTAMP()) AS idle_seconds',
   'FROM push_delivery_receipts WHERE outbox_id IN ('+marks+')'
  ].join(' '),ids):Promise.resolve([]),
  D.rows(db,[
   'SELECT entity_id,action,TIMESTAMPDIFF(SECOND,created_at,UTC_TIMESTAMP()) AS age_seconds',
   'FROM audit_logs WHERE entity_type=? AND entity_id IN ('+marks+')',
   "AND (action=? OR action LIKE 'push_review_ack_%') ORDER BY id DESC LIMIT 1000"
  ].join(' '),['notification_outbox',...ids,MARKER])
 ]);
 const byReceipt=new Map(),byAudit=new Map();
 for(const r of receipts){
  const key=String(r.outbox_id);
  if(!byReceipt.has(key))byReceipt.set(key,[]);
  byReceipt.get(key).push(r);
 }
 for(const a of audits){
  const key=String(a.entity_id);
  if(!byAudit.has(key))byAudit.set(key,[]);
  byAudit.get(key).push(a);
 }
 return {items:jobs.map(j=>{
  const itemId=String(j.id),history=byAudit.get(itemId)||[];
  const started=latestEvidence(history);
  const result=evidence(byReceipt.get(itemId)||[],started,schemaReady,
   history.some(x=>x.action===MARKER));
  return {id:Number(itemId),event_key:j.event_key,attempts:Number(j.attempts||0),
   created_at:j.created_at,queued_seconds:Number(j.queued_seconds||0),
   has_review:history.some(x=>x.action.startsWith(ACK_PREFIX)),
   start_verified:started!==null,quiet_seconds:started,
   ...result};
 }),total:Number(school?.n||0),limit:MAX_ITEMS,receipt_schema_ready:schemaReady,
 summary,read_only:false};
}
async function action(pool,u,rawId,command,body){
 S.admin(u);
 const id=C.id(rawId),keys=body&&typeof body==='object'&&!Array.isArray(body)?
  Object.keys(body).sort().join(','):null;
 if(keys!=='reason'||typeof body.reason!=='string')throw C.err(400,'invalid_push_review');
 if(command==='ack'){
  if(!ACK_REASONS.has(body.reason))throw C.err(400,'invalid_push_review');
 }else if(command==='finalize'){
  if(body.reason!=='receipts_verified')throw C.err(400,'invalid_push_review');
 }else throw C.err(400,'invalid_push_review');
 return D.tx(pool,async db=>{
  const job=await D.one(db,
   "SELECT id,state FROM notification_outbox WHERE id=? FOR UPDATE",[id]);
  if(!job||job.state!=='processing')throw C.err(409,'push_job_no_longer_processing');
  if(command==='ack'){
   await D.log(db,u.id,ACK_PREFIX+body.reason,'notification_outbox',id);
   return {ok:true,id:Number(id),state:'processing',reviewed:true};
  }
  if(!await Delivery.schemaReady(db))throw C.err(409,'push_receipt_schema_unavailable');
  const audits=await D.rows(db,[
   'SELECT action,TIMESTAMPDIFF(SECOND,created_at,UTC_TIMESTAMP()) AS age_seconds',
   'FROM audit_logs WHERE entity_type=? AND entity_id=?',
   "AND (action=? OR action LIKE 'push_review_ack_%') ORDER BY id DESC LIMIT 1000"
  ].join(' '),['notification_outbox',id,MARKER]);
  const receipts=await D.rows(db,[
   'SELECT state,TIMESTAMPDIFF(SECOND,updated_at,UTC_TIMESTAMP()) AS idle_seconds',
   'FROM push_delivery_receipts WHERE outbox_id=? FOR UPDATE'
  ].join(' '),[id]);
  const result=evidence(receipts,latestEvidence(audits),true,
   audits.some(x=>x.action===MARKER));
  if(!result.can_finalize)throw C.err(409,'push_review_'+result.reason);
  const [changed]=await db.execute(
   "UPDATE notification_outbox SET state=? WHERE id=? AND state='processing'",
   [result.proposed_state,id]);
  if(Number(changed?.affectedRows)!==1)throw C.err(409,'push_job_no_longer_processing');
  await D.log(db,u.id,'push_review_verified_'+result.proposed_state,
   'notification_outbox',id);
  return {ok:true,id:Number(id),state:result.proposed_state,
   provider_receipts:result.receipts};
 });
}
module.exports={MIN_QUIET_SECONDS,MAX_ITEMS,ACK_REASONS,evidence,latestEvidence,overview,action};
