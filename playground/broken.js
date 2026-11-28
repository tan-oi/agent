// Should print: total is 15
function add(numbers) {
  let total = 0;
  for (const n of numbers) {
    total += n;
  }
  return total;
}

const numbers = [1, 2, 3, 4, 5];
console.log("total is " + add(numbers));
