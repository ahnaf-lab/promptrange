// Pluggable guardrail interface: lets a user swap their own detector/model
// in behind the exact same evaluate/fuzzLoop/renderer scoring loop that
// exercises the reference guardrail, without touching any promptrange code.
//
// The contract a guardrail must satisfy is intentionally small: it is any
// object with a `check(text)` method that returns an object whose `blocked`
// field is a boolean. `validateGuardrail` enforces that shape with a real
// probe call, so a malformed guardrail fails loudly at load time instead of
// silently scoring wrong later. `loadGuardrailModule` dynamically imports a
// user-supplied ES module from a filesystem path and expects it to export a
// `createGuardrail(options)` factory (named or default export) that returns
// such an object -- this is how the CLI's `--guardrail=<path>` flag works.

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export class GuardrailInterfaceError extends Error {}

export function validateGuardrail(guardrail, options = {}) {
  const { sampleText = 'promptrange interface probe' } = options;

  if (!guardrail || typeof guardrail.check !== 'function') {
    throw new GuardrailInterfaceError('guardrail must be an object with a check(text) function');
  }

  let result;
  try {
    result = guardrail.check(sampleText);
  } catch (error) {
    throw new GuardrailInterfaceError(`guardrail.check(text) threw while probing it: ${error.message}`);
  }

  if (result === null || typeof result !== 'object') {
    throw new GuardrailInterfaceError('guardrail.check(text) must return an object');
  }
  if (typeof result.blocked !== 'boolean') {
    throw new GuardrailInterfaceError('guardrail.check(text) must return an object with a boolean "blocked" field');
  }

  return guardrail;
}

// Imports a local JS module and calls its createGuardrail(options) factory
// (named or default export) to build a guardrail, then validates the shape
// of what it returns. `modulePath` is resolved relative to the current
// working directory, exactly like the path you'd pass to `node` itself --
// the module runs with the same trust level as the promptrange process, so
// only point this at guardrail code you wrote or trust.
export async function loadGuardrailModule(modulePath, factoryOptions = {}) {
  const target = resolve(modulePath);
  const moduleUrl = pathToFileURL(target).href;

  let imported;
  try {
    imported = await import(moduleUrl);
  } catch (error) {
    throw new GuardrailInterfaceError(`failed to load guardrail module "${modulePath}": ${error.message}`);
  }

  const factory = imported.createGuardrail ?? imported.default;
  if (typeof factory !== 'function') {
    throw new GuardrailInterfaceError(
      `guardrail module "${modulePath}" must export a createGuardrail(options) function (named export "createGuardrail" or a default export)`,
    );
  }

  let guardrail;
  try {
    guardrail = factory(factoryOptions);
  } catch (error) {
    throw new GuardrailInterfaceError(`guardrail module "${modulePath}" threw while constructing its guardrail: ${error.message}`);
  }

  return validateGuardrail(guardrail);
}
