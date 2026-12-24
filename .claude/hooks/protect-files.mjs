// PreToolUse guard for Edit and Write. Exit 2 blocks the call and sends the message to Claude. Exit 1 would not block.
import { readFileSync } from 'node:fs';

function block(message) {
  console.error(`Blocked: ${message}`);
  process.exit(2);
}

let file;
try {
  file = JSON.parse(readFileSync(0, 'utf8')).tool_input.file_path;
} catch { /* handled below */ }
if (typeof file !== 'string' || !file) block('the file guard could not read the file path. Tell the user.');

// Windows ignores case, trailing dots and spaces, and ":stream" suffixes, so ".ENV." is the same file as ".env".
const parts = file.toLowerCase().split(/[\\/]/).map((p) => p.replace(/(?<=.):.*$/, '').replace(/(?<=[^. ])[. ]+$/, ''));
const name = parts.at(-1);

if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) {
  block(`${file} holds secrets. Put a placeholder in .env.example and ask the user to set the real value.`);
}
if (name === 'package-lock.json') {
  block('package-lock.json is generated. Change package.json, then ask the user to run npm install.');
}
if (parts.includes('.git')) block(`${file} is inside .git. Use git commands instead.`);
