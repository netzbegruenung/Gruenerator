/**
 * PostgreSQL Service for Grünerator
 * Handles all PostgreSQL operations with connection pooling and high performance
 */

import fs from 'fs';

import pkg from 'pg';

const { Pool } = pkg;

import { CURRENT_PRODUCT } from '../../../config/product.js';

import { loadConfig, getSafeConfigForLog } from './config.js';
import { runMigrations, createDatabaseIfNotExists } from './migrations.js';
import {
  buildInsertQuery,
  buildUpdateQuery,
  buildDeleteQuery,
  buildUpsertQuery,
  buildBulkInsertQuery,
  transactionQuery,
  transactionQueryOne,
  transactionExec,
  toLoggableDbError,
} from './queries.js';
import {
  parseSchemaFile,
  extractCreateTableStatements,
  getSchemaPath,
  loadSchemaCache,
  validateTableName as schemaValidateTableName,
  validateColumnNames as schemaValidateColumnNames,
  assertSafeSqlIdentifier,
  generateAlterStatements,
  sanitizeBackupPath,
} from './schema.js';

import type {
  PostgresConfig,
  HealthStatus,
  PoolStatus,
  SchemaCache,
  ColumnDefinition,
  ExecResult,
  UpdateResult,
  DeleteResult,
  DatabaseStats,
  RouteUsageStat,
  QueryOptions,
  TransactionCallback,
  Pool as PoolType,
  PoolClient,
} from './types.js';

export class PostgresService {
  config: PostgresConfig;
  pool: PoolType | null = null;
  isInitialized = false;
  isHealthy = false;
  healthStatus: 'initializing' | 'connecting' | 'healthy' | 'error' = 'initializing';
  lastError: string | null = null;
  initPromise: Promise<void> | null = null;
  schemaCache: SchemaCache | null = null;
  schemaValidationEnabled = true;

  constructor(config: PostgresConfig | null = null) {
    this.config = loadConfig(config);
  }

  getSafeConfigForLog() {
    return getSafeConfigForLog(this.config);
  }

