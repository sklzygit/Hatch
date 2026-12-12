# Security policy

Please [report vulnerabilities privately](https://github.com/sklzygit/Hatch/security/advisories/new). Include the affected version, minimum steps to reproduce, expected behaviour and impact. Use synthetic manifests. Do not include secrets, private repository URLs or unedited logs.

Security fixes target the latest release. Scanning, installing packages and running a project are separate steps. A passing scan does not establish that a repository is safe. Only install or run projects you trust.

Hatch keeps the local library in desktop app storage. CLI JSON includes paths and can include script contents and missing environment key names. Inspect reports before sharing.
