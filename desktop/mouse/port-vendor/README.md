# QR Code generator used by Port

Upstream: Project Nayuki, QR-Code-generator.
Source: https://github.com/nayuki/QR-Code-generator/blob/9a217d443937f60cc56c1458c39a211d7f2d3af5/typescript-javascript/qrcodegen.ts
Pinned commit: `9a217d443937f60cc56c1458c39a211d7f2d3af5`.

License: MIT. The complete upstream copyright, permission and warranty notice is retained at the beginning of the shipped `qrcodegen.js` as well as the TypeScript source at `desktop/port-vendor/qrcodegen.ts`.

The source was transformed using Node.js 24.22.3 `node:module.stripTypeScriptTypes(source, {mode: 'transform'})`, its original license header prepended, and `globalThis.qrcodegen = qrcodegen;` appended. The QR algorithm was not modified. The result is checked in; the application and release build do not require a TypeScript compiler or network QR service.

Port draws the resulting matrix with a four-module quiet zone. It supplies only a short-lived payload from a real Android ADB pairing session; demonstration artwork does not create pairing codes.
