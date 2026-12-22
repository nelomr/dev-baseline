// Runs a step whose errors are the user's to fix: prints the message, without a stack, and exits 2.

export function orExit<T>(step: () => T): T {
  try {
    return step();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}
