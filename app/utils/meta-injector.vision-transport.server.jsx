// ==========================================================================
// ROCKHOUND STUDIO — BOUNDED INLINE IMAGE VERIFICATION & SINGLE-ATTEMPT VISION TRANSPORT
// File: app/utils/meta-injector.vision-transport.server.jsx
//
// Purpose-isolated low-level server transport seam: zero retries, zero URL API
// keys, zero stone-staging side effects, zero binary/base64/prompt/key leaks,
// and zero import-time execution or network activity.
// ==========================================================================

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

const SINGLE_ATTEMPT_VISION_MODEL_ID = "gemini-4-hydrogen";
const SINGLE_ATTEMPT_VISION_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent";

const SINGLE_ATTEMPT_VISION_TIMEOUT_MS = 30000;
const SINGLE_ATTEMPT_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const SINGLE_ATTEMPT_MAX_IMAGE_DIMENSION_PX = 8192;
const SINGLE_ATTEMPT_MAX_IMAGE_PIXELS = 16777216;
const SINGLE_ATTEMPT_MAX_PROMPT_UTF8_BYTES = 64 * 1024;
const SINGLE_ATTEMPT_MAX_RESPONSE_UTF8_BYTES = 512 * 1024;

const ALLOWED_SINGLE_ATTEMPT_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp"
]);

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf
]);

const SAFE_TOKEN_SHAPE_REGEX = /^[A-Za-z0-9._:-]{1,96}$/;

const INLINE_VISION_SECRET_PATTERNS = Object.freeze([
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/i,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bshpat_[a-fA-F0-9]{24,}\b/,
  /\bshpca_[a-fA-F0-9]{24,}\b/,
  /\bshpss_[a-fA-F0-9]{24,}\b/,
  /\bshpua_[a-fA-F0-9]{24,}\b/,
  /\bshprt_[a-fA-F0-9]{24,}\b/,
  /\bbrtok_[A-Za-z0-9_-]{24,}\b/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9_]{24,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/i
]);

function isPlainVisionRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isAbortSignalLike(signal) {
  return Boolean(
    signal !== null &&
      typeof signal === "object" &&
      typeof signal.aborted === "boolean" &&
      typeof signal.addEventListener === "function" &&
      typeof signal.removeEventListener === "function"
  );
}

function containsInlineVisionSecrets(text, apiKeyToCheck = "") {
  if (typeof text !== "string" || text.length === 0) {
    return false;
  }
  if (
    typeof apiKeyToCheck === "string" &&
    apiKeyToCheck.trim().length >= 6 &&
    text.includes(apiKeyToCheck.trim())
  ) {
    return true;
  }
  for (let i = 0; i < INLINE_VISION_SECRET_PATTERNS.length; i += 1) {
    if (INLINE_VISION_SECRET_PATTERNS[i].test(text)) {
      return true;
    }
  }
  return false;
}

function sanitizeSafeMetadataToken(rawValue) {
  if (typeof rawValue !== "string") {
    return null;
  }
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.length > 96) {
    return null;
  }
  return SAFE_TOKEN_SHAPE_REGEX.test(trimmed) ? trimmed : null;
}

function createSanitizedVisionError(code, safeMessage, transportReceipt = null) {
  const err = new Error(safeMessage);
  err.name = "SingleAttemptVisionError";
  err.code = code;
  if (transportReceipt) {
    err.transportReceipt = transportReceipt;
  }
  return err;
}

function isValidPngColorBitDepth(colorType, bitDepth) {
  if (colorType === 0) {
    return (
      bitDepth === 1 ||
      bitDepth === 2 ||
      bitDepth === 4 ||
      bitDepth === 8 ||
      bitDepth === 16
    );
  }
  if (colorType === 2 || colorType === 4 || colorType === 6) {
    return bitDepth === 8 || bitDepth === 16;
  }
  if (colorType === 3) {
    return bitDepth === 1 || bitDepth === 2 || bitDepth === 4 || bitDepth === 8;
  }
  return false;
}

function isAsciiPngChunkType(bytes, offset) {
  for (let i = 0; i < 4; i += 1) {
    const c = bytes[offset + i];
    const isUpper = c >= 0x41 && c <= 0x5a;
    const isLower = c >= 0x61 && c <= 0x7a;
    if (!isUpper && !isLower) {
      return false;
    }
  }
  return true;
}

