// ==========================================================================
// ROCKHOUND STUDIO — COMMAND CENTER AUTO-REPORT SCHEDULER (PURE CLIENT HOOK)
// File: app/utils/command-center.auto-report-scheduler.jsx
//
// Reusable pure React timer, coalescing, and lifecycle coordinator for
// automatic read-only Command Center snapshot reporting (Bench V2
// `live_bench_state` and Theme Editor `theme_editor_readback`).
//
// STRICT ARCHITECTURAL BOUNDARIES:
// - ZERO fetch(), useFetcher(), useSubmit(), or direct HTTP calls.
// - ZERO network timeout, 409 revision reconciliation, or payload truncation.
// - ZERO report JSON serialization or server slot-clear (`selectionState: "none"`)
//   ownership.
// - Delegates 100% of transport execution to the surface's single authoritative
//   publisher via `invokePublish({ trigger: "auto", scopeKey,
//   candidateFingerprint, readinessKey, attemptId, signal })`.
//
// CALLER CONTRACT FOR `readinessKey`:
// - Supply a deterministic string representing genuine external prerequisite
//   epochs ONLY (for example: baseline revision/loadedAt, standardized
//   reference-choices `requestId`, completed AI Scan `requestId`, active theme
//   ID, or saved theme asset timestamp).
// - NEVER include transport `isSyncInFlight`, `isBusy` booleans, render
//   counters, `benchRevision`, or scheduler status fields inside `readinessKey`.
//   Keeping `readinessKey` free of transport busy oscillation guarantees that
//   a transient `{ status: "skipped" }` outcome will NOT self-loop when
//   `isBusy` returns `false`, yet WILL automatically recover once when a
//   genuine prerequisite transition changes `readinessKey` (or when
//   `candidateFingerprint` changes).
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";

export const DEFAULT_AUTO_REPORT_DEBOUNCE_MS = 900;
export const MIN_AUTO_REPORT_DEBOUNCE_MS = 100;
export const MAX_AUTO_REPORT_DEBOUNCE_MS = 30000;
export const MAX_RETAINED_SCOPE_MEMORY = 24;

const ALLOWED_OUTCOME_STATUSES = Object.freeze(
  new Set(["acknowledged", "failed", "skipped", "superseded"])
);

function normalizeNonEmptyString(val) {
  return typeof val === "string" && val.trim() !== "" ? val.trim() : null;
}

function clampDebounceMs(rawMs) {
  if (typeof rawMs !== "number" || !Number.isFinite(rawMs)) {
    return DEFAULT_AUTO_REPORT_DEBOUNCE_MS;
  }
  const rounded = Math.floor(rawMs);
  return Math.min(
    MAX_AUTO_REPORT_DEBOUNCE_MS,
    Math.max(MIN_AUTO_REPORT_DEBOUNCE_MS, rounded)
  );
}

function getOrCreateBoundedScopeRecord(scopeMap, scopeKey) {
  if (scopeMap.has(scopeKey)) {
    const existing = scopeMap.get(scopeKey);
    // Refresh LRU order on access
    scopeMap.delete(scopeKey);
    scopeMap.set(scopeKey, existing);
    return existing;
  }

  const created = {
    prevObservedExternalAck: undefined,
    lastKnownDeliveredFingerprint: null,
    failedCandidateFingerprint: null,
    skippedCandidateReadinessTuple: null,
    lastOutcomeStatus: null,
    lastErrorCode: null
  };
  scopeMap.set(scopeKey, created);

  while (scopeMap.size > MAX_RETAINED_SCOPE_MEMORY) {
    const oldestKey = scopeMap.keys().next().value;
    if (oldestKey === undefined) break;
    scopeMap.delete(oldestKey);
  }

  return created;
}

function buildSkipTuple(candidateFingerprint, readinessKey) {
  return `${candidateFingerprint}::${readinessKey}`;
}

