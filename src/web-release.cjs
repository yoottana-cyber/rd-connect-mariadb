'use strict';
// PWA-compatible 20-character code version. Now covers every tracked runtime
// file, including new controllers and Live UI adapters, instead of 8 files.
// Build manifest is excluded to avoid a self-referential checksum.
const path=require('node:path'),Release=require('./rd-release-management.cjs');
const root=path.resolve(__dirname,'..');
const compute=(folder=root)=>Release.fingerprint(folder);
const version=compute();
// Do not change /api/app-version payload: existing PWA relies on {version}.
module.exports={version,compute,FILES:Release.TOP_FILES.concat(Release.FOLDERS)};