function parseAndVerifyPngDimensions(bytes) {
  // Minimum valid PNG: 8-byte signature + 25-byte IHDR + >=13-byte IDAT + 12-byte IEND = 58 bytes
  if (bytes.length < 58) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_png",
      "PNG image buffer is truncated below minimum valid container length."
    );
  }

  const ihdrLen = bytes.readUInt32BE(8);
  const ihdrType = bytes.subarray(12, 16).toString("ascii");
  if (ihdrLen !== 13 || ihdrType !== "IHDR") {
    throw createSanitizedVisionError(
      "malformed_or_truncated_png",
      "PNG image buffer is missing a valid leading 13-byte IHDR chunk."
    );
  }

  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width === 0 || height === 0 || width > 0x7fffffff || height > 0x7fffffff) {
    throw createSanitizedVisionError(
      "invalid_image_dimensions",
      "PNG IHDR declared zero or out-of-range dimensions."
    );
  }

  const bitDepth = bytes[24];
  const colorType = bytes[25];
  const compressionMethod = bytes[26];
  const filterMethod = bytes[27];
  const interlaceMethod = bytes[28];

  if (
    !isValidPngColorBitDepth(colorType, bitDepth) ||
    compressionMethod !== 0 ||
    filterMethod !== 0 ||
    (interlaceMethod !== 0 && interlaceMethod !== 1)
  ) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_png",
      "PNG IHDR contains unsupported color, compression, filter, or interlace parameters."
    );
  }

  let offset = 8;
  let sawIdatPayload = false;
  let sawIend = false;

  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_png",
        "PNG chunk header is truncated."
      );
    }

    const chunkLen = bytes.readUInt32BE(offset);
    if (chunkLen > 0x7fffffff || offset + 12 + chunkLen > bytes.length) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_png",
        "PNG chunk payload extends past the end of the image buffer."
      );
    }

    if (!isAsciiPngChunkType(bytes, offset + 4)) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_png",
        "PNG chunk header contains an invalid chunk type identifier."
      );
    }

    const chunkType = bytes.subarray(offset + 4, offset + 8).toString("ascii");
    if (offset > 8 && chunkType === "IHDR") {
      throw createSanitizedVisionError(
        "malformed_or_truncated_png",
        "PNG image buffer contains a duplicate IHDR chunk."
      );
    }

    if (chunkType === "IDAT" && chunkLen > 0) {
      sawIdatPayload = true;
    }

    if (chunkType === "IEND") {
      if (chunkLen !== 0 || offset + 12 !== bytes.length || !sawIdatPayload) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_png",
          "PNG IEND chunk is malformed, missing image data, or followed by trailing bytes."
        );
      }
      sawIend = true;
      break;
    }

    offset += 12 + chunkLen;
  }

  if (!sawIend || !sawIdatPayload) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_png",
      "PNG image buffer is truncated before a complete IDAT/IEND sequence."
    );
  }

  return { width, height };
}

function parseAndVerifyJpegDimensions(bytes) {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes[bytes.length - 2] !== 0xff ||
    bytes[bytes.length - 1] !== 0xd9
  ) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_jpeg",
      "JPEG image buffer is truncated or missing required SOI/EOI markers."
    );
  }

  let offset = 2;
  let width = 0;
  let height = 0;
  let sawSof = false;
  let sawSos = false;

  while (offset < bytes.length - 2) {
    if (bytes[offset] !== 0xff) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_jpeg",
        "JPEG marker stream is misaligned or corrupted."
      );
    }

    while (offset < bytes.length - 2 && bytes[offset] === 0xff) {
      offset += 1;
    }

    if (offset >= bytes.length - 2) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_jpeg",
        "JPEG marker header is truncated."
      );
    }

    const marker = bytes[offset];
    offset += 1;

    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_jpeg",
        "JPEG header stream contains an invalid or premature SOI/EOI/stuffed byte."
      );
    }

    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    if (offset + 2 > bytes.length - 2) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_jpeg",
        "JPEG segment length field is truncated."
      );
    }

    const segLen = bytes.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > bytes.length - 2) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_jpeg",
        "JPEG segment extends past the end of the image buffer."
      );
    }

    if (JPEG_SOF_MARKERS.has(marker)) {
      if (segLen < 8) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_jpeg",
          "JPEG SOF segment is shorter than minimum header size."
        );
      }
      const samplePrecision = bytes[offset + 2];
      const sofHeight = bytes.readUInt16BE(offset + 3);
      const sofWidth = bytes.readUInt16BE(offset + 5);
      const componentCount = bytes[offset + 7];

      if (
        samplePrecision === 0 ||
        sofWidth === 0 ||
        sofHeight === 0 ||
        componentCount < 1 ||
        componentCount > 4 ||
        segLen !== 8 + componentCount * 3
      ) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_jpeg",
          "JPEG SOF frame header contains invalid dimensions or component descriptors."
        );
      }

      width = sofWidth;
      height = sofHeight;
      sawSof = true;
    } else if (marker === 0xda) {
      if (!sawSof || segLen < 6) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_jpeg",
          "JPEG SOS scan marker appeared before a valid SOF frame header."
        );
      }
      const scanDataStart = offset + segLen;
      if (scanDataStart >= bytes.length - 2) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_jpeg",
          "JPEG SOS scan contains zero compressed image bytes before EOI."
        );
      }
      sawSos = true;
      break;
    }

    offset += segLen;
  }

  if (!sawSof || !sawSos || width <= 0 || height <= 0) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_jpeg",
      "JPEG image buffer did not contain a complete SOF and SOS frame sequence."
    );
  }

  return { width, height };
}

function isPrintableRiffFourCC(bytes, offset) {
  for (let i = 0; i < 4; i += 1) {
    const c = bytes[offset + i];
    if (c < 0x20 || c > 0x7e) {
      return false;
    }
  }
  return true;
}

