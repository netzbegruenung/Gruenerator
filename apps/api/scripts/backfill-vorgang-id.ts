#!/usr/bin/env npx tsx
/**
 * Schreibt `vorgang_id` auf alle Chunks der NRW-Landtagsdokumente, die vor dem
 * Feld eingelesen wurden — aus der gespeicherten Payload, ohne Download und ohne
 * neue Einbettung (#4307). Wiederholbar. Wert: Präfix der
 * `record_id`.
 *
 * Usage (aus apps/api):
 *   npx tsx scripts/backfill-vorgang-id.ts --dry-run
 *   npx tsx scripts/backfill-vorgang-id.ts
 *
 * NOTE: dotenv muss vor jedem App-Import laufen, der die Umgebung beim Import
 * parst (`config/env.js`) — deshalb stehen die App-Importe dynamisch in `main()`.
 */
import dotenv from 'dotenv';

dotenv.config();

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');

  const { getQdrantInstance } = await import('../database/services/QdrantService/index.js');
  const { runPool } = await import('../services/scrapers/parliament/index.js');
  const nrw = await import('../services/scrapers/implementations/LandtagNrwScraper/builders.js');

  const qdrant = getQdrantInstance();
  await qdrant.init();

  const collection = nrw.LANDTAG_NRW_COLLECTION;
  const client = qdrant.readClient(collection);
  const filter = { must: [{ key: 'chunk_index', match: { value: 0 } }] };

  let documents = 0;
  let offset: string | number | null | undefined;
  do {
    const page = await client.scroll(collection, {
      filter,
      with_payload: ['document_id', 'record_id'],
      with_vector: false,
      limit: 200,
      ...(offset !== undefined && offset !== null ? { offset } : {}),
    });
    await runPool(page.points, 8, async (point) => {
      const { document_id: documentId, record_id: source } = point.payload ?? {};
      if (typeof documentId !== 'string' || typeof source !== 'string') return;
      documents += 1;
      if (dryRun) return;
      await qdrant.writeClient(collection).setPayload(collection, {
        payload: { vorgang_id: nrw.vorgangIdOf(source) },
        filter: { must: [{ key: 'document_id', match: { value: documentId } }] },
        wait: true,
      });
    });
    offset = page.next_page_offset as string | number | null | undefined;
    console.log(`${documents} documents`);
  } while (offset !== undefined && offset !== null);

  console.log(`\n=== ${collection}${dryRun ? ' (dry run — nothing written)' : ''} ===`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    process.exit(process.exitCode ?? 0);
  });
