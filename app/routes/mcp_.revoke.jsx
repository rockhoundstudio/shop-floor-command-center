// Proposed NEW app/routes/mcp_.revoke.jsx
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";
export const loader = ({ request }) => dispatchGateway("revoke", request);
export const action = ({ request }) => dispatchGateway("revoke", request);