import { useEffect, useState } from "react";
import { useSession } from "./session";

export function useResource<T>(path: string | null, fixture: T) {
  const { session } = useSession();
  const [state, setState] = useState<{
    data?: T;
    error?: unknown;
    loading: boolean;
    at?: Date;
    source?: string | null;
    session?: typeof session;
  }>({ loading: true });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, source: path, session });
    if (!path || !session) return () => controller.abort();
    if (session.preview) {
      setState({
        data: fixture,
        loading: false,
        at: new Date(),
        source: path,
        session,
      });
      return () => controller.abort();
    }
    session.api?.request<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted)
          setState({
            data,
            loading: false,
            at: new Date(),
            source: path,
            session,
          });
      },
      (error) => {
        if (!controller.signal.aborted)
          setState({ error, loading: false, source: path, session });
      },
    );
    return () => controller.abort();
  }, [path, session, revision, fixture]);
  const visible: typeof state =
    state.source === path && state.session === session
      ? state
      : { loading: true };
  return { ...visible, refresh: () => setRevision((v) => v + 1) };
}
