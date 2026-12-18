import { useEffect, useMemo, useState } from "react";
import { isCancelledError, useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { getInfluencersOffersMatrixApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import {
  influencersOffersQueryKeys,
  offersQueryGcTime,
  offersQueryStaleTime,
} from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import type { IGetOffersClientsParams } from "@/entities/influencers-offers/model/influencers-offers.types.ts";
import {
  MATRIX_PAGE_SIZE,
  mergeMatrixPage,
  readMatrixWindow,
  type MatrixDirection,
  type OffersMatrixCache,
} from "@/entities/influencers-offers/model/offers-matrix-cache.ts";

export function useInfluencersOffersQuery({ socialMedia, genre }: IGetOffersClientsParams, enabled: boolean) {
  const client = useQueryClient();
  const filter = useMemo(() => ({ socialMedia, genre }), [socialMedia, genre]);
  const key = useMemo(() => influencersOffersQueryKeys.matrix(filter), [filter]);
  const pagesKey = useMemo(() => influencersOffersQueryKeys.pages(filter), [filter]);
  const filterKey = `${socialMedia}:${genre}`;
  const [errors, setErrors] = useState<Record<string, Partial<Record<MatrixDirection, string>>>>({});
  const pendingPages = useIsFetching({ queryKey: pagesKey });

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => readMatrixWindow(filter, client.getQueryData(key), signal),
    enabled,
    staleTime: offersQueryStaleTime,
    gcTime: offersQueryGcTime,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const failedCursors = errors[filterKey];
  const pageErrors = {
    accounts: Boolean(failedCursors?.accounts && failedCursors.accounts === query.data?.accountsNextCursor),
    offers: Boolean(failedCursors?.offers && failedCursors.offers === query.data?.offersNextCursor),
  };

  useEffect(() => {
    if (!enabled) return;

    return () => {
      void client.cancelQueries({ queryKey: key, exact: true });
      void client.cancelQueries({ queryKey: pagesKey });
    };
  }, [client, enabled, key, pagesKey]);

  const loadPage = async (direction: MatrixDirection, retry = false) => {
    const matrix = client.getQueryData<OffersMatrixCache>(key);
    const cursor = direction === "offers" ? matrix?.offersNextCursor : matrix?.accountsNextCursor;
    const directionKey = [...pagesKey, direction];
    if (!enabled || !cursor || matrix?.needsRefresh || (pageErrors[direction] && !retry)
      || client.isFetching({ queryKey: key, exact: true })
      || client.isFetching({ queryKey: directionKey })) return;

    const setPageError = (failed: boolean) => {
      setErrors((previous) => ({
        ...previous,
        [filterKey]: { ...previous[filterKey], [direction]: failed ? cursor : undefined },
      }));
    };

    setPageError(false);

    try {
      const page = await client.fetchQuery({
        queryKey: [...directionKey, cursor],
        queryFn: ({ signal }) => getInfluencersOffersMatrixApi({
          ...filter,
          offersTake: MATRIX_PAGE_SIZE,
          accountsTake: MATRIX_PAGE_SIZE,
          ...(direction === "offers" ? { offersCursor: cursor } : { accountsCursor: cursor }),
        }, signal),
        staleTime: 0,
        gcTime: 0,
      });
      client.setQueryData<OffersMatrixCache>(key, (current) => {
        if (!current) return current;
        const nextCursor = direction === "offers" ? current.offersNextCursor : current.accountsNextCursor;
        return nextCursor === cursor ? mergeMatrixPage(current, page, direction) : current;
      });
    } catch (error) {
      if (!isCancelledError(error)) setPageError(true);
    }
  };

  return { ...query, matrix: query.data, pendingPages, pageErrors, loadPage };
}
