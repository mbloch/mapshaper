
// Union-find data structure, for combining connected items into groups
// n: number of items (items are identified by integer ids from 0 to n-1)
export function DisjointSets(n) {
  var parents = new Int32Array(n);
  for (var i=0; i<n; i++) parents[i] = i;

  // Returns the id of the item that represents the group containing item i
  this.find = function(i) {
    while (parents[i] != i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  };

  this.merge = function(i, j) {
    parents[this.find(i)] = this.find(j);
  };
}

// Divide an array of items into arrays of connected items
// getId: function for converting an item (and its index) to an id in sets
export function groupBySet(items, sets, getId) {
  var groups = new Map();
  items.forEach(function(item, i) {
    var root = sets.find(getId(item, i));
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(item);
  });
  return Array.from(groups.values());
}
