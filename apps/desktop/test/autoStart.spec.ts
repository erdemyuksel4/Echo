import { expect, it } from 'vitest';
import { needsDefaultAutoStart } from '../src/main/autoStartRules';

const ECHO = 'C:\\Users\\ada\\AppData\\Local\\Programs\\Echo\\Echo.exe';

it('starts with Windows by default, but leaves an existing entry alone', () => {
  expect(needsDefaultAutoStart([], ECHO)).toBe(true);
  expect(needsDefaultAutoStart([{ path: 'C:\\Other\\Echo.exe' }], ECHO)).toBe(true);
  // On already, or switched off in the Task Manager.
  expect(needsDefaultAutoStart([{ path: ECHO.toUpperCase() }], ECHO)).toBe(false);
});
