/**
 * Screening for the hook title variants of stage B.
 *
 * The clickbait patterns are ported and extended (German) from AutoClip's
 * `services/studio/hooks.py` (`_CLICKBAIT_PREFIX_RE`), MIT License,
 * Copyright (c) AutoClip contributors. Where AutoClip strips such a prefix,
 * we drop the whole variant: a repaired headline is no longer the model's.
 */
import { type VideoAiHookArt } from '@gruenerator/contracts';

import { normalizeText, numbersIn, quotesIn } from './validateEdl.js';

export const MAX_HOOK_WORDS = 6;
export const MAX_HOOK_CHARS = 80;

export const CLICKBAIT_PATTERNS: readonly RegExp[] = [
  /schock/i,
  /du wirst (?:es )?nicht glauben/i,
  /unglaublich/i,
  /(?<!\p{L})krass(?:e[rsmn]?)?(?!\p{L})/iu,
  /musst du (?:unbedingt )?sehen/i,
  /bis zum (?:ende|schluss) (?:schauen|ansehen|gucken|dranbleiben|anschauen|zusehen)/i,
  /eilmeldung/i,
  /!!/,
  /(?:\p{Extended_Pictographic}[\s️‍]*){3,}/u,
];

/** Three or more words, all letters upper case. */
function isShouting(text: string): boolean {
  const words = text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  return words.length >= 3 && words.every((w) => w === w.toUpperCase());
}

export function isClickbait(text: string): boolean {
  return CLICKBAIT_PATTERNS.some((re) => re.test(text)) || isShouting(text);
}

export interface HookVariant {
  art: VideoAiHookArt;
  text: string;
}

/** Drops (never repairs) every variant that breaks a title rule; the first of an art wins. */
export function screenHookVariants(
  variants: readonly HookVariant[],
  ctx: { spokenNumbers: ReadonlySet<string>; spokenText: string }
): HookVariant[] {
  const kept: HookVariant[] = [];
  const seen = new Set<VideoAiHookArt>();
  for (const v of variants) {
    // The first variant of an art decides, even when it is dropped below.
    if (seen.has(v.art)) continue;
    seen.add(v.art);
    const text = v.text.trim();
    if (text === '') continue;
    if (text.split(/\s+/).length > MAX_HOOK_WORDS || text.length > MAX_HOOK_CHARS) continue;
    if (numbersIn(text).some((n) => !ctx.spokenNumbers.has(n))) continue;
    if (quotesIn(text).some((q) => !ctx.spokenText.includes(normalizeText(q)))) continue;
    if (isClickbait(text)) continue;
    kept.push({ art: v.art, text });
  }
  return kept;
}
