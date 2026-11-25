import type { Client } from "@elastic/elasticsearch";
import { toOperations, type BulkEntry } from "../bulk";
import { indexBody } from "./mapping";

export async function createIndex(es: Client, index: string): Promise<void> {
  await es.indices.delete({ index, ignore_unavailable: true });
  await es.indices.create({ index, ...indexBody });
}

export async function bulkLoad(es: Client, entries: BulkEntry[]): Promise<void> {
  const result = await es.bulk({ operations: toOperations(entries), refresh: true });
  if (result.errors) throw new Error("Elasticsearch rejected some documents");
}
