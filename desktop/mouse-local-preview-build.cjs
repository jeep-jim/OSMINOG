'use strict';
// Test-only 6.0.149 package from the released 6.0.148 source.
// Do not change the actual production workflow/channel.
const base=require('./mouse6117-build.cjs');
const modules=['mouse-local-panel.cjs',
 'mouse-local-channel.cjs','mouse-local-client.cjs','mouse-local-functions.cjs',
 'mouse-local-mcp.cjs','mouse-local-native-grant.cjs','mouse-local-native.cjs',
 'mouse-local-stdio.cjs','mouse-local-tool-schema.cjs','mouse-local-wire.cjs'
];
module.exports={...base,publish:null,extraResources:[...(base.extraResources||[]),{from:'.',to:'mouse-mcp',filter:['mouse-local-stdio.cjs','mouse-local-client.cjs','mouse-local-wire.cjs','mouse-local-tool-schema.cjs','mouse-local-functions.cjs']}],extraMetadata:{...base.extraMetadata,version:'6.0.149'},files:[...base.files,...modules,'!mouse-local-*.test.cjs']};
