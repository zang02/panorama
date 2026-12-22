import { readFileSync } from 'node:fs';
import { eq, sql as dsql } from 'drizzle-orm';
import argon2 from 'argon2';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db, config, newId } from './lib.ts';
import { users, complexes, financeCatalog } from './db/schema.ts';
import { renumberComplex } from './numbering.ts';
import { importExport } from './importer.ts';

export async function bootstrap() {
  await migrate(db, { migrationsFolder: config.migrationsDir });
  for (const [u, role] of [[config.admin, 'admin'], [config.editor, 'editor']] as const) {
    const [ex] = await db.select().from(users).where(eq(users.email, u.email));
    if (!ex) await db.insert(users).values({ id: newId('usr'), email: u.email, passwordHash: await argon2.hash(u.password), role });
  }
  // каталог способов покупки: на пустой базе — из contract/finance-programs.json
  const [cat] = await db.select({ id: financeCatalog.id }).from(financeCatalog);
  if (!cat) await db.insert(financeCatalog).values({ id: 1, data: JSON.parse(readFileSync(config.financePath, 'utf8')) }).onConflictDoNothing();
  // базы до 1.10: нумерация ещё не посчитана
  for (const r of await db.execute(dsql`select distinct complex_id as id from units where label is null`) as unknown as { id: string }[]) await renumberComplex(db, r.id);
  const [{ n }] = await db.select({ n: dsql<number>`count(*)::int` }).from(complexes);
  if (n !== 0 && process.env.SEED_SYNC === '0') return;
  // пустая база — весь сид; иначе (SEED_SYNC, по умолчанию включено) — только ЖК сида, которых нет в базе по названию
  const data = JSON.parse(readFileSync(config.seedPath, 'utf8'));
  const have = new Set((await db.select({ name: complexes.name }).from(complexes)).map((r) => r.name));
  const missing = (data.complexes ?? []).filter((c: { name?: string }) => !have.has(c.name ?? ''));
  if (missing.length) await importExport({ ...data, complexes: missing });
}
