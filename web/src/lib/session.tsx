import { createContext, useContext, useState, type ReactNode } from "react";
import type { User } from "@firebase/auth";
import { ApiClient } from "./api";
import { logout } from "./auth";

type Session = {
  api: ApiClient | null;
  preview: boolean;
  seller: string;
  uid: string;
};
const Context = createContext<{
  session: Session | null;
  jobs: string[];
  trackJob: (id: string) => void;
  start: (user: User, seller: string) => void;
  preview: () => void;
  end: () => Promise<void>;
}>({
  session: null,
  jobs: [],
  trackJob() {},
  start() {},
  preview() {},
  async end() {},
});
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [jobs, setJobs] = useState<string[]>([]);
  const start = (user: User, seller: string) => {
    const origin = (
      import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
    ).replace(/\/$/, "");
    const url = new URL(origin);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      (url.protocol !== "https:" &&
        !(
          import.meta.env.DEV &&
          ["localhost", "127.0.0.1"].includes(url.hostname)
        ))
    )
      throw new Error("API must be HTTPS, or loopback HTTP in development.");
    setJobs([]);
    setSession({
      api: new ApiClient(origin, seller, () => user.getIdToken()),
      seller,
      uid: user.uid,
      preview: false,
    });
  };
  return (
    <Context.Provider
      value={{
        session,
        jobs,
        trackJob: (id) =>
          setJobs((values) =>
            [id, ...values.filter((value) => value !== id)].slice(0, 20),
          ),
        start,
        preview: () => {
          setJobs([]);
          if (import.meta.env.DEV)
            setSession({
              api: null,
              seller: "Amina’s Bakery",
              uid: "synthetic-preview",
              preview: true,
            });
        },
        end: async () => {
          setJobs([]);
          setSession(null);
          await logout();
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useSession = () => useContext(Context);
