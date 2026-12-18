import type { QueryClient } from "@tanstack/react-query";
import { getInfluencersOffersMatrixApi } from "../api/influencers-offers.api";
import { influencerClientOffersQueryKeys, influencersOffersQueryKeys } from "./influencers-offers.query-keys";
import type {
  IGetOffersClientsParams,
  IInfluencersOfferLinkRequest,
  IInfluencersOffersMatrix,
  IOfferAccountRow,
  IOfferHeader,
  IOfferLink,
  IUpdateInfluencersOfferPriceRequest,
} from "./influencers-offers.types";

export const MATRIX_PAGE_SIZE = 10;
export type MatrixDirection = "accounts" | "offers";
export type OffersMatrixCache = IInfluencersOffersMatrix & { needsRefresh?: boolean };

export function getOfferAccountRowKey(row: Pick<IOfferAccountRow, "influencerId" | "accountId">) {
  return `${row.influencerId}:${row.accountId}`;
}

export function getOfferAccountLinkKey(link: IOfferLink) {
  return `${link.offerId}:${getOfferAccountRowKey(link)}`;
}

export function getOfferSelectionKey(offer: IOfferHeader) {
  return offer.selectionKey ?? offer.originalOfferId ?? offer.offerId;
}

function mergeByKey<T>(previous: T[], next: T[], key: (item: T) => string): T[] {
  return [...new Map([...previous, ...next].map((item) => [key(item), item])).values()];
}

function groupHeaders(headers: IOfferHeader[]) {
  const grouped = new Map<string, IOfferHeader[]>();
  for (const header of headers) {
    const group = grouped.get(header.title);
    if (group) group.push(header);
    else grouped.set(header.title, [header]);
  }
  return grouped;
}

function matchHeaders(previous: IOfferHeader[], incoming: IOfferHeader[], matchByTitle = false) {
  const byId = new Map(incoming.map((offer) => [offer.offerId, offer]));
  const byOriginalId = new Map(incoming.map((offer) => [offer.originalOfferId ?? offer.offerId, offer]));
  const matches = new Map<string, IOfferHeader>();
  const matchedIds = new Set<string>();

  const match = (before: IOfferHeader, after: IOfferHeader) => {
    matches.set(before.offerId, {
      ...after,
      selectionKey: getOfferSelectionKey(before),
    });
    matchedIds.add(after.offerId);
  };

  for (const offer of previous) {
    const current = byId.get(offer.offerId)
      ?? byOriginalId.get(offer.originalOfferId ?? getOfferSelectionKey(offer));
    if (current) match(offer, current);
  }

  if (!matchByTitle) return matches;

  // Older APIs omit the original ID. A unique, unmatched title can bridge a
  // publication status change. Ambiguous titles must never select a PATCH target.
  const unmatched = groupHeaders(previous.filter((offer) => !matches.has(offer.offerId)));
  const unmatchedIncoming = groupHeaders(incoming.filter((offer) => !matchedIds.has(offer.offerId)));
  for (const [title, offers] of unmatched) {
    const candidates = unmatchedIncoming.get(title);
    if (offers.length === 1 && candidates?.length === 1 && candidates[0].isPublished !== offers[0].isPublished) {
      match(offers[0], candidates[0]);
    }
  }

  return matches;
}

export function mergeMatrixPage(
  matrix: OffersMatrixCache,
  page: IInfluencersOffersMatrix,
  direction: MatrixDirection,
): OffersMatrixCache {
  if (direction === "accounts") {
    return {
      ...matrix,
      accountRows: mergeByKey(matrix.accountRows, page.accountRows, getOfferAccountRowKey),
      links: mergeByKey(matrix.links, page.links, getOfferAccountLinkKey),
      accountsNextCursor: page.accountsNextCursor,
    };
  }

  const matches = matchHeaders(matrix.offerHeaders, page.offerHeaders);
  const selectionKeys = new Map([...matches.values()].map((offer) => [offer.offerId, offer]));
  return {
    ...matrix,
    offerHeaders: mergeByKey(
      matrix.offerHeaders.map((offer) => matches.get(offer.offerId) ?? offer),
      page.offerHeaders.map((offer) => selectionKeys.get(offer.offerId) ?? offer),
      getOfferSelectionKey,
    ),
    links: mergeByKey(remapLinks(matrix.links, matches), page.links, getOfferAccountLinkKey),
    offersNextCursor: page.offersNextCursor,
  };
}

function remapLinks(links: IOfferLink[], matches: Map<string, IOfferHeader>) {
  return links.map((link) => {
    const currentId = matches.get(link.offerId)?.offerId;
    return currentId && currentId !== link.offerId ? { ...link, offerId: currentId } : link;
  });
}

export function applySavedLinks(matrix: OffersMatrixCache, requests: IInfluencersOfferLinkRequest[]) {
  const links = new Map(matrix.links.map((link) => [getOfferAccountLinkKey(link), link]));
  for (const { connected, ...link } of requests) {
    const key = getOfferAccountLinkKey(link);
    if (connected) links.set(key, link);
    else links.delete(key);
  }

  return { ...matrix, links: [...links.values()] };
}

