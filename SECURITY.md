# Security

Please report vulnerabilities privately through GitHub's "Report a vulnerability" (Security tab), not in a public issue. Include the steps to reproduce and the impact. Do not test against deployments you do not own.

How access works

- Staff sign in with Clerk; every Convex function checks restaurant membership and permission.
- Guests hold a signed token bound to one table session.
- The server prices every order line and checks the amount Stripe charges.
- Webhooks are verified by signature, de-duplicated and retried on failure.
