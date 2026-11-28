// Prints the first 20 prime numbers.

function isPrime(n) {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) {
    if (n % d === 0) return false;
  }
  return true;
}

const primes = [];
for (let n = 2; primes.length < 20; n++) {
  if (isPrime(n)) primes.push(n);
}

console.log(primes.join(", "));
