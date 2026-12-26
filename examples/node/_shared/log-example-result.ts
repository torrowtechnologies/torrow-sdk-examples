const MAX_DEPTH = 2;

/** Короткое описание ответа API в примерах (без полных DTO в консоль). */
export function summarizeExampleResult(value: unknown, depth = 0): Record<string, unknown> {
  if (value === null || value === undefined) {
    return { value };
  }
  if (typeof value !== "object") {
    return { scalar: String(value).slice(0, 120) };
  }

  if (Array.isArray(value)) {
    if (depth >= MAX_DEPTH) {
      return { arrayLength: value.length };
    }
    const v = value as unknown[];
    if (v.length === 0) {
      return { arrayLength: 0 };
    }
    const first = v[0];
    if (first && typeof first === "object" && "deviceId" in first) {
      return {
        arrayLength: v.length,
        sampleDeviceIds: v.slice(0, 5).map((d) => {
          const id = (d as { deviceId?: string | null }).deviceId;

          return id ? `${id.slice(0, 8)}…` : "?";
        }),
      };
    }
    if (first && typeof first === "object" && "count" in first && "name" in first) {
      return {
        arrayLength: v.length,
        rows: v.slice(0, 12).map((r) => ({
          name: (r as { name?: string | null }).name ?? null,
          count: (r as { count?: number | null }).count ?? null,
        })),
      };
    }
    if (first && typeof first === "object" && "productId" in first && "amount" in first) {
      return {
        arrayLength: v.length,
        sampleBalances: v.slice(0, 6).map((b) => ({
          productId: (b as { productId?: number }).productId ?? null,
          amount: (b as { amount?: number | null }).amount ?? null,
        })),
      };
    }
    if (first && typeof first === "object" && "id" in first) {
      return {
        arrayLength: v.length,
        sampleIds: v.slice(0, 5).map((x) => {
          const id = (x as { id?: string | null }).id;

          return id ? `${id.slice(0, 8)}…` : "?";
        }),
      };
    }

    return {
      arrayLength: v.length,
      sample: v.slice(0, 2).map((x) => summarizeExampleResult(x, depth + 1)),
    };
  }

  const v = value as Record<string, unknown>;

  if (typeof v.deleteCount === "number") {
    return { deleteCount: v.deleteCount };
  }

  if ("reportLink" in v) {
    const link = v.reportLink;

    return {
      reportLinkChars: typeof link === "string" ? link.length : 0,
      reportLinkPrefix: typeof link === "string" ? `${link.slice(0, 40)}…` : null,
      expirationTime: v.expirationTime ?? null,
    };
  }

  if ("deviceId" in v && "settings" in v) {
    const did = v.deviceId;
    const s = v.settings;

    return {
      deviceIdPrefix: typeof did === "string" && did ? `${did.slice(0, 8)}…` : null,
      settingsType: s === null ? "null" : Array.isArray(s) ? "array" : typeof s,
      settingsKeys: s && typeof s === "object" && !Array.isArray(s) ? Object.keys(s as object).slice(0, 8) : null,
    };
  }

  const topKeys = Object.keys(v);
  if ("settings" in v && topKeys.length === 1 && topKeys[0] === "settings") {
    const s = v.settings;

    return {
      settingsType: s === null ? "null" : Array.isArray(s) ? "array" : typeof s,
      settingsKeys: s && typeof s === "object" && !Array.isArray(s) ? Object.keys(s as object).slice(0, 8) : null,
    };
  }

  if ("includeResp" in v || "excludeResp" in v) {
    const ir = v.includeResp as { success?: boolean; linkMetaList?: unknown[] } | undefined;
    const er = v.excludeResp as { success?: boolean; linkMetaList?: unknown[] } | undefined;

    return {
      includeSuccess: ir?.success ?? null,
      includeLinkMetaCount: Array.isArray(ir?.linkMetaList) ? ir.linkMetaList.length : 0,
      excludeSuccess: er?.success ?? null,
      excludeLinkMetaCount: Array.isArray(er?.linkMetaList) ? er.linkMetaList.length : 0,
    };
  }

  if (Array.isArray(v.participationList)) {
    const failed = v.failedToParticipate;

    return {
      participationCount: v.participationList.length,
      failedToParticipateCount: Array.isArray(failed) ? failed.length : 0,
    };
  }

  if (Array.isArray(v.createdViewInfoList)) {
    const list = v.createdViewInfoList as { torrowError?: unknown }[];

    return {
      createdViewInfoCount: list.length,
      withErrors: list.filter((x) => x.torrowError).length,
    };
  }
  if (Array.isArray(v.updatedViewInfoList)) {
    const list = v.updatedViewInfoList as { torrowError?: unknown }[];

    return {
      updatedViewInfoCount: list.length,
      withErrors: list.filter((x) => x.torrowError).length,
    };
  }

  if (v.workloadInfoList !== undefined || v.serviceStructureList !== undefined) {
    const wl = v.workloadInfoList;
    const ssl = v.serviceStructureList;

    return {
      workloadInfoCount: Array.isArray(wl) ? wl.length : 0,
      serviceStructureCount: Array.isArray(ssl) ? ssl.length : 0,
    };
  }

  if (v.orderCase && typeof v.orderCase === "object") {
    const oc = v.orderCase as { id?: string | null; name?: string | null; caseState?: string | null };
    const row: Record<string, unknown> = {
      orderCaseIdPrefix: oc.id ? `${oc.id.slice(0, 8)}…` : null,
      orderCaseName: oc.name?.slice(0, 40) ?? null,
      caseState: oc.caseState ?? null,
    };
    if ("unablePickOrderReason" in v) {
      row.unablePickOrderReason = v.unablePickOrderReason ?? null;
    }

    return row;
  }

  if ("participantState" in v || "profileId" in v) {
    const pid = v.profileId;

    return {
      participantState: v.participantState ?? null,
      profileIdPrefix: typeof pid === "string" && pid ? `${pid.slice(0, 8)}…` : null,
      participantType: v.participantType ?? null,
    };
  }

  const id = v.id;
  const name = v.name ?? v.uniqueName;
  if (typeof id === "string" || typeof name === "string") {
    const row: Record<string, unknown> = {
      idPrefix: typeof id === "string" && id ? `${id.slice(0, 8)}…` : null,
      name: typeof name === "string" ? name.slice(0, 48) : null,
    };
    if (typeof v.caseState === "string") {
      row.caseState = v.caseState;
    }
    if (typeof v.noteType === "string") {
      row.noteType = v.noteType;
    }
    if (typeof v.consumerSecurityToken === "string" && v.consumerSecurityToken) {
      row.consumerSecurityTokenPrefix = `${v.consumerSecurityToken.slice(0, 6)}…`;
    }

    return row;
  }

  const keys = Object.keys(v);

  return {
    keyCount: keys.length,
    keys: keys.slice(0, 14),
  };
}

