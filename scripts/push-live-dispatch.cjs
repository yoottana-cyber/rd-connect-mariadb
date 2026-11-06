'use strict';
// Schedule this command only AFTER the 009 migration, VAPID verification and
// explicit environment gate have been approved for the rebuild MariaDB site.
const Delivery=require('../src/legacy-push-delivery-live.cjs');
if(require.main===module){
 Delivery.run().catch(e=>{
  // Never echo provider payloads, endpoints, DB secrets or recipient details.
  console.error('RD_CONNECT_PUSH_STOPPED '+(/^[a-z_]+$/.test(String(e?.code||e?.message))?
   String(e.code||e.message):'delivery_error'));
  process.exitCode=1;
 });
}
module.exports=Delivery;
