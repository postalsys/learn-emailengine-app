import {type ReactNode, useSyncExternalStore} from 'react';
import {createStorageSlot} from '@docusaurus/theme-common';

/**
 * The current price of an EmailEngine plan, rendered as a parenthetical that
 * is appended to an authored sentence. Business by default; `tier="starter"`
 * names the Starter plan instead.
 *
 * The figure arrives ready to display from https://postalsys.com/region.js, the
 * same source emailengine.app reads, so EU visitors are quoted in EUR and
 * everyone else in USD. The plausibility band on the amount and the currency
 * symbols live there too: a price that fails the band means `formatted` is
 * absent, which is the only signal this component needs. Never reintroduce a
 * price range here.
 *
 * `<Price monthly />` also names the monthly price when the payload carries a
 * `monthly` block (postalsys.com sends one only once the catalog has exactly one
 * public monthly price per currency): " (<yearly> per year or <monthly> per
 * month)". It is opt-in per call site because most sentences around a price say
 * "annual"; without the block, or with a malformed one, it stays yearly only.
 *
 * `<Price tier="starter" />` reads the Starter block, `tiers.starter`, shaped
 * like the top level: `formatted` for the yearly price and `monthly.formatted`
 * for the monthly one. postalsys.com sends it only while Starter is public and
 * its catalog is unambiguous, so without it nothing renders, exactly as for a
 * Business price that is missing.
 *
 * Nothing renders until a figure is in hand, which keeps the static build and
 * the search index free of a number that can go stale, and leaves the authored
 * sentence untouched when the script is blocked, postalsys.com is down, the
 * cached copy predates `formatted`, or the visitor has JS disabled.
 */

type Currency = 'usd' | 'eur';

type Formatted = {usd?: string; eur?: string};

type PriceBlock = {
  formatted?: Formatted;
  monthly?: {formatted?: Formatted};
};

type Region = PriceBlock & {
  currency?: Currency;
  tiers?: {starter?: PriceBlock};
};

type Tier = 'business' | 'starter';

// Bounds how stale a cached price can get if every refresh keeps failing. A
// successful load rewrites the cache anyway.
const CACHE_TTL = 7 * 24 * 3600 * 1000;
const SCRIPT_SRC = 'https://postalsys.com/region.js';
const cache = createStorageSlot('psysRegion');

// A shape check, not a value check. It has to survive a payload that predates
// the key (a cached copy, a server rollback) and one where the key is present
// but not a string, which would otherwise render " (1450 per year)".
const asText = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

type Amount = {yearly: string; monthly: string | null};

type Amounts = Record<Tier, Amount | null>;

function blockAmount(
  block: PriceBlock | undefined,
  currency: Currency,
): Amount | null {
  const yearly = asText(block?.formatted?.[currency]);
  return yearly
    ? {yearly, monthly: asText(block?.monthly?.formatted?.[currency])}
    : null;
}

function toAmounts(region: Region | undefined): Amounts {
  const currency: Currency = region?.currency === 'eur' ? 'eur' : 'usd';
  return {
    business: blockAmount(region, currency),
    // a payload without tiers, or with a tiers value that is not an object,
    // leaves Starter unpriced
    starter: blockAmount(
      region?.tiers && typeof region.tiers === 'object'
        ? region.tiers.starter
        : undefined,
      currency,
    ),
  };
}

const sameAmount = (a: Amount | null, b: Amount | null): boolean =>
  a === b || (!!a && !!b && a.yearly === b.yearly && a.monthly === b.monthly);

const sameAmounts = (a: Amounts, b: Amounts): boolean =>
  sameAmount(a.business, b.business) && sameAmount(a.starter, b.starter);

const NO_AMOUNTS: Amounts = {business: null, starter: null};

let amounts: Amounts = NO_AMOUNTS;
let requested = false;
const listeners = new Set<() => void>();

function publish(region: Region | undefined): void {
  const next = toAmounts(region);
  // Collapses the cache hit and the script load into a single notification
  // when they agree, which is the common case.
  if (sameAmounts(next, amounts)) {
    return;
  }
  amounts = next;
  listeners.forEach((listener) => listener());
}

function load(): void {
  if (requested) {
    return;
  }
  requested = true;

  try {
    const cached = JSON.parse(cache.get() ?? 'null');
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      publish(cached.data);
    }
  } catch {
    // corrupt cache: behave like a first visit
  }

  const script = document.createElement('script');
  script.src = SCRIPT_SRC;
  script.onload = () => {
    const data = (window as {PSYS_REGION?: Region}).PSYS_REGION;
    if (!data) {
      return;
    }
    publish(data);
    cache.set(JSON.stringify({ts: Date.now(), data}));
  };
  document.head.appendChild(script);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  load();
  return () => {
    listeners.delete(listener);
  };
}

// Hoisted for stable identity: useSyncExternalStore queues a passive effect on
// every render where getSnapshot differs from the previous one.
const getSnapshot = () => amounts;
const getServerSnapshot = () => NO_AMOUNTS;

export default function Price({
  monthly = false,
  tier = 'business',
}: {
  monthly?: boolean;
  tier?: Tier;
}): ReactNode {
  // getServerSnapshot carries no price, so the server render and the hydration
  // render both emit nothing and React never warns about a mismatch. The price
  // appears on the commit after it arrives.
  const price = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)[
    tier === 'starter' ? 'starter' : 'business'
  ];

  if (!price) {
    return null;
  }
  return monthly && price.monthly ? (
    <>{` (${price.yearly} per year or ${price.monthly} per month)`}</>
  ) : (
    <>{` (${price.yearly} per year)`}</>
  );
}
