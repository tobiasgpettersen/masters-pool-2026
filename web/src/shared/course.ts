export const PAR = 72;
export const HOLE_PARS = [4, 5, 4, 3, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 5, 3, 4, 4];
export const HOLE_NAMES = [
  "Tea Olive", "Pink Dogwood", "Flowering Peach", "Flowering Crab Apple", "Magnolia", "Juniper",
  "Pampas", "Yellow Jasmine", "Carolina Cherry", "Camellia", "White Dogwood", "Golden Bell",
  "Azalea", "Chinese Fir", "Firethorn", "Redbud", "Nandina", "Holly",
];
export const BLANK = "..................";

export const strokesAt = (holes: string, i: number): number | null =>
  holes[i] && holes[i] !== "." ? parseInt(holes[i], 36) : null;

export const formatToPar = (n: number): string => (n === 0 ? "E" : n > 0 ? `+${n}` : `${n}`);
