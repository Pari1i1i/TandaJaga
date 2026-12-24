import type {
  ShareLinkStatus,
  ShareMetaResponse,
  UnlockShareRequest,
  UnlockShareResponse,
} from "../types/shares";
import { ApiError } from "./api";

export class ShareUnlockError extends ApiError {
  linkStatus?: ShareLinkStatus;
  remainingAttempts?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    linkStatus?: ShareLinkStatus,
    remainingAttempts?: number,
  ) {
    super(status, code, message);
    this.name = "ShareUnlockError";
    this.linkStatus = linkStatus;
    this.remainingAttempts = remainingAttempts;
  }
}

interface ShareErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    status?: ShareLinkStatus;
    remaining_attempts?: number;
  };
}

export async function getShareMeta(token: string): Promise<ShareMetaResponse> {
  const response = await fetch(
    `/api/v1/public/shares/${encodeURIComponent(token)}/meta`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    },
  );

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message = "Gagal memeriksa tautan dokumen.";
    try {
      const payload = (await response.json()) as ShareErrorEnvelope;
      if (payload?.error?.code) code = payload.error.code;
      if (payload?.error?.message) message = payload.error.message;
    } catch {
      // Ignore non-JSON body
    }
    throw new ApiError(response.status, code, message);
  }

  return (await response.json()) as ShareMetaResponse;
}

export async function unlockShare(
  token: string,
  req: UnlockShareRequest,
): Promise<UnlockShareResponse> {
  const response = await fetch(
    `/api/v1/public/shares/${encodeURIComponent(token)}/unlock`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(req),
    },
  );

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message = "Gagal membuka dokumen.";
    let linkStatus: ShareLinkStatus | undefined;
    let remainingAttempts: number | undefined;
    try {
      const payload = (await response.json()) as ShareErrorEnvelope;
      if (payload?.error?.code) code = payload.error.code;
      if (payload?.error?.message) message = payload.error.message;
      if (payload?.error?.status) linkStatus = payload.error.status;
      if (typeof payload?.error?.remaining_attempts === "number") {
        remainingAttempts = payload.error.remaining_attempts;
      }
    } catch {
      // Ignore non-JSON body
    }
    throw new ShareUnlockError(
      response.status,
      code,
      message,
      linkStatus,
      remainingAttempts,
    );
  }

  return (await response.json()) as UnlockShareResponse;
}

