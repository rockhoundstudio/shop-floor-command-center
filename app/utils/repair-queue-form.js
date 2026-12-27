// Client-only draft validation. Server staging remains authoritative.
export const REPAIR_KINDS = Object.freeze(["product_update", "metafields_set", "image_alt_update", "url_redirect_create", "collection_update"]);
export const EMPTY_REPAIR_DRAFT = Object.freeze({ batchTitle: "Imported repair batch", summary: "", itemsJson: "" });
export function validateRepairDraftPatch(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Expected draft fields.");
  const patch = {};
  for (const key of Object.keys(input)) {
    if (!["batchTitle", "summary", "itemsJson"].includes(key)) throw new Error("Unknown draft field: " + key);
    if (typeof input[key] !== "string") throw new Error(key + " must be a string.");
    patch[key] = input[key];
  }
  if (patch.batchTitle !== undefined && (!patch.batchTitle.trim() || patch.batchTitle.length > 200)) throw new Error("Title must contain 1 to 200 characters.");
  if (patch.summary !== undefined && patch.summary.length > 4000) throw new Error("Summary is too long.");
  if (patch.itemsJson !== undefined) {
    if (patch.itemsJson.length > 200000) throw new Error("Repair draft is too large.");
    let items;
    try { items = JSON.parse(patch.itemsJson); } catch { throw new Error("Repair items must be a JSON array."); }
    if (!Array.isArray(items) || items.length < 1 || items.length > 25) throw new Error("A batch needs 1 to 25 items.");
    for (const item of items) {
      if (!item || typeof item !== "object" || Array.isArray(item) || !REPAIR_KINDS.includes(item.kind)) throw new Error("Unsupported repair kind.");
      if (typeof item.label !== "string" || !item.label.trim()) throw new Error("Each item needs a label.");
      if (!item.payload || typeof item.payload !== "object" || Array.isArray(item.payload)) throw new Error("Each item needs a payload object.");
    }
  }
  return patch;
}
export function fillRepairDraft(current, input, dirty, busy) {
  if (busy) throw new Error("Wait for the current request to finish.");
  const patch = validateRepairDraftPatch(input);
  const changed = Object.keys(patch).some(key => patch[key] !== current[key]);
  if (dirty && changed) throw new Error("The import form has unsaved edits. Keep or clear those edits before replacing the draft.");
  return { ...current, ...patch };
}
