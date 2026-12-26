// Browser-only random source for reproducible test paths. Production always uses fresh randomness.
export async function patterns(page, seeds) {
  await page.addInitScript((values) => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (a) => {
      if (a instanceof Uint32Array && a.length === 1 && values.length) {
        a[0] = values.shift();
        return a;
      }
      return original(a);
    };
  }, seeds);
}
