import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteInfluencersOfferApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import { influencersOfferWriteKey } from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import { syncOffersCategory } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";
import type { IGetOffersClientsParams } from "@/entities/influencers-offers/model/influencers-offers.types.ts";

export const useDeleteInfluencersOfferMutation = () => {
  const client = useQueryClient();

  return useMutation({
    mutationKey: influencersOfferWriteKey,
    mutationFn: ({ offerId }: { filter: IGetOffersClientsParams; offerId: string }) =>
      deleteInfluencersOfferApi({ offerId }),
    onSuccess: (_, { filter }) => syncOffersCategory(client, filter),
  });
};
