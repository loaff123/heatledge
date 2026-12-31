// Constructed case with an interior switch at 100/3 K.
export const demo = {
  hot: [
    ['Vent', 140, 65, 2],
    ['Oil', 155, 35, 5],
    ['Drain', 205, 25, 3],
  ],
  cold: [
    ['Wash', 20, 155, 1],
    ['Feed', 30, 105, 6],
    ['Dryer', 10, 145, 6],
  ],
  blocked: [
    ['Oil', 'Wash'],
    ['Vent', 'Dryer'],
    ['Drain', 'Dryer'],
  ],
  max: 80,
  at: 20,
  budget: 250,
}
// Four-stream example from pinch.stream, with all CPs doubled.
export const example = {
  hot: [
    ['H1', 170, 60, 6],
    ['H2', 150, 30, 3],
  ],
  cold: [
    ['C1', 20, 135, 4],
    ['C2', 80, 140, 8],
  ],
  blocked: [],
  max: 60,
  at: 10,
  budget: 100,
}
// Each permission alone can be useless if another bottleneck remains.
export const split = {
  hot: [
    ['A', 160, 60, 4],
    ['B', 160, 60, 4],
  ],
  cold: [
    ['X', 40, 140, 4],
    ['Y', 40, 140, 4],
  ],
  blocked: [
    ['A', 'Y'],
    ['B', 'X'],
    ['B', 'Y'],
  ],
  max: 80,
  at: 20,
  budget: 0,
}
