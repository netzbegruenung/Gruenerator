import { type PdfSource } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  index,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

import { collaborative_documents } from './collaborative.js';
import { profiles } from './core.js';

export const pdfDocumentFiles = pgTable('pdf_document_files', {
  document_id: uuid('document_id')
    .primaryKey()
    .references(() => collaborative_documents.id, { onDelete: 'cascade' }),
  sources: jsonb('sources').$type<PdfSource[]>().notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const pdfDocumentComments = pgTable(
  'pdf_document_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    document_id: uuid('document_id')
      .notNull()
      .references(() => collaborative_documents.id, { onDelete: 'cascade' }),
    parent_id: uuid('parent_id').references((): AnyPgColumn => pdfDocumentComments.id, {
      onDelete: 'cascade',
    }),
    page_id: uuid('page_id').notNull(),
    x: real('x').notNull(),
    y: real('y').notNull(),
    author_id: uuid('author_id').references(() => profiles.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    resolved: boolean('resolved').notNull().default(false),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_pdf_document_comments_doc').on(table.document_id, table.created_at)]
);

export type PdfDocumentFilesRow = InferSelectModel<typeof pdfDocumentFiles>;
export type PdfDocumentCommentRow = InferSelectModel<typeof pdfDocumentComments>;
