// ==========================================================================
// ROCKHOUND STUDIO — AUTHENTICATED AUTOFILL ACTION ROUTE
// File: app/routes/app.meta-injector-autofill.jsx
// Wiring: POST action route for /app/meta-injector-autofill.
//         Authenticates via shopify.server before reading FormData and
//         forwarding to meta-injector.autofill.server.jsx (executeAutofill).
//         Verified Tab 1 callers: RestoredNewProductIntakeTab.jsx and
//         meta-injector.tab1-bench-fields.jsx.
// ==========================================================================

import { authenticate } from "../shopify.server";
import { executeAutofill } from "../utils/meta-injector.autofill.server.jsx";

export const action = async ({ request }) => {
  let hasParsedBody = false;
  let reqIntent = "unknown";
  let reqIsTab1 = false;
  let reqPieceId = "";
  let reqId = null;
  let reqDraftRev = null;
  try {
    const { admin } = await authenticate.admin(request);
    const body = await request.formData();
    hasParsedBody = true;
    const intent = body.get("intent");
    reqIntent = typeof intent === "string" && intent.trim() !== "" ? intent.trim() : "unknown";
    reqIsTab1 = body.get("tab1IntakeRequest") === "true";
    reqPieceId = String(body.get("pieceId") || body.get("productId") || "");
    const rawReqId = body.get("requestId");
    reqId = typeof rawReqId === "string" && rawReqId.trim() !== "" ? rawReqId.trim() : null;
    const rawRev = body.get("draftRevision");
    reqDraftRev = rawRev !== null && rawRev !== undefined && String(rawRev).trim() !== "" ? String(rawRev).trim() : null;

    const autofillRes = await executeAutofill(intent, body, admin);
    if (autofillRes instanceof Response) {
      return autofillRes;
    }
    return Response.json(autofillRes);
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }
    if (!hasParsedBody) {
      return Response.json({ success: false, intent: "unknown", preCorrelationError: true, error: error.message }, { status: 500 });
    }
    const payload = { success: false, intent: reqIntent, error: error.message };
    if (reqIsTab1) {
      payload.pieceId = reqPieceId;
      payload.requestId = reqId;
      payload.draftRevision = reqDraftRev;
    }
    return Response.json(payload, { status: 500 });
  }
};