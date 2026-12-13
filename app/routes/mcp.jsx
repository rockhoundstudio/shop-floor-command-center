// Proposed NEW app/routes/mcp.jsx
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";
export const loader = ({ request }) => dispatchGateway("mcp", request);
export const action = ({ request }) => dispatchGateway("mcp", request);