function parseVp8LossyKeyframeDimensions(bytes, dataOffset, chunkSize) {
  if (chunkSize < 10 || dataOffset + 10 > bytes.length) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP VP8 lossy chunk is shorter than minimum 10-byte frame header."
    );
  }
  const isInterframe = bytes[dataOffset] % 2 !== 0;
  if (
    isInterframe ||
    bytes[dataOffset + 3] !== 0x9d ||
    bytes[dataOffset + 4] !== 0x01 ||
    bytes[dataOffset + 5] !== 0x2a
  ) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP VP8 lossy chunk is missing a valid keyframe start code."
    );
  }
  const width = bytes.readUInt16LE(dataOffset + 6) % 16384;
  const height = bytes.readUInt16LE(dataOffset + 8) % 16384;
  if (width <= 0 || height <= 0) {
    throw createSanitizedVisionError(
      "invalid_image_dimensions",
      "WebP VP8 keyframe declared zero width or height."
    );
  }
  return { width, height };
}

function parseVp8LosslessDimensions(bytes, dataOffset, chunkSize) {
  if (chunkSize < 5 || dataOffset + 5 > bytes.length) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP VP8L lossless chunk is shorter than minimum 5-byte header."
    );
  }
  if (bytes[dataOffset] !== 0x2f) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP VP8L lossless chunk is missing the 0x2F signature byte."
    );
  }
  const packed = bytes.readUInt32LE(dataOffset + 1);
  const version = Math.floor(packed / 536870912);
  if (version !== 0) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP VP8L lossless chunk declared an unsupported bitstream version."
    );
  }
  const width = (packed % 16384) + 1;
  const height = (Math.floor(packed / 16384) % 16384) + 1;
  return { width, height };
}

function parseAndVerifyWebpDimensions(bytes) {
  if (bytes.length < 20) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP image buffer is shorter than minimum RIFF/WEBP container size."
    );
  }

  const riffPayloadBytes = bytes.readUInt32LE(4);
  if (riffPayloadBytes < 12 || 8 + riffPayloadBytes !== bytes.length) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP RIFF container size does not match actual buffer byte length."
    );
  }

  const firstFourCC = bytes.subarray(12, 16).toString("ascii");
  if (firstFourCC !== "VP8 " && firstFourCC !== "VP8L" && firstFourCC !== "VP8X") {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP container does not start with a supported VP8, VP8L, or VP8X chunk."
    );
  }

  let pos = 12;
  let width = 0;
  let height = 0;
  let isExtended = false;
  let bitstreamChunkCount = 0;

  while (pos < bytes.length) {
    if (pos + 8 > bytes.length || !isPrintableRiffFourCC(bytes, pos)) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_webp",
        "WebP RIFF subchunk header is truncated or malformed."
      );
    }

    const subFourCC = bytes.subarray(pos, pos + 4).toString("ascii");
    const subSize = bytes.readUInt32LE(pos + 4);
    const dataOffset = pos + 8;
    const paddedSubSize = subSize + (subSize % 2);

    if (dataOffset + subSize > bytes.length || dataOffset + paddedSubSize > bytes.length) {
      throw createSanitizedVisionError(
        "malformed_or_truncated_webp",
        "WebP RIFF subchunk extends past the end of the buffer."
      );
    }

    if (pos === 12 && subFourCC === "VP8X") {
      if (subSize !== 10) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_webp",
          "WebP VP8X header chunk must be exactly 10 bytes."
        );
      }
      const flags = bytes[dataOffset];
      const hasReservedBits = flags >= 64 || flags % 2 !== 0;
      const isAnimated = Math.floor(flags / 2) % 2 !== 0;
      if (
        hasReservedBits ||
        bytes[dataOffset + 1] !== 0 ||
        bytes[dataOffset + 2] !== 0 ||
        bytes[dataOffset + 3] !== 0
      ) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_webp",
          "WebP VP8X header contains non-zero reserved bits."
        );
      }
      if (isAnimated) {
        throw createSanitizedVisionError(
          "unsupported_animated_webp",
          "Animated WebP streams are not supported; a single static frame is required."
        );
      }

      width =
        1 +
        bytes[dataOffset + 4] +
        bytes[dataOffset + 5] * 256 +
        bytes[dataOffset + 6] * 65536;
      height =
        1 +
        bytes[dataOffset + 7] +
        bytes[dataOffset + 8] * 256 +
        bytes[dataOffset + 9] * 65536;
      isExtended = true;
    } else if (pos > 12 && subFourCC === "VP8X") {
      throw createSanitizedVisionError(
        "malformed_or_truncated_webp",
        "WebP container contains a misplaced duplicate VP8X chunk."
      );
    } else if (subFourCC === "VP8 ") {
      bitstreamChunkCount += 1;
      if (bitstreamChunkCount > 1) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_webp",
          "WebP container contains multiple image bitstream chunks."
        );
      }
      const dims = parseVp8LossyKeyframeDimensions(bytes, dataOffset, subSize);
      if (isExtended) {
        if (dims.width !== width || dims.height !== height) {
          throw createSanitizedVisionError(
            "malformed_or_truncated_webp",
            "WebP VP8 bitstream dimensions do not match VP8X canvas dimensions."
          );
        }
      } else {
        width = dims.width;
        height = dims.height;
      }
    } else if (subFourCC === "VP8L") {
      bitstreamChunkCount += 1;
      if (bitstreamChunkCount > 1) {
        throw createSanitizedVisionError(
          "malformed_or_truncated_webp",
          "WebP container contains multiple image bitstream chunks."
        );
      }
      const dims = parseVp8LosslessDimensions(bytes, dataOffset, subSize);
      if (isExtended) {
        if (dims.width !== width || dims.height !== height) {
          throw createSanitizedVisionError(
            "malformed_or_truncated_webp",
            "WebP VP8L bitstream dimensions do not match VP8X canvas dimensions."
          );
        }
      } else {
        width = dims.width;
        height = dims.height;
      }
    }

    pos = dataOffset + paddedSubSize;
  }

  if (pos !== bytes.length || bitstreamChunkCount !== 1 || width <= 0 || height <= 0) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_webp",
      "WebP container did not contain exactly one complete image bitstream chunk."
    );
  }

  return { width, height };
}

