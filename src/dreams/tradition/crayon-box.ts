/** The crayons, in the order they lie on the table. Black is left out on purpose, because the report asks for black ink. */
export const CRAYONS = { red: '#d3202c', orange: '#ef7a1a', yellow: '#f0c010', green: '#2f8f3e', blue: '#2456b8', purple: '#7a3a9a' } as const
export type Crayon = keyof typeof CRAYONS
