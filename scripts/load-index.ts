import { loadBulk } from "../src/lib/bulk";
import { bulkLoad, createIndex } from "../src/lib/search/load";
import { configFromEnv, createServices } from "../src/lib/search/services";

const config = configFromEnv();
const services = createServices(config);
try {
  const entries = loadBulk(config.index);
  await createIndex(services.es, config.index);
  await bulkLoad(services.es, entries);
  console.log(`Loaded ${entries.length} postings into ${config.index}`);
} finally {
  await services.close();
}
