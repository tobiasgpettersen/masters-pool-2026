import { history } from "../shared/fun";
self.onmessage = (e: MessageEvent) => {
  const { id, snap, entries, ids } = e.data;
  self.postMessage({ id, result: history(snap, entries, ids) });
};
