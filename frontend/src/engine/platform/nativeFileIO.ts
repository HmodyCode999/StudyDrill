import { bridge, BridgeError, bridgeClient } from './bridgeClient';
import type { OpenTextDialogResult, SaveTextDialogResult } from '@/types';

/**
 * Save UTF-8 text via the native Windows PyWebView Save File dialog when running
 * inside the desktop host, with an automatic browser Blob download fallback.
 */
export async function saveTextFile(
  content: string,
  defaultFilename: string,
  fileTypes?: string[]
): Promise<SaveTextDialogResult> {
  if (bridgeClient.isBridgePresent()) {
    try {
      return await bridge.saveTextDialog(content, defaultFilename, fileTypes ?? null);
    } catch (err) {
      if (
        !(err instanceof BridgeError) ||
        (err.code !== 'NO_WINDOW' && err.code !== 'BRIDGE_UNAVAILABLE')
      ) {
        throw err;
      }
    }
  }

  // Fallback for standalone browser dev / preview mode
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { saved: false, cancelled: true, path: null, bytes_written: 0 };
  }

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = defaultFilename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    saved: true,
    cancelled: false,
    path: defaultFilename,
    bytes_written: blob.size,
  };
}

/**
 * Open a UTF-8 text file (.sdtf, .txt, .json) via the native Windows PyWebView
 * Open File dialog, with an automatic browser file-input fallback.
 */
export async function openTextFile(
  fileTypes?: string[],
  accept = '.sdtf,.txt,.json'
): Promise<OpenTextDialogResult> {
  if (bridgeClient.isBridgePresent()) {
    try {
      return await bridge.openTextDialog(fileTypes ?? null);
    } catch (err) {
      if (
        !(err instanceof BridgeError) ||
        (err.code !== 'NO_WINDOW' && err.code !== 'BRIDGE_UNAVAILABLE')
      ) {
        throw err;
      }
    }
  }

  if (typeof document === 'undefined') {
    return { opened: false, cancelled: true, path: null, filename: null, content: null };
  }

  return new Promise<OpenTextDialogResult>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';

    let settled = false;
    const finish = (res: OpenTextDialogResult) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(res);
    };

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ opened: false, cancelled: true, path: null, filename: null, content: null });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        finish({
          opened: true,
          cancelled: false,
          path: file.name,
          filename: file.name,
          content: typeof reader.result === 'string' ? reader.result : '',
        });
      };
      reader.onerror = () => {
        finish({ opened: false, cancelled: true, path: null, filename: null, content: null });
      };
      reader.readAsText(file, 'utf-8');
    });

    input.addEventListener('cancel', () => {
      finish({ opened: false, cancelled: true, path: null, filename: null, content: null });
    });

    document.body.appendChild(input);
    input.click();
  });
}

/** Copy plain text to system clipboard with safe execCommand fallback for WebView2. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }

  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
