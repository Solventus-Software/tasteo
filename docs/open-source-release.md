# Open-source release checklist

Before publishing the public repository:

- [ ] `LICENSE` is the MIT text with the right holder (Solventus Software).
- [ ] README has the **Responsibility** section and links to
      [self-hosting.md](self-hosting.md).
- [ ] Invoicing is off by default (`INVOICING_ENABLED` unset means off;
      covered by `test/convex/invoicing-switch.test.ts`).
- [ ] Nothing claims Verifactu, TicketBAI or other legal/tax compliance:
      `git grep -niE "verifactu|ticketbai|complian|certif|normativa"` only
      shows the "not certified" notices.
- [ ] No secrets or private data: no `.env*` other than `.env.example`, no
      `.mcp.json`, no customer data, no seed data with real people.
- [ ] No font files that may not be redistributed (Satoshi loads from
      Fontshare).
- [ ] Tests, typecheck, lint and build pass.
- [ ] One clean commit in the new repository.
- [ ] Android app (`tasteo-android`) published as its own repository from the
      cleaned copy (MIT, configurable `tasteoUrl`, no internal files), and the
      README links to it.
