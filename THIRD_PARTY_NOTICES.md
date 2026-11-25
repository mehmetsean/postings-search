# Third party notices

Direct dependencies, with the license field read from `node_modules/<package>/package.json`. Rerun the list after `npm ci`:

```
node -e "const p=require('./package.json');for(const s of ['dependencies','devDependencies'])for(const n in p[s])console.log(s==='dependencies'?'runtime':'dev',n,p[s][n],require('./node_modules/'+n+'/package.json').license)"
```

| Package | Version | License | Use |
| --- | --- | --- | --- |
| @elastic/elasticsearch | 8.15.3 | Apache-2.0 | runtime |
| ioredis | 6.1.0 | MIT | runtime |
| next | 16.4.6 | MIT | runtime |
| react | 19.3.1 | MIT | runtime |
| react-dom | 19.3.1 | MIT | runtime |
| zod | 4.6.7 | MIT | runtime |
| @axe-core/playwright | 4.14.1 | MPL-2.0 | dev only, not distributed |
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
| jsdom | 31.0.1 | MIT | dev only, not distributed |
| tsx | 4.23.15 | MIT | dev only, not distributed |
| typescript | 6.0.3 | Apache-2.0 | dev only, not distributed |
| vitest | 5.1.1 | MIT | dev only, not distributed |

The Elasticsearch and Redis images in docker-compose.yml are pulled by the user and keep their own licenses. They are not part of this repository.