  async init(): Promise<void> {
    const t0 = Date.now();
    try {
      this.healthStatus = 'connecting';

      this.pool = new Pool(this.config);
      // Ohne Listener wirft pg den Fehler einer ruhenden Verbindung (Postgres-
      // Neustart, abgerissene Leitung) als uncaught — das beendet jeden Worker.
      // Der Pool verwirft die Verbindung selbst; die nächste Abfrage öffnet eine neue.
      this.pool.on('error', (error) => {
        console.error('[PostgresService] Idle client error:', toLoggableDbError(error));
      });
      await this.testConnection();

      this.isInitialized = true;
      this.isHealthy = true;
      this.healthStatus = 'healthy';
      this.lastError = null;

      // Run pending migrations (non-critical — log internally)
      let migrationsOk = true;
      try {
        migrationsOk = await runMigrations(this.pool);
      } catch (error) {
        migrationsOk = false;
        console.warn(
          '[PostgresService] ⚠️ Migration run failed (non-critical):',
          (error as Error).message
        );
      }

      // Run idempotent data backfills that touch Qdrant payloads (not SQL).
      // Dynamic import so the migrations module isn't required for tests that
      // construct PostgresService without notebook infra. Failures inside the
      // backfill itself are swallowed by the runner — only an import error
      // would propagate here.
      try {
        const { backfillNotebookSlugSuffixes } =
          await import('../../../services/migrations/backfillNotebookSlugSuffixes.js');
        await backfillNotebookSlugSuffixes();
      } catch (error) {
        console.warn(
          '[PostgresService] ⚠️ Notebook slug backfill skipped:',
          (error as Error).message
        );
      }

      try {
        const { encryptWolkeShareLinks } =
          await import('../../../services/migrations/encryptWolkeShareLinks.js');
        await encryptWolkeShareLinks();
      } catch (error) {
        console.warn(
          '[PostgresService] ⚠️ Wolke share link encryption skipped:',
          (error as Error).message
        );
      }

      try {
        const { backfillGroupSlugSuffixes } =
          await import('../../../services/migrations/backfillGroupSlugSuffixes.js');
        await backfillGroupSlugSuffixes();
      } catch (error) {
        console.warn('[PostgresService] ⚠️ Group slug backfill skipped:', (error as Error).message);
      }

      try {
        const { backfillChatThreadSlugSuffixes } =
          await import('../../../services/migrations/backfillChatThreadSlugSuffixes.js');
        await backfillChatThreadSlugSuffixes();
      } catch (error) {
        console.warn(
          '[PostgresService] ⚠️ Chat thread slug backfill skipped:',
          (error as Error).message
        );
      }

      try {
        const { backfillNotebookAudience } =
          await import('../../../services/migrations/backfillNotebookAudience.js');
        await backfillNotebookAudience();
      } catch (error) {
        console.warn(
          '[PostgresService] ⚠️ Notebook audience backfill skipped:',
          (error as Error).message
        );
      }

      try {
        const { backfillNotebookGroupShareMode } =
          await import('../../../services/migrations/backfillNotebookGroupShareMode.js');
        await backfillNotebookGroupShareMode();
      } catch (error) {
        console.warn(
          '[PostgresService] ⚠️ Notebook group share-mode backfill skipped:',
          (error as Error).message
        );
      }

      try {
        const { backfillLandesverbandAssignment } =
          await import('../../../services/migrations/backfillLandesverbandAssignment.js');
        await backfillLandesverbandAssignment();
      } catch (error) {
        console.warn(
          '[PostgresService] ⚠️ Landesverband assignment backfill skipped:',
          (error as Error).message
        );
      }

      // Party structure: the system project and the Landesverband projects.
      if (CURRENT_PRODUCT.partyMembership) {
        try {
          const { ensureSystemGroup } = await import('../../../services/groups/systemGroup.js');
          await ensureSystemGroup();
        } catch (error) {
          console.warn(
            '[PostgresService] ⚠️ System group setup skipped:',
            (error as Error).message
          );
        }

        try {
          const { ensureLandesverbandProjects } =
            await import('../../../services/groups/landesverbandProjects.js');
          await ensureLandesverbandProjects();
        } catch (error) {
          console.warn(
            '[PostgresService] ⚠️ Landesverband projects skipped:',
            (error as Error).message
          );
        }
      }

      // Auto-sync schema columns (non-critical — log internally)
      let schemaOk = true;
      try {
        await this.syncSchemaColumns();
      } catch (error) {
        schemaOk = false;
        console.warn(
          '[PostgresService] ⚠️ Schema column sync failed (non-critical):',
          (error as Error).message
        );
      }

      // One-line summary replacing the previous 11-line init narration.
      // The migrations.ts module emits its own one-line "Migrations: X/Y/Z"
      // status, so it's omitted here to avoid duplication.
      const cfg = this.getSafeConfigForLog() as { host?: string; port?: number; database?: string };
      console.log(
        `[PostgresService] ready host=${cfg.host}:${cfg.port} db=${cfg.database} migrations=${migrationsOk ? 'ok' : 'failed'} schema=${schemaOk ? 'ok' : 'failed'} (${Date.now() - t0}ms)`
      );
    } catch (error) {
      this.isInitialized = false;
      this.isHealthy = false;
      this.healthStatus = 'error';
      this.lastError = (error as Error).message;

      console.error('[PostgresService] Failed to initialize PostgreSQL connection:', error);

      console.log('[PostgresService] Scheduling retry in 5 seconds...');
      setTimeout(() => {
        console.log('[PostgresService] Retry timer fired, calling retryInit()');
        void this.retryInit();
      }, 5000);
      console.log('[PostgresService] Retry scheduled, continuing...');

      console.warn(
        '[PostgresService] Database connection failed, but application will continue. Some features may be unavailable.'
      );
    }
  }

  async retryInit(): Promise<void> {
    console.log('[PostgresService] Retrying database initialization...');
    await this.init();
  }

  initSchemaValidation(): void {
    this.schemaCache = loadSchemaCache();
    if (!this.schemaCache) {
      this.schemaValidationEnabled = false;
    }
  }

  validateTableName(tableName: string): void {
    // Always-on structural guard: identifiers are interpolated raw into SQL by
    // the query builders, so an unsafe name must never pass even when the schema
    // whitelist below is unavailable (fail-closed). The whitelist is an
    // additional, stricter layer.
    assertSafeSqlIdentifier(tableName, 'table');
    if (!this.schemaValidationEnabled) return;
    if (!this.schemaCache) {
      this.initSchemaValidation();
    }
    schemaValidateTableName(this.schemaCache, tableName);
  }

