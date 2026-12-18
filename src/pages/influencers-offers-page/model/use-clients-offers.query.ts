import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getClientsOffersApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import type { IGetOffersClientsParams } from "@/entities/influencers-offers/model/influencers-offers.types.ts";
import {
  influencerClientOffersQueryKeys,
  offersQueryGcTime,
  offersQueryStaleTime,
} from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";

export function useClientsOffersQuery(params: IGetOffersClientsParams, enabled: boolean) {
  const client = useQueryClient();
  const { socialMedia, genre } = params;
  const key = useMemo(() => influencerClientOffersQueryKeys.list({ socialMedia, genre }), [socialMedia, genre]);

  useEffect(() => {
    if (enabled) return () => { void client.cancelQueries({ queryKey: key, exact: true }); };
  }, [client, enabled, key]);

  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getClientsOffersApi({ socialMedia, genre }, signal),
    enabled,
    staleTime: offersQueryStaleTime,
    gcTime: offersQueryGcTime,
  });
}
