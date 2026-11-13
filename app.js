'use strict';
// Passenger startup alias for a completely new RD CONNECT application.
require('./src/server.cjs').start().catch(e=>{
 // Never log environment variable values, SQL text, passwords, or personal data.
 // Only stable internal error names and database driver error codes are printable.
 const reason=String(e?.code||e?.message||'');
 console.error('RD_REBUILD_START_STOPPED',/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(reason)?reason:'configuration_or_database');
 process.exitCode=1;
});