  validateColumnNames(tableName: string, columnNames: string[]): void {
    assertSafeSqlIdentifier(tableName, 'table');
    for (const column of columnNames) {
      assertSafeSqlIdentifier(column, 'column');
    }
    if (!this.schemaValidationEnabled) return;
    if (!this.schemaCache) {
      this.initSchemaValidation();
    }
    schemaValidateColumnNames(this.schemaCache, tableName, columnNames);
  }

  /**
   * Live-Probe für `/health`. `isHealthy` stammt aus `init()` und kippt nicht,
   * wenn Postgres später wegfällt — darum hier ein echtes `SELECT 1`. Ohne
   * Logging, weil der Docker-Healthcheck das alle 30 s aufruft.
   */
  async checkHealth(timeoutMs = 3000): Promise<{ connected: boolean; error?: string }> {
    if (!this.pool) {
      return { connected: false, error: this.lastError ?? 'not initialized' };
    }
    let timer: NodeJS.Timeout | null = null;
    try {
      await Promise.race([
        this.pool.query('SELECT 1'),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs);
        }),
      ]);
      return { connected: true };
    } catch (error) {
      return { connected: false, error: (error as Error).message };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  getHealth(): HealthStatus {
    return {
      isHealthy: this.isHealthy,
      isInitialized: this.isInitialized,
      status: this.healthStatus,
      lastError: this.lastError,
      pool: this.pool
        ? {
            totalCount: this.pool.totalCount,
            idleCount: this.pool.idleCount,
            waitingCount: this.pool.waitingCount,
          }
        : null,
    };
  }

  async createDatabaseIfNotExists(): Promise<void> {
    const { host, port, user, password, database, ssl, connectionString } = this.config;
    await createDatabaseIfNotExists({
      ...(host != null ? { host } : {}),
      ...(port != null ? { port } : {}),
      ...(user != null ? { user } : {}),
      ...(password != null ? { password } : {}),
      ...(database != null ? { database } : {}),
      ...(ssl != null ? { ssl } : {}),
      ...(connectionString != null ? { connectionString } : {}),
    });
  }

  async testConnection(): Promise<void> {
    if (!this.pool) throw new Error('Pool not initialized');
    const client = await this.pool.connect();
    try {
      // SELECT NOW() verifies the pool can hand out clients and round-trip a
      // query. Result is discarded — the per-init summary line in `init()`
      // reports overall connection status.
      await client.query<{ now: string }>('SELECT NOW()');
    } catch (error) {
      throw new Error(`Connection test failed: ${(error as Error).message}`);
    } finally {
      client.release();
    }
  }

  async getExistingColumns(): Promise<Record<string, ColumnDefinition[]>> {
    const query = `
      SELECT
        table_name,
        column_name,
        data_type,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `;

    const result = await this.query(query);
    const tables: Record<string, ColumnDefinition[]> = {};

    result.forEach((row: Record<string, unknown>) => {
      const tableName = row.table_name as string;
      if (!tables[tableName]) {
        tables[tableName] = [];
      }
      tables[tableName].push({
        name: row.column_name as string,
        type: row.data_type as string,
        nullable: row.is_nullable === 'YES',
        default: row.column_default as string | null,
      });
    });

    return tables;
  }

  async syncSchemaColumns(): Promise<void> {
    try {
      const schemaPath = getSchemaPath();

      if (!fs.existsSync(schemaPath)) {
        console.log('[PostgresService] Schema file not found, skipping column sync');
        return;
      }

      const schemaContent = fs.readFileSync(schemaPath, 'utf8');
      const expectedTables = parseSchemaFile(schemaContent);
      let existingTables = await this.getExistingColumns();

      // Create missing tables before syncing columns
      const missingTableNames = Object.keys(expectedTables).filter((t) => !existingTables[t]);
      if (missingTableNames.length > 0) {
        console.log(
          `[PostgresService] Found ${missingTableNames.length} missing tables to create: ${missingTableNames.join(', ')}`
        );
        const createStatements = extractCreateTableStatements(schemaContent);
        const client = await this.pool!.connect();
        try {
          for (const tableName of missingTableNames) {
            if (!createStatements[tableName]) continue;
            try {
              await client.query(createStatements[tableName]);
              console.log(`[PostgresService] ✅ Created table ${tableName}`);
            } catch (error) {
              console.warn(
                `[PostgresService] ⚠️ Failed to create table ${tableName}:`,
                (error as Error).message
              );
            }
          }
        } finally {
          client.release();
        }
        // Re-fetch after creating tables so column sync doesn't duplicate
        existingTables = await this.getExistingColumns();
      }

      const alterStatements = generateAlterStatements(expectedTables, existingTables);

      if (alterStatements.length > 0) {
        console.log(`[PostgresService] Found ${alterStatements.length} missing columns to add`);

        let successCount = 0;
        let failCount = 0;

        const client = await this.pool!.connect();
        try {
          for (const alter of alterStatements) {
            try {
              await client.query(alter.statement);
              console.log(`[PostgresService] ✅ Added column ${alter.table}.${alter.column}`);
              successCount++;
            } catch (error) {
              console.warn(
                `[PostgresService] ⚠️ Failed to add column ${alter.table}.${alter.column}:`,
                (error as Error).message
              );
              failCount++;
            }
          }
        } finally {
          client.release();
        }

        console.log(
          `[PostgresService] Schema sync complete: ${successCount} added, ${failCount} failed`
        );
      }
      // No-op success case (no missing columns) is silent — the per-init
      // summary line in `init()` reports overall schema status.
    } catch (error) {
      console.error('[PostgresService] Error during schema column sync:', error);
      throw error;
    }
  }

  async initSchema(): Promise<void> {
    console.log('[PostgresService] initSchema() called - FOR MANUAL USE ONLY');
    try {
      const schemaPath = getSchemaPath();
      console.log('[PostgresService] Looking for schema at:', schemaPath);

      if (!fs.existsSync(schemaPath)) {
        console.warn('[PostgresService] Schema file not found, skipping schema initialization');
        return;
      }

      const schema = fs.readFileSync(schemaPath, 'utf8');

      const client = await this.pool!.connect();
      try {
        await client.query(schema);
        console.log('[PostgresService] Database schema initialized');
      } catch (error) {
        if (
          !(error as Error).message.includes('already exists') &&
          !(error as Error).message.includes('permission denied')
        ) {
          console.warn(
            '[PostgresService] Schema initialization warning:',
            (error as Error).message
          );
        } else if ((error as Error).message.includes('permission denied')) {
          console.warn(
            '[PostgresService] Schema initialization - permission issue (continuing):',
            (error as Error).message
          );
        }
      } finally {
        client.release();
      }

      console.log('[PostgresService] Running migrations...');
      await runMigrations(this.pool!);
      console.log('[PostgresService] Migrations complete');

      console.log('[PostgresService] Syncing schema columns...');
      await this.syncSchemaColumns();
      console.log('[PostgresService] Schema column sync complete');
    } catch (error) {
      console.error('[PostgresService] Failed to initialize schema:', error);
      console.warn('[PostgresService] Schema initialization failed, but application will continue');
    }
  }

  async runMigrations(): Promise<void> {
    if (!this.pool) throw new Error('Pool not initialized');
    await runMigrations(this.pool);
  }

  async ensureInitialized(): Promise<void> {
    if (this.isInitialized) return;

    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    if (!this.isInitialized && !this.initPromise) {
      console.log('[PostgresService] ensureInitialized: Starting initialization...');
      this.initPromise = this.init();
      await this.initPromise;
    }

    if (!this.isInitialized) {
      throw new Error(
        `PostgresService failed to initialize: ${this.lastError || 'Unknown error'}. Database operations are not available.`
      );
    }
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
    _options: QueryOptions = {}
  ): Promise<T[]> {
    try {
      await this.ensureInitialized();
    } catch (initError) {
      console.error('[PostgresService] Database not initialized:', (initError as Error).message);
      throw new Error('Database service unavailable. Please try again later.');
    }

    const client = await this.pool!.connect();
    try {
      const result = await client.query(sql, params);
      return result.rows as T[];
    } catch (error) {
      // Never log `params` — they carry user data, password hashes, tokens and
      // OAuth secrets. The parameterized SQL text ($1/$2…) is safe to log.
      console.error('[PostgresService] Query error:', { ...toLoggableDbError(error), sql });

      const err = error as { code?: string; message: string };
      if (err.code === 'ECONNREFUSED') {
        throw new Error('Database connection refused. Please check database server.');
      } else if (err.code === 'ETIMEDOUT') {
        throw new Error('Database connection timeout. Please try again.');
      } else if (err.code === '42P01') {
        throw new Error('Database table not found. Schema may need updating.');
      } else if (err.code === '42703') {
        throw new Error('Database column not found. Schema may need updating.');
      } else {
        throw new Error(`Database query failed: ${err.message}`);
      }
    } finally {
      client.release();
    }
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
    options: QueryOptions = {}
  ): Promise<T | null> {
    const results = await this.query<T>(sql, params, options);
    return results.length > 0 ? results[0] : null;
  }

  async exec(sql: string, params: unknown[] = []): Promise<ExecResult> {
    await this.ensureInitialized();
    const client = await this.pool!.connect();
    try {
      const result = await client.query<{ id: string }>(sql, params);
      return { changes: result.rowCount || 0, lastID: result.rows[0]?.id };
    } catch (error) {
      console.error('[PostgresService] Exec error:', { ...toLoggableDbError(error), sql });
      throw new Error(`SQL execution failed: ${(error as Error).message}`);
    } finally {
      client.release();
    }
  }

  async insert(table: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    this.validateTableName(table);
    const columns = Object.keys(data);
    this.validateColumnNames(table, columns);

    const { sql, values } = buildInsertQuery(table, data);

    try {
      const result = await this.query(sql, values);
      return result[0];
    } catch (error) {
      console.error('[PostgresService] Insert error:', { ...toLoggableDbError(error), table });
      throw new Error(`Insert failed: ${(error as Error).message}`);
    }
  }

  async update(
    table: string,
    data: Record<string, unknown>,
    whereConditions: Record<string, unknown>
  ): Promise<UpdateResult> {
    this.validateTableName(table);
    const dataColumns = Object.keys(data);
    const whereColumns = Object.keys(whereConditions);
    this.validateColumnNames(table, [...dataColumns, ...whereColumns]);

    const { sql, values } = buildUpdateQuery(table, data, whereConditions);

    try {
      const result = await this.query(sql, values);
      return { changes: result.length, data: result };
    } catch (error) {
      console.error('[PostgresService] Update error:', { ...toLoggableDbError(error), table });
      throw new Error(`Update failed: ${(error as Error).message}`);
    }
  }

  async delete(table: string, whereConditions: Record<string, unknown>): Promise<DeleteResult> {
    this.validateTableName(table);
    const whereColumns = Object.keys(whereConditions);
    this.validateColumnNames(table, whereColumns);

    const { sql, values } = buildDeleteQuery(table, whereConditions);

    try {
      const result = await this.query(sql, values);
      return { changes: result.length, data: result };
    } catch (error) {
      console.error('[PostgresService] Delete error:', { ...toLoggableDbError(error), table });
      throw new Error(`Delete failed: ${(error as Error).message}`);
    }
  }

  async upsert(
    table: string,
    data: Record<string, unknown>,
    conflictColumns: string[] = ['id']
  ): Promise<Record<string, unknown>> {
    this.validateTableName(table);
    const columns = Object.keys(data);
    this.validateColumnNames(table, [...columns, ...conflictColumns]);

    const { sql, values } = buildUpsertQuery(table, data, conflictColumns);

    try {
      const result = await this.query(sql, values);
      return result[0];
    } catch (error) {
      console.error('[PostgresService] Upsert error:', { ...toLoggableDbError(error), table });
      throw new Error(`Upsert failed: ${(error as Error).message}`);
    }
  }

  async bulkInsert(
    table: string,
    records: Record<string, unknown>[]
  ): Promise<Record<string, unknown>[]> {
    if (!records.length) return [];

    this.validateTableName(table);
    const columns = Object.keys(records[0]);
    this.validateColumnNames(table, columns);

    const { sql, values } = buildBulkInsertQuery(table, records);

    try {
      return await this.query(sql, values);
    } catch (error) {
      console.error('[PostgresService] Bulk insert error:', {
        ...toLoggableDbError(error),
        table,
        count: records.length,
      });
      throw new Error(`Bulk insert failed: ${(error as Error).message}`);
    }
  }

  async transaction<T>(callback: TransactionCallback<T>): Promise<T> {
    await this.ensureInitialized();
    const client = await this.pool!.connect();

    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      // Redact: a pg error from a raw client.query inside the callback carries
      // bound values in error.detail (same leak class as the other catch blocks).
      console.error('[PostgresService] Transaction rolled back:', toLoggableDbError(error));
      throw error;
    } finally {
      client.release();
    }
  }

  async transactionQuery(
    client: PoolClient,
    sql: string,
    params: unknown[] = []
  ): Promise<Record<string, unknown>[]> {
    return transactionQuery(client, sql, params);
  }

  async transactionQueryOne(
    client: PoolClient,
    sql: string,
    params: unknown[] = []
  ): Promise<Record<string, unknown> | null> {
    return transactionQueryOne(client, sql, params);
  }

  async transactionExec(
    client: PoolClient,
    sql: string,
    params: unknown[] = []
  ): Promise<ExecResult> {
    return transactionExec(client, sql, params);
  }

  async createBackup(backupPath: string): Promise<string> {
    const { spawn } = await import('child_process');

    const sanitizedPath = sanitizeBackupPath(backupPath);

    return new Promise((resolve, reject) => {
      const pg_dump = spawn(
        'pg_dump',
        [
          '-h',
          this.config.host || 'localhost',
          '-p',
          String(this.config.port || 5432),
          '-U',
          this.config.user || 'gruenerator',
          '-d',
          this.config.database || 'gruenerator',
          '-f',
          sanitizedPath,
          '--verbose',
        ],
        {
          env: { ...process.env, PGPASSWORD: this.config.password || '' },
        }
      );

      pg_dump.on('close', (code) => {
        if (code === 0) {
          console.log(`[PostgresService] Backup created successfully: ${sanitizedPath}`);
          resolve(sanitizedPath);
        } else {
          reject(new Error(`pg_dump failed with code ${code}`));
        }
      });

      pg_dump.on('error', (error) => {
        reject(new Error(`Backup failed: ${error.message}`));
      });
    });
  }

  async getStats(): Promise<DatabaseStats> {
    try {
      const stats = await this.query<DatabaseStats['tables'][number]>(`
        SELECT
          schemaname,
          relname AS tablename,
          n_tup_ins as inserts,
          n_tup_upd as updates,
          n_tup_del as deletes,
          n_live_tup as live_tuples,
          n_dead_tup as dead_tuples
        FROM pg_stat_user_tables
        ORDER BY n_live_tup DESC
      `);

      const dbSize = await this.queryOne(`
        SELECT pg_size_pretty(pg_database_size(current_database())) as size
      `);

      return {
        tables: stats,
        database_size: (dbSize?.size as string) || 'unknown',
        connections: {
          totalCount: this.pool?.totalCount || 0,
          idleCount: this.pool?.idleCount || 0,
          waitingCount: this.pool?.waitingCount || 0,
        },
      };
    } catch (error) {
      console.error('[PostgresService] Failed to get stats:', error);
      return {
        tables: [],
        database_size: 'unknown',
        connections: { totalCount: 0, idleCount: 0, waitingCount: 0 },
        error: (error as Error).message,
      };
    }
  }

  getPoolStatus(): PoolStatus {
    return {
      totalCount: this.pool?.totalCount || 0,
      idleCount: this.pool?.idleCount || 0,
      waitingCount: this.pool?.waitingCount || 0,
      initialized: this.isInitialized,
    };
  }

  async batchUpdateRouteStats(statsMap: Map<string, number>): Promise<void> {
    if (!statsMap || statsMap.size === 0) return;

    try {
      await this.ensureInitialized();
      const client = await this.pool!.connect();

      try {
        await client.query('BEGIN');

        for (const [key, count] of statsMap.entries()) {
          const [method, ...pathParts] = key.split(' ');
          const routePattern = pathParts.join(' ');

          const sql = `
            INSERT INTO route_usage_stats (route_pattern, method, request_count, last_accessed)
            VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
            ON CONFLICT (route_pattern, method)
            DO UPDATE SET
              request_count = route_usage_stats.request_count + EXCLUDED.request_count,
              last_accessed = CURRENT_TIMESTAMP
          `;

          await client.query(sql, [routePattern, method, count]);
        }

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch {
      // Silent failure - don't break the application
    }
  }

  async getRouteStats(limit = 50): Promise<RouteUsageStat[]> {
    try {
      await this.ensureInitialized();

      const sql = `
        SELECT
          route_pattern,
          method,
          request_count,
          last_accessed,
          created_at
        FROM route_usage_stats
        ORDER BY request_count DESC
        LIMIT $1
      `;

      return await this.query<RouteUsageStat>(sql, [limit]);
    } catch (error) {
      console.error('[PostgresService] Failed to get route stats:', error);
      return [];
    }
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.isInitialized = false;
      console.log('[PostgresService] Connection pool closed');
    }
  }
}

// Singleton instance
let postgresInstance: PostgresService | null = null;

export function getPostgresInstance(): PostgresService {
  if (!postgresInstance) {
    postgresInstance = new PostgresService();
  }
  return postgresInstance;
}
