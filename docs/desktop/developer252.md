# Mouse Store · Developer · PR 252

Base 5d4206a60094d23d85a4fe6f89217e9e88c2285f. First change 4af7914ae2975e1ac728f8991c8f80591f1eaff0. Website validation 52714381865. Local Node 24 HTTP suite 7/7 including grant denial and idempotency. Chromium mocked checkout only. Desktop needs release. Owner grants are distinct from invoices, one year, no stacking on active access. Payment confirmations still credit a paid year.

## HTTPS administrator only

Live HTTPS CSP currently blocks checkout. Preserve all existing headers, including frame-ancestors and form-action. Inside http scope map only the exact developer document (query strings excluded):

```nginx
map $uri $mouse_developer_sources {
    default "connect-src 'none'; frame-src 'none'";
    /developer.html "connect-src https://mouse.black/v1/accounts/developer/; frame-src https://lava.top https://*.lava.top";
}
```

In the existing mouse.black HTTPS Content-Security-Policy header only, replace the connect-src directive with $mouse_developer_sources keeping the semicolon and double-quoted header. Do not add a second CSP. Save original, validate nginx -t before reload, compare headers on / and /developer.html?lang=en. Restore original if validation or smoke checks fail. No administrator changes via osminog. Verify invoice framing and bank redirects with provider before live sales. Never substitute the unbound public product URL.
