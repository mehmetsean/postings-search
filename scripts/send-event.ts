import { configFromEnv } from "../src/lib/billing/config";
import { buildEvent, sampleNames, sendEvent, type SampleName } from "../src/lib/billing/samples";

const [name, uid, eventId = `evt_local_${Date.now()}`] = process.argv.slice(2);
const base = process.env.APP_URL ?? "http://127.0.0.1:3000";

if (name === undefined || uid === undefined || !(sampleNames as readonly string[]).includes(name)) {
  console.error(`Usage: npm run send-event -- <${sampleNames.join("|")}> <uid> [event id]`);
  process.exit(2);
}

const url = new URL("/api/stripe/webhook", base);
if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
  console.error("APP_URL must point to 127.0.0.1 or localhost");
  process.exit(2);
}

const config = configFromEnv(process.env);
const response = await sendEvent(url.toString(), buildEvent(name as SampleName, uid, eventId), config.webhookSecret);
console.log(response.status, await response.text());
process.exit(response.ok ? 0 : 1);
