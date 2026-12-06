// Types for src/carry-over.test.ts, which checks the forward page's encoder.
export function forwardURL(location: { pathname: string; search: string; hash: string }, site: string): string;
export function carryHash(storage: Pick<Storage, "length" | "key" | "getItem">): string;
export function forwardPage(site?: string, name?: string): string;
export function writeOldAddress(dir: string): Promise<void>;
