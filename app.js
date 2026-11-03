'use strict';
// Passenger startup alias for a completely new RD CONNECT application.
require('./src/server.cjs').start().catch(e=>{
 console.error('RD_REBUILD_START_STOPPED (configuration_or_database)');
 process.exitCode=1;
});
