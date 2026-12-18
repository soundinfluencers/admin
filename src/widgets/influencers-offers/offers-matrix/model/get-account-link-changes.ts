import type {
  IInfluencersOfferLinkRequest,
  IOfferAccountRow,
} from "@/entities/influencers-offers/model/influencers-offers.types.ts";

export function getAccountLinkChanges(
  account: IOfferAccountRow,
  activeOfferIds: string[],
  linkedOfferIds: string[],
): IInfluencersOfferLinkRequest[] {
  const linked = new Set(linkedOfferIds);
  const missing = activeOfferIds.filter((id) => !linked.has(id));
  const connected = account.isEligible !== false && missing.length > 0;
  const targets = connected ? missing : linkedOfferIds;
  return targets.map((offerId) => ({
    offerId,
    influencerId: account.influencerId,
    accountId: account.accountId,
    connected,
  }));
}
