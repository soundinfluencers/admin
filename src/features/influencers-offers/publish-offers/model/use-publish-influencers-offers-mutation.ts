import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { publishInfluencersOfferApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import { influencersOfferWriteKey } from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import { syncOffersCategory } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";

export const usePublishInfluencersOffersMutation = () => {
  const client = useQueryClient();

  return useMutation({
    mutationKey: influencersOfferWriteKey,
    mutationFn: publishInfluencersOfferApi,
    onSuccess: async (_, filter) => {
      await syncOffersCategory(client, filter);
      toast.success("Offers published successfully");
    },
  });
};
