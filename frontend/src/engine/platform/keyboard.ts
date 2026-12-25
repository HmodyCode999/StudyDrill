/**
 * Layout-independent keyboard shortcut matching utilities.
 * Handles both English and Arabic Windows keyboard layouts seamlessly via
 * physical `event.code` with safe `event.key` fallbacks (for synthetic/virtual keys).
 */

function parseUnicodeDigit(key: string): number | null {
  if (key.length !== 1) return null;
  const codePoint = key.charCodeAt(0);
  // Arabic-Indic digits U+0661..U+0669
  if (codePoint >= 0x0661 && codePoint <= 0x0669) {
    return codePoint - 0x0660;
  }
  // Extended Arabic-Indic digits U+06F1..U+06F9
  if (codePoint >= 0x06f1 && codePoint <= 0x06f9) {
    return codePoint - 0x06f0;
  }
  return null;
}

/** Returns true if the event originated inside an editable text field. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"]'));
}

/**
 * Returns true when a blocking modal dialog is currently open.
 * Ignores non-modal hover popovers (such as the streak progression preview card)
 * so hovering the HUD never silently disables session shortcuts.
 */
export function hasBlockingDialog(): boolean {
  if (typeof document === 'undefined') return false;
  const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
  for (const el of Array.from(dialogs)) {
    if (el.getAttribute('data-non-blocking-dialog') === 'true') continue;
    return true;
  }
  return false;
}

/**
 * Matches a keyboard shortcut regardless of active OS keyboard layout (Arabic or English).
 * Checks physical `event.code` first, then falls back to `event.key.toLowerCase()`.
 */
export function matchesShortcutKey(
  event: KeyboardEvent,
  physicalCode: string,
  latinKey: string
): boolean {
  if (event.code === physicalCode) return true;
  if (event.key.toLowerCase() === latinKey.toLowerCase()) return true;
  return false;
}

/**
 * Extracts a 1-based option digit (1..max) from number row (`Digit1`), numpad (`Numpad1`),
 * ASCII digits (`'1'`), or Arabic-Indic digits (`U+0661..U+0669`). Returns null if out of range.
 */
export function parseOptionDigit(event: KeyboardEvent, max = 8): number | null {
  let digit: number | null = null;

  if (/^Digit[1-9]$/.test(event.code)) {
    digit = Number(event.code.slice(5));
  } else if (/^Numpad[1-9]$/.test(event.code)) {
    digit = Number(event.code.slice(6));
  } else if (/^[1-9]$/.test(event.key)) {
    digit = Number(event.key);
  } else {
    digit = parseUnicodeDigit(event.key);
  }

  if (digit === null || digit < 1 || digit > max) return null;
  return digit;
}
