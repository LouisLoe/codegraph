import { execSync } from 'child_process';

export type D2OutputFormat = 'ascii' | 'svg' | 'png' | 'd2';

export interface D2RenderOptions {
  format: D2OutputFormat;
  asciiMode?: 'extended' | 'standard';
  timeout?: number;
}

const D2_NOT_INSTALLED_MESSAGE = `D2 is required for architecture rendering but is not installed.

Install D2:
  macOS:   brew install d2
  Linux:   curl -fsSL https://d2lang.com/install.sh | sh -s --
  Windows: scoop install d2

See https://d2lang.com/ for more information.`;

function isD2Installed(): boolean {
  try {
    execSync('which d2', { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

export function renderD2(d2Source: string, options: D2RenderOptions): string {
  if (options.format === 'd2') {
    return d2Source;
  }

  if (!isD2Installed()) {
    throw new Error(D2_NOT_INSTALLED_MESSAGE);
  }

  const timeout = options.timeout ?? 30000;
  const asciiMode = options.asciiMode ?? 'extended';

  if (options.format === 'ascii') {
    try {
      return execSync(
        `d2 --stdout-format ascii --ascii-mode ${asciiMode} - -`,
        { input: d2Source, encoding: 'utf-8', timeout }
      );
    } catch (err) {
      if ((err as any).killed) {
        throw new Error(`D2 rendering timed out after ${timeout}ms. Try reducing depth or scope.`);
      }
      throw new Error(`D2 rendering failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const ext = options.format;
  try {
    const result = execSync(
      `d2 --stdout-format ${ext} - -`,
      { input: d2Source, encoding: 'buffer', timeout }
    );
    return result.toString('utf-8');
  } catch (err) {
    if ((err as any).killed) {
      throw new Error(`D2 rendering timed out after ${timeout}ms.`);
    }
    throw new Error(`D2 rendering failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
