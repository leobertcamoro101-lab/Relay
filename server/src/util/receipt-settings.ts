// Tells the websocket server that someone changed "Send read receipts", so the
// people in their rooms see the change at once instead of at the next event.
// (The REST controller cannot import the websocket server, so they meet here.)
type Listener = (userId: string) => void;

let listener: Listener | null = null;

export const onReceiptSettingChanged = (fn: Listener | null): void => {
  listener = fn;
};

export const emitReceiptSettingChanged = (userId: string): void => {
  try {
    listener?.(userId);
  } catch {
    /* best effort: never fail the request */
  }
};
