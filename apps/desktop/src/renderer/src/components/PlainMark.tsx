import React from 'react';
import { LockOpen } from 'lucide-react';

/** From this day on every app encrypts. */
const ENCRYPTED_SINCE = Date.UTC(2026, 11, 30);

/** Warns about a message that arrived readable for the server, although none should any more. */
export const PlainMark: React.FC<{ isSealed?: boolean; createdAt: number }> = ({
  isSealed,
  createdAt,
}) =>
  isSealed || createdAt < ENCRYPTED_SINCE ? null : (
    <span title="Bu mesaj şifresiz geldi" aria-label="Bu mesaj şifresiz geldi">
      <LockOpen className="h-3 w-3 text-amber-400" />
    </span>
  );
