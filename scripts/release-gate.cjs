'use strict';
// Deliberate conservative gate: this build has no live school acceptance evidence.
console.log(JSON.stringify({suite:'RD_CONNECT_REBUILD_CLEAN_V1',schema:'INSTALLATION_CANDIDATE',front_end:'NEW_APP',api:'PARTIAL_ACCEPTANCE',live_mariadb_tests:'NOT_PERFORMED',school_approval:false,passenger_release:false,production:'NO_GO'}));
process.exitCode=2;
