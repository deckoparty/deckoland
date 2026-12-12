import { globSync, readFileSync } from 'node:fs';

// Read only the local Wrangler delivery copy for this test's random address.
// There is no test credential or code-reading endpoint in the Worker.
export async function deliveredCode(address: string, after = new Set<string>()) {
  for (let i = 0; i < 100; i++) {
    for (const path of globSync('.wrangler/tmp/email/*/email-text/*.txt')) {
      if (after.has(path)) continue;
      let text: string;
      try {
        text = readFileSync(path, 'utf-8');
      } catch {
        continue;
      }
      if (!text.startsWith(`${address.toLowerCase()}로 요청한 Decko Party`)) continue;
      const match = /\n(\d{6})\n/.exec(text);
      if (!match || !text.endsWith(`@localhost #${match[1]}`)) throw new Error('Malformed local authentication email');
      after.add(path);
      return match[1]!;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Wrangler did not capture a matching login email');
}