function sniffAndParseBoundedImageBytes(imageBuffer, declaredMimeType) {
  const isRealByteBuffer =
    Buffer.isBuffer(imageBuffer) ||
    (imageBuffer instanceof Uint8Array && imageBuffer.BYTES_PER_ELEMENT === 1);

  if (!isRealByteBuffer) {
    throw createSanitizedVisionError(
      "invalid_image_buffer_type",
      "imageBuffer must be a real Buffer or Uint8Array."
    );
  }

  const byteLength = imageBuffer.byteLength;
  if (!Number.isSafeInteger(byteLength) || byteLength <= 0) {
    throw createSanitizedVisionError(
      "empty_image_buffer",
      "imageBuffer cannot be empty."
    );
  }

  if (byteLength > SINGLE_ATTEMPT_MAX_IMAGE_BYTES) {
    throw createSanitizedVisionError(
      "image_buffer_too_large",
      `imageBuffer (${byteLength} bytes) exceeds maximum ${SINGLE_ATTEMPT_MAX_IMAGE_BYTES}-byte limit.`
    );
  }

  if (typeof declaredMimeType !== "string" || !declaredMimeType.trim()) {
    throw createSanitizedVisionError(
      "missing_declared_mime_type",
      'declaredMimeType is required ("image/png", "image/jpeg", or "image/webp").'
    );
  }

  const normalizedDeclaredMime = declaredMimeType.trim().toLowerCase();
  if (!ALLOWED_SINGLE_ATTEMPT_IMAGE_MIMES.has(normalizedDeclaredMime)) {
    throw createSanitizedVisionError(
      "unsupported_declared_mime_type",
      'declaredMimeType must be "image/png", "image/jpeg", or "image/webp".'
    );
  }

  const bytes = Buffer.isBuffer(imageBuffer)
    ? imageBuffer
    : Buffer.from(
        imageBuffer.buffer,
        imageBuffer.byteOffset,
        imageBuffer.byteLength
      );

  if (bytes.length < 12) {
    throw createSanitizedVisionError(
      "malformed_or_truncated_image",
      "Image buffer is shorter than minimum header signature length."
    );
  }

  let sniffedMimeType = null;
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    sniffedMimeType = "image/png";
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    sniffedMimeType = "image/jpeg";
  } else if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    sniffedMimeType = "image/webp";
  }

  if (!sniffedMimeType) {
    throw createSanitizedVisionError(
      "unsupported_or_corrupt_image_magic_bytes",
      "Image buffer magic bytes do not match a valid PNG, JPEG, or WebP signature."
    );
  }

  if (sniffedMimeType !== normalizedDeclaredMime) {
    throw createSanitizedVisionError(
      "image_mime_type_mismatch",
      `Image magic bytes (${sniffedMimeType}) do not match declaredMimeType (${normalizedDeclaredMime}).`
    );
  }

  let dimensions;
  if (sniffedMimeType === "image/png") {
    dimensions = parseAndVerifyPngDimensions(bytes);
  } else if (sniffedMimeType === "image/jpeg") {
    dimensions = parseAndVerifyJpegDimensions(bytes);
  } else {
    dimensions = parseAndVerifyWebpDimensions(bytes);
  }

  const { width, height } = dimensions;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > SINGLE_ATTEMPT_MAX_IMAGE_DIMENSION_PX ||
    height > SINGLE_ATTEMPT_MAX_IMAGE_DIMENSION_PX
  ) {
    throw createSanitizedVisionError(
      "invalid_image_dimensions",
      `Image dimensions (${width}x${height}) must be within 1..${SINGLE_ATTEMPT_MAX_IMAGE_DIMENSION_PX} pixels.`
    );
  }

  const pixelCount = width * height;
  if (
    !Number.isSafeInteger(pixelCount) ||
    pixelCount < 1 ||
    pixelCount > SINGLE_ATTEMPT_MAX_IMAGE_PIXELS
  ) {
    throw createSanitizedVisionError(
      "image_pixel_count_exceeded",
      `Image pixel count (${pixelCount}) exceeds maximum ${SINGLE_ATTEMPT_MAX_IMAGE_PIXELS} pixels.`
    );
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");

  return {
    bytes,
    metadata: Object.freeze({
      mimeType: sniffedMimeType,
      byteLength,
      width,
      height,
      pixelCount,
      sha256
    })
  };
}

