import { useState } from "react";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { PageBreadcrumbs } from "@/shared/ui/page-breadcrumbs";
import { PageTitle } from "@/widgets/page-title";
import { Button } from "@/shared/ui";
import type {
  IGetOffersClientsParams, IInfluencersOfferLinkRequest, IOfferHeader, IUpdateInfluencersOfferPriceRequest,
} from "@/entities/influencers-offers/model/influencers-offers.types.ts";
import { influencersOfferWriteKey } from "@/entities/influencers-offers/model/influencers-offers.query-keys.ts";
import { getOfferAccountRowKey, getOfferSelectionKey } from "@/entities/influencers-offers/model/offers-matrix-cache.ts";
import { OffersMatrixActions } from "@/widgets/influencers-offers/offers-matrix-actions";
import {
  EMPTY_INFLUENCERS_OFFERS_MATRIX,
  useInfluencersOffersPageState,
} from "@/pages/influencers-offers-page/model/use-influencers-offers-page-state.ts";
import { useInfluencersOffersQuery } from "@/pages/influencers-offers-page/model/use-influencers-offers.query.ts";
import { useClientsOffersQuery } from "@/pages/influencers-offers-page/model/use-clients-offers.query.ts";
import { OffersMatrix } from "@/widgets/influencers-offers/offers-matrix";
import { OfferCarousel } from "@/widgets/influencers-offers";
import { OffersFilterByPlatform } from "@/features/influencers-offers/offers-filter-by-platform";
import { OffersFilterByGenres } from "@/features/influencers-offers/offers-filter-by-genres";
import { CreateOfferModal } from "@/features/influencers-offers/create-offer";
import { useUpdateInfluencersOfferLinksMutation } from "@/features/influencers-offers/update-offer-links";
import type {
  OfferLinkChange, OfferLinkResult,
} from "@/features/influencers-offers/update-offer-links/model/use-update-influencers-offer-links-mutation.ts";
import { usePublishInfluencersOffersMutation } from "@/features/influencers-offers/publish-offers";
import { useUpdateInfluencersOfferPriceMutation } from "@/features/influencers-offers/update-offer-price";
import {
  DeleteOfferConfirmationModal,
  useDeleteInfluencersOfferMutation,
} from "@/features/influencers-offers/delete-offer";

import s from "./influencers-offers-page.module.scss";

type SelectedOffer = Pick<IOfferHeader, "offerId" | "title"> & { filter: IGetOffersClientsParams };

const changeKey = (change: OfferLinkChange) => `${change.offerKey}:${getOfferAccountRowKey(change)}`;

