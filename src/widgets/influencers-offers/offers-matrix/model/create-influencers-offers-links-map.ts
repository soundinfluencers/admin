import { getOfferAccountLinkKey } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";
import type { IOfferLink } from "@/entities/influencers-offers/model/influencers-offers.types.ts";

export const createInfluencersOffersLinksMap = (links: IOfferLink[]) => {
  const map = new Map<string, IOfferLink>();

  for (const link of links) {
    map.set(getOfferAccountLinkKey(link), link);
  }

  return map;
};
