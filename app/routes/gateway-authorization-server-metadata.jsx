// Proposed NEW app/routes/gateway-authorization-server-metadata.jsx
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";
export const loader = ({ request }) => dispatchGateway("serverMetadata", request);
export const action = ({ request }) => dispatchGateway("serverMetadata", request);
