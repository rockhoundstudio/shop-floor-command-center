// FILE: extensions/multi-tools-preview-observer/assets/preview-observer.js
(function () {
  "use strict";

  // Defensive design-mode guard: do nothing on live storefront pages.
  if (typeof window === "undefined" || !window.Shopify || window.Shopify.designMode !== true) {
    return;
  }

  // Idempotent singleton guard to prevent duplicate listeners on re-evaluation.
  var SINGLETON_KEY = "__ROCKHOUND_MULTI_TOOLS_PREVIEW_OBSERVER_V1__";
  if (window[SINGLETON_KEY] && typeof window[SINGLETON_KEY].destroy === "function") {
    window[SINGLETON_KEY].destroy();
  }

  var MAX_BODY_UTF8_BYTES = 16384;
  var DEBOUNCE_MS = 500;
  var REQUEST_TIMEOUT_MS = 8000;
  var MAX_OPTION_ITEMS = 60;
  var MAX_OPTION_LABEL_CHARS = 120;
  var MAX_LABEL_CHARS = 240;
  var MAX_FIELD_NAME_CHARS = 160;
  var MAX_BACKOFF_RETRIES = 3;
  var BASE_BACKOFF_MS = 1000;
  var PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
  var THEME_ID_REGEX = /^\d{1,32}$/;

  var rootEl = document.getElementById("multi-tools-preview-observer-root");
  var toggleBtn = document.getElementById("multi-tools-pill-toggle");
  var panelEl = document.getElementById("multi-tools-pair-panel");
  var statusEl = document.getElementById("multi-tools-status-text");
  var codeInput = document.getElementById("multi-tools-code-input");
  var pairBtn = document.getElementById("multi-tools-pair-submit");
  var stopBtn = document.getElementById("multi-tools-stop-button");
  var contextScriptEl = document.getElementById("multi-tools-preview-context");

  if (
    !rootEl ||
    !toggleBtn ||
    !panelEl ||
    !statusEl ||
    !codeInput ||
    !pairBtn ||
    !stopBtn ||
    !contextScriptEl
  ) {
    return;
  }

  function setStatus(message) {
    statusEl.textContent = String(message || "");
  }

  function normalizeThemeId(rawVal) {
    if (rawVal === null || rawVal === undefined || rawVal === "") {
      return null;
    }
    var str = String(rawVal).trim();
    if (str.indexOf("gid://shopify/OnlineStoreTheme/") === 0) {
      str = str.split("/").pop();
    }
    return THEME_ID_REGEX.test(str) ? str : null;
  }

  function normalizeProductId(rawVal) {
    if (rawVal === null || rawVal === undefined || rawVal === "") {
      return null;
    }
    var str = String(rawVal).trim();
    return PRODUCT_GID_REGEX.test(str) ? str : null;
  }

  function parseContext() {
    try {
      var raw = contextScriptEl.textContent || "";
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null;
      }
      var proxyPath =
        typeof parsed.proxyPath === "string" && parsed.proxyPath.indexOf("/apps/") === 0
          ? parsed.proxyPath.trim()
          : null;
      var themeId = normalizeThemeId(parsed.themeId);
      if (!proxyPath || !themeId) {
        return null;
      }
      return {
        proxyPath: proxyPath,
        themeId: themeId,
        templateName:
          typeof parsed.templateName === "string" && parsed.templateName.trim()
            ? parsed.templateName.trim()
            : null,
        templateSuffix:
          typeof parsed.templateSuffix === "string" && parsed.templateSuffix.trim()
            ? parsed.templateSuffix.trim()
            : null,
        productId: normalizeProductId(parsed.productId),
      };
    } catch (_err) {
      return null;
    }
  }

  var pageContext = parseContext();
  if (!pageContext) {
    setStatus("Observer context invalid or incomplete. Pairing disabled.");
    pairBtn.disabled = true;
    return;
  }

  var textEncoder = typeof TextEncoder === "function" ? new TextEncoder() : null;
  function getUtf8ByteLength(str) {
    var text = String(str || "");
    if (textEncoder) {
      return textEncoder.encode(text).byteLength;
    }
    var bytes = 0;
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code <= 0x7f) {
        bytes += 1;
      } else if (code <= 0x7ff) {
        bytes += 2;
      } else if (code >= 0xd800 && code <= 0xdbff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    }
    return bytes;
  }

  // Strictly in-memory session state (no sessionStorage/localStorage/cookies/URLs).
  var state = {
    generation: 0,
    paired: false,
    observationSessionId: null,
    obsToken: null,
    targetThemeId: null,
    targetScope: {
      templateSuffix: null,
      sectionId: null,
      blockId: null,
    },
    expiresAt: null,
    hardExpiresAt: null,
    previewRevision: 0,
    selectedSectionId: null,
    selectedBlockId: null,
    selectedBlockEl: null,
    observer: null,
    debounceTimerId: null,
    backoffTimerId: null,
    backoffRetries: 0,
    inFlight: false,
    pendingTrigger: null,
    activeAbortController: null,
  };

  function isObserverUiNode(node) {
    if (!node) return false;
    var el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || typeof el.closest !== "function") return false;
    return Boolean(el.closest('[data-multi-tools-ui="true"]'));
  }

  function disconnectMutationObserver() {
    if (state.observer) {
      try {
        state.observer.disconnect();
      } catch (_err) {
        // Ignore disconnect errors
      }
      state.observer = null;
    }
  }

  function cancelTimersAndInFlight() {
    if (state.debounceTimerId !== null) {
      clearTimeout(state.debounceTimerId);
      state.debounceTimerId = null;
    }
    if (state.backoffTimerId !== null) {
      clearTimeout(state.backoffTimerId);
      state.backoffTimerId = null;
    }
    if (state.activeAbortController) {
      try {
        state.activeAbortController.abort();
      } catch (_err) {
        // Ignore abort errors
      }
      state.activeAbortController = null;
    }
    state.inFlight = false;
    state.pendingTrigger = null;
  }

  function clearSessionCredentials(statusMessage) {
    state.generation += 1;
    state.paired = false;
    state.observationSessionId = null;
    state.obsToken = null;
    state.targetThemeId = null;
    state.targetScope = { templateSuffix: null, sectionId: null, blockId: null };
    state.expiresAt = null;
    state.hardExpiresAt = null;
    state.previewRevision = 0;
    state.backoffRetries = 0;
    disconnectMutationObserver();
    cancelTimersAndInFlight();
    codeInput.value = "";
    pairBtn.disabled = false;
    toggleBtn.textContent = "Pair Multi Tools";
    if (statusMessage) {
      setStatus(statusMessage);
    }
  }

  function isWithinAuthorizedScope(sectionId, blockId) {
    if (!state.paired) return false;
    if (state.targetThemeId && pageContext.themeId !== state.targetThemeId) {
      return false;
    }
    if (
      state.targetScope.templateSuffix &&
      pageContext.templateSuffix !== state.targetScope.templateSuffix
    ) {
      return false;
    }
    if (state.targetScope.sectionId && sectionId && sectionId !== state.targetScope.sectionId) {
      return false;
    }
    if (state.targetScope.blockId && blockId && blockId !== state.targetScope.blockId) {
      return false;
    }
    return true;
  }

  function findSectionElement(sectionId) {
    if (!sectionId) return null;
    var byId = document.getElementById("shopify-section-" + sectionId);
    if (byId && !isObserverUiNode(byId)) {
      return byId;
    }
    return null;
  }

  function matchesShopifyBlockAttribute(el, blockId) {
    if (!el || !blockId || typeof el.getAttribute !== "function") return false;
    var rawAttr = el.getAttribute("data-shopify-editor-block");
    if (!rawAttr) return false;
    try {
      var parsed = JSON.parse(rawAttr);
      return Boolean(parsed && String(parsed.id || "") === String(blockId));
    } catch (_err) {
      return rawAttr.indexOf(blockId) !== -1;
    }
  }

  function resolveTargetBlockElement(sectionId, blockId) {
    if (
      state.selectedBlockEl &&
      document.contains(state.selectedBlockEl) &&
      !isObserverUiNode(state.selectedBlockEl) &&
      (!blockId || matchesShopifyBlockAttribute(state.selectedBlockEl, blockId) || state.selectedBlockEl.id === blockId)
    ) {
      return { status: "resolved", element: state.selectedBlockEl };
    }

    var searchRoot = findSectionElement(sectionId) || document;
    if (!blockId) {
      return { status: "no_block_selected", element: null };
    }

    var matches = [];
    var byId = document.getElementById(blockId);
    if (byId && !isObserverUiNode(byId)) {
      matches.push(byId);
    }

    var annotated = searchRoot.querySelectorAll("[data-shopify-editor-block]");
    for (var i = 0; i < annotated.length; i += 1) {
      var candidate = annotated[i];
      if (!isObserverUiNode(candidate) && matchesShopifyBlockAttribute(candidate, blockId)) {
        if (matches.indexOf(candidate) === -1) {
          matches.push(candidate);
        }
      }
    }

    if (matches.length === 1) {
      return { status: "resolved", element: matches[0] };
    }
    if (matches.length > 1) {
      return { status: "ambiguous_target", element: null };
    }
    return { status: "target_not_found", element: null };
  }

  function isElementVisible(el) {
    if (!el || !document.contains(el)) return false;
    try {
      var style = window.getComputedStyle(el);
      if (
        !style ||
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      ) {
        return false;
      }
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (_err) {
      return false;
    }
  }

  function cleanText(raw, maxLen) {
    if (typeof raw !== "string") return null;
    var normalized = raw.replace(/\s+/g, " ").trim();
    if (!normalized) return null;
    if (normalized.length > maxLen) {
      return normalized.slice(0, maxLen);
    }
    return normalized;
  }

  function extractAllowlistedBlockDom(blockEl) {
    var visible = isElementVisible(blockEl);
    var controls = blockEl.querySelectorAll("select, input:not([type='hidden']), textarea");
    var nonUiControls = [];
    for (var i = 0; i < controls.length; i += 1) {
      if (!isObserverUiNode(controls[i])) {
        nonUiControls.push(controls[i]);
      }
    }

    if (nonUiControls.length === 0) {
      return {
        observationState: "no_supported_control_in_block",
        visible: visible,
        label: null,
        fieldName: null,
        required: null,
        controlTag: null,
        options: null,
        optionsComplete: null,
      };
    }

    if (nonUiControls.length > 1) {
      return {
        observationState: "ambiguous_multiple_controls",
        visible: visible,
        controlCount: nonUiControls.length,
        label: null,
        fieldName: null,
        required: null,
        controlTag: null,
        options: null,
        optionsComplete: null,
      };
    }

    var control = nonUiControls[0];
    var controlTag = control.tagName ? control.tagName.toLowerCase() : null;
    var fieldName = cleanText(control.getAttribute("name") || "", MAX_FIELD_NAME_CHARS);
    var required = Boolean(
      control.required ||
        control.hasAttribute("required") ||
        control.getAttribute("aria-required") === "true"
    );

    // Resolve rendered label strictly from associated <label>, enclosing <label>,
    // aria-label, or placeholder — never from user-entered input .value.
    var labelText = null;
    if (control.id) {
      var labels = blockEl.querySelectorAll("label[for]");
      for (var j = 0; j < labels.length; j += 1) {
        if (!isObserverUiNode(labels[j]) && labels[j].getAttribute("for") === control.id) {
          labelText = cleanText(labels[j].textContent || "", MAX_LABEL_CHARS);
          if (labelText) break;
        }
      }
    }
    if (!labelText && typeof control.closest === "function") {
      var parentLabel = control.closest("label");
      if (parentLabel && !isObserverUiNode(parentLabel)) {
        labelText = cleanText(parentLabel.textContent || "", MAX_LABEL_CHARS);
      }
    }
    if (!labelText) {
      var anyBlockLabel = blockEl.querySelector("label");
      if (anyBlockLabel && !isObserverUiNode(anyBlockLabel)) {
        labelText = cleanText(anyBlockLabel.textContent || "", MAX_LABEL_CHARS);
      }
    }
    if (!labelText) {
      labelText = cleanText(
        control.getAttribute("aria-label") || control.getAttribute("placeholder") || "",
        MAX_LABEL_CHARS
      );
    }

    var options = null;
    var optionsComplete = null;
    var optionsTotalCount = null;
    var optionsOmittedCount = 0;

    if (controlTag === "select" && control.options) {
      optionsTotalCount = control.options.length;
      options = [];
      var limit = Math.min(optionsTotalCount, MAX_OPTION_ITEMS);
      for (var k = 0; k < limit; k += 1) {
        var opt = control.options[k];
        var optLabel = cleanText(opt ? opt.textContent || "" : "", MAX_OPTION_LABEL_CHARS);
        if (optLabel !== null) {
          options.push(optLabel);
        }
      }
      optionsOmittedCount = Math.max(0, optionsTotalCount - limit);
      optionsComplete = optionsOmittedCount === 0;
    }

    return {
      observationState: "observed",
      visible: visible,
      controlTag: controlTag,
      label: labelText,
      fieldName: fieldName,
      required: required,
      options: options,
      optionsComplete: optionsComplete,
      optionsTotalCount: optionsTotalCount,
      optionsOmittedCount: optionsOmittedCount,
    };
  }

  function bindBlockMutationObserver(blockEl) {
    disconnectMutationObserver();
    if (!state.paired || !blockEl || typeof MutationObserver !== "function") {
      return;
    }
    state.observer = new MutationObserver(function (mutations) {
      if (!state.paired) return;
      for (var i = 0; i < mutations.length; i += 1) {
        if (!isObserverUiNode(mutations[i].target)) {
          scheduleObservation("dom_mutation");
          return;
        }
      }
    });
    state.observer.observe(blockEl, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["required", "aria-required", "aria-label", "placeholder", "name", "hidden", "class", "style"],
    });
  }

  function buildObservePayload(triggerEvent) {
    var effectiveSectionId = state.selectedSectionId || state.targetScope.sectionId || null;
    var effectiveBlockId = state.selectedBlockId || state.targetScope.blockId || null;

    if (!isWithinAuthorizedScope(effectiveSectionId, effectiveBlockId)) {
      return {
        ok: false,
        code: "out_of_scope_target",
        message: "Current preview target is outside the merchant-authorized scope.",
      };
    }

    var resolved = resolveTargetBlockElement(effectiveSectionId, effectiveBlockId);
    var allowlistedDom;
    if (resolved.status === "resolved" && resolved.element) {
      bindBlockMutationObserver(resolved.element);
      allowlistedDom = extractAllowlistedBlockDom(resolved.element);
    } else {
      disconnectMutationObserver();
      allowlistedDom = {
        observationState: resolved.status,
        visible: null,
        controlTag: null,
        label: null,
        fieldName: null,
        required: null,
        options: null,
        optionsComplete: null,
      };
    }

    var nextRevision = state.previewRevision + 1;
    var payload = {
      op: "observe",
      observationSessionId: state.observationSessionId,
      obsToken: state.obsToken,
      previewRevision: nextRevision,
      observedAt: new Date().toISOString(),
      triggerEvent: String(triggerEvent || "unknown").slice(0, 80),
      clientClaims: {
        designMode: true,
        themeId: pageContext.themeId,
        pathname: window.location ? String(window.location.pathname || "").slice(0, 240) : null,
        templateName: pageContext.templateName,
        templateSuffix: pageContext.templateSuffix,
        productId: pageContext.productId,
        sectionId: effectiveSectionId,
        blockId: effectiveBlockId,
      },
      allowlistedDom: allowlistedDom,
    };

    var serialized = JSON.stringify(payload);
    var byteLen = getUtf8ByteLength(serialized);
    if (byteLen > MAX_BODY_UTF8_BYTES) {
      return {
        ok: false,
        code: "payload_too_large",
        message: "Allowlisted observation exceeded 16384 UTF-8 bytes and was not sent.",
      };
    }

    return {
      ok: true,
      nextRevision: nextRevision,
      serialized: serialized,
    };
  }

  async function postProxyJson(serializedBody, expectedGeneration) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    if (controller) {
      state.activeAbortController = controller;
    }
    var timeoutId = setTimeout(function () {
      if (controller) {
        try {
          controller.abort();
        } catch (_err) {
          // Ignore
        }
      }
    }, REQUEST_TIMEOUT_MS);

    try {
      var response = await fetch(pageContext.proxyPath, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: serializedBody,
        signal: controller ? controller.signal : undefined,
      });

      var rawText = await response.text();
      var parsed = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch (_err) {
        parsed = null;
      }

      if (state.generation !== expectedGeneration) {
        return { staleGeneration: true };
      }

      return {
        staleGeneration: false,
        httpStatus: response.status,
        data: parsed,
      };
    } catch (err) {
      if (state.generation !== expectedGeneration) {
        return { staleGeneration: true };
      }
      var isAbort = Boolean(err && err.name === "AbortError");
      return {
        staleGeneration: false,
        networkError: true,
        timedOut: isAbort,
      };
    } finally {
      clearTimeout(timeoutId);
      if (state.activeAbortController === controller) {
        state.activeAbortController = null;
      }
    }
  }

  async function flushObservation(triggerEvent) {
    if (!state.paired) return;
    if (state.inFlight) {
      state.pendingTrigger = triggerEvent;
      return;
    }

    var built = buildObservePayload(triggerEvent);
    if (!built.ok) {
      if (built.code === "out_of_scope_target") {
        setStatus("Paused: preview target is outside authorized scope.");
      } else {
        setStatus(built.message);
      }
      return;
    }

    var gen = state.generation;
    state.inFlight = true;
    state.previewRevision = built.nextRevision;

    var res = await postProxyJson(built.serialized, gen);
    if (res.staleGeneration) {
      return;
    }
    state.inFlight = false;

    if (res.networkError) {
      setStatus(
        res.timedOut
          ? "Preview proxy request timed out. Stopped retrying automatically."
          : "Preview proxy unreachable. Stopped retrying automatically."
      );
      state.pendingTrigger = null;
      return;
    }

    if (res.httpStatus === 200 && res.data && res.data.ok === true) {
      state.backoffRetries = 0;
      setStatus(
        "Paired (rev " +
          String(res.data.previewRevision || state.previewRevision) +
          "). Observing allowlisted block DOM."
      );
      if (state.pendingTrigger) {
        var nextTrigger = state.pendingTrigger;
        state.pendingTrigger = null;
        scheduleObservation(nextTrigger);
      }
      return;
    }

    if (res.httpStatus === 401) {
      clearSessionCredentials("Session expired or revoked on server. Fresh pairing required.");
      return;
    }

    if (res.httpStatus === 409) {
      clearSessionCredentials(
        "Revision conflict detected (409). Cleared local session; pair again with a fresh code."
      );
      return;
    }

    if (res.httpStatus === 403) {
      disconnectMutationObserver();
      state.pendingTrigger = null;
      setStatus("Observation blocked (403): target out of authorized scope.");
      return;
    }

    if (res.httpStatus === 429) {
      if (state.backoffRetries < MAX_BACKOFF_RETRIES) {
        state.backoffRetries += 1;
        var delayMs = BASE_BACKOFF_MS * Math.pow(2, state.backoffRetries - 1);
        setStatus("Rate limited (429). Backing off " + String(delayMs) + "ms...");
        state.backoffTimerId = setTimeout(function () {
          state.backoffTimerId = null;
          if (state.paired && state.generation === gen) {
            flushObservation(triggerEvent);
          }
        }, delayMs);
      } else {
        state.pendingTrigger = null;
        setStatus("Rate limit persisted (429). Stopped automatic retries.");
      }
      return;
    }

    if (res.httpStatus === 413) {
      state.pendingTrigger = null;
      setStatus("Observation rejected (413): payload exceeded server limit.");
      return;
    }

    state.pendingTrigger = null;
    setStatus(
      "Observation failed (HTTP " +
        String(res.httpStatus) +
        "). Not retrying automatically."
    );
  }

  function scheduleObservation(triggerEvent) {
    if (!state.paired) return;
    if (state.debounceTimerId !== null) {
      clearTimeout(state.debounceTimerId);
    }
    var gen = state.generation;
    state.debounceTimerId = setTimeout(function () {
      state.debounceTimerId = null;
      if (state.paired && state.generation === gen) {
        flushObservation(triggerEvent);
      }
    }, DEBOUNCE_MS);
  }

  async function handlePairSubmit() {
    var rawCode = String(codeInput.value || "").trim();
    if (!rawCode) {
      setStatus("Enter the 6-character pairing code from Command Center.");
      return;
    }

    // Reset any prior session cleanly before attempting a fresh pair.
    clearSessionCredentials("Pairing with Command Center...");
    var gen = state.generation;
    pairBtn.disabled = true;

    var pairPayload = {
      op: "pair",
      pairingCode: rawCode,
      clientClaims: {
        themeId: pageContext.themeId,
        pathname: window.location ? String(window.location.pathname || "").slice(0, 240) : null,
        templateName: pageContext.templateName,
        templateSuffix: pageContext.templateSuffix,
      },
    };

    var serialized = JSON.stringify(pairPayload);
    if (getUtf8ByteLength(serialized) > MAX_BODY_UTF8_BYTES) {
      pairBtn.disabled = false;
      setStatus("Pairing request exceeded size limit.");
      return;
    }

    var res = await postProxyJson(serialized, gen);
    if (res.staleGeneration) {
      return;
    }
    pairBtn.disabled = false;

    if (res.networkError) {
      setStatus(
        res.timedOut
          ? "Pairing timed out. Verify proxy deployment and retry."
          : "Could not reach preview proxy. Verify proxy configuration."
      );
      return;
    }

    if (
      res.httpStatus === 200 &&
      res.data &&
      res.data.ok === true &&
      res.data.status === "paired" &&
      typeof res.data.observationSessionId === "string" &&
      typeof res.data.obsToken === "string"
    ) {
      state.paired = true;
      state.observationSessionId = res.data.observationSessionId;
      state.obsToken = res.data.obsToken;
      state.targetThemeId = normalizeThemeId(res.data.targetThemeId);
      state.targetScope = {
        templateSuffix: res.data.targetScope?.templateSuffix || null,
        sectionId: res.data.targetScope?.sectionId || null,
        blockId: res.data.targetScope?.blockId || null,
      };
      state.expiresAt = res.data.expiresAt || null;
      state.hardExpiresAt = res.data.hardExpiresAt || null;
      state.previewRevision = 0;
      state.backoffRetries = 0;
      codeInput.value = "";
      toggleBtn.textContent = "Multi Tools: Paired";
      setStatus("Paired. Sending initial allowlisted snapshot...");
      flushObservation("initial_pair_snapshot");
      return;
    }

    var errMsg =
      res.data && typeof res.data.message === "string"
        ? res.data.message
        : "Pairing failed (HTTP " + String(res.httpStatus) + ").";
    setStatus(errMsg);
  }

  function handleLocalStop() {
    clearSessionCredentials(
      "Stopped locally. Server revocation requires End Observation in Command Center or server expiry."
    );
  }

  function onToggleClick(event) {
    event.preventDefault();
    var isHidden = panelEl.hasAttribute("hidden");
    if (isHidden) {
      panelEl.removeAttribute("hidden");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      panelEl.setAttribute("hidden", "");
      toggleBtn.setAttribute("aria-expanded", "false");
    }
  }

  function onCodeKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      handlePairSubmit();
    }
  }

  function onPairClick(event) {
    event.preventDefault();
    handlePairSubmit();
  }

  function onStopClick(event) {
    event.preventDefault();
    handleLocalStop();
  }

  function onSectionLoad(event) {
    if (!state.paired) return;
    var sectionId = event && event.detail ? event.detail.sectionId || null : null;
    if (sectionId && (!state.selectedSectionId || state.selectedSectionId === sectionId)) {
      state.selectedSectionId = sectionId;
      state.selectedBlockEl = null;
      scheduleObservation("shopify:section:load");
    }
  }

  function onSectionUnload(event) {
    if (!state.paired) return;
    var sectionId = event && event.detail ? event.detail.sectionId || null : null;
    if (sectionId && state.selectedSectionId === sectionId) {
      state.selectedBlockEl = null;
      disconnectMutationObserver();
    }
  }

  function onBlockSelect(event) {
    var detail = event && event.detail ? event.detail : {};
    state.selectedSectionId = detail.sectionId || state.selectedSectionId;
    state.selectedBlockId = detail.blockId || null;
    state.selectedBlockEl =
      event && event.target && !isObserverUiNode(event.target) ? event.target : null;
    if (state.paired) {
      scheduleObservation("shopify:block:select");
    }
  }

  function onBlockDeselect(event) {
    var detail = event && event.detail ? event.detail : {};
    if (detail.blockId && state.selectedBlockId === detail.blockId) {
      state.selectedBlockId = null;
      state.selectedBlockEl = null;
      disconnectMutationObserver();
      if (state.paired) {
        scheduleObservation("shopify:block:deselect");
      }
    }
  }

  toggleBtn.addEventListener("click", onToggleClick);
  codeInput.addEventListener("keydown", onCodeKeyDown);
  pairBtn.addEventListener("click", onPairClick);
  stopBtn.addEventListener("click", onStopClick);

  document.addEventListener("shopify:section:load", onSectionLoad);
  document.addEventListener("shopify:section:unload", onSectionUnload);
  document.addEventListener("shopify:block:select", onBlockSelect);
  document.addEventListener("shopify:block:deselect", onBlockDeselect);

  window[SINGLETON_KEY] = {
    destroy: function () {
      clearSessionCredentials(null);
      toggleBtn.removeEventListener("click", onToggleClick);
      codeInput.removeEventListener("keydown", onCodeKeyDown);
      pairBtn.removeEventListener("click", onPairClick);
      stopBtn.removeEventListener("click", onStopClick);
      document.removeEventListener("shopify:section:load", onSectionLoad);
      document.removeEventListener("shopify:section:unload", onSectionUnload);
      document.removeEventListener("shopify:block:select", onBlockSelect);
      document.removeEventListener("shopify:block:deselect", onBlockDeselect);
    },
  };
})();