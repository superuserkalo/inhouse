# Security

Please report problems privately through
[GitHub's security advisories](https://github.com/superuserkalo/inhouse/security/advisories/new), not in a public
issue. Include the steps to reproduce it. You will get an answer within a week.

Only the latest release is supported.

[How Inhouse protects a business's data](docs/security.md) explains the design, including what it does not
protect against. These are the walls worth testing:

- A screen reaching the network, the page around it, or another business.
- A member or a visitor of a public screen reading or changing something their role does not allow.
- A report query that changes data.
- The assistant changing live rows or calling a service without an approval or a saved rule.
- A saved key appearing in the browser, in the chat or in a log.