/**
 * Validates and normalizes the raw resolution value returned by `invokePublish`.
 *
 * Rules:
 * - Returns `status: "acknowledged"` ONLY when `rawOutcome` is a plain object
 *   with `status === "acknowledged"` AND a non-empty `ackFingerprint` string
 *   that exactly matches `capturedCandidateFingerprint`.
 * - If `status === "acknowledged"` is claimed without an exact matching
 *   `ackFingerprint`, downgrades to `status: "failed"` (`mismatched_ack_fingerprint`)
 *   so a stale or malformed callback can never falsely mark newer content synced.
 * - Any unrecognized/missing outcome shape is classified as `status: "failed"`
 *   with `errorCode: "invalid_publish_outcome"` so broken callbacks never loop.
 */
export function normalizeAutoReportPublishOutcome(
  rawOutcome,
  capturedCandidateFingerprint
) {
  if (!rawOutcome || typeof rawOutcome !== "object" || Array.isArray(rawOutcome)) {
    return Object.freeze({
      status: "failed",
      ackFingerprint: null,
      errorCode: "invalid_publish_outcome"
    });
  }

  const rawStatus =
    typeof rawOutcome.status === "string" ? rawOutcome.status.trim() : "";
  const rawErrorCode =
    typeof rawOutcome.errorCode === "string" && rawOutcome.errorCode.trim() !== ""
      ? rawOutcome.errorCode.trim().slice(0, 96)
      : null;

  if (!ALLOWED_OUTCOME_STATUSES.has(rawStatus)) {
    return Object.freeze({
      status: "failed",
      ackFingerprint: null,
      errorCode: rawErrorCode || "invalid_publish_outcome"
    });
  }

  if (rawStatus === "acknowledged") {
    const rawAckFp =
      typeof rawOutcome.ackFingerprint === "string" &&
      rawOutcome.ackFingerprint !== ""
        ? rawOutcome.ackFingerprint
        : null;

    if (!rawAckFp || rawAckFp !== capturedCandidateFingerprint) {
      return Object.freeze({
        status: "failed",
        ackFingerprint: null,
        errorCode: rawErrorCode || "mismatched_ack_fingerprint"
      });
    }

    return Object.freeze({
      status: "acknowledged",
      ackFingerprint: rawAckFp,
      errorCode: null
    });
  }

  return Object.freeze({
    status: rawStatus,
    ackFingerprint: null,
    errorCode: rawErrorCode
  });
}

/**
 * Pure React timer/coalescing/lifecycle coordinator for automatic Sidekick
 * snapshot publishing.
 *
 * @param {object} options
 * @param {boolean} [options.enabled=true] Master enable flag.
 * @param {string|null} options.scopeKey Surface + entity scope identity.
 * @param {string|null} options.candidateFingerprint Exact content digest of current state.
 * @param {string|null} options.acknowledgedFingerprint Authoritative delivered digest from transport owner.
 * @param {boolean} options.isReady True when surface baseline/prerequisites are ready to publish.
 * @param {boolean} options.isBusy True when transport or exclusive surface mutation/load is busy.
 * @param {string} [options.readinessKey="default_ready"] Semantic prerequisite epoch (exclude busy/attempt counters).
 * @param {number} [options.debounceMs=900] Quiet-period debounce window in milliseconds (clamped 100..30000).
 * @param {Function} options.invokePublish Transport callback returning structured outcome Promise.
 */
