/** Prevent a fresh device from writing its empty cache before cloud hydration. */
export class CloudSession {
  generation = 0;
  ownerId = '';
  token = '';
  ready = false;

  begin(ownerId: string, token: string) {
    this.ownerId = ownerId;
    this.token = token;
    this.ready = false;
    return ++this.generation;
  }

  isCurrent(generation: number) { return generation === this.generation; }
  finish(generation: number) {
    if (!this.isCurrent(generation)) return false;
    this.ready = true;
    return true;
  }
  fail(generation: number) {
    if (this.isCurrent(generation)) this.ready = false;
  }
  invalidate() { this.begin('', ''); }
  canPush(ownerId: string, token: string) {
    return this.ready && Boolean(ownerId && token) && this.ownerId === ownerId && this.token === token;
  }
}

export function cloudErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/401|jwt expired|invalid jwt|token.*expired/i.test(text))
    return 'Your cloud session has expired. Sign out and sign in again with the same Owner account.';
  if (/403|permission denied|row.level security/i.test(text))
    return 'The database denied access to this store. Check the Owner account and its database permissions.';
  return `Cloud data could not be loaded or saved. ${text}`;
}

/** Retain successful tables when another table is unavailable, and surface every failure. */
export async function readCloudTable<T>(name: string, read: () => Promise<T[]>, warnings: string[]): Promise<T[]> {
  try { return await read(); }
  catch (error) {
    warnings.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}
