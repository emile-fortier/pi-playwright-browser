# Security Policy

This is a Pi extension that drives a real Chromium browser. Security-sensitive
behavior includes URL validation (only `http:`/`https:` navigation), the
`evaluate` action (runs JavaScript in the page), screenshot path confinement to
the artifacts directory, and how page content is presented to the model
(always untrusted data, never instructions).

## Supported Versions

There are no versioned releases yet. Security fixes target the `main` branch.

## Reporting a Vulnerability

Please report vulnerabilities privately through GitHub's
[private vulnerability reporting](https://github.com/emile-fortier/pi-playwright-browser/security/advisories/new)
rather than in a public issue. Include steps to reproduce and, if possible, a
minimal page that triggers the problem.
