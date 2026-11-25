import { configFromEnv } from "../src/lib/billing/config";
import { buildEvent, sampleNames, sendEvent, type SampleName } from "../src/lib/billing/samples";
import { describeAnswer, describeFailure, webhookUrl } from "../src/lib/billing/sendcli";

const [name, uid, eventId = `evt_local_${Date.now()}`] = process.argv.slice(2);
const base = process.env.APP_URL ?? "http://127.0.0.1:3000";

function stop(code: number, line: string): never {
  (code === 0 ? console.log : console.error)(line);
  process.exit(code);
}

if (name === undefined || uid === undefined || !(sampleNames as readonly string[]).includes(name)) {
  stop(2, `Usage: npm run send-event -- <${sampleNames.join("|")}> <uid> [event id]`);
}

const target = webhookUrl(base);
if ("line" in target) stop(target.code, target.line);

const config = configFromEnv(process.env);
let outcome;
try {
  const response = await sendEvent(target.url, buildEvent(name as SampleName, uid, eventId), config.webhookSecret);
  outcome = describeAnswer(response.status, await response.text());
} catch (error) {
  outcome = { code: 1, line: describeFailure(error, new URL(target.url).origin) };
}
stop(outcome.code, outcome.line);
