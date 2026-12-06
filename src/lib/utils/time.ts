/** Current time as an ISO string (kept out of .svelte.ts so Date is not mistaken for state). */
export const nowIso = () => new Date().toISOString();
