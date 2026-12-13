// Proposed NEW app/routes/mcp_.authorize.jsx
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";
export const loader = ({ request }) => dispatchGateway("authorize", request);
export const action = ({ request }) => dispatchGateway("authorize", request);