/**
- Validates a raw PNG, JPEG, or WebP `Buffer` / `Uint8Array` against magic
- bytes, `declaredMimeType`, a strict 2 MiB ceiling, container framing,
- positive dimensions (`<= 8192 px`), and pixel count (`<= 16,777,216`).
- Returns frozen byte-free image metadata (`mimeType`, `byteLength`, `width`,
- `height`, `pixelCount`, `sha256`) or throws a sanitized error.
 */
export function sniffVerifiedInlineImageBuffer(imageBuffer, declaredMimeType) {
  return sniffAndParseBoundedImageBytes(imageBuffer, declaredMimeType).metadata;
}

async function readBoundedVisionResponseUtf8(response, maxBytes, signal) {
  const contentLengthHeader = response.headers.get("content-length");
  if (typeof contentLengthHeader === "string" && contentLengthHeader.trim() !== "") {
    const declaredBytes = Number.parseInt(contentLengthHeader.trim(), 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      if (response.body && typeof response.body.cancel === "function") {
        try {
          await response.body.cancel();
        } catch {
          // Ignore stream cancel error on oversize header rejection
        }
      }
      return {
        ok: false,
        exceededLimit: true,
        bytesRead: null,
        text: null
      };
    }
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    const arrBuf = await response.arrayBuffer();
    const buf = Buffer.from(arrBuf);
    if (buf.byteLength > maxBytes) {
      return {
        ok: false,
        exceededLimit: true,
        bytesRead: buf.byteLength,
        text: null
      };
    }
    return {
      ok: true,
      exceededLimit: false,
      bytesRead: buf.byteLength,
      text: buf.toString("utf8")
    };
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  let streamDone = false;

  try {
    while (!streamDone) {
      if (signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancel error on abort
        }
        const abortErr = new Error("Aborted while reading provider response stream.");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      const { done, value } = await reader.read();
      if (done) {
        streamDone = true;
        break;
      }
      if (!value) {
        continue;
      }

      const chunkBuf = Buffer.isBuffer(value)
        ? value
        : Buffer.from(value.buffer, value.byteOffset, value.byteLength);

      totalBytes += chunkBuf.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancel error on oversize cutoff
        }
        return {
          ok: false,
          exceededLimit: true,
          bytesRead: totalBytes,
          text: null
        };
      }

      chunks.push(chunkBuf);
    }
  } catch (err) {
    if (err && typeof err === "object") {
      err.partialResponseBytes = totalBytes > 0 ? totalBytes : null;
    }
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore reader lock release error
    }
  }

  const combined = Buffer.concat(chunks, totalBytes);
  return {
    ok: true,
    exceededLimit: false,
    bytesRead: totalBytes,
    text: combined.toString("utf8")
  };
}

function buildSafeVisionTransportReceipt({
  providerModelVersion = null,
  attemptCount = 0,
  dispatchAttempted = false,
  status = "rejected_pre_dispatch",
  httpStatus = null,
  finishReason = null,
  startedAtMs,
  responseBytes = null,
  dispatchedAt = null,
  abortedAfterDispatch = false,
  imageMetadata = null,
  promptUtf8Bytes = null
}) {
  const completedAtMs = Date.now();
  const elapsedMs = Math.max(0, completedAtMs - startedAtMs);
  const safeHttpStatus =
    typeof httpStatus === "number" && Number.isInteger(httpStatus)
      ? httpStatus
      : null;
  const safeResponseBytes =
    typeof responseBytes === "number" &&
    Number.isSafeInteger(responseBytes) &&
    responseBytes >= 0
      ? responseBytes
      : null;

  const providerReceiptStatus = !dispatchAttempted
    ? "not_dispatched"
    : safeHttpStatus !== null
      ? "http_response_received"
      : "unknown";

  const billingStatus = !dispatchAttempted ? "not_dispatched" : "unknown";

  const cancellationNote =
    dispatchAttempted && abortedAfterDispatch
      ? "Local abort or timeout ended waiting on this host; it does not unsend transmitted bytes or cancel provider execution or billing already begun."
      : null;

  return Object.freeze({
    model: SINGLE_ATTEMPT_VISION_MODEL_ID,
    providerModelVersion: sanitizeSafeMetadataToken(providerModelVersion),
    attemptCount: dispatchAttempted ? Math.max(1, attemptCount) : 0,
    maxAttempts: 1,
    retriesPerformed: 0,
    dispatchAttempted: Boolean(dispatchAttempted),
    status,
    httpStatus: safeHttpStatus,
    finishReason: sanitizeSafeMetadataToken(finishReason),
    elapsedMs,
    responseBytes: safeResponseBytes,
    dispatchedAt: dispatchAttempted ? dispatchedAt : null,
    completedAt: new Date(completedAtMs).toISOString(),
    abortedAfterDispatch: Boolean(dispatchAttempted && abortedAfterDispatch),
    providerReceiptStatus,
    billingStatus,
    cancellationNote,
    promptUtf8Bytes:
      typeof promptUtf8Bytes === "number" &&
      Number.isSafeInteger(promptUtf8Bytes) &&
      promptUtf8Bytes >= 0
        ? promptUtf8Bytes
        : null,
    imageMetadata: imageMetadata || null
  });
}

