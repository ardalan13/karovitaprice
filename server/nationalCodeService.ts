import { db, User, normalizeNationalCodeInput, NATIONAL_CODE_TAKEN_MESSAGE } from './db';

export { normalizeNationalCodeInput, NATIONAL_CODE_TAKEN_MESSAGE };

export function findNationalCodeConflict(code: string | null | undefined, excludeUserId?: number): User | null {
  const normalized = normalizeNationalCodeInput(code);
  if (!normalized) return null;
  return (
    db.users.find(
      (u) => !u.deleted_at && u.id !== excludeUserId && normalizeNationalCodeInput(u.national_code) === normalized
    ) || null
  );
}

/** بررسی پیش از ذخیره: در صورت تکراری بودن، پیام فارسی مشخص برمی‌گردد */
export function assertNationalCodeAvailable(
  code: string | null | undefined,
  excludeUserId?: number
): { ok: true; code: string | null } | { ok: false; message: string } {
  const normalized = normalizeNationalCodeInput(code);
  if (!normalized) return { ok: true, code: null };
  const conflict = findNationalCodeConflict(normalized, excludeUserId);
  if (conflict) return { ok: false, message: NATIONAL_CODE_TAKEN_MESSAGE };
  return { ok: true, code: normalized };
}

/* one-time migration: normalizes codes and clears duplicates (lowest id keeps) */
export function dedupeNationalCodes(): { duplicates: number } {
  if (db.appliedMigrations?.national_code_unique_v1) return { duplicates: 0 };

  let duplicates = 0;
  const seen = new Set<string>();

  for (const user of [...db.users].sort((a, b) => a.id - b.id)) {
    const normalized = normalizeNationalCodeInput(user.national_code);
    user.national_code = normalized || null;
    if (!normalized || user.deleted_at) continue;
    if (seen.has(normalized)) {
      user.national_code = null;
      duplicates++;
      continue;
    }
    seen.add(normalized);
  }

  db.appliedMigrations = { ...(db.appliedMigrations || {}), national_code_unique_v1: true };
  db.saveToFile();
  if (duplicates > 0) {
    console.warn(`[DB Migration] duplicate national codes cleared from ${duplicates} user(s)`);
  }
  return { duplicates };
}
