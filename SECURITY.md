# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| main branch | yes |

## Report a problem

Report privately with GitHub private vulnerability reporting. Open the Security tab of this repo and choose "Report a vulnerability". Please do not open a public issue for a security problem. If that button is not shown, contact Mehmet Tuzunkan through https://www.linkedin.com/in/mstuzunkan and share the details there.

## In scope

- The posting validator and the loader that reads the fixture file.
- The pages and scripts in this repository.

## Out of scope

- The synthetic data. It has no real secrets.
- The compose file: Elasticsearch security is off, and both services are for 127.0.0.1 only.
- Problems in Node, Docker or third-party packages. Report those to their own projects.
