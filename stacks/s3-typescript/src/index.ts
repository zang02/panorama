import { buildApp } from './app.ts';
import { bootstrap } from './seed.ts';
import { config } from './lib.ts';

await bootstrap();
const app = await buildApp();
await app.listen({ port: config.port, host: config.host });
console.log(`s3-typescript listening on :${config.port}`);
