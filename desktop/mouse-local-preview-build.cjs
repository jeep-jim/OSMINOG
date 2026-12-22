'use strict';
// Test-only package configuration. Do not change released 6.0.148 metadata
// or its production workflow/channel. The CI artifact is labeled preview.
const base=require('./mouse6117-build.cjs');
const modules=[
 'mouse-local-channel.cjs','mouse-local-client.cjs','mouse-local-functions.cjs',
 'mouse-local-mcp.cjs','mouse-local-native-grant.cjs','mouse-local-native.cjs',
 'mouse-local-stdio.cjs','mouse-local-tool-schema.cjs','mouse-local-wire.cjs'
];
module.exports={...base,publish:null,files:[...base.files,...modules,'!mouse-local-*.test.cjs']};
