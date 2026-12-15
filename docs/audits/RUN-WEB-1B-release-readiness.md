# RUN-WEB-1B — Public release readiness

Baseline: 50d7ae7779a791efe1e09c5e692c014c4ee2757e.
This branch is preparation only; do not configure it as a deployment source.

## Recorded acceptance (operator-supplied evidence)
- Original website: 35 page/viewport checks passed; updated legal pages: 10 checks passed.
- Seven hosted pages passed on both Pages and custom-domain destinations.
- DNS parity: 11 record sets / 12 records; both public resolvers returned assigned Cloudflare nameservers; MX priorities 10.
- Inbound email: hello, support, privacy and runner addresses passed.
- Final unauthenticated HTTP checks: 3/3 Access login redirects, including the deployment-specific hostname.
- Existing deployment remains protected; automatic builds paused.

## Outstanding approvals and evidence
- Qualified legal review and authorized adult operator approval of final privacy and terms text, accurate provider/data inventory, retention schedule, closure processing, eligibility enforcement, effective date and service policies. Do not remove draft notices without approval.
- Outbound email delivery and authentication headers; transactional delivery separately unverified.
- Public domain canonical strategy: https://runforme.co/; www redirect proposed, not configured.
- Verify final app release separately: supportResources accepts public build-time email and HTTPS legal URLs. Do not publish links to protected draft legal pages.
- Keep existing robots.txt Disallow: / and page noindex,nofollow until approved publication. Never expose drafts to indexing.

## Proposed release-only changes (not applied)
Add canonical links for each approved page; create sitemap.xml containing only approved public canonical URLs; update titles/descriptions to match approved text; change robots directives only at public launch. Configure www redirect to root preserving path, HTTPS, and query string as appropriate. Keep preview and deployment-specific hostnames restricted. Confirm final public content and canonical routing, email DNS, HTTPS, absence of draft warnings only on approved pages, and application link navigation. Do not enable registration, live payments, or service requests as part of website publication.

## Rollback
Keep bootstrap deployment 4450ae9 and protected candidate 50d7ae7. If publication fails, restore Access restrictions and the last safe deployment; do not modify mail DNS. No new hosting or dependencies required.
