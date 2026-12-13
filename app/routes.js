import { flatRoutes } from "@react-router/fs-routes";

const filesystemRoutes = await flatRoutes({
  ignoredRouteFiles: [
    "routes/gateway-authorization-server-metadata.jsx",
    "routes/gateway-protected-resource-metadata.jsx",
  ],
});

export default [
  ...filesystemRoutes,
  {
    id: "gateway-authorization-server-metadata",
    path: ".well-known/oauth-authorization-server",
    file: "routes/gateway-authorization-server-metadata.jsx",
  },
  {
    id: "gateway-protected-resource-metadata",
    path: ".well-known/oauth-protected-resource",
    file: "routes/gateway-protected-resource-metadata.jsx",
  },
];