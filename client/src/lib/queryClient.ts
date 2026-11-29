import { QueryClient, QueryFunction } from "@tanstack/react-query";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

// Cache for CSRF token to avoid multiple requests
let csrfTokenCache: string | null = null;

export function clearCSRFTokenCache() {
  csrfTokenCache = null;
}

async function getCSRFToken(): Promise<string> {
  if (csrfTokenCache) {
    return csrfTokenCache;
  }

  try {
    const res = await fetch("/api/csrf-token", {
      credentials: "include",
    });

    if (!res.ok) {
      throw new Error("Failed to get CSRF token");
    }

    const data = await res.json();
    csrfTokenCache = data.csrfToken;
    return data.csrfToken;
  } catch (error) {
    console.error("Failed to get CSRF token:", error);
    throw error;
  }
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const headers: HeadersInit = {};

  // Add Content-Type for requests with body
  if (data) {
    headers["Content-Type"] = "application/json";
  }

  // Add CSRF token for state-changing methods
  if (["POST", "PUT", "DELETE", "PATCH"].includes(method.toUpperCase())) {
    try {
      const csrfToken = await getCSRFToken();
      headers["x-csrf-token"] = csrfToken;
    } catch (error) {
      console.error("Failed to get CSRF token for request:", error);
      // Reset cache and try once more
      csrfTokenCache = null;
      try {
        const csrfToken = await getCSRFToken();
        headers["x-csrf-token"] = csrfToken;
      } catch (retryError) {
        console.error("Failed to get CSRF token on retry:", retryError);
        throw retryError;
      }
    }
  }

  const res = await fetch(url, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  // If we get a 403 (likely CSRF failure), reset token cache and try once more
  if (res.status === 403 && ["POST", "PUT", "DELETE", "PATCH"].includes(method.toUpperCase())) {
    console.log("Got 403, retrying request with new CSRF token");
    csrfTokenCache = null;
    const newHeaders = { ...headers };
    try {
      const newToken = await getCSRFToken();
      newHeaders["x-csrf-token"] = newToken;
      const retryRes = await fetch(url, {
        method,
        headers: newHeaders,
        body: data ? JSON.stringify(data) : undefined,
        credentials: "include",
      });
      await throwIfResNotOk(retryRes);
      return retryRes;
    } catch (retryError) {
      console.error("Retry failed:", retryError);
      // Fall through to original error if retry fails
    }
  }

  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
    async ({ queryKey }) => {
      const res = await fetch(queryKey.join("/") as string, {
        credentials: "include",
      });

      if (unauthorizedBehavior === "returnNull" && res.status === 401) {
        return null;
      }

      await throwIfResNotOk(res);
      return await res.json();
    };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
