import { createBrowserRouter, type RouteObject } from "react-router-dom";
import RootLayout from "../Navigation/RootLayout";
import RedirectIfAuthenticated from "../Navigation/RedirectIfAuthenticated";
import RequireAuth from "../Navigation/RequireAuth";
import RouteErrorBoundary from "../components/RouteErrorBoundary";
import LoadingSpinner from "../components/LoadingSpinner";

// Each page is its own chunk, downloaded only when someone visits it. The
// login page no longer ships the chat app, and the chat page no longer ships
// the profile and password forms (react-hook-form and friends).
//
// `lazy` runs before the route renders, so the guards (RequireAuth etc.) stay
// eagerly loaded: they are tiny and need to run immediately.

const routes: RouteObject[] = [
  {
    path: "/",
    element: <RootLayout />,
    errorElement: <RouteErrorBoundary />,
    // Shown during the very first load while a page's chunk is downloading.
    hydrateFallbackElement: (
      <div className="h-dvh flex items-center justify-center bg-relay-bg">
        <LoadingSpinner />
      </div>
    ),
    children: [
      {
        index: true,
        lazy: async () => {
          const { default: Login } = await import("../pages/guest/Login");
          return {
            element: (
              <RedirectIfAuthenticated>
                <Login />
              </RedirectIfAuthenticated>
            ),
          };
        },
      },
      {
        path: "signup",
        lazy: async () => ({ Component: (await import("../pages/guest/Signup")).default }),
      },
      {
        path: "forgot-password",
        lazy: async () => ({ Component: (await import("../pages/guest/ForgotPassword")).default }),
      },
      {
        path: "reset-password/:token",
        lazy: async () => ({ Component: (await import("../pages/guest/ResetPassword")).default }),
      },
      {
        path: "relay",
        lazy: async () => {
          const { default: ChatInterface } = await import("../pages/authenticated/ChatInterface");
          return {
            element: (
              <RequireAuth>
                <ChatInterface />
              </RequireAuth>
            ),
          };
        },
      },
      {
        path: "profile",
        lazy: async () => {
          const { default: Profile } = await import("../pages/authenticated/Profile");
          return {
            element: (
              <RequireAuth>
                <Profile />
              </RequireAuth>
            ),
          };
        },
      },
      {
        path: "profile/edit",
        lazy: async () => {
          const { default: EditProfile } = await import("../pages/authenticated/EditProfile");
          return {
            element: (
              <RequireAuth>
                <EditProfile />
              </RequireAuth>
            ),
          };
        },
      },
      {
        path: "profile/change-password",
        lazy: async () => {
          const { default: ChangePassword } = await import("../pages/authenticated/ChangePassword");
          return {
            element: (
              <RequireAuth>
                <ChangePassword />
              </RequireAuth>
            ),
          };
        },
      },
    ],
  },
];

const router = createBrowserRouter(routes);

export default router;