export const InfluencersOffersPage = () => {
  const [createIn, setCreateIn] = useState<IGetOffersClientsParams | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<SelectedOffer | null>(null);
  const [inactiveOffers, setInactiveOffers] = useState<Record<string, string[]>>({});
  const [linkResults, setLinkResults] = useState<Record<string, OfferLinkResult[]>>({});

  const client = useQueryClient();
  const pendingWrites = useIsMutating({ mutationKey: influencersOfferWriteKey });
  const updateLinks = useUpdateInfluencersOfferLinksMutation();
  const publish = usePublishInfluencersOffersMutation();
  const updatePrice = useUpdateInfluencersOfferPriceMutation();
  const deleteOffer = useDeleteInfluencersOfferMutation();

  const {
    platform,
    genre,
    genreOptions,
    mode,
    handlePlatformChange,
    handleGenreChange,
    handleModeChange,
  } = useInfluencersOffersPageState();

  const filter = { socialMedia: platform, genre };
  const filterKey = `${platform}:${genre}`;
  const showMatrix = mode === "offers";
  const matrixQuery = useInfluencersOffersQuery(filter, showMatrix);
  const clientsQuery = useClientsOffersQuery(filter, !showMatrix);
  const matrix = matrixQuery.matrix ?? EMPTY_INFLUENCERS_OFFERS_MATRIX;
  const inactive = new Set(inactiveOffers[filterKey]);
  const activeOfferIds = matrix.offerHeaders
    .filter((offer) => !inactive.has(getOfferSelectionKey(offer)))
    .map((offer) => offer.offerId);

  const needsRefresh = matrixQuery.matrix?.needsRefresh;
  const writesDisabled = !matrixQuery.matrix || matrixQuery.isFetching || Boolean(needsRefresh)
    || matrixQuery.pendingPages > 0 || pendingWrites > 0;
  const canWrite = () => !writesDisabled && !client.isMutating({ mutationKey: influencersOfferWriteKey });

  const handleToggleOfferActive = (offerId: string, active: boolean) => {
    const offer = matrix.offerHeaders.find((header) => header.offerId === offerId);
    if (!offer) return;
    const selectionKey = getOfferSelectionKey(offer);

    setInactiveOffers((previous) => {
      const next = new Set(previous[filterKey]);
      if (active) next.delete(selectionKey);
      else next.add(selectionKey);
      return { ...previous, [filterKey]: [...next] };
    });
  };

  const saveLinks = async (changes: OfferLinkChange[]) => {
    if (!changes.length || !canWrite()) return;
    const results = await updateLinks.mutateAsync({ filter, changes });
    const attempted = new Set(changes.map(changeKey));

    setLinkResults((previous) => ({
      ...previous,
      [filterKey]: [
        ...(previous[filterKey] ?? []).filter(({ change, error }) =>
          error && !attempted.has(changeKey(change))),
        ...results,
      ],
    }));
  };

  const handleUpdateLinks = async (requests: IInfluencersOfferLinkRequest[], username: string) => {
    const headers = new Map(matrix.offerHeaders.map((offer) => [offer.offerId, offer]));
    await saveLinks(requests.flatMap((request) => {
      const offer = headers.get(request.offerId);
      return offer ? [{
        ...request, offerKey: getOfferSelectionKey(offer), offerTitle: offer.title, username,
      }] : [];
    }));
  };

  const latestResults = linkResults[filterKey] ?? [];
  const headersByKey = new Map(matrix.offerHeaders.map((offer) => [getOfferSelectionKey(offer), offer]));
  const unavailableAccounts = new Set(matrix.accountRows
    .filter((account) => account.isEligible === false)
    .map(getOfferAccountRowKey));
  const retryable = latestResults.flatMap(({ change, error }) => {
    const offer = headersByKey.get(change.offerKey);
    if (!error || !offer || (change.connected && unavailableAccounts.has(getOfferAccountRowKey(change)))) return [];
    return [{ ...change, offerId: offer.offerId, offerTitle: offer.title }];
  });

  const handleUpdatePrice = (price: IUpdateInfluencersOfferPriceRequest) => {
    if (canWrite()) updatePrice.mutate({ filter, price });
  };

  const handleDelete = async () => {
    if (!selectedOffer || !canWrite()) return;

    try {
      await deleteOffer.mutateAsync({ filter: selectedOffer.filter, offerId: selectedOffer.offerId });
      toast.success("Offer deleted successfully.");
      setSelectedOffer(null);
    } catch {
      // The API interceptor displays the request error.
    }
  };

  const handlePublish = () => {
    if (showMatrix && matrix.offerHeaders.length > 0 && canWrite()) publish.mutate(filter);
  };

  return (
    <div className={s.offersPage}>
      <PageBreadcrumbs
        items={[
          { label: "Dashboard", to: "/dashboard" },
          { label: "Influencers offers" },
        ]}
      />

      <div className={s.wrapper}>
        <div className={s.header}>
          <PageTitle title="Influencers offers" />

          <div className={s.toolbar}>
            <OffersFilterByPlatform value={platform} onFilterChange={handlePlatformChange} />
            <OffersFilterByGenres value={genre} options={genreOptions} onFilterChange={handleGenreChange} />
          </div>
        </div>

        <div className={s.tableWrapper}>
          <OffersMatrixActions
            mode={mode}
            platform={platform}
            onToggleOffersView={handleModeChange}
            isDisabled={false}
            onPublishOffers={handlePublish}
            isPublishDisabled={!showMatrix || writesDisabled || !matrix.offerHeaders.length}
          />

          {showMatrix ? (
            <>
              {latestResults.length > 0 && (
                <div className={s.feedback}>
                  <details>
                    <summary>
                      <span role="status">
                        {latestResults.filter(({ error }) => !error).length} saved · {latestResults.filter(({ error }) => error).length} failed
                      </span>
                    </summary>
                    <ul>
                      {latestResults.map(({ change, error }) => (
                        <li key={changeKey(change)}>
                          {change.offerTitle} · {change.username} · {error ?? "Saved"}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {retryable.length > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={writesDisabled}
                      onClick={() => void saveLinks(retryable)}
                    >
                      Retry failed changes
                    </Button>
                  )}
                </div>
              )}

              {(!matrixQuery.matrix && matrixQuery.isError) || needsRefresh || matrixQuery.isRefetchError ? (
                <div className={s.feedback} role="alert">
                  <span>{matrixQuery.matrix ? "Could not refresh offers." : "Could not load Influencers Offers."}</span>
                  <Button type="button" variant="secondary" disabled={matrixQuery.isFetching || pendingWrites > 0} onClick={() => void matrixQuery.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : null}

              {(["accounts", "offers"] as const).map((direction) => matrixQuery.pageErrors[direction] && (
                <div className={s.feedback} role="alert" key={direction}>
                  <span>Could not load more {direction}.</span>
                  <Button type="button" variant="secondary" disabled={writesDisabled} onClick={() => void matrixQuery.loadPage(direction, true)}>
                    Retry {direction}
                  </Button>
                </div>
              ))}

              {(matrixQuery.matrix || matrixQuery.isPending) && (
                <OffersMatrix
                  data={matrix}
                  isLoading={matrixQuery.isPending}
                  isFetching={matrixQuery.pendingPages > 0}
                  onLoadMoreAccounts={pendingWrites || matrixQuery.pageErrors.accounts
                    ? undefined : () => void matrixQuery.loadPage("accounts")}
                  onLoadMoreOffers={pendingWrites || matrixQuery.pageErrors.offers
                    ? undefined : () => void matrixQuery.loadPage("offers")}
                  onAddOffer={writesDisabled ? undefined : () => setCreateIn(filter)}
                  activeOfferIds={activeOfferIds}
                  onToggleOfferActive={handleToggleOfferActive}
                  onUpdateAccountOfferLinks={writesDisabled && !updateLinks.isPending ? undefined : handleUpdateLinks}
                  isUpdatingAccountOfferLinks={updateLinks.isPending}
                  onUpdateOfferPrice={writesDisabled ? undefined : handleUpdatePrice}
                  updatingOfferPriceId={updatePrice.isPending ? updatePrice.variables?.price.offerId : undefined}
                  onDeleteOffer={writesDisabled ? undefined : (offer) => setSelectedOffer({ ...offer, filter })}
                  deletingOfferId={deleteOffer.isPending ? deleteOffer.variables?.offerId : undefined}
                />
              )}
            </>
          ) : (
            <OfferCarousel
              offers={clientsQuery.data ?? []}
              isLoading={clientsQuery.isPending}
              isError={clientsQuery.isError && !clientsQuery.data}
            />
          )}
        </div>
      </div>

      {createIn && <CreateOfferModal {...createIn} onClose={() => setCreateIn(null)} />}

      {selectedOffer && (
        <DeleteOfferConfirmationModal
          offerTitle={selectedOffer.title}
          isPending={deleteOffer.isPending}
          onCancel={() => setSelectedOffer(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
};
