# Third party notices

Direct dependencies, with the license field read from `node_modules/<package>/package.json`. Rerun the list after `npm ci`:

```
node -e "const p=require('./package.json');for(const s of ['dependencies','devDependencies'])for(const n in p[s])console.log(s==='dependencies'?'runtime':'dev',n,p[s][n],require('./node_modules/'+n+'/package.json').license)"
```

| Package | Version | License | Use |
| --- | --- | --- | --- |
| @elastic/elasticsearch | 8.15.3 | Apache-2.0 | runtime |
| firebase | 13.4.0 | Apache-2.0 | runtime |
| firebase-admin | 14.5.1 | Apache-2.0 | runtime |
| ioredis | 6.1.0 | MIT | runtime |
| next | 16.4.6 | MIT | runtime |
| react | 19.3.1 | MIT | runtime |
| react-dom | 19.3.1 | MIT | runtime |
| stripe | 23.2.0 | MIT | runtime |
| zod | 4.6.7 | MIT | runtime |
| @axe-core/playwright | 4.14.1 | MPL-2.0 | dev only, not distributed |
| @firebase/rules-unit-testing | 6.0.0 | Apache-2.0 | dev only, not distributed |
| @playwright/test | 1.65.1 | Apache-2.0 | dev only, not distributed |
| @testing-library/dom | 10.4.2 | MIT | dev only, not distributed |
| @testing-library/react | 16.3.3 | MIT | dev only, not distributed |
| @types/node | 26.6.7 | MIT | dev only, not distributed |
| @types/react | 19.3.1 | MIT | dev only, not distributed |
| @types/react-dom | 19.3.0 | MIT | dev only, not distributed |
| @vitest/coverage-v8 | 5.1.1 | MIT | dev only, not distributed |
| eslint | 9.39.5 | MIT | dev only, not distributed |
| eslint-config-next | 16.4.6 | MIT | dev only, not distributed |
| fast-check | 4.11.0 | MIT | dev only, not distributed |
| firebase-tools | 15.37.0 | MIT | dev only, not distributed |
| jsdom | 31.0.1 | MIT | dev only, not distributed |
| tsx | 4.23.15 | MIT | dev only, not distributed |
| typescript | 6.0.3 | Apache-2.0 | dev only, not distributed |
| vitest | 5.1.1 | MIT | dev only, not distributed |

`package.json` pins the transitive package `@grpc/grpc-js` to 1.14.7 with `overrides`, because the version that `firebase` pulls in has high advisories. Check with `npm ls @grpc/grpc-js` and `npm audit --omit=dev`.

The Firebase emulators are started by firebase-tools, which downloads the Firestore emulator jar on first use to a cache folder outside this repository. That file keeps its own license and is not part of this repository.

The Elasticsearch, Redis and stripe-mock images in docker-compose.yml are pulled by the user and keep their own licenses. They are not part of this repository. The stripe-mock image (stripe/stripe-mock, v0.206.0) is licensed MIT (https://github.com/stripe/stripe-mock/blob/master/LICENSE).
