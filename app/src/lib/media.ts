import { useSyncExternalStore } from "react";

const phone = window.matchMedia("(max-width: 767px)");

function subscribe(listener: () => void) {
  phone.addEventListener("change", listener);
  return () => phone.removeEventListener("change", listener);
}

export const useIsPhone = () => useSyncExternalStore(subscribe, () => phone.matches);
