export const esUrl = process.env.ES_URL ?? "http://127.0.0.1:9200";
const redisBase = process.env.REDIS_URL ?? "redis://127.0.0.1:6379/0";
export const redisUrl = redisBase.replace(/\/\d+$/, "/2");
export const port = 3100;
