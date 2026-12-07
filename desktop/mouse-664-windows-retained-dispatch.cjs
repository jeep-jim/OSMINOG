'use strict';
// Fixed64 installed CI fixtures; the published56 modules remain unchanged.
const paths=Object.freeze({
  "./mouse-611-smoke.cjs": "./mouse-664-windows-retained-611-smoke.cjs",
  "./mouse-615-smoke.cjs": "./mouse-664-windows-retained-615-smoke.cjs",
  "./mouse-629-ui-smoke.cjs": "./mouse-664-windows-retained-629-ui-smoke.cjs",
  "./mouse-630-nora-smoke.cjs": "./mouse-664-windows-retained-630-nora-smoke.cjs",
  "./mouse-631-smoke.cjs": "./mouse-664-windows-retained-631-smoke.cjs",
  "./mouse-633-smoke.cjs": "./mouse-664-windows-retained-633-smoke.cjs",
  "./mouse-636-retained-smoke.cjs": "./mouse-664-windows-retained-636-retained-smoke.cjs",
  "./mouse-636-search-removal-smoke.cjs": "./mouse-664-windows-retained-636-search-removal-smoke.cjs",
  "./mouse-637-agent-removal-smoke.cjs": "./mouse-664-windows-retained-637-agent-removal-smoke.cjs",
  "./mouse-637-features-smoke.cjs": "./mouse-664-windows-retained-637-features-smoke.cjs",
  "./mouse-637-owner-feedback-smoke.cjs": "./mouse-664-windows-retained-637-owner-feedback-smoke.cjs",
  "./mouse-637-performance-smoke.cjs": "./mouse-664-windows-retained-637-performance-smoke.cjs",
  "./mouse-637-profile-compat.cjs": "./mouse-664-windows-retained-637-profile-compat.cjs",
  "./mouse-637-sidebar-focus-smoke.cjs": "./mouse-664-windows-retained-637-sidebar-focus-smoke.cjs",
  "./mouse-637-zoom-smoke.cjs": "./mouse-664-windows-retained-637-zoom-smoke.cjs",
  "./mouse-638-feedback-smoke.cjs": "./mouse-664-windows-retained-638-feedback-smoke.cjs",
  "./mouse-639-adblock-smoke.cjs": "./mouse-664-windows-retained-639-adblock-smoke.cjs",
  "./mouse-640-settings-smoke.cjs": "./mouse-664-windows-retained-640-settings-smoke.cjs",
  "./mouse-641-workspace-smoke.cjs": "./mouse-664-windows-retained-641-workspace-smoke.cjs",
  "./mouse-642-controls-smoke.cjs": "./mouse-664-windows-retained-642-controls-smoke.cjs",
  "./mouse-643-polish-smoke.cjs": "./mouse-664-windows-retained-643-polish-smoke.cjs",
  "./mouse-644-sync-smoke.cjs": "./mouse-664-windows-retained-644-sync-smoke.cjs",
  "./mouse-645-account-smoke.cjs": "./mouse-664-windows-retained-645-account-smoke.cjs",
  "./mouse-645-smoke.cjs": "./mouse-664-windows-retained-645-smoke.cjs",
  "./mouse-656-vault-smoke.cjs": "./mouse-664-windows-retained-656-vault-smoke.cjs",
  "./mouse-smoke-seam-palette.cjs": "./mouse-664-windows-retained-smoke-seam-palette.cjs",
  "./mouse-windows-smoke.cjs": "./mouse-664-windows-retained-windows-smoke.cjs",
  "./mouse-647-settings-overlay-readback.cjs": "./mouse-664-windows-retained-647-settings-overlay-readback.cjs",
  "./mouse-632-native-sidebar.cjs": "./mouse-664-windows-retained-632-native-sidebar.cjs",
  "./mouse-632-documents-smoke.cjs": "./mouse-664-windows-retained-632-documents-smoke.cjs"
});
function resolve(name){if(!Object.hasOwn(paths,name))throw Error('Unreviewed Windows64 retained fixture: '+name);return paths[name];}
module.exports={resolve,paths};