export async function readMatrixWindow(
  filter: IGetOffersClientsParams,
  previous?: OffersMatrixCache,
  signal?: AbortSignal,
): Promise<OffersMatrixCache> {
  const matrix = await getInfluencersOffersMatrixApi({
    ...filter,
    offersTake: Math.max(MATRIX_PAGE_SIZE, previous?.offerHeaders.length ?? 0),
    accountsTake: Math.max(MATRIX_PAGE_SIZE, previous?.accountRows.length ?? 0),
  }, signal);

  if (!previous) return matrix;

  const matches = matchHeaders(previous.offerHeaders, matrix.offerHeaders, true);
  const current = new Map(matrix.offerHeaders.map((offer) => [offer.offerId, offer]));
  const orderedOffers = [];
  for (const previousOffer of previous.offerHeaders) {
    const offer = matches.get(previousOffer.offerId);
    if (!offer) continue;
    orderedOffers.push(offer);
    current.delete(offer.offerId);
  }

  return {
    ...matrix,
    offerHeaders: [...orderedOffers, ...current.values()],
  };
}

async function readEditedOffers(
  filter: IGetOffersClientsParams,
  matrix: OffersMatrixCache,
  editedIds: string[],
  signal: AbortSignal,
): Promise<OffersMatrixCache> {
  const targets = matrix.offerHeaders.filter((offer) => editedIds.includes(offer.offerId));
  if (targets.length === 0) return matrix;

  const params = {
    ...filter,
    offersTake: Math.max(MATRIX_PAGE_SIZE, matrix.offerHeaders.length),
    accountsTake: MATRIX_PAGE_SIZE,
  };
  const pages = [await getInfluencersOffersMatrixApi(params, signal)];
  let matches = matchHeaders(matrix.offerHeaders, pages[0].offerHeaders, true);
  const seenCursors = new Set<string>();

  // A membership edit may move a column beyond its former position in the sort.
  let cursor = pages[0].offersNextCursor;
  while (cursor && !seenCursors.has(cursor) && targets.some((offer) => !matches.has(offer.offerId))) {
    seenCursors.add(cursor);
    const page = await getInfluencersOffersMatrixApi({ ...params, offersCursor: cursor }, signal);
    pages.push(page);
    matches = matchHeaders(matrix.offerHeaders, pages.flatMap((item) => item.offerHeaders), true);
    cursor = page.offersNextCursor;
  }

  if (targets.some((offer) => !matches.has(offer.offerId))) {
    return { ...matrix, needsRefresh: true };
  }

  const edits = new Map(targets.map((offer) => [offer.offerId, matches.get(offer.offerId)!]));
  const offerIds = new Set([...edits.values()].map((offer) => offer.offerId));
  let links = remapLinks(matrix.links, edits);
  for (const page of pages) {
    const refreshedIds = new Set(page.offerHeaders.map((offer) => offer.offerId));
    const refreshedRows = new Set(page.accountRows.map(getOfferAccountRowKey));
    links = mergeByKey(
      links.filter((link) => !offerIds.has(link.offerId)
        || !refreshedIds.has(link.offerId) || !refreshedRows.has(getOfferAccountRowKey(link))),
      page.links.filter((link) => offerIds.has(link.offerId)),
      getOfferAccountLinkKey,
    );
  }

  const linkedAccounts = new Set(links.map(getOfferAccountRowKey));
  return {
    ...matrix,
    offerHeaders: matrix.offerHeaders.map((offer) => edits.get(offer.offerId) ?? offer),
    accountRows: matrix.offersNextCursor ? matrix.accountRows : matrix.accountRows.filter(
      (account) => account.isEligible !== false || linkedAccounts.has(getOfferAccountRowKey(account)),
    ),
    links,
    needsRefresh: false,
  };
}

export async function syncOffersCategory(
  client: QueryClient,
  filter: IGetOffersClientsParams,
  edit?: { offerIds: string[]; links?: IInfluencersOfferLinkRequest[]; price?: IUpdateInfluencersOfferPriceRequest },
) {
  const key = influencersOffersQueryKeys.matrix(filter);
  await client.cancelQueries({ queryKey: key });
  const previous = client.setQueryData<OffersMatrixCache>(key, (matrix) => {
    if (!matrix || !edit) return matrix;
    const patched = edit.links ? applySavedLinks(matrix, edit.links) : matrix;
    const price = edit.price;
    return price ? {
      ...patched,
      offerHeaders: patched.offerHeaders.map((offer) =>
        offer.offerId === price.offerId ? { ...offer, offerPrice: price.value } : offer),
    } : patched;
  });

  const syncKey = [...key, "sync"] as const;
  try {
    const current = await client.fetchQuery({
      queryKey: syncKey,
      queryFn: ({ signal }) => previous && edit
        ? readEditedOffers(filter, previous, edit.offerIds, signal)
        : readMatrixWindow(filter, previous, signal),
      staleTime: 0,
      gcTime: 0,
    });
    client.setQueryData(key, current);
  } catch {
    client.setQueryData<OffersMatrixCache>(key, (matrix) =>
      matrix ? { ...matrix, needsRefresh: true } : matrix);
  } finally {
    await client.invalidateQueries({
      queryKey: influencerClientOffersQueryKeys.list(filter),
      exact: true,
      refetchType: "active",
    });
  }
}
