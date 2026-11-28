/**
 * The signed-in account in our database. A brand-new one arrives by webhook a
 * moment after sign-up, so a missing account is asked for again.
 */
export async function fetchCurrentAccount(attempts = 5, delayMs = 500): Promise<{ _id: string } | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs * 2 ** (attempt - 1)));
    }
    try {
      const response = await fetch('/api/user/me');
      if (response.ok) return await response.json();
    } catch {
      // Connection lost: try again
    }
  }
  return null;
}
