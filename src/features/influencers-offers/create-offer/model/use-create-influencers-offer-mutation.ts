import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createInfluencersOfferApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import { influencersOfferWriteKey } from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import { syncOffersCategory } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";

export const useCreateInfluencersOfferMutation = () => {
  const client = useQueryClient();

  return useMutation({
    mutationKey: influencersOfferWriteKey,
    mutationFn: createInfluencersOfferApi,
    onSuccess: (_, { socialMedia, genre }) => syncOffersCategory(client, { socialMedia, genre }),
  });
};
