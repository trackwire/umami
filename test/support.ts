import type { ConsentDriver, Script, ScriptLoader } from '@trackwire/core';

export class FakeConsentDriver implements ConsentDriver {
  readonly available = true;
  private listener?: (accepted: string[]) => void;

  constructor(private current: string[] = ['necessary']) {}

  accepted(): string[] {
    return this.current;
  }

  onChange(listener: (accepted: string[]) => void): void {
    this.listener = listener;
  }

  openPreferences(): void {}

  change(accepted: string[]): void {
    this.current = accepted;
    this.listener?.(accepted);
  }
}

export class FakeScriptLoader implements ScriptLoader {
  readonly scripts = new Map<string, { script: Script, trigger?: Promise<void> }>();

  load(script: Script, trigger?: Promise<void>): void {
    script.beforeLoad?.();
    this.scripts.set(script.key, { script, trigger });
  }

  finish(key: string): void {
    this.scripts.get(key)?.script.onLoad?.();
  }
}
