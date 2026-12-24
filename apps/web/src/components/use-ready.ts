import { useSyncExternalStore } from "react";

const never = () => () => {};

/** False in the server's HTML and true once the page can respond, so early typing is never thrown away. */
export const useReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
