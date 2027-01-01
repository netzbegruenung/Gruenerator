/**
 * Content extraction utilities
 * High-level functions for extracting structured content from web pages
 */

import * as cheerio from 'cheerio';

import { toUserFacingMessage } from '../../../utils/errors/index.js';

import { htmlToStructuredText, removeUnwantedElements, extractTitle } from './htmlCleaner.js';

import type { HtmlExtractionOptions, ExtractionResult } from '../types.js';

/**
 * Extract main content from HTML using selectors
 */
export function extractMainContent(
  html: string,
  options: HtmlExtractionOptions = {}
): ExtractionResult {
  try {
    const $ = cheerio.load(html);

    // Remove unwanted elements
    if (options.removeSelectors) {
      removeUnwantedElements($, options.removeSelectors);
    } else {
      removeUnwantedElements($);
    }

    let content = '';

    // Try content selectors in order
    if (options.contentSelectors && options.contentSelectors.length > 0) {
      for (const selector of options.contentSelectors) {
        const element = $(selector);
        if (element.length > 0) {
          content = element.html() || '';
          break;
        }
      }
    }

    // Fallback to common content selectors
    if (!content) {
      const fallbackSelectors = [
        'article',
        '.content',
        '.main-content',
        'main',
        '#content',
        '.post-content',
        '.entry-content',
      ];

      for (const selector of fallbackSelectors) {
        const element = $(selector);
        if (element.length > 0) {
          content = element.html() || '';
          break;
        }
      }
    }

    // Final fallback to body
    if (!content) {
      content = $('body').html() || '';
    }

    const title = extractTitle(html);

    return {
      // `content` hält bereits das Inhalts-HTML (`:38`, `:59`, `:67`). Es über
      // `$(content).text()` plattzuziehen warf die Blockgrenzen weg, die der
      // Struktur-Chunker braucht (#3163).
      content: htmlToStructuredText(content),
      title: title || undefined,
      success: true,
    };
  } catch (error) {
    return {
      content: '',
      success: false,
      error: toUserFacingMessage(error, 'Unknown error'),
    };
  }
}

/**
 * Extract date from HTML (multiple strategies)
 */
export function extractDate(html: string): string | null {
  const $ = cheerio.load(html);

  // Try meta tags first
  const metaDate =
    $('meta[property="article:published_time"]').attr('content') ||
    $('meta[name="date"]').attr('content') ||
    $('meta[name="publishdate"]').attr('content') ||
    $('meta[property="og:published_time"]').attr('content');

  if (metaDate) return metaDate;

  // Try time elements
  const timeElement = $('time[datetime]').first().attr('datetime');
  if (timeElement) return timeElement;

  // Try common date classes
  const dateSelectors = ['.date', '.published', '.post-date', '.article-date'];
  for (const selector of dateSelectors) {
    const dateText = $(selector).first().text().trim();
    if (dateText) return dateText;
  }

  return null;
}
