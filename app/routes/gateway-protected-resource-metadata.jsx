// Proposed NEW app/routes/gateway-protected-resource-metadata.jsx
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";
export const loader = ({ request }) => dispatchGateway("resourceMetadata", request);
export const action = ({ request }) => dispatchGateway("resourceMetadata", request);
