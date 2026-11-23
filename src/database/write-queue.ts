// Serialize application database access, including reads: uncommitted cloud or
// draft transactions must never escape into the UI or an outgoing sync snapshot.
// This also covers web, where exclusive transactions are unavailable.
let tail: Promise<unknown> = Promise.resolve();
export function serializeWrite<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work);
  tail = result.catch(() => undefined);
  return result;
}
