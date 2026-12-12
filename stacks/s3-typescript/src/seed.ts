import { readFileSync } from 'node:fs';
import { eq, sql as dsql } from 'drizzle-orm';
import argon2 from 'argon2';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db, config, newId } from './lib.ts';
import { users, complexes } from './db/schema.ts';
import { importExport } from './importer.ts';

export async function bootstrap() {
  await migrate(db, { migrationsFolder: config.migrationsDir });
  for (const [u, role] of [[config.admin, 'admin'], [config.editor, 'editor']] as const) {
    const [ex] = await db.select().from(users).where(eq(users.email, u.email));
    if (!ex) await db.insert(users).values({ id: newId('usr'), email: u.email, passwordHash: await argon2.hash(u.password), role });
  }
  const [{ n }] = await db.select({ n: dsql<number>`count(*)::int` }).from(complexes);
  if (n === 0) await importExport(JSON.parse(readFileSync(config.seedPath, 'utf8')));
}
