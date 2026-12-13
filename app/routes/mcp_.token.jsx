// Proposed NEW app/routes/mcp_.token.jsx
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";
export const loader = ({ request }) => dispatchGateway("token", request);
export const action = ({ request }) => dispatchGateway("token", request);