/** Presigned PUT URL / file info в примерах notes. */
export function summarizePutUrl(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    return summarizeExampleResult(value);
  }
  const v = value as Record<string, unknown>;
  const url = v.url;

  return {
    urlChars: typeof url === "string" ? url.length : 0,
    urlPrefix: typeof url === "string" ? `${url.slice(0, 40)}…` : null,
    hasUrlExpiration: Boolean(v.urlExpiration),
  };
}

export function summarizeDomainView(view: unknown): Record<string, unknown> {
  if (!view || typeof view !== "object") {
    return summarizeExampleResult(view);
  }
  const v = view as Record<string, unknown>;
  const masterItemId = v.masterItemId;
  const itemObject = v.itemObject as { id?: string | null } | undefined;
  const childId = typeof masterItemId === "string" ? masterItemId : itemObject?.id;

  return {
    name: typeof v.name === "string" ? v.name.slice(0, 48) : null,
    childIdPrefix: childId ? `${String(childId).slice(0, 8)}…` : null,
    noteType: typeof v.noteType === "string" ? v.noteType : null,
  };
}

export function summarizeBehaviorSettings(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    return { value: String(value) };
  }
  const keys = Object.keys(value as object);

  return { keyCount: keys.length, keys: keys.slice(0, 16) };
}

/** Сжатый `failedToParticipate[]` — имя/код ошибки без полного `TorrowErrorClient`. */
export function summarizeFailedToParticipate(failed: unknown): unknown[] {
  if (!Array.isArray(failed)) {
    return [];
  }

  return failed.map((f) => {
    const row = f as {
      profile?: string | null;
      torrowErrorClient?: { name?: string | null; message?: string | null; code?: number | null } | null;
    };
    const err = row.torrowErrorClient;

    return {
      profileIdPrefix: row.profile ? `${row.profile.slice(0, 8)}…` : null,
      errorName: err?.name ?? null,
      errorCode: err?.code ?? null,
      errorMessage: typeof err?.message === "string" ? err.message.slice(0, 160) : null,
    };
  });
}

/** Сжатый лог для примеров `*Access` / participation — без полного `Participation` / `ParticipationResp`. */
export function logParticipationOutcome(action: string, result: unknown): void {
  if (result && typeof result === "object" && "participationList" in result) {
    const r = result as { participationList?: unknown[]; failedToParticipate?: unknown[] };
    const failed = summarizeFailedToParticipate(r.failedToParticipate);
    console.log(
      JSON.stringify({
        action,
        participationCount: r.participationList?.length ?? 0,
        failedCount: failed.length,
        ...(failed.length > 0 ? { failed } : {}),
      }),
    );

    return;
  }
  const p = result as { participantState?: string | null; profileId?: string | null };
  console.log(
    JSON.stringify({
      action,
      participantState: p.participantState ?? null,
      profileIdPrefix: p.profileId ? `${p.profileId.slice(0, 8)}…` : null,
    }),
  );
}

/** Короткие префиксы дочерних id для логов списков views (mind map / user views). */
export function sampleViewChildIdPrefixes(
  views: { masterItemId?: string | null; itemObject?: { id?: string | null } | null }[],
  take = 5,
): string[] {
  return views.slice(0, take).map((v) => {
    const id = v.masterItemId ?? v.itemObject?.id;

    return id ? `${id.slice(0, 8)}…` : "?";
  });
}