function extractStrictCandidateJsonText(candidate) {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return null;
  }

  const textPieces = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!isPlainVisionRecord(part)) {
      return null;
    }
    if (part.thought === true) {
      continue;
    }
    if (typeof part.text !== "string") {
      return null;
    }
    if (part.text.length > 0) {
      textPieces.push(part.text);
    }
  }

  if (textPieces.length === 0) {
    return null;
  }

  const joined = textPieces.join("").trim();
  return joined.length > 0 ? joined : null;
}

/**
- Executes strictly ONE bounded Gemini 2.5 Flash multimodal JSON request
- (`retries = 0`, `redirect: "error"`, `30000ms` timeout combined with optional
- external `AbortSignal`, `x-goog-api-key` header only, `<= 512 KiB` response
- stream ceiling). Resolves `{ parsedJson, transportReceipt }` ONLY on a
- complete, unblocked, untruncated plain JSON-object model result; rejects with
- a sanitized `SingleAttemptVisionError` otherwise.
 */
export async function invokeSingleAttemptGeminiVisionJson(rawOptions = {}) {
  const startedAtMs = Date.now();

  if (!isPlainVisionRecord(rawOptions)) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch"
    });
    throw createSanitizedVisionError(
      "invalid_vision_options",
      "Options object is required for invokeSingleAttemptGeminiVisionJson.",
      receipt
    );
  }

  const { imageBuffer, declaredMimeType, promptText, signal } = rawOptions;

  if (signal !== undefined && signal !== null && !isAbortSignalLike(signal)) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch"
    });
    throw createSanitizedVisionError(
      "invalid_abort_signal",
      "signal must be a valid AbortSignal instance when provided.",
      receipt
    );
  }

  if (signal?.aborted) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch"
    });
    throw createSanitizedVisionError(
      "aborted_before_dispatch",
      "Vision request was already aborted before dispatch; zero bytes were sent.",
      receipt
    );
  }

  const rawApiKey = process.env.GEMINI_API_KEY;
  if (typeof rawApiKey !== "string" || rawApiKey.trim().length === 0) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch"
    });
    throw createSanitizedVisionError(
      "missing_gemini_api_key",
      "GEMINI_API_KEY is not configured in server environment variables.",
      receipt
    );
  }
  const apiKey = rawApiKey.trim();

  if (typeof promptText !== "string" || promptText.trim().length === 0) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch"
    });
    throw createSanitizedVisionError(
      "blank_prompt_rejected",
      "promptText must be a non-empty string.",
      receipt
    );
  }

  const promptUtf8Bytes = Buffer.byteLength(promptText, "utf8");
  if (promptUtf8Bytes > SINGLE_ATTEMPT_MAX_PROMPT_UTF8_BYTES) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch",
      promptUtf8Bytes
    });
    throw createSanitizedVisionError(
      "prompt_too_large",
      `promptText (${promptUtf8Bytes} UTF-8 bytes) exceeds maximum ${SINGLE_ATTEMPT_MAX_PROMPT_UTF8_BYTES}-byte limit.`,
      receipt
    );
  }

  if (containsInlineVisionSecrets(promptText, apiKey)) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch",
      promptUtf8Bytes
    });
    throw createSanitizedVisionError(
      "sensitive_material_in_prompt_rejected",
      "promptText contains recognizable credential material and was rejected before dispatch.",
      receipt
    );
  }

  let verifiedImage;
  try {
    verifiedImage = sniffAndParseBoundedImageBytes(imageBuffer, declaredMimeType);
  } catch (imgErr) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch",
      promptUtf8Bytes
    });
    throw createSanitizedVisionError(
      imgErr && typeof imgErr.code === "string"
        ? imgErr.code
        : "invalid_image_input",
      imgErr && typeof imgErr.message === "string"
        ? imgErr.message
        : "Image input failed pre-dispatch verification.",
      receipt
    );
  }

  const imageMetadata = verifiedImage.metadata;

  let serializedRequestBody;
  try {
    const base64ImageData = verifiedImage.bytes.toString("base64");
    serializedRequestBody = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            { text: promptText },
            {
              inlineData: {
                mimeType: imageMetadata.mimeType,
                data: base64ImageData
              }
            }
          ]
        }
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1
      }
    });
  } catch {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch",
      imageMetadata,
      promptUtf8Bytes
    });
    throw createSanitizedVisionError(
      "request_serialization_failed",
      "Failed to serialize Gemini Vision request payload.",
      receipt
    );
  }

  if (signal?.aborted) {
    const receipt = buildSafeVisionTransportReceipt({
      startedAtMs,
      status: "rejected_pre_dispatch",
      imageMetadata,
      promptUtf8Bytes
    });
    throw createSanitizedVisionError(
      "aborted_before_dispatch",
      "Vision request was aborted before dispatch; zero bytes were sent.",
      receipt
    );
  }

  const combinedController = new AbortController();
  let abortedByCaller = false;
  let timedOutLocal = false;

  const onExternalAbort = () => {
    abortedByCaller = true;
    try {
      combinedController.abort();
    } catch {
      // Ignore secondary abort error
    }
  };

  if (signal) {
    signal.addEventListener("abort", onExternalAbort, { once: true });
    if (signal.aborted) {
      signal.removeEventListener("abort", onExternalAbort);
      const receipt = buildSafeVisionTransportReceipt({
        startedAtMs,
        status: "rejected_pre_dispatch",
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "aborted_before_dispatch",
        "Vision request was aborted before dispatch; zero bytes were sent.",
        receipt
      );
    }
  }

  const timeoutHandle = setTimeout(() => {
    timedOutLocal = true;
    try {
      combinedController.abort();
    } catch {
      // Ignore secondary timeout abort error
    }
  }, SINGLE_ATTEMPT_VISION_TIMEOUT_MS);

  const dispatchedAt = new Date().toISOString();
  let observedHttpStatus = null;
  let observedResponseBytes = null;
  let observedModelVersion = null;
  let observedFinishReason = null;

  try {
    let response;
    try {
      response = await fetch(SINGLE_ATTEMPT_VISION_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-goog-api-key": apiKey
        },
        body: serializedRequestBody,
        redirect: "error",
        signal: combinedController.signal
      });
    } catch {
      const wasCallerAbort = Boolean(abortedByCaller || signal?.aborted);
      const wasTimeout = Boolean(!wasCallerAbort && timedOutLocal);
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: wasCallerAbort
          ? "aborted_after_dispatch"
          : wasTimeout
            ? "timed_out_after_dispatch"
            : "failed_transport_after_dispatch",
        httpStatus: null,
        startedAtMs,
        responseBytes: null,
        dispatchedAt,
        abortedAfterDispatch: wasCallerAbort || wasTimeout,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        wasCallerAbort
          ? "caller_aborted_after_dispatch"
          : wasTimeout
            ? "provider_request_timeout"
            : "provider_network_or_redirect_error",
        wasCallerAbort
          ? "Vision request was aborted by caller after dispatch; provider execution and billing state are unknown."
          : wasTimeout
            ? `Vision request timed out after ${SINGLE_ATTEMPT_VISION_TIMEOUT_MS}ms; provider execution and billing state are unknown.`
            : "Network transport or redirect error occurred after dispatching Vision request; provider state is unknown.",
        receipt
      );
    }

    observedHttpStatus =
      typeof response.status === "number" ? response.status : null;

    if (
      response.redirected ||
      (observedHttpStatus !== null &&
        observedHttpStatus >= 300 &&
        observedHttpStatus < 400)
    ) {
      if (response.body && typeof response.body.cancel === "function") {
        try {
          await response.body.cancel();
        } catch {
          // Ignore body cancel error on redirect rejection
        }
      }
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: "failed_http_status",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: null,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "provider_redirect_rejected",
        "Provider attempted an HTTP redirect, which is not permitted.",
        receipt
      );
    }

    let bodyRead;
    try {
      bodyRead = await readBoundedVisionResponseUtf8(
        response,
        SINGLE_ATTEMPT_MAX_RESPONSE_UTF8_BYTES,
        combinedController.signal
      );
    } catch (streamErr) {
      const partialBytes =
        streamErr &&
        typeof streamErr === "object" &&
        typeof streamErr.partialResponseBytes === "number"
          ? streamErr.partialResponseBytes
          : null;
      const wasCallerAbort = Boolean(abortedByCaller || signal?.aborted);
      const wasTimeout = Boolean(!wasCallerAbort && timedOutLocal);
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: wasCallerAbort
          ? "aborted_after_dispatch"
          : wasTimeout
            ? "timed_out_after_dispatch"
            : "failed_transport_after_dispatch",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: partialBytes,
        dispatchedAt,
        abortedAfterDispatch: wasCallerAbort || wasTimeout,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        wasCallerAbort
          ? "caller_aborted_after_dispatch"
          : wasTimeout
            ? "provider_request_timeout"
            : "provider_response_stream_error",
        wasCallerAbort
          ? "Vision response stream was aborted by caller after dispatch; provider billing state is unknown."
          : wasTimeout
            ? `Vision response stream timed out after ${SINGLE_ATTEMPT_VISION_TIMEOUT_MS}ms; provider billing state is unknown.`
            : "Failed while reading Gemini Vision HTTP response stream.",
        receipt
      );
    }

    observedResponseBytes = bodyRead.bytesRead;

    if (!bodyRead.ok || bodyRead.exceededLimit) {
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: "failed_transport_after_dispatch",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "provider_response_too_large",
        `Gemini Vision response exceeded maximum ${SINGLE_ATTEMPT_MAX_RESPONSE_UTF8_BYTES}-byte safety ceiling.`,
        receipt
      );
    }

    if (!response.ok) {
      const statusCodeLabel =
        observedHttpStatus !== null ? String(observedHttpStatus) : "unknown";
      const errCode =
        observedHttpStatus === 429
          ? "provider_http_429"
          : observedHttpStatus !== null && observedHttpStatus >= 500
            ? "provider_http_5xx"
            : "provider_http_4xx";
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: "failed_http_status",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        errCode,
        `Gemini Vision single-attempt request failed with HTTP ${statusCodeLabel}.`,
        receipt
      );
    }

    let envelope;
    try {
      envelope = JSON.parse(bodyRead.text);
    } catch {
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "invalid_provider_envelope_json",
        "Gemini Vision endpoint returned HTTP 2xx with malformed JSON.",
        receipt
      );
    }

    if (!isPlainVisionRecord(envelope) || envelope.error !== undefined) {
      const receipt = buildSafeVisionTransportReceipt({
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "invalid_provider_envelope_shape",
        "Gemini Vision response envelope was not a valid success JSON object.",
        receipt
      );
    }

    observedModelVersion = sanitizeSafeMetadataToken(envelope.modelVersion);

    if (
      isPlainVisionRecord(envelope.promptFeedback) &&
      envelope.promptFeedback.blockReason
    ) {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "provider_prompt_blocked",
        "Gemini Vision rejected or blocked the prompt before producing a candidate.",
        receipt
      );
    }

    if (
      !Array.isArray(envelope.candidates) ||
      envelope.candidates.length === 0 ||
      !isPlainVisionRecord(envelope.candidates[0])
    ) {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "provider_missing_candidates",
        "Gemini Vision response contained zero candidates.",
        receipt
      );
    }

    const primaryCandidate = envelope.candidates[0];
    observedFinishReason = sanitizeSafeMetadataToken(
      primaryCandidate.finishReason
    );

    if (observedFinishReason !== "STOP") {
      const isMaxTokens = observedFinishReason === "MAX_TOKENS";
      const isBlockedReason =
        observedFinishReason === "SAFETY" ||
        observedFinishReason === "RECITATION" ||
        observedFinishReason === "BLOCKLIST" ||
        observedFinishReason === "PROHIBITED_CONTENT" ||
        observedFinishReason === "SPII" ||
        observedFinishReason === "IMAGE_SAFETY";
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        finishReason: observedFinishReason,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        isMaxTokens
          ? "provider_candidate_truncated"
          : isBlockedReason
            ? "provider_candidate_blocked"
            : "provider_candidate_incomplete",
        isMaxTokens
          ? "Gemini Vision candidate output was truncated (finishReason: MAX_TOKENS)."
          : isBlockedReason
            ? `Gemini Vision candidate output was blocked (finishReason: ${observedFinishReason}).`
            : `Gemini Vision candidate did not finish cleanly with STOP (finishReason: ${observedFinishReason || "missing"}).`,
        receipt
      );
    }

    const strictModelJsonText = extractStrictCandidateJsonText(primaryCandidate);
    if (
      !strictModelJsonText ||
      !strictModelJsonText.startsWith("{") ||
      !strictModelJsonText.endsWith("}")
    ) {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        finishReason: observedFinishReason,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "invalid_model_json_object",
        "Gemini Vision candidate did not return a complete JSON-object text payload.",
        receipt
      );
    }

    if (containsInlineVisionSecrets(strictModelJsonText, apiKey)) {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        finishReason: observedFinishReason,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "sensitive_material_in_model_output",
        "Gemini Vision output contained recognizable credential material and was rejected.",
        receipt
      );
    }

    let parsedJson;
    try {
      parsedJson = JSON.parse(strictModelJsonText);
    } catch {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        finishReason: observedFinishReason,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "invalid_model_json_object",
        "Gemini Vision candidate text failed strict JSON parsing.",
        receipt
      );
    }

    if (!isPlainVisionRecord(parsedJson)) {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "rejected_provider_response",
        httpStatus: observedHttpStatus,
        finishReason: observedFinishReason,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "invalid_model_json_object",
        "Gemini Vision candidate JSON root must be a plain JSON object.",
        receipt
      );
    }

    if (abortedByCaller || signal?.aborted) {
      const receipt = buildSafeVisionTransportReceipt({
        providerModelVersion: observedModelVersion,
        attemptCount: 1,
        dispatchAttempted: true,
        status: "aborted_after_dispatch",
        httpStatus: observedHttpStatus,
        finishReason: observedFinishReason,
        startedAtMs,
        responseBytes: observedResponseBytes,
        dispatchedAt,
        abortedAfterDispatch: true,
        imageMetadata,
        promptUtf8Bytes
      });
      throw createSanitizedVisionError(
        "caller_aborted_after_dispatch",
        "Vision request was aborted by caller before result delivery; provider billing state is unknown.",
        receipt
      );
    }

    const transportReceipt = buildSafeVisionTransportReceipt({
      providerModelVersion: observedModelVersion,
      attemptCount: 1,
      dispatchAttempted: true,
      status: "completed",
      httpStatus: observedHttpStatus,
      finishReason: observedFinishReason,
      startedAtMs,
      responseBytes: observedResponseBytes,
      dispatchedAt,
      abortedAfterDispatch: false,
      imageMetadata,
      promptUtf8Bytes
    });

    return {
      parsedJson,
      transportReceipt
    };
  } finally {
    clearTimeout(timeoutHandle);
    if (signal) {
      try {
        signal.removeEventListener("abort", onExternalAbort);
      } catch {
        // Ignore abort listener cleanup error
      }
    }
  }
}