import { type InferSelectModel } from 'drizzle-orm';
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/** Credits of Unsplash photos hotlinked on websites (migration zz_20261216b_unsplash_photos.sql). */
export const unsplashPhotos = pgTable('unsplash_photos', {
  /** `photo-…` of the photo's URL: what a site stores leads here. */
  path: text('path').primaryKey(),
  photo_id: text('photo_id').notNull(),
  photographer: text('photographer').notNull(),
  username: text('username').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type UnsplashPhotoRow = InferSelectModel<typeof unsplashPhotos>;
