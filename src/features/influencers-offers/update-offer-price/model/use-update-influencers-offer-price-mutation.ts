import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateInfluencersOfferPriceApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import { influencersOfferWriteKey } from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import { syncOffersCategory } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";
import type {
  IGetOffersClientsParams, IUpdateInfluencersOfferPriceRequest,
} from "@/entities/influencers-offers/model/influencers-offers.types.ts";

export const useUpdateInfluencersOfferPriceMutation = () => {
  const client = useQueryClient();

  return useMutation({
    mutationKey: influencersOfferWriteKey,
    mutationFn: ({ price }: { filter: IGetOffersClientsParams; price: IUpdateInfluencersOfferPriceRequest }) =>
      updateInfluencersOfferPriceApi(price),
    onSuccess: (_, { filter, price }) =>
      syncOffersCategory(client, filter, { offerIds: [price.offerId], price }),
  });
};
