import { useMutation, useQueryClient } from "@tanstack/react-query";
import { normalizeApiError } from "@/app/api/errors/normalize.ts";
import { updateInfluencersOfferLinkApi } from "@/entities/influencers-offers/api/influencers-offers.api.ts";
import { influencersOfferWriteKey } from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import { syncOffersCategory } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";
import type {
  IGetOffersClientsParams, IInfluencersOfferLinkRequest,
} from "@/entities/influencers-offers/model/influencers-offers.types.ts";

export interface OfferLinkChange extends IInfluencersOfferLinkRequest {
  offerKey: string;
  offerTitle: string;
  username: string;
}

export interface OfferLinkResult {
  change: OfferLinkChange;
  error?: string;
}

export async function saveOfferLinks(changes: OfferLinkChange[]): Promise<OfferLinkResult[]> {
  const results: OfferLinkResult[] = [];
  for (const change of changes) {
    try {
      await updateInfluencersOfferLinkApi(change);
      results.push({ change });
    } catch (error) {
      results.push({ change, error: normalizeApiError(error).message });
    }
  }
  return results;
}

export const useUpdateInfluencersOfferLinksMutation = () => {
  const client = useQueryClient();

  return useMutation({
    mutationKey: influencersOfferWriteKey,
    mutationFn: ({ changes }: { filter: IGetOffersClientsParams; changes: OfferLinkChange[] }) =>
      saveOfferLinks(changes),
    onSuccess: (results, { filter }) => syncOffersCategory(client, filter, {
      offerIds: results.map(({ change }) => change.offerId),
      links: results.filter(({ error }) => !error).map(({ change }) => change),
    }),
  });
};
