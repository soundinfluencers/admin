import { isAxiosError } from "axios";
import type { ApiRequestConfig } from "@/app/api/types.ts";
import { $api } from "@/app/api/http.ts";
import type {
  ICreateInfluencersOfferRequest,
  IDeleteInfluencersOfferRequest,
  IGetInfluencersOffersMatrixParams,
  IGetOffersClientsParams,
  IGetOffersClientsResponse,
  IInfluencersOfferLinkRequest,
  IInfluencersOfferMutationResponse,
  IInfluencersOffersMatrixResponse,
  IPublishInfluencersOffersRequest,
  IUpdateInfluencersOfferPriceRequest,
} from "@/entities/influencers-offers/model/influencers-offers.types.ts";
import type { TOfferSocialMedia } from "@/features/influencers-offers/offers-filter-by-platform";

const quietRequest: ApiRequestConfig = { silentError: true };

export const getInfluencersOffersMatrixApi = async (
  params: IGetInfluencersOffersMatrixParams,
  signal?: AbortSignal,
) => {
  const { data } = await $api.get<IInfluencersOffersMatrixResponse>("/admin/offers/matrix-view", {
    params,
    signal,
    ...quietRequest,
  });

  return data.data;
};

export const createInfluencersOfferApi = async (dto: ICreateInfluencersOfferRequest) => {
  const { data } = await $api.post<IInfluencersOfferMutationResponse>(
    "/admin/offers",
    dto,
  );

  return data;
};

export const updateInfluencersOfferLinkApi = async ({
  offerId,
  influencerId,
  accountId,
  connected,
}: IInfluencersOfferLinkRequest) => {
  const { data } = await $api.patch<IInfluencersOfferMutationResponse>(
    `/admin/offers/${offerId}/links/${influencerId}/${accountId}/${connected}`,
    undefined,
    quietRequest,
  );

  return data;
};

export const publishInfluencersOfferApi = async ({
  socialMedia,
  genre,
}: IPublishInfluencersOffersRequest) => {
  const { data } = await $api.patch<IInfluencersOfferMutationResponse>(
    `/admin/offers/change-published-status/${socialMedia}/${genre}`,
  );

  return data;
};

export const exportInfluencersOffersXlsxApi = async (
  socialMedia: TOfferSocialMedia,
) => {
  try {
    const { data } = await $api.get<Blob>(`/admin/offers/${socialMedia}/xlsx`, {
      responseType: "blob",
      ...quietRequest,
    });
    return data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await error.response.data.text());
      } catch {
        // Keep the HTTP status fallback for unreadable or non-JSON bodies.
      }
    }
    throw error;
  }
};

export const updateInfluencersOfferPriceApi = async ({
  offerId,
  field,
  value,
}: IUpdateInfluencersOfferPriceRequest) => {
  const { data } = await $api.patch<IInfluencersOfferMutationResponse>(
    `/admin/offers/${offerId}`,
    {
      field,
      value,
    },
  );

  return data;
};

export const deleteInfluencersOfferApi = async ({
  offerId,
}: IDeleteInfluencersOfferRequest) => {
  const { data } = await $api.delete<IInfluencersOfferMutationResponse>(
    `/admin/offers/${offerId}`,
  );

  return data;
};

export const getClientsOffersApi = async (
  params: IGetOffersClientsParams,
  signal?: AbortSignal,
) => {
  const { data } = await $api.get<IGetOffersClientsResponse>("/admin/offers/client-view", {
    params,
    signal,
  });

  return data.data;
}
