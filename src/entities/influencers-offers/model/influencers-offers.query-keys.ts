import type { IGetOffersClientsParams } from "./influencers-offers.types";

export const influencersOffersQueryKeys = {
  matrix: ({ socialMedia, genre }: IGetOffersClientsParams) =>
    ["influencer-offers", "matrix", socialMedia, genre] as const,

  pages: (filter: IGetOffersClientsParams) =>
    [...influencersOffersQueryKeys.matrix(filter), "page"] as const,
};

export const influencerClientOffersQueryKeys = {
  list: ({ socialMedia, genre }: IGetOffersClientsParams) =>
    ["influencer-clients-offers", "list", socialMedia, genre] as const,
};

export const influencersOfferWriteKey = ["influencer-offers", "write"] as const;
export const offersQueryStaleTime = 60_000;
export const offersQueryGcTime = 10 * 60_000;
