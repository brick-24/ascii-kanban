import { createFileRoute, Outlet } from "@tanstack/react-router";

// Auth guard bypassed: users go straight to /board without signing in.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: () => <Outlet />,
});
