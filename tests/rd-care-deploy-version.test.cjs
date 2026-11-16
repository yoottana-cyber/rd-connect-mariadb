'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Release=require('../src/web-release.cjs');
// This read-only test publishes the source fingerprint in CI so operators can
// compare it with the already-public /api/ui-build version on the school server.
// Tests are excluded from the release hash; no account, database or secret access.
test('print expected RD Care runtime source fingerprint for deployment diagnosis',()=>{
 assert.match(Release.version,/^[0-9a-f]{20}$/);
 console.log('RD_CARE_GITHUB_EXPECTED_VERSION='+Release.version);
});
