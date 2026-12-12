import { parseIdList } from './json-lists';

/** Match the detail page: unique, capped IDs whose products are published and not deleted. */
export function countLiveComparisonProducts(raw: unknown, isLive: (id: string) => boolean): number {
  return parseIdList(raw, 8).filter(isLive).length;
}