export function useCommandCenterAutoReportScheduler({
  enabled = true,
  scopeKey,
  candidateFingerprint,
  acknowledgedFingerprint = null,
  isReady = false,
  isBusy = false,
  readinessKey = "default_ready",
  debounceMs = DEFAULT_AUTO_REPORT_DEBOUNCE_MS,
  invokePublish
} = {}) {
  const normalizedScopeKey = normalizeNonEmptyString(scopeKey);
  const normalizedCandidateFp =
    typeof candidateFingerprint === "string" && candidateFingerprint !== ""
      ? candidateFingerprint
      : null;
  const normalizedAckFp =
    typeof acknowledgedFingerprint === "string" && acknowledgedFingerprint !== ""
      ? acknowledgedFingerprint
      : null;
  const normalizedReadinessKey =
    normalizeNonEmptyString(readinessKey) || "default_ready";
  const effectiveDebounceMs = clampDebounceMs(debounceMs);
  const isEnabled = enabled === true;
  const isReadyFlag = isReady === true;
  const isBusyFlag = isBusy === true;

  // Stabilize callback & latest live inputs via refs so callback identity
  // changes never re-trigger timers or republish unchanged state.
  const invokePublishRef = useRef(invokePublish);
  invokePublishRef.current = invokePublish;

  const latestInputsRef = useRef({
    enabled: isEnabled,
    scopeKey: normalizedScopeKey,
    candidateFingerprint: normalizedCandidateFp,
    acknowledgedFingerprint: normalizedAckFp,
    isReady: isReadyFlag,
    isBusy: isBusyFlag,
    readinessKey: normalizedReadinessKey,
    debounceMs: effectiveDebounceMs
  });
  latestInputsRef.current = {
    enabled: isEnabled,
    scopeKey: normalizedScopeKey,
    candidateFingerprint: normalizedCandidateFp,
    acknowledgedFingerprint: normalizedAckFp,
    isReady: isReadyFlag,
    isBusy: isBusyFlag,
    readinessKey: normalizedReadinessKey,
    debounceMs: effectiveDebounceMs
  };

  // Monotonic lifecycle epoch incremented on unmount/remount cleanup (StrictMode
  // setup -> cleanup -> setup safe) and on scope/disable cancellation so stale
  // async completions can never mutate state or clear newer attempts.
  const lifecycleEpochRef = useRef(0);
  const attemptSeqRef = useRef(0);
  const scheduledTimerRef = useRef(null);
  const activeAttemptRef = useRef(null);
  const scopeMemoryMapRef = useRef(new Map());
  const prevActiveScopeKeyRef = useRef(normalizedScopeKey);
  const prevEnabledRef = useRef(isEnabled);

  const [schedulerTick, setSchedulerTick] = useState(0);
  const bumpSchedulerTick = useCallback(() => {
    setSchedulerTick((v) => v + 1);
  }, []);

  const clearScheduledTimerOnly = useCallback(() => {
    const existingTimer = scheduledTimerRef.current;
    if (!existingTimer) {
      return false;
    }
    clearTimeout(existingTimer.timerId);
    scheduledTimerRef.current = null;
    return true;
  }, []);

  const cancelInFlightAttemptForInvalidation = useCallback(() => {
    const inFlight = activeAttemptRef.current;
    if (!inFlight) {
      return false;
    }
    activeAttemptRef.current = null;
    if (inFlight.abortController) {
      try {
        inFlight.abortController.abort();
      } catch {
        // Ignore AbortController cleanup error
      }
    }
    return true;
  }, []);

  // StrictMode-safe mount/unmount lifecycle guard:
  // Every setup advances `lifecycleEpochRef.current` and every cleanup advances
  // it again while cancelling any pending timer and per-attempt AbortSignal.
  useEffect(() => {
    lifecycleEpochRef.current += 1;
    const mountedEpoch = lifecycleEpochRef.current;

    return () => {
      if (lifecycleEpochRef.current === mountedEpoch) {
        lifecycleEpochRef.current += 1;
      } else {
        lifecycleEpochRef.current += 1;
      }
      clearScheduledTimerOnly();
      cancelInFlightAttemptForInvalidation();
    };
  }, [clearScheduledTimerOnly, cancelInFlightAttemptForInvalidation]);

  // Synchronously observe genuine transitions in external `acknowledgedFingerprint`
  // (such as manual `Sync for Sidekick`, manual `Publish Theme Readback`, or F4
  // post-scan publish) BEFORE scheduling effects evaluate suppression.
  // - Only an actual CHANGE in `acknowledgedFingerprint` for `normalizedScopeKey`
  //   updates delivery state and clears matching failure/skip suppression.
  // - Re-rendering an unchanged old `acknowledgedFingerprint` NEVER clears a
  //   newer failed-fingerprint suppression.
  if (normalizedScopeKey) {
    const scopeRec = getOrCreateBoundedScopeRecord(
      scopeMemoryMapRef.current,
      normalizedScopeKey
    );

    if (scopeRec.prevObservedExternalAck !== normalizedAckFp) {
      const priorExternalAck = scopeRec.prevObservedExternalAck;
      scopeRec.prevObservedExternalAck = normalizedAckFp;

      if (normalizedAckFp !== null && normalizedAckFp !== priorExternalAck) {
        scopeRec.lastKnownDeliveredFingerprint = normalizedAckFp;
        if (scopeRec.failedCandidateFingerprint === normalizedAckFp) {
          scopeRec.failedCandidateFingerprint = null;
          scopeRec.lastErrorCode = null;
        }
        if (
          typeof scopeRec.skippedCandidateReadinessTuple === "string" &&
          scopeRec.skippedCandidateReadinessTuple.startsWith(`${normalizedAckFp}::`)
        ) {
          scopeRec.skippedCandidateReadinessTuple = null;
        }
        scopeRec.lastOutcomeStatus = "acknowledged";
      } else if (normalizedAckFp === null && priorExternalAck !== undefined) {
        // External transport cleared slot ack (e.g. product switch clear); drop
        // local delivered marker so returning to this scope later can re-publish cleanly.
        scopeRec.lastKnownDeliveredFingerprint = null;
      }
    }
  }

  // Primary scheduling, coalescing, scope-invalidation & single-flight effect.
  useEffect(() => {
    const prevScope = prevActiveScopeKeyRef.current;
    const prevEnabled = prevEnabledRef.current;
    prevActiveScopeKeyRef.current = normalizedScopeKey;
    prevEnabledRef.current = isEnabled;

    const scopeChanged = prevScope !== normalizedScopeKey;
    const becameDisabled = prevEnabled && !isEnabled;

    // 1. On scope change or disable: cancel any scheduled timer AND abort any
    //    in-flight attempt belonging to the old scope, advancing generation so
    //    late promises cannot touch the old or new scope.
    if (scopeChanged || becameDisabled || !isEnabled || !normalizedScopeKey) {
      const clearedTimer = clearScheduledTimerOnly();
      const cancelledFlight = cancelInFlightAttemptForInvalidation();
      if (scopeChanged || becameDisabled) {
        lifecycleEpochRef.current += 1;
      }
      if (!isEnabled || !normalizedScopeKey) {
        if (clearedTimer || cancelledFlight) {
          bumpSchedulerTick();
        }
        return undefined;
      }
    }

    // 2. If our own auto-publish attempt is currently in flight for THIS exact
    //    scope, do NOT abort it just because transport flipped `isBusy = true`
    //    or because a newer keystroke arrived. Clear any stray timer and let
    //    the in-flight attempt finish; when it settles and `isBusy` returns
    //    `false`, this effect re-runs and coalesces the latest candidate once.
    if (
      activeAttemptRef.current &&
      activeAttemptRef.current.scopeKey === normalizedScopeKey
    ) {
      clearScheduledTimerOnly();
      return undefined;
    }

    // 3. While surface is busy (Save, AI Scan, Ref Choices, Reload, manual Sync)
    //    or not ready, or candidateFingerprint is absent, clear any pending
    //    debounce timer without aborting external operations.
    if (!isReadyFlag || isBusyFlag || !normalizedCandidateFp) {
      if (clearScheduledTimerOnly()) {
        bumpSchedulerTick();
      }
      return undefined;
    }

    const scopeRec = getOrCreateBoundedScopeRecord(
      scopeMemoryMapRef.current,
      normalizedScopeKey
    );

    const effectiveAckFp =
      normalizedAckFp !== null
        ? normalizedAckFp
        : scopeRec.lastKnownDeliveredFingerprint;

    // 4. Already delivered & current: nothing to schedule.
    if (effectiveAckFp !== null && normalizedCandidateFp === effectiveAckFp) {
      if (clearScheduledTimerOnly()) {
        bumpSchedulerTick();
      }
      return undefined;
    }

    // 5. Terminal failure suppression: never auto-loop an unchanged failed
    //    candidateFingerprint in the same scope (manual retry remains open).
    if (scopeRec.failedCandidateFingerprint === normalizedCandidateFp) {
      if (clearScheduledTimerOnly()) {
        bumpSchedulerTick();
      }
      return undefined;
    }

    // 6. Bounded transient-skip suppression: if an identical
    //    `(candidateFingerprint, readinessKey)` tuple already returned `"skipped"`,
    //    wait for a genuine `readinessKey` or `candidateFingerprint` change
    //    instead of looping on `isBusy` completion renders.
    const currentSkipTuple = buildSkipTuple(
      normalizedCandidateFp,
      normalizedReadinessKey
    );
    if (scopeRec.skippedCandidateReadinessTuple === currentSkipTuple) {
      if (clearScheduledTimerOnly()) {
        bumpSchedulerTick();
      }
      return undefined;
    }

    // 7. If an identical timer is already armed for this exact scope,
    //    candidateFingerprint, readinessKey, and debounceMs, let it continue
    //    counting down undisturbed (prevents unrelated state renders or callback
    //    identity churn from resetting or re-triggering the debounce window).
    const existingTimer = scheduledTimerRef.current;
    if (
      existingTimer &&
      existingTimer.scopeKey === normalizedScopeKey &&
      existingTimer.candidateFingerprint === normalizedCandidateFp &&
      existingTimer.readinessKey === normalizedReadinessKey &&
      existingTimer.debounceMs === effectiveDebounceMs &&
      existingTimer.lifecycleEpoch === lifecycleEpochRef.current
    ) {
      return undefined;
    }

    // Replace any older pending candidate timer with the latest candidate.
    clearScheduledTimerOnly();

    const scheduledEpoch = lifecycleEpochRef.current;
    const capturedScopeKey = normalizedScopeKey;
    const capturedCandidateFp = normalizedCandidateFp;
    const capturedReadinessKey = normalizedReadinessKey;

    const timerId = setTimeout(() => {
      if (
        !scheduledTimerRef.current ||
        scheduledTimerRef.current.timerId !== timerId
      ) {
        return;
      }
      scheduledTimerRef.current = null;

      // Re-verify live eligibility at the moment the debounce timer fires.
      const live = latestInputsRef.current;
      if (
        lifecycleEpochRef.current !== scheduledEpoch ||
        !live.enabled ||
        live.scopeKey !== capturedScopeKey ||
        !live.isReady ||
        live.isBusy ||
        live.candidateFingerprint !== capturedCandidateFp ||
        activeAttemptRef.current !== null
      ) {
        bumpSchedulerTick();
        return;
      }

      const liveScopeRec = getOrCreateBoundedScopeRecord(
        scopeMemoryMapRef.current,
        capturedScopeKey
      );
      const liveEffectiveAck =
        live.acknowledgedFingerprint !== null
          ? live.acknowledgedFingerprint
          : liveScopeRec.lastKnownDeliveredFingerprint;

      if (liveEffectiveAck !== null && capturedCandidateFp === liveEffectiveAck) {
        bumpSchedulerTick();
        return;
      }

      if (liveScopeRec.failedCandidateFingerprint === capturedCandidateFp) {
        bumpSchedulerTick();
        return;
      }

      const liveSkipTuple = buildSkipTuple(
        capturedCandidateFp,
        live.readinessKey
      );
      if (liveScopeRec.skippedCandidateReadinessTuple === liveSkipTuple) {
        bumpSchedulerTick();
        return;
      }

      const publishFn = invokePublishRef.current;
      if (typeof publishFn !== "function") {
        liveScopeRec.failedCandidateFingerprint = capturedCandidateFp;
        liveScopeRec.lastOutcomeStatus = "failed";
        liveScopeRec.lastErrorCode = "missing_invoke_publish";
        bumpSchedulerTick();
        return;
      }

      attemptSeqRef.current += 1;
      const attemptId = attemptSeqRef.current;
      const attemptEpoch = lifecycleEpochRef.current;
      const attemptReadinessKey = live.readinessKey;
      const abortController =
        typeof AbortController !== "undefined" ? new AbortController() : null;

      const attemptMeta = {
        attemptId,
        lifecycleEpoch: attemptEpoch,
        scopeKey: capturedScopeKey,
        candidateFingerprint: capturedCandidateFp,
        readinessKey: attemptReadinessKey,
        abortController
      };
      activeAttemptRef.current = attemptMeta;
      bumpSchedulerTick();

      const invocationContext = Object.freeze({
        trigger: "auto",
        scopeKey: capturedScopeKey,
        candidateFingerprint: capturedCandidateFp,
        readinessKey: attemptReadinessKey,
        attemptId,
        signal: abortController ? abortController.signal : null
      });

      Promise.resolve()
        .then(() => publishFn(invocationContext))
        .then(
          (rawOutcome) => {
            const isCurrentActiveAttempt =
              activeAttemptRef.current &&
              activeAttemptRef.current.attemptId === attemptId;
            if (isCurrentActiveAttempt) {
              activeAttemptRef.current = null;
            }

            // Reject late completions from invalidated epochs or superseded scopes
            // without touching any scope record or active newer attempt.
            if (
              !isCurrentActiveAttempt ||
              lifecycleEpochRef.current !== attemptEpoch ||
              latestInputsRef.current.scopeKey !== capturedScopeKey ||
              !latestInputsRef.current.enabled
            ) {
              bumpSchedulerTick();
              return;
            }

            const targetRec = getOrCreateBoundedScopeRecord(
              scopeMemoryMapRef.current,
              capturedScopeKey
            );
            const normalized = normalizeAutoReportPublishOutcome(
              rawOutcome,
              capturedCandidateFp
            );

            targetRec.lastOutcomeStatus = normalized.status;
            targetRec.lastErrorCode = normalized.errorCode;

            if (normalized.status === "acknowledged") {
              targetRec.lastKnownDeliveredFingerprint = normalized.ackFingerprint;
              if (targetRec.failedCandidateFingerprint === capturedCandidateFp) {
                targetRec.failedCandidateFingerprint = null;
              }
              targetRec.skippedCandidateReadinessTuple = null;
            } else if (normalized.status === "failed") {
              // Suppress automatic re-loops on this exact failed fingerprint;
              // manual button retries remain outside this hook and unrestricted.
              targetRec.failedCandidateFingerprint = capturedCandidateFp;
              targetRec.skippedCandidateReadinessTuple = null;
            } else if (normalized.status === "skipped") {
              // Suppress repeating this exact (candidateFingerprint, readinessKey)
              // pair on busy-false render bounce, while allowing automatic
              // recovery as soon as `readinessKey` or `candidateFingerprint` changes.
              targetRec.skippedCandidateReadinessTuple = buildSkipTuple(
                capturedCandidateFp,
                attemptReadinessKey
              );
            } else if (normalized.status === "superseded") {
              // If superseded while another edit/manual sync took over on the
              // same scope without changing candidateFingerprint or readinessKey,
              // guard against tight re-fire on identical state unless newer
              // state or manual ack arrives.
              if (
                normalized.errorCode === "caller_aborted" ||
                latestInputsRef.current.candidateFingerprint === capturedCandidateFp
              ) {
                targetRec.skippedCandidateReadinessTuple = buildSkipTuple(
                  capturedCandidateFp,
                  attemptReadinessKey
                );
              }
            }

            bumpSchedulerTick();
          },
          (err) => {
            const isCurrentActiveAttempt =
              activeAttemptRef.current &&
              activeAttemptRef.current.attemptId === attemptId;
            if (isCurrentActiveAttempt) {
              activeAttemptRef.current = null;
            }

            if (
              !isCurrentActiveAttempt ||
              lifecycleEpochRef.current !== attemptEpoch ||
              latestInputsRef.current.scopeKey !== capturedScopeKey ||
              !latestInputsRef.current.enabled
            ) {
              bumpSchedulerTick();
              return;
            }

            const targetRec = getOrCreateBoundedScopeRecord(
              scopeMemoryMapRef.current,
              capturedScopeKey
            );
            const errCode =
              err && typeof err.message === "string" && err.message.trim() !== ""
                ? err.message.trim().slice(0, 96)
                : "invoke_publish_rejected";

            targetRec.failedCandidateFingerprint = capturedCandidateFp;
            targetRec.skippedCandidateReadinessTuple = null;
            targetRec.lastOutcomeStatus = "failed";
            targetRec.lastErrorCode = errCode;

            bumpSchedulerTick();
          }
        );
    }, effectiveDebounceMs);

    scheduledTimerRef.current = {
      timerId,
      lifecycleEpoch: scheduledEpoch,
      scopeKey: capturedScopeKey,
      candidateFingerprint: capturedCandidateFp,
      readinessKey: capturedReadinessKey,
      debounceMs: effectiveDebounceMs
    };
    bumpSchedulerTick();

    return undefined;
  }, [
    isEnabled,
    normalizedScopeKey,
    normalizedCandidateFp,
    normalizedAckFp,
    isReadyFlag,
    isBusyFlag,
    normalizedReadinessKey,
    effectiveDebounceMs,
    schedulerTick,
    clearScheduledTimerOnly,
    cancelInFlightAttemptForInvalidation,
    bumpSchedulerTick
  ]);

  // Read-only derived status for integration diagnostics (never mutates refs).
  const currentScopeRec =
    normalizedScopeKey && scopeMemoryMapRef.current.has(normalizedScopeKey)
      ? scopeMemoryMapRef.current.get(normalizedScopeKey)
      : null;

  const isScheduledForScope = Boolean(
    scheduledTimerRef.current &&
      scheduledTimerRef.current.scopeKey === normalizedScopeKey
  );
  const isInFlightForScope = Boolean(
    activeAttemptRef.current &&
      activeAttemptRef.current.scopeKey === normalizedScopeKey
  );
  const effectiveDeliveredFp =
    normalizedAckFp !== null
      ? normalizedAckFp
      : currentScopeRec?.lastKnownDeliveredFingerprint || null;

  const isSuppressedForFailure = Boolean(
    normalizedCandidateFp &&
      currentScopeRec?.failedCandidateFingerprint === normalizedCandidateFp &&
      effectiveDeliveredFp !== normalizedCandidateFp
  );
  const isAwaitingReadinessTransition = Boolean(
    normalizedCandidateFp &&
      currentScopeRec?.skippedCandidateReadinessTuple ===
        buildSkipTuple(normalizedCandidateFp, normalizedReadinessKey) &&
      effectiveDeliveredFp !== normalizedCandidateFp
  );

  let phase = "idle";
  if (!isEnabled || !normalizedScopeKey) {
    phase = "disabled";
  } else if (isInFlightForScope) {
    phase = "publishing";
  } else if (isScheduledForScope) {
    phase = "scheduled";
  } else if (isSuppressedForFailure) {
    phase = "suppressed_failed";
  } else if (isAwaitingReadinessTransition) {
    phase = "awaiting_readiness_transition";
  } else if (
    normalizedCandidateFp &&
    effectiveDeliveredFp === normalizedCandidateFp
  ) {
    phase = "synced";
  } else if (!isReadyFlag || isBusyFlag) {
    phase = "holding_not_ready_or_busy";
  }

  return Object.freeze({
    phase,
    isScheduled: isScheduledForScope,
    isAutoPublishInFlight: isInFlightForScope,
    isSuppressedForFailure,
    isAwaitingReadinessTransition,
    scopeKey: normalizedScopeKey,
    scheduledFingerprint: isScheduledForScope
      ? scheduledTimerRef.current.candidateFingerprint
      : null,
    inFlightFingerprint: isInFlightForScope
      ? activeAttemptRef.current.candidateFingerprint
      : null,
    lastAutoAckFingerprint: currentScopeRec?.lastKnownDeliveredFingerprint || null,
    suppressedFailedFingerprint:
      currentScopeRec?.failedCandidateFingerprint || null,
    lastOutcomeStatus: currentScopeRec?.lastOutcomeStatus || null,
    lastErrorCode: currentScopeRec?.lastErrorCode || null
  });
